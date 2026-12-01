import { parseTeamActualWorkbook } from "@/lib/team-actual-parser";
import { selectImportWeeks } from "@/lib/import-scope";
import {
  identifyWorkbook,
  archiveWorkbook,
  supplementMonthlyHistory,
} from "@/lib/workbook-intake";
import { randomUUID } from "node:crypto";
import { api, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { repository } from "@/lib/repository";
import { parseDashboardWorkbook } from "@/lib/workbook-parser";
import { parseReceivablesWorkbook } from "@/lib/receivables-parser";
import { parseCustomerAnalysisWorkbook } from "@/lib/customer-analysis-parser";
import type { ImportBatch, User } from "@/lib/types";
import { canEditEngineeringTeam, hasEngineeringImportAccess, isEngineeringTeamId } from "@/lib/engineering-access";
import { engineeringWorkbookMaxBytes } from "@/lib/engineering-archive";
import { engineeringReportDate, parseEngineeringWorkbook } from "@/lib/engineering-workbook";
import { saveEngineeringPhotos } from "@/lib/engineering-photo-storage";
import { storageStatus } from "@/lib/storage";
import { parseDdcAging } from "@/lib/ddc-aging-parser";
import { parseDehkReceiveWorkbook } from "@/lib/dehk-receive-parser";
import { parsePaymentStatusWorkbook } from "@/lib/payment-status-parser";
import { parseMonthlySalesWorkbook } from "@/lib/monthly-sales-parser";
import { parseMonthlyTargetWorkbook } from "@/lib/monthly-target-parser";
import { monthlyTargetEntities } from "@/lib/monthly-target";

async function engineeringUpload(request: Request, user: User) {
  if (!hasEngineeringImportAccess(user)) throw new ApiError(403, "common.noAccess");
  if (!storageStatus().writable || process.env.VERCEL) throw new ApiError(503, "import.storage");
  const maxRequestBytes = engineeringWorkbookMaxBytes + 8192;
  if (!request.body || Number(request.headers.get("content-length")) > maxRequestBytes)
    throw new ApiError(413, "engineering.importFile");
  let received = 0;
  const limited = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > maxRequestBytes) throw new ApiError(413, "engineering.importFile");
      controller.enqueue(chunk);
    },
  }));
  const form = await new Response(limited, {
    headers: { "Content-Type": request.headers.get("content-type") ?? "" },
  }).formData().catch((error: unknown) => {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "engineering.importFile");
  });
  const file = form.get("file");
  const team = form.get("team");
  const reportDate = form.get("reportDate");
  if (!(file instanceof File) || !/\.xlsx$/i.test(file.name) || file.name.startsWith("~$") ||
      file.size === 0 || file.size > engineeringWorkbookMaxBytes)
    throw new ApiError(400, "engineering.importFile");
  if (!isEngineeringTeamId(team) || typeof reportDate !== "string" || !engineeringReportDate(reportDate))
    throw new ApiError(400, "engineering.importPeriod");
  if (!canEditEngineeringTeam(user, team)) throw new ApiError(403, "common.noAccess");
  const bytes = Buffer.from(await file.arrayBuffer());
  const source = await parseEngineeringWorkbook(bytes, file.name, team, reportDate).catch(() => {
    throw new ApiError(400, "engineering.importTemplate");
  });
  const blocking = source.findings.find((finding) => finding.severity === "error");
  if (blocking) throw new ApiError(400, blocking.code ? `validation.${blocking.code}` : blocking.message);
  const batch = await repository.createImportBatch({
    id: randomUUID(),
    fingerprint: source.snapshot.fingerprint,
    templateVersion: "engineering-v1",
    fileName: file.name,
    sourceType: "Excel",
    status: "review",
    entityIds: [],
    snapshots: [],
    lines: [],
    sheets: source.sheets,
    findings: source.findings,
    engineeringSnapshot: source.snapshot,
    submittedBy: user.id,
    submittedAt: new Date().toISOString(),
  }, user, async () => {
    await archiveWorkbook(bytes);
    await saveEngineeringPhotos(source.photos);
  });
  return { ok: true, batch };
}

export async function POST(request: Request) {
  return api(async () => {
    sameOrigin(request);
    const user = await currentUser();
    if (new URL(request.url).searchParams.get("kind") === "engineering") return engineeringUpload(request, user);
    if (!["superadmin", "region_admin", "editor"].includes(user.role))
      throw new ApiError(403, "Import access required");
    if (Number(request.headers.get("content-length")) > 12 * 1024 * 1024)
      throw new ApiError(413, "Workbook exceeds 12 MB");
    const form = await request.formData();
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      !/\.xlsx$/i.test(file.name) ||
      file.size > 12 * 1024 * 1024
    )
      throw new ApiError(400, "Choose an .xlsx workbook up to 12 MB");
    let parsed: Pick<
      ImportBatch,
      | "snapshots"
      | "lines"
      | "sheets"
      | "findings"
      | "receivables"
      | "receivablesKind"
      | "receivablesEntityIds"
      | "customerAnalysis"
      | "teamActualData"
      | "monthlySalesCloses"
      | "monthlyTargets"
    >;
    const bytes = Buffer.from(await file.arrayBuffer());
    const requestedKind = form.get("sourceKind");
    const kind = requestedKind === "monthly-sales" || requestedKind === "monthly-target"
      ? requestedKind
      : identifyWorkbook(bytes);
    const customerMonth = form.get("customerMonth");
    const customerBasis = form.get("customerBasis");
    if (
      (customerMonth !== null || customerBasis !== null) &&
      (kind !== "customer" ||
        (customerMonth !== null && (typeof customerMonth !== "string" ||
          !/^20\d{2}-(0[1-9]|1[0-2])$/.test(customerMonth))) ||
        (customerBasis !== null && customerBasis !== "key-customer-detail"))
    ) throw new ApiError(400, "Invalid customer source review options");
    try {
      parsed =
        kind === "monthly-target"
          ? parseMonthlyTargetWorkbook(bytes, file.name)
          : kind === "monthly-sales"
          ? parseMonthlySalesWorkbook(bytes, file.name)
          : kind === "team-actual"
          ? parseTeamActualWorkbook(bytes, file.name)!
          : kind === "customer"
            ? parseCustomerAnalysisWorkbook(bytes, file.name, {
                confirmedMonth: typeof customerMonth === "string" ? customerMonth : undefined,
                useKeyCustomerDetail: customerBasis === "key-customer-detail",
              })!
            : kind === "sales"
              ? parseDashboardWorkbook(bytes, file.name)
              : { snapshots: [], lines: [], sheets: [], findings: [] };
      if (
        kind === "aging" ||
        kind === "payments" ||
        kind === "ddc-aging" ||
        kind === "dehk-receive-aging" ||
        kind === "payments-status"
      ) {
        const partial =
          kind === "ddc-aging"
            ? parseDdcAging(bytes, file.name)
            : kind === "dehk-receive-aging"
              ? parseDehkReceiveWorkbook(bytes, file.name)
              : kind === "payments-status"
                ? parsePaymentStatusWorkbook(bytes, file.name)
                : null;
        const ar =
          partial ??
          parseReceivablesWorkbook(bytes, file.name, {
            paymentEntityId: "china-payments",
          });
        parsed = {
          snapshots: [],
          lines: [],
          sheets: ar.sheets,
          findings: ar.findings,
          receivables: ar.records,
          receivablesKind: ar.sourceKind,
          receivablesEntityIds: ar.replacementEntityIds,
        };
      }
    } catch (error) {
      throw new ApiError(
        400,
        error instanceof Error
          ? `Workbook could not be parsed: ${error.message.slice(0, 400)}`
          : "Workbook could not be parsed",
      );
    }
    if (!parsed)
      throw new ApiError(400, "Incomplete customer workbook template");
    const state = await repository.read();
    supplementMonthlyHistory(parsed.snapshots, state.snapshots);
    const fingerprint = await archiveWorkbook(bytes);
    if (parsed.teamActualData && form.get("weeks") !== null)
      throw new ApiError(
        400,
        "Week selection is not available for team actuals",
      );
    parsed = selectImportWeeks(parsed, form.get("weeks"));
    const teamSelection = form.get("teamReporting");
    if (
      teamSelection === "selected" &&
      parsed.lines.some(
        (l) =>
          l.salesTeam &&
          (/^[-+]?\d+(\.\d+)?$/.test(l.salesTeam) ||
            /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i.test(
              l.salesTeam,
            )),
      )
    )
      throw new ApiError(
        400,
        "Team column contains amounts or month headers; review the workbook layout before publishing",
      );
    if (
      teamSelection !== null &&
      (teamSelection !== "selected" ||
        !parsed.snapshots.length ||
        parsed.customerAnalysis ||
        parsed.receivables ||
        parsed.teamActualData)
    )
      throw new ApiError(
        400,
        "Team Prospect review requires weekly sales data",
      );
    const batch = await repository.createImportBatch(
      {
        id: randomUUID(),
        updateTeamReporting: teamSelection === "selected",
        fingerprint,
        templateVersion: `${kind}-v2`,
        fileName: file.name,
        sourceType: "Excel",
        status: "review",
        entityIds: parsed.monthlyTargets
          ? monthlyTargetEntities
          : parsed.monthlySalesCloses
          ? parsed.monthlySalesCloses.map((close) => close.entityId)
          : parsed.teamActualData
          ? [...new Set(parsed.teamActualData.rows.map((r) => r.entityId))]
          : parsed.customerAnalysis
            ? parsed.customerAnalysis.entityIds
            : parsed.receivables
              ? (parsed.receivablesEntityIds ?? ["dhk", "ddc"])
              : [...new Set(parsed.snapshots.map((s) => s.entityId))],
        submittedBy: user.id,
        submittedAt: new Date().toISOString(),
        ...parsed,
      },
      user,
    );
    return { ok: true, batch };
  });
}

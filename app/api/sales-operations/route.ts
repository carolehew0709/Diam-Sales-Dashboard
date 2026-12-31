import {matchOrderBrands, type JobBrandDirectory} from "@/lib/operations-order-brands";
import {loadReport} from "@/lib/operations-archive";
import type {ReportFile} from "@/lib/operations-analysis";
import {readOperationsAnalysis} from "@/lib/storage";
import {packOverview} from "@/lib/operations-summary";
import {operationsRegister} from "@/lib/operations-register";
import {filterOperationsWorkflow,operationsReportingWeeks} from "@/lib/sales-operations-workflow";
import { readReport } from "@/lib/report-reader";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { ApiError, api, writeApi, currentUser, sameOrigin } from "@/lib/auth";
import { entities } from "@/lib/entities";
import { canAccessModule, canPublish, canView } from "@/lib/permissions";
import {
  salesOperationsOrder,
  salesOperationsView,
} from "@/lib/sales-operations";
import { storage, storageStatus } from "@/lib/storage";
import { parseSalesOperations } from "@/lib/sales-operations-parser";
import {
  opsRequiredExportKinds,
  type SalesOperationsSnapshot,
} from "@/lib/sales-operations-types";
import { archiveWorkbook } from "@/lib/workbook-intake";
import type { User } from "@/lib/types";
import {
  operationsArSnapshot,
  operationsWorkflowView,
  type OperationsArBalances,
} from "@/lib/sales-operations-workflow";
import { isExcludedDdcInvoice } from "@/lib/receivables";
import { receivablesAgingSnapshots } from "@/lib/receivables-trends";
import type { OperationsEntity } from "@/lib/sales-operations-workflow-types";
import { hasOperationsInvoiceFollowUpAccess, scopeInvoiceFollowUp } from "@/lib/sales-operations-invoice-follow-up";

const ddc = entities.find(({ id }) => id === "ddc")!;
const dehk = entities.find(({ id }) => id === "dhk")!;
const arEntityIds = { DDC: ddc.id, DEHK: dehk.id };
const canPublishOperations = (user: User) =>
  canAccessModule(user, "sales-operations") && canPublish(user, ddc);
const maxUpload = 20 * 1024 * 1024;

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return api(async () => {
    const user = await currentUser();
    const canSeeDdc = canView(user, ddc),
      canSeeDehk = canView(user, dehk);
    const params = new URL(request.url).searchParams;
    const wantsWorkflow =
      params.get("view") === "workflow" && !params.has("order");
    if (
      !canAccessModule(user, "sales-operations") ||
      (!canSeeDdc && !(wantsWorkflow && canSeeDehk))
    )
      throw new ApiError(403, "common.noAccess");
    const teamRestricted = user.salesTeamPermissions !== undefined;
    if (teamRestricted && !wantsWorkflow) throw new ApiError(403, "common.noAccess");
    const state = wantsWorkflow ? await readReport("operations", user) : await storage.read("execution");
    const snapshot = canSeeDdc ? state.salesOperations : undefined;
    const publishable = storageStatus().writable && canPublish(user, ddc);
    const scopes: OperationsEntity[] = [];
    if (canSeeDdc) scopes.push("DDC");
    if (canSeeDehk) scopes.push("DEHK");
    const sources = state.salesOperationsWorkflow;
    const orderOrigins = params.has("summary") ? new WeakMap() : undefined;
    const workflow =
      wantsWorkflow && sources
        ? operationsWorkflowView(
            { ...sources, receipts: [] },
            snapshot,
            scopes,
            state.teamActualData,
            user,
            orderOrigins,
          )
        : null;
    const version=workflow&&(params.has("register")||params.has("summary"))?createHash("sha256").update(JSON.stringify(workflow)).digest("hex"):undefined;
    if(params.has("register")){
      const stage=params.get("register"),entity=params.get("entity")||"",through=params.get("through")||"";
      if(!workflow||version!==params.get("version"))throw new ApiError(409,"ux.recheck");
      if((stage!=="shipments"&&stage!=="invoices")||(entity!==""&&entity!=="DDC"&&entity!=="DEHK")||(entity&&!workflow.entities.includes(entity)))throw new ApiError(400,"common.error");
      const selected=filterOperationsWorkflow(workflow,entity);
      if(through!==selected.asOf&&!operationsReportingWeeks(selected).some(w=>w.through===through))throw new ApiError(400,"common.error");
      return {ok:true,register:operationsRegister(selected,stage,through,params)};
    }
    let arBalances: OperationsArBalances | undefined;
    if (wantsWorkflow && canAccessModule(user, "ar-aging")) {
      const arScopes = snapshot && !workflow ? ["DDC"] as const : scopes;
      const through =
        workflow?.asOf ??
        snapshot?.asOf ??
        new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const firstYear = Number(
        (workflow?.from ?? snapshot?.from ?? through).slice(0, 4),
      );
      const history = receivablesAgingSnapshots(
        state,
        arScopes.map((entity) => arEntityIds[entity]),
        `${firstYear - 1}-12-01`,
        through,
        user,
      );
      arBalances = Object.fromEntries(
        arScopes.map((entity) => [
          entity,
          [...(history.get(arEntityIds[entity]) ?? [])].map(([date, rows]) =>
            operationsArSnapshot(date, rows.filter(row => !isExcludedDdcInvoice(row))),
          ),
        ]),
      );
    }
    if (workflow) {
      let brandSources:string[]=[];
      if(params.has("summary") && canSeeDdc && workflow.stages.orders.records.length){
        const active=await readOperationsAnalysis().catch(()=>null);
        if(active){
          // Only the DDC transit and stock reports carry SKU identifiers.
          const reports=await Promise.all([active.hashes.transitDDC,active.hashes.stock].filter(Boolean).map(hash=>loadReport<ReportFile>(hash))).catch(()=>[]);
          brandSources=[...new Set(reports.map(r=>r.file+" · "+r.sheet))];
          // A failed inventory load cannot be treated as an unmatched SKU.
          if (reports.length === 2) {
            const directory = active.hashes.jobBrands
              ? await loadReport<JobBrandDirectory>(active.hashes.jobBrands)
              : undefined;
            if (directory) brandSources.push(directory.file+" · "+directory.sheet+" · JOB NO (IC)");
            workflow.stages.orders.records = matchOrderBrands(
              workflow.stages.orders.records, reports, user, directory, orderOrigins,
            );
          }
        }
      }
      return {
        ok: true,
        publishable,
        data: null,
        workflow: {
          ...(params.has("summary")?packOverview({...workflow,version}):workflow),
          arBalances,brandSources,
          invoiceFollowUp: hasOperationsInvoiceFollowUpAccess(user)
            ? scopeInvoiceFollowUp(state.salesOperationsInvoiceFollowUp, user, state.teamActualData)
            : undefined,
        },
      };
    }
    if (teamRestricted) return { ok: true, publishable: false, data: null, workflow: null };
    const order = params.get("order");
    const originalPricingAvailable = Boolean(
      snapshot?.originalPricing && canView(user, dehk),
    );
    const useOriginalPrices =
      originalPricingAvailable && params.get("basis") !== "ddc";
    if (!order)
      return {
        ok: true,
        publishable,
        originalPricingAvailable,
        arBalances,
        data:
          snapshot?.entityId === "ddc"
            ? salesOperationsView(
                snapshot,
                state.teamActualData,
                useOriginalPrices,
              )
            : null,
      };
    const detail =
      snapshot?.entityId === "ddc"
        ? salesOperationsOrder(
            snapshot,
            order,
            state.teamActualData,
            useOriginalPrices,
          )
        : null;
    if (!detail) throw new ApiError(404, "salesOps.orderUnavailable");
    return { ok: true, data: detail };
  });
}

export async function POST(request: Request) {
  return writeApi(request, async () => {
    sameOrigin(request);
    const user = await currentUser();
    if (!canPublishOperations(user)) throw new ApiError(403, "common.noAccess");
    if (!storageStatus().writable)
      throw new ApiError(503, "salesOps.importStorage");
    if (Number(request.headers.get("content-length")) > maxUpload + 8192)
      throw new ApiError(413, "salesOps.importFiles");
    const form = await request.formData().catch(() => {
      throw new ApiError(400, "salesOps.importFiles");
    });
    const isWorkbook = (file: FormDataEntryValue | null): file is File =>
      file instanceof File && file.size > 0 && /\.xlsx$/i.test(file.name);
    const files = opsRequiredExportKinds.map((kind) => form.get(kind));
    const receiptFile = form.get("receipts");
    if (
      !files.every(isWorkbook) ||
      (receiptFile !== null && !isWorkbook(receiptFile)) ||
      files.reduce((total, file) => total + file.size, 0) +
        (receiptFile?.size ?? 0) > maxUpload
    )
      throw new ApiError(400, "salesOps.importFiles");
    const load = async (file: File) => ({
      file: file.name,
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    const [[summary, detail, receivables], receipts] = await Promise.all([
      Promise.all(files.map(load)),
      receiptFile ? load(receiptFile) : undefined,
    ]);
    const workbooks = [summary, detail, receivables];
    if (receipts) workbooks.push(receipts);
    let next: SalesOperationsSnapshot;
    try {
      next = parseSalesOperations(summary, detail, receivables, receipts);
    } catch (error) {
      // These parser errors are source references and stay visible to the publisher.
      throw new ApiError(
        400,
        error instanceof Error ? error.message : "salesOps.importFiles",
      );
    }
    const digest = (value: string | Buffer) =>
      createHash("sha256").update(value).digest("hex");
    const fingerprint = digest(
      JSON.stringify(workbooks.map(({ file, bytes }) => [file, digest(bytes)])),
    );
    const reviewToken = (previous: SalesOperationsSnapshot | undefined) =>
      createHmac("sha256", process.env.DIAM_SESSION_SECRET!)
        .update(
          JSON.stringify([
            user.id,
            user.sessionVersion,
            fingerprint,
            previous ? digest(JSON.stringify(previous)) : null,
          ]),
        )
        .digest("hex");
    const review = form.get("review");
    function checkPeriod(previous: SalesOperationsSnapshot | undefined) {
      if (previous && next.asOf < previous.asOf)
        throw new ApiError(409, "salesOps.importOlder");
    }
    if (review === null) {
      const previous = (await storage.read("execution")).salesOperations;
      checkPeriod(previous);
      const summarize = (snapshot: SalesOperationsSnapshot) => {
        const view = salesOperationsView(snapshot);
        const {
          from,
          asOf,
          shipmentCount,
          receivableCount,
          invoiceCount,
          receiptCount,
          missingOrderAmounts,
          currencies,
          orders,
        } = view;
        return {
          from,
          asOf,
          shipmentCount,
          receivableCount,
          invoiceCount,
          receiptCount,
          missingOrderAmounts,
          currencies,
          orders: orders.length,
        };
      };
      return {
        ok: true,
        review: reviewToken(previous),
        previous: previous ? summarize(previous) : null,
        next: summarize(next),
        unchanged: previous?.publication?.fingerprint === fingerprint,
      };
    }

    return storage.transaction(async (state) => {
      const actor = state.users.find(
        (candidate) =>
          candidate.id === user.id &&
          candidate.sessionVersion === user.sessionVersion,
      );
      if (!actor || !canPublishOperations(actor))
        throw new ApiError(403, "common.noAccess");
      const previous = state.salesOperations;
      const minimal = request.headers.get("prefer") === "return=minimal";
      if (previous?.publication?.fingerprint === fingerprint)
        return minimal ? { ok: true } : {
          ok: true,
          originalPricingAvailable: Boolean(
            previous.originalPricing && canView(actor, dehk),
          ),
          data: salesOperationsView(
            previous,
            state.teamActualData,
            canView(actor, dehk),
          ),
        };
      if (review !== reviewToken(previous))
        throw new ApiError(409, "salesOps.importRefresh");
      checkPeriod(previous);
      for (const { bytes } of workbooks) await archiveWorkbook(bytes);
      const id = randomUUID(),
        at = new Date().toISOString();
      next.publication = { id, at, fingerprint };
      state.salesOperations = next;
      state.audit.push({
        id: randomUUID(),
        at,
        actor: actor.id,
        action: "publish-sales-operations",
        subject: `DDC/${next.asOf}/${id}`,
      });
      if (minimal) return { ok: true };
      return {
        ok: true,
        originalPricingAvailable: false,
        data: salesOperationsView(next, state.teamActualData),
      };
    }, "execution");
  });
}

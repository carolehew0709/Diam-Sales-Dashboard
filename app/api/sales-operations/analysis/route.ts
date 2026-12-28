import { pipelineFx } from "@/lib/pipeline";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { ApiError, api, currentUser } from "@/lib/auth";
import { entities } from "@/lib/entities";
import { canAccessModule, canView } from "@/lib/permissions";
import { readOperationsAnalysis } from "@/lib/storage";
import { workbookArchiveDirectory } from "@/lib/workbook-intake";
import {
  combinedTransit,
  allowedReports,
  analyzeReport,
  type ReportFile,
} from "@/lib/operations-analysis";

import { canViewSalesTeam } from "@/lib/sales-team-scope";
import type { RebateSource } from "@/lib/rebate";

async function loadReport<T>(hash: string): Promise<T> {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error();
  const bytes = await readFile(
    path.join(workbookArchiveDirectory(), hash + ".json"),
  );
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw new Error();
  return JSON.parse(bytes.toString());
}

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(async () => {
    const user = await currentUser();
    const params = new URL(request.url).searchParams;
    const view = (id: string) =>
      canView(
        user,
        entities.find((e) => e.id === id)!,
      );
    const section = params.get("section") ?? "";
    const ddc = view("ddc"),
      dhk = view("dhk");
    const scopes = allowedReports(section, ddc, dhk);
    if (
      !canAccessModule(user, "sales-operations") ||
      !(scopes.length || (section === "rebate" && (ddc || dhk)))
    )
      throw new ApiError(403, "common.noAccess");
    const active = await readOperationsAnalysis();
    if (section === "rebate") {
      if (!active?.hashes.rebate) return { ok: true, data: null };
      const { file, year, rows } = await loadReport<RebateSource>(
        active.hashes.rebate,
      );
      return {
        ok: true,
        data: {
          file,
          year,
          rows: rows.filter(
            (r) =>
              ((r.entity === "DDC" && ddc) || (r.entity === "DEHK" && dhk)) &&
              canViewSalesTeam(user, r.team),
          ),
        },
      };
    }
    if (!active) return { ok: true, data: [] };
    const team = params.get("team") ?? "";
    const sources = await Promise.all(
      scopes.map((report) => loadReport<ReportFile>(active.hashes[report])),
    );
    const data = scopes.map((report, i) =>
      analyzeReport(report, sources[i], user, team),
    );
    const ddcSource = sources[scopes.indexOf("transitDDC")],
      hkSource = sources[scopes.indexOf("transitDEHK")];
    const combined =
      ddcSource && hkSource
        ? combinedTransit(ddcSource, hkSource, user, team, pipelineFx.RMB)
        : null;
    return { ok: true, data, combined };
  });
}

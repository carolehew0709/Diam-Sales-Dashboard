import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { ApiError, api, currentUser } from "@/lib/auth";
import { entities } from "@/lib/entities";
import { canAccessModule, canView } from "@/lib/permissions";
import { readOperationsAnalysis } from "@/lib/storage";
import { workbookArchiveDirectory } from "@/lib/workbook-intake";
import {
  allowedReports,
  analyzeReport,
  type ReportFile,
} from "@/lib/operations-analysis";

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
    const scopes = allowedReports(
      params.get("section") ?? "",
      view("ddc"),
      view("dhk"),
    );
    if (!canAccessModule(user, "sales-operations") || !scopes.length)
      throw new ApiError(403, "common.noAccess");
    const active = await readOperationsAnalysis();
    if (!active) return { ok: true, data: [] };
    const data = await Promise.all(
      scopes.map(async (report) => {
        const hash = active.hashes[report];
        if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error();
        const bytes = await readFile(
          path.join(workbookArchiveDirectory(), hash + ".json"),
        );
        if (createHash("sha256").update(bytes).digest("hex") !== hash)
          throw new Error();
        const source: ReportFile = JSON.parse(bytes.toString());
        return analyzeReport(report, source, user, params.get("team") ?? "");
      }),
    );
    return { ok: true, data };
  });
}

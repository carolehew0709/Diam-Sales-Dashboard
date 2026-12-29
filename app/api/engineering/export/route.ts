import { api, ApiError, currentUser } from "@/lib/auth";
import { canViewEngineeringTeam, engineeringTeamIds } from "@/lib/engineering-access";
import { canExportData } from "@/lib/permissions";
import { readReport } from "@/lib/report-reader";
import { isLocale, translate, type MessageKey } from "@/lib/i18n";
import {
  businessDate,
  engineeringItems,
  engineeringTeams,
  filterEngineeringItems,
  parseEngineeringFilters,
} from "@/lib/engineering";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | null) {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@\-]|^[\t\r\n]/.test(text)
    ? "'" + text
    : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  try {
    const user = await currentUser();
    if (!engineeringTeamIds.some((id) => canViewEngineeringTeam(user, id)) || !canExportData(user)) {
      throw new ApiError(403, "common.noAccess");
    }
    const query = new URL(request.url).searchParams;
    const filters = parseEngineeringFilters(query);
    if (!filters) throw new ApiError(400, "engineering.invalidRange");
    if (filters.team && !canViewEngineeringTeam(user, filters.team)) {
      throw new ApiError(403, "common.noAccess");
    }
    const state = await readReport("engineering", user, filters.team);
    const snapshots = (state.engineeringSnapshots ?? []).filter(
      (snapshot) => canViewEngineeringTeam(user, snapshot.teamId),
    );
    const date = businessDate();
    if ((query.has("date") && query.get("date") !== date) ||
        (query.has("revision") && query.get("revision") !== String(state.revision))) {
      throw new ApiError(409, "engineering.exportStale");
    }
    const locale = query.get("locale");
    const tr = (key: MessageKey) => translate(isLocale(locale) ? locale : "en", key);
    const headers = [
      "team", "projectNumber", "marketType", "engineer", "weeklyUpdate", "stage", "bom", "milestone",
      "remainingDays", "status", "completedDate", "notes", "reportDate", "businessDate",
      "source", "sourceSheet", "sourceRow", "reviewStatus", "photoCount", "brand", "keyProject",
    ];
    const csv = [
      headers.map((key) => tr(`engineering.${key}` as MessageKey)),
      ...filterEngineeringItems(engineeringItems(snapshots, date), filters).map(({ snapshot, row, countdown }) => [
        engineeringTeams[snapshot.teamId],
        row.projectNumber ?? row.parentProjectNumber,
        [row.market, row.projectType, row.typeDescription].filter(Boolean).join(" / "),
        row.engineer ?? tr("engineering.unassigned"),
        row.weeklyUpdate,
        row.stage,
        row.bomDate ?? row.bomSource,
        row.milestoneDate,
        countdown.days,
        tr(`engineering.${countdown.timing}`),
        row.completedDate,
        row.notes,
        snapshot.reportDate,
        date,
        row.sourceFile ?? snapshot.fileName,
        row.sourceSheet ?? snapshot.sheet,
        row.sourceRow,
        tr(row.review.length ? "engineering.review" : "engineering.ready"),
        row.photos.length,
        row.brand ? (locale === "zh-CN" ? row.brand.zh : row.brand.en) : null,
        row.keyProjectRows?.length ? [snapshot.references?.keyProjects.fileName, ...row.keyProjectRows].join(" · ") : null,
      ]),
    ];
    return new Response("\ufeff" + csv.map((row) => row.map(csvCell).join(",")).join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="diam-engineering.csv"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return api(() => { throw error; });
  }
}

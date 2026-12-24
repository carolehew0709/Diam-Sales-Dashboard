import { entities } from "./entities";
import { canAccessModule, canView } from "./permissions";
import {
  canViewEngineeringTeam,
  engineeringTeamIds,
} from "./engineering-access";
import { ensureGovernance } from "./governance";
import { database, storage } from "./storage";
import { moduleFrom, moduleProbe } from "./module-storage";
import { ReportCache } from "./report-cache";
import type { Store, User } from "./types";
import customerSeed from "@/data/customer-analysis.json";
import type { CustomerAnalysis } from "./graphics-types";

type Report =
  | "dashboard"
  | "customers"
  | "receivables"
  | "aging"
  | "engineering"
  | "pipeline"
  | "operations";
const rowVersion = "d.xmin::text || ':' || d.ctid::text";
// The route bundles share one bounded process-local cache.
const processState = globalThis as typeof globalThis & {
  diamReportCache?: ReportCache;
};
const cache = (processState.diamReportCache ??= new ReportCache(
  96 * 1024 * 1024,
));

// Keep publication order and before/after semantics. A restored/adjusted batch
// remains subject to the existing checks in receivablesAgingSnapshots.
const history = (invoices: (source: string) => string) => `(
  SELECT coalesce(json_agg(json_build_object(
    'status', b->'status', 'receivablesKind', b->'receivablesKind',
    'revision', b->'revision', 'adjustedRecordId', b->'adjustedRecordId',
    'publication', json_build_object(
      'restoredAt', b#>'{publication,restoredAt}',
      'before', json_build_object('receivables', ${invoices("b#>'{publication,before,receivables}'")}),
      'after', json_build_object('receivables', ${invoices("coalesce(nullif(b#>'{publication,after,receivables}', 'null'::jsonb), b->'receivables')")})
    )) ORDER BY ord), '[]'::json)
  FROM jsonb_path_query(f.batches, '$[*] ? (@.receivablesKind == "aging" && @.status == "published")')
  WITH ORDINALITY AS published(b, ord)
)`;

// SQL identifiers are fixed here. The caller cannot pass a field, path or
// entity list. Source-team aliases still use the canonical application rules.
export function reportQuery(
  report: Report,
  user: User,
  team?: string | null,
  modular = false,
) {
  const ids = entities.filter((e) => canView(user, e)).map((e) => e.id);
  const restricted = user.salesTeamPermissions !== undefined;
  const china =
    !restricted && ["dhk", "ddc", "dcp"].every((id) => ids.includes(id));
  const values: string[][] = [];
  const columns = new Map<keyof Store, string>();
  function include(key: keyof Store, sql = `f."${key}"`) {
    columns.set(key, sql);
  }
  function slice(
    source: string,
    field: "entityId" | "teamId" | "entity",
    allowed: string[],
  ) {
    const index = values.push(allowed);
    return `jsonb_path_query_array(${source}, '$[*] ? (@.${field} == $allowed[*])', jsonb_build_object('allowed', $${index}::text[]))`;
  }

  include("version");
  include("revision");
  include("dataUpdatedAt");
  if (report === "dashboard") {
    for (const name of ["lines", "snapshots"] as const)
      include(
        name,
        ids.length === entities.length
          ? undefined
          : slice(`f."${name}"`, "entityId", ids),
      );
    const retained = 'f."retainedTeamSource"';
    include(
      "retainedTeamSource",
      ids.length === entities.length
        ? undefined
        : `CASE WHEN ${retained} IS NOT NULL THEN json_build_object(
        'retainedAt',${retained}->'retainedAt', 'reviewedAt',${retained}->'reviewedAt', 'reviewedScopes',${retained}->'reviewedScopes',
        'snapshots',${slice(retained + "->'snapshots'", "entityId", ids)},
        'lines',${slice(retained + "->'lines'", "entityId", ids)}) END`,
    );
    include(
      "audit",
      `jsonb_path_query_array(f.audit,'$[*] ? (@.action == "publish")')`,
    );
    include("teamActualData");
    if (!restricted) {
      include("budgetVersions");
      include("correctionVersions");
      include("monthlyTargets");
      include("monthlySalesCloses");
      if (ids.includes("dhk") && ids.includes("ddc"))
        include("salesOperationsInvoiceFollowUp");
    }
  }
  if ((report === "dashboard" || report === "customers") && china) {
    include("customerAnalyses");
    include("approvedTeamBudgets");
  }
  if (report === "engineering") {
    const teams = engineeringTeamIds.filter(
      (id) => canViewEngineeringTeam(user, id) && (!team || team === id),
    );
    include(
      "engineeringSnapshots",
      slice('f."engineeringSnapshots"', "teamId", teams),
    );
  }
  if (report === "pipeline") {
    include(
      "pipelineSnapshots",
      slice('f."pipelineSnapshots"', "entityId", ids),
    );
    if (restricted) include("teamActualData");
  }
  const arIds = ids.filter((id) => id === "dhk" || id === "ddc");
  if (report === "operations") {
    include("teamActualData");
    if (arIds.length === 2) include("salesOperationsInvoiceFollowUp");
    const workflow = 'f."salesOperationsWorkflow"';
    const scope = arIds.map((id) => (id === "dhk" ? "DEHK" : "DDC"));
    include(
      "salesOperationsWorkflow",
      `CASE WHEN ${workflow} IS NOT NULL THEN json_build_object(
      'orders', ${slice(workflow + "->'orders'", "entity", scope)},
      'invoices', ${slice(workflow + "->'invoices'", "entity", scope)},
      'receipts', '[]'::json) END`,
    );
    // The workflow builds shipments from order lines. Only the older
    // execution-only view also consumes the finance links and payment rows.
    if (ids.includes("ddc"))
      include(
        "salesOperations",
        `CASE WHEN ${workflow} IS NULL THEN f."salesOperations" ELSE
        f."salesOperations" - ARRAY['receivableLinks','receivables','payments'${restricted || !ids.includes("dhk") ? ",'originalPricing'" : ""}]::text[] END`,
      );
  }
  if (
    report === "receivables" ||
    report === "aging" ||
    (report === "operations" && canAccessModule(user, "ar-aging"))
  ) {
    include("teamActualData");
    const shared =
      report === "receivables" && !restricted && arIds.length === 2;
    include(
      "receivables",
      slice(
        "f.receivables",
        "entityId",
        shared ? [...arIds, "china-payments"] : arIds,
      ),
    );
    if (report === "receivables") include("receivablesUpdatedAt");
    else
      include(
        "batches",
        history((source) => slice(source, "entityId", arIds)),
      );
  }

  const fields = [...columns.keys()].map((key) => `"${key}" jsonb`).join(", ");
  const output = [...columns]
    .map(([key, expr]) => `'${key}', ${expr}`)
    .join(", ");
  const source = modular
    ? moduleFrom([...columns.keys()], true)
    : `diam_dashboard_state d, LATERAL jsonb_to_record(d.payload) AS f(${fields})`;
  const text = `SELECT ${rowVersion} AS version, json_build_object(${output})::text AS body
    FROM ${source} WHERE d.id=1`;
  return { text, values };
}

type CustomerSources = Pick<Store, "customerAnalyses" | "approvedTeamBudgets">;
export function readReport(
  report: "customers",
  user: User,
): Promise<CustomerSources>;
export function readReport(
  report: Exclude<Report, "customers">,
  user: User,
  team?: string | null,
): Promise<Store>;
export async function readReport(
  report: Report,
  user: User,
  team?: string | null,
): Promise<Store | CustomerSources> {
  const permitted =
    user.salesTeamPermissions === undefined &&
    ["dhk", "ddc", "dcp"].every((id) =>
      entities.some((e) => e.id === id && canView(user, e)),
    );
  if (report === "customers" && !permitted) {
    // Both customer views use only these optional sources when permission is absent.
    return {
      customerAnalyses: [],
      approvedTeamBudgets: [],
    };
  }
  let state: Store;
  if (!process.env.DATABASE_URL) {
    state = await storage.read();
  } else {
    const db = await database();
    const result = await db.query<{ version: string; modular: boolean }>(
      `SELECT ${rowVersion} AS version, ${moduleProbe} AS modular FROM diam_dashboard_state d WHERE d.id=1`,
    );
    if (!result.rows.length) return storage.read();
    const query = reportQuery(report, user, team, result.rows[0].modular);
    const raw = await cache.read(
      JSON.stringify(query),
      result.rows[0].version,
      async () =>
        (await db.query<{ version: string; body: string }>(query)).rows[0],
    );
    if (!raw) throw Error("Report data unavailable");
    state = ensureGovernance(
      Object.fromEntries(
        Object.entries(JSON.parse(raw)).filter(([, v]) => v !== null),
      ) as Store,
    );
  }
  if (report === "dashboard" || report === "customers") {
    state.customerAnalyses ??= permitted
      ? (customerSeed.analyses as CustomerAnalysis[])
      : [];
  }
  return state;
}

import type { Pool, PoolClient } from "pg";
import type { Store } from "./types";

// Never cache schema selection across a cutover or rollback. Writers probe
// after the advisory lock. Report reads include this check in the version probe.
export const moduleProbe = "to_regclass('diam_dashboard_modules') IS NOT NULL";

export async function hasModules(db: Pool | PoolClient) {
  const result = await db.query<{ modular: boolean }>(
    `SELECT ${moduleProbe} AS modular`,
  );
  return result.rows[0].modular;
}

// Only application-defined Store keys enter SQL. A separate scalar subquery
// avoids rebuilding a shared jsonb object and de-TOASTing unselected values.
export function moduleValue(key: keyof Store, agingOnly = false) {
  if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(key)) throw Error("Invalid store field");
  const column = agingOnly && key === "batches" ? "aging_history" : "value";
  return `(SELECT ${column} FROM diam_dashboard_modules m WHERE m.state_id=d.id AND m.field='${key}')`;
}

export function moduleFrom(keys: (keyof Store)[], agingOnly = false) {
  const columns = keys.map(
    (key) => `nullif(${moduleValue(key, agingOnly)},'null'::jsonb) AS "${key}"`,
  );
  // OFFSET 0 keeps repeated uses of a field in a report from repeating its read.
  return `diam_dashboard_heads d CROSS JOIN LATERAL (SELECT ${columns.join(", ")} OFFSET 0) f`;
}

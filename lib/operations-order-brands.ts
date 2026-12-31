import { canViewSalesTeam } from "./sales-team-scope";
import type { User } from "./types";
import type { ReportFile } from "./operations-analysis";
import type { OperationsWorkflowRecord as Row } from "./sales-operations-workflow-types";
import { operationsStageTotals } from "./sales-operations-workflow";

export type JobBrandDirectory = {
  file: string;
  sheet: string;
  source: string;
  codes: Record<string, string>;
  // Before the order parser stored IC, recover the prefix only for the same original workbook.
  legacy: Record<string, Record<string, string>>;
};

export function matchOrderBrands(
  orders: Row[],
  reports: ReportFile[],
  user: User,
  directory?: JobBrandDirectory,
  origins?: WeakMap<Row, string>,
) {
  const index = new Map<string, string | null>();
  for (const { rows } of reports)
    for (const row of rows) {
      const sku = row.sku?.trim(),
        brand = row.brand?.trim();
      if (
        !sku ||
        !brand ||
        !canViewSalesTeam(user, row.team) ||
        /^(?:none|null|n\/a|—|-|未分配|unknown)$/i.test(brand)
      )
        continue;
      const previous = index.get(sku);
      if (previous === undefined) index.set(sku, brand);
      else if (previous?.toUpperCase() !== brand.toUpperCase())
        index.set(sku, null);
    }
  return orders.map((row) => {
    const exact = index.get(row.item?.trim() ?? "");
    // null is explicit conflicting evidence. Only an absent SKU match can fall back.
    if (exact === null || row.brand) return row;
    if (exact) return { ...row, brand: exact };
    if (!directory) return row;
    const source = origins?.get(row);
    const prefix =
      row.jobPrefix ??
      (source ? directory.legacy[source]?.[row.sourceRow] : undefined);
    const brand =
      prefix && Object.hasOwn(directory.codes, prefix)
        ? directory.codes[prefix]
        : undefined;
    return brand ? { ...row, brand } : row;
  });
}
export function orderBrands(rows: Row[], limit = 6) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = row.brand ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const group = (key: string, lines: Row[], other = false) => ({
    key,
    other,
    ...operationsStageTotals(lines),
  });
  const ranked = Array.from(groups)
    .filter(([name]) => name)
    .map(([name, lines]) => group(name, lines))
    .sort(
      (a, b) =>
        (b.kEUR ?? -Infinity) - (a.kEUR ?? -Infinity) ||
        a.key.localeCompare(b.key),
    );
  const unknown = groups.has("") ? [group("", groups.get("")!)] : [];
  const tail = ranked.slice(limit);
  return {
    detail: [...ranked, ...unknown],
    visible: [
      ...ranked.slice(0, limit),
      ...(tail.length
        ? [
            group(
              "",
              tail.flatMap((r) => groups.get(r.key)!),
              true,
            ),
          ]
        : []),
      ...unknown,
    ],
  };
}

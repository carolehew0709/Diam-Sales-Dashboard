import type { User } from "./types";
import { canViewSalesTeam } from "./sales-team-scope";
export const reports = [
  "transitDDC",
  "transitDEHK",
  "stock",
  "freight",
] as const;
export type Report = (typeof reports)[number];
export interface Entry {
  month: number;
  team: string;
  brand: string;
  value: number | null;
  quantity: number | null;
  billed?: number;
  sku?: string;
  name?: string;
  lot?: string;
  warehouse?: string;
  line?: number;
  issue?: number[];
  days?: number;
  band?: number;
  doc?: string;
}
export interface ReportFile {
  year: number;
  file: string;
  sheet: string;
  source: string;
  rows: Entry[];
}
export function allowedReports(section: string, ddc: boolean, dhk: boolean) {
  return reports.filter((r) =>
    section === "goods-on-the-way"
      ? (r === "transitDDC" && ddc) || (r === "transitDEHK" && dhk)
      : section === "finished-goods"
        ? ddc && r === "stock"
        : section === "freight" && ddc && dhk && r === "freight",
  );
}
function distinct(rows: Entry[], key: "doc" | "sku") {
  return new Set(rows.map((r) => r[key]).filter(Boolean)).size;
}
function sum(rows: Entry[], field: "value" | "quantity" | "billed") {
  const known = rows.flatMap((r) => r[field] ?? []);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}
export function summary(rows: Entry[], stock: boolean) {
  const value = sum(rows, "value"),
    quantity = sum(rows, "quantity"),
    billed = sum(rows, "billed");
  const aged = (limit: number) =>
    value === null
      ? null
      : rows.reduce(
          (s, r) => s + ((r.band ?? -1) >= limit ? (r.value ?? 0) : 0),
          0,
        );
  return {
    value,
    quantity,
    billed,
    count: rows.length,
    missing: rows.filter((r) => r.value === null).length,
    noQty: rows.filter((r) => r.quantity === null).length,
    delta: value !== null && billed !== null ? value - billed : null,
    coverage: value && billed !== null ? billed / value : null,
    unit: quantity && value !== null ? value / quantity : null,
    docs: distinct(rows, "doc"),
    skus: distinct(rows, "sku"),
    age:
      value && rows[0]?.days !== undefined
        ? rows.reduce((s, r) => s + (r.value ?? 0) * (r.days ?? 0), 0) / value
        : null,
    risk: aged(stock ? 2 : 3),
    older: aged(4),
    over360:
      stock &&
      value !== null &&
      rows.every((r) => r.days != null || r.value === null)
        ? rows.reduce(
            (n, r) => n + ((r.days ?? 0) > 360 ? (r.value ?? 0) : 0),
            0,
          )
        : null,
  };
}
export type Stats = ReturnType<typeof summary>;
function group(rows: Entry[], key: keyof Entry) {
  const map = new Map<string, Entry[]>();
  for (const r of rows) {
    const k = String(r[key]);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return map;
}
export function analyzeReport(
  report: Report,
  source: ReportFile,
  user: User,
  team: string,
) {
  const { rows, ...meta } = source;
  const permitted = rows.filter((r) => canViewSalesTeam(user, r.team));
  const teams = [...new Set(permitted.map((r) => r.team))].sort();
  const stock = report === "stock",
    freight = report === "freight";
  const measure = (a: Entry[]) => summary(a, stock);
  const months = group(permitted, "month");
  const slice = (a: Entry[]) => (team ? a.filter((r) => r.team === team) : a);
  const series = [...months.keys()]
    .map(Number)
    .sort((a, b) => a - b)
    .map((month) => {
      const all = months.get(String(month))!,
        current = slice(all),
        prior = months.get(String(month - 1)) ?? [];
      function rank(set: Entry[], previous: Entry[], key: keyof Entry) {
        const old = group(previous, key);
        return [...group(set, key)]
          .map(([label, part]) => ({
            label,
            name: part[0].name,
            brand: part[0].brand,
            skuTeams:
              key === "sku"
                ? [...new Set(part.map((r) => r.team.trim()))].sort()
                : undefined,
            stats: measure(part),
            previous: sum(old.get(label) ?? [], "value"),
          }))
          .sort(
            (a, b) =>
              (b.stats.value ?? -Infinity) - (a.stats.value ?? -Infinity),
          );
      }
      const sku = stock ? rank(current, [], "sku") : [];
      const issues = stock ? current.filter((r) => r.issue?.length) : [];
      return {
        month,
        total: measure(all),
        stats: measure(current),
        teams: rank(current, slice(prior), "team"),
        brands: rank(current, slice(prior), "brand"),
        bands: freight
          ? []
          : Array.from({ length: stock ? 5 : 6 }, (_, i) =>
              measure(current.filter((r) => r.band === i)),
            ),
        sku: sku.slice(0, 20),
        slow: sku
          .filter((r) => r.stats.risk)
          .sort((a, b) => b.stats.risk! - a.stats.risk!)
          .slice(0, 15),
        issues: issues.slice(0, 100),
        checks: [10, 11, 12, 13, 44].map((k) =>
          measure(issues.filter((r) => r.issue?.includes(k))),
        ),
        matrix: freight
          ? [...group(current, "brand")].map(([label, part]) => ({
              label,
              values: (team ? [team] : teams).map((t) =>
                sum(
                  part.filter((r) => r.team === t),
                  "value",
                ),
              ),
            }))
          : [],
      };
    });
  return { report, ...meta, teams, selectedTeam: team, series };
}
export type Analysis = ReturnType<typeof analyzeReport>;

export function composition(month: Analysis["series"][number], limit: number) {
  const groups = month.brands.filter((r) => r.stats.value !== null);
  const parts = groups
    .slice(0, limit)
    .map((r) => ({ name: r.label, value: r.stats.value! }));
  if (groups.length > limit)
    parts.push({
      name: "",
      value: groups.slice(limit).reduce((s, r) => s + r.stats.value!, 0),
    });
  return parts.map((p) => ({
    ...p,
    share: month.stats.value ? p.value / month.stats.value : null,
  }));
}
export function periodShare(
  report: Analysis,
  key: "value" | "billed",
  amount: number | null,
) {
  const values = report.series
    .map((m) => m.stats[key])
    .filter((n): n is number => n !== null);
  const total = values.reduce((a, b) => a + b, 0);
  return amount !== null && total ? amount / total : null;
}

export function operationsThousands(value: number | null) {
  return value === null ? null : value / 1000;
}

/** Display precision only. Money and unit prices here are already in kRMB. */
export function formatStockValue(
  locale: string,
  field: "amount" | "price" | "days",
  value: number | null,
) {
  if (value == null) return "—";
  const digits = { amount: 1, price: 2, days: 0 }[field];
  return value.toLocaleString(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function combinedTransit(
  ddc: ReportFile,
  hk: ReportFile,
  user: User,
  team: string,
  rate: number,
) {
  if (ddc.year !== hk.year) return null;
  const months = (file: ReportFile) =>
    new Set(
      file.rows
        .filter((r) => canViewSalesTeam(user, r.team))
        .map((r) => r.month),
    );
  const cn = months(ddc),
    de = months(hk);
  const rows = [
    ...ddc.rows
      .filter((r) => de.has(r.month))
      .map((r) => ({ ...r, value: r.value === null ? null : r.value / rate })),
    ...hk.rows.filter((r) => cn.has(r.month)),
  ];
  return {
    ...analyzeReport(
      "transitDEHK",
      {
        ...hk,
        rows,
        file: [...new Set([ddc.file, hk.file])].join(" + "),
        sheet: ddc.sheet + " + " + hk.sheet,
      },
      user,
      team,
    ),
    fx: rate,
  };
}

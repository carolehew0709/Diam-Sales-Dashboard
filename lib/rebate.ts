export type RebateRow = {
  entity: "DDC" | "DEHK";
  month: number;
  team: string;
  customer: string;
  group: string;
  brand: string;
  sales: number | null;
  value: number;
  count: number;
  missing: number;
};
export type RebateSource = { file: string; year: number; rows: RebateRow[] };
export type Dimension =
  "month" | "team" | "customer" | "brand" | "group" | "entity";
export function ratio(value: number | null, base: number | null) {
  return value === null || !base ? null : value / base;
}
export function growth(value: number | null, previous: number | null) {
  const r = ratio(value, previous);
  return r === null ? null : r - 1;
}
export function rebateStats(rows: RebateRow[]) {
  let sales: number | null = null,
    value = 0,
    count = 0,
    missing = 0;
  for (const row of rows) {
    if (row.sales !== null) sales = (sales ?? 0) + row.sales;
    value += row.value;
    count += row.count;
    missing += row.missing;
  }
  return {
    sales,
    value,
    count,
    missing,
    rate: ratio(value, sales),
    customers: new Set(rows.map((r) => r.customer)).size,
  };
}
export function breakdown(rows: RebateRow[], key: Dimension) {
  const groups = new Map<string, RebateRow[]>();
  for (const row of rows) {
    const label = String(row[key]);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(row);
  }
  return [...groups]
    .map(([label, part]) => ({
      label,
      groups: [...new Set(part.map((r) => r.group))].sort().join(" / "),
      brand: part[0].brand,
      ...rebateStats(part),
    }))
    .sort((a, b) =>
      key === "month"
        ? Number(a.label) - Number(b.label)
        : b.value - a.value || a.label.localeCompare(b.label),
    );
}
export function rebateMonths(rows: RebateRow[]) {
  const months = breakdown(rows, "month");
  return months.map((m) => {
    const prior = months.find((p) => Number(p.label) === Number(m.label) - 1);
    return {
      ...m,
      change: growth(m.value, prior?.value ?? null),
      salesChange: growth(m.sales, prior?.sales ?? null),
    };
  });
}

export function customerRateRanking(rows: RebateRow[], otherLabel: string) {
  const customers = breakdown(rows, "customer").sort(
    (a, b) =>
      (b.rate ?? -Infinity) - (a.rate ?? -Infinity) ||
      b.value - a.value ||
      a.label.localeCompare(b.label),
  );
  const rest = customers.slice(10);
  const names = new Set(rest.map((r) => r.label));
  const other = rest.length
    ? {
        label: otherLabel,
        groups: "",
        brand: "",
        ...rebateStats(rows.filter((r) => names.has(r.customer))),
      }
    : null;
  return {
    visible: other ? [...customers.slice(0, 10), other] : customers,
    rest,
    other,
  };
}

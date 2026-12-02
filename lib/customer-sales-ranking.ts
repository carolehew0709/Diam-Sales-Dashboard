import type { CustomerAnalysis } from "./graphics-types";
import { keyCustomerName, rankedCustomerProspect } from "./key-customers";
import { orderCustomerKey } from "./sales-teams";

type CustomerAmount = { customer: string; value: number };

export type CustomerSalesActualSource = {
  month: string;
  sourceFile: string;
  sourceRefs: string[];
  rows: CustomerAmount[];
};

export function customerSalesActuals(
  analysis: CustomerAnalysis,
): CustomerSalesActualSource {
  const fromSummary = analysis.customers.map(({ name, current }) => ({
    customer: keyCustomerName(name) ?? name,
    value: current,
  }));
  const summaryKeys = new Set(
    fromSummary.map(({ customer }) => orderCustomerKey(customer)),
  );
  const details = analysis.monthlyDetails;
  const fromDetails = (details?.rows ?? []).flatMap((row) => {
    const value = row.finance?.[analysis.year]?.actual ?? row.ytd[analysis.year];
    if (value == null || /^others?\b/i.test(row.name)) return [];
    const group =
      row.path[0] === "Key Customer" && row.path[1]
        ? keyCustomerName(row.path[1])
        : undefined;
    if (summaryKeys.has(orderCustomerKey(group ?? row.name))) return [];
    return [{ customer: row.name, value }];
  });
  const sourceRefs = [
    `${analysis.customerSheet}!A4:E${Math.max(4, ...analysis.customers.map(({ sourceRow }) => sourceRow)) + 1}`,
  ];
  if (details && fromDetails.length)
    sourceRefs.push(`${details.sourceSheet}!${details.sourceRange}`);
  return {
    month: analysis.month,
    sourceFile: analysis.sourceFile,
    sourceRefs,
    rows: [...fromSummary, ...fromDetails],
  };
}

type RankingRow = {
  name: string;
  sales: number | null;
  prospect: number | null;
  aliases: string[];
};

export function customerSalesRanking(
  prospects: readonly CustomerAmount[],
  actuals: readonly CustomerAmount[],
): RankingRow[] {
  const rows = new Map<string, RankingRow>();
  const entry = (name: string) => {
    const key = orderCustomerKey(name);
    const row = rows.get(key) ?? { name, sales: null, prospect: null, aliases: [] };
    rows.set(key, row);
    return row;
  };
  for (const { customer, value } of actuals) {
    const row = entry(customer);
    row.sales = (row.sales ?? 0) + value;
  }
  for (const { name, value, sources } of rankedCustomerProspect(prospects)) {
    const row = entry(name);
    row.prospect = (row.prospect ?? 0) + value;
    row.aliases = [...new Set([...row.aliases, ...sources])];
  }
  return [...rows.values()].sort(
    (a, b) =>
      (b.sales ?? -Infinity) - (a.sales ?? -Infinity) ||
      (b.prospect ?? -Infinity) - (a.prospect ?? -Infinity) ||
      a.name.localeCompare(b.name, "en"),
  );
}

import { lineYear } from "./fiscal-years";
import type { CustomerAnalysis } from "./graphics-types";
import { excludesGroupProspect } from "./intercompany";
import { keyCustomerName } from "./key-customers";
import { customerSalesActuals } from "./customer-sales-ranking";
import { orderCustomerKey } from "./sales-teams";
import type { Amount, OrderBookLine } from "./types";

export type CustomerSalesTrend = {
  name: string;
  year: number;
  actualMonth: string | null;
  actualSource: string | null;
  prospectWeeks: number[];
  prospectSource: string | null;
  points: {
    month: number;
    sales: Amount;
    prospect: Amount;
    cumulativeSales: Amount;
    cumulativeProspect: Amount;
  }[];
};

const months = Array.from({ length: 12 }, (_, index) => index);
const blank = () => months.map(() => null);
const financeKey = (name: string) =>
  orderCustomerKey(keyCustomerName(name) ?? name);

function completeAmount(values: (Amount | undefined)[]): Amount {
  if (!values.length || !values.every((value) => value != null)) return null;
  return values.reduce<number>((sum, value) => sum + value!, 0);
}

export function customerMonthlyProspect(
  lines: OrderBookLine[],
  name: string,
  year: number,
  channel?:string,
): Amount[] {
  const key = orderCustomerKey(name);
  const source = lines
    .filter(
      (line) =>
        (channel ? line.customerType.toLowerCase()===channel && !!line.product && orderCustomerKey(line.product)===key : line.customer?.trim() && financeKey(line.customer) === key) &&
        !excludesGroupProspect(line, year),
    )
    .map((line) => lineYear(line, year))
    .filter((period) => period.total !== null);
  return months.map((index) =>
    completeAmount(source.map(({ monthly }) => monthly[index])),
  );
}

export function customerMonthlySales(
  source: CustomerAnalysis | undefined,
  name: string,
) {
  const details = source?.monthlyDetails;
  if (!source)
    return { monthly: blank(), actualMonth: null, actualSource: null };
  const key = orderCustomerKey(name);
  const actuals = customerSalesActuals(source);
  const expected = completeAmount(
    actuals.rows
      .filter((row) => orderCustomerKey(row.customer) === key)
      .map(({ value }) => value),
  );
  if (expected === null)
    return { monthly: blank(), actualMonth: null, actualSource: null };
  const actualSource = [actuals.sourceFile, ...actuals.sourceRefs].join(" · ");
  const grouped = source.customers.some((row) => financeKey(row.name) === key);
  const rows =
    details?.rows.filter((row) => {
      if (row.ytd[source.year] == null) return false;
      const group =
        row.path[0] === "Key Customer" && row.path[1]
          ? keyCustomerName(row.path[1])
          : undefined;
      return orderCustomerKey((grouped && group) || row.name) === key;
    }) ?? [];
  const cutoff = details?.cutoffMonth ?? 0;
  const monthly = months.map((index) =>
    index < cutoff
      ? completeAmount(rows.map((row) => row.monthly[source.year]?.[index]))
      : null,
  );
  const total = completeAmount(monthly.slice(0, cutoff));
  return {
    monthly:
      total !== null && Math.abs(expected - total) < 1e-6 ? monthly : blank(),
    actualMonth: source.month,
    actualSource,
  };
}

export function customerTrendPoints(sales: Amount[], prospect: Amount[]) {
  let cumulativeSales: Amount = 0;
  let cumulativeProspect: Amount = 0;
  return months.map((index) => {
    const monthlySales = sales[index] ?? null;
    const monthlyProspect = prospect[index] ?? null;
    cumulativeSales = completeAmount([cumulativeSales, monthlySales]);
    cumulativeProspect = completeAmount([cumulativeProspect, monthlyProspect]);
    return {
      month: index + 1,
      sales: monthlySales,
      prospect: monthlyProspect,
      cumulativeSales,
      cumulativeProspect,
    };
  });
}

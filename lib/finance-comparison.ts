import type { CustomerAnalysis } from "./graphics-types";
import { orderCustomerKey } from "./sales-teams";
import {
  monthlyFinanceDetails,
  type customerMonthlyView,
} from "./customer-monthly";
import type { CustomerMonthlyDetails } from "./graphics-types";
export type FinanceView = ReturnType<typeof customerMonthlyView>;
export type Channel = "all" | "external" | "group";
export function inChannel(
  row: CustomerMonthlyDetails["rows"][number],
  channel: Channel,
) {
  return (
    channel === "all" ||
    (row.path[0] === "Intergroup") === (channel === "group")
  );
}
export function financeTeams(
  details: CustomerMonthlyDetails,
  budgets: FinanceView["approvedTeamBudgets"],
  channel: Channel,
) {
  const year = details.years[1],
    approved =
      channel === "all" ? budgets.find((p) => p.year === year) : undefined;
  const rows = details.rows.filter((r) => inChannel(r, channel));
  const teams = [
    ...new Set([
      ...details.rows.map((r) => r.team || "__unassigned__"),
      ...(approved?.rows.map((r) => r.name) ?? []),
    ]),
  ].sort(
    (a, b) =>
      Number(a === "__unassigned__") - Number(b === "__unassigned__") ||
      a.localeCompare(b, "en"),
  );
  return [...teams, ""].map((name) => {
    const f = monthlyFinanceDetails(
      { ...details, rows },
      { year, team: name, category: "", subgroup: "", customer: "" },
    );
    const actual = f?.actual ?? null,
      plan = approved
        ? name
          ? (approved.rows.find((r) => r.name === name)?.budget ?? null)
          : approved.total
        : (f?.budget ?? null);
    return {
      name,
      actual,
      plan,
      rate: plan && actual !== null ? actual / plan : null,
    };
  });
}

export function known(values: (number | null | undefined)[]) {
  const ns = values.filter((n): n is number => n != null);
  return ns.length ? ns.reduce((a, b) => a + b, 0) : null;
}
export function financialCustomers(
  source: CustomerAnalysis,
  year: number,
  channel: Channel,
  customer: string,
) {
  const details = source.monthlyDetails;
  if (!details?.financeYear) return;
  const all = details.rows.filter(
    (r) => inChannel(r, channel) && (customer === "all" || r.name === customer),
  );
  const cutoff = year === source.year ? details.cutoffMonth : null;
  const rows = [...new Set(all.map((r) => r.name))].map((name) => {
    const matches = all.filter((r) => r.name === name);
    const periods = [year - 1, year].map((y) => {
      const full =
        y < source.year || (y === source.year && details.cutoffMonth === 12);
      const months = Array.from({ length: 12 }, (_, i) =>
        full || (y === source.year && i < details.cutoffMonth)
          ? known(matches.map((r) => r.monthly[y]?.[i]))
          : null,
      );
      const actual = known(matches.map((r) => r.finance?.[y]?.actual));
      return {
        months,
        ytd:
          cutoff === null
            ? y === source.year
              ? actual
              : null
            : y === year
              ? actual
              : known(matches.map((r) => r.ytd[y])),
        actual: full ? actual : null,
        budget: known(matches.map((r) => r.finance?.[y]?.budget)),
      };
    });
    return {
      name,
      group: matches.every((r) => r.path[0] === "Intergroup")
        ? matches[0].path[1] || "Intergroup Other Customers"
        : "",
      periods,
    };
  });
  return {
    year,
    cutoff,
    month: source.month,
    evidence: [
      source.sourceFile,
      details.sourceSheet + "!" + details.sourceRange,
    ].join(" · "),
    rows,
    forecasts:
      customer === "all" && year === source.year
        ? source.breakdown
            .filter((b) => b.name.startsWith("Intergroup "))
            .map((b) => ({ name: b.name, value: b.values[2] }))
        : [],
  };
}
export type CustomerFinance = NonNullable<
  ReturnType<typeof financialCustomers>
>;
export function rankedFinance(
  data: CustomerFinance,
  channel: Channel,
  prospects: Record<string, number>,
  other: string,
) {
  const scope = data.rows.filter(
    (r) => channel === "all" || (channel === "group") === !!r.group,
  );
  type Rows = typeof scope;
  const aggregate = (name: string, rows: Rows) => {
    const period = (i: number) => ({
      ytd: known(rows.map((r) => r.periods[i].ytd)),
      actual: known(rows.map((r) => r.periods[i].actual)),
      budget: known(rows.map((r) => r.periods[i].budget)),
      months: Array.from({ length: 12 }, (_, m) =>
        known(rows.map((r) => r.periods[i].months[m])),
      ),
    });
    const current = period(1),
      prior = period(0);
    const rate =
      current.budget && current.ytd !== null
        ? current.ytd / current.budget
        : null;
    const growth =
      prior.ytd && current.ytd !== null ? current.ytd / prior.ytd - 1 : null;
    const forecast =
      channel === "group"
        ? (data.forecasts.find((f) => f.name === name)?.value ?? null)
        : null;
    const prospect = known(
      rows.map(
        (r) =>
          prospects[
            (r.group ? "group:" : "external:") + orderCustomerKey(r.name)
          ],
      ),
    );
    return { name, current, prior, rate, growth, forecast, prospect };
  };
  if (channel === "group")
    return [
      "Intergroup D3",
      "Intergroup FR",
      "Intergroup Other Customers",
    ].flatMap((k) => {
      const matches = scope.filter((r) => r.group === k);
      return matches.length ? [aggregate(k, matches)] : [];
    });
  const rank = (r: Rows[number]) =>
    (data.cutoff === null ? r.periods[1].budget : r.periods[1].ytd) ??
    -Infinity;
  const sorted = [...scope].sort(
    (a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name),
  );
  const n = channel === "all" ? 10 : 5;
  return [
    ...sorted.slice(0, n).map((r) => aggregate(r.name, [r])),
    ...(sorted.length > n ? [aggregate(other, sorted.slice(n))] : []),
  ];
}

export function selectedFinancialCustomer(
  finance: CustomerFinance | undefined,
  prospects: Record<string, number>,
  name?: string,
) {
  if (!finance || !name || name === "all") return;
  const row = finance.rows.find((r) => r.name === name);
  if (!row) return;
  const prospect =
    prospects[(row.group ? "group:" : "external:") + orderCustomerKey(name)] ??
    null;
  const sales = row.periods[1].ytd;
  return {
    sales,
    prospect,
    budget: row.periods[1].budget,
    base: prospect !== null && sales !== null ? prospect + sales : null,
    source: finance.evidence,
    month: finance.month,
  };
}

export function financeRanking(
  source: CustomerFinance,
  prospects: Record<string, number>,
) {
  return source.rows
    .map((r) => ({
      name: r.name,
      sales: r.periods[1].ytd,
      prospect:
        prospects[
          (r.group ? "group:" : "external:") + orderCustomerKey(r.name)
        ] ?? null,
      aliases: [r.name],
    }))
    .filter((r) => r.sales !== null || r.prospect !== null)
    .sort(
      (a, b) =>
        (b.sales ?? -Infinity) - (a.sales ?? -Infinity) ||
        (b.prospect ?? -Infinity) - (a.prospect ?? -Infinity) ||
        a.name.localeCompare(b.name),
    );
}

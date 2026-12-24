import { splitPannyTeam } from "./team-names";
import { entities } from "./entities";
import { canView } from "./permissions";
import { orderCustomerKey } from "./sales-teams";
import { approvedTeamBudgetsForScope } from "./approved-team-budgets";
import type { CustomerMonthlyDetails } from "./graphics-types";
import type { Filters, Store, User } from "./types";

export function customerMonthlyView(
  state: Pick<Store, "customerAnalyses" | "approvedTeamBudgets">,
  user: User,
  filters: Filters,
) {
  const permitted = user.salesTeamPermissions === undefined && ["dhk", "dcp", "ddc"].every((id) =>
    entities.some((e) => e.id === id && canView(user, e)),
  );
  const scopeMatches =
    ["China", "APAC"].includes(filters.region) &&
    filters.bu === "all" &&
    filters.entity === "all" &&
    filters.salesType === "all" &&
    (!filters.salesTeam || filters.salesTeam === "all") &&
    (!filters.customer || filters.customer === "all");
  const source =
    permitted && scopeMatches
      ? (state.customerAnalyses ?? [])
          .filter(
            (a) =>
              a.monthlyDetails &&
              (a.year === filters.year ||
                a.monthlyDetails.financeYear === filters.year) &&
              a.entityIds.length === 3 &&
              ["dhk", "ddc", "dcp"].every((id) => a.entityIds.includes(id)),
          )
          .sort(
            (a, b) =>
              Number(b.year === filters.year) -
                Number(a.year === filters.year) ||
              b.month.localeCompare(a.month),
          )[0]
      : undefined;
  return {
    permitted,
    scopeMatches,
    approvedTeamBudgets: permitted && scopeMatches
      ? approvedTeamBudgetsForScope(state, user, filters)
      : [],
    source: source
      ? {
          month: source.month,
          year: source.year,
          sourceFile: source.sourceFile,
          details: {...source.monthlyDetails!,rows:source.monthlyDetails!.rows.map(r=>({...r,team:splitPannyTeam(r.team)}))},
        }
      : null,
  };
}
export type MonthlyDetailFilters = {
  year: number;
  team: string;
  category: string;
  subgroup: string;
  customer: string;
};
export function monthlyDetailRows(
  details: CustomerMonthlyDetails,
  filters: Partial<MonthlyDetailFilters>,
) {
  return details.rows.filter(
    (row) =>
      (!filters.team || (row.team || "__unassigned__") === filters.team) &&
      (!filters.category || row.path[0] === filters.category) &&
      (!filters.subgroup || row.path[1] === filters.subgroup) &&
      (!filters.customer || row.name === filters.customer),
  );
}

export function monthlyDetailYears(details: CustomerMonthlyDetails) {
  return details.financeYear === undefined
    ? details.years
    : [...details.years, details.financeYear];
}

export function monthlyDetailCustomer(
  details: CustomerMonthlyDetails,
  team: string,
  customer: string,
) {
  const key = orderCustomerKey(customer);
  return (
    monthlyDetailRows(details, { team }).find(
      (row) => orderCustomerKey(row.name) === key,
    )?.name ?? customer
  );
}

function sumFinanceAmounts(amounts: (number | null | undefined)[]) {
  const known = amounts.filter((amount): amount is number => amount != null);
  return known.length ? known.reduce((total, amount) => total + amount, 0) : null;
}

function monthlyAnnualBudget(
  rows: CustomerMonthlyDetails["rows"],
  year: number,
) {
  return sumFinanceAmounts(rows.map((row) => row.finance?.[year]?.budget));
}

export function dimensionSourceAnnualBudget(
  state: Store,
  user: User,
  filters: Filters,
) {
  const team = filters.salesTeam === "all" ? "" : (filters.salesTeam ?? "");
  const customer = filters.customer === "all" ? "" : (filters.customer ?? "");
  if (!team && !customer) return undefined;
  const { source } = customerMonthlyView(state, user, {
    ...filters,
    salesTeam: "all",
    customer: "all",
  });
  if (!source || !monthlyDetailYears(source.details).includes(filters.year))
    return undefined;
  const rows = monthlyDetailRows(source.details, {
    team,
    customer: customer
      ? monthlyDetailCustomer(source.details, team, customer)
      : "",
  });
  const amount = monthlyAnnualBudget(rows, filters.year);
  if (amount === null) return undefined;
  return {
    amount,
    sourceFile: source.sourceFile,
    sourceSheet: source.details.sourceSheet,
  };
}

export function monthlyFinanceDetails(
  details: CustomerMonthlyDetails,
  filters: MonthlyDetailFilters,
) {
  if (
    details.financeYear === undefined ||
    !monthlyDetailYears(details).includes(filters.year)
  )
    return undefined;
  const year = filters.year;
  const rows = monthlyDetailRows(details, filters);
  const [priorYear, currentYear] = details.years;
  const actualThroughMonth =
    year === priorYear ? 12 : year === currentYear ? details.cutoffMonth : null;
  let actualToDate = 0;
  let targetToDate = 0;
  const points = Array.from({ length: 12 }, (_, i) => {
    const actual =
      actualThroughMonth !== null && i < actualThroughMonth
        ? sumFinanceAmounts(rows.map((row) => row.monthly[year]?.[i]))
        : null;
    const target = sumFinanceAmounts(
      rows.map((row) => row.finance?.[year]?.monthlyTarget?.[i]),
    );
    return {
      month: i + 1,
      actual,
      cumulativeActual: actual === null ? null : (actualToDate += actual),
      target,
      cumulativeTarget: target === null ? null : (targetToDate += target),
    };
  });
  return {
    actualThroughMonth,
    actual: sumFinanceAmounts(rows.map((row) => row.finance?.[year]?.actual)),
    budget: monthlyAnnualBudget(rows, year),
    annualTarget: sumFinanceAmounts(rows.map((row) => row.finance?.[year]?.target)),
    points,
  };
}
export function monthlyDetailPoints(
  details: CustomerMonthlyDetails,
  filters: MonthlyDetailFilters,
) {
  const rows = monthlyDetailRows(details, filters);
  let ytd = 0,
    known = true;
  return Array.from({ length: 12 }, (_, i) => {
    // A row without any actuals in this year does not create unknown activity in other rows.
    const applicable = rows.filter((r) => r.ytd[filters.year] != null);
    const monthly =
      i < details.cutoffMonth &&
      applicable.length &&
      applicable.every((r) => r.monthly[filters.year]?.[i] != null)
        ? applicable.reduce((n, r) => n + r.monthly[filters.year][i]!, 0)
        : null;
    if (monthly === null) known = false;
    else ytd += monthly;
    return { month: i + 1, monthly, ytd: known ? ytd : null };
  });
}

export function monthlySalesComparison(
  source: ReturnType<typeof customerMonthlyView>["source"],
  year: number,
) {
  const priorYear = year - 1;
  if (
    !source ||
    ![year, priorYear].every((period) => source.details.years.includes(period))
  )
    return undefined;
  const scope = { team: "", category: "", subgroup: "", customer: "" };
  const current = monthlyDetailPoints(source.details, { ...scope, year });
  const prior = monthlyDetailPoints(source.details, {
    ...scope,
    year: priorYear,
  });
  const last = source.details.cutoffMonth - 1;
  if (current[last]?.ytd == null || prior[last]?.ytd == null) return undefined;
  return {
    current,
    prior,
    priorYear,
    cutoffMonth: source.details.cutoffMonth,
    sourceFile: source.sourceFile,
    sourceSheet: source.details.sourceSheet,
    sourceRange: source.details.sourceRange,
  };
}

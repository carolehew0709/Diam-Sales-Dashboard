import {teamActualView} from "./team-actuals";
import { teamReportingState, retainedTeamView } from "./team-reporting";
import { policyState } from "./governance";
import { reportingPeriod, availableReportingWeeks, reportingMonthClosed } from './reporting-period';
import { lineYear, latestFiscalSnapshot, sourceYear } from "./fiscal-years";
import { excludesGroupProspect, reportingState } from "./intercompany";
import {
  applyApprovedBudget,
  approvedAnnualBudget,
  pending2027Budgets,
} from "./annual-budgets";
import { applyReportingOverrides } from "./reporting-overrides";
import { entities, regions, matchesRegion } from "./entities";
import { canView, canAccessModule } from "./permissions";
import {
  salesTeamState,
  teamName,
  orderCustomerName,
  orderCustomerKey,
  teamOrderbookSummary,
} from "./sales-teams";
import { scopeSalesSources } from "./sales-team-scope";
import { approvedTeamBudgetsForScope } from "./approved-team-budgets";
import { salesGraphicSeries } from "./sales-graphics";
import { customerAnalysisView } from "./customer-analysis";
import { customerMonthlyProspect } from "./customer-sales-trend";
import {
  customerMonthlyView,
  dimensionSourceAnnualBudget,
  monthlySalesComparison,
} from "./customer-monthly";
import { monthlyPerformanceAxis } from "./performance-chart";
import { monthlyTargetView } from "./monthly-target";
import type {
  Amount,
  Filters,
  Snapshot,
  Store,
  User,
  Split,
  SalesType,
  MonthlySalesClose,
} from "./types";
export const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const defaultFilters: Filters = {
  week: 0,
  salesTeam: "all",
  customer: "all",
  region: "China",
  bu: "all",
  entity: "all",
  year: 2026,
  scenario: "Sales + Prospect",
  salesType: "all",
};
export function filtersFrom(url: URL): Filters {
  return {
    week: /^(?:[1-9]|[1-4]\d|5[0-3])$/.test(url.searchParams.get('week')??'') ? Number(url.searchParams.get('week')) : 0,
    salesTeam: url.searchParams.get("salesTeam") || "all",
    customer: url.searchParams.get("customer") || "all",
    region: url.searchParams.get("region") ?? "China",
    bu:
      url.searchParams.get("bu") === "DHK"
        ? "DEHK"
        : (url.searchParams.get("bu") ?? "all"),
    entity: url.searchParams.get("entity") ?? "all",
    year: /^20\d{2}$/.test(url.searchParams.get("year") ?? "")
      ? Number(url.searchParams.get("year"))
      : 2026,
    scenario:
      url.searchParams.get("scenario") === "Sales"
        ? "Sales"
        : "Sales + Prospect",
    salesType: ["external", "group"].includes(
      url.searchParams.get("salesType") ?? "",
    )
      ? (url.searchParams.get("salesType") as SalesType)
      : "all",
  };
}
export const sumKnown = (values: Amount[]): Amount =>
  values.some((v) => v !== null)
    ? values.reduce<number>((a, v) => a + (v ?? 0), 0)
    : null;
export const sumComplete = (values: Amount[]): Amount =>
  values.length && values.every((v) => v !== null)
    ? values.reduce<number>((a, v) => a + v!, 0)
    : null;
export const splitValue = (split: Split, type: SalesType): Amount =>
  type === "all" ? sumComplete([split.external, split.group]) : split[type];
export function entityMetric(
  s: Snapshot | undefined,
  filters: Filters,
  entityId = s?.entityId,
  monthlyClose?: MonthlySalesClose,
) {
  if (s && !s.teamScope)
    s = applyReportingOverrides(applyApprovedBudget(s), filters.salesType);
  const future = !!s && filters.year === s.year + 1,
    type = filters.salesType;
  const policy = !s?.teamScope
    ? s?.policyMetrics?.[`${filters.year}:${type}`]
    : undefined;
  const sales =
    policy?.sales ??
    (s && !future ? splitValue(s.turnover, type) : s ? 0 : null);
  const unallocatedNext =
    future && (s?.nextOrderbookOverride != null || policy?.orderbook != null);
  const orderbook =
    policy?.orderbook ??
    (unallocatedNext && type === "all"
      ? s!.nextOrderbookOverride!
      : s
        ? splitValue(future ? s.nextOrderbook : s.orderbook, type)
        : null);
  const base =
    policy?.annual ??
    (policy?.sales !== undefined || policy?.orderbook !== undefined
      ? sumComplete([sales, orderbook])
      : s &&
          !future &&
          s.year === 2026 &&
          s.entityId === "ddc" &&
          s.ddcAnnualTotal !== undefined &&
          type === "all"
        ? s.ddcAnnualTotal
        : s && !future && s.baseOverride !== null
          ? type === "all"
            ? s.baseOverride
            : null
          : sumComplete([sales, orderbook]));
  const prospect =
    policy?.prospect ??
    (s && type === "all" ? (future ? s.nextProspect : s.prospect) : null);
  const entityBudgetAllowed =
    !s?.teamScope &&
    (filters.salesTeam ?? "all") === "all" &&
    (filters.customer ?? "all") === "all";
  const policyBudget = entityBudgetAllowed
    ? s?.managedBudgets?.[`${filters.year}:${type}`]
    : undefined;
  const approvedBudget =
    entityId && entityBudgetAllowed && !s?.managedBudgets
      ? approvedAnnualBudget(entityId, filters.year, type)
      : undefined;
  const pendingBudget = policyBudget
    ? policyBudget.pending
    : entityBudgetAllowed &&
      filters.year === 2027 &&
      !!entityId &&
      entityId in pending2027Budgets;
  const budget = s?.teamActualSource?.year === filters.year ? splitValue(s.teamActualSource.budget,type) : policyBudget
    ? policyBudget.value
    : (approvedBudget ??
      (pendingBudget
        ? 0
        : s && entityBudgetAllowed && type === "all"
          ? future
            ? s.nextAnnualBudget
            : s.annualBudget
          : null));
  const budgetComplete = budget !== null && !pendingBudget;
  const budgetComparable = budgetComplete || pendingBudget;
  const scenarioComplete =
    base !== null && (filters.scenario === "Sales" || prospect !== null);
  const scenario =
    base === null
      ? null
      : base + (filters.scenario === "Sales" ? 0 : (prospect ?? 0));
  const monthSales = s && !future ? splitValue(s.monthTurnover, type) : null,
    monthEstimate = s && !future ? splitValue(s.monthEstimate, type) : null;
  const remaining =
    monthSales !== null && monthEstimate !== null
      ? Math.max(0, monthEstimate - monthSales)
      : null;
  const monthly = months.map((label, i) => {
    const ob =
      unallocatedNext && type === "all"
        ? null
        : s
          ? splitValue(
              {
                external: (future ? s.nextMonthlyOrderbook : s.monthlyOrderbook)
                  .external[i],
                group: (future ? s.nextMonthlyOrderbook : s.monthlyOrderbook)
                  .group[i],
              },
              type,
            )
          : null;
    const closedSales = monthlyClose?.monthly[i];
    const invoiced = closedSales ?? (s && !future && i < s.month
      ? splitValue({
          external: s.monthlySales.external[i],
          group: s.monthlySales.group[i],
        }, type)
      : null);
    const actual = s && (future || i >= s.month) ? 0 : invoiced;
    const base = closedSales ?? (
      s && !future && s.monthlyBaseOverride && type === "all"
        ? s.monthlyBaseOverride[i]
        : sumComplete([actual, ob]));
    const upside = s && !future && type === "all" ? s.monthlyProspect[i] : null;
    return {
      label,
      sales: invoiced,
      base,
      prospect: upside,
      scenario:
        filters.scenario === "Sales" || closedSales !== undefined
          ? base
          : sumComplete([base, upside]),
      budget: s && !future && type === "all" ? s.monthlyBudget[i] : null,
      orderbook: ob,
    };
  });
  // Anchor the current cumulative point to YTD + current-month OB; don't allocate YTD across missing historical months.
  const cumulative = monthly.map((m, i) => {
    let base = sumComplete(monthly.slice(0, i + 1).map((x) => x.base));
    const closed = i < (monthlyClose?.monthly.length ?? 0);
    if (s && !future && !monthlyClose && !s.monthlyBaseOverride && i >= s.month - 1)
      base = sumComplete([
        sales,
        ...monthly.slice(s.month - 1, i + 1).map((x) => x.orderbook),
      ]);
    const p = sumComplete(monthly.slice(monthlyClose?.monthly.length ?? 0, i + 1).map((x) => x.prospect));
    return {
      label: m.label,
      sales: !s || future || i >= s.month
        ? null
        : i === s.month - 1 && !monthlyClose
          ? sales
          : sumComplete(monthly.slice(0, i + 1).map((x) => x.sales)),
      base,
      scenario: filters.scenario === "Sales" || closed ? base : sumComplete([base, p]),
      budget: sumComplete(monthly.slice(0, i + 1).map((x) => x.budget)),
    };
  });
  return {
    sales,
    orderbook,
    base,
    prospect,
    scenario,
    scenarioComplete,
    budget,
    budgetComplete,
    budgetComparable,
    coverage:
      budgetComparable && budget !== null && budget > 0 && base !== null
        ? base / budget
        : null,
    gap:
      budgetComparable && budget !== null && base !== null
        ? base - budget
        : null,
    remaining,
    monthSales,
    monthEstimate,
    monthly,
    cumulative,
  };
}
export type Metric = ReturnType<typeof entityMetric>;
export function actualSalesForYear(
  row: { snapshot?: Snapshot; metrics: Metric },
  filters: Pick<Filters, "year" | "salesType">,
): Amount {
  const approvedSales = !row.snapshot?.teamScope
    ? row.snapshot?.policyMetrics?.[`${filters.year}:${filters.salesType}`]?.sales
    : undefined;
  if (approvedSales !== undefined) return approvedSales;
  return row.snapshot?.year === filters.year ? row.metrics.sales : null;
}

export function selectedSalesScenario(
  row: { snapshot?: Snapshot; metrics: Metric },
  filters: Filters,
): Amount {
  return filters.scenario === "Sales" ? actualSalesForYear(row, filters) : row.metrics.base;
}

/** First-row display only; never changes annual KPI or scenario calculations. */
export function chinaStripAmount(
  row: { snapshot?: Snapshot; metrics: Metric },
  filters: Filters,
): Amount {
  if (filters.scenario === "Sales") {
    return filters.year === 2026 &&
      row.snapshot?.year === filters.year &&
      row.snapshot?.policyMetrics?.[`${filters.year}:${filters.salesType}`]?.sales === undefined &&
      filters.salesType === "all" &&
      row.snapshot?.salesCardValue !== undefined
      ? row.snapshot.salesCardValue
      : actualSalesForYear(row, filters);
  }
  return filters.year === 2026 &&
    filters.salesType === "all" &&
    row.snapshot?.entityId === "dcp" &&
    row.snapshot.sourceCells.dcpReporting
    ? row.metrics.sales
    : row.metrics.base;
}
export function combine(metrics: Metric[], showKnownBudget = false): Metric {
  const total = (
    key:
      | "sales"
      | "orderbook"
      | "base"
      | "prospect"
      | "scenario"
      | "remaining"
      | "monthSales"
      | "monthEstimate",
  ) => sumKnown(metrics.map((m) => m[key]));
  const completeBudget = metrics.every((m) => m.budgetComplete)
    ? sumComplete(metrics.map((m) => m.budget))
    : null;
  const comparableBudget = metrics.every((m) => m.budgetComparable)
    ? sumComplete(metrics.map((m) => m.budget))
    : null;
  const budget = showKnownBudget
    ? sumKnown(metrics.map((m) => m.budget))
    : completeBudget;
  // Coverage and Gap always compare the complete annual Sales + OB base, excluding Prospect.
  const completeBase = sumComplete(metrics.map((m) => m.base));
  const scenarioComplete =
    metrics.length > 0 && metrics.every((m) => m.scenarioComplete)
      ? sumComplete(metrics.map((m) => m.scenario))
      : null;
  return {
    sales: total("sales"),
    orderbook: total("orderbook"),
    base: total("base"),
    prospect: total("prospect"),
    scenario: total("scenario"),
    scenarioComplete: scenarioComplete !== null,
    budget,
    budgetComplete: completeBudget !== null,
    budgetComparable: comparableBudget !== null,
    coverage:
      comparableBudget !== null && comparableBudget > 0 && completeBase !== null
        ? completeBase / comparableBudget
        : null,
    gap:
      comparableBudget !== null && completeBase !== null
        ? completeBase - comparableBudget
        : null,
    remaining: total("remaining"),
    monthSales: total("monthSales"),
    monthEstimate: total("monthEstimate"),
    monthly: months.map((label, i) => ({
      label,
      sales: sumComplete(metrics.map((m) => m.monthly[i].sales)),
      base: sumComplete(metrics.map((m) => m.monthly[i].base)),
      prospect: sumComplete(metrics.map((m) => m.monthly[i].prospect)),
      scenario: sumComplete(metrics.map((m) => m.monthly[i].scenario)),
      budget: sumComplete(metrics.map((m) => m.monthly[i].budget)),
      orderbook: sumComplete(metrics.map((m) => m.monthly[i].orderbook)),
    })),
    cumulative: months.map((label, i) => ({
      label,
      sales: sumComplete(metrics.map((m) => m.cumulative[i].sales)),
      base: sumComplete(metrics.map((m) => m.cumulative[i].base)),
      scenario: sumComplete(metrics.map((m) => m.cumulative[i].scenario)),
      budget: sumComplete(metrics.map((m) => m.cumulative[i].budget)),
    })),
  };
}
export function getDashboardSnapshot(
  state: Store,
  user: User,
  filters: Filters,
  { includeHistory = true, customerTrendName,customerTrendChannel }: {
    includeHistory?: boolean;
    customerTrendName?: string;customerTrendChannel?:string;
  } = {},
) {
  const teamRestricted = user.salesTeamPermissions !== undefined;
  state = scopeSalesSources(state, user);
  const availableWeeks = availableReportingWeeks(state, user, filters);
  state=reportingPeriod(state,filters.week);
  const approvedTeamBudget = approvedTeamBudgetsForScope(state, user, filters)
    .find((plan) => plan.year === filters.year);
  const actualTeams=teamActualView(state,user,filters);
  const retainedTeams = retainedTeamView(state,user,filters);
  state = teamReportingState(state,filters,teamRestricted);
  state = reportingState(
    policyState(state, filters.salesType),
    filters.salesType,
  );
  const allowed = entities.filter((e) => canView(user, e));
  const sourcePeriods = new Map(allowed.map(e => [e.id, latestFiscalSnapshot(state,e.id,filters.year)]));
  const dimensionLines = state.lines.filter(
    (line) =>
      allowed.some(
        (e) =>
          e.id === line.entityId &&
          matchesRegion(e, filters.region) &&
          (filters.bu === "all" || filters.bu === e.businessUnit),
      ) &&
      (filters.entity === "all" || filters.entity === line.entityId) &&
      (filters.salesType === "all" ||
        line.customerType.toLowerCase() === filters.salesType) &&
      line.year === sourcePeriods.get(line.entityId)?.year &&
      line.week === sourcePeriods.get(line.entityId)?.week,
  );
  const salesTeams = [
    ...new Set(dimensionLines.map((line) => teamName(line.salesTeam))),
  ].sort();
  const customerLabels = new Map<string, string>();
  for (const line of [...dimensionLines].sort(
    (a, b) => Number(b.entityId === "dhk") - Number(a.entityId === "dhk"),
  )) {
    if (line.customerType.toLowerCase() !== "external") continue;
    if (
      filters.salesTeam &&
      filters.salesTeam !== "all" &&
      teamName(line.salesTeam) !== filters.salesTeam
    )
      continue;
    const name = orderCustomerName(line);
    if (!customerLabels.has(orderCustomerKey(name)))
      customerLabels.set(orderCustomerKey(name), name);
  }
  const financeSource=customerMonthlyView(state,user,{...filters,region:"China",salesType:"all",entity:"all",bu:"all",salesTeam:"all",customer:"all"}).source;
const useFinanceList=!!financeSource?.details.financeYear && filters.region==="China" && filters.bu==="all" && filters.entity==="all" && (filters.salesTeam??"all")==="all";
const customers=useFinanceList?[...new Set(financeSource.details.rows.filter(r=>filters.salesType==="all"||(filters.salesType==="group")===(r.path[0]==="Intergroup")).map(r=>r.name))].sort():[...customerLabels.values()].sort();
  state = salesTeamState(state, filters.salesTeam, filters.customer, teamRestricted);
  const metricFilters = teamRestricted && (filters.salesTeam ?? "all") === "all"
    ? { ...filters, salesTeam: "__authorized__" } : filters;
  const dimensionScoped =
    teamRestricted || (filters.salesTeam ?? "all") !== "all" ||
    (filters.customer ?? "all") !== "all";
  const monthlyCloseFor = (
    snapshot: Snapshot | undefined,
    salesType: SalesType,
  ) =>
    snapshot?.year === filters.year && salesType === "all" && !dimensionScoped
      ? state.monthlySalesCloses?.find(
          (close) =>
            close.entityId === snapshot.entityId &&
            close.year === snapshot.year &&
            close.monthly.length <=
              snapshot.month - (reportingMonthClosed(snapshot) ? 0 : 1),
        )
      : undefined;
  const latest = (id: string) => latestFiscalSnapshot(state, id, filters.year);
  const rows = allowed.map((entity) => {
    const raw = latest(entity.id);
    const snapshot = raw
      ? raw.teamScope
        ? raw
        : applyApprovedBudget(raw)
      : undefined;
    const monthlyClose = monthlyCloseFor(snapshot, filters.salesType);
    return {
      entity,
      snapshot,
      monthlyClose,
      metrics: entityMetric(snapshot, metricFilters, entity.id, monthlyClose),
    };
  });
  const actualKpi = (teamRestricted || (!!filters.salesTeam && filters.salesTeam !== 'all')) && (!filters.customer || filters.customer==='all') && state.teamActualData?.year===filters.year;
  const scopedRows = actualKpi && rows.some(r=>r.snapshot?.teamActualSource && matchesRegion(r.entity,filters.region)) ? rows.filter(r=>r.snapshot?.teamActualSource) : rows;
  const actualKpiSource = scopedRows!==rows ? {week:state.teamActualData!.reportingWeek ?? "—",month:state.teamActualData!.month,year:state.teamActualData!.year,file:state.teamActualData!.sourceFile,entities:scopedRows.filter(r=>matchesRegion(r.entity,filters.region)).map(r=>r.entity.code).join(' / '),prospectWeeks:[...new Set(scopedRows.filter(r=>matchesRegion(r.entity,filters.region)).map(r=>r.snapshot!.week))].map(w=>'W'+w).join(' / ')} : null;
  const selected = scopedRows.filter(
    (r) =>
      matchesRegion(r.entity, filters.region) &&
      (filters.bu === "all" ||
        r.entity.businessUnit === filters.bu ||
        (filters.bu === "DHK" && r.entity.id === "dhk")) &&
      (filters.entity === "all" || r.entity.id === filters.entity),
  );
  const combineSelected = (metrics: Metric[]) =>
    combine(metrics, filters.year === 2027);
  const totals = combineSelected(selected.map((r) => r.metrics));
  if (approvedTeamBudget && filters.salesTeam && filters.salesTeam !== "all") {
    const budget = approvedTeamBudget.total;
    const base = sumComplete(selected.map((r) => r.metrics.base));
    totals.budget = budget;
    totals.budgetComplete = true;
    totals.budgetComparable = true;
    totals.coverage = base !== null && budget > 0 ? base / budget : null;
    totals.gap = base !== null ? base - budget : null;
  }
  const china = scopedRows.filter((r) => r.entity.reportingRegion === "China");
  const chinaTotal = combineSelected(china.map((r) => r.metrics));
  const regionRows = scopedRows.filter((r) =>
    matchesRegion(r.entity, filters.region),
  );
  const regionTotal = combineSelected(regionRows.map((r) => r.metrics));
  const comparisonSource =
    filters.region === "China"
      ? customerMonthlyView(state, user, filters).source
      : null;
  const salesComparison =
    comparisonSource &&
    selected.every(
      ({ snapshot }) =>
        snapshot?.year === filters.year &&
        (snapshot.month > comparisonSource.details.cutoffMonth ||
          (snapshot.month === comparisonSource.details.cutoffMonth &&
            reportingMonthClosed(snapshot))),
    )
      ? monthlySalesComparison(comparisonSource, filters.year)
      : undefined;
  const salesTypes = ["all", "external", "group"] as const;
  // Reuse the scoped source snapshots. entityMetric reapplies the sales-type
  // rules (including the preserved DCP External source), and the monthly close is All-only.
  const variants = new Map(
    regionRows.map((row) => [
      row.entity.id,
      salesTypes.map((salesType) =>
        salesType === filters.salesType
          ? row.metrics
          : entityMetric(
              row.snapshot,
              { ...metricFilters, salesType },
              row.entity.id,
              monthlyCloseFor(row.snapshot, salesType),
            ),
      ),
    ]),
  );
  const performanceAxes = {
    total: monthlyPerformanceAxis(
      salesTypes.map((_, i) =>
        combineSelected(selected.map((row) => variants.get(row.entity.id)![i])),
      ),
      dimensionScoped,
    ),
    byEntity: Object.fromEntries(
      [...variants].map(([id, metrics]) => [
        id,
        monthlyPerformanceAxis(metrics, dimensionScoped),
      ]),
    ),
  };
  const weeks = [
    ...new Set(selected.flatMap((r) => (r.snapshot ? [actualKpiSource ? r.snapshot.teamActualSource?.week ?? r.snapshot.week : r.snapshot.week] : []))),
  ].sort((a, b) => a - b);
  const visibleLines = state.lines.filter(
    (l) =>
      selected.some(
        (r) =>
          r.entity.id === l.entityId &&
          r.snapshot?.week === l.week &&
          r.snapshot?.year === l.year,
      ) &&
      (filters.salesType === "all" ||
        l.customerType.toLowerCase() === filters.salesType),
  );
  const financeProspects:Record<string,number>=Object.create(null);
  if(useFinanceList)for(const l of dimensionLines){
    if(!l.product?.trim()||excludesGroupProspect(l,filters.year))continue;
    if(filters.customer&&filters.customer!=="all"&&orderCustomerKey(l.product)!==orderCustomerKey(filters.customer))continue;
    const key=l.customerType.toLowerCase()+":"+orderCustomerKey(orderCustomerName(l));
    const v=lineYear(l,filters.year).total;
    if(v!=null)financeProspects[key]=(financeProspects[key]??0)+v;
  }
  const commercial = Object.entries(
    visibleLines.reduce<Record<string, number>>((a, l) => {
      const value = lineYear(l, filters.year).total;
      const customer = l.customer?.trim();
      if (customer && value != null && !excludesGroupProspect(l, filters.year))
        a[customer] = (a[customer] ?? 0) + value;
      return a;
    }, Object.create(null)),
  )
    .map(([customer, value]) => ({ customer, value }))
    .sort((a, b) => b.value - a.value);
  const buGroups = [...new Set(selected.map((r) => r.entity.businessUnit))].map(
    (bu) => ({
      name: bu,
      metrics: combineSelected(
        selected
          .filter((r) => r.entity.businessUnit === bu)
          .map((r) => r.metrics),
      ),
    }),
  );
  const checks = selected.flatMap((r) =>
    !r.snapshot
      ? [{ entity: r.entity.code, message: "Source workbook not supplied" }]
      : r.snapshot.findings.map((message) => ({
          entity: r.entity.code,
          message,
        })),
  );
  if (filters.year === 2027 && !teamRestricted)
    checks.push(
      ...selected
        .filter((r) =>
          r.snapshot?.managedBudgets
            ? r.snapshot.managedBudgets[`2027:${filters.salesType}`]?.pending
            : r.entity.id in pending2027Budgets,
        )
        .map((r) => ({
          entity: r.entity.code,
          message: "FY2027 annual budget pending; displayed as 0",
        })),
    );
  checks.push(
    ...selected
      .filter((r) => r.snapshot && r.snapshot.year < filters.year)
      .map((r) => ({
        entity: r.entity.code,
        message: `FY${filters.year} uses FY${r.snapshot!.year} outlook; actual-year source not yet supplied`,
      })),
  );
  const partialKeys = (
    ["sales", "orderbook", "base", "prospect", "scenario", "remaining"] as const
  ).filter((key) =>
    selected.some(
      (r) =>
        r.metrics[key] === null ||
        (key === "scenario" && !r.metrics.scenarioComplete),
    ),
  );
  const history = includeHistory ? selected.map((r) => ({
    entity: r.entity,
    records: (actualKpiSource ? [] : state.snapshots)
      .filter(
        (s) =>
          s.entityId === r.entity.id &&
          s.year === sourceYear(state, r.entity.id, filters.year),
      )
      .sort((a, b) => a.week - b.week)
      .map((s) => ({ week: s.week, value: entityMetric(s, metricFilters).scenario })),
  })) : [];
  const salesTypeTotal = (salesType: "external" | "group") => {
    const scope = { ...metricFilters, salesType };
    return sumKnown(selected.map(({ snapshot }) =>
      snapshot
        ? selectedSalesScenario({ snapshot, metrics: entityMetric(snapshot, scope) }, scope)
        : null,
    ));
  };
  return {
    availableWeeks,
    latestCustomerAnalysis: customerAnalysisView(state, user, filters),
    availableYears: [
      ...new Set(
        state.snapshots
          .filter((s) => allowed.some((e) => e.id === s.entityId))
          .flatMap((s) => [s.year, s.year + 1]),
      ),
    ].sort(),
    filters,
    graphics: {
      invoiceProgress: invoiceProgress(state,user,filters),
      monthlyTarget: monthlyTargetView(state, user, filters),
      performanceAxes,
      salesComparison,
      series: salesGraphicSeries(
        state,
        selected.map((r) => r.entity),
        filters,
      ),
      teams: retainedTeams?.teams ?? teamOrderbookSummary(visibleLines, filters.year),
      teamSource: retainedTeams?.source,
      teamActuals:actualTeams,
      approvedTeamBudget,
      teamKpiSource:actualKpiSource,
      dimensionSourceAnnualBudget:
        dimensionScoped && !approvedTeamBudget && totals.budget === null
          ? dimensionSourceAnnualBudget(state, user, filters)
          : undefined,
    },
    salesTeams:[...new Set([
      ...(retainedTeams?.names ?? salesTeams),
      ...(actualTeams?.names ?? []),
      ...(approvedTeamBudget?.rows.map(({ name }) => name) ?? []),
    ])].sort(),
    customers,financeProspects,hasIndependentFinance:!!financeSource?.details.financeYear,useFinanceList,
    entities: allowed,
    regions: regions.filter((region) =>
      allowed.some((entity) => matchesRegion(entity, region)),
    ),
    rows: selected,
    totals,
    china,
    chinaTotal,
    regionRows,
    regionTotal,
    buGroups,
    weeks,
    checks,
    partialKeys,
    commercial,
    ...(customerTrendName
      ? { customerTrendProspect: customerMonthlyProspect(visibleLines, customerTrendName, filters.year,customerTrendChannel) }
      : {}),
    history,
    revision: state.revision,
    latestDataUpdate:
      state.dataUpdatedAt ??
      state.audit.filter((a) => a.action === "publish").at(-1)?.at ??
      null,
    latestPublish:
      state.audit.filter((a) => a.action === "publish").at(-1)?.at ?? null,
    sourceCount: selected.filter((r) => r.snapshot).length,
    external: salesTypeTotal("external"),
    group: salesTypeTotal("group"),
  };
}
export type Dashboard = ReturnType<typeof getDashboardSnapshot>;
export function formatK(value: Amount) {
  return value === null
    ? "—"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
        value,
      );
}
export function percent(value: Amount) {
  return value === null ? "Review" : `${(value * 100).toFixed(0)}%`;
}
/** Stable calendar date in APAC reporting time; never the browser refresh date. */
export function formatUpdateDate(value: string | null, locale: string = "en") {
  if (!value || Number.isNaN(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en-US", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

export function invoiceProgress(state: Store,user: User,filters: Filters) {
  const report=state.salesOperationsInvoiceFollowUp;
  if(!report?.reportWeek || !report.period.startsWith(filters.year+"-") ||
    !canAccessModule(user,"overview") || user.salesTeamPermissions!==undefined ||
    !["APAC","China"].includes(filters.region) || filters.bu!=="all" || filters.entity!=="all" ||
    filters.salesType!=="all" || (filters.salesTeam && filters.salesTeam!=="all") ||
    (filters.customer && filters.customer!=="all") ||
    !["dhk","ddc"].every(id=>entities.some(e=>e.id===id && canView(user,e)))) return;
  const values=({forecast,approved}:{forecast:number;approved:number})=>({forecast,approved,rate:forecast>0?approved/forecast:null});
  return {period:report.period,week:report.reportWeek,source:report.source.file+" · "+report.invoices.source.sheet+"!"+report.invoices.source.range,
    total:values(report.invoices.total),rows:report.invoices.rows.map(r=>({team:r.team,...values(r)}))};
}

import {financialCustomers} from "./finance-comparison";
import { entities } from "./entities";
import { canView } from "./permissions";
import type { Store, User, Filters } from "./types";
import { orderCustomerKey } from "./sales-teams";
import { customerSalesActuals } from "./customer-sales-ranking";

export function customerAnalysisSelection(
  state: Partial<Store>,
  user: User,
  filters: Filters,
  month?: string | null,
) {
  const permitted = user.salesTeamPermissions === undefined && ["dhk", "dcp", "ddc"].every((id) =>
    entities.some((e) => e.id === id && canView(user, e)),
  );
  const scopeMatches =
    ["APAC", "China"].includes(filters.region) &&
    filters.bu === "all" &&
    filters.entity === "all" &&
    filters.salesType === "all" &&
    (!filters.salesTeam || filters.salesTeam === "all") &&
    (!filters.customer || filters.customer === "all");
  const records =
    permitted && scopeMatches
      ? (state.customerAnalyses ?? []).filter(
          (r) =>
            r.year === filters.year &&
            r.entityIds.length === 3 &&
            ["dhk", "dcp", "ddc"].every((id) => r.entityIds.includes(id)),
        )
      : [];
  const months = [...new Set(records.map((r) => r.month))].sort().reverse();
  const selected = month || months[0];
  const source = records.find((r) => r.month === selected);
  return { permitted, scopeMatches, months, source };
}

export function mixDetails(source: NonNullable<ReturnType<typeof customerAnalysisSelection>["source"]>) {
  return source.breakdown.map(({name})=>{
    const rows = source.monthlyDetails?.rows.filter(r=>r.path.includes(name)) ?? [];
    const customers = name==="Key Customer" ? source.customers.map(c=>({name:c.name, prior:c.prior,current:c.current})) :
      [...new Set(rows.map(r=>r.name))].map(customer=>{
        const sum=(year:number)=>{
          const amounts=rows.filter(r=>r.name===customer).map(r=>{
            const months=r.monthly[year]?.slice(0,source.monthlyDetails!.cutoffMonth);
            return months?.length && months.every(v=>v!==null) ? months.reduce<number>((a,n)=>a+(n??0),0) : null;
          }).filter((n):n is number=>n!=null);
          return amounts.length? amounts.reduce((a,b)=>a+b,0):null;
        };
        return {name:customer,prior:sum(source.priorYear),current:sum(source.year)};
      });
    return {name,customers};
  });
}

export function customerAnalysisView(
  state: Partial<Store>,
  user: User,
  filters: Filters,
  month?: string | null,
) {
  const { permitted, scopeMatches, months, source } = customerAnalysisSelection(
    state, user, filters, month,
  );
  const financial=permitted&&filters.region==="China"&&filters.entity==="all"&&filters.bu==="all"&&(filters.salesTeam??"all")==="all"?
(state.customerAnalyses??[]).filter(a=>a.monthlyDetails?.financeYear&&(a.year===filters.year||a.monthlyDetails.financeYear===filters.year)&&(!month||a.month===month)&&a.entityIds.length===3&&["dhk","ddc","dcp"].every(id=>a.entityIds.includes(id))).sort((a,b)=>b.month.localeCompare(a.month))[0]:undefined;
const customerScoped = !!filters.customer && filters.customer !== "all";
  const customers = source?.customers.filter((row) => !customerScoped || orderCustomerKey(row.name) === orderCustomerKey(filters.customer!));
  let analysis = null;
  if (source && customers?.length) {
    const { monthlyDetails: _monthlyDetails, ...summary } = source;
    analysis = { ...summary, mix: customerScoped ? [] : mixDetails(source), customers, breakdown: customerScoped ? [] : source.breakdown };
  }
  return {
    permitted,
    scopeMatches,
    months,
    finance:financial?financialCustomers(financial,filters.year,filters.salesType,filters.customer??"all"):undefined,
    customerScoped,
    customer: filters.customer ?? "all",
    referenceTotal: source?.breakdown.reduce((sum, row) => sum + row.values[3], 0) ?? null,
    rankingActuals:
      source && filters.region === "China" ? customerSalesActuals(source) : null,
    analysis,
  };
}

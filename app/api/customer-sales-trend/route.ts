import { api, ApiError, currentUser } from "@/lib/auth";
import { customerAnalysisSelection } from "@/lib/customer-analysis";
import {
  customerMonthlySales,
  customerTrendPoints,
  type CustomerSalesTrend,
} from "@/lib/customer-sales-trend";
import { filtersFrom, getDashboardSnapshot } from "@/lib/dashboard";
import { weeklySourceReference } from "@/lib/fiscal-years";
import { canAccessModule } from "@/lib/permissions";
import { readReport } from "@/lib/report-reader";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return api(async () => {
    const user = await currentUser();
    if (!canAccessModule(user, "overview"))
      throw new ApiError(403, "common.noAccess");
    const url = new URL(request.url);
    const name = url.searchParams.get("name")?.trim();
    const month = url.searchParams.get("month");
    if (
      !name ||
      name.length > 500 ||
      (month && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
    )
      throw new ApiError(400, "commercial.customerTrendError");
    const state = await readReport("dashboard", user);
    const revision = url.searchParams.get("revision");
    if (revision !== null && revision !== String(state.revision))
      throw new ApiError(409, "commercial.customerTrendError");
    const filters = filtersFrom(url);
    const { source } = customerAnalysisSelection(state, user, filters, month);
    const { monthly, actualMonth, actualSource } = customerMonthlySales(
      filters.region === "China" ? source : undefined,
      name,
    );
    const dashboard = getDashboardSnapshot(state, user, filters, {
      includeHistory: false,
      customerTrendName: name,
    });
    const weeklySources = dashboard.rows.flatMap(({ snapshot }) =>
      snapshot ? [weeklySourceReference(snapshot)] : [],
    );
    const data: CustomerSalesTrend = {
      name,
      year: filters.year,
      actualMonth,
      actualSource,
      prospectWeeks: dashboard.weeks,
      prospectSource: [...new Set(weeklySources)].join("; ") || null,
      points: customerTrendPoints(
        monthly,
        dashboard.customerTrendProspect ?? [],
      ),
    };
    return { ok: true, data };
  });
}

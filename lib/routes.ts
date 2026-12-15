import { isLocale, type Locale, type MessageKey } from "./i18n";
export const salesPages = [
  "overview",
  "sales-team",
  "customer",
  "management-checks",
] as const;
export type SalesPage = (typeof salesPages)[number];
export const salesPageLabels: Record<SalesPage, MessageKey> = {
  overview: "nav.overview",
  "sales-team": "team.label",
  customer: "common.customer",
  "management-checks": "nav.checks",
};
export const pipelineSections = ["overview", "by-salesperson", "by-customer"] as const;
export type PipelineSection = (typeof pipelineSections)[number];
export const pipelineSectionLabels: Record<PipelineSection, MessageKey> = {
  overview: "pipeline.section.overview",
  "by-salesperson": "pipeline.section.bySalesperson",
  "by-customer": "pipeline.section.byCustomer",
};
export function resolvePipelineSection(
  value: string,
): PipelineSection | undefined {
  if (value === "details") return "by-salesperson";
  if (
    value === "sales-status" ||
    value === "contributions" ||
    value === "forecast"
  )
    return "overview";
  return pipelineSections.find((section) => section === value);
}
export const salesOperationSections = [
  "overview",
  "goods-on-the-way",
  "finished-goods",
  "rebate",
  "freight",
] as const;
export type SalesOperationSection = (typeof salesOperationSections)[number];
export function resolveSalesOperationSection(
  value: string,
): SalesOperationSection | undefined {
  if (value === "stock-reserve" || value === "exchange") return "overview";
  return salesOperationSections.find((section) => section === value);
}
export const departmentPages = [
  "sales",
  "engineering",
  "logistics",
  "extra-tools",
] as const;
export type DepartmentPage = (typeof departmentPages)[number];

export function isDepartmentPage(value: string): value is DepartmentPage {
  return departmentPages.some((page) => page === value);
}
export const pages = [
  "home",
  ...departmentPages,
  "suppliers-portal",
  "engineering-dashboard",
  "freight-quotation",
  "logistics-statistics",
  ...salesPages,
  "ar-aging",
  "pipeline",
  "sales-operations",
  "quotation",
  "analysis",
  "business-units",
  "imports",
  "admin",
  "login",
] as const;
export type Page = (typeof pages)[number];
export function isSalesPage(value: unknown): value is SalesPage {
  return typeof value === "string" && salesPages.includes(value as SalesPage);
}
export const dashboardSections = [
  "overview",
  "analysis",
  "business-units",
  "sales-team-section",
  "customer-section",
  "management-checks",
] as const;
export type DashboardSection = (typeof dashboardSections)[number];
export function isDashboardSection(value: string): value is DashboardSection {
  return dashboardSections.includes(value as DashboardSection);
}
export function sectionPath(locale: Locale, section: DashboardSection) {
  if (section === "sales-team-section") return pagePath(locale, "sales-team");
  if (section === "customer-section") return pagePath(locale, "customer");
  if (isSalesPage(section)) return pagePath(locale, section);
  return `${pagePath(locale, "overview")}#${section}`;
}
export function isPage(value: unknown): value is Page {
  return typeof value === "string" && pages.includes(value as Page);
}
export function pagePath(locale: Locale, page: Page) {
  return `/${locale}/${page}`;
}
export function pipelineSectionPath(locale: Locale, section: PipelineSection) {
  const root = pagePath(locale, "pipeline");
  return section === "overview" ? root : `${root}/${section}`;
}
export function salesOperationSectionPath(locale: Locale, section: SalesOperationSection) {
  const root = pagePath(locale, "sales-operations");
  return section === "overview" ? root : `${root}/${section}`;
}
export function parsePagePath(path: string): {
  locale: Locale;
  page: Page;
  pipelineSection?: PipelineSection;
  salesOperationSection?: SalesOperationSection;
} | null {
  const parts = path.split("/").filter(Boolean);
  const [locale, page, section] = parts;
  if (!isLocale(locale) || !isPage(page)) return null;
  if (parts.length === 2) return { locale, page };
  if (parts.length === 3 && page === "pipeline") {
    const pipelineSection = resolvePipelineSection(section);
    if (pipelineSection) return { locale, page, pipelineSection };
  }
  if (parts.length === 3 && page === "sales-operations") {
    const salesOperationSection = resolveSalesOperationSection(section);
    if (salesOperationSection) return { locale, page, salesOperationSection };
  }
  return null;
}
// Every sign-in starts at the workspace, including stale login links with next.
export function loginDestination(locale: Locale): string {
  return pagePath(locale, "home");
}
export function switchLanguagePath(path: string, locale: Locale) {
  const url = new URL(path, "https://dashboard.invalid");
  const route = parsePagePath(url.pathname);
  if (url.pathname.split("/").filter(Boolean)[1] === "freight-offer")
    return `/${locale}/freight-offer${url.search}${url.hash}`;
  if (route?.page === "login") url.searchParams.delete("next");
  const translated = route?.pipelineSection
    ? pipelineSectionPath(locale, route.pipelineSection)
    : route?.salesOperationSection
      ? salesOperationSectionPath(locale, route.salesOperationSection)
      : pagePath(locale, route?.page ?? "home");
  return translated + url.search + url.hash;
}

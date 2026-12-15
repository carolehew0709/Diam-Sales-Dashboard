import { strict as assert } from "node:assert";
import { test } from "node:test";
import { canAccessPage } from "../lib/permissions";
import type { User } from "../lib/types";
import {
  departmentPages,
  pages,
  pagePath,
  parsePagePath,
  loginDestination,
  switchLanguagePath,
  sectionPath,
  isDashboardSection,
  salesPages,
  isSalesPage,
  pipelineSections,
  pipelineSectionPath,
  salesOperationSections,
  salesOperationSectionPath,
} from "../lib/routes";

test("Suppliers Portal is a home-level page restricted to active APAC administrators", () => {
  const apacAdmin: User = {
    id: "admin", name: "APAC Administrator", email: "admin@example.test",
    role: "superadmin", region: "APAC", crossRegionView: false, permissions: {},
  };
  assert.ok(!departmentPages.some((page: string) => page === "suppliers-portal"));
  assert.equal(canAccessPage(apacAdmin, "suppliers-portal"), true);
  for (const user of [
    { ...apacAdmin, disabled: true },
    { ...apacAdmin, systemIdentity: "apac-health" as const },
    { ...apacAdmin, region: "other" },
    { ...apacAdmin, role: "region_admin" as const },
    { ...apacAdmin, role: "editor" as const },
    { ...apacAdmin, role: "viewer" as const },
  ]) {
    assert.equal(canAccessPage(user, "suppliers-portal"), false);
  }
});
test("every page has a bilingual address", () => {
  for (const locale of ["en", "zh-CN"] as const)
    for (const page of pages)
      assert.deepEqual(parsePagePath(pagePath(locale, page)), { locale, page });
  for (const path of [
    "/",
    "/fr/overview",
    "/en/missing",
    "/en/admin/extra",
    "/en/brand",
    "/zh-CN/brand",
  ])
    assert.equal(parsePagePath(path), null);
});
test("language switch preserves page and URL state", () => {
  assert.equal(
    switchLanguagePath("/en/imports?draft=1#form", "zh-CN"),
    "/zh-CN/imports?draft=1#form",
  );
  assert.equal(loginDestination("zh-CN"), "/zh-CN/home");
});
test("Sales Operations module links preserve the section and language", () => {
  assert.deepEqual(salesOperationSections, [
    "overview",
    "goods-on-the-way",
    "finished-goods",
    "rebate",
    "freight",
  ]);
  for (const section of salesOperationSections.slice(1)) {
    const path = salesOperationSectionPath("en", section);
    assert.deepEqual(parsePagePath(path), {
      locale: "en",
      page: "sales-operations",
      salesOperationSection: section,
    });
    assert.equal(switchLanguagePath(`${path}?tab=detail`, "zh-CN"), `${salesOperationSectionPath("zh-CN", section)}?tab=detail`);
  }
  assert.equal(salesOperationSectionPath("en", "overview"), "/en/sales-operations");
  assert.equal(parsePagePath("/en/sales-operations/unsupported"), null);
});
test("retired Sales Operations links resolve to the overview", () => {
  for (const section of ["stock-reserve", "exchange"]) {
    const path = `/en/sales-operations/${section}`;
    assert.deepEqual(parsePagePath(path), {
      locale: "en",
      page: "sales-operations",
      salesOperationSection: "overview",
    });
    assert.equal(switchLanguagePath(path, "zh-CN"), "/zh-CN/sales-operations");
  }
});
test("login language switching drops stale return paths", () => {
  for (const next of [
    "/en/overview",
    "/en/overview#analysis",
    "/en/imports",
    "https://evil.test",
    "/en/login",
  ]) {
    assert.equal(
      switchLanguagePath("/en/login?next=" + encodeURIComponent(next), "zh-CN"),
      "/zh-CN/login",
    );
  }
});
test("dashboard deep links preserve anchors while sign-in starts at home", () => {
  assert.equal(
    sectionPath("en", "business-units"),
    "/en/overview#business-units",
  );
  assert.equal(
    switchLanguagePath("/en/overview#analysis", "zh-CN"),
    "/zh-CN/overview#analysis",
  );
  assert.equal(loginDestination("en"), "/en/home");
  assert.equal(isDashboardSection("imports"), false);
});

test("Sales subsections have independent pages and former anchors reach their destination", () => {
  assert.deepEqual(salesPages, [
    "overview",
    "sales-team",
    "customer",
    "management-checks",
  ]);
  assert.equal(sectionPath("en", "sales-team-section"), "/en/sales-team");
  assert.equal(sectionPath("en", "customer-section"), "/en/customer");
  assert.equal(
    sectionPath("zh-CN", "management-checks"),
    "/zh-CN/management-checks",
  );
  assert.equal(
    switchLanguagePath("/en/sales-team", "zh-CN"),
    "/zh-CN/sales-team",
  );
  assert.equal(isSalesPage("analysis"), false);
});

test("home is the default login destination and retains its locale", () => {
  assert.equal(loginDestination("zh-CN"), "/zh-CN/home");
  assert.equal(switchLanguagePath("/en/home", "zh-CN"), "/zh-CN/home");
  assert.equal(isDashboardSection("home"), false);
});

test("Pipeline section URLs share the Pipeline route and preserve the section across locales", () => {
  assert.deepEqual(pipelineSections, ["overview", "by-salesperson", "by-customer"]);
  assert.equal(pipelineSectionPath("en", "overview"), "/en/pipeline");
  for (const section of pipelineSections.filter(
    (item) => item !== "overview",
  )) {
    const path = pipelineSectionPath("en", section);
    assert.deepEqual(parsePagePath(path), {
      locale: "en",
      page: "pipeline",
      pipelineSection: section,
    });
    assert.equal(
      switchLanguagePath(path, "zh-CN"),
      pipelineSectionPath("zh-CN", section),
    );
  }
  assert.equal(parsePagePath("/en/pipeline/unknown"), null);
  assert.equal(parsePagePath("/en/pipeline/forecast/extra"), null);
});

test("Retired Pipeline links lead to the page that contains the moved content", () => {
  for (const section of ["sales-status", "contributions", "forecast"]) {
    const path = `/en/pipeline/${section}`;
    assert.equal(parsePagePath(path)?.pipelineSection, "overview");
    assert.equal(switchLanguagePath(path, "zh-CN"), "/zh-CN/pipeline");
  }
  const details = "/en/pipeline/details";
  assert.equal(parsePagePath(details)?.pipelineSection, "by-salesperson");
  assert.equal(switchLanguagePath(details, "zh-CN"), "/zh-CN/pipeline/by-salesperson");
});

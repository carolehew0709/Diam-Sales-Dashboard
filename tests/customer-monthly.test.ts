import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseCustomerMonthlyDetails } from "../lib/customer-monthly-parser";
import {
  monthlyDetailPoints,
  monthlyDetailRows,
  customerMonthlyView,
  monthlySalesComparison,
  monthlyDetailYears,
  monthlyFinanceDetails,
} from "../lib/customer-monthly";
import { defaultFilters, getDashboardSnapshot } from "../lib/dashboard";
import { replaceSlice } from "../lib/import-review";
import snapshots from "../data/apac-dashboard.json";
import type { CustomerAnalysis } from "../lib/graphics-types";
import type { Store, User } from "../lib/types";

function fixture(finance = false) {
  const ws: XLSX.WorkSheet = { "!ref": finance ? "A1:AR46" : "A1:AD46" };
  const cell = (r: number, c: number, v: string | number) => {
    ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })] = {
      t: typeof v === "number" ? "n" : "s",
      v,
    };
  };
  cell(31, 1, "TEAM");
  cell(31, 3, "2025 ACT");
  cell(31, 4, "2025 YTD");
  cell(31, 18, "2026 YTD");
  if (finance) {
    cell(31, 17, "2026 Budget");
    cell(31, 31, "2027 Target");
    cell(31, 32, "2027 Budget");
  }
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  months.forEach((m, i) => {
    cell(31, 5 + i, `2025 ${m}`);
    cell(31, 19 + i, `2026 ${m}`);
    if (finance) cell(31, 33 + i, `2027 ${m}`);
  });
  const rows: [string, string, number][] = [
    ["", "Key Customer", 3],
    ["Panny Team-S", "Sephora China", 1],
    ["Panny Team-L", "Sephora Asia", 2],
    ["", "Other Customers", 0],
    ["", "Other sparse", 0],
    ["", "Intergroup", 12],
    ["", "Intergroup D3", 3],
    ["Lily Team", "D3", 3],
    ["", "Intergroup FR", 4],
    ["Lynn Team", "France", 4],
    ["", "Intergroup Other Customers", 5],
    ["Elly Team", "Diam Europe", 5],
    ["", "Grand Total", 15],
  ];
  rows.forEach(([team, name, n], i) => {
    const r = i + 32;
    cell(r, 1, team);
    cell(r, 2, name);
    cell(r, 4, n * 10);
    cell(r, 18, n * 20);
    if (finance) {
      cell(r, 3, n * 12);
      cell(r, 17, n * 13);
      if (n) {
        cell(r, 31, n * 24);
        cell(r, 32, n * 19);
      }
    }
    months.forEach((_, m) => {
      if (n) {
        cell(r, 5 + m, n);
        if (m < 10) cell(r, 19 + m, n * 2);
        if (finance) cell(r, 33 + m, n * 2);
      }
    });
  });
  if (finance) {
    delete ws.C36;
    delete ws.D36;
    delete ws.Q36;
    delete ws.R36;
    cell(35, 32, 19);
    cell(36, 32, 19);
    cell(44, 32, 15 * 19 + 19);
  }
  return ws;
}

test("Approved annual team budgets survive workbook replacement and follow the China team scope", () => {
  const viewer: User = {
    id: "approved-team-budget-viewer",
    name: "Budget viewer",
    email: "budget-viewer@example.invalid",
    crossRegionView: false,
    role: "viewer",
    region: "APAC",
    permissions: { dhk: ["view"], ddc: ["view"], dcp: ["view"] },
  };
  const details = parseCustomerMonthlyDetails(
    fixture(true),
    "Details",
    2026,
    10,
  )!;
  const source = {
    month: "2026-10",
    year: 2026,
    sourceFile: "fixture.xlsx",
    entityIds: ["dhk", "ddc", "dcp"],
    monthlyDetails: details,
  } as CustomerAnalysis;
  const state = {
    version: 2,
    revision: 1,
    users: [],
    snapshots: [],
    lines: [],
    batches: [],
    audit: [],
    customerAnalyses: [source],
    approvedTeamBudgets: [
      {
        year: 2027,
        source: "Approved test budget",
        rows: [
          { name: "Panny Team-S", euros: 34123 },
          { name: "Panny Team-L", euros: 60000 },
        ],
      },
    ],
  } as Store;
  const filters = { ...defaultFilters, year: 2027 };
  const refreshed = structuredClone(source);
  refreshed.monthlyDetails!.rows[0].finance![2027].budget = 999;
  replaceSlice(state, ["customer:2026-10", "team-actual:current"], {
    snapshots: [],
    lines: [],
    customerAnalyses: [refreshed],
    receivables: [],
  });
  const dashboard = getDashboardSnapshot(state, viewer, {
    ...filters,
    salesTeam: "Panny Team-S",
  });
  assert.equal(dashboard.graphics.approvedTeamBudget?.total, 34.123);
  assert.equal(dashboard.graphics.approvedTeamBudget?.rows.length, 1);
  assert.equal(dashboard.totals.budget, 34.123);
  const monthly = customerMonthlyView(state, viewer, filters);
  assert.equal(monthly.approvedTeamBudgets[0]?.total, 94.123);
  assert.equal(monthly.source?.details.rows[0].finance?.[2027]?.budget, 999);
  assert.equal(
    getDashboardSnapshot(state, viewer, { ...filters, bu: "DDC" }).graphics
      .approvedTeamBudget,
    undefined,
  );
  assert.equal(
    getDashboardSnapshot(state, viewer, { ...filters, customer: "Sephora" })
      .graphics.approvedTeamBudget,
    undefined,
  );
  assert.deepEqual(
    customerMonthlyView(
      state,
      { ...viewer, permissions: { dhk: ["view"] } },
      filters,
    ).approvedTeamBudgets,
    [],
  );
});

test("Finance detail keeps annual Budget separate from monthly Target and reconciles filtered Actual against its source period", () => {
  const sheet = fixture(true);
  const details = parseCustomerMonthlyDetails(sheet, "Details", 2026, 10)!;
  assert.deepEqual(monthlyDetailYears(details), [2025, 2026, 2027]);
  assert.equal(details.sourceRange, "A31:AR44");
  const scope = {
    team: "Panny Team-S",
    customer: "Sephora China",
    category: "",
    subgroup: "",
  };
  const prior = monthlyFinanceDetails(details, { ...scope, year: 2025 })!;
  assert.equal(prior.actual, 12);
  assert.equal(prior.points.at(-1)?.cumulativeActual, 12);
  const current = monthlyFinanceDetails(details, { ...scope, year: 2026 })!;
  assert.equal(current.actual, 20);
  assert.equal(current.budget, 13);
  assert.equal(current.actualThroughMonth, 10);
  assert.equal(current.points[10].actual, null);
  const plan = monthlyFinanceDetails(details, { ...scope, year: 2027 })!;
  assert.equal(plan.actual, null);
  assert.equal(plan.budget, 19);
  assert.equal(plan.annualTarget, 24);
  assert.equal(plan.points[0].target, 2);
  assert.equal(plan.points.at(-1)?.cumulativeTarget, 24);
  const budgetOnly = monthlyFinanceDetails(details, {
    ...scope,
    team: "",
    customer: "Other sparse",
    year: 2027,
  })!;
  assert.equal(budgetOnly.budget, 19);
  assert.equal(budgetOnly.annualTarget, null);
  assert.equal(budgetOnly.points[0].target, null);
  assert.equal(
    monthlyDetailPoints(details, { ...scope, year: 2025 })[10].monthly,
    null,
  );
  sheet.AF33 = { t: "n", v: 1, f: "1" };
  assert.throws(
    () => parseCustomerMonthlyDetails(sheet, "Details", 2026, 10),
    /Budget|budget/,
  );
});

test("Scoped headline uses the same source budget as finance details without replacing approved budget metrics", () => {
  const sheet = fixture(true);
  sheet.AF34 = { t: "n", v: 0 };
  sheet.AF32 = { t: "n", v: 19 };
  sheet.AF44 = { t: "n", v: 266 };
  const details = parseCustomerMonthlyDetails(sheet, "Details", 2026, 10)!;
  const source: CustomerAnalysis = {
    month: "2026-10",
    year: 2026,
    priorYear: 2025,
    entityIds: ["dhk", "ddc", "dcp"],
    sourceFile: "Synthetic.xlsx",
    sourceLabel: "Oct",
    breakdownSheet: "Details",
    customerSheet: "Customers",
    breakdown: [],
    customers: [],
    monthlyDetails: details,
  };
  const state: Store = {
    version: 2,
    revision: 1,
    users: [],
    snapshots: [],
    lines: [],
    batches: [],
    audit: [],
    customerAnalyses: [source],
  };
  const viewer: User = {
    id: "viewer",
    name: "Viewer",
    email: "viewer@example.invalid",
    crossRegionView: false,
    role: "viewer",
    region: "APAC",
    permissions: { dhk: ["view"], ddc: ["view"], dcp: ["view"] },
  };
  const filters = { ...defaultFilters, year: 2027, salesTeam: "Panny Team-S" };
  const dashboard = (patch: Partial<typeof filters> = {}, user = viewer) =>
    getDashboardSnapshot(state, user, { ...filters, ...patch });
  const budget = dashboard().graphics.dimensionSourceAnnualBudget;
  const finance = monthlyFinanceDetails(details, {
    year: 2027,
    team: "Panny Team-S",
    customer: "",
    category: "",
    subgroup: "",
  })!;
  assert.deepEqual(budget, {
    amount: 19,
    sourceFile: "Synthetic.xlsx",
    sourceSheet: "Details",
  });
  assert.equal(budget.amount, finance.budget);
  assert.equal(finance.annualTarget, 24);
  assert.equal(dashboard().totals.budget, null);
  assert.equal(dashboard().totals.coverage, null);
  assert.equal(dashboard().totals.gap, null);
  assert.equal(
    dashboard({ customer: "sephora china" }).graphics
      .dimensionSourceAnnualBudget?.amount,
    19,
  );
  assert.equal(
    dashboard({ salesTeam: "Panny Team-L" }).graphics
      .dimensionSourceAnnualBudget?.amount,
    0,
  );
  assert.equal(dashboard({ salesTeam: "all" }).totals.budget, 35788);
  assert.equal(
    dashboard({ region: "APAC" }).graphics.dimensionSourceAnnualBudget?.amount,
    19,
  );
  for (const patch of [
    { salesTeam: "all" },
    { customer: "Unmatched customer" },
    { bu: "DDC" },
    { entity: "dhk" },
    { salesType: "external" as const },
    { salesType: "group" as const },
    { region: "India" },
  ])
    assert.equal(
      dashboard(patch).graphics.dimensionSourceAnnualBudget,
      undefined,
    );
  assert.equal(
    dashboard({}, { ...viewer, permissions: { dhk: ["view"] } }).graphics
      .dimensionSourceAnnualBudget,
    undefined,
  );
});

test("Monthly detail source validates leaf allocations, keeps source evidence and compares Jan–Oct in both years", () => {
  const ws = fixture();
  ws.AE31 = { t: "s", v: "2027 Target" };
  ws.AF31 = { t: "s", v: "2027 Budget" };
  const details = parseCustomerMonthlyDetails(ws, "Details", 2026, 10)!;
  assert.equal(details.financeYear, undefined);
  assert.equal(details.rows.length, 6);
  assert.deepEqual(details.rows[0].path, ["Key Customer", "Sephora"]);
  assert.equal(details.rows[0].team, "Panny Team-S");
  assert.equal(details.rows[1].team, "Panny Team-L");
  const all = {
    year: 2025,
    team: "",
    category: "",
    subgroup: "",
    customer: "",
  };
  assert.equal(monthlyDetailPoints(details, all)[9].ytd, 150);
  assert.equal(
    monthlyDetailPoints(details, { ...all, year: 2026 })[9].ytd,
    300,
  );
  assert.deepEqual(
    monthlyDetailPoints(details, all)
      .slice(10)
      .map((p) => [p.monthly, p.ytd]),
    [
      [null, null],
      [null, null],
    ],
  );
  assert.equal(
    details.rows[0].monthly[2025][11],
    1,
    "full source months remain available as evidence",
  );
  assert.equal(
    monthlyDetailPoints(details, { ...all, team: "Panny Team-S" })[9].ytd,
    10,
  );
  assert.equal(
    monthlyDetailPoints(details, { ...all, team: "Panny Team-L" })[9].ytd,
    20,
  );
  assert.equal(
    monthlyDetailPoints(details, {
      ...all,
      category: "Intergroup",
      subgroup: "Intergroup FR",
    })[9].ytd,
    40,
  );
  assert.deepEqual(
    monthlyDetailRows(details, { team: "__unassigned__" }).map((r) => r.name),
    ["Other sparse"],
  );
  assert.equal(
    monthlyDetailPoints(details, { ...all, customer: "Other sparse" })[0]
      .monthly,
    0,
    "a declared, reconciled sparse source zero is retained",
  );
  assert.ok(
    monthlyDetailPoints(details, { ...all, customer: "Missing" }).every(
      (p) => p.monthly === null,
    ),
  );
  assert.equal(ws.A33.v, "Panny Team-S", "source workbook is not rewritten");
});
test("Shifted monthly headers, missing formula caches and unreconciled subtotals block intake", () => {
  const ws = fixture();
  ws.S33 = { t: "n", f: "SUM(A1:A2)" };
  assert.throws(
    () => parseCustomerMonthlyDetails(ws, "Details", 2026, 10),
    /formula\/cache/,
  );
  const changed = fixture();
  changed.S33 = { t: "n", v: 999 };
  assert.throws(
    () => parseCustomerMonthlyDetails(changed, "Details", 2026, 10),
    /reconcile/,
  );
  const headers = fixture();
  headers.S31 = { t: "s", v: "2026 Feb" };
  assert.throws(
    () => parseCustomerMonthlyDetails(headers, "Details", 2026, 10),
    /headers/,
  );
  assert.equal(
    parseCustomerMonthlyDetails({ "!ref": "A1" }, "Legacy", 2026, 10),
    undefined,
  );
});
test("Monthly details require complete China permission and compatible Entity/team/customer/type scope", () => {
  const details = parseCustomerMonthlyDetails(fixture(), "Details", 2026, 10)!;
  const source = {
    month: "2026-10",
    year: 2026,
    priorYear: 2025,
    entityIds: ["dhk", "ddc", "dcp"],
    sourceFile: "Synthetic.xlsx",
    sourceLabel: "Oct",
    breakdownSheet: "Details",
    customerSheet: "Customers",
    breakdown: [],
    customers: [],
    monthlyDetails: details,
  } as CustomerAnalysis;
  const state = { customerAnalyses: [source] } as Store;
  const user: User = {
    id: "viewer",
    name: "Viewer",
    email: "viewer@example.invalid",
    crossRegionView: false,
    role: "viewer",
    region: "APAC",
    permissions: { dhk: ["view"], ddc: ["view"], dcp: ["view"] },
  };
  assert.equal(
    customerMonthlyView(state, user, defaultFilters).source?.details.rows
      .length,
    6,
  );
  const comparison = monthlySalesComparison(
    customerMonthlyView(state, user, defaultFilters).source,
    2026,
  );
  assert.equal(comparison?.prior[9].ytd, 150);
  assert.equal(comparison?.current[9].ytd, 300);
  assert.equal(comparison?.current[10].monthly, null);
  assert.equal(comparison?.prior[10].monthly, null);
  const chinaSnapshots = (snapshots.snapshots as Store["snapshots"])
    .filter(
      (row) => row.year === 2026 && source.entityIds.includes(row.entityId),
    )
    .map((row) => ({ ...row, month: 11, week: 47 }));
  const dashboardState: Store = {
    version: 2,
    revision: 1,
    users: [],
    snapshots: chinaSnapshots,
    lines: [],
    batches: [],
    audit: [],
    customerAnalyses: [source],
  };
  assert.ok(
    getDashboardSnapshot(dashboardState, user, defaultFilters).graphics
      .salesComparison,
  );
  for (const patch of [
    { bu: "DDC" },
    { region: "APAC" },
    { year: 2027 },
    { salesType: "external" as const },
  ])
    assert.equal(
      getDashboardSnapshot(dashboardState, user, {
        ...defaultFilters,
        ...patch,
      }).graphics.salesComparison,
      undefined,
    );
  assert.equal(
    getDashboardSnapshot(
      dashboardState,
      { ...user, permissions: { dhk: ["view"] } },
      defaultFilters,
    ).graphics.salesComparison,
    undefined,
  );
  const beforeClose: Store = {
    ...dashboardState,
    snapshots: chinaSnapshots.map((row) => ({ ...row, month: 10, week: 43 })),
  };
  assert.equal(
    getDashboardSnapshot(beforeClose, user, defaultFilters).graphics
      .salesComparison,
    undefined,
  );
  for (const patch of [
    { bu: "DDC" },
    { entity: "dhk" },
    { salesTeam: "Panny Team" },
    { customer: "Sephora" },
    { salesType: "external" as const },
    { region: "India" },
  ])
    assert.equal(
      customerMonthlyView(state, user, { ...defaultFilters, ...patch }).source,
      null,
    );
  const scopes: User["permissions"][] = [
    { ddi: ["view"] },
    { dhk: ["view"] },
    { dhk: ["view"], ddc: ["view"] },
  ];
  for (const permissions of scopes)
    assert.equal(
      customerMonthlyView(
        state,
        { ...user, permissions } as User,
        defaultFilters,
      ).source,
      null,
    );
});

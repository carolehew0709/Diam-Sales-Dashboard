import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { defaultFilters, getDashboardSnapshot } from "../lib/dashboard";
import {
  previewImport,
  previewRestore,
  publishReviewed,
  restoreReviewed,
} from "../lib/import-review";
import { parseMonthlyTargetWorkbook } from "../lib/monthly-target-parser";
import {
  monthlyTargetEntities,
  monthlyTargetPoints,
  monthlyTargetView,
} from "../lib/monthly-target";
import { salesAttainment } from "../lib/sales-graphics";
import type { ImportBatch, Store, User } from "../lib/types";

function workbook(invalid = false) {
  const monthly = (amount: number) => Array(12).fill(amount);
  const row = (name: string, amount: number, annual = amount * 12) => [
    null,
    name,
    annual,
    99999,
    ...monthly(amount),
  ];
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Customer Breakdown"],
    ["Unit: K€"],
    [
      "TEAM",
      null,
      "2027 Target",
      "2027 Budget",
      ..."Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"
        .split(" ")
        .map((month) => "2027 " + month),
    ],
    row("Key Customer", 2),
    row("Key client", 2, invalid ? 25 : 24),
    row("Other Customers", 3),
    row("Other client", 3),
    row("Intergroup", 4),
    row("Intergroup D3", 1),
    row("D3 client", 1),
    row("Intergroup FR", 1),
    row("FR client", 1),
    row("Intergroup Other Customers", 2),
    row("Intergroup client", 2),
    row("Grand Total", 9),
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Entity & Business Unit Breakdow");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("reviewed monthly target reconciles source controls, publishes by planning year and respects China scope", () => {
  const parsed = parseMonthlyTargetWorkbook(workbook(), "target.xlsx");
  assert.throws(
    () => parseMonthlyTargetWorkbook(workbook(true), "target.xlsx"),
    /does not reconcile/,
  );
  const target = parsed.monthlyTargets[0];
  assert.equal(target.annual, 108);
  assert.deepEqual(target.monthly, Array(12).fill(9));
  assert.equal(monthlyTargetPoints(target).at(-1)?.ytd, 108);

  const admin: User = {
    id: "admin",
    name: "Admin",
    email: "admin@example.com",
    role: "superadmin",
    region: "APAC",
    crossRegionView: false,
    permissions: {},
  };
  const viewer: User = {
    ...admin,
    id: "ddc",
    role: "viewer",
    permissions: { ddc: ["view"] },
  };
  const batch: ImportBatch = {
    ...parsed,
    id: "target",
    fileName: "target.xlsx",
    sourceType: "Excel",
    status: "review",
    entityIds: monthlyTargetEntities,
    submittedBy: admin.id,
    submittedAt: "2026-11-25",
  };
  const state: Store = {
    version: 2,
    revision: 0,
    users: [admin, viewer],
    batches: [batch],
    audit: [],
    snapshots: [],
    lines: [],
    budgetVersions: [],
  };
  const preview = previewImport(state, batch);
  assert.deepEqual(preview.selectedScopes, ["monthly-target:china:2027"]);
  assert.deepEqual(preview.options[0].targetAfter, target);
  publishReviewed(state, batch, admin, {
    ...preview,
    reason: "Reviewed the reconciled China target",
  });
  const china = { ...defaultFilters, year: 2027, region: "China" };
  assert.deepEqual(monthlyTargetView(state, admin, china), target);
  assert.equal(monthlyTargetView(state, viewer, china), undefined);
  assert.equal(
    monthlyTargetView(state, admin, { ...china, bu: "DDC" }),
    undefined,
  );
  assert.equal(
    monthlyTargetView(state, admin, { ...china, salesType: "external" }),
    undefined,
  );
  const report = getDashboardSnapshot(state, admin, china);
  assert.deepEqual(report.graphics.monthlyTarget, target);
  assert.equal(
    getDashboardSnapshot(state, admin, { ...china, year: 2026 }).graphics
      .monthlyTarget,
    undefined,
  );
  assert.equal(
    getDashboardSnapshot(state, viewer, china).graphics.monthlyTarget,
    undefined,
  );
  assert.equal(
    salesAttainment(report.totals.monthly[0].sales, target.monthly[0]),
    null,
  );
  assert.equal(salesAttainment(12, target.monthly[0]), 12 / 9);
  assert.equal(salesAttainment(0, target.monthly[0]), 0);
  assert.equal(salesAttainment(12, 0), null);
  assert.equal(salesAttainment(12, null), null);
  assert.deepEqual(state.budgetVersions, []);
  restoreReviewed(
    state,
    batch,
    admin,
    previewRestore(state, batch).reviewVersion,
    "Undo source test",
  );
  assert.equal(monthlyTargetView(state, admin, china), undefined);
});

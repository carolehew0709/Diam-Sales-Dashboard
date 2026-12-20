import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allowedReports,
  analyzeReport,
  summary,
  type Entry,
} from "../lib/operations-analysis";
import type { User } from "../lib/types";

const row: Entry = {
  month: 9,
  team: "Lynn Team",
  brand: "One",
  quantity: 2,
  value: 100,
  days: 100,
  band: 2,
  sku: "A",
  doc: "D",
};

test("Transit currencies and DDC stock are isolated, unallocated freight requires both entities", () => {
  assert.deepEqual(allowedReports("goods-on-the-way", true, false), [
    "transitDDC",
  ]);
  assert.deepEqual(allowedReports("goods-on-the-way", false, true), [
    "transitDEHK",
  ]);
  assert.deepEqual(allowedReports("finished-goods", false, true), []);
  assert.deepEqual(allowedReports("freight", true, false), []);
  assert.deepEqual(allowedReports("freight", true, true), ["freight"]);
  assert.deepEqual(allowedReports("unknown", true, true), []);
});

test("Scope before aggregating, ranking or returning exceptions", () => {
  const rows = [
    row,
    { ...row, month: 11 },
    { ...row, team: "Other", brand: "Private", issue: [44] },
  ];
  const result = analyzeReport(
    "stock",
    { file: "test", sheet: "sheet", source: "test", year: 2026, rows },
    { salesTeamPermissions: ["Lynn Team"] } as User,
    "",
  );
  assert.ok(!JSON.stringify(result).includes("Private"));
  assert.equal(result.series[0].total.value, 100);
  assert.equal(result.series[1].teams[0].previous, null);
  assert.equal(result.series[0].stats.risk, 100);
});

test("Distinct documents, weighted age, missing source and freight gap", () => {
  const v = summary([row, { ...row, days: 200, value: 300, band: 4 }], false);
  assert.equal(v.docs, 1);
  assert.equal(v.age, 175);
  assert.equal(v.older, 300);
  assert.equal(v.unit, 100);
  assert.equal(summary([{ ...row, value: null }], false).value, null);
  assert.equal(summary([{ ...row, billed: 0 }], false).coverage, 0);
  assert.equal(summary([{ ...row, billed: 120 }], false).delta, -20);
});

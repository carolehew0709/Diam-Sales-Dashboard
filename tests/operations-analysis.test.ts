import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatStockValue,
  operationsThousands,
  composition,
  periodShare,
  allowedReports,
  combinedTransit,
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
  assert.deepEqual(result.series[0].sku[0].skuTeams, ["Lynn Team"]);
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

test("Freight matrix, comparison and period shares follow the selected team", () => {
  const rows = [
    { ...row, billed: 60 },
    { ...row, team: "B", value: 70, billed: 10 },
    { ...row, month: 10, value: 300, billed: 90 },
  ];
  const d = analyzeReport(
    "freight",
    { year: 2026, file: "example", sheet: "sheet", source: "test", rows },
    {} as User,
    row.team,
  );
  assert.deepEqual(d.series[0].matrix[0].values, [100]);
  assert.deepEqual(
    d.series[0].teams.map((t) => t.label),
    [row.team],
  );
  assert.equal(periodShare(d, "value", 100), 0.25);
  assert.equal(periodShare(d, "billed", 60), 0.4);
  assert.equal(d.series[0].stats.delta, 40);
});
test("Top brands retain the full denominator and transit risk starts after day 90", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...row,
    brand: String(i),
    value: i + 1,
    days: i === 0 ? 90 : 91,
    band: i === 0 ? 2 : 3,
  }));
  const d = analyzeReport(
    "transitDDC",
    { year: 2026, file: "example", sheet: "sheet", source: "test", rows },
    {} as User,
    "",
  );
  const month = d.series[0];
  assert.equal(month.stats.risk, 77);
  assert.equal(month.stats.older, 0);
  assert.equal(composition(month, 8).length, 9);
  assert.equal(composition(month, 10).at(-1)?.value, 3);
  assert.equal(composition(month, 10)[0].share, 12 / 78);
});

test("operations display scales source currency once and preserves absent amounts", () => {
  assert.equal(operationsThousands(1234567.89)?.toFixed(2), "1234.57");
  assert.equal(operationsThousands(-75), -0.075);
  assert.equal(operationsThousands(0), 0);
  assert.equal(operationsThousands(null), null);
});

test("Top SKUs keep one row per SKU with distinct teams in the selected month and scope", () => {
  const rows = [
    row,
    row,
    { ...row, team: "Elly Team" },
    { ...row, month: 10, team: "Other" },
  ];
  const report = (team: string) =>
    analyzeReport(
      "stock",
      { file: "test", sheet: "sheet", source: "test", year: 2026, rows },
      {} as User,
      team,
    ).series[0].sku;
  const all = report("");
  assert.equal(all.length, 1);
  assert.deepEqual(all[0].skuTeams, ["Elly Team", "Lynn Team"]);
  assert.equal(all[0].stats.value, 300);
  assert.deepEqual(report("Lynn Team")[0].skuTeams, ["Lynn Team"]);
  assert.equal(report("Lynn Team")[0].stats.value, 200);
});

test("stock values show fixed precision without replacing absent amounts", () => {
  for (const locale of ["en", "zh-CN"]) {
    assert.equal(formatStockValue(locale, "amount", 122), "122.0");
    assert.equal(formatStockValue(locale, "amount", 978.18), "978.2");
    assert.equal(formatStockValue(locale, "price", 1.2), "1.20");
    assert.equal(formatStockValue(locale, "price", 0), "0.00");
    assert.equal(formatStockValue(locale, "days", 101.5), "102");
    assert.equal(formatStockValue(locale, "amount", null), "—");
  }
});

test("Shared transit months use authorized rows once and exact stock days distinguish 360 from 361", () => {
  const source = {
    file: "a",
    sheet: "b",
    year: 2026,
    source: "test",
    rows: [row],
  };
  const result = combinedTransit(
    {
      ...source,
      rows: [
        { ...row, value: 770 },
        { ...row, month: 10 },
        { ...row, team: "Other" },
      ],
    },
    source,
    { salesTeamPermissions: ["Lynn Team"] } as User,
    "",
    7.7,
  )!;
  assert.deepEqual(
    result.series.map((m) => m.stats.value),
    [200],
  );
  assert.equal(result.series[0].brands[0].stats.value, 200);
  assert.equal(
    summary(
      [
        { ...row, days: 360 },
        { ...row, days: 361 },
      ],
      true,
    ).over360,
    100,
  );
  assert.equal(summary([{ ...row, days: undefined }], true).over360, null);
});

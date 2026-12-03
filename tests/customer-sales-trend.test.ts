import assert from "node:assert/strict";
import test from "node:test";
import {
  customerMonthlyProspect,
  customerMonthlySales,
  customerTrendPoints,
} from "../lib/customer-sales-trend";
import type { CustomerAnalysis } from "../lib/graphics-types";
import type { Amount, OrderBookLine } from "../lib/types";

const details: CustomerAnalysis = {
  month: "2026-02",
  year: 2026,
  priorYear: 2025,
  entityIds: ["dhk", "ddc", "dcp"],
  sourceLabel: "February",
  sourceFile: "Synthetic.xlsx",
  customerSheet: "Summary",
  breakdownSheet: "Detail",
  breakdown: [],
  customers: [
    {
      name: "Sephora",
      current: 25,
      prior: 20,
      sourceGrowth: null,
      sourceRow: 5,
      status: "",
    },
  ],
  monthlyDetails: {
    cutoffMonth: 2,
    sourceSheet: "Detail",
    sourceRange: "A31:AR35",
    years: [2025, 2026],
    rows: [
      {
        name: "Sephora China",
        team: "",
        path: ["Key Customer", "Sephora"],
        monthly: { 2026: [15, 0] },
        ytd: { 2026: 15 },
        sourceRow: 32,
      },
      {
        name: "Sephora Asia",
        team: "",
        path: ["Key Customer", "Sephora"],
        monthly: { 2026: [0, 10] },
        ytd: { 2026: 10 },
        sourceRow: 33,
      },
    ],
  },
};

test("customer actual reconciles its explicit finance group through the selected close", () => {
  const actual = customerMonthlySales(details, "Sephora");
  assert.equal(actual.actualMonth, "2026-02");
  assert.deepEqual(actual.monthly.slice(0, 4), [15, 10, null, null]);
  assert.ok(
    customerMonthlySales(details, "Sephora China").monthly.every(
      (v) => v === null,
    ),
  );
  const mismatched = structuredClone(details);
  mismatched.customers[0].current = 26;
  assert.ok(
    customerMonthlySales(mismatched, "Sephora").monthly.every(
      (v) => v === null,
    ),
  );
  assert.ok(
    customerMonthlySales(
      { ...details, monthlyDetails: undefined },
      "Sephora",
    ).monthly.every((v) => v === null),
  );
});

test("customer prospect follows ranking aliases, entity exclusions and missing months", () => {
  const line = (
    customer: string,
    monthly2026: Amount[],
    entityId = "dhk",
    customerType = "External",
  ) =>
    ({
      customer,
      monthly2026,
      entityId,
      customerType,
      year: 2026,
      total2026: 5,
    }) as OrderBookLine;
  const data = [
    line("LVMH-Dior", [2, 0, 3]),
    line("LVMH", [3, null, 2]),
    line("Dior", [5, 0, 0]),
    line("LVMH", [5, 0, 0], "ddc", "Group"),
  ];
  const monthly = customerMonthlyProspect(data, "LVMH", 2026);
  assert.deepEqual(monthly.slice(0, 4), [5, null, 5, null]);
  assert.ok(
    customerMonthlyProspect(data, "LVMH-Dior", 2026).every((v) => v === null),
  );
  const points = customerTrendPoints([0, 10, null, 5], monthly);
  assert.equal(points.length, 12);
  assert.deepEqual(
    points.slice(0, 4).map((p) => p.cumulativeSales),
    [0, 10, null, null],
  );
  assert.deepEqual(
    points.slice(0, 4).map((p) => p.cumulativeProspect),
    [5, null, null, null],
  );
});

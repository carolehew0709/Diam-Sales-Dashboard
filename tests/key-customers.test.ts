import test from "node:test";
import assert from "node:assert/strict";
import { rankedCustomerProspect } from "../lib/key-customers";
import {
  customerSalesActuals,
  customerSalesRanking,
} from "../lib/customer-sales-ranking";
import type { CustomerAnalysis } from "../lib/graphics-types";

test("key customer OB combines explicit spelling/annotated variants without inferring brand parents", () => {
  const rows = [
    { customer: "Coty", value: 10 },
    { customer: "COTY", value: 2.5 },
    { customer: "L‘oreal(PACK)", value: 3 },
    { customer: "L'Oréal", value: -1 },
    { customer: "ESTEE LAUDER(TR)", value: 4 },
    { customer: "Estée Lauder", value: 5 },
    { customer: "LVMH-Dior", value: 6 },
    { customer: "LVMH", value: 7 },
    { customer: "Dior", value: 800 },
    { customer: "Lancome", value: 900 },
    { customer: "Sephora", value: 0 },
  ];
  const result = rankedCustomerProspect(rows);
  assert.deepEqual(
    result.map(({ name, value }) => [name, value]),
    [
      ["Lancome", 900],
      ["Dior", 800],
      ["LVMH", 13],
      ["Coty", 12.5],
      ["Estee Lauder", 9],
      ["Loreal", 2],
      ["Sephora", 0],
    ],
  );
  assert.deepEqual(
    [...result.find((row) => row.name === "Loreal")!.sources],
    ["L‘oreal(PACK)", "L'Oréal"],
  );
  assert.equal(rows[1].customer, "COTY");
});

test("ranking expands past the former six, excludes unnamed rows and is stable for ties", () => {
  assert.deepEqual(rankedCustomerProspect([]), []);
  const rows = [
    ...Array.from({ length: 10 }, (_, i) => ({
      customer: `Customer ${i}`,
      value: i,
    })),
    { customer: " ", value: 500 },
    { customer: "Unspecified customer", value: 500 },
    { customer: " customer 3 ", value: 6 },
  ];
  const ranked = rankedCustomerProspect(rows);
  assert.equal(ranked.length, 10);
  assert.deepEqual(
    ranked.slice(0, 4).map((row) => row.name),
    ["Customer 3", "Customer 9", "Customer 8", "Customer 7"],
  );
});

test("paired customer ranking uses published Actual and Prospect independently", () => {
  const leaf = (name: string, actual: number | null, path: string[]) => ({
    name,
    path,
    team: "",
    monthly: {},
    ytd: { 2026: actual },
    sourceRow: 35,
  });
  const analysis: CustomerAnalysis = {
    year: 2026,
    priorYear: 2025,
    month: "2026-10",
    sourceFile: "Synthetic finance.xlsx",
    sourceLabel: "October",
    breakdownSheet: "Breakdown",
    customerSheet: "Key Customers",
    entityIds: ["dhk", "ddc", "dcp"],
    breakdown: [],
    customers: [
      { name: "L'Oréal", current: 120, prior: 90, sourceGrowth: null, status: "", sourceRow: 5 },
    ],
    monthlyDetails: {
      cutoffMonth: 10,
      years: [2025, 2026],
      sourceSheet: "Breakdown",
      sourceRange: "A31:AR51",
      rows: [
        leaf("L'Oreal China", 120, ["Key Customer", "L'Oreal"]),
        leaf("Diam Japan", 80, ["Intergroup"]),
        leaf("DIAM  JAPAN", 20, ["Intergroup"]),
        leaf("Others less than 10K", 150, ["Other Customers"]),
        leaf("Chanel (France)", 50, ["Intergroup"]),
        leaf("Sourced zero", 0, ["Other Customers"]),
        leaf("Credit", -10, ["Other Customers"]),
        leaf("Future only", null, ["Other Customers"]),
      ],
    },
  };
  const actuals = customerSalesActuals(analysis);
  assert.equal(actuals.month, "2026-10");
  assert.deepEqual(actuals.sourceRefs, ["Key Customers!A4:E6", "Breakdown!A31:AR51"]);
  const prospects = [
    { customer: "Loreal(PACK)", value: 10 },
    { customer: "DIAM JAPAN", value: 0 },
    { customer: "Chanel(FR team)", value: 300 },
    { customer: "Unspecified customer", value: 500 },
  ];
  assert.deepEqual(
    customerSalesRanking(prospects, actuals.rows).map(({ name, sales, prospect }) => [name, sales, prospect]),
    [
      ["Loreal", 120, 10],
      ["Diam Japan", 100, 0],
      ["Chanel (France)", 50, null],
      ["Sourced zero", 0, null],
      ["Credit", -10, null],
      ["Chanel(FR team)", null, 300],
    ],
  );
  assert.deepEqual(
    customerSalesRanking(prospects, []).map(({ name }) => name),
    ["Chanel(FR team)", "Loreal", "DIAM JAPAN"],
  );
});

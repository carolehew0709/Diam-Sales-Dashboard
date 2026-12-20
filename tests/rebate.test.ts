import assert from "node:assert/strict";
import { test } from "node:test";
import {
  breakdown,
  rebateMonths,
  rebateStats,
  type RebateRow,
} from "../lib/rebate";

const example: RebateRow = {
  entity: "DDC",
  month: 1,
  team: "A",
  customer: "Group-Label",
  group: "Group",
  brand: "Label",
  sales: 100,
  value: 5,
  count: 2,
  missing: 0,
};

test("weighted rebate rates include known rebates with missing sales and keep a missing denominator blank", () => {
  const unknown = { ...example, sales: null, value: 1, missing: 2 };
  const stats = rebateStats([
    example,
    unknown,
    { ...example, sales: 200, value: 3 },
  ]);
  assert.equal(stats.rate, 0.03);
  assert.equal(stats.missing, 2);
  assert.equal(stats.count, 6);
  assert.equal(rebateStats([unknown]).rate, null);
  assert.equal(rebateStats([{ ...example, sales: 0 }]).rate, null);
});
test("brand analysis combines customer groups only at brand level", () => {
  const rows = [
    example,
    { ...example, customer: "Other-Label", group: "Other", value: 10 },
  ];
  assert.equal(breakdown(rows, "brand")[0].value, 15);
  assert.equal(breakdown(rows, "customer")[0].label, "Other-Label");
  assert.equal(rebateStats(rows).customers, 2);
});
test("monthly changes use adjacent calendar months, without inventing missing months", () => {
  const result = rebateMonths([
    example,
    { ...example, month: 2, value: 0 },
    { ...example, month: 3 },
    { ...example, month: 5 },
  ]);
  assert.deepEqual(
    result.map((m) => m.change),
    [null, -1, null, null],
  );
  assert.equal(result[1].rate, 0);
});

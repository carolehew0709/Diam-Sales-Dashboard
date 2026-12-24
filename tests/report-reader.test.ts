import assert from "node:assert/strict";
import test from "node:test";
import { ReportCache } from "../lib/report-cache";
import { reportQuery, readReport } from "../lib/report-reader";
import { pipelineForWeek, type PipelineSnapshot } from "../lib/pipeline";
import type { User } from "../lib/types";

const viewer: User = {
  id: "example",
  name: "Test",
  email: "viewer@example.test",
  role: "viewer",
  region: "APAC",
  crossRegionView: false,
  permissions: { ddc: ["view"], dhk: ["view"], dcp: ["view"] },
  access: {
    modules: [
      "engineering-dashboard",
      "overview",
      "pipeline",
      "ar-aging",
      "sales-operations",
    ],
    export: false,
  },
  engineeringTeamPermissions: { fr: ["view"] },
};
const assigned: User = {
  ...viewer,
  permissions: {},
  salesTeamPermissions: ["Example team"],
  salesTeamEntityPermissions: { ddc: ["view"] },
};

test("a cached source cannot cross query scopes or survive a changed database row", async () => {
  const cache = new ReportCache(200);
  let reads = 0;
  const load = async () => ({
    version: "1",
    body: JSON.stringify({ team: "FR", reads: ++reads }),
  });
  const [a, b] = await Promise.all([
    cache.read("FR", "1", load),
    cache.read("FR", "1", load),
  ]);
  assert.equal(a, b);
  assert.equal(reads, 1);
  JSON.parse(a!).team = "mutated";
  assert.equal(JSON.parse((await cache.read("FR", "1", load))!).team, "FR");
  assert.equal(
    await cache.read("D3", "1", async () => ({ version: "1", body: "other" })),
    "other",
  );
  assert.equal(
    await cache.read("FR", "2", async () => ({
      version: "3",
      body: "updated",
    })),
    "updated",
  );
  assert.equal(await cache.read("FR", "3", load), "updated");
  assert.equal(reads, 1);
  await assert.rejects(
    cache.read("FR", "4", async () => {
      throw Error("offline");
    }),
    /offline/,
  );
  assert.equal(
    await cache.read("FR", "4", async () => ({ version: "4", body: "fresh" })),
    "fresh",
  );
});

test("the source cache evicts least recently read entries and skips oversized bodies", async () => {
  const cache = new ReportCache(6);
  const calls: string[] = [];
  const get = (key: string) =>
    cache.read(key, "v", async () => {
      calls.push(key);
      return { version: "v", body: key };
    });
  for (const key of [
    "甲",
    "乙",
    "甲",
    "丙",
    "甲",
    "乙",
    "oversized",
    "oversized",
  ])
    await get(key);
  assert.deepEqual(calls, ["甲", "乙", "丙", "乙", "oversized", "oversized"]);
});

test("restricted sales, AR, engineering and workflow reads omit unrelated sources", async () => {
  const dashboard = reportQuery("dashboard", assigned);
  assert.doesNotMatch(
    dashboard.text,
    /receivables|batches|customerAnalyses|monthlyTargets|approvedTeamBudgets|users|engineeringSnapshots/,
  );
  assert.ok(
    dashboard.values.length > 0 &&
      dashboard.values.every((ids) => ids.join() === "ddc"),
  );
  assert.deepEqual(await readReport("customers", assigned), {
    customerAnalyses: [],
    approvedTeamBudgets: [],
  });
  const ar = reportQuery("receivables", assigned);
  assert.deepEqual(ar.values, [["ddc"]]);
  assert.doesNotMatch(ar.text, /lines|batches|snapshots|salesOperations|users/);
  assert.ok(
    reportQuery("receivables", viewer).values.flat().includes("china-payments"),
  );
  assert.ok(
    reportQuery("aging", assigned).values.every((ids) => ids.join() === "ddc"),
  );
  assert.deepEqual(reportQuery("engineering", viewer).values, [["fr"]]);
  assert.deepEqual(reportQuery("engineering", viewer, "d3").values, [[]]);
  const noAr = reportQuery("operations", {
    ...assigned,
    access: { modules: ["sales-operations"], export: false },
  });
  assert.doesNotMatch(
    noAr.text,
    /batches|salesOperationsInvoiceFollowUp|f\.receivables/,
  );
  assert.deepEqual(noAr.values, [["DDC"], ["DDC"]]);
  assert.notDeepEqual(
    reportQuery("pipeline", assigned),
    reportQuery("pipeline", viewer),
  );
});

test("team pipeline reads touch opportunity rows only in the selected and comparison periods", () => {
  const rows = [{ team: "Example team" }, { team: "unassigned" }];
  const snapshots = ["2026-12-07", "2026-11-30", "2026-10-26"].map((asOf) => ({
    entityId: "ddc",
    asOf,
    get rows() {
      if (asOf.startsWith("2026-10")) throw Error("unneeded period");
      return rows;
    },
  })) as unknown as PipelineSnapshot[];
  const result = pipelineForWeek(snapshots, assigned, null);
  assert.equal(result.weeks.length, 3);
  assert.equal(result.current[0].rows.length, 1);
  assert.equal(result.previous[0].rows.length, 1);
});

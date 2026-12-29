import assert from "node:assert/strict";
import test from "node:test";
import {
  businessDate,
  engineeringCountdown,
  engineeringEngineer,
  engineeringFilterQuery,
  engineeringItems,
  engineeringProjects,
  engineeringProjectTotals,
  ongoingBrands,
  brandShares,
  summaryStatuses,
  engineeringSourcePeriods,
  filterEngineeringItems,
  isEngineeringDate,
  parseEngineeringFilters,
  type EngineeringRow,
  type EngineeringSnapshot,
} from "../lib/engineering";

const asOf = "2026-11-30";
test("source cutoffs group authorized teams and distinguish unpublished or mixed periods", () => {
  const input = [
    { teamId: "fr", reportDate: "2026-12-21" },
    { teamId: "d3", reportDate: "2026-12-21" },
    { teamId: "lvmh", reportDate: "2026-12-14" },
  ] as const;
  assert.deepEqual(engineeringSourcePeriods(["d3", "fr"], input), [
    { date: "2026-12-21", members: ["d3", "fr"] },
  ]);
  assert.deepEqual(engineeringSourcePeriods(["fr", "lvmh", "fenty"], input), [
    { date: "2026-12-21", members: ["fr"] },
    { date: "2026-12-14", members: ["lvmh"] },
    { date: null, members: ["fenty"] },
  ]);
  assert.deepEqual(engineeringSourcePeriods([], input), []);
});

const row = (fields: Partial<EngineeringRow> = {}): EngineeringRow => ({
  id: "row-1",
  sourceRow: 4,
  projectNumber: "E-01",
  parentProjectNumber: null,
  parentSourceRow: null,
  market: null,
  projectType: null,
  typeDescription: null,
  engineer: null,
  weeklyUpdate: null,
  td: null,
  vm: null,
  bomDate: null,
  bomSource: null,
  stage: null,
  milestoneDate: null,
  milestoneSource: null,
  completedDate: null,
  notes: null,
  sourceCountdown: null,
  sourceStatus: null,
  photos: [],
  review: [],
  ...fields,
});

test("engineering countdown handles each boundary and the independent source fields", () => {
  const cases = [
    ["2026-11-29", "overdue", "overdue", "overdue", -1],
    ["2026-11-30", "today", "atRisk", "days0to7", 0],
    ["2026-12-01", "dueSoon", "atRisk", "days0to7", 1],
    ["2026-12-02", "dueSoon", "atRisk", "days0to7", 2],
    ["2026-12-03", "attention", "atRisk", "days0to7", 3],
    ["2026-12-07", "attention", "atRisk", "days0to7", 7],
    ["2026-12-08", "normal", "normal", "days8to15", 8],
    ["2026-12-15", "normal", "normal", "days8to15", 15],
    ["2026-12-16", "normal", "normal", "days16to30", 16],
    ["2026-12-30", "normal", "normal", "days16to30", 30],
    ["2026-12-31", "normal", "normal", "days31plus", 31],
  ] as const;
  for (const [milestoneDate, timing, status, bucket, days] of cases) {
    assert.deepEqual(engineeringCountdown(row({ milestoneDate }), asOf), {
      timing,
      status,
      bucket,
      days,
    });
  }
  assert.equal(
    engineeringCountdown(row({ bomDate: asOf, sourceCountdown: "88" }), asOf)
      .timing,
    "pending",
  );
  assert.equal(
    engineeringCountdown(
      row({ stage: "已完成", milestoneDate: "2026-11-29" }),
      asOf,
    ).days,
    null,
  );
  assert.equal(
    engineeringCountdown(row({ stage: "已完成" }), asOf).timing,
    "completed",
  );
  assert.equal(
    engineeringCountdown(
      row({ stage: "暂停／延期", milestoneDate: asOf }),
      asOf,
    ).timing,
    "paused",
  );
  assert.equal(
    engineeringCountdown(
      row({ stage: "取消", milestoneDate: "2026-11-29" }),
      asOf,
    ).timing,
    "cancelled",
  );
  assert.equal(isEngineeringDate("2026-02-30"), false);
});

test("one snapshot changes classification across the Singapore business midnight", () => {
  const previous = businessDate(new Date("2026-11-30T15:59:59Z"));
  const current = businessDate(new Date("2026-11-30T16:00:00Z"));
  const record = row({ milestoneDate: asOf });
  assert.equal(previous, "2026-11-30");
  assert.equal(current, "2026-12-01");
  assert.equal(engineeringCountdown(record, previous).timing, "today");
  assert.equal(engineeringCountdown(record, current).timing, "overdue");
});

test("visible source-grain comparisons and drilled lists preserve repeated rows", () => {
  const snapshot: EngineeringSnapshot = {
    id: "fr-latest",
    teamId: "fr",
    reportDate: asOf,
    calculatedDate: asOf,
    fileName: "synthetic.xlsx",
    sheet: "Engineering detail",
    fingerprint: "synthetic",
    rows: [
      row({ milestoneDate: asOf, engineer: "Engineer A" }),
      row({
        id: "row-2",
        sourceRow: 5,
        milestoneDate: asOf,
        engineer: " Engineer A ",
      }),
      row({
        id: "row-3",
        sourceRow: 6,
        stage: "已完成",
        projectNumber: null,
        parentProjectNumber: "E-01",
        parentSourceRow: 5,
      }),
      row({ id: "row-4", sourceRow: 7, stage: "已完成", projectNumber: null }),
      row({
        id: "row-5",
        sourceRow: 8,
        engineer: "Engineer A",
        stage: "已完成",
        completedDate: "2026-11-27",
      }),
    ],
  };
  const otherTeam: EngineeringSnapshot = {
    ...snapshot,
    id: "d3-latest",
    teamId: "d3",
    rows: [row({ id: "d3-row-1", milestoneDate: asOf })],
  };
  const items = engineeringItems([snapshot, otherTeam], asOf);
  const teamView = filterEngineeringItems(items, { view: "team" });
  assert.equal(teamView.length, 4);
  const filter = {
    view: "team",
    team: "fr",
    metric: { by: "timing", value: "today" },
  } as const;
  const drill = filterEngineeringItems(
    items,
    parseEngineeringFilters(engineeringFilterQuery(filter))!,
  );
  assert.deepEqual(
    drill.map((item) => item.row.id),
    ["row-1", "row-2"],
  );
  assert.equal(
    teamView.filter((item) => item.countdown.timing === "today").length,
    3,
  );
  assert.equal(filterEngineeringItems(items, { view: "engineer" }).length, 0);
  const engineer = engineeringEngineer("Engineer A");
  assert.equal(
    filterEngineeringItems(items, { view: "engineer", team: "fr", engineer })
      .length,
    3,
  );
  for (const [by, ids] of [
    ["engineer", ["row-1", "row-2", "row-5"]],
    ["engineerCompleted", ["row-5"]],
    ["engineerRemaining", ["row-1", "row-2"]],
  ] as const) {
    const filter = {
      view: "team",
      team: "fr",
      metric: { by, value: engineer },
    } as const;
    assert.deepEqual(
      filterEngineeringItems(
        items,
        parseEngineeringFilters(engineeringFilterQuery(filter))!,
      ).map(({ row }) => row.id),
      ids,
    );
  }
  assert.deepEqual(
    filterEngineeringItems(items, { view: "completed", undated: true }).map(
      ({ row }) => row.id,
    ),
    ["row-3"],
  );
  assert.deepEqual(
    filterEngineeringItems(items, {
      view: "completed",
      from: "2026-11-27",
      to: "2026-11-27",
    }).map(({ row }) => row.id),
    ["row-5"],
  );
});

test("portfolio groups within Team, uses earliest open date and drills to every contributing source row", () => {
  const snapshot: EngineeringSnapshot = {
    id: "example",
    teamId: "elc",
    reportDate: asOf,
    calculatedDate: null,
    fileName: "example.xlsx",
    sheet: "Main",
    fingerprint: "v1",
    rows: [
      row({ projectNumber: "ABC001", stage: "已完成" }),
      row({ projectNumber: " abc001 ", milestoneDate: "2026-12-01" }),
      row({
        projectNumber: "ABC001",
        milestoneDate: "2026-11-10",
        brand: { en: "One", zh: "一" },
      }),
      row({ projectNumber: "ABC002", stage: "已完成" }),
      row({ projectNumber: "ABC003", stage: "取消" }),
      row({ projectNumber: "ABC004", stage: "暂停" }),
      row({ projectNumber: "ABC005", archiveUnconfirmed: true }),
      row({ projectNumber: "****" }),
    ],
  };
  const items = engineeringItems(
    [
      snapshot,
      {
        ...snapshot,
        teamId: "store",
        rows: [row({ projectNumber: "ABC001", keyProjectRows: [4, 8] })],
      },
    ],
    asOf,
  );
  const scope = filterEngineeringItems(items, { view: "team" });
  const projects = engineeringProjects(scope);
  assert.deepEqual(engineeringProjectTotals(projects), {
    all: 5,
    completed: 1,
    ongoing: 2,
    inactive: 2,
    overdue: 1,
    today: 0,
    atRisk: 0,
  });
  assert.equal(filterEngineeringItems(items, { view: "key" }).length, 1);
  assert.equal(
    filterEngineeringItems(items, {
      view: "team",
      metric: { by: "sourceReview", value: "review" },
    }).length,
    2,
  );
  assert.equal(
    filterEngineeringItems(items, {
      view: "team",
      metric: { by: "portfolio", value: "overdue" },
    }).length,
    3,
  );
  for (const value of summaryStatuses) {
    const list = filterEngineeringItems(items, {
      view: "team",
      metric: { by: "summaryStatus", value },
    });
    assert.equal(
      engineeringProjects(list).length,
      projects.filter((p) => p.summaryStatus === value).length,
    );
  }
  for (const { name, count } of brandShares(ongoingBrands(projects))) {
    const query = engineeringFilterQuery({
      view: "team",
      metric: { by: "brand", value: name },
    });
    assert.equal(
      engineeringProjects(
        filterEngineeringItems(items, parseEngineeringFilters(query)!),
      ).length,
      count,
    );
  }
});

test("other brands uses the same ranking for project counts and list, separate from unmapped", () => {
  const source: EngineeringSnapshot = {
    id: "one",
    teamId: "d3",
    reportDate: asOf,
    calculatedDate: null,
    fileName: "one.xlsx",
    sheet: "Main",
    fingerprint: "test",
    rows: Array.from({ length: 12 }, (_, i) =>
      row({
        projectNumber: "X" + i,
        brand: i ? { en: "brand" + i, zh: String(i) } : undefined,
      }),
    ),
  };
  const items = engineeringItems([source], asOf);
  const bars = brandShares(ongoingBrands(engineeringProjects(items)));
  assert.equal(bars.find((b) => b.name === "*")?.count, 4);
  assert.equal(bars.find((b) => b.name === "")?.count, 1);
  assert.equal(
    filterEngineeringItems(items, {
      view: "team",
      metric: { by: "brand", value: "*" },
    }).length,
    4,
  );
});

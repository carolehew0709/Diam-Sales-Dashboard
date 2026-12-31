import test from "node:test";
import assert from "node:assert/strict";
import {
  pipelineOverview,
  pipelineProjectMovement,
  projectPeriodRows,
  projectStatusTrend,
  projectTotals,
} from "../lib/pipeline-projects";
import type { Opportunity } from "../lib/pipeline";
import {
  contributionRanking,
  closeByMonth,
  stageShares,
  stageTeamTotals,
  teamProjectSummary,
} from "../lib/pipeline-workspace";
const row = (id: string, patch: Partial<Opportunity> = {}): Opportunity => ({
  id,
  project: "P1",
  entityId: "dhk",
  created: "2026-10-01",
  decided: null,
  status: "active",
  stage: "quote",
  name: id,
  team: "Team",
  brand: "Brand",
  customerGroup: "Brand",
  customer: "Customer",
  currency: "EUR",
  amount: 1000,
  keyProject: false,
  sourceRow: 2,
  ...patch,
});

test("project and brand rankings keep opportunity amounts at source grain and distinct project counts by Entity", () => {
  const rows = [
    row("one", {
      projectName: "First",
      amount: 7700,
      currency: "RMB",
      status: "won",
    }),
    row("two", { amount: 2200, currency: "USD", status: "lost" }),
    row("three", { entityId: "ddc", team: "Other", brand: "Second" }),
    row("missing", {
      brand: "",
      team: "Other",
      stage: "design",
      amount: null,
      status: "won",
    }),
  ];
  assert.deepEqual(
    contributionRanking(rows, "project").map(({ label, value, share }) => [
      label,
      value,
      share,
    ]),
    [
      ["First", 3, 0.75],
      ["P1", 1, 0.25],
    ],
  );
  assert.deepEqual(
    contributionRanking(rows, "brand").map(({ label, value }) => [
      label,
      value,
    ]),
    [
      ["Brand", 3],
      ["Second", 1],
    ],
  );
  assert.deepEqual(
    stageTeamTotals(
      rows.filter((r) => r.team === "Other"),
      ["quote", "design"],
    ),
    {
      byStage: [1, 1],
      projects: 2,
      kEUR: 1,
      missing: 1,
      winRate: 0,
    },
  );
});

test("Pipeline overview separates project counts from opportunity rates and includes all eligible opportunities in the average", () => {
  const rows = [
    row("ongoing", { amount: 4000 }),
    row("won1", { project: "P2", status: "won", amount: 2000 }),
    row("won2", { project: "P2", status: "won", amount: null }),
    row("lost", { project: "P3", status: "lost", amount: 2000 }),
  ];
  const overview = pipelineOverview(rows, "2026-11-30");
  assert.equal(overview.development.projects, 3);
  assert.equal(overview.development.kEUR, 8);
  const multi = [
    row("a", { project: "same", stage: "production" }),
    row("b", { project: "same", stage: "complete" }),
    row("c", { project: "other", stage: "quote" }),
  ];
  assert.equal(
    stageTeamTotals(multi, ["production", "complete", "quote"]).winRate,
    0.5,
  );
  assert.equal(pipelineOverview(multi, "2026-11-30").quotation.projects, 1);
  assert.deepEqual(overview.added, { projects: 3, kEUR: 8, missing: 1 });
  assert.equal(overview.ongoing.projects, 1);
  assert.deepEqual(overview.won, {
    projects: 1,
    kEUR: 2,
    missing: 1,
    rate: 2 / 3,
  });
  assert.deepEqual(overview.lost, {
    projects: 1,
    kEUR: 2,
    missing: 0,
    rate: 1 / 3,
  });
  assert.equal(overview.average, 2);
  assert.equal(pipelineOverview(rows.slice(0, 1), "2026-11-30").won.rate, null);
  assert.equal(pipelineOverview([], "2026-11-30").average, null);
});
test("Project movements deduplicate Entity/project and use earliest creation without recounting added source rows", () => {
  const rows = [
    row("old"),
    row("late", { created: "2026-11-16", amount: 2000 }),
    row("other-entity", {
      entityId: "ddc",
      created: "2026-11-16",
      currency: "RMB",
      amount: 7700,
    }),
    row("loss", {
      project: "Lost",
      created: "2026-11-01",
      status: "lost",
      decided: "2026-11-16",
      amount: null,
    }),
    row("loss-copy", {
      project: "Lost",
      created: "2026-11-02",
      status: "lost",
      decided: "2026-11-16",
      amount: null,
    }),
    row("future", { project: "Future", created: "2026-11-17", amount: 99000 }),
  ];
  const m = pipelineProjectMovement(rows, "2026-11-16");
  assert.deepEqual(
    [m.ytdAdded, m.weekAdded, m.ytdLost, m.weekLost],
    [3, 1, 1, 1],
  );
  assert.deepEqual(m.income.weekAdded, { kEUR: 1, missing: 0 });
  assert.deepEqual(m.income.ytdAdded, { kEUR: 4, missing: 1 });
  assert.deepEqual(projectTotals(rows.slice(0, 2)), {
    projects: 1,
    kEUR: 3,
    missing: 0,
  });
  assert.deepEqual(
    projectPeriodRows(rows, rows, "2026-11-16", "weekly").map((r) => r.id),
    ["other-entity"],
  );
  assert.deepEqual(m.trend.at(-1), { week: "2026-11-16", added: 3, lost: 1 });
  assert.equal(
    pipelineProjectMovement([rows[1]], "2026-11-16", rows).weekAdded,
    0,
    "a dimension filter cannot recreate an existing project",
  );
});
test("Weekly and YTD status trends follow project creation cohorts and current stage while preserving missing amounts", () => {
  const rows = [
    row("a"),
    row("b", { created: "2026-11-16", project: "P2", amount: null }),
    row("won", {
      created: "2026-11-16",
      project: "P3",
      status: "won",
      stage: "complete",
    }),
  ];
  const weekly = projectStatusTrend(
    rows,
    rows,
    "2026-11-16",
    "weekly",
    ["active", "lost"],
    false,
  );
  assert.deepEqual(
    weekly.at(-1)!.values.map((v) => [v.key, v.projects, v.kEUR]),
    [
      ["active", 1, null],
      ["lost", 0, 0],
    ],
  );
  const ytd = projectStatusTrend(
    rows,
    rows,
    "2026-11-16",
    "ytd",
    ["active", "lost"],
    false,
  );
  assert.equal(ytd.at(-1)!.values[0].projects, 2);
  const stages = projectStatusTrend(
    rows,
    rows,
    "2026-11-16",
    "weekly",
    ["complete"],
    true,
  );
  assert.equal(
    stages.at(-1)!.values[0].projects,
    1,
    "ERP/OB filtering is explicitly deferred",
  );
});

test("stage shares count project-stage pairs while conversion deduplicates projects", () => {
  const team = stageTeamTotals(
    [
      row("a"),
      row("b"),
      row("c", { stage: "production" }),
      row("d", { stage: "complete" }),
      row("e", { project: "P2" }),
    ],
    ["quote", "production", "complete"],
  );
  assert.deepEqual(stageShares(team.byStage), [0.5, 0.25, 0.25]);
  assert.equal(team.projects, 2);
  assert.equal(team.winRate, 0.5);
  assert.deepEqual(stageShares([0, 0]), [0, 0]);
});

test("expected close charts skip missing months, preserve zeros and split negative amounts", () => {
  const result = closeByMonth(
    [
      row("a", { expectedClose: "2026-01-03", amount: null }),
      row("b", { expectedClose: "2026-05-01", amount: 0 }),
      row("c", { expectedClose: "2026-12-09", amount: 7700, currency: "RMB" }),
      row("d", { expectedClose: "2026-12-10", amount: -500, team: "X" }),
      row("e", { expectedClose: "2027-01-02" }),
      row("f"),
    ],
    "2026",
  );
  assert.deepEqual(result.teams[0].values, [null, 0, 1]);
  assert.deepEqual(
    result.bars.map((b) => [b.month, b.low, b.high, b.total]),
    [
      ["2026-05", 0, 0, 0],
      ["2026-12", -0.5, 1, 0.5],
    ],
  );
});

test("weekly projects keep the complete ISO week at New Year and calendar YTD restarts", () => {
  const rows = [
    row("prev", { created: "2026-12-28", status: "won" }),
    row("jan", {
      created: "2027-01-02",
      project: "P2",
      status: "lost",
      decided: "2027-01-02",
    }),
    row("next", { created: "2027-01-04", project: "P3" }),
    row("next-copy", { created: "2027-01-05", project: "P3", amount: null }),
  ];
  const week = projectStatusTrend(
    rows,
    rows,
    "2027-01-05",
    "weekly",
    ["active", "lost", "won"],
    false,
  );
  assert.deepEqual(
    week.map((p) => [p.week, ...p.values.map((v) => v.projects)]),
    [
      ["2026-12-28", 0, 1, 1],
      ["2027-01-04", 1, 0, 0],
    ],
  );
  const ytd = projectStatusTrend(
    rows,
    rows,
    "2027-01-05",
    "ytd",
    ["active", "lost", "won"],
    false,
  );
  assert.deepEqual(
    ytd.at(-1)!.values.map((v) => v.projects),
    [1, 1, 0],
  );
  const movement = pipelineProjectMovement(rows, "2027-01-02");
  assert.deepEqual(
    [movement.weekAdded, movement.ytdAdded, movement.priorMonthAdded],
    [2, 1, 1],
  );
  assert.equal(movement.weekAdded, 2);
});

test("weekly snapshot changes include departures and exclude duplicates without treating missing income as zero", () => {
  const prior = [
    row("old", { team: "Departed", amount: 4500 }),
    row("other", { team: "B", amount: 0 }),
    row("x", { project: "P2", amount: 7700, currency: "RMB" }),
  ];
  const rows = [
    row("z", { team: "B", amount: 0 }),
    row("x", { project: "P2", amount: null }),
    row("y", { project: "P2", amount: 3000, team: "B" }),
    row("new", { team: "New", project: "P3", amount: null }),
  ];
  const { teams, total } = teamProjectSummary(rows, prior);
  assert.deepEqual(total, {
    projects: 3,
    income: 3,
    projectChange: 1,
    incomeChange: -2.5,
    noIncome: 1,
    opportunities: 4,
    won: 0,
    ongoing: 3,
  });
  assert.equal(teams.find((t) => t.team === "Team")!.incomeChange, null);
  assert.equal(teams.find((t) => t.team === "Departed")!.incomeChange, -4.5);
  assert.equal(teams.find((t) => t.team === "New")!.projectChange, 1);
  assert.equal(teamProjectSummary([rows[0]], []).total.noIncome, 0);
  assert.equal(teamProjectSummary(rows, null).total.projectChange, null);
  assert.equal(teamProjectSummary(rows, null).total.incomeChange, null);
});

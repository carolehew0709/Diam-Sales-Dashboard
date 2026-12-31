import {
  pipelineIncomeKEUR,
  pipelineTotals,
  type Opportunity,
} from "./pipeline";
import { projectKey, projectTotals } from "./pipeline-projects";

export function groupPipelineRows(
  rows: Opportunity[],
  keyOf: (row: Opportunity) => string,
) {
  const groups = new Map<string, Opportunity[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export function forecast(rows: Opportunity[]) {
  return pipelineIncomeKEUR(pipelineTotals(rows).amounts);
}

// null means at least one selected Entity has no prior snapshot.
// An empty array is a valid snapshot with no rows matching the filters.
export function teamProjectSummary(
  rows: Opportunity[],
  prior: Opportunity[] | null,
) {
  function summarize(records: Opportunity[], previous: Opportunity[] | null) {
    const projects = groupPipelineRows(records, projectKey);
    const total = projectTotals(records);
    const before = previous === null ? null : projectTotals(previous);
    return {
      projects: total.projects,
      income: total.kEUR,
      projectChange: before ? total.projects - before.projects : null,
      incomeChange:
        before?.kEUR != null && total.kEUR != null
          ? total.kEUR - before.kEUR
          : null,
      noIncome: [...projects.values()].filter((group) =>
        group.every((r) => r.amount === null),
      ).length,
      opportunities: records.length,
      won: projectTotals(records.filter((r) => r.status === "won")).kEUR,
      ongoing: projectTotals(records.filter((r) => r.status === "active")).kEUR,
    };
  }
  const now = groupPipelineRows(rows, (r) => r.team);
  const before = groupPipelineRows(prior ?? [], (r) => r.team);
  const teams = [...new Set([...now.keys(), ...before.keys()])]
    .map((team) => ({
      team,
      ...summarize(
        now.get(team) ?? [],
        prior === null ? null : (before.get(team) ?? []),
      ),
    }))
    .sort(
      (a, b) =>
        (b.income ?? -Infinity) - (a.income ?? -Infinity) ||
        a.team.localeCompare(b.team),
    );
  return { teams, total: summarize(rows, prior) };
}

export function contributionRanking(
  rows: Opportunity[],
  by: "project" | "brand",
) {
  const total = forecast(rows);
  const groups = groupPipelineRows(
    rows,
    by === "project" ? projectKey : (row) => row.brand,
  );
  return [...groups]
    .flatMap(([key, records]) => {
      const value = forecast(records);
      if (!key || value === null) return [];
      const label =
        by === "project"
          ? records.find((row) => row.projectName)?.projectName ||
            records[0].project
          : key;
      return [
        {
          key,
          label,
          code: by === "project" ? records[0].project : "",
          count: records.length,
          value,
          share: total !== null && total > 0 ? value / total : null,
        },
      ];
    })
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))
    .slice(0, 5);
}

/** Distinct within each stage. A project may occur in more than one stage. */
export function stageShares(counts: number[]) {
  const sum = counts.reduce((a, b) => a + b, 0);
  return counts.map((n) => (sum ? n / sum : 0));
}

export function closeByMonth(rows: Opportunity[], year: string) {
  const dated = rows.filter((r) => r.expectedClose?.startsWith(year + "-"));
  const months = [
    ...new Set(dated.map((r) => r.expectedClose!.slice(0, 7))),
  ].sort();
  const teams = [...groupPipelineRows(dated, (r) => r.team)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([team, records]) => {
      const buckets = groupPipelineRows(records, (r) =>
        r.expectedClose!.slice(0, 7),
      );
      return {
        team,
        values: months.map((month) => {
          const bucket = buckets.get(month);
          return bucket ? forecast(bucket) : null;
        }),
      };
    });
  const bars = months.flatMap((month, index) => {
    const values = teams.map((t) => t.values[index]);
    if (!values.some((value) => value !== null)) return [];
    let high = 0,
      low = 0;
    const segments = values.map((value) => {
      if (value === null) return null;
      const start = value < 0 ? low : high;
      const end = start + value;
      if (value < 0) low = end;
      else high = end;
      return { value, start, end };
    });
    return [{ month, segments, high, low, total: high + low }];
  });
  return { teams, months, bars };
}

export function stageTeamTotals(rows: Opportunity[], stages: string[]) {
  const groups = groupPipelineRows(rows, (row) => row.stage ?? "");
  const totals = projectTotals(rows);
  const advanced = new Set(
    rows
      .filter((r) => r.stage === "production" || r.stage === "complete")
      .map(projectKey),
  );
  return {
    byStage: stages.map(
      (stage) => new Set(groups.get(stage)?.map(projectKey)).size,
    ),
    ...totals,
    winRate: totals.projects ? advanced.size / totals.projects : null,
  };
}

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

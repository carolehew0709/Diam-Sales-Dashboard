import { teamReportingName } from "./team-actuals";
import { splitPannyTeam } from "./team-names";
import type { Store, User } from "./types";

const teamKey = (value: string) =>
  value.normalize("NFKC").toLowerCase().replace(/[\s\p{Pd}]+/gu, " ").trim();

export function validSalesTeamPermissions(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 50 &&
    value.every((team) => typeof team === "string" && team.length <= 100 &&
      !["", "all", "unassigned", "__unassigned__", "__missing__", "*"].includes(teamKey(team))) &&
    new Set(value.map(teamKey)).size === value.length;
}

export function authorizedSalesTeam(
  user: User,
  team?: string | null,
  mappings?: Store["teamActualData"],
) {
  if (!team?.trim()) return undefined;
  const key = teamKey(teamReportingName(team, mappings));
  return user.salesTeamPermissions?.find((label) => teamKey(label) === key);
}

export function canViewSalesTeam(
  user: User,
  team?: string | null,
  mappings?: Store["teamActualData"],
) {
  return user.salesTeamPermissions === undefined || authorizedSalesTeam(user, team, mappings) !== undefined;
}

/** Scope source rows before ranking, forecasts, details or financial summaries are built. */
export function scopeSalesSources(state: Store, user: User): Store {
  if (user.salesTeamPermissions === undefined) return state;
  const actual = state.teamActualData;
  const restrictLines = (lines: Store["lines"]) => lines.flatMap((line) => {
    const salesTeam = authorizedSalesTeam(user, line.salesTeam, actual);
    return salesTeam ? [{ ...line, salesTeam }] : [];
  });
  return {
    ...state,
    lines: restrictLines(state.lines),
    retainedTeamSource: state.retainedTeamSource && {
      ...state.retainedTeamSource,
      lines: restrictLines(state.retainedTeamSource.lines),
    },
    teamActualData: actual && {
      ...actual,
      rows: actual.rows.filter((row) =>
        canViewSalesTeam(user, splitPannyTeam(row.originalTeam, row.team))),
    },
    customerAnalyses: [],
    monthlySalesCloses: [],
    monthlyTargets: [],
    budgetVersions: [],
    correctionVersions: [],
  };
}

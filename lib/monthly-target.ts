import { entities } from "./entities";
import { canView } from "./permissions";
import type { Filters, Store, User } from "./types";

export const monthlyTargetEntities = ["dhk", "ddc", "dcp"];

export type MonthlyTarget = {
  year: number;
  annual: number;
  monthly: number[];
  sourceFile: string;
  sourceSheet: string;
  sourceRange: string;
};

export function monthlyTargetView(state: Store, user: User, filters: Filters) {
  if (
    user.salesTeamPermissions !== undefined ||
    filters.region !== "China" ||
    filters.bu !== "all" ||
    filters.entity !== "all" ||
    filters.salesType !== "all" ||
    (filters.salesTeam && filters.salesTeam !== "all") ||
    (filters.customer && filters.customer !== "all") ||
    !monthlyTargetEntities.every((id) =>
      entities.some((entity) => entity.id === id && canView(user, entity)),
    )
  )
    return undefined;
  return state.monthlyTargets?.find(({ year }) => year === filters.year);
}

export function monthlyTargetPoints(target: MonthlyTarget) {
  let ytd = 0;
  return target.monthly.map((monthly) => ({ monthly, ytd: (ytd += monthly) }));
}

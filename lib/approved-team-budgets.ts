import { splitPannyTeam } from "./team-names";
import { entities } from "./entities";
import { canView } from "./permissions";
import type { Filters, Store, User } from "./types";

export type ApprovedTeamBudget = {
  year: number;
  source: string;
  rows: { name: string; euros: number }[];
};

export function approvedTeamBudgetsForScope(
  state: Pick<Store, "approvedTeamBudgets">,
  user: User,
  filters: Filters,
) {
  if (
    user.salesTeamPermissions !== undefined ||
    !["China", "APAC"].includes(filters.region) ||
    filters.bu !== "all" ||
    filters.entity !== "all" ||
    filters.salesType !== "all" ||
    (filters.customer && filters.customer !== "all") ||
    !["dhk", "ddc", "dcp"].every((id) =>
      entities.some((entity) => entity.id === id && canView(user, entity)),
    )
  )
    return [];

  return (state.approvedTeamBudgets ?? []).flatMap(({ year, rows }) => {
    const selected = rows.map(r=>({...r,name:splitPannyTeam(r.name)})).filter(
      ({ name }) =>
        !filters.salesTeam ||
        filters.salesTeam === "all" ||
        name === filters.salesTeam,
    );
    if (!selected.length) return [];
    return [
      {
        year,
        rows: selected.map(({ name, euros }) => ({
          name,
          budget: euros / 1000,
        })),
        total: selected.reduce((total, { euros }) => total + euros, 0) / 1000,
      },
    ];
  });
}

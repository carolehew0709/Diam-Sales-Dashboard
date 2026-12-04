import type { Amount, Snapshot, SalesType } from "./types";

type ApprovedSplit = Readonly<{ external: number; group: number }>;

// Final owner-approved budget table, 2026-10-09, screenshot
// 4bdcb716c2c1194b6363ecb78198efa8.png. Units: kEUR; no monthly phasing.
// DDC/DCP are External-only in the supplied table; their Group allocation is 0.
export const approved2026BudgetSplits: Readonly<Record<string, ApprovedSplit>> = {
  dhk: { external: 19344, group: 5788 },
  ddc: { external: 5467, group: 0 },
  dcp: { external: 2608, group: 0 },
};
export const approved2027BudgetSplits: Readonly<Record<string, ApprovedSplit>> = {
  dhk: { external: 24732, group: 5039 },
  ddc: { external: 6017, group: 0 },
};
function totals(splits: Readonly<Record<string, ApprovedSplit>>): Readonly<Record<string, number>> {
  return Object.fromEntries(Object.entries(splits).map(([id, split]) => [id, split.external + split.group]));
}
// India/Japan totals approved by the owner on 2026-10-24; no sales-type split supplied.
export const approved2026Budgets: Readonly<Record<string, number>> = {
  ...totals(approved2026BudgetSplits),
  ddi: 10667,
  ddj: 9700,
};
export const approved2027Budgets: Readonly<Record<string, number>> = {
  ...totals(approved2027BudgetSplits),
  ddi: 10200,
  ddj: 11000,
};

/** Undefined means no approved budget; never infer an allocation for missing BUs. */
export function approvedAnnualBudget(entityId: string, year: number, salesType: SalesType): number | undefined {
  const split = (year === 2026 ? approved2026BudgetSplits : year === 2027 ? approved2027BudgetSplits : {})[entityId];
  if (!split) return salesType === "all"
    ? (year === 2026 ? approved2026Budgets : year === 2027 ? approved2027Budgets : {})[entityId]
    : undefined;
  return salesType === "all" ? split.external + split.group : split[salesType];
}

type ApprovedMonthlyBudget = {
  source: string;
  allocations: Partial<Record<SalesType, readonly Amount[]>>;
};

// Monthly allocations require approval for their own Entity, fiscal year and
// sales type. Annual budget totals and the Graphics Target do not supply them.
const approvedMonthlyBudgets: Partial<
  Record<number, Readonly<Record<string, ApprovedMonthlyBudget>>>
> = {};

export function approvedMonthlyBudget(entityId: string, year: number, salesType: SalesType) {
  const plan = approvedMonthlyBudgets[year]?.[entityId];
  const amounts = plan?.allocations[salesType];
  return plan && amounts ? { amounts, source: plan.source } : undefined;
}

// Owner-requested display placeholders, 2026-10-03; these are NOT approved budgets.
export const pending2027Budgets: Readonly<Record<string, number>> = {
  dcp: 0, dsi: 0,
};

export function applyApprovedBudget(snapshot: Snapshot): Snapshot {
  if (snapshot.teamScope) return snapshot;
  const approved =
    snapshot.year === 2026
      ? approved2026Budgets[snapshot.entityId]
      : snapshot.year === 2027
        ? approved2027Budgets[snapshot.entityId]
        : undefined;
  if (approved === undefined) return snapshot;
  const totalOnlyEntity = ({ ddi: "India", ddj: "Japan" } as Record<string, string>)[snapshot.entityId];
  const finding = "Approved annual budget has no supplied monthly phasing";
  return {
    ...snapshot,
    annualBudget: approved,
    nextAnnualBudget:
      snapshot.year === 2026
        ? (approved2027Budgets[snapshot.entityId] ?? snapshot.nextAnnualBudget)
        : snapshot.nextAnnualBudget,
    // Do not reuse the legacy PDA monthly budget or invent a /12 allocation.
    monthlyBudget: Array(12).fill(null),
    sourceCells: {
      ...snapshot.sourceCells,
      budget:
        totalOnlyEntity
          ? `Project owner confirmation · 2026-10-24 · lib/annual-budgets.ts · ${approved} kEUR · FY${snapshot.year} ${totalOnlyEntity} total only; External/Group and monthly allocation not supplied`
          : snapshot.year === 2026
          ? "Project owner final budget table · 2026-10-09 · 4bdcb716c2c1194b6363ecb78198efa8.png · lib/annual-budgets.ts · kEUR · FY2026 External/Group"
          : "Project owner final budget table · 2026-10-09 · 4bdcb716c2c1194b6363ecb78198efa8.png · lib/annual-budgets.ts · kEUR · FY2027 External/Group",
      ...(snapshot.year === 2026 &&
      approved2027Budgets[snapshot.entityId] !== undefined
        ? {
            nextBudget:
              totalOnlyEntity
                ? `Project owner confirmation · 2026-10-24 · lib/annual-budgets.ts · ${approved2027Budgets[snapshot.entityId]} kEUR · FY2027 ${totalOnlyEntity} total only; External/Group and monthly allocation not supplied`
                : "Project owner final budget table · 2026-10-09 · 4bdcb716c2c1194b6363ecb78198efa8.png · lib/annual-budgets.ts · kEUR · FY2027 External/Group",
          }
        : {}),
    },
    findings: [
      ...new Set(
        snapshot.findings
          .filter((f) => f !== "Annual budget not supplied")
          .concat(finding),
      ),
    ],
  };
}

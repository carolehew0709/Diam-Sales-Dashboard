"use client";
import { useState } from "react";
import type { Dashboard } from "@/lib/dashboard";
import { salesNumber } from "@/lib/chart-tooltip";
import { GraphicCard } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { PlotEmpty } from "./graphic-plots";
import { useI18n } from "./i18n-provider";
import { TeamBudgetDetailDialog } from "./team-budget-detail-dialog";
import styles from "./sales-drilldown.module.css";

export function TeamBudgetGraphic({
  data,
  interactive,
}: {
  data: Dashboard;
  interactive: boolean;
}) {
  const { tr, display, locale } = useI18n();
  const [selected, setSelected] = useState<{
    team: string;
    snapshot: Dashboard;
  } | null>(null);
  const source = data.graphics.teamActuals;
  const approved = data.graphics.approvedTeamBudget;
  if (!source && !approved) return null;
  const actualSource =
    approved && (source?.year !== approved.year || source.unavailable)
      ? undefined
      : source;
  const actualsByTeam = new Map(
    actualSource?.groups.map(({ name, sales }) => [name, sales]),
  );
  const groups = approved
    ? approved.rows.map(({ name, budget }) => {
        const sales = actualsByTeam.get(name) ?? null;
        return {
          name,
          sales,
          budget,
          attainment: sales !== null && budget > 0 ? sales / budget : null,
        };
      })
    : (source?.groups ?? []);
  const approvedSales = groups.every(({ sales }) => sales !== null)
    ? groups.reduce((sum, { sales }) => sum + (sales ?? 0), 0)
    : null;
  const total = {
    name: tr(approved ? "graphics.total" : "team.all"),
    sales: approved ? approvedSales : (source?.sales ?? null),
    budget: approved?.total ?? source?.budget ?? null,
    attainment: approved
      ? approvedSales !== null && approved.total > 0
        ? approvedSales / approved.total
        : null
      : (source?.attainment ?? null),
  };
  const rows = [...groups, total];
  const showActuals = !approved || groups.some(({ sales }) => sales !== null);
  const canOpenDetails = (name: string) =>
    interactive && (!approved || actualsByTeam.has(name));
  const budgetLabel = tr(
    approved ? "teamActual.approvedBudget" : "teamActual.budget",
  );
  const exact = (n: number | null) => salesNumber(n, locale, 2);
  const rounded = (n: number | null) => salesNumber(n, locale);
  const budgetNumber = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 3,
  });
  const formatBudget = (value: number | null, digits = 0) =>
    approved && value !== null
      ? budgetNumber.format(value)
      : salesNumber(value, locale, digits);
  const rate = (n: number | null, digits = 0) =>
    salesNumber(n, locale, digits, "percent");
  const period = actualSource
    ? `${actualSource.reportingWeek ? `W${actualSource.reportingWeek} · ` : ""}${tr("teamActual.period", { year: actualSource.year, month: String(actualSource.month).padStart(2, "0") })}`
    : String(approved?.year ?? data.filters.year);
  const context = `${period} · ${display(data.filters.region)} · ${data.filters.bu === "all" ? tr("filters.allBU") : data.filters.bu} · ${data.filters.salesType === "all" ? tr("filters.allSales") : display(data.filters.salesType)} · ${data.filters.salesTeam === "all" ? tr("team.all") : data.filters.salesTeam} · kEUR`;
  const max = Math.max(
    1,
    ...groups.flatMap((row) => [row.sales ?? 0, row.budget]),
  );
  const reconciliation =
    actualSource?.excludedDdcGroup && actualSource.sales !== null
      ? tr("teamActual.reconciliation", {
          source: actualSource.sourceSales!.toLocaleString(undefined, {
            maximumFractionDigits: 3,
          }),
          excluded: actualSource.excludedDdcGroup.toLocaleString(undefined, {
            maximumFractionDigits: 3,
          }),
          reported: actualSource.sales.toLocaleString(undefined, {
            maximumFractionDigits: 3,
          }),
        })
      : "";
  const evidence = actualSource
    ? `${actualSource.sourceFile} · ${actualSource.sourceSheet}`
    : "";
  const note = [
    reconciliation,
    approved
      ? tr("teamActual.approvedBudgetNote", { year: approved.year })
      : tr(source?.unavailable ? "teamActual.unavailable" : "teamActual.rule"),
    evidence,
  ]
    .filter(Boolean)
    .join(" ");
  const budgetX = showActuals ? 718 : 786;
  return (
    <>
      <GraphicCard
        className={`team-actual-budget ${styles.teamBudget}`}
        title={approved ? budgetLabel : tr("teamActual.budgetTitle")}
        context={context}
        note={note}
        height={Math.max(220, groups.length * 45 + 80)}
        exportTable={{
          columns: [
            { label: tr("team.label") },
            ...(showActuals
              ? [{ label: tr("teamActual.sales") + " (kEUR)" }]
              : []),
            {
              label: budgetLabel + " (kEUR)",
              format: approved ? "#,##0.000" : undefined,
            },
            ...(showActuals
              ? [{ label: tr("teamActual.attainment"), format: "0.0%" }]
              : []),
          ],
          rows: rows.map(({ name, sales, budget, attainment }) =>
            showActuals ? [name, sales, budget, attainment] : [name, budget],
          ),
          summaryRows: [groups.length],
        }}
        table={
          <table className="bu-table">
            <thead>
              <tr>
                <th>{tr("team.label")}</th>
                {showActuals && <th>{tr("teamActual.sales")}</th>}
                <th>{budgetLabel}</th>
                {showActuals && <th>{tr("teamActual.attainment")}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  {showActuals && <td>{exact(r.sales)}</td>}
                  <td>{formatBudget(r.budget, 2)}</td>
                  {showActuals && <td>{rate(r.attainment, 2)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        }
      >
        {groups.length ? (
          <>
            <g fontSize="11" fontWeight="600" fill="#706f67" textAnchor="end">
              {showActuals && (
                <text x="595" y="17">
                  {tr("teamActual.sales")}
                </text>
              )}
              <text x={budgetX} y="17">
                {tr("metric.budget")}
              </text>
              {showActuals && (
                <text x="786" y="17">
                  %
                </text>
              )}
            </g>
            {groups.map((r, i) => {
              const canOpenRow = canOpenDetails(r.name);
              return (
                <g key={r.name}>
                  <ChartMark
                    color="#a77a35"
                    onActivate={
                      canOpenRow
                        ? () => setSelected({ team: r.name, snapshot: data })
                        : undefined
                    }
                    hit={
                      canOpenRow ? (
                        <rect
                          x="0"
                          y={19 + i * 45}
                          width="800"
                          height="43"
                          fill="white"
                        />
                      ) : undefined
                    }
                    data={{
                      title: r.name,
                      subtitle: canOpenRow
                        ? tr("teamActual.openDetail")
                        : undefined,
                      rows: [
                        ...(showActuals
                          ? [
                              {
                                label: tr("teamActual.sales"),
                                value:
                                  r.sales === null
                                    ? "—"
                                    : rounded(r.sales) + " kEUR",
                              },
                            ]
                          : []),
                        {
                          label: budgetLabel,
                          value: formatBudget(r.budget) + " kEUR",
                        },
                        ...(showActuals
                          ? [
                              {
                                label: tr("teamActual.attainment"),
                                value: rate(r.attainment),
                              },
                            ]
                          : []),
                      ],
                    }}
                  >
                    <text x="8" y={40 + i * 45} fontSize="12">
                      {r.name}
                    </text>
                    <rect
                      x="150"
                      y={25 + i * 45}
                      width={(Math.max(0, r.budget) / max) * 350}
                      height="18"
                      fill="#e4ddcd"
                    />
                    <rect
                      x="150"
                      y={28 + i * 45}
                      width={(Math.max(0, r.sales ?? 0) / max) * 350}
                      height="12"
                      fill="#a77a35"
                    />
                    <g fontSize="12" textAnchor="end">
                      {showActuals && (
                        <text x="595" y={40 + i * 45}>
                          {rounded(r.sales)}
                        </text>
                      )}
                      <text x={budgetX} y={40 + i * 45}>
                        {formatBudget(r.budget)}
                      </text>
                      {showActuals && (
                        <text x="786" y={40 + i * 45}>
                          {rate(r.attainment)}
                        </text>
                      )}
                    </g>
                  </ChartMark>
                </g>
              );
            })}
            {approved && (
              <g fontSize="12" fontWeight="600">
                <line
                  x1="8"
                  x2="786"
                  y1={groups.length * 45 + 18}
                  y2={groups.length * 45 + 18}
                  stroke="#e4ddcd"
                />
                <text x="8" y={groups.length * 45 + 40}>
                  {total.name}
                </text>
                {showActuals && (
                  <text x="595" y={groups.length * 45 + 40} textAnchor="end">
                    {rounded(total.sales)}
                  </text>
                )}
                <text x={budgetX} y={groups.length * 45 + 40} textAnchor="end">
                  {formatBudget(total.budget)}
                </text>
                {showActuals && (
                  <text x="786" y={groups.length * 45 + 40} textAnchor="end">
                    {rate(total.attainment)}
                  </text>
                )}
              </g>
            )}
          </>
        ) : (
          <PlotEmpty text={tr("teamActual.unavailable")} />
        )}
      </GraphicCard>
      {selected?.snapshot === data && canOpenDetails(selected.team) && (
        <TeamBudgetDetailDialog
          team={selected.team}
          filters={data.filters}
          revision={data.revision}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

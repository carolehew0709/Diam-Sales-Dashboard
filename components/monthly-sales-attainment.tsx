"use client";

import { integerAxis } from "@/lib/chart-axis";
import { chartAmount, salesNumber } from "@/lib/chart-tooltip";
import { type Dashboard } from "@/lib/dashboard";
import { ChartMark } from "./chart-interaction";
import { GraphicCard } from "./graphic-card";
import { Legend, PlotEmpty, PlotGrid } from "./graphic-plots";
import { useI18n } from "./i18n-provider";

const actualColor = "#a77a35";
const comparisonColor = "#718699";

export function MonthlySalesAttainment({
  data,
  team,
  setTeam,
}: {
  data: Dashboard;
  team: string;
  setTeam: (name: string) => void;
}) {
  const { tr, locale } = useI18n();
  const report = data.graphics.invoiceProgress;
  const selected = report?.rows.find((r) => r.team === team);
  const value = selected ?? report?.total;
  const name = selected?.team ?? tr("team.all");
  const context = report
    ? [report.period, "DDC + DEHK", name, "kEUR", report.source].join(" · ")
    : tr("invoicing.unavailable");
  const actualLabel = tr("salesOps.invoiceFollowUp.approved"),
    comparisonLabel = tr("salesOps.invoiceFollowUp.forecast"),
    attainmentLabel = tr("monthlyAttainment.rate");
  const points = Array.from(
    { length: Math.max(5, report?.week ?? 0) },
    (_, i) => {
      const v = report?.week === i + 1 ? value : undefined;
      return {
        month: "W" + (i + 1),
        sales: v?.approved ?? null,
        comparison: v?.forecast ?? null,
        attainment: v?.rate ?? null,
        source: v ? (report?.source ?? "") : "",
      };
    },
  );
  const hasActual = !!value,
    hasComparison = !!value;
  const axis = integerAxis(
    points.flatMap(({ sales, comparison }) => [sales, comparison]),
  );
  const bottom = 278;
  const top = 38;
  const monthWidth = 700 / points.length;
  const y = (value: number) =>
    bottom - ((value - axis.min) / (axis.max - axis.min)) * (bottom - top);
  const baseline = y(0);

  return (
    <GraphicCard
      title={tr("monthlyAttainment.title")}
      context={context}
      note={tr("invoicing.rule")}
      notice={report ? tr("invoicing.rule") : undefined}
      headerAction={
        report && (
          <select
            aria-label={tr("team.label")}
            value={selected?.team ?? ""}
            onChange={(e) => setTeam(e.target.value)}
          >
            <option value="">{tr("team.all")}</option>
            {report.rows.map((r) => (
              <option key={r.team}>{r.team}</option>
            ))}
          </select>
        )
      }
      summary={
        value && (
          <strong>
            {comparisonLabel} {chartAmount(value.forecast, locale)} ·{" "}
            {actualLabel} {chartAmount(value.approved, locale)} ·{" "}
            {salesNumber(value.rate, locale, 0, "percent")}
          </strong>
        )
      }
      exportTable={{
        columns: [
          { label: tr("invoicing.week") },
          { label: `${actualLabel} (kEUR)` },
          { label: `${comparisonLabel} (kEUR)` },
          { label: attainmentLabel, format: "0.00%" },
          { label: tr("common.source") },
        ],
        rows: points.map(({ month, sales, comparison, attainment, source }) => [
          month,
          sales,
          comparison,
          attainment,
          source,
        ]),
      }}
    >
      {hasActual || hasComparison ? (
        <>
          <PlotGrid {...axis} top={top} bottom={bottom} />
          <line x1={70} x2={770} y1={baseline} y2={baseline} stroke="#b8b5ad" />
          {points.map(({ month, sales, comparison, attainment }, index) => {
            const x = 70 + (index + 0.5) * monthWidth;
            const bars = [
              {
                value: sales,
                color: actualColor,
                x: hasComparison ? x - 11 : x,
              },
              {
                value: comparison,
                color: comparisonColor,
                x: hasActual ? x + 11 : x,
              },
            ];
            return (
              <g key={month}>
                {(sales !== null || comparison !== null) && (
                  <ChartMark
                    color={sales !== null ? actualColor : comparisonColor}
                    data={{
                      title: `${month} ${report?.period}`,
                      rows: [
                        {
                          label: actualLabel,
                          value: chartAmount(sales, locale),
                        },
                        {
                          label: comparisonLabel,
                          value: chartAmount(comparison, locale),
                        },
                        {
                          label: attainmentLabel,
                          value: salesNumber(attainment, locale, 0, "percent"),
                        },
                      ],
                    }}
                    hit={
                      <rect
                        x={x - monthWidth / 2}
                        y={top}
                        width={monthWidth}
                        height={bottom - top + 22}
                      />
                    }
                  >
                    {bars.map(
                      ({ value, color, x: barX }) =>
                        value !== null && (
                          <rect
                            key={color}
                            x={barX - 10}
                            y={Math.min(y(value), baseline)}
                            width={20}
                            height={Math.max(0, Math.abs(baseline - y(value)))}
                            fill={color}
                            rx={4}
                          />
                        ),
                    )}
                    {attainment !== null && (
                      <text
                        x={x}
                        y={Math.min(y(sales ?? 0), y(comparison ?? 0)) - 9}
                        textAnchor="middle"
                        fontSize="11"
                      >
                        {salesNumber(attainment, locale, 0, "percent")}
                      </text>
                    )}
                  </ChartMark>
                )}
                <text x={x} y={307} textAnchor="middle" fontSize="12">
                  {month}
                </text>
              </g>
            );
          })}
          <Legend
            labels={[
              ...(hasActual ? [{ name: actualLabel, color: actualColor }] : []),
              ...(hasComparison
                ? [{ name: comparisonLabel, color: comparisonColor }]
                : []),
            ]}
          />
        </>
      ) : (
        <PlotEmpty text="—" />
      )}
    </GraphicCard>
  );
}

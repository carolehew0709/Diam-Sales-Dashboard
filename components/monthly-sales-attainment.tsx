"use client";

import { approvedMonthlyBudget } from "@/lib/annual-budgets";
import { integerAxis } from "@/lib/chart-axis";
import { chartAmount, salesNumber } from "@/lib/chart-tooltip";
import { type Dashboard, sumComplete } from "@/lib/dashboard";
import { weeklySourceReference } from "@/lib/fiscal-years";
import { salesAttainment } from "@/lib/sales-graphics";
import { ChartMark } from "./chart-interaction";
import { GraphicCard } from "./graphic-card";
import { Legend, PlotEmpty, PlotGrid } from "./graphic-plots";
import { useI18n } from "./i18n-provider";

const actualColor = "#a77a35";
const comparisonColor = "#718699";

export function MonthlySalesAttainment({ data }: { data: Dashboard }) {
  const { tr, display, locale } = useI18n();
  const { filters, graphics, rows, totals, weeks } = data;
  const usesTarget = filters.year === 2027;
  const target = usesTarget ? graphics.monthlyTarget : undefined;
  const targetSource =
    target &&
    `${target.sourceFile} · ${target.sourceSheet}!${target.sourceRange}`;
  const plans =
    !usesTarget &&
    (filters.salesTeam ?? "all") === "all" &&
    (filters.customer ?? "all") === "all"
      ? rows.map(({ entity }) =>
          approvedMonthlyBudget(entity.id, filters.year, filters.salesType),
        )
      : [];
  const points = totals.monthly.map(({ label, sales }, index) => {
    const comparison = usesTarget
      ? (target?.monthly[index] ?? null)
      : sumComplete(plans.map((plan) => plan?.amounts[index] ?? null));
    const actualSources =
      sales === null
        ? []
        : rows.flatMap(({ entity, monthlyClose, snapshot }) => {
            if (monthlyClose && index < monthlyClose.monthly.length) {
              return [
                `${entity.code}: ${monthlyClose.sourceFile} · ${monthlyClose.sourceSheet}!${monthlyClose.sourceRange}`,
              ];
            }
            return snapshot
              ? [`${entity.code}: ${weeklySourceReference(snapshot)}`]
              : [];
          });
    const comparisonSources =
      comparison === null
        ? []
        : targetSource
          ? [targetSource]
          : plans.flatMap((plan) => (plan ? [plan.source] : []));
    return {
      month: display(label),
      sales,
      comparison,
      attainment: salesAttainment(sales, comparison),
      partial:
        sales !== null &&
        rows.some(
          ({ monthlyClose, snapshot }) =>
            snapshot?.year === filters.year &&
            snapshot.month === index + 1 &&
            index >= (monthlyClose?.monthly.length ?? 0),
        ),
      source:
        [...new Set([...actualSources, ...comparisonSources])].join("; ") ||
        null,
    };
  });
  const hasComparison = points.some(({ comparison }) => comparison !== null);
  const hasActual = points.some(({ sales }) => sales !== null);
  const reportingMonths = points
    .filter(({ partial }) => partial)
    .map(({ month }) => month);
  const reportingNote =
    reportingMonths.length > 0
      ? tr("monthlyAttainment.monthToDate", {
          months: reportingMonths.join(" / "),
        })
      : "";
  const comparisonRule = tr(
    usesTarget ? "monthlyAttainment.targetRule" : "monthlyAttainment.rule",
  );
  const comparisonNotice = hasComparison
    ? usesTarget
      ? comparisonRule
      : ""
    : tr(
        usesTarget
          ? "monthlyAttainment.noTarget"
          : "monthlyAttainment.noBudget",
      );
  const actualLabel = tr("monthlyAttainment.actual");
  const comparisonLabel = tr(
    usesTarget ? "monthlyAttainment.target" : "monthlyAttainment.budget",
  );
  const attainmentLabel = tr(
    usesTarget ? "monthlyAttainment.targetRate" : "monthlyAttainment.rate",
  );
  const week =
    weeks.map((number) => `W${number}`).join(" / ") || tr("snapshot.none");
  const context = [
    filters.year,
    display(filters.region),
    filters.bu === "all" ? tr("filters.allBU") : rows[0]?.entity.code,
    filters.salesType === "all"
      ? tr("filters.allSales")
      : display(filters.salesType),
    tr("graphics.weekly", { week }),
    "kEUR",
  ]
    .filter(Boolean)
    .join(" · ");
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
      note={[
        comparisonRule,
        reportingNote,
        hasComparison ? "" : comparisonNotice,
      ]
        .filter(Boolean)
        .join(" ")}
      notice={[reportingNote, comparisonNotice].filter(Boolean).join(" ")}
      exportTable={{
        columns: [
          { label: tr("common.month") },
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
                      title: `${month} ${filters.year}`,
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
                            height={Math.max(1, Math.abs(baseline - y(value)))}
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
        <PlotEmpty text={tr("graphics.noSales")} />
      )}
    </GraphicCard>
  );
}

"use client";

import { memo, useEffect, useRef, useState } from "react";
import { integerAxis } from "@/lib/chart-axis";
import { chartAmount, salesNumber } from "@/lib/chart-tooltip";
import {
  customerSalesRanking,
  type CustomerSalesActualSource,
} from "@/lib/customer-sales-ranking";
import type { CustomerSalesTrend } from "@/lib/customer-sales-trend";
import type { Dashboard } from "@/lib/dashboard";
import { weeklySourceReference } from "@/lib/fiscal-years";
import { financeRanking, type CustomerFinance } from "@/lib/finance-comparison";
import { ChartMark } from "./chart-interaction";
import { GraphicCard } from "./graphic-card";
import { Legend, PlotEmpty } from "./graphic-plots";
import { useI18n } from "./i18n-provider";
import { CustomerSalesTrendDialog } from "./customer-sales-trend-dialog";
import styles from "./sales-drilldown.module.css";

const limits = [4, 6, 10] as const;
const salesColor = "#d0bd93";
const prospectColor = "#718699";
const desktopWidth = 800;

function shortName(name: string, limit: number) {
  const chars = Array.from(name);
  let columns = 0;
  const end = chars.findIndex((char) => {
    columns += /[\u2e80-\uffef]/.test(char) ? 2 : 1;
    return columns > limit;
  });
  return end < 0 ? name : chars.slice(0, end).join("").trimEnd() + "…";
}

export const KeyCustomerOrders = memo(function KeyCustomerOrders({
  data,
  actuals,
  finance,
  limit,
  setLimit,
  trendMonth,
}: {
  data: Dashboard;
  finance?: CustomerFinance;
  actuals?: CustomerSalesActualSource | null;
  limit: number;
  setLimit?: (limit: number) => void;
  trendMonth?: string;
}) {
  const { tr, locale } = useI18n();
  const [selectedTrend, setSelectedTrend] = useState<{
    name: string;
    scope: string;
  }>();
  const trendScope =
    trendMonth === undefined
      ? undefined
      : new URLSearchParams({
          ...Object.fromEntries(
            Object.entries(data.filters).map(([key, value]) => [
              key,
              String(value),
            ]),
          ),
          month: trendMonth,
          revision: String(data.revision),
        }).toString();
  if (selectedTrend && selectedTrend.scope !== trendScope)
    setSelectedTrend(undefined);
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(desktopWidth);
  const interactive = !!setLimit;
  useEffect(() => {
    if (!interactive) return;
    const plot = chart.current?.querySelector<HTMLDivElement>(".graphic-plot");
    if (!plot) return;
    const measure = () => {
      const available = plot.clientWidth;
      setWidth(
        available > 0 && available < 560
          ? Math.max(250, available)
          : desktopWidth,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(plot);
    return () => observer.disconnect();
  }, [interactive]);
  const compact = width < 560;
  const plotLeft = compact ? 22 : 190;
  const plotRight = compact ? width - 72 : 692;
  const plotTop = compact ? 37 : 46;
  const rowHeight = compact ? 64 : 52;
  const rows = (
    finance
      ? financeRanking(finance, data.financeProspects)
      : customerSalesRanking(data.commercial, actuals?.rows ?? [])
  ).slice(0, limit);
  const title = tr("commercial.salesProspectTitle");
  const salesLabel = tr("commercial.salesYtd");
  const prospectLabel = tr("commercial.prospect");
  const monthLabel = actuals
    ? new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${actuals.month}-01T00:00:00Z`))
    : tr("commercial.noMonthlySales");
  const weeks =
    data.weeks.map((week) => `W${week}`).join(" / ") || tr("snapshot.none");
  const context = [
    `${data.filters.year} · kEUR`,
    `${salesLabel} · ${monthLabel}`,
    `${prospectLabel} · ${weeks}`,
  ].join("  |  ");
  const references = [
    ...(actuals ? [actuals.sourceFile, ...actuals.sourceRefs] : []),
    ...data.rows.flatMap((row) =>
      row.snapshot ? [weeklySourceReference(row.snapshot)] : [],
    ),
  ];
  const source = [...new Set(references)].filter(Boolean).join("; ");
  const note = [
    finance ? tr("finance.list") : tr("commercial.salesProspectNote"),
    source ? tr("graphics.source", { source }) : "",
  ]
    .filter(Boolean)
    .join(" ");
  const { min, max, ticks } = integerAxis(
    rows.flatMap(({ sales, prospect }) => [sales, prospect]),
    compact ? 3 : 5,
  );
  const bottom = plotTop + rows.length * rowHeight;
  const scale = (value: number) =>
    plotLeft + ((value - min) / (max - min)) * (plotRight - plotLeft);
  const zero = scale(0);

  return (
    <div
      ref={chart}
      className={`key-customer-orders ${styles.customerRanking}`}
    >
      <GraphicCard
        title={title}
        context={context}
        note={note}
        notice={
          rows.length
            ? tr(
                rows.some((row) => row.sales !== null)
                  ? "commercial.rankBySales"
                  : "commercial.rankByProspect",
              ) + (trendScope ? ` ${tr("commercial.openCustomerTrend")}` : "")
            : undefined
        }
        height={Math.max(bottom + 44, 215)}
        width={width}
        headerAction={
          setLimit && (
            <label className={styles.rankingControl}>
              <span>{tr("commercial.ranking")}</span>
              <select
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value))}
              >
                {limits.map((count) => (
                  <option key={count} value={count}>
                    {tr("commercial.top", { count })}
                  </option>
                ))}
              </select>
            </label>
          )
        }
        exportTable={{
          columns: [
            { label: tr("common.customer") },
            { label: `${salesLabel} (kEUR)` },
            { label: `${prospectLabel} (kEUR)` },
            { label: tr("commercial.sourceLabels") },
          ],
          rows: rows.map(({ name, sales, prospect, aliases }) => [
            name,
            sales,
            prospect,
            aliases.join(" / ") || null,
          ]),
        }}
      >
        {rows.length ? (
          <>
            {compact ? (
              [
                [salesLabel, salesColor],
                [prospectLabel, prospectColor],
              ].map(([label, color], index) => (
                <g
                  key={color}
                  transform={`translate(${16 + index * (width / 2)},23)`}
                >
                  <rect width="10" height="10" y="-9" rx="2" fill={color} />
                  <text x="16" fontSize="12" fill="#706f67">
                    {label}
                  </text>
                </g>
              ))
            ) : (
              <Legend
                y={23}
                labels={[
                  { name: salesLabel, color: salesColor },
                  { name: prospectLabel, color: prospectColor },
                ]}
              />
            )}
            <g aria-hidden="true">
              {ticks.map((value) => (
                <g key={value}>
                  <line
                    x1={scale(value)}
                    x2={scale(value)}
                    y1={plotTop}
                    y2={bottom}
                    stroke={value === 0 ? "#928c7f" : "#e5e0d6"}
                    strokeDasharray={value === 0 ? undefined : "3 4"}
                  />
                  <text
                    x={scale(value)}
                    y={bottom + 17}
                    textAnchor="middle"
                    fontSize={compact ? 10 : 12}
                    fill="#706f67"
                  >
                    {salesNumber(value, locale)}
                  </text>
                </g>
              ))}
              <text
                x={(plotLeft + plotRight) / 2}
                y={bottom + 33}
                textAnchor="middle"
                fontSize="11"
                fill="#706f67"
              >
                kEUR
              </text>
            </g>
            {rows.map(({ name, sales, prospect, aliases }, index) => {
              const top = plotTop + index * rowHeight;
              return (
                <ChartMark
                  key={name}
                  color={salesColor}
                  lift={[0, 0]}
                  onActivate={
                    trendScope
                      ? () => setSelectedTrend({ name, scope: trendScope })
                      : undefined
                  }
                  data={{
                    title: name,
                    subtitle:
                      aliases.length > 1 ? aliases.join(" / ") : undefined,
                    rows: [
                      { label: salesLabel, value: chartAmount(sales, locale) },
                      {
                        label: prospectLabel,
                        value: chartAmount(prospect, locale),
                      },
                    ],
                  }}
                  hit={
                    <rect
                      x="8"
                      y={top}
                      width={width - 16}
                      height={rowHeight}
                      fill="white"
                    />
                  }
                >
                  <text
                    x={compact ? plotLeft : 18}
                    y={top + (compact ? 15 : 30)}
                    fontSize={compact ? 12 : 14}
                    fontWeight="600"
                    stroke={compact ? "#fffefa" : undefined}
                    strokeWidth={compact ? 4 : undefined}
                    paintOrder="stroke"
                  >
                    {shortName(
                      name,
                      compact ? Math.floor((width - 42) / 7) : 22,
                    )}
                  </text>
                  {(
                    [
                      [sales, salesColor],
                      [prospect, prospectColor],
                    ] as const
                  ).map(([value, color], series) => {
                    const y =
                      top + (compact ? 24 + 17 * series : 9 + 19 * series);
                    const end = scale(value ?? 0);
                    return (
                      <g key={color}>
                        {value !== null && value !== 0 && (
                          <rect
                            x={Math.min(zero, end)}
                            y={y}
                            width={Math.abs(end - zero)}
                            height={compact ? 11 : 13}
                            rx="3"
                            fill={color}
                          />
                        )}
                        <text
                          x={compact ? width - 5 : 774}
                          y={y + 10}
                          textAnchor="end"
                          fontSize={compact ? 11 : 13}
                        >
                          {salesNumber(value, locale)}
                        </text>
                      </g>
                    );
                  })}
                </ChartMark>
              );
            })}
          </>
        ) : compact ? (
          <text
            x={width / 2}
            y="110"
            textAnchor="middle"
            fill="#706f67"
            fontSize="11"
          >
            {tr("commercial.empty")}
          </text>
        ) : (
          <PlotEmpty text={tr("commercial.empty")} />
        )}
      </GraphicCard>
      {selectedTrend && selectedTrend.scope === trendScope && (
        <CustomerTrendRequest
          key={JSON.stringify([selectedTrend.scope, selectedTrend.name])}
          selection={selectedTrend}
          onClose={() => setSelectedTrend(undefined)}
        />
      )}
    </div>
  );
});

function CustomerTrendRequest({
  selection,
  onClose,
}: {
  selection: { name: string; scope: string };
  onClose: () => void;
}) {
  const { name, scope } = selection;
  const [result, setResult] = useState<{
    data?: CustomerSalesTrend;
    error?: true;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(scope);
    query.set("name", name);
    void fetch(`/api/customer-sales-trend?${query}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload.ok) throw new Error();
        if (!controller.signal.aborted) setResult({ data: payload.data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: true });
      });
    return () => controller.abort();
  }, [name, scope]);
  return (
    <CustomerSalesTrendDialog
      name={name}
      trend={result?.data}
      loading={!result}
      error={result?.error}
      onClose={onClose}
    />
  );
}

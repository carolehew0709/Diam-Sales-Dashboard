"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { integerAxis } from "@/lib/chart-axis";
import { chartAmount } from "@/lib/chart-tooltip";
import type { CustomerSalesTrend } from "@/lib/customer-sales-trend";
import { months } from "@/lib/dashboard";
import { ChartMark } from "./chart-interaction";
import { GraphicCard, SalesChartPresentation } from "./graphic-card";
import { PlotGrid } from "./graphic-plots";
import { useI18n } from "./i18n-provider";
import styles from "./sales-drilldown.module.css";

const series = [
  {
    monthly: "sales",
    cumulative: "cumulativeSales",
    monthlyLabel: "graphics.monthlySales",
    cumulativeLabel: "graphics.cumulativeSales",
    bar: "#d0bd93",
    line: "#a77a35",
    dashed: false,
  },
  {
    monthly: "prospect",
    cumulative: "cumulativeProspect",
    monthlyLabel: "graphics.monthlyProspect",
    cumulativeLabel: "commercial.cumulativeProspect",
    bar: "#718699",
    line: "#506a81",
    dashed: true,
  },
] as const;
const modes = [
  ["monthly", "commercial.customerTrendMonthly"],
  ["cumulative", "commercial.customerTrendCumulative"],
] as const;

export function CustomerSalesTrendDialog({
  name,
  trend,
  loading,
  error,
  onClose,
}: {
  name: string;
  trend?: CustomerSalesTrend | null;
  loading: boolean;
  error?: boolean;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
  }, []);
  if (typeof document === "undefined") return null;

  const title = tr("commercial.customerTrendTitle", { name });
  const hasValues = trend?.points.some((point) =>
    series.some(
      ({ monthly, cumulative }) =>
        point[monthly] !== null || point[cumulative] !== null,
    ),
  );

  // Keep the transient chart outside the dashboard's Excel export root.
  return createPortal(
    <dialog
      ref={dialog}
      className={`${styles.dialog} ${styles.trendDialog}`}
      aria-labelledby={id}
      data-customer-sales-trend
      onClose={onClose}
    >
      <header className={styles.dialogHeader}>
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="apac-button"
          aria-label={tr("weeklyOrders.close")}
          onClick={() => dialog.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {error ? (
        <p role="alert">{tr("commercial.customerTrendError")}</p>
      ) : loading ? (
        <p role="status">{tr("auth.updating")}</p>
      ) : trend && hasValues ? (
        <SalesChartPresentation.Provider value>
          <CustomerTrendGraphic trend={trend} />
        </SalesChartPresentation.Provider>
      ) : (
        <p role="status">{tr("commercial.customerTrendEmpty")}</p>
      )}
    </dialog>,
    document.body,
  );
}

function CustomerTrendGraphic({ trend }: { trend: CustomerSalesTrend }) {
  const { display, locale, tr } = useI18n();
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [mode, setMode] = useState<(typeof modes)[number][0]>("monthly");
  useEffect(() => {
    const plot = chart.current?.querySelector<HTMLDivElement>(".graphic-plot");
    if (!plot) return;
    const measure = () => {
      const available = plot.clientWidth;
      setWidth(
        available > 0 && available < 620 ? Math.max(250, available) : 800,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);

  const salesLabel = tr("commercial.salesYtd");
  const prospectLabel = tr("commercial.prospect");
  const salesMonth = trend.actualMonth
    ? new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${trend.actualMonth}-01T00:00:00Z`))
    : tr("commercial.noMonthlySales");
  const prospectWeeks =
    trend.prospectWeeks.map((week) => `W${week}`).join(" / ") ||
    tr("snapshot.none");
  const context = [
    `${trend.year} · kEUR`,
    `${salesLabel} · ${salesMonth}`,
    `${prospectLabel} · ${prospectWeeks}`,
  ].join("  |  ");
  const note = [
    tr("commercial.salesProspectNote"),
    trend.actualSource ? `${salesLabel} · ${trend.actualSource}` : null,
    trend.prospectSource ? `${prospectLabel} · ${trend.prospectSource}` : null,
  ]
    .filter(Boolean)
    .join("  ");
  const points = trend.points.map((point) => ({
    ...point,
    label: display(months[point.month - 1]),
  }));
  const isMonthly = mode === "monthly";
  const activeSeries = series.map((item) => ({
    field: item[mode],
    label: tr(isMonthly ? item.monthlyLabel : item.cumulativeLabel),
    color: isMonthly ? item.bar : item.line,
    dashed: item.dashed,
  }));
  const values = points.flatMap((point) =>
    activeSeries.map(({ field }) => point[field]),
  );
  const hasValues = values.some((value) => value !== null);
  const axis = integerAxis(values, width < 430 ? 4 : 6);
  const left = width < 430 ? 43 : 66;
  const right = width - (width < 430 ? 11 : 23);
  const top = 35;
  const bottom = width < 430 ? 246 : 285;
  const spacing = (right - left) / 12;
  const barWidth = spacing * 0.32;
  const x = (month: number) => left + (month - 0.5) * spacing;
  const y = (amount: number) =>
    bottom - ((amount - axis.min) / (axis.max - axis.min)) * (bottom - top);
  const columns = series.flatMap(({ monthlyLabel, cumulativeLabel }) => [
    { label: `${tr(monthlyLabel)} (kEUR)` },
    { label: `${tr(cumulativeLabel)} (kEUR)` },
  ]);

  return (
    <div ref={chart} className={styles.trendGraphic}>
      <GraphicCard
        title={tr(
          isMonthly
            ? "commercial.customerTrendMonthlyTitle"
            : "commercial.customerTrendCumulativeTitle",
          { name: trend.name },
        )}
        context={context}
        note={note}
        width={width}
        height={bottom + 61}
        headerAction={
          <div
            className={styles.trendModes}
            role="group"
            aria-label={tr("commercial.customerTrendView")}
          >
            {modes.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {tr(label)}
              </button>
            ))}
          </div>
        }
        exportTable={{
          columns: [{ label: tr("common.month") }, ...columns],
          rows: points.map((point) => [
            point.label,
            ...series.flatMap(({ monthly, cumulative }) => [
              point[monthly],
              point[cumulative],
            ]),
          ]),
        }}
      >
        <PlotGrid
          {...axis}
          left={left}
          right={right}
          top={top}
          bottom={bottom}
        />
        {!isMonthly &&
          activeSeries.map(({ field, color, dashed }) => {
            let connected = false;
            const path = points
              .map((point) => {
                const amount = point[field];
                if (amount === null) {
                  connected = false;
                  return "";
                }
                const segment = `${connected ? "L" : "M"} ${x(point.month)},${y(amount)}`;
                connected = true;
                return segment;
              })
              .join(" ");
            return (
              <path
                key={field}
                d={path}
                fill="none"
                stroke={color}
                strokeWidth="2"
                strokeDasharray={dashed ? "5 4" : undefined}
                aria-hidden="true"
              />
            );
          })}
        {!hasValues && (
          <text
            x={width / 2}
            y={(top + bottom) / 2}
            textAnchor="middle"
            fill="#706f67"
            fontSize="12"
          >
            {tr("commercial.customerTrendViewEmpty")}
          </text>
        )}
        {points.map((point) => {
          const center = x(point.month);
          const hasPoint = activeSeries.some(
            ({ field }) => point[field] !== null,
          );
          return (
            <g key={point.month}>
              {hasPoint && (
                <ChartMark
                  color={activeSeries[0].color}
                  lift={[0, 0]}
                  data={{
                    title: `${point.label} ${trend.year}`,
                    rows: activeSeries.map(({ field, label }) => ({
                      label,
                      value: chartAmount(point[field], locale),
                    })),
                  }}
                  hit={
                    <rect
                      x={center - spacing / 2}
                      y={top}
                      width={spacing}
                      height={bottom - top}
                      fill="white"
                    />
                  }
                >
                  {activeSeries.map(({ field, color }, index) => {
                    const amount = point[field];
                    if (amount === null) return null;
                    return isMonthly ? (
                      <rect
                        key={field}
                        x={center + (index === 0 ? -barWidth - 1 : 1)}
                        y={Math.min(y(amount), y(0))}
                        width={barWidth}
                        height={Math.abs(y(amount) - y(0))}
                        rx="2"
                        fill={color}
                      />
                    ) : (
                      <circle
                        key={field}
                        cx={center}
                        cy={y(amount)}
                        r="3"
                        fill="#fffefa"
                        stroke={color}
                        strokeWidth="1.6"
                      />
                    );
                  })}
                </ChartMark>
              )}
              <text
                x={center}
                y={bottom + 18}
                textAnchor="middle"
                fontSize={width < 430 ? 9 : 12}
                fill="#706f67"
              >
                {point.label}
              </text>
            </g>
          );
        })}
        {activeSeries.map(({ field, label, color, dashed }, index) => (
          <g
            key={field}
            transform={`translate(${10 + (width / 2) * index}, ${bottom + 43})`}
            fontSize={width < 430 ? 10 : 12}
            fill="#706f67"
          >
            {isMonthly ? (
              <rect width="12" height="10" y="-9" rx="2" fill={color} />
            ) : (
              <line
                x2="15"
                y1="-4"
                y2="-4"
                stroke={color}
                strokeWidth="2"
                strokeDasharray={dashed ? "5 4" : undefined}
              />
            )}
            <text x="22">{label}</text>
          </g>
        ))}
      </GraphicCard>
    </div>
  );
}

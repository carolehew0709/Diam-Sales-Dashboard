"use client";

import { useId, useState } from "react";
import { orderBrands } from "@/lib/operations-order-brands";
import { integerAxis } from "@/lib/chart-axis";
import type { OperationsWorkflowView } from "@/lib/sales-operations-workflow";
import {
  operationsPeriods,
  operationsStageTotals,
  operationsYearStart,
} from "@/lib/sales-operations-workflow";
import { ChartMark } from "./chart-interaction";
import { GraphicCard, SalesChartPresentation } from "./graphic-card";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";
import ops from "./sales-operations.module.css";

type TrendStage = "orders" | "invoices";
const unassigned = "__unassigned";

export function SalesOperationsTrend({
  data,
  stage,
  through,
}: {
  data: OperationsWorkflowView;
  stage: TrendStage;
  through: string;
}) {
  const { tr, locale } = useI18n();
  const filterId = useId();
  const [dimension, setDimension] = useState<"byMonth" | "byTeam">("byMonth");
  const [teamFilter, setTeamFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const start = operationsYearStart(through);
  const source = data.stages[stage];
  const { coverage } = operationsPeriods(data, stage, through).ytd;
  const records = source.records.filter(({ date, entity }) =>
    coverage.some(
      (item) =>
        item.entity === entity && date >= item.from && date <= item.through,
    ),
  );
  const teams = [
    ...new Set(records.map(({ team }) => team ?? unassigned)),
  ].sort((a, b) => a.localeCompare(b, locale));
  const firstMonth = Number(start.slice(5, 7));
  const monthValues = Array.from(
    { length: Math.max(0, Number(through.slice(5, 7)) - firstMonth + 1) },
    (_, index) =>
      `${through.slice(0, 4)}-${String(index + firstMonth).padStart(2, "0")}`,
  );
  const activeTeam = teams.includes(teamFilter) ? teamFilter : "";
  const activeMonth = monthValues.includes(monthFilter) ? monthFilter : "";
  const monthName = new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  });
  const formatMonth = (value: string) =>
    monthName.format(new Date(`${value}-01T00:00:00Z`));
  const formatTeam = (value: string) =>
    value === unassigned ? tr("team.unassigned") : value;
  const byMonth = dimension === "byMonth";
  const filtered = records.filter((row) =>
    byMonth
      ? !activeTeam || (row.team ?? unassigned) === activeTeam
      : !activeMonth || row.date.startsWith(activeMonth),
  );
  const rows = (byMonth ? monthValues : teams)
    .map((key) => {
      const totals = operationsStageTotals(
        filtered.filter(
          (row) =>
            (byMonth ? row.date.slice(0, 7) : (row.team ?? unassigned)) === key,
        ),
      );
      return {
        key,
        label: byMonth ? formatMonth(key) : formatTeam(key),
        ...totals,
      };
    })
    .filter(({ documents }) => byMonth || documents > 0)
    .sort((a, b) =>
      byMonth
        ? a.key.localeCompare(b.key)
        : (b.kEUR ?? -Infinity) - (a.kEUR ?? -Infinity) ||
          a.label.localeCompare(b.label, locale),
    );
  const title = tr(
    stage === "orders" ? "salesOps.ordersTrend" : "salesOps.invoiceTrend",
  );
  const basis = tr(byMonth ? "salesOps.byMonth" : "salesOps.byTeam");
  const scope = byMonth
    ? activeTeam
      ? formatTeam(activeTeam)
      : tr("team.all")
    : activeMonth
      ? formatMonth(activeMonth)
      : tr("salesOps.allMonths");
  const context = [
    data.entities.join(" + "),
    basis,
    scope,
    `${start} – ${through}`,
    "kEUR",
  ].join(" · ");
  const controls = (
    <div className={ops.trendControls}>
      <div
        className={styles.segments}
        role="group"
        aria-label={tr("salesOps.viewBy")}
      >
        {(["byMonth", "byTeam"] as const).map((view) => (
          <button
            type="button"
            key={view}
            aria-pressed={view === dimension}
            onClick={() => setDimension(view)}
          >
            {tr(`salesOps.${view}`)}
          </button>
        ))}
      </div>
      <div className={ops.field}>
        <label htmlFor={filterId}>
          {tr(byMonth ? "team.label" : "common.month")}
        </label>
        <select
          id={filterId}
          value={byMonth ? activeTeam : activeMonth}
          onChange={(event) =>
            (byMonth ? setTeamFilter : setMonthFilter)(event.target.value)
          }
        >
          <option value="">
            {tr(byMonth ? "team.all" : "salesOps.allMonths")}
          </option>
          {(byMonth ? teams : monthValues).map((value) => (
            <option key={value} value={value}>
              {byMonth ? formatTeam(value) : formatMonth(value)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
  const hasData = rows.some(({ kEUR }) => kEUR !== null);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { min, max, ticks } = integerAxis(rows.map(({ kEUR }) => kEUR));
  const color = stage === "orders" ? "#a77a35" : "#557888";
  const height = byMonth ? 280 : Math.max(222, rows.length * 34 + 60);
  const slot = 698 / Math.max(rows.length, 1);
  const x = (value: number) => 208 + ((value - min) * 554) / (max - min);
  const y = (value: number) => 224 - ((value - min) * 188) / (max - min);
  const evidence = [
    ...new Set(
      source.sources.map(
        ({ file, sheet, from, asOf }) =>
          `${file} · ${sheet} · ${from} – ${asOf}`,
      ),
    ),
  ].join("\n");
  const brands = stage === "orders" ? orderBrands(filtered) : null;
  const name = (r: { key: string; other: boolean }) =>
    r.other ? tr("opsAnalysis.others") : r.key || tr("salesOps.unknownBrand");
  const values = brands?.visible.map((r) => r.kEUR ?? 0) ?? [];
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  const bx = (v: number) => 210 + (440 * (v - low)) / (high - low || 1);
  return (
    <section
      data-ops-trend={stage}
      className={brands ? ops.orderPair : undefined}
    >
      <SalesChartPresentation.Provider value={true}>
        <GraphicCard
          title={title}
          context={context}
          note={[tr("salesOps.chartCoverageNote"), evidence]
            .filter(Boolean)
            .join("\n")}
          notice={hasData ? undefined : tr("salesOps.chartNoData")}
          headerAction={controls}
          height={height}
          exportTable={{
            columns: [
              { label: tr(byMonth ? "common.month" : "team.label") },
              { label: tr("salesOps.workflowAmount"), format: "0.00" },
              { label: tr("salesOps.document") },
            ],
            rows: rows.map(({ key, label, kEUR, documents }) => [
              byMonth ? key : label,
              kEUR,
              kEUR === null && !documents ? null : documents,
            ]),
          }}
        >
          {hasData && (
            <>
              {ticks.map((tick) => (
                <g key={tick}>
                  {byMonth ? (
                    <>
                      <line
                        x1="68"
                        x2="766"
                        y1={y(tick)}
                        y2={y(tick)}
                        stroke={tick === 0 ? "#aaa292" : "#e6e0d5"}
                      />
                      <text
                        x="58"
                        y={y(tick) + 4}
                        textAnchor="end"
                        fill="#686456"
                      >
                        {number.format(tick)}
                      </text>
                    </>
                  ) : (
                    <>
                      <line
                        x1={x(tick)}
                        x2={x(tick)}
                        y1="15"
                        y2={height - 36}
                        stroke={tick === 0 ? "#aaa292" : "#e6e0d5"}
                      />
                      <text
                        x={x(tick)}
                        y={height - 15}
                        textAnchor="middle"
                        fill="#686456"
                      >
                        {number.format(tick)}
                      </text>
                    </>
                  )}
                </g>
              ))}
              {rows.map(({ key, label, kEUR }, index) => {
                const center = 68 + slot * (index + 0.5);
                const rowY = 20 + index * 34;
                const width = Math.min(
                  slot * 0.34,
                  stage === "orders" ? 38 : 28,
                );
                return (
                  <g key={key}>
                    {byMonth ? (
                      <text
                        x={center}
                        y="249"
                        textAnchor="middle"
                        fill="#686456"
                      >
                        {label}
                      </text>
                    ) : (
                      <text
                        x="195"
                        y={rowY + 18}
                        textAnchor="end"
                        fill="#686456"
                      >
                        <title>{label}</title>
                        {label.length > 24 ? `${label.slice(0, 23)}…` : label}
                      </text>
                    )}
                    {kEUR !== null && (
                      <ChartMark
                        color={color}
                        lift={[0, 0]}
                        data={{
                          title: label,
                          rows: [
                            {
                              label: tr("salesOps.workflowAmount"),
                              value: number.format(kEUR),
                            },
                          ],
                        }}
                        hit={
                          byMonth ? (
                            <rect
                              x={center - slot / 2}
                              y="27"
                              width={slot}
                              height="204"
                              fill="white"
                            />
                          ) : (
                            <rect
                              x="202"
                              y={rowY}
                              width="567"
                              height="33"
                              fill="white"
                            />
                          )
                        }
                      >
                        {byMonth ? (
                          <rect
                            x={center - width / 2}
                            y={Math.min(y(kEUR), y(0))}
                            width={width}
                            height={Math.max(1, Math.abs(y(kEUR) - y(0)))}
                            rx="4"
                            fill={color}
                          />
                        ) : (
                          <rect
                            x={Math.min(x(kEUR), x(0))}
                            y={rowY + 4}
                            width={Math.max(1, Math.abs(x(kEUR) - x(0)))}
                            height="19"
                            rx="4"
                            fill={color}
                          />
                        )}
                      </ChartMark>
                    )}
                  </g>
                );
              })}
            </>
          )}
        </GraphicCard>
        {brands && (
          <GraphicCard
            title={tr("salesOps.ordersByBrand")}
            context={[
              data.entities.join(" + "),
              scope,
              start + " – " + through,
              "kEUR",
            ].join(" · ")}
            height={Math.max(280, brands.visible.length * 35 + 32)}
            summary={
              <small>
                {[
                  tr("common.source"),
                  evidence,
                  ...(data.brandSources ?? []),
                ].join(" · ")}
              </small>
            }
            note={[
              tr("salesOps.brandBasis"),
              evidence,
              ...(data.brandSources ?? []),
            ].join("\n")}
            notice={
              brands.detail.length ? undefined : tr("salesOps.chartNoData")
            }
            exportTable={{
              columns: [
                { label: tr("opsAnalysis.brand") },
                { label: tr("salesOps.workflowAmount"), format: "0.00" },
                { label: tr("salesOps.document") },
              ],
              rows: brands.detail.map((r) => [name(r), r.kEUR, r.documents]),
            }}
          >
            {brands.visible.map((r, i) => {
              const label = name(r),
                value = r.kEUR == null ? "—" : number.format(r.kEUR);
              const fill = r.other ? "#adac9e" : r.key ? "#a77a35" : "#718699";
              const py = 18 + i * 35;
              return (
                <ChartMark
                  key={i}
                  color={fill}
                  lift={[0, 0]}
                  hit={
                    <rect
                      x={0}
                      y={py - 8}
                      width={800}
                      height={34}
                      fill="white"
                    />
                  }
                  data={{
                    title: label,
                    rows: [
                      { label: tr("salesOps.workflowAmount"), value },
                      {
                        label: tr("salesOps.document"),
                        value: String(r.documents),
                      },
                    ],
                  }}
                >
                  <text x={196} y={py + 14} textAnchor="end" fontSize={16}>
                    {label.length > 21 ? label.slice(0, 20) + "…" : label}
                  </text>
                  <rect
                    x={210}
                    y={py}
                    width={440}
                    height={16}
                    rx={4}
                    fill="#f5f1e9"
                  />
                  {r.kEUR != null && (
                    <rect
                      x={Math.min(bx(0), bx(r.kEUR))}
                      y={py}
                      width={Math.abs(bx(r.kEUR) - bx(0))}
                      height={16}
                      rx={4}
                      fill={fill}
                    />
                  )}
                  <text
                    x={784}
                    y={py + 14}
                    textAnchor="end"
                    fontSize={16}
                    fontWeight={600}
                  >
                    {value}
                  </text>
                </ChartMark>
              );
            })}
          </GraphicCard>
        )}
      </SalesChartPresentation.Provider>
    </section>
  );
}

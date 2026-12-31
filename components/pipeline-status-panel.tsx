"use client";
import { useRef, useState } from "react";
import { pipelineStages, weekLabel, type Opportunity } from "@/lib/pipeline";
import {
  projectPeriodRows,
  projectStatusTrend,
  projectTotals,
  type PipelinePeriod,
} from "@/lib/pipeline-projects";
import { integerAxis } from "@/lib/chart-axis";
import { useI18n } from "./i18n-provider";
import { GraphicCard } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { useWorkbookGroup } from "./use-workbook-group";
import { PipelineStageTeamChart } from "./pipeline-workspace";
import { usePipelineTrendAmounts } from "./pipeline-trend";
import styles from "./commercial.module.css";

export function PipelineStatusSummary({
  rows,
  byStage = false,
}: {
  rows: Opportunity[];
  byStage?: boolean;
}) {
  const { tr, locale } = useI18n(),
    number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const visible = byStage ? rows : rows.filter((r) => r.status !== "won");
  const keys = byStage
    ? [
        ...pipelineStages,
        ...(visible.some((r) => !r.stage) ? ["unspecified"] : []),
      ]
    : ["total", "active", "lost"];
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{tr(byStage ? "pipeline.stage" : "pipeline.status")}</th>
            <th>{tr("pipeline.projects")}</th>
            <th>{tr("pipeline.estimated")}</th>
            <th>{tr("pipeline.projectIncomeMissing")}</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const value = projectTotals(
              visible.filter(
                (r) =>
                  key === "total" ||
                  (byStage ? (r.stage ?? "unspecified") : r.status) === key,
              ),
            );
            return (
              <tr key={key}>
                <th scope="row">
                  {tr(
                    key === "unspecified"
                      ? "pipeline.unspecified"
                      : byStage
                        ? `pipeline.stage.${key as (typeof pipelineStages)[number]}`
                        : `pipeline.status.${key as "total" | "active" | "lost"}`,
                  )}
                </th>
                <td>{number.format(value.projects)}</td>
                <td>{value.kEUR === null ? "—" : number.format(value.kEUR)}</td>
                <td>{number.format(value.missing)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type StatusData = {
  rows: Opportunity[];
  reference: Opportunity[];
  asOf: string;
};
type Props = StatusData & {
  context: string;
};
const colors = ["#54758d", "#b45b53", "#357964"];
function StatusTrend({
  rows,
  reference,
  asOf,
  context,
  period,
  metric,
}: Props & { period: PipelinePeriod; metric: "projects" | "kEUR" }) {
  const { tr, locale } = useI18n();
  const keys = ["active", "lost", "won"];
  const full = projectStatusTrend(rows, reference, asOf, period, keys, false);
  // Keep gaps between cohorts and the selected week, dropping only empty leading weeks.
  const first = full.findIndex((point) =>
    point.values.some((v) => v.projects > 0),
  );
  const series = full.slice(first < 0 ? -1 : first);
  const label = (key: string) =>
    key === "active"
      ? tr("pipeline.status.ongoing")
      : tr(`pipeline.status.${key as "lost" | "won"}`);
  const latest = series[series.length - 1];
  const { summary, description } = usePipelineTrendAmounts(
    latest.values.map(({ key, kEUR }, index) => ({
      label: label(key),
      kEUR,
      color: colors[index],
    })),
    latest.week,
  );
  const note = tr("pipeline.cohortNote");
  const title = tr("pipeline.statusTrendTitle", {
    name: tr("pipeline.weeklyStatus"),
    period: tr(period === "weekly" ? "pipeline.weekly" : "pipeline.ytd"),
  });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    axis = integerAxis(series.flatMap((p) => p.values.map((v) => v[metric])));
  const width = Math.max(
    960,
    96 + series.length * (metric === "projects" ? 100 : 135),
  );
  const band = (width - 92) / series.length;
  const step = Math.min(metric === "projects" ? 38 : 50, band / 3.12);
  const bar = Math.min(23, step * 0.72);
  const y = (v: number) => 274 - ((v - axis.min) / (axis.max - axis.min)) * 223;
  const unit = metric === "projects" ? tr("pipeline.projects") : "kEUR";
  return (
    <GraphicCard
      title={title}
      context={context + " · " + unit}
      note={note}
      summary={summary}
      exportNote={description + ". " + note}
      width={width}
      height={330}
      exportTable={{
        columns: [
          { label: tr("common.week") },
          ...keys.map((key) => ({ label: label(key) + " (" + unit + ")" })),
        ],
        rows: series.map((p) => [
          weekLabel(p.week),
          ...p.values.map((v) => v[metric]),
        ]),
      }}
    >
      {axis.ticks.map((t) => (
        <g key={t}>
          <line
            x1={72}
            x2={width - 20}
            y1={y(t)}
            y2={y(t)}
            stroke={t ? "#e6e0d6" : "#aca594"}
          />
          <text x={62} y={y(t) + 4} textAnchor="end" fill="#706f67">
            {number.format(t)}
          </text>
        </g>
      ))}
      {keys.map((k, j) => (
        <g key={k} transform={`translate(${72 + j * 122} 16)`}>
          <rect y={-10} width={12} height={12} rx={3} fill={colors[j]} />
          <text x={18}>{label(k)}</text>
        </g>
      ))}
      {series.map((p, i) => {
        const center = 72 + (i + 0.5) * band;
        const week = weekLabel(p.week);
        return (
          <ChartMark
            key={p.week}
            lift={[0, 0]}
            color={colors[0]}
            hit={
              <rect
                x={center - band / 2}
                width={band}
                y={30}
                height={290}
                fill="white"
              />
            }
            data={{
              title: week,
              subtitle: unit,
              rows: p.values.map((v) => ({
                label: label(v.key),
                value: v[metric] === null ? "—" : number.format(v[metric]!),
              })),
            }}
          >
            <g>
              {p.values.map((v, j) => {
                const n = v[metric],
                  cx = center + (j - 1) * step;
                if (n === 0) return null;
                const value =
                  n === null
                    ? "—"
                    : number.format(metric === "projects" ? n : Math.round(n));
                return (
                  <g key={v.key}>
                    {n !== null && (
                      <rect
                        x={cx - bar / 2}
                        width={bar}
                        y={Math.min(y(n), y(0))}
                        height={Math.abs(y(n) - y(0))}
                        rx={3}
                        fill={colors[j]}
                      />
                    )}
                    <text
                      x={cx}
                      y={y(n ?? 0) + (n && n < 0 ? 15 : -7)}
                      textAnchor="middle"
                      fill={colors[j]}
                      fontWeight={700}
                      fontSize={12}
                    >
                      {value}
                    </text>
                  </g>
                );
              })}
              <text
                x={center}
                y={310}
                textAnchor="middle"
                fontWeight={i === series.length - 1 ? 700 : 400}
              >
                {week.split(" · ")[1]}
              </text>
            </g>
          </ChartMark>
        );
      })}
    </GraphicCard>
  );
}

function StatusPeriodControl({
  period,
  onChange,
}: {
  period: PipelinePeriod;
  onChange: (period: PipelinePeriod) => void;
}) {
  const { tr } = useI18n();
  return (
    <div
      className={styles.segments}
      role="group"
      aria-label={tr("pipeline.period")}
    >
      {(["weekly", "ytd"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={period === value}
          onClick={() => onChange(value)}
        >
          {tr(value === "weekly" ? "pipeline.weekly" : "pipeline.ytd")}
        </button>
      ))}
    </div>
  );
}

export function PipelineSalesStatusPanel({
  rows,
  reference,
  asOf,
  context,
}: Props) {
  const { tr } = useI18n();
  const [period, setPeriod] = useState<PipelinePeriod>("weekly");
  const title = tr("pipeline.salesStages");
  const root = useRef<HTMLDivElement>(null);
  const chart = () => (
    <PipelineStageTeamChart
      context={context}
      period={period}
      rows={projectPeriodRows(rows, reference, asOf, period)}
    />
  );
  useWorkbookGroup(root, chart);
  return (
    <section className={styles.panel} data-pipeline-status="stage">
      <div className={styles.sectionHeading}>
        <h2>{title}</h2>
        <StatusPeriodControl period={period} onChange={setPeriod} />
      </div>
      <div ref={root}>{chart()}</div>
    </section>
  );
}

export function PipelineStatusPanel(props: Props) {
  const { tr } = useI18n();
  const [period, setPeriod] = useState<PipelinePeriod>("weekly"),
    [metric, setMetric] = useState<"projects" | "kEUR">("projects");
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(root, () => (
    <StatusTrend {...props} period={period} metric={metric} />
  ));
  return (
    <section className={styles.panel} data-pipeline-status="project">
      <div className={styles.sectionHeading}>
        <h2>{tr("pipeline.weeklyStatus")}</h2>
        <div className={styles.statusControls}>
          <StatusPeriodControl period={period} onChange={setPeriod} />
          <div
            className={styles.segments}
            role="group"
            aria-label={tr("pipeline.trendMeasure")}
          >
            <button
              type="button"
              aria-pressed={metric === "projects"}
              onClick={() => setMetric("projects")}
            >
              {tr("pipeline.projects")}
            </button>
            <button
              type="button"
              aria-pressed={metric === "kEUR"}
              onClick={() => setMetric("kEUR")}
            >
              kEUR
            </button>
          </div>
        </div>
      </div>
      <div ref={root}>
        <StatusTrend {...props} period={period} metric={metric} />
      </div>
    </section>
  );
}

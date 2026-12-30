"use client";

import { useRef } from "react";
import { integerAxis } from "@/lib/chart-axis";
import { salesNumber, type ChartTooltipData } from "@/lib/chart-tooltip";
import {
  engineeringTeams,
  type EngineeringMetric,
  type EngineeringTeamId,
  type EngineeringStatus,
} from "@/lib/engineering";
import { ChartMark } from "./chart-interaction";
import { GraphicCard, SalesChartPresentation } from "./graphic-card";
import { Legend, PlotGrid } from "./graphic-plots";
import { useI18n } from "./i18n-provider";
import { useWorkbookGroup } from "./use-workbook-group";
import styles from "./engineering-app.module.css";

export type EngineeringBar = {
  label: string;
  count: number;
  metric: EngineeringMetric;
  complete?: number;
};

type ChartProps = {
  title: string;
  context: string;
  note: string;
  bars: EngineeringBar[];
  active?: EngineeringMetric;
  onChoose: (metric: EngineeringMetric) => void;
};

const gold = "#a77a35";
const statusColors: Record<EngineeringStatus | "other", string> = {
  overdue: "#9e563f",
  atRisk: gold,
  normal: "#718699",
  pending: "#bebbb2",
  paused: "#887768",
  cancelled: "#262b29",
  other: "#585655",
  completed: "#6c8c7e",
};

function selected(
  active: EngineeringMetric | undefined,
  metric: EngineeringMetric,
) {
  return active?.by === metric.by && active.value === metric.value;
}

function shorten(label: string, maximum: number) {
  const characters = Array.from(label);
  return characters.length > maximum
    ? characters.slice(0, maximum - 1).join("") + "…"
    : label;
}

function EngineeringBars({
  title,
  context,
  note,
  bars,
  active,
  onChoose,
}: ChartProps) {
  const { tr, locale } = useI18n();
  const countLabel = tr("engineering.projectRows");
  const { max, ticks } = integerAxis(bars.map(({ count }) => count));
  const left = 270,
    width = 460,
    top = 33,
    rowHeight = 26;
  const bottom = top + bars.length * rowHeight;
  return (
    <GraphicCard
      title={title}
      context={context}
      note={note}
      height={Math.max(208, bottom + 32)}
      exportTable={{
        columns: [{ label: tr("engineering.stage") }, { label: countLabel }],
        rows: bars.map(({ label, count }) => [label, count]),
      }}
    >
      {ticks.map((tick) => {
        const x = left + (tick / max) * width;
        return (
          <g key={tick}>
            <line
              x1={x}
              x2={x}
              y1={top}
              y2={bottom}
              stroke="#e5e0d6"
              strokeDasharray="3 4"
            />
            <text x={x} y={bottom + 18} textAnchor="middle" fill="#706f67">
              {tick}
            </text>
          </g>
        );
      })}
      {bars.map(({ label, count, metric }, index) => {
        const y = top + index * rowHeight + 4;
        const activeMark = selected(active, metric);
        return (
          <ChartMark
            key={metric.value}
            color={gold}
            lift={[3, 0]}
            data={{
              title: label,
              rows: [
                { label: countLabel, value: salesNumber(count, locale, 0) },
              ],
            }}
            pressed={activeMark}
            onActivate={() => onChoose(metric)}
            hit={
              <rect
                x="22"
                y={y - 3}
                width="755"
                height={rowHeight}
                fill="white"
              />
            }
          >
            <text x={left - 12} y={y + 12} textAnchor="end" fill="#706f67">
              {shorten(label, 21)}
            </text>
            <rect
              x={left}
              y={y}
              width={(count / max) * width}
              height="16"
              rx="3"
              fill={activeMark ? gold : "#c5a871"}
            />
            <text
              x={left + (count / max) * width + 7}
              y={y + 12}
              fill="#262b29"
            >
              {count}
            </text>
          </ChartMark>
        );
      })}
    </GraphicCard>
  );
}

function EngineeringColumns({
  title,
  context,
  note,
  bars,
  active,
  onChoose,
  mode,
  collapse,
}: ChartProps & {
  collapse?: () => void;
  mode: "status" | "workload";
}) {
  const { tr, locale } = useI18n();
  const countLabel = tr(
    mode === "workload" ? "engineering.projectRows" : "engineering.projects",
  );
  const completed = tr("engineering.completed");
  const inProgress = tr("engineering.inProgress");
  const workload = mode === "workload";
  const series = [
    { name: countLabel, color: "#c5a871" },
    { name: completed, color: statusColors.completed },
    { name: inProgress, color: statusColors.normal },
  ];
  const axis = integerAxis(bars.map(({ count }) => count));
  const width = workload ? Math.max(800, 105 + 92 * bars.length) : 800;
  const left = 66,
    right = width - 24,
    top = 36,
    bottom = 238;
  const spacing = (right - left) / Math.max(1, bars.length);
  const barWidth = Math.min(workload ? 21 : 54, spacing / (workload ? 4 : 2));
  const labelHeading = tr(
    workload ? "engineering.engineer" : "engineering.status",
  );
  const className = workload ? styles.workloadPlot : "";
  return (
    <GraphicCard
      title={title}
      context={context}
      note={note}
      height={workload ? 321 : 286}
      width={width}
      className={className}
      headerAction={
        collapse && (
          <button
            className="apac-button"
            type="button"
            aria-label={title}
            aria-expanded={true}
            onClick={collapse}
          >
            −
          </button>
        )
      }
      exportTable={{
        columns: [
          { label: labelHeading },
          { label: countLabel },
          ...(workload ? [{ label: completed }, { label: inProgress }] : []),
        ],
        rows: bars.map(({ label, count, complete = 0 }) =>
          workload
            ? [label, count, complete, count - complete]
            : [label, count],
        ),
      }}
    >
      <PlotGrid {...axis} {...{ left, right, top, bottom }} unit={countLabel} />
      {bars.map(({ label, count, metric, complete = 0 }, index) => {
        const center = left + spacing * (index + 0.5);
        const columns = workload
          ? [
              { metric, count, ...series[0] },
              {
                metric: { ...metric, by: "engineerCompleted" } as const,
                count: complete,
                ...series[1],
              },
              {
                metric: { ...metric, by: "engineerRemaining" } as const,
                count: count - complete,
                ...series[2],
              },
            ]
          : [
              {
                metric,
                count,
                name: countLabel,
                color:
                  mode === "status"
                    ? statusColors[metric.value as EngineeringStatus]
                    : gold,
              },
            ];
        return (
          <g key={metric.value}>
            {columns.map((column, seriesIndex) => {
              const x =
                center +
                (workload ? (seriesIndex - 1) * (barWidth + 3) : 0) -
                barWidth / 2;
              const barHeight = (column.count / axis.max) * (bottom - top);
              const isActive = selected(active, column.metric);
              return (
                <ChartMark
                  key={column.metric.by}
                  data={{
                    title: label,
                    rows: [
                      {
                        label: column.name,
                        value: salesNumber(column.count, locale, 0),
                      },
                    ],
                  }}
                  color={column.color}
                  pressed={isActive}
                  onActivate={() => onChoose(column.metric)}
                  hit={
                    <rect
                      x={x - 1}
                      y={top}
                      width={barWidth + 2}
                      height={bottom - top + 7}
                      fill="white"
                    />
                  }
                >
                  <rect
                    x={x}
                    y={bottom - Math.max(2, barHeight)}
                    width={barWidth}
                    height={Math.max(2, barHeight)}
                    rx="3"
                    fill={column.color}
                    stroke={isActive ? "#262b29" : undefined}
                  />
                  <text
                    x={x + barWidth / 2}
                    y={bottom - barHeight - 5}
                    textAnchor="middle"
                    fontSize="12"
                    fill="#262b29"
                  >
                    {column.count}
                  </text>
                </ChartMark>
              );
            })}
            <text x={center} y={bottom + 20} textAnchor="middle" fill="#706f67">
              {shorten(label, workload ? 12 : 15)}
            </text>
          </g>
        );
      })}
      {workload && <Legend labels={series} y={297} />}
    </GraphicCard>
  );
}

function EngineeringDonut({
  title,
  context,
  note,
  bars,
  active,
  onChoose,
}: ChartProps) {
  const { tr, locale } = useI18n();
  const total = bars.reduce((sum, item) => sum + item.count, 0);
  const countLabel = tr("engineering.projects");
  const brand = bars[0]?.metric.by === "brand";
  const colors = [
    "#b28b4e",
    "#557987",
    "#779788",
    "#9f5e48",
    "#72678a",
    "#c3ac7d",
    "#576359",
    "#aa8475",
    "#8b9096",
  ];
  const shareLabel = tr("graphics.share");
  const cx = 222,
    cy = 159;
  let start = 0;
  const groups = bars.map(({ label, count, metric }, index) => {
    const fraction = total ? count / total : 0;
    const data: ChartTooltipData = {
      title: label,
      rows: [
        { label: countLabel, value: salesNumber(count, locale, 0) },
        {
          label: shareLabel,
          value: total ? salesNumber(fraction, locale, 1, "percent") : "—",
        },
      ],
    };
    const offset = start;
    start += fraction * 100;
    return {
      metric,
      data,
      offset,
      fraction,
      color: colors[index % colors.length],
      activeMark: selected(active, metric),
    };
  });
  return (
    <GraphicCard
      title={title}
      context={context}
      note={note}
      height={318}
      exportTable={{
        columns: [
          { label: tr(brand ? "engineering.brand" : "engineering.team") },
          { label: countLabel },
          { label: shareLabel, format: "0.0%" },
        ],
        rows: bars.map(({ label, count }) => [
          label,
          count,
          total ? count / total : null,
        ]),
      }}
    >
      <circle
        cx={cx}
        cy={cy}
        r="83"
        fill="none"
        stroke="#ebe7de"
        strokeWidth="42"
      />
      {groups
        .filter(({ fraction }) => fraction > 0)
        .map(({ metric, data, offset, fraction, color, activeMark }) => {
          const angle =
            ((offset + fraction * 50) / 100) * Math.PI * 2 - Math.PI / 2;
          return (
            <ChartMark
              key={metric.value}
              group={metric.value || "unknown"}
              color={color}
              data={data}
              lift={[Math.cos(angle) * 5, Math.sin(angle) * 5]}
              pressed={activeMark}
              onActivate={() => onChoose(metric)}
            >
              <circle
                cx={cx}
                cy={cy}
                r="83"
                fill="none"
                stroke={color}
                strokeWidth={activeMark ? 48 : 42}
                pathLength="100"
                strokeDasharray={`${fraction * 100} ${100 - fraction * 100}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${cx} ${cy})`}
              />
            </ChartMark>
          );
        })}
      <text x={cx} y={cy} textAnchor="middle" fontWeight="600" fontSize="32">
        {total}
      </text>
      <text x={cx} y={cy + 24} textAnchor="middle" fill="#706f67">
        {countLabel}
      </text>
      {groups.map(({ metric, data, color, activeMark }, index) => (
        <g
          key={metric.value}
          transform={`translate(382,${154 - (groups.length - 1) * 16 + 32 * index})`}
        >
          <ChartMark
            group={metric.value || "unknown"}
            data={data}
            color={color}
            lift={[2, 0]}
            pressed={activeMark}
            onActivate={() => onChoose(metric)}
            hit={<rect x="-8" y="-5" width="372" height="25" fill="white" />}
          >
            <rect width="11" height="11" rx="3" fill={color} />
            <text
              x="20"
              y="11"
              fontSize="16"
              fontWeight={activeMark ? 700 : 400}
            >
              {shorten(data.title, 22)}
            </text>
            <text
              x="370"
              y="11"
              fontSize="16"
              fontWeight="500"
              textAnchor="end"
            >
              {data.rows.map(({ value }) => value).join(" · ")}
            </text>
          </ChartMark>
        </g>
      ))}
    </GraphicCard>
  );
}

type Translate = ReturnType<typeof useI18n>["tr"];
type Interaction = Pick<ChartProps, "active" | "onChoose"> & {
  caption: (tr: Translate) => Pick<ChartProps, "context" | "note">;
  register?: boolean;
};

type SharesProps = Interaction & {
  teams: { teamId: EngineeringTeamId; ongoing: number; overdue: number }[];
};

export function EngineeringShares(props: SharesProps) {
  const { tr } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(
    root,
    props.register === false
      ? null
      : () => <EngineeringShares {...props} register={false} />,
  );
  return (
    <div ref={root} className={styles.chartGrid}>
      <SalesChartPresentation.Provider value>
        {(["ongoing", "overdue"] as const).map((key) => (
          <EngineeringDonut
            key={key}
            {...props.caption(tr)}
            title={tr(
              key === "ongoing"
                ? "engineering.ongoingShare"
                : "engineering.overdueShare",
            )}
            bars={props.teams.map(({ teamId, ...counts }) => ({
              label: engineeringTeams[teamId],
              count: counts[key],
              metric: {
                by: key === "ongoing" ? "ongoingTeam" : "overdueTeam",
                value: teamId,
              },
            }))}
            onChoose={props.onChoose}
          />
        ))}
      </SalesChartPresentation.Provider>
    </div>
  );
}

type ChartSetProps = Interaction & {
  label: (
    metric: EngineeringMetric,
    tr: Translate,
    locale: ReturnType<typeof useI18n>["locale"],
  ) => string;
  stages: EngineeringBar[];
  statuses: EngineeringBar[];
  brands?: EngineeringBar[];
  workload?: EngineeringBar[];
  workloadOpen: boolean;
  toggleWorkload: () => void;
};

export function EngineeringChartSet(input: ChartSetProps) {
  const {
    stages,
    statuses,
    brands,
    workload,
    workloadOpen,
    toggleWorkload,
    register = true,
    caption,
    label,
    active,
    onChoose,
  } = input;
  const { tr, locale } = useI18n();
  const props = { active, onChoose, ...caption(tr) };
  const rowProps = {
    ...props,
    note: props.note.replace(
      tr("engineering.countBasis"),
      tr("engineering.rowBasis"),
    ),
  };
  const localized = (bars: EngineeringBar[]) =>
    bars.map((bar) => ({ ...bar, label: label(bar.metric, tr, locale) }));
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(
    root,
    register ? () => <EngineeringChartSet {...input} register={false} /> : null,
  );
  return (
    <div className={styles.chartGrid} ref={root}>
      <SalesChartPresentation.Provider value>
        <EngineeringColumns
          {...props}
          title={tr("engineering.countdownChart")}
          mode="status"
          bars={localized(statuses)}
        />
        {brands &&
          (brands.length ? (
            <EngineeringDonut
              {...props}
              title={tr("engineering.brandShare")}
              bars={localized(brands)}
            />
          ) : (
            <p className={styles.notice}>{tr("engineering.noOngoing")}</p>
          ))}
        <div className={brands && !workload ? styles.chartWorkload : undefined}>
          <EngineeringBars
            {...rowProps}
            title={tr(
              brands
                ? "engineering.stageChart"
                : "engineering.engineerStageChart",
            )}
            bars={localized(stages)}
          />
        </div>
        {workload && (
          <div className={styles.pairedWorkload}>
            {register && !workloadOpen && (
              <button
                type="button"
                className={styles.workloadToggle}
                aria-expanded={workloadOpen}
                onClick={toggleWorkload}
              >
                {tr("engineering.workloadChart")}
                <span aria-hidden="true">{workloadOpen ? "−" : "+"}</span>
              </button>
            )}
            {workloadOpen && (
              <EngineeringColumns
                {...rowProps}
                title={tr("engineering.workloadChart")}
                mode="workload"
                collapse={register ? toggleWorkload : undefined}
                bars={localized(workload)}
              />
            )}
          </div>
        )}
      </SalesChartPresentation.Provider>
    </div>
  );
}

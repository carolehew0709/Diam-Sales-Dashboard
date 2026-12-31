"use client";

import { integerAxis } from "@/lib/chart-axis";
import { useWorkbookGroup } from "./use-workbook-group";
import { GraphicCard } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { useRef, useState, type ReactNode } from "react";
import {
  isPipelineExternalCustomer,
  pipelineStages,
  weekLabel,
  weekStart,
  previousPipelineWeek,
  pipelineRows,
  type PipelineSnapshot,
  type PipelineFilters,
  pipelineStatuses,
  type PipelineStage,
  type Opportunity,
} from "@/lib/pipeline";
import {
  contributionRanking,
  forecast,
  closeByMonth,
  stageShares,
  groupPipelineRows,
  stageTeamTotals,
  teamProjectSummary,
} from "@/lib/pipeline-workspace";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";

function Table({
  title,
  columns,
  rows,
  browse = false,
  sticky = false,
  total,
}: {
  title: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
  sticky?: boolean;
  total?: ReactNode[];
  browse?: boolean;
}) {
  const {tr,locale}=useI18n();
  const [search,setSearch]=useState("");
  const [sort,setSort]=useState("amount");
  const [index,setIndex]=useState(0);
  const matches=browse?rows.filter(r=>String(r.cells[0]).toLowerCase().includes(search.trim().toLowerCase())):rows;
  if(browse&&sort==="name")matches.sort((a,b)=>a.key.localeCompare(b.key,locale));
  if(browse&&sort==="count")matches.sort((a,b)=>Number(b.cells[1])-Number(a.cells[1]));
  const last=Math.max(0,Math.ceil(matches.length/15)-1),page=Math.min(index,last);
  const visible=browse?matches.slice(page*15,page*15+15):matches;
  return (<>
    {browse && <div className="ux-directory">
      <input type="search" placeholder={tr("ux.search")} aria-label={tr("ux.search")} value={search} onChange={e=>{setSearch(e.target.value);setIndex(0)}}/>
      <select value={sort} aria-label={tr("ux.sort")} onChange={e=>{setSort(e.target.value);setIndex(0)}}>
        <option value="amount">{tr("pipeline.detail.amount")} ↓</option><option value="count">{tr("pipeline.detail.opportunities")} ↓</option><option value="name">{tr("ux.name")} ↑</option>
      </select>
      <span role="status">{tr("ux.count",{count:matches.length})}</span>
    </div>}
    <div
      className={styles.tableWrap}
      tabIndex={0}
      role="region"
      aria-label={title}
    >
      <table
        className={`${styles.table} ${sticky ? styles.stickyTable : ""}`}
        aria-label={title}
      >
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map(({ key, cells }) => (
            <tr key={key}>
              <th scope="row">{cells[0]}</th>
              {cells.slice(1).map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
          {!visible.length && (
            <tr>
              <td colSpan={columns.length}>{tr(search?"ux.none":"pipeline.detail.empty")}</td>
            </tr>
          )}
        </tbody>
        {total && visible.length>0 && <tfoot><tr>
          <th scope="row">{total[0]}</th>
          {total.slice(1).map((cell,index)=><td key={index}>{cell}</td>)}
        </tr></tfoot>}
      </table>
    </div>
    {browse && last>0 && <div className="ux-directory">
      <button className="apac-button" disabled={!page} onClick={e=>{setIndex(page-1);e.currentTarget.closest("section")?.scrollIntoView()}}>{tr("salesOps.previous")}</button>
      <span>{page+1} / {last+1}</span>
      <button className="apac-button" disabled={page===last} onClick={e=>{setIndex(page+1);e.currentTarget.closest("section")?.scrollIntoView()}}>{tr("salesOps.next")}</button>
    </div>}
    </>
  );
}

function useFormats() {
  const { locale } = useI18n();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  return {
    amount: (value: number | null) =>
      value === null ? "—" : number.format(value),
    rate: (value: number | null) =>
      value === null ? "—" : percent.format(value),
  };
}

export function PipelineStageTeamChart({
  context,
  rows,
  period,
}: {
  context: string;
  rows: Opportunity[];
  period: "weekly" | "ytd";
}) {
  const { tr } = useI18n();
  const title = tr("pipeline.teamStages");
  const periodLabel = tr(
    period === "weekly" ? "pipeline.weekly" : "pipeline.ytd",
  );
  const { amount, rate } = useFormats();
  const teams = [...groupPipelineRows(rows, (row) => row.team)].sort(
    ([a], [b]) => a.localeCompare(b),
  );
  const stages: (PipelineStage | "")[] = [...pipelineStages];
  if (rows.some((row) => !row.stage)) stages.push("");
  const data = teams.map(([team, records]) => ({
    name: team || tr("pipeline.unspecified"),
    ...stageTeamTotals(records, stages),
  }));
  const labels = stages.map((stage) =>
    stage ? tr(`pipeline.stage.${stage}`) : tr("pipeline.unspecified"),
  );
  const colors = [
    "#b4843e",
    "#728ca3",
    "#967795",
    "#548b7f",
    "#235c50",
    "#a29b90",
  ];
  const metrics = [
    tr("pipeline.projects"),
    tr("pipeline.detail.amount"),
    tr("pipeline.detail.winRate"),
  ];
  const columns = [tr("pipeline.salesTeam"), ...labels, ...metrics];
  const width = 1140,
    height = 83 + data.length * 52;
  const blocks = [
    { x: 764, w: 94 },
    { x: 866, w: 166 },
    { x: 1040, w: 96 },
  ];
  if (!data.length) return <p>{tr("pipeline.noResults")}</p>;
  return (
    <div className={styles.stageBars}>
      <GraphicCard
        title={title}
        context={[periodLabel, context].join(" · ")}
        note={tr("pipeline.detail.stageBasis")}
        width={width}
        height={height}
        table={
          <Table
            title={title}
            sticky
            columns={columns}
            rows={data.map((t) => ({
              key: t.name,
              cells: [
                t.name,
                ...t.byStage,
                t.projects,
                amount(t.kEUR),
                rate(t.winRate),
              ],
            }))}
          />
        }
        exportTable={{
          columns: columns.map((label, i) => ({
            label,
            format: i === columns.length - 1 ? "0.00%" : undefined,
          })),
          rows: data.map((t) => [
            t.name,
            ...t.byStage,
            t.projects,
            t.kEUR,
            t.winRate,
          ]),
        }}
      >
        <text x={6} y={53} fontWeight={600}>
          {columns[0]}
        </text>
        <text x={179} y={28} fontWeight={600}>
          {tr("pipeline.detail.stageShare")}
        </text>
        {labels.map((label, i) => (
          <g
            key={label}
            transform={`translate(${[179, 282, 360, 461, 565, 660][i]} 53)`}
          >
            <rect y={-10} width={11} height={11} rx={3} fill={colors[i]} />
            <text x={16}>{label}</text>
          </g>
        ))}
        {blocks.map(({ x, w }, i) => (
          <g key={x}>
            <rect
              x={x}
              y={19}
              width={w}
              height={height - 24}
              rx={10}
              fill={["#f8f4ec", "#f0f4f6", "#eef5f1"][i]}
            />
            <text x={x + w / 2} y={50} fontWeight={600} textAnchor="middle">
              {metrics[i]}
            </text>
          </g>
        ))}
        {data.map((t, i) => {
          const shares = stageShares(t.byStage);
          const values = [String(t.projects), amount(t.kEUR), rate(t.winRate)];
          const y = 96 + i * 52;
          let previousCallout = 130;
          return (
            <g key={t.name} transform={`translate(0 ${y})`} fontSize={15}>
              <text x={6} y={5} fontWeight={600}>
                {t.name.length > 19 ? t.name.slice(0, 18) + "…" : t.name}
              </text>
              {shares.map((share, j) => {
                if (!share) return null;
                const n = t.byStage[j],
                  x = 179 + 560 * shares.slice(0, j).reduce((a, b) => a + b, 0),
                  w = 560 * share;
                const outside = w < 10 + String(n).length * 8;
                const center = x + w / 2;
                // Tiny segments keep their true widths. Put their counts just above the bar.
                const labelX = outside
                  ? Math.max(
                      previousCallout + 24,
                      Math.min(center, 739 - 24 * (shares.length - j - 1)),
                    )
                  : center;
                if (outside) previousCallout = labelX;
                return (
                  <ChartMark
                    key={j}
                    lift={[0, 0]}
                    color={colors[j]}
                    data={{
                      title: t.name,
                      rows: [
                        {
                          label: labels[j],
                          value: n + " (" + rate(share) + ")",
                        },
                      ],
                    }}
                    hit={
                      <>
                        <rect
                          x={x}
                          y={-13}
                          width={w}
                          height={26}
                          fill="white"
                        />
                        {outside && (
                          <rect
                            x={labelX - 11}
                            y={-35}
                            width={22}
                            height={21}
                            fill="white"
                          />
                        )}
                      </>
                    }
                  >
                    <rect
                      x={x}
                      y={-12}
                      width={w}
                      height={24}
                      rx={Math.min(4, w / 3)}
                      fill={colors[j]}
                      stroke="#fffefa"
                      strokeWidth={Math.min(1, w / 4)}
                    />
                    {outside && (
                      <line
                        x1={center}
                        x2={labelX}
                        y1={-12}
                        y2={-18}
                        stroke={colors[j]}
                      />
                    )}
                    <text
                      x={labelX}
                      y={outside ? -21 : 5}
                      fontWeight={700}
                      fontSize={13}
                      fill={outside ? "#383831" : "white"}
                      textAnchor="middle"
                    >
                      {n}
                    </text>
                  </ChartMark>
                );
              })}
              {blocks.map(({ x, w }, j) => (
                <text
                  key={x}
                  x={x + w / 2}
                  y={5}
                  textAnchor="middle"
                  fontWeight={700}
                  fill={["#795522", "#38596d", "#235c50"][j]}
                >
                  {values[j]}
                </text>
              ))}
            </g>
          );
        })}
      </GraphicCard>
    </div>
  );
}

const teamColors = [
  "#b4843e",
  "#54758d",
  "#548b7f",
  "#957794",
  "#c99276",
  "#516058",
  "#d1be94",
  "#8faabb",
  "#938d80",
];

function CloseChart({
  rows,
  year,
  context,
}: {
  rows: Opportunity[];
  year: string;
  context: string;
}) {
  const { tr, locale } = useI18n();
  const { amount } = useFormats();
  const { teams, months, bars } = closeByMonth(rows, year);
  const fmt = new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  });
  const label = (month: string) =>
    fmt.format(new Date(month + "-01T00:00:00Z"));
  const names = teams.map((t) => t.team || tr("pipeline.unspecified"));
  const title = tr("pipeline.detail.amount");
  const axis = integerAxis(bars.flatMap((b) => [b.high, b.low]));
  const y = (v: number) => 42 + ((axis.max - v) / (axis.max - axis.min)) * 225;
  const step = 890 / Math.max(1, bars.length),
    w = Math.min(54, step * 0.55);
  const note = tr("pipeline.detail.closeBasis", {
    count: rows.filter((r) => !r.expectedClose).length,
  });
  const table = (
    <Table
      title={tr("pipeline.detail.expectedClose")}
      sticky
      columns={[tr("pipeline.salesTeam"), ...months.map(label)]}
      rows={teams.map((t, i) => ({
        key: names[i],
        cells: [names[i], ...t.values.map(amount)],
      }))}
    />
  );
  return (
    <GraphicCard
      title={tr("pipeline.detail.closeChart")}
      context={[year, context, "kEUR"].join(" · ")}
      note={note}
      table={table}
      width={1000}
      height={bars.length ? 325 + Math.ceil(names.length / 5) * 26 : 85}
      exportTable={{
        columns: [
          { label: tr("pipeline.salesTeam") },
          ...months.map((m) => ({
            label: label(m) + " (kEUR)",
            format: "0.00",
          })),
        ],
        rows: teams.map((t, i) => [names[i], ...t.values]),
      }}
    >
      {!bars.length ? (
        <text x={500} y={45} textAnchor="middle">
          {tr("pipeline.detail.empty")}
        </text>
      ) : (
        <>
          {axis.ticks.map((t) => (
            <g key={t}>
              <line
                x1={78}
                x2={968}
                y1={y(t)}
                y2={y(t)}
                stroke={t ? "#e6e0d6" : "#aca594"}
              />
              <text x={66} y={y(t) + 5} textAnchor="end" fill="#706f67">
                {amount(t)}
              </text>
            </g>
          ))}
          {bars.map(({ month, total, segments, high }, i) => {
            const x = 78 + (i + 0.5) * step;
            return (
              <ChartMark
                key={month}
                lift={[0, 0]}
                color="#ab7b33"
                data={{
                  title: label(month) + " · " + year,
                  subtitle: title,
                  rows: [
                    ...segments.flatMap((s, j) =>
                      s ? [{ label: names[j], value: amount(s.value) }] : [],
                    ),
                    {
                      label: tr("pipeline.status.total"),
                      value: amount(total),
                    },
                  ],
                }}
                hit={
                  <rect
                    x={x - step / 2}
                    width={step}
                    y={14}
                    height={281}
                    fill="white"
                  />
                }
              >
                <g>
                  {segments.map(
                    (s, j) =>
                      s && (
                        <rect
                          key={j}
                          x={x - w / 2}
                          y={Math.min(y(s.start), y(s.end))}
                          width={w}
                          height={Math.abs(y(s.start) - y(s.end))}
                          rx={2}
                          fill={teamColors[j % teamColors.length]}
                        />
                      ),
                  )}
                  <text
                    x={x}
                    y={y(high) - 10}
                    textAnchor="middle"
                    fontWeight={700}
                  >
                    {amount(total)}
                  </text>
                  <text x={x} y={292} textAnchor="middle">
                    {label(month)}
                  </text>
                </g>
              </ChartMark>
            );
          })}
          {names.map((name, i) => (
            <g
              key={i}
              transform={`translate(${30 + (i % 5) * 194} ${323 + Math.floor(i / 5) * 26})`}
            >
              <rect
                y={-10}
                width={12}
                height={12}
                rx={3}
                fill={teamColors[i % teamColors.length]}
              />
              <text x={19}>
                {name.length > 22 ? name.slice(0, 21) + "…" : name}
              </text>
            </g>
          ))}
        </>
      )}
    </GraphicCard>
  );
}

export function ExpectedClose({
  rows,
  context,
}: {
  rows: Opportunity[];
  context: string;
}) {
  const { tr } = useI18n();
  const [yearChoice, setYear] = useState("");
  const years = [
    ...new Set(
      rows.flatMap((r) =>
        r.expectedClose ? [r.expectedClose.slice(0, 4)] : [],
      ),
    ),
  ].sort();
  const year = years.includes(yearChoice) ? yearChoice : years[0];
  const root = useRef<HTMLDivElement>(null);
  const chart = () => <CloseChart rows={rows} year={year} context={context} />;
  useWorkbookGroup(root, year ? chart : null);
  return (
    <section
      className={styles.panel}
      aria-label={tr("pipeline.section.forecast")}
    >
      <div className={styles.sectionHeading}>
        <h2>{tr("pipeline.detail.expectedClose")}</h2>
        {year && (
          <label className={styles.week}>
            {tr("pipeline.detail.year")}
            <select
              aria-label={tr("pipeline.detail.year")}
              value={year}
              onChange={(event) => setYear(event.target.value)}
            >
              {years.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div ref={root}>
        {year ? (
          chart()
        ) : (
          <p className={styles.note}>{tr("pipeline.detail.empty")}</p>
        )}
      </div>
    </section>
  );
}

export function PipelineContributions({
  rows,
  keyIds,
}: {
  rows: Opportunity[];
  keyIds: Set<string>;
}) {
  const { tr } = useI18n();
  const { amount, rate } = useFormats();
  const opportunities = tr("pipeline.detail.opportunities");
  const amountTitle = tr("pipeline.detail.amount");
  return (
    <section
      className={styles.rankingPanels}
      aria-label={tr("pipeline.section.contributions")}
    >
      {(["project", "brand"] as const).map((by) => {
        const title = tr(
          by === "project"
            ? "pipeline.detail.topProjects"
            : "pipeline.detail.topBrands",
        );
        const ranking = contributionRanking(rows, by);
        const largest = Math.max(0, ...ranking.map((r) => r.value));
        return (
          <section className={styles.panel} key={by}>
            <h2>{title}</h2>
            <p className={styles.note}>
              {amountTitle} · {tr("pipeline.detail.contributionBasis")}
            </p>
            {!ranking.length && <p>{tr("pipeline.detail.empty")}</p>}
            <ol className={styles.rankList}>
              {ranking.map(({ key, code, label, value, share }) => (
                <li key={key}>
                  {by === "project" && (
                    <div className={styles.tableStack}>
                      <strong>{code}</strong>
                      {keyIds.has(key) && (
                        <small className={styles.keyBadge}>
                          ★ {tr("pipeline.detail.key")}
                        </small>
                      )}
                    </div>
                  )}
                  <div className={styles.rankLabel}>
                    <span>
                      {by === "project" && label === code ? "—" : label}
                    </span>
                    <div aria-hidden="true">
                      <div
                        style={{
                          width:
                            (largest > 0
                              ? (100 * Math.max(0, value)) / largest
                              : 0) + "%",
                        }}
                      />
                    </div>
                  </div>
                  <div className={styles.rankValue}>
                    <strong>{amount(value)}</strong>
                    <small>{rate(share)}</small>
                  </div>
                </li>
              ))}
            </ol>
            <details className="graphic-data">
              <summary>{tr("pipeline.detail.table")}</summary>
              <Table
                title={title}
                columns={[
                  ...(by === "project"
                    ? [tr("pipeline.detail.projectNumber")]
                    : []),
                  tr(
                    by === "project"
                      ? "pipeline.detail.project"
                      : "pipeline.detail.brand",
                  ),
                  opportunities,
                  amountTitle,
                  tr("pipeline.detail.contribution"),
                ]}
                rows={ranking.map(
                  ({ key, label, code, count, value, share }) => ({
                    key,
                    cells: [
                      ...(by === "project"
                        ? [
                            <span className={styles.tableStack}>
                              {code || "—"}
                              {keyIds.has(key) && (
                                <small className={styles.keyBadge}>
                                  ★ {tr("pipeline.detail.key")}
                                </small>
                              )}
                            </span>,
                          ]
                        : []),
                      by === "project" && label === code ? "—" : label,
                      count,
                      amount(value),
                      <span className={styles.contribution}>
                        {rate(share)}
                        {share !== null && share > 0 && (
                          <meter
                            max={1}
                            value={Math.min(1, share)}
                            aria-hidden="true"
                          />
                        )}
                      </span>,
                    ],
                  }),
                )}
              />
            </details>
          </section>
        );
      })}
    </section>
  );
}

function groupDetails(
  rows: Opportunity[],
  field: "team" | "salesperson" | "customer" | "brand",
) {
  if (!rows.some((row) => row[field])) return [];
  return [...groupPipelineRows(rows, (row) => row[field] || "")]
    .map(([key, records]) => ({ key, records, value: forecast(records) }))
    .sort(
      (a, b) =>
        (b.value ?? -Infinity) - (a.value ?? -Infinity) ||
        a.key.localeCompare(b.key),
    );
}

export function PipelineSalespersonDetail({
  rows,
  current,
  previous,
  filters,
  asOf,
}: {
  rows: Opportunity[];
  current: PipelineSnapshot[];
  previous: PipelineSnapshot[];
  filters: PipelineFilters;
  asOf: string;
}) {
  const { tr, locale } = useI18n();
  const { amount } = useFormats();
  const [person, setPerson] = useState("");
  const previousWeek = previousPipelineWeek(asOf);
  const prior = current.flatMap((snapshot) =>
    previous.filter(
      (s) =>
        s.entityId === snapshot.entityId && weekStart(s.asOf) === previousWeek,
    ),
  );
  const before =
    prior.length === current.length ? pipelineRows(prior, filters) : null;
  const people = [
    ...new Set(
      [...rows, ...(before ?? [])]
        .map((r) => r.salesperson)
        .filter((n): n is string => !!n),
    ),
  ].sort();
  const selected = people.includes(person) ? person : "";
  const selectPerson = (records: Opportunity[]) =>
    selected ? records.filter((r) => r.salesperson === selected) : records;
  const { teams, total } = teamProjectSummary(
    selectPerson(rows),
    before === null ? null : selectPerson(before),
  );
  const change = new Intl.NumberFormat(locale, {
    signDisplay: "exceptZero",
    maximumFractionDigits: 2,
  });
  const delta = (n: number | null) => (n === null ? "—" : change.format(n));
  const cells = (label: string, r: typeof total) => [
    label,
    r.projects,
    amount(r.income),
    delta(r.projectChange),
    delta(r.incomeChange),
    r.noIncome,
    r.opportunities,
    amount(r.won),
    amount(r.ongoing),
  ];
  const title = selected
    ? tr("pipeline.detail.people") + " · " + selected
    : tr("pipeline.section.bySalesperson");
  return (
    <section className={styles.panel}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <h2>{title}</h2>
        {selected && (
          <button
            type="button"
            className="apac-button"
            onClick={() => setPerson("")}
          >
            {tr("ux.teamSummary")}
          </button>
        )}
        <label className="filter-field">
          {tr("pipeline.detail.salesperson")}
          <select value={selected} onChange={(e) => setPerson(e.target.value)}>
            <option value="">{tr("pipeline.all")}</option>
            {people.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className={styles.note}>
        {weekLabel(weekStart(asOf))} (
        {[...new Set(current.map((s) => s.asOf))].join(" / ")}) −{" "}
        {weekLabel(previousWeek)}{" "}
        {before === null
          ? tr("pipeline.detail.noPrior")
          : "(" + [...new Set(prior.map((s) => s.asOf))].join(" / ") + ")"}
      </p>
      <Table
        title={title}
        sticky
        columns={[
          tr("pipeline.salesTeam"),
          tr("pipeline.projects"),
          tr("pipeline.detail.pipeline"),
          tr("pipeline.detail.projectChange"),
          tr("pipeline.detail.incomeChange"),
          tr("pipeline.detail.noAmount"),
          tr("pipeline.detail.opportunities"),
          tr("pipeline.detail.won"),
          tr("pipeline.detail.ongoing"),
        ]}
        rows={teams.map((t) => ({
          key: t.team,
          cells: cells(t.team || tr("pipeline.unspecified"), t),
        }))}
        total={cells(tr("pipeline.status.total"), total)}
      />
      <p className={styles.note}>{tr("pipeline.detail.teamBasis")}</p>
    </section>
  );
}

export function PipelineCustomerDetail({ rows }: { rows: Opportunity[] }) {
  const { tr } = useI18n();
  const { amount } = useFormats();
  const externalRows = rows.filter((row) =>
    isPipelineExternalCustomer(row.customer),
  );
  const fields = externalRows.length
    ? (["brand", "customer"] as const)
    : (["brand"] as const);
  return fields.map((field) => {
    const isCustomer = field === "customer";
    const title = tr(
      isCustomer ? "pipeline.detail.customers" : "pipeline.detail.brands",
    );
    return (
      <section className={styles.panel} key={field}>
        <h2>{title}</h2>
        {!isCustomer&&!externalRows.length&&<p className="ux-hint">{tr("ux.brand")}</p>}
        <Table browse sticky
          title={title}
          columns={[
            tr(isCustomer ? "common.customer" : "pipeline.detail.brand"),
            tr("pipeline.detail.opportunities"),
            tr("pipeline.detail.amount"),
            tr("pipeline.status"),
          ]}
          rows={groupDetails(isCustomer ? externalRows : rows, field).map(
            ({ key, records, value }) => ({
              key,
              cells: [
                key || tr("pipeline.unspecified"),
                records.length,
                amount(value),
                pipelineStatuses
                  .flatMap((status) => {
                    const count = records.filter(
                      (row) => row.status === status,
                    ).length;
                    return count
                      ? [`${tr(`pipeline.status.${status}`)} ${count}`]
                      : [];
                  })
                  .join(" · "),
              ],
            }),
          )}
        />
      </section>
    );
  });
}

"use client";

import { GraphicCard } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { useState, type ReactNode } from "react";
import {
  isPipelineExternalCustomer,
  pipelineStages,
  pipelineStatuses,
  type PipelineStage,
  type Opportunity,
} from "@/lib/pipeline";
import {
  contributionRanking,
  forecast,
  groupPipelineRows,
  stageTeamTotals,
} from "@/lib/pipeline-workspace";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";

function Table({
  title,
  columns,
  rows,
  browse = false,
  sticky = false,
}: {
  title: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
  sticky?: boolean;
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
  title,
}: {
  context: string;
  rows: Opportunity[];
  title: string;
}) {
  const { tr } = useI18n();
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
  const max = Math.max(1, ...data.flatMap((t) => t.byStage));
  const width = 1250,
    step = 650 / stages.length;
  const columns = [
    tr("pipeline.salesTeam"),
    ...labels,
    tr("pipeline.projects"),
    tr("pipeline.detail.amount"),
    tr("pipeline.detail.winRate"),
  ];
  if (!data.length) return <p>{tr("pipeline.noResults")}</p>;
  return (
    <div className={styles.stageBars}>
      <GraphicCard
        title={title}
        context={context}
        note={tr("pipeline.detail.stageBasis")}
        width={width}
        height={60 + data.length * 46}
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
        <g fontSize={14} fontWeight={600}>
          <text x={8} y={25}>
            {columns[0]}
          </text>
          {labels.map((label, i) => (
            <text key={label} x={194 + step * i} y={25}>
              {label}
            </text>
          ))}
          {columns.slice(-3).map((label, i) => (
            <text key={label} x={[918, 1120, 1238][i]} y={25} textAnchor="end">
              {label}
            </text>
          ))}
        </g>
        {data.map((t, i) => (
          <ChartMark
            key={t.name}
            lift={[0, 0]}
            color="#ad8139"
            data={{
              title: t.name,
              rows: [
                ...t.byStage.map((n, j) => ({
                  label: labels[j],
                  value: String(n),
                })),
                { label: columns.at(-2)!, value: amount(t.kEUR) },
                { label: columns.at(-1)!, value: rate(t.winRate) },
              ],
            }}
          >
            <g transform={`translate(0 ${40 + i * 46})`} fontSize={15}>
              <rect
                width={width}
                height={45}
                rx={5}
                fill={i % 2 ? "#fffefa" : "#f7f5ef"}
              />
              <text x={8} y={28} fontWeight={600}>
                {t.name.length > 21 ? t.name.slice(0, 20) + "…" : t.name}
              </text>
              {t.byStage.map((n, j) => (
                <g key={j} transform={`translate(${194 + step * j} 0)`}>
                  <rect
                    y={15}
                    height={15}
                    rx={4}
                    width={n ? ((step - 47) * n) / max : 0}
                    fill={colors[j]}
                  />
                  <text
                    x={step - 19}
                    y={28}
                    textAnchor="end"
                    fill={n ? "#21221d" : "#918e86"}
                  >
                    {n}
                  </text>
                </g>
              ))}
              <g textAnchor="end" fontWeight={600}>
                <text x={918} y={28}>
                  {t.projects}
                </text>
                <text x={1120} y={28}>
                  {amount(t.kEUR)}
                </text>
                <text x={1238} y={28} fill="#235c50">
                  {rate(t.winRate)}
                </text>
              </g>
            </g>
          </ChartMark>
        ))}
      </GraphicCard>
    </div>
  );
}

export function ExpectedClose({ rows }: { rows: Opportunity[] }) {
  const { tr, locale } = useI18n();
  const { amount } = useFormats();
  const [yearChoice, setYear] = useState("");
  const dated = rows.filter((row) => row.expectedClose);
  const years = [
    ...new Set(dated.map((row) => row.expectedClose!.slice(0, 4))),
  ].sort();
  const year = years.includes(yearChoice) ? yearChoice : years[0];
  const months = Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat(locale, {
      month: "short",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2026, index, 1)));
    return { key, label };
  });
  const teams = groupPipelineRows(
    dated.filter((row) => row.expectedClose!.startsWith(year)),
    (row) => row.team,
  );
  const title = tr("pipeline.detail.expectedClose");
  return (
    <section
      className={styles.panel}
      aria-label={tr("pipeline.section.forecast")}
    >
      <div className={styles.sectionHeading}>
        <h2>{title}</h2>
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
      {year ? (
        <Table
          title={title}
          sticky
          columns={[
            tr("pipeline.salesTeam"),
            ...months.map(({ label }) => label),
          ]}
          rows={[...teams]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([team, records]) => {
              const byMonth = groupPipelineRows(records, (row) =>
                row.expectedClose!.slice(0, 7),
              );
              return {
                key: team,
                cells: [
                  team || tr("pipeline.unspecified"),
                  ...months.map(({ key }) => {
                    const bucket = byMonth.get(key);
                    const value = bucket ? forecast(bucket) : null;
                    return value === null ? "—" : `${amount(value)} kEUR`;
                  }),
                ],
              };
            })}
        />
      ) : (
        <p className={styles.note}>{tr("pipeline.detail.empty")}</p>
      )}
      <p className={styles.note}>
        {tr("pipeline.detail.closeBasis", {
          count: rows.length - dated.length,
        })}
      </p>
    </section>
  );
}

export function PipelineContributions({ rows }: { rows: Opportunity[] }) {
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
        return (
          <section className={styles.panel} key={by}>
            <h2>{title}</h2>
            <Table
              title={title}
              columns={[
                tr(
                  by === "project"
                    ? "pipeline.detail.project"
                    : "pipeline.detail.brand",
                ),
                opportunities,
                amountTitle,
                tr("pipeline.detail.contribution"),
              ]}
              rows={contributionRanking(rows, by).map(
                ({ key, label, code, count, value, share }) => ({
                  key,
                  cells: [
                    <span className={styles.tableStack}>
                      {label}
                      {code && code !== label && <small>{code}</small>}
                    </span>,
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
            <p className={styles.note}>
              {tr("pipeline.detail.contributionBasis")}
            </p>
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

export function PipelineSalespersonDetail({ rows }: { rows: Opportunity[] }) {
  const { tr } = useI18n();
  const { amount } = useFormats();
  const [person, setPerson] = useState("");
  const people = [...new Set(rows.map(r=>r.salesperson).filter((n): n is string => !!n))].sort();
  const selected = people.includes(person) ? person : "";
  const title = selected ? tr("pipeline.detail.people")+" · "+selected : tr("pipeline.section.bySalesperson");
  return (
    <section className={styles.panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:12}}>
        <h2>{title}</h2>
        {selected && <button type="button" className="apac-button" onClick={()=>setPerson("")}>{tr("ux.teamSummary")}</button>}
        <label className="filter-field">{tr("pipeline.detail.salesperson")}
          <select value={selected} onChange={e=>setPerson(e.target.value)}>
            <option value="">{tr("pipeline.all")}</option>
            {people.map(n=><option key={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <Table
        title={title}
        columns={[
          tr("pipeline.salesTeam"),
          tr("pipeline.detail.opportunities"),
          tr("pipeline.detail.pipeline"),
          tr("pipeline.detail.won"),
          tr("pipeline.detail.ongoing"),
        ]}
        rows={groupDetails(selected ? rows.filter(r=>r.salesperson===selected) : rows, "team").map(
          ({ key, records, value }) => ({
            key,
            cells: [
              key || tr("pipeline.unspecified"),
              records.length,
              amount(value),
              ...(["won", "active"] as const).map((status) => {
                const subset = records.filter((row) => row.status === status);
                return amount(subset.length ? forecast(subset) : 0);
              }),
            ],
          }),
        )}
      />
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

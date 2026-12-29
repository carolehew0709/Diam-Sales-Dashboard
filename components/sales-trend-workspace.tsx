"use client";
import { useEffect, useRef, useState } from "react";
import { integerAxis } from "@/lib/chart-axis";
import { FinanceTeamChart } from "./finance-team-chart";
import { GraphicCard } from "./graphic-card";
import { ComboPlot } from "./graphic-plots";
import { useI18n } from "./i18n-provider";
import { useWorkbookGroup } from "./use-workbook-group";
import { months, type Dashboard } from "@/lib/dashboard";
import { customerAnalysisQuery } from "@/lib/dashboard-presentation";
import { salesNumber } from "@/lib/chart-tooltip";
import {
  monthlyDetailCustomer,
  monthlyDetailPoints,
  monthlyDetailRows,
  monthlyDetailYears,
  monthlyFinanceDetails,
  type MonthlyDetailFilters,
  type customerMonthlyView,
} from "@/lib/customer-monthly";
import type { MessageKey } from "@/lib/i18n";
import styles from "./sales-trend-workspace.module.css";

type View = ReturnType<typeof customerMonthlyView>;
type Source = NonNullable<View["source"]>;
const categoryKeys: Record<string, MessageKey> = {
  "Key Customer": "graphics.keyCustomers",
  "Other Customers": "graphics.otherCustomers",
  Intergroup: "monthlyDetail.intergroup",
  "Intergroup D3": "graphics.intergroupD3",
  "Intergroup FR": "graphics.intergroupFR",
  "Intergroup Other Customers": "graphics.intergroupOther",
};

function MonthlyDetailChart({
  source,
  selection,
  approvedTeamBudgets,
  exportOnly = false,
}: {
  source: Source;
  selection: MonthlyDetailFilters;
  approvedTeamBudgets?: View["approvedTeamBudgets"];
  exportOnly?: boolean;
}) {
  const { tr, display, locale } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(
    root,
    exportOnly
      ? null
      : () => (
          <MonthlyDetailChart
            source={source}
            selection={selection}
            approvedTeamBudgets={approvedTeamBudgets}
            exportOnly
          />
        ),
  );
  const sharedAxis = integerAxis(
    monthlyDetailYears(source.details).flatMap((year) => {
      const filters = { ...selection, year };
      const annual = monthlyFinanceDetails(source.details, filters);
      return annual
        ? annual.points.flatMap((p) =>
            annual.actualThroughMonth === null
              ? [p.target, p.cumulativeTarget]
              : [p.actual, p.cumulativeActual],
          )
        : monthlyDetailPoints(source.details, filters).flatMap((p) => [
            p.monthly,
            p.ytd,
          ]);
    }),
  );
  const finance = monthlyFinanceDetails(source.details, selection);
  const through = finance
    ? finance.actualThroughMonth
    : source.details.cutoffMonth;
  const cutoff =
    through !== null && through < 12
      ? tr("monthlyDetail.cutoff", { month: display(months[through - 1]) })
      : null;
  const label = (name: string) =>
    categoryKeys[name] ? tr(categoryKeys[name]) : name;
  const context = [
    tr("regions.China"),
    String(selection.year),
    cutoff,
    selection.team === "__unassigned__"
      ? tr("team.unassigned")
      : selection.team || tr("team.all"),
    ...["category", "subgroup", "customer"].flatMap((k) =>
      selection[k as keyof MonthlyDetailFilters]
        ? [label(String(selection[k as keyof MonthlyDetailFilters]))]
        : [],
    ),
    "kEUR",
  ]
    .filter(Boolean)
    .join(" · ");
  const evidence = `${source.sourceFile} · ${source.details.sourceSheet}!${source.details.sourceRange}`;
  if (finance) {
    const title = tr("monthlyDetail.financeTitle", { year: selection.year });
    const approved =
      !selection.category && !selection.subgroup && !selection.customer
        ? approvedTeamBudgets?.find(({ year }) => year === selection.year)
        : undefined;
    const approvedAmount =
      selection.team === "__unassigned__" && approved
        ? undefined
        : selection.team
          ? approved?.rows.find(({ name }) => name === selection.team)?.budget
          : approved?.total;
    const budget =
      approvedAmount === undefined
        ? {
            label: tr("monthlyDetail.annualSourceBudget"),
            value:
              approved && selection.team === "__unassigned__"
                ? null
                : finance.budget,
          }
        : {
            label: tr("teamActual.approvedBudget"),
            value: approvedAmount,
            format: "#,##0.###",
          };
    const summary = [
      {
        label: cutoff
          ? tr("monthlyDetail.ytdActual", { period: cutoff })
          : tr("monthlyDetail.annualActual"),
        value: finance.actual,
      },
      budget,
      {
        label: tr("monthlyAttainment.rate"),
        value:
          budget.value && finance.actual !== null
            ? finance.actual / budget.value
            : null,
        format: "0.00%",
      },
      { label: tr("target.annual"), value: finance.annualTarget },
    ];
    const exactAmount = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 3,
    });
    const summaryText = (value: number | null, format?: string, digits = 0) =>
      format === "0.00%"
        ? salesNumber(value, locale, digits, "percent")
        : format && value !== null
          ? exactAmount.format(value)
          : salesNumber(value, locale, digits);
    const hasActualPeriod = finance.actualThroughMonth !== null;
    const monthLabels = hasActualPeriod
      ? [
          tr("monthlyDetail.monthlyActual"),
          tr("monthlyDetail.cumulativeActual"),
        ]
      : [tr("target.monthly"), tr("target.cumulative")];
    const [monthlyLabel, ytdLabel] = monthLabels;
    const periodLabel = new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    const approvalNote =
      approvedAmount === undefined
        ? ""
        : tr("teamActual.approvedBudgetNote", { year: selection.year });
    const note = [
      tr("monthlyDetail.financeSourceNote", { source: evidence }),
      approvalNote,
    ]
      .filter(Boolean)
      .join(" ");
    const exportNote =
      approvedAmount === undefined
        ? undefined
        : `${note} ${budget.label} ${exactAmount.format(approvedAmount)} kEUR.`;
    const points = finance.points.map((point) => ({
      monthly: hasActualPeriod ? point.actual : point.target,
      ytd: hasActualPeriod ? point.cumulativeActual : point.cumulativeTarget,
      label: display(months[point.month - 1]),
      estimated: null,
    }));
    const monthlyRows = points.map(({ monthly, ytd }, index) => [
      periodLabel.format(new Date(Date.UTC(selection.year, index, 1))),
      monthly,
      ytd,
    ]);
    return (
      <div ref={root} data-monthly-detail-chart>
        <dl className={styles.financeSummary} aria-label={title}>
          {summary.map(({ label, value, format }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {format === "0.00%" ? (
                  salesNumber(value, locale, 0, "percent")
                ) : (
                  <>
                    {salesNumber(value, locale)} <small>kEUR</small>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <GraphicCard
          title={title}
          context={context}
          note={note}
          exportNote={exportNote}
          height={395}
          exportTable={{
            columns: [
              { label: tr("monthlyDetail.period") },
              ...monthLabels.map((label) => ({ label: `${label} (kEUR)` })),
              ...summary.map(({ label, format }) => ({
                label: format === "0.00%" ? label : `${label} (kEUR)`,
                format,
              })),
              { label: tr("common.source") },
            ],
            rows: [
              ...monthlyRows.map((row) => [
                ...row,
                ...summary.map(() => null),
                evidence,
              ]),
              [
                String(selection.year),
                ...monthLabels.map(() => null),
                ...summary.map(({ value }) => value),
                approvalNote ? `${evidence} · ${approvalNote}` : evidence,
              ],
            ],
            summaryRows: [finance.points.length],
          }}
          table={
            <div className={styles.financeTables}>
              <table className="bu-table">
                <thead>
                  <tr>
                    <th>{tr("monthlyDetail.period")}</th>
                    {summary.map(({ label }) => (
                      <th key={label}>{label} (kEUR)</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{selection.year}</td>
                    {summary.map(({ label, value, format }) => (
                      <td key={label}>{summaryText(value, format, 2)}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <table className="bu-table">
                <thead>
                  <tr>
                    <th>{tr("monthlyDetail.period")}</th>
                    {monthLabels.map((label) => (
                      <th key={label}>{label} (kEUR)</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthlyRows.map((row) => (
                    <tr key={row[0]}>
                      {row.map((value, index) => (
                        <td key={index}>
                          {typeof value === "string"
                            ? value
                            : salesNumber(value, locale, 2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          }
        >
          <ComboPlot
            axis={sharedAxis}
            points={points}
            monthlyLabel={monthlyLabel}
            ytdLabel={ytdLabel}
            empty={tr(
              hasActualPeriod
                ? "graphics.noSales"
                : "monthlyDetail.noMonthlyTarget",
            )}
          />
        </GraphicCard>
      </div>
    );
  }
  const points = monthlyDetailPoints(source.details, selection);
  const note = tr("monthlyDetail.sourceNote", {
    source: evidence,
  });
  return (
    <div ref={root} data-monthly-detail-chart>
      <GraphicCard
        title={tr("monthlyDetail.title")}
        context={context}
        note={note}
        height={395}
        table={
          <table className="bu-table">
            <thead>
              <tr>
                <th>{tr("common.month")}</th>
                <th>{tr("graphics.monthlySales")} (kEUR)</th>
                <th>{tr("graphics.cumulativeSales")} (kEUR)</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point, i) => (
                <tr key={i}>
                  <td>{display(months[i])}</td>
                  <td>{salesNumber(point.monthly, locale, 2)}</td>
                  <td>{salesNumber(point.ytd, locale, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        exportTable={{
          columns: [
            { label: tr("common.month") },
            { label: `${tr("graphics.monthlySales")} (kEUR)` },
            { label: `${tr("graphics.cumulativeSales")} (kEUR)` },
            { label: tr("common.source") },
          ],
          rows: points.map((p, i) => [
            display(months[i]),
            p.monthly,
            p.ytd,
            `${source.sourceFile} · ${source.details.sourceSheet}`,
          ]),
        }}
      >
        <ComboPlot
          axis={sharedAxis}
          points={points.map((p, i) => ({
            ...p,
            label: display(months[i]),
            estimated: i >= source.details.cutoffMonth,
          }))}
          monthlyLabel={tr("graphics.monthlySales")}
          ytdLabel={tr("graphics.cumulativeSales")}
          empty={tr("graphics.noSales")}
        />
      </GraphicCard>
    </div>
  );
}

type MonthlyWorkspaceProps = {
  independent?: boolean;
  data: Dashboard;
  team: string;
  customer: string;
};

const emptySelection: MonthlyDetailFilters = {
  year: 0,
  team: "",
  category: "",
  subgroup: "",
  customer: "",
};

export function TeamCustomerMonthlyDisclosure({
  defaultOpen = false,
  ...props
}: MonthlyWorkspaceProps & { defaultOpen?: boolean }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      className="graphics-entity-details"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        {defaultOpen && !props.independent
          ? tr("monthlyDetail.teamBudgetDisclosure", {
              year: props.data.filters.year,
            })
          : tr("monthlyDetail.financeDisclosure")}
      </summary>
      {props.independent && <p className="ux-hint">{tr("ux.independent")}</p>}
      {open && <TeamCustomerMonthlySales {...props} />}
    </details>
  );
}

function TeamCustomerMonthlySales({
  independent,
  data,
  team,
  customer,
}: MonthlyWorkspaceProps) {
  const { tr } = useI18n();
  const [financeYear] = useState(data.filters.year);
  const query = customerAnalysisQuery(
    independent
      ? {
          ...data.filters,
          year: financeYear,
          salesTeam: "all",
          customer: "all",
          region: "China",
          bu: "all",
          entity: "all",
          salesType: "all",
        }
      : data.filters,
    "",
  );
  const [response, setResponse] = useState<{
    key: string;
    view?: View;
    error?: boolean;
  }>();
  const [local, setLocal] = useState<{
    scope: string;
    selection: MonthlyDetailFilters;
  }>();
  const scope = JSON.stringify([query, team, customer]);
  const selection = local?.scope === scope ? local.selection : emptySelection;
  const key = `${query}|${data.revision}`;
  useEffect(() => {
    const c = new AbortController();
    void fetch(`/api/sales-monthly-details?${query}`, { signal: c.signal })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || !j.ok) throw Error();
        if (!c.signal.aborted) setResponse({ key, view: j.data });
      })
      .catch(() => {
        if (!c.signal.aborted) setResponse({ key, error: true });
      });
    return () => c.abort();
  }, [query, key]);
  const current = response?.key === key ? response : undefined,
    source = current?.view?.source;
  const approvedTeamBudgets = current?.view?.approvedTeamBudgets;
  const years = source ? monthlyDetailYears(source.details) : [];
  const effectiveTeam = team === "all" ? selection.team : team;
  const effective = source
    ? {
        ...selection,
        team: effectiveTeam,
        customer:
          customer === "all"
            ? selection.customer
            : monthlyDetailCustomer(source.details, effectiveTeam, customer),
        year: years.includes(selection.year)
          ? selection.year
          : years.includes(independent ? financeYear : data.filters.year)
            ? independent
              ? financeYear
              : data.filters.year
            : source.year,
      }
    : selection;
  const label = (name: string) =>
    categoryKeys[name]
      ? tr(categoryKeys[name])
      : name === "__unassigned__"
        ? tr("team.unassigned")
        : name || tr("team.unassigned");
  const pick = (field: keyof MonthlyDetailFilters, value: string) =>
    setLocal({
      scope,
      selection: {
        ...selection,
        [field]: field === "year" ? Number(value) : value,
        ...(field === "team"
          ? { category: "", subgroup: "", customer: "" }
          : field === "category"
            ? { subgroup: "", customer: "" }
            : field === "subgroup"
              ? { customer: "" }
              : {}),
      },
    });
  const options = (field: "team" | "category" | "subgroup" | "customer") => {
    if (!source) return [];
    const before: Partial<MonthlyDetailFilters> = {};
    if (field !== "team") before.team = effective.team;
    if (field === "subgroup" || field === "customer")
      before.category = effective.category;
    if (field === "customer") before.subgroup = effective.subgroup;
    const labels = monthlyDetailRows(source.details, before)
      .map((r) =>
        field === "team"
          ? r.team || "__unassigned__"
          : field === "category"
            ? r.path[0]
            : field === "subgroup"
              ? (r.path[1] ?? "")
              : r.name,
      )
      .filter(Boolean);
    if (field === "team") {
      const approved = approvedTeamBudgets?.find(
        ({ year }) => year === effective.year,
      );
      labels.push(...(approved?.rows.map(({ name }) => name) ?? []));
    }
    return [...new Set(labels)].sort().sort((a,b)=>Number(a==="__unassigned__")-Number(b==="__unassigned__"));
  };
  return (
    <div
      className={styles.workspace}
      aria-busy={!current}
      data-customer-status={
        !current ? "loading" : current.error ? "error" : undefined
      }
    >
      {!current ? (
        <p role="status">{tr("auth.updating")}</p>
      ) : !source ? (
        <p className="apac-notice" role={current?.error ? "alert" : undefined}>
          {tr(
            current?.error
              ? "monthlyDetail.loadError"
              : !current?.view?.permitted || !current?.view?.scopeMatches
                ? "monthlyDetail.scope"
                : "monthlyDetail.noSource",
          )}
        </p>
      ) : (
        <>
          <div
            className={styles.filters}
            aria-label={tr("monthlyDetail.filters")}
          >
            {independent && (
              <button
                type="button"
                className="apac-button"
                onClick={() => setLocal(undefined)}
              >
                {tr("ux.reset")}
              </button>
            )}
            <label>
              {tr("filters.years")}
              <select
                aria-label={tr("monthlyDetail.year")}
                value={effective.year}
                onChange={(e) => pick("year", e.target.value)}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            {(["team", "category", "customer"] as const).map((field) =>
              (field === "team" && team !== "all") ||
              (field === "customer" && customer !== "all") ? null : field ===
                "category" ? (
                <label key={field}>
                  {tr("monthlyDetail.category")}
                  <select
                    aria-label={tr("monthlyDetail.category")}
                    value={effective.subgroup || effective.category}
                    onChange={(e) => {
                      const v = e.target.value;
                      const group = v.startsWith("Intergroup");
                      setLocal({
                        scope,
                        selection: {
                          ...selection,
                          category: group ? "Intergroup" : v,
                          subgroup: group ? v : "",
                          customer: "",
                        },
                      });
                    }}
                  >
                    <option value="">{tr("ar.all")}</option>
                    {[
                      [
                        "Intergroup",
                        [
                          "Intergroup D3",
                          "Intergroup FR",
                          "Intergroup Other Customers",
                        ],
                      ],
                      [tr("ar.external"), ["Key Customer", "Other Customers"]],
                    ].map(([heading, values]) => (
                      <optgroup
                        key={String(heading)}
                        label={label(String(heading))}
                      >
                        {(values as string[]).map((v) => (
                          <option
                            key={v}
                            value={v}
                            disabled={
                              !monthlyDetailRows(source.details, {
                                team: effective.team,
                              }).some((r) => r.path.includes(v))
                            }
                          >
                            {label(v)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              ) : (
                <label key={field}>
                  {tr(
                    field === "team"
                      ? "team.label"
                      : field === "customer"
                        ? "ar.customer"
                        : field === "category"
                          ? "monthlyDetail.category"
                          : "monthlyDetail.subgroup",
                  )}
                  <select
                    aria-label={tr(`monthlyDetail.${field}`)}
                    value={effective[field]}
                    onChange={(e) => pick(field, e.target.value)}
                  >
                    <option value="">{tr("ar.all")}</option>
                    {effective[field] &&
                      !options(field).includes(effective[field]) && (
                        <option value={effective[field]}>
                          {label(effective[field])}
                        </option>
                      )}
                    {options(field).map((v) => (
                      <option key={v} value={v}>
                        {label(v)}
                      </option>
                    ))}
                  </select>
                </label>
              ),
            )}
          </div>
          <MonthlyDetailChart
            source={source}
            selection={effective}
            approvedTeamBudgets={approvedTeamBudgets}
          />
          {independent && source.details.financeYear && (
            <FinanceTeamChart
              source={source}
              budgets={approvedTeamBudgets ?? []}
            />
          )}
        </>
      )}
    </div>
  );
}

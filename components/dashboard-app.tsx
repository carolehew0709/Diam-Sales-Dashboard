"use client";
import { readSession } from "@/lib/client-session";
import { requestSignal } from "@/lib/request-signal";
import {ToTop} from "./ux-controls";
import {RecentModules} from "./recent-modules";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  loginDestination,
  isSalesPage,
  pagePath,
  parsePagePath,
  salesPageLabels,
  type Page,
  type SalesPage,
} from "@/lib/routes";
import { useI18n } from "@/components/i18n-provider";
import { matchesRegion } from "@/lib/entities";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  DashboardFilters,
  DashboardFilterState,
} from "./dashboard-filters";
import { useDataReveal } from "./use-data-reveal";
import { DashboardShell } from "@/components/dashboard-shell";
import { DepartmentWorkspace } from "@/components/department-workspace";
import { WorkspaceHome } from "@/components/workspace-home";
const PipelineApp = dynamic(() => import("@/components/pipeline-app").then(m=>m.PipelineApp), {loading: ModuleLoading});
const SalesOperations = dynamic(() => import("@/components/sales-operations").then(m=>m.SalesOperations), {loading: ModuleLoading});
const ReceivablesApp = dynamic(() => import("@/components/receivables-app").then(m=>m.ReceivablesApp), {loading: ModuleLoading});
import { hasReceivablesAccess } from "@/lib/receivables";
import { canAccessPage } from "@/lib/permissions";
import { hasEngineeringImportAccess } from "@/lib/engineering-access";
import { SalesMonthlyGraphic } from "@/components/sales-monthly-graphic";
import { MonthlyTargetGraphic } from "@/components/monthly-target-graphic";
import { SalesTeamWorkspace } from "@/components/sales-team-workspace";
import { TeamCustomerMonthlyDisclosure } from "@/components/sales-trend-workspace";
import {selectedFinancialCustomer} from "@/lib/finance-comparison";
import { SalesDimensionWorkspace } from "@/components/sales-dimension-workspace";
import {
  SalesGraphics,
  BusinessUnitGraphics,
  TeamContributionGraphic,
} from "@/components/sales-graphics";
import { CustomerGraphics } from "@/components/customer-graphics";
import { SnapshotPeriodControl } from "./snapshot-period-control";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ChartWorkbookExport } from "./chart-workbook-export";
import { SalesChartPresentation } from "./graphic-card";
import { salesNumber } from "@/lib/chart-tooltip";
import styles from "./sales-performance.module.css";
import commercial from "./commercial.module.css";
import {
  dashboardFilterKey,
  scopedSalesHeadline,
  showProspectForecast,
} from "@/lib/dashboard-presentation";
import {
  defaultFilters,
  formatK,
  formatUpdateDate,
  percent,
  months,
  chinaStripAmount,
  actualSalesForYear,
  selectedSalesScenario,
  sumKnown,
} from "@/lib/dashboard";
import type { Dashboard, Metric } from "@/lib/dashboard";
import type { Filters, User, Entity } from "@/lib/types";

function LoadingModule() {
  const { tr } = useI18n();
  return <p role="status">{tr("auth.loading")}</p>;
}
function ModuleLoading(){
 const {tr}=useI18n();
 return <div role="status" className="ux-loading">{tr("ux.loading")}</div>
}
const AdminPanel = dynamic(
  () => import("@/components/admin-panel").then((module) => module.AdminPanel),
  { loading: LoadingModule },
);
const ImportPortal = dynamic(
  () => import("@/components/import-portal").then((module) => module.ImportPortal),
  { loading: LoadingModule },
);
const SuppliersPortal = dynamic(
  () => import("@/components/suppliers-portal").then((module) => module.SuppliersPortal),
  { loading: LoadingModule },
);
const EngineeringApp = dynamic(
  () => import("@/components/engineering-app").then((module) => module.EngineeringApp),
  { loading: LoadingModule },
);
const QuotationApp = dynamic(() => import("@/components/quotation-app"));
const FreightQuoteWorkspace = dynamic(() => import("@/components/freight-quote-workspace"));
const LogisticsStatisticsWorkspace = dynamic(() => import("@/components/logistics-statistics-workspace"));

function MetricCard({
  label,
  value,
  note,
  children,
  accent = false,
  unit = "kEUR",
  period,
  periodDetail,
}: {
  label: string;
  value: string;
  note: string;
  children?: React.ReactNode;
  accent?: boolean;
  unit?: "kEUR" | "FY";
  period?: string;
  periodDetail?: string;
}) {
  return (
    <article className={`kpi-card ${accent ? "kpi-accent" : ""}`}>
      <div className="kpi-topline">
        <span>{label}</span>
        <small>{unit}</small>
      </div>
      <div className="kpi-value-row">
        <strong>{value}</strong>
        {period && (
          <span className="kpi-period">
            {period}
            <small>{periodDetail}</small>
          </span>
        )}
      </div>
      {children}
      <p>{note}</p>
    </article>
  );
}
function MetricsTable({
  rows,
  onSelect,
}: {
  rows: {
    id: string;
    name: string;
    description?: string;
    metrics: Metric;
    scenarioAmount: number | null;
    week?: number;
  }[];
  onSelect?: (id: string) => void;
}) {
  const { tr, display, locale } = useI18n();
  const detail = (value: number | null) => salesNumber(value, locale, 2);
  return (
    <div className="table-wrap">
      <table className="bu-table">
        <thead>
          <tr>
            <th>{tr("common.buEntity")}</th>
            <th className="numeric">{tr("metric.budget")}</th>
            <th className="numeric">{tr("metric.base")}</th>
            <th className="numeric">{tr("metric.prospect")}</th>
            <th className="numeric">{tr("metric.scenario")}</th>
            <th className="numeric">{tr("metric.coverage")}</th>
            <th className="numeric">{tr("metric.gap")}</th>
            <th className="numeric">{tr("metric.remainingShort")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                {onSelect ? (
                  <button
                    className="entity-link"
                    onClick={() => onSelect(r.id)}
                  >
                    {r.name}
                  </button>
                ) : (
                  <strong>{r.name}</strong>
                )}
                <small>
                  {r.description && display(r.description)}
                  {r.week ? ` · W${r.week}` : ""}
                </small>
              </td>
              <td className="numeric">{detail(r.metrics.budget)}</td>
              <td className="numeric">{detail(r.metrics.base)}</td>
              <td className="numeric">{detail(r.metrics.prospect)}</td>
              <td className="numeric">
                {detail(r.scenarioAmount)}
              </td>
              <td className="numeric">
                {salesNumber(r.metrics.coverage, locale, 2, "percent")}
              </td>
              <td className="numeric">{detail(r.metrics.gap)}</td>
              <td className="numeric">{detail(r.metrics.remaining)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function SalesPageHeading({ data, page }: { data: Dashboard; page: SalesPage }) {
  const { tr, display } = useI18n();
  const [readiness, setReadiness] = useState(false);
  const snapshotWrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!readiness) return;
    const outside = (event: PointerEvent) => {
      if (!snapshotWrapper.current?.contains(event.target as Node))
        setReadiness(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setReadiness(false);
        snapshotWrapper.current
          ?.querySelector<HTMLButtonElement>(".snapshot-cluster")
          ?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [readiness]);
  const { filters, totals: t } = data;
  return (
    <>
      <section className="executive-head" id={page === "overview" ? "overview" : undefined}>
        <div>
          <p className="eyebrow">
            {tr("overview.performance")} {filters.year}
          </p>
          <h1>{page === "overview" ? tr("overview.salesYear", { year: filters.year }) : tr(salesPageLabels[page])}</h1>
          {page === "overview" && <p className="executive-subtitle">{tr("overview.subtitle")}</p>}
        </div>
        <div className="snapshot-wrapper" ref={snapshotWrapper}>
          <button
            type="button"
            className={`snapshot-cluster ${styles.snapshot}`}
            title={tr("snapshot.controls")}
            onClick={() => setReadiness(!readiness)}
            aria-expanded={readiness}
            aria-controls="snapshot-readiness"
          >
            <strong>{data.weeks.length ? data.weeks.map((w) => `W${w}`).join(" / ") : tr("snapshot.none")}</strong>
            <span aria-hidden="true">⌄</span>
          </button>
          {readiness && (
            <section
              className="snapshot-readiness-panel"
              id="snapshot-readiness"
              aria-labelledby="snapshot-readiness-title"
            >
              <div className="readiness-panel-head">
                <h2 id="snapshot-readiness-title">
                  {tr("snapshot.controls")}
                </h2>
                <button
                  className="readiness-close"
                  aria-label={tr("snapshot.close")}
                  onClick={() => setReadiness(false)}
                >
                  ×
                </button>
              </div>
              <div className={styles.snapshotMetadata}>
                {!!filters.week && <strong>{tr("history.mode")}</strong>}
                <span>{tr("snapshot.count", { count: data.sourceCount, total: data.rows.length })}</span>
                <span>{tr("snapshot.checkCount", { count: data.checks.length })}</span>
                <span>{tr("snapshot.prospectState", { state: t.prospect === null ? tr("snapshot.pending") : tr("snapshot.partial") })}</span>
                <span>{tr("notes.revision", { revision: data.revision })}</span>
              </div>
              <SnapshotPeriodControl data={data} onSelect={() => {
                setReadiness(false);
                snapshotWrapper.current?.querySelector<HTMLButtonElement>(".snapshot-cluster")?.focus({ preventScroll: true });
              }} />
              <h3 className="snapshot-source-title">{tr("snapshot.readiness")}</h3>
              <div className="readiness-groups">
                {data.rows.map((r) => (
                  <div className="readiness-item" key={r.entity.id}>
                    <strong>
                      {r.entity.code} ·{" "}
                      {r.snapshot ? tr("common.review") : tr("common.missing")}
                    </strong>
                    <p>
                      {r.snapshot
                        ? `FY${r.snapshot.year} · W${r.snapshot.week} · ${r.snapshot.sourceFile} · ${r.snapshot.sourceSheet}`
                        : tr("snapshot.notSupplied")}
                    </p>
                    {r.snapshot && (
                      <details>
                        <summary>{tr("snapshot.details")}</summary>
                        <p>{r.snapshot.sourceNote}</p>
                        {Object.entries(r.snapshot.sourceCells).map(
                          ([key, value]) => (
                            <p key={key}>
                              {key}: {value}
                            </p>
                          ),
                        )}
                        <ul>
                          {r.snapshot.findings.map((f, i) => (
                            <li key={i}>{display(f)}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </section>
    </>
  );
}

function selectSalesEntity(
  data: Dashboard,
  setFilters: Dispatch<SetStateAction<Filters>>,
  id: string,
) {
  setFilters((requested) => ({
    ...requested,
    bu:
      id === "all"
        ? "all"
        : (data.entities.find((e) => e.id === id)?.businessUnit ?? "all"),
    entity: "all",
    customer: "all",
  }));
}

const SalesPeriodSummary = memo(function SalesPeriodSummary({
  data,
  setFilters,
}: {
  data: Dashboard;
  setFilters: Dispatch<SetStateAction<Filters>>;
}) {
  const { tr, display, locale } = useI18n();
  // Keep the last complete snapshot and its source labels while filters load.
  const filters = data.filters;
  const t = data.totals;
  const financial=selectedFinancialCustomer(data.latestCustomerAnalysis?.finance,data.financeProspects,filters.customer);
const sourceBudget = financial?.budget!=null?{amount:financial.budget,sourceFile:financial.source,sourceSheet:financial.month}:data.graphics.dimensionSourceAnnualBudget;
  const approvedBudget =
    filters.salesTeam && filters.salesTeam !== "all"
      ? data.graphics.approvedTeamBudget?.total
      : undefined;
  const showForecast = showProspectForecast(filters, t);
  const hasLegacySplit =
    filters.year === 2026 &&
    data.rows.some((r) => r.snapshot?.baseOverride != null);
  const partial = (key: Dashboard["partialKeys"][number]) =>
    data.partialKeys.includes(key) ? tr("metric.partialSource") : "";
  const selectEntity = (id: string) => selectSalesEntity(data, setFilters, id);
  const dimensionScoped =
    (!!filters.salesTeam && filters.salesTeam !== "all") ||
    (!!filters.customer && filters.customer !== "all");
  const salesOnly = filters.scenario === "Sales";
  const salesToDate = financial?financial.sales:sumKnown(
    data.rows.map((row) => actualSalesForYear(row, filters)),
  );
  const headline = financial ? scopedSalesHeadline({...filters,scenario:financial.sales!==null&&financial.prospect===null?"Sales":filters.scenario},{sales:financial.sales,orderbook:financial.prospect,base:financial.base}):scopedSalesHeadline(filters, {
    sales: salesToDate,
    base: t.base,
    orderbook: t.orderbook,
  });
  const regionHeadline = financial?headline:scopedSalesHeadline(filters, {
    sales: sumKnown(
      data.regionRows.map((row) => actualSalesForYear(row, filters)),
    ),
    base: data.regionTotal.base,
    orderbook: data.regionTotal.orderbook,
  });
  return (
    <>
      {dimensionScoped && (
        <p className="apac-notice">
          {financial?financial.month+" · "+tr("finance.list"):tr(
            data.graphics.teamKpiSource
              ? "teamKpi.scope"
              : "filters.dimensionLimitation",
            data.graphics.teamKpiSource ?? {},
          )}
        </p>
      )}
      {data.regionRows.length > 0 && (
        <section
          className="china-strip"
          style={
            {
              "--summary-columns": data.regionRows.length + 1,
            } as CSSProperties
          }
          aria-label={tr("strip.details", {
            region: display(filters.region),
          })}
        >
          <button
            onClick={() => selectEntity("all")}
            className={
              filters.bu === "all" && filters.entity === "all" ? "selected" : ""
            }
          >
            <small>
              {tr(
                data.graphics.teamKpiSource
                  ? "teamKpi.subtotal"
                  : "strip.total",
                { region: display(filters.region) },
              )}
              {filters.year}
            </small>
            <strong>
              {formatK(
                dimensionScoped
                  ? regionHeadline.value
                  : salesOnly
                    ? sumKnown(
                        data.regionRows.map((r) =>
                          chinaStripAmount(r, filters),
                        ),
                      )
                    : data.regionTotal.base,
              )}{" "}
              <em>kEUR</em>
            </strong>
            <span>
              {dimensionScoped && regionHeadline.label !== "metric.baseOB"
                ? tr(regionHeadline.label)
                : salesOnly
                  ? tr("metric.salesDate")
                  : tr("china.known")}
            </span>
          </button>
          {[...data.regionRows]
            .sort(
              (a, b) =>
                ["dhk", "ddc", "dcp"].indexOf(a.entity.id) -
                ["dhk", "ddc", "dcp"].indexOf(b.entity.id),
            )
            .map((r) => {
              const rowHeadline = scopedSalesHeadline(filters, {
                sales: actualSalesForYear(r, filters),
                base: r.metrics.base,
                orderbook: r.metrics.orderbook,
              });
              return (
                <button
                  key={r.entity.id}
                  className={
                    filters.bu === r.entity.businessUnit ? "selected" : ""
                  }
                  onClick={() => selectEntity(r.entity.id)}
                >
                  <small>
                    {r.entity.code} · {display(r.entity.description)}
                  </small>
                  <strong>
                    {formatK(
                      dimensionScoped
                        ? rowHeadline.value
                        : chinaStripAmount(r, filters),
                    )}{" "}
                    <em>kEUR</em>
                  </strong>
                  <span>
                    {dimensionScoped ? (
                      `${tr(rowHeadline.label)} · `
                    ) : salesOnly ? (
                      `${tr("metric.salesDate")} · `
                    ) : (
                      <>
                        {r.entity.id === "ddc" &&
                          filters.year === 2026 &&
                          `${tr("metric.baseOB")} · `}
                        {r.entity.id === "dcp" &&
                          filters.year === 2026 &&
                          r.snapshot?.sourceCells.dcpReporting &&
                          `${tr(filters.salesType === "external" ? "metric.baseOB" : "metric.salesDate")} · `}
                      </>
                    )}
                    {r.snapshot
                      ? `W${data.graphics.teamKpiSource ? (r.snapshot.teamActualSource?.week ?? r.snapshot.week) : r.snapshot.week} · ${r.metrics.budget === null ? tr("china.budgetReview") : tr("china.sourceReview")}`
                      : tr("china.pending")}
                  </span>
                </button>
              );
            })}
        </section>
      )}
      {!data.rows.length && (
        <p className="apac-notice">{tr("overview.noData")}</p>
      )}
      <section
        className={`kpi-grid${showForecast ? "" : " kpi-grid-merged"}`}
        style={{ "--kpi-columns": showForecast ? 6 : 5 } as CSSProperties}
        id="analysis"
      >
        <MetricCard
          label={tr(
            approvedBudget !== undefined
              ? "teamActual.approvedBudget"
              : sourceBudget
              ? "monthlyDetail.annualSourceBudget"
              : data.graphics.teamKpiSource
                ? "teamActual.budget"
                : "metric.budget",
          )}
          value={
            approvedBudget === undefined
              ? formatK(sourceBudget?.amount ?? t.budget)
              : salesNumber(approvedBudget, locale)
          }
          period={
            approvedBudget === undefined && t.budget !== null && !t.budgetComplete
              ? tr(
                  t.budget === 0
                    ? "metric.budgetPending"
                    : "metric.knownSubtotal",
                )
              : undefined
          }
          note={
            approvedBudget !== undefined
              ? tr("teamActual.approvedBudgetNote", { year: filters.year })
              : sourceBudget
              ? tr("notes.dimensionSourceBudget", {
                  year: filters.year,
                  source: `${sourceBudget.sourceFile} · ${sourceBudget.sourceSheet}`,
                })
              : t.budget === 0 && !t.budgetComplete
                ? tr("notes.pendingBudget")
                : tr("notes.budget", {
                    year: filters.year,
                    note:
                      t.budget === null
                        ? tr("notes.missingBudget")
                        : !t.budgetComplete
                          ? tr("notes.partialBudget", {
                              entities: data.rows
                                .filter((r) => r.metrics.budgetComplete)
                                .map((r) => r.entity.code)
                                .join(" + "),
                            })
                          : "",
                  })
          }
        />
        <MetricCard
          label={tr(dimensionScoped ? headline.label : "metric.baseOB")}
          value={formatK(dimensionScoped ? headline.value : t.base)}
          note={
            dimensionScoped && headline.label !== "metric.baseOB"
              ? tr(
                  headline.label === "metric.ob"
                    ? "filters.scopeProspectNote"
                    : "filters.scopeSalesNote",
                )
              : tr("notes.base", { note: partial("base") })
          }
        >
          <div className="kpi-sales-split">
            <div>
              <span>{tr("metric.salesDate")}</span>
              <strong>{formatK(salesToDate)}</strong>
            </div>
            <div>
              <span>{tr("metric.ob")}</span>
              <strong>{formatK(financial?financial.prospect:t.orderbook)}</strong>
            </div>
          </div>
          {hasLegacySplit && <small>{tr("metric.unsplit")}</small>}
          {!showForecast && (
            <div className="kpi-prospect-status">
              <span>{tr("metric.knownProspect")}</span>
              <strong>{formatK(t.prospect)}</strong>
              <small>
                {tr(
                  t.prospect === null
                    ? "notes.prospectPending"
                    : filters.scenario === "Sales"
                      ? "notes.prospectExcluded"
                      : "notes.prospectMerged",
                )}
              </small>
            </div>
          )}
        </MetricCard>
        {showForecast && (
          <MetricCard
            label={tr("metric.salesProspectP1")}
            value={formatK(t.scenario)}
            accent
            period={
              !t.scenarioComplete ? tr("metric.knownSubtotal") : undefined
            }
            note={`${filters.scenario === "Sales" ? tr("metric.salesSelected") : tr("metric.expected")}${partial("scenario")}`}
          >
            <div className="kpi-sales-split">
              <div>
                <span>{tr("metric.knownProspect")}</span>
                <strong>{formatK(t.prospect)}</strong>
              </div>
            </div>
          </MetricCard>
        )}
        <MetricCard
          label={tr("metric.coverage")}
          period={tr("metric.byYear")}
          periodDetail={String(filters.year)}
          unit="FY"
          value={display(percent(t.coverage))}
          note={
            tr(
              data.graphics.teamKpiSource
                ? "teamKpi.coverageNote"
                : "notes.coverage",
              { year: filters.year },
            ) +
            (t.coverage !== null && !t.budgetComplete
              ? tr("notes.provisionalBudgetCalculation")
              : "")
          }
        >
          <div className="kpi-meter">
            <span
              style={{
                width: `${Math.min(100, (t.coverage ?? 0) * 100)}%`,
              }}
            />
          </div>
        </MetricCard>
        <MetricCard
          label={tr("metric.gapTitle")}
          period={tr("metric.byYear")}
          periodDetail={String(filters.year)}
          value={formatK(t.gap)}
          note={tr(
            data.graphics.teamKpiSource ? "teamKpi.gapNote" : "notes.gap",
            {
              year: filters.year,
              note:
                t.gap === null
                  ? tr("notes.reviewSuffix")
                  : !t.budgetComplete
                    ? tr("notes.provisionalBudgetCalculation")
                    : "",
            },
          )}
        />
        <MetricCard
          label={tr("metric.remaining")}
          period={tr("metric.byMonth")}
          periodDetail={Array.from(
            new Set(
              data.rows.flatMap((r) =>
                r.snapshot && r.metrics.remaining !== null
                  ? [
                      `${display(months[r.snapshot.month - 1])} ${r.snapshot.year}`,
                    ]
                  : [],
              ),
            ),
          ).join(" / ")}
          value={formatK(t.remaining)}
          note={tr("notes.remaining", {
            note: partial("remaining"),
            future: filters.year === 2027 ? tr("notes.future") : "",
          })}
        />
      </section>
    </>
  );
});

const ExecutiveOverview = memo(function ExecutiveOverview({
  data,
  setFilters,
}: {
  data: Dashboard;
  setFilters: Dispatch<SetStateAction<Filters>>;
}) {
  const { tr, display } = useI18n();
  const filters = data.filters;
  const totalRows = [
    {
      id: filters.region,
      name: tr(
        data.graphics.teamKpiSource ? "teamKpi.subtotal" : "strip.total",
        { region: display(filters.region) },
      ),
      description: tr("notes.sources", {
        count: data.regionRows.filter((r) => r.snapshot).length,
        total: data.regionRows.length,
      }),
      metrics: data.regionTotal,
      scenarioAmount: sumKnown(
        data.regionRows.map((row) => selectedSalesScenario(row, filters)),
      ),
    },
    ...data.regionRows.map((r) => ({
      id: r.entity.id,
      name: r.entity.code,
      description: r.entity.description,
      metrics: r.metrics,
      scenarioAmount: selectedSalesScenario(r, filters),
      week: r.snapshot?.week,
    })),
  ];
  return (
    <>
      <section className="briefing-strip">
        <div className="briefing-title">
          <span className="briefing-mark">↗</span>
          <div>
            <p>{tr("overview.summary")}</p>
            <h2>{tr("overview.attention")}</h2>
          </div>
        </div>
        <div className="briefing-points">
          <span>
            <b>{data.rows.filter((r) => r.metrics.budget === null).length}</b>{" "}
            {tr("overview.budgetsMissing")}
          </span>
          <span>
            <b>{data.rows.filter((r) => r.metrics.prospect === null).length}</b>{" "}
            {tr("overview.prospectPending")}
          </span>
          <span>
            {data.partialKeys.length
              ? tr("overview.partial")
              : tr("overview.available")}{" "}
            ·{" "}
            {data.weeks.length > 1
              ? tr("overview.mixed")
              : tr("overview.weekly")}
          </span>
        </div>
      </section>
      <section className="dashboard-grid dashboard-grid-main sales-overview-grid">
        <SalesMonthlyGraphic data={data} standalone />
        {data.graphics.monthlyTarget && (
          <MonthlyTargetGraphic target={data.graphics.monthlyTarget} />
        )}
      </section>
      <SalesGraphics data={data} />
      <section
        className="graphics-section"
        id="business-units"
        aria-labelledby="bu-performance-title"
      >
        <div className="graphics-section-heading">
          <div>
            <p className="panel-kicker">{tr("graphics.buKicker")}</p>
            <h2 id="bu-performance-title">{tr("graphics.buTitle")}</h2>
          </div>
        </div>
        <BusinessUnitGraphics data={data} />
        <details className="graphics-entity-details">
          <summary>{tr("graphics.annualDetails")}</summary>
          <MetricsTable
            rows={totalRows}
            onSelect={(id) =>
              selectSalesEntity(data, setFilters, id === "china" ? "all" : id)
            }
          />
        </details>
      </section>
      <TeamContributionGraphic data={data} />
    </>
  );
});

function ManagementChecks({ data }: { data: Dashboard }) {
  const sorted=data.rows.map(row=>({...row,issues:data.checks.filter(c=>c.entity===row.entity.code)})).sort((a,b)=>Number(!!a.snapshot)-Number(!!b.snapshot)||b.issues.length-a.issues.length);
  const { tr, display } = useI18n();
  return (
      <section className="quality-panel" id="management-checks">
        <details open>
          <summary>
            <div>
              <p className="panel-kicker">{tr("checks.controls")}</p>
              <h2>{tr("ux.missingSources",{count:sorted.filter(r=>!r.snapshot).length})}</h2>
            </div>
            <span>{tr("checks.count", { count: data.checks.length })}</span>
          </summary>
          <p className="quality-intro">{tr("checks.note")}</p>
          <div className="quality-grid">
            {sorted.map(r=><article className="apac-check" key={r.entity.id}>
              <strong>{r.entity.code} · {r.snapshot?tr("checks.count",{count:r.issues.length}):tr("snapshot.missing")}</strong>
              {r.snapshot&&<ul>{r.issues.map((c,i)=><li key={i}>{display(c.message)}</li>)}</ul>}
            </article>)}
          </div>
        </details>
      </section>
  );
}

const DashboardView = memo(function DashboardView({
  data,
  page,
  setFilters,
}: {
  data: Dashboard;
  page: SalesPage;
  setFilters: Dispatch<SetStateAction<Filters>>;
}) {
  const { tr, locale } = useI18n();
  const [customerMonth, setCustomerMonth] = useState("");
  const customerCharts = (
    source: Dashboard,
    variant: "overview" | "customer",
  ) => (
    <CustomerGraphics
      filters={source.filters}
      revision={source.revision}
      latest={source.latestCustomerAnalysis}
      variant={variant}
      month={customerMonth}
      setMonth={setCustomerMonth}
      orderbookData={variant === "customer" ? source : undefined}
    />
  );
  return (
    <>
      {page === "sales-team" || page === "customer" ? (
        <SalesDimensionWorkspace
          key={page}
          data={data}
          includeTeam={page === "sales-team"}
          heading={(visible) => <SalesPageHeading data={visible} page={page} />}
        >
          {(visible) => (
            <>
              {page==="customer"&&visible.latestCustomerAnalysis&&<button type="button" className="apac-button" onClick={()=>document.getElementById("ux-customer-ranking")?.scrollIntoView({block:"start"})}>{tr("ux.jump")} ↓</button>}
              <SalesPeriodSummary data={visible} setFilters={setFilters} />
              {page === "sales-team" ? (
                <SalesTeamWorkspace data={data} visible={visible} />
              ) : (
                <>
                  {customerCharts(visible, "customer")}
                  <TeamCustomerMonthlyDisclosure
                    data={data}
                    team="all"
                    customer={visible.filters.customer ?? "all"}
                  />
                </>
              )}
            </>
          )}
        </SalesDimensionWorkspace>
      ) : (
        <>
          <SalesPageHeading data={data} page={page} />
          <DashboardFilters data={data} />
          {page === "overview" && (
            <>
              <SalesPeriodSummary data={data} setFilters={setFilters} />
              <ExecutiveOverview data={data} setFilters={setFilters} />
              {customerCharts(data, "overview")}
            </>
          )}
          {page === "management-checks" && <ManagementChecks data={data} />}
        </>
      )}
      <footer className="apac-footer">
        <span>{tr("footer.title")}</span>
        <span>
          {tr("footer.latestUpdate", {
            date: formatUpdateDate(data.latestDataUpdate, locale),
          })}
        </span>
        <span>
          {data.latestPublish
            ? tr("notes.lastPublish", {
                date: new Date(data.latestPublish).toLocaleString(locale),
              })
            : tr("snapshot.baseline")}{" "}
          · kEUR
        </span>
      </footer>
    </>
  );
});
export default function Home() {
  const { tr, display, locale } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const route = parsePagePath(pathname);
  const isGuestQuote = pathname.split("/").filter(Boolean)[1] === "freight-offer";
  const view = route?.page ?? "home";
  const setView = (page: Page) => router.push(pagePath(locale, page));
  const [user, setUser] = useState<User | null>(null),
    [sessionChecked, setSessionChecked] = useState(false),
    [sessionError, setSessionError] = useState(false),
    [filters, setFilters] = useState<Filters>(defaultFilters),
    [data, setData] = useState<Dashboard | null>(null),
    [error, setError] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [revealed, setRevealed] = useState(false),
    [caps, setCaps] = useState(false),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0),
    [writable, setWritable] = useState(false);
  const [renderPending, startTransition] = useTransition();
  const contentRoot = useRef<HTMLDivElement>(null);
  useDataReveal(contentRoot, data, ".china-strip, .kpi-card");
  const onSalesPage = isSalesPage(view);
  const importFrom = view === "imports" && typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("from")
    : null;
  const engineeringImport = importFrom === "engineering-dashboard";
  const requiresDashboard = onSalesPage;
  const dashboardAccess = !!user && requiresDashboard && canAccessPage(user, view);
  const pending =
    loading ||
    renderPending ||
    (!!data &&
      dashboardFilterKey(data.filters) !== dashboardFilterKey(filters));
  const filterState = useMemo(
    () => ({ filters, setFilters, pending: pending && !error }),
    [filters, pending, error],
  );
  useEffect(() => {
    // No automatic navigation once the app can start requests or accept input.
    window.dispatchEvent(new Event("diam:mounted"));
  }, []);
  useEffect(() => {
    if (isGuestQuote) return;
    const controller = new AbortController();
    void readSession(controller.signal)
      .then((account) => {
        if (controller.signal.aborted) return;
        setUser(account);
        setSessionChecked(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSessionError(true);
      });
    return () => controller.abort();
  }, [isGuestQuote]);
  useEffect(() => {
    if (!sessionChecked || !parsePagePath(pathname)) return;
    if (!user && view !== "login") {
      router.replace(pagePath(locale, "login"));
    } else if (user && view === "login") {
      router.replace(loginDestination(locale));
    }
  }, [sessionChecked, user, view, pathname, locale, router]);
  useEffect(() => {
    if (!dashboardAccess) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const query = new URLSearchParams(
      Object.entries(filters).map(([k, v]) => [k, String(v)]),
    );
    query.set("summary", "1");
    void fetch(`/api/dashboard?${query}`, { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted && r.status === 401) {
          setUser(null);
          setData(null);
        }
        return r.json();
      })
      .then((j) => {
        if (controller.signal.aborted) return;
        if (!j.ok) throw new Error(j.error);
        if (
          j.data.entities.length &&
          !j.data.entities.some((e: Entity) => matchesRegion(e, filters.region))
        ) {
          setFilters({
            ...filters,
            region: j.data.entities[0].reportingRegion,
            bu: "all",
            entity: "all",
          });
          return;
        }
        startTransition(() => {
          setData((previous) =>
            controller.signal.aborted ? previous : j.data,
          );
          setWritable(j.storage.writable);
          setError("");
        });
      })
      .catch((e) => {
        if (!controller.signal.aborted && e.name !== "AbortError")
          setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user, filters, revision, dashboardAccess]);
  useEffect(()=>{
    if(!user || view!=="home" || !performance.getEntriesByName("diam-login-start").length)return;
    const id=requestAnimationFrame(()=>{
      performance.measure("diam-login-to-home","diam-login-start");
      performance.clearMarks("diam-login-start");
    });
    return ()=>cancelAnimationFrame(id);
  },[user,view]);
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    performance.mark("diam-login-start");
    setRevealed(false);
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: requestSignal(25000),
      });
      const result = await response.json().catch(() => null);
      if (response.status === 401 && result?.error) {
        setError(result.error);
        return;
      }
      if (!response.ok || !result?.ok || !result.user) throw new Error();
      setUser(result.user);
      setPassword("");
    } catch {
      // Set-Cookie can arrive even when the response body is cut off.
      const account = await readSession(requestSignal(12000)).catch(() => null);
      if (account && account.email.toLowerCase() === email.trim().toLowerCase()) {
        setUser(account);
        setPassword("");
      } else setError(tr("auth.unavailable"));
    } finally {
      setLoading(false);
    }
  };
  const logout = async () => {
    try {
      const response = await fetch("/api/auth/login", { method: "DELETE" });
      if (!response.ok || !(await response.json()).ok) throw new Error();
    } catch {
      if ((await readSession(requestSignal(12000)).catch(() => undefined)) !== null) {
        throw new Error("account.signOutError");
      }
    }
    setUser(null);
    setData(null);
    setError("");
    router.replace(pagePath(locale, "login"));
  };
  if (!route) return null;
  if (sessionError)
    return <main className="login-shell"><section className="panel login-panel">
      <p role="alert">{tr("auth.sessionUnavailable")}</p>
      <button className="apac-button primary" onClick={() => window.location.reload()}>{tr("common.retry")}</button>
    </section></main>;
  if (!sessionChecked)
    return <main className="login-shell">{tr("auth.loading")}</main>;
  if (!user || view === "login")
    return (
      <main className="login-shell">
        <div className="login-language">
          <LanguageSwitcher />
        </div>
        <form className="panel login-panel" onSubmit={(e) => void login(e)}>
          <img src="/diam-logo.png" alt="DIAM" width="100" />
          <p className="panel-kicker">{tr("ux.brandName")}</p>
          <h1>{tr("auth.signIn")}</h1>
          <p>{tr("auth.access")}</p>
          <label>
            {tr("common.email")}
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <div className="ux-password">
            <label htmlFor="login-password">{tr("common.password")}</label>
            <button type="button" aria-controls="login-password" onClick={()=>setRevealed(v=>!v)}>{tr(revealed?"ux.hide":"ux.show")}</button>
            <input id="login-password" type={revealed?"text":"password"}
              onKeyUp={e=>setCaps(e.getModifierState("CapsLock"))} onBlur={()=>setCaps(false)}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {caps && <small role="status">{tr("ux.caps")}</small>}
          </div>
          <button className="apac-button primary" disabled={loading}>
            {tr(loading ? "auth.signingIn" : "auth.signIn")}
          </button>
          <small className="ux-support">{tr("ux.support")}</small>
          {error && (
            <p role="alert" className="error-message">
              {display(error)}
            </p>
          )}
        </form>
      </main>
    );
  return (
    <DashboardShell
      user={user}
      salesExport={onSalesPage && view !== "management-checks" && dashboardAccess
        ? <ChartWorkbookExport dashboardRoot={contentRoot} disabled={!data || pending || !!error} />
        : undefined}
      onLogout={logout}
      page={view}
      fromPage={
        engineeringImport
          ? "engineering-dashboard"
          : importFrom === "ar-aging" || isSalesPage(importFrom)
            ? importFrom
            : undefined
      }
      pipelineSection={route.pipelineSection}
      salesOperationSection={route.salesOperationSection}
    >
      <ToTop/>
      <RecentModules user={user} page={view}/>
      {view === "home" ? (
        <DepartmentWorkspace user={user} />
      ) : view === "sales" && canAccessPage(user, view) ? (
        <WorkspaceHome user={user} />
      ) : view === "engineering-dashboard" && canAccessPage(user, view) ? (
        <EngineeringApp />
      ) : view === "suppliers-portal" && canAccessPage(user, view) ? (
        <SuppliersPortal />
      ) : view === "freight-quotation" && canAccessPage(user, view) ? (
        <FreightQuoteWorkspace />
      ) : view === "logistics-statistics" && canAccessPage(user, view) ? (
        <LogisticsStatisticsWorkspace user={user} />
      ) : (view === "engineering" || view === "extra-tools" || view === "logistics") && canAccessPage(user, view) ? (
        <DepartmentWorkspace user={user} department={view} />
      ) : (
        <main className={`page-shell ${view === "admin" ? commercial.admin : ""}`}>
          {requiresDashboard && error && (
            <p className="apac-notice" role="alert">
              {display(error)}
            </p>
          )}
          {requiresDashboard && loading && !data && (
            <div className="loading-strip" role="status">
              {tr("auth.updating")}
            </div>
          )}
          {!canAccessPage(user, view) ||
          (view === "admin" && user.role !== "superadmin") ||
          (view === "imports" &&
            (engineeringImport
              ? !hasEngineeringImportAccess(user)
              : !["superadmin", "region_admin", "editor"].includes(user.role))) ? (
            <p role="alert">{tr("common.noAccess")}</p>
          ) : view === "imports" ? (
            <ImportPortal
              key={engineeringImport ? "engineering" : "standard"}
              currentUser={user}
              writable={writable}
              engineering={engineeringImport}
              onClose={() => {
                setView(importFrom === "ar-aging" || isSalesPage(importFrom) || engineeringImport
                  ? importFrom as Page
                  : "overview");
              }}
              onPublished={() => setRevision((v) => v + 1)}
            />
          ) : view === "admin" ? (
            <AdminPanel onClose={() => setView("overview")} />
          ) : view === "quotation" ? (
            <QuotationApp />
          ) : view === "pipeline" ? (
            <PipelineApp section={route.pipelineSection ?? "overview"} />
          ) : view === "sales-operations" ? (
            <SalesOperations section={route.salesOperationSection ?? "overview"} />
          ) : view === "ar-aging" ? (
            hasReceivablesAccess(user) ? (
              <ReceivablesApp />
            ) : (
              <p role="alert">{tr("common.noAccess")}</p>
            )
          ) : onSalesPage && data ? (
            <div
              ref={contentRoot}
              aria-busy={pending}
              data-workbook-page={view}
              className={`dashboard-route dashboard-route-${view} ${styles.sales}`}
            >
              <DashboardFilterState.Provider value={filterState}>
                <SalesChartPresentation.Provider value>
                  <DashboardView page={view} data={data} setFilters={setFilters} />
                </SalesChartPresentation.Provider>
              </DashboardFilterState.Provider>
            </div>
          ) : (
            <p>{tr("auth.dashboardLoading")}</p>
          )}
        </main>
      )}
    </DashboardShell>
  );
}

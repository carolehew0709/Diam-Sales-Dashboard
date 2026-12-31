"use client";
import { FilterTools } from "./ux-controls";

import { useEffect, useState } from "react";
import { matchesRegion, regions } from "@/lib/entities";
import type { MessageKey } from "@/lib/i18n";
import type { PipelineSection } from "@/lib/routes";
import {
  isPipelineExternalCustomer,
  pipelineFilters,
  pipelineFx,
  pipelineRows,
  weekLabel,
  type PipelineData,
  type PipelineFilters,
} from "@/lib/pipeline";
import { useI18n } from "./i18n-provider";
import { PipelineImport } from "./pipeline-import";
import {
  ExpectedClose,
  PipelineContributions,
  PipelineCustomerDetail,
  PipelineSalespersonDetail,
} from "./pipeline-workspace";
import { PipelineTrend } from "./pipeline-trend";
import {
  PipelineSalesStatusPanel,
  PipelineStatusPanel,
  PipelineStatusSummary,
} from "./pipeline-status-panel";
import {
  pipelineOverview,
  pipelineProjectMovement,
  projectKey,
} from "@/lib/pipeline-projects";
import styles from "./commercial.module.css";

const filterKeys = [
  "region",
  "entity",
  "team",
  "group",
  "brand",
  "customer",
] as const;
const filterLabels: Record<keyof PipelineFilters, MessageKey> = {
  region: "filters.region",
  entity: "common.entity",
  team: "pipeline.salesTeam",
  group: "ar.customerGroup",
  brand: "pipeline.detail.brand",
  customer: "common.customer",
};

function FilterBar({
  data,
  filters,
  showGroup,
  onChange,
}: {
  data: PipelineData;
  filters: PipelineFilters;
  showGroup: boolean;
  onChange: (filters: PipelineFilters) => void;
}) {
  const { tr, display } = useI18n();
  const options = (
    key: keyof PipelineFilters,
    index: number,
  ): [string, string][] => {
    if (key === "region")
      return regions
        .filter((region) => data.scope.some((e) => matchesRegion(e, region)))
        .map((region) => [region, display(region)]);
    if (key === "entity")
      return data.scope
        .filter((e) => !filters.region || matchesRegion(e, filters.region))
        .map((e) => [e.id, e.code]);
    const scope = {
      ...pipelineFilters,
      ...Object.fromEntries(
        filterKeys.slice(0, index).map((name) => [name, filters[name]]),
      ),
    };
    const field = key === "group" ? "customerGroup" : key;
    const labels = pipelineRows(data.current, scope).map((row) => row[field]);
    const values = [
      ...new Set(
        key === "customer" ? labels.filter(isPipelineExternalCustomer) : labels,
      ),
    ].sort((a, b) => a.localeCompare(b));
    return values.map((value) => [
      value || "__missing__",
      value || tr("pipeline.unspecified"),
    ]);
  };
  return (
    <section
      className={`filter-bar ${styles.filters}`}
      aria-label={tr("filters.global")}
    >
      <FilterTools
        summary={
          Object.values(filters).filter(Boolean).join(" · ") ||
          tr("filters.apac")
        }
        reset={() => onChange(pipelineFilters)}
      />
      {filterKeys.map((key, index) => {
        if (key === "group" && !showGroup) return null;
        const values = options(key, index);
        if (key === "customer" && !values.length) return null;
        return (
          <label key={key}>
            {tr(filterLabels[key])}
            <select
              aria-label={tr(filterLabels[key])}
              value={filters[key]}
              onChange={(event) =>
                onChange({
                  ...pipelineFilters,
                  ...Object.fromEntries(
                    filterKeys
                      .slice(0, index)
                      .map((name) => [name, filters[name]]),
                  ),
                  [key]: event.target.value,
                })
              }
            >
              <option value="">{tr("pipeline.all")}</option>
              {filters[key] &&
                !values.some(([value]) => value === filters[key]) && (
                  <option value={filters[key]}>
                    {filters[key] === "__missing__"
                      ? tr("pipeline.unspecified")
                      : filters[key]}
                  </option>
                )}
              {values.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </section>
  );
}

export function PipelineApp({ section }: { section: PipelineSection }) {
  const { tr, locale } = useI18n();
  const [data, setData] = useState<PipelineData | null>(null);
  const [week, setWeek] = useState("");
  const [selectedFilters, setFilters] = useState(pipelineFilters);
  const [publishable, setPublishable] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(true);
  const [afterPublish, setAfterPublish] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError(false);
    const query = new URLSearchParams({ week });
    if (section === "by-salesperson") query.set("comparison", "week");
    void fetch("/api/pipeline?" + query, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) {
          setData(result.data);
          setAfterPublish(false);
          setPublishable(result.publishable);
          setBusy(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(true);
          setBusy(false);
        }
      });
    return () => controller.abort();
  }, [week, version, section]);

  const current =
    data?.current.filter((s) =>
      data.scope.some(
        (e) =>
          e.id === s.entityId &&
          (!selectedFilters.entity || e.id === selectedFilters.entity) &&
          (!selectedFilters.region || matchesRegion(e, selectedFilters.region)),
      ),
    ) ?? [];
  const showGroup = pipelineRows(current, {
    ...pipelineFilters,
    team: selectedFilters.team,
  }).some((row) => row.customerGroup && row.customerGroup !== row.brand);
  const brandScope = {
    ...selectedFilters,
    group: showGroup ? selectedFilters.group : "",
    customer: "",
  };
  const brandRows = pipelineRows(current, brandScope);
  const customer = selectedFilters.customer;
  const hasCustomer =
    customer &&
    isPipelineExternalCustomer(customer) &&
    brandRows.some((row) => row.customer === customer);
  const filters = { ...brandScope, customer: hasCustomer ? customer : "" };
  const rows = hasCustomer
    ? brandRows.filter((row) => row.customer === customer)
    : brandRows;
  const keyIds = new Set(
    current
      .flatMap((s) => s.rows)
      .filter((r) => r.keyProject)
      .map(projectKey),
  );
  const keyRows = rows.filter((r) => keyIds.has(projectKey(r)));
  const asOf = current.reduce(
    (latest, source) => (source.asOf > latest ? source.asOf : latest),
    "",
  );
  const reference = current.flatMap((s) => s.rows);
  const movement = asOf ? pipelineProjectMovement(rows, asOf, reference) : null;
  const overview = asOf ? pipelineOverview(rows, asOf, reference) : null;
  const scopeText = current
    .map(
      (s) =>
        `${data?.scope.find((e) => e.id === s.entityId)?.code} · ${s.asOf}`,
    )
    .join(" / ");
  const number = new Intl.NumberFormat(locale);
  const income = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const amount = (value: number | null) =>
    value === null ? "—" : income.format(value);
  const rate = (value: number | null) =>
    value === null ? "—" : percent.format(value);
  const excluded = current.reduce(
    (counts, { sourceExceptions }) => ({
      expired: counts.expired + (sourceExceptions?.["失效"] ?? 0),
      approved: counts.approved + (sourceExceptions?.["已审核"] ?? 0),
    }),
    { expired: 0, approved: 0 },
  );
  const chartContext = [
    scopeText,
    filters.team,
    filters.group,
    filters.brand,
    filters.customer,
  ]
    .filter(Boolean)
    .map((value) =>
      value === "__missing__" ? tr("pipeline.unspecified") : value,
    )
    .join(" · ");
  const month = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const importControls = publishable && (
    <PipelineImport
      onPublish={(next) => {
        setAfterPublish(true);
        setWeek(next);
        setVersion((value) => value + 1);
      }}
    />
  );
  return (
    <div className={`${styles.workspace} ${styles.pipeline}`}>
      <header className={styles.header}>
        <div>
          <h1>{tr("pipeline.title")}</h1>
          <p>{tr("pipeline.subtitle")}</p>
        </div>
        {data && data.weeks.length > 0 && (
          <label className={styles.week}>
            {tr("pipeline.reportingWeek")}
            <select
              aria-label={tr("pipeline.reportingWeek")}
              value={week}
              onChange={(event) => setWeek(event.target.value)}
            >
              <option value="">
                {tr("pipeline.latest")} ·{" "}
                {weekLabel(data.weeks[0])}
              </option>
              {data.weeks.map((date) => (
                <option value={date} key={date}>
                  {weekLabel(date)}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {error && (
        <div className={styles.panel} role="alert">
          {tr(afterPublish ? "write.stale" : "pipeline.requestFailed")}{" "}
          <button
            className="apac-button"
            onClick={() => setVersion((value) => value + 1)}
          >
            {tr("common.retry")}
          </button>
        </div>
      )}
      {busy && (
        <p role="status" className={styles.loading}>
          {tr("auth.updating")}
        </p>
      )}
      <div
        className={`dashboard-route ${styles.content}`}
        aria-busy={busy || error}
      >
        {data && data.current.length > 0 && (
          <FilterBar
            data={data}
            filters={filters}
            showGroup={showGroup}
            onChange={setFilters}
          />
        )}
        {data && !movement && (
          <p className={styles.panel}>
            {tr(data.weeks.length ? "pipeline.noScope" : "pipeline.noSnapshot")}
          </p>
        )}
        {movement && overview && (
          <>
            <details className={styles.sourceDetails}>
              <summary>
                {tr(
                  publishable
                    ? "pipeline.section.sourceImport"
                    : "pipeline.section.source",
                )}
              </summary>
              <div className={styles.sourceBody}>
                <strong>{weekLabel(data!.week)}</strong>
                <p>{scopeText}</p>
                <p>
                  {[...new Set(current.map((s) => s.fileName))].join(" / ")}
                </p>
                <p>{tr("pipeline.overviewBasis")}</p>
                <p>
                  {tr("pipeline.incomeBasis", {
                    rmb: pipelineFx.RMB,
                    usd: pipelineFx.USD,
                    hkd: pipelineFx.HKD,
                  })}
                </p>
                {(excluded.expired > 0 || excluded.approved > 0) && (
                  <p>{tr("pipeline.sourceExceptions", excluded)}</p>
                )}
                {movement.undatedLosses > 0 && (
                  <p>
                    {tr("pipeline.undated", {
                      count: movement.undatedLosses,
                    })}
                  </p>
                )}
              </div>
              {importControls}
            </details>
            {section === "overview" && (
              <>
                <div className={styles.metrics}>
                  {(
                    [
                      ["development", overview.development],
                      ["quotation", overview.quotation],
                    ] as const
                  ).flatMap(([key, total]) =>
                    (["projects", "kEUR"] as const).map((field) => {
                      const value = total[field];
                      const share = (part: number | null) =>
                        rate(value && part != null ? part / value : null);
                      return (
                        <article className={styles.metric} key={key + field}>
                          <h2 className={styles.metricTitle}>
                            {tr(`pipeline.${key}.${field}`)}
                          </h2>
                          <div className={styles.metricIncome}>
                            <strong>
                              {field === "projects"
                                ? number.format(total.projects)
                                : amount(total.kEUR)}
                            </strong>
                            {field === "kEUR" && <small>kEUR</small>}
                          </div>
                          {key === "development" && (
                            <b className={styles.metricDetail}>
                              {tr("pipeline.split", {
                                won: share(overview.won[field]),
                                lost: share(overview.lost[field]),
                              })}
                            </b>
                          )}
                          {field === "kEUR" && total.missing > 0 && (
                            <small className={styles.note}>
                              {tr("pipeline.incomeMissing", {
                                count: total.missing,
                              })}
                            </small>
                          )}
                        </article>
                      );
                    }),
                  )}
                </div>
                <div className={styles.metrics}>
                  {(
                    [
                      [
                        "pipeline.ytdAdded",
                        overview.added,
                        tr("pipeline.averageOpportunity", {
                          amount: amount(overview.average),
                        }),
                      ],
                      ["pipeline.ongoingProjects", overview.ongoing, ""],
                      [
                        "pipeline.wonProjects",
                        overview.won,
                        tr("pipeline.winRate", {
                          rate: rate(overview.won.rate),
                        }),
                      ],
                      [
                        "pipeline.lostProjects",
                        overview.lost,
                        tr("pipeline.lossRate", {
                          rate: rate(overview.lost.rate),
                        }),
                      ],
                    ] as const
                  ).map(([title, value, detail]) => (
                    <article key={title} className={styles.metric}>
                      <h2 className={styles.metricTitle}>{tr(title)}</h2>
                      <div className={styles.metricIncome}>
                        <strong>{amount(value.kEUR)}</strong>
                        <small>kEUR</small>
                      </div>
                      <span>
                        {tr("pipeline.projectCount", {
                          count: number.format(value.projects),
                        })}
                      </span>
                      {detail && (
                        <b className={styles.metricDetail}>{detail}</b>
                      )}
                      {value.missing > 0 && (
                        <small className={styles.note}>
                          {tr("pipeline.incomeMissing", {
                            count: value.missing,
                          })}
                        </small>
                      )}
                    </article>
                  ))}
                </div>
                <section className={styles.panel}>
                  <div className={styles.sectionHeading}>
                    <h2>{tr("pipeline.monthComparison")}</h2>
                    <span className={styles.status}>
                      {tr("pipeline.added")}
                    </span>
                  </div>
                  <div className={styles.months}>
                    <div>
                      <span>
                        {month.format(
                          new Date(`${movement.priorMonth}-01T00:00:00Z`),
                        )}
                      </span>
                      <strong>{number.format(movement.priorMonthAdded)}</strong>
                    </div>
                    <div>
                      <span>
                        {month.format(
                          new Date(`${movement.month}-01T00:00:00Z`),
                        )}{" "}
                        · {tr("pipeline.monthToDate")}
                      </span>
                      <strong>{number.format(movement.monthAdded)}</strong>
                    </div>
                    <div>
                      <span>{tr("pipeline.monthDifference")}</span>
                      <strong>
                        {new Intl.NumberFormat(locale, {
                          signDisplay: "exceptZero",
                        }).format(
                          movement.monthAdded - movement.priorMonthAdded,
                        )}
                      </strong>
                    </div>
                  </div>
                  <p className={styles.note}>
                    {tr("pipeline.monthLoss", {
                      now: movement.monthLost,
                      previous: movement.priorMonthLost,
                    })}
                  </p>
                  <p className={styles.note}>{tr("pipeline.monthNote")}</p>
                </section>
                <PipelineSalesStatusPanel
                  context={chartContext}
                  rows={rows}
                  reference={reference}
                  asOf={asOf}
                />
                <PipelineContributions rows={rows} keyIds={keyIds} />
                <ExpectedClose rows={rows} context={chartContext} />
                <PipelineStatusPanel
                  rows={rows}
                  reference={reference}
                  asOf={asOf}
                  context={chartContext}
                />
                <PipelineTrend
                  series={movement.trend}
                  income={movement.income}
                  context={chartContext}
                />
                <details className={styles.panel}>
                  <summary>{tr("pipeline.keyProjects")} · {new Set(keyRows.map(projectKey)).size}</summary>
                  {keyRows.length ? <PipelineStatusSummary rows={keyRows} /> : <p className={styles.note}>{tr("pipeline.noKey")}</p>}
                </details>
              </>
            )}
            {section === "by-salesperson" && (
              <PipelineSalespersonDetail
                rows={rows}
                current={current}
                previous={data?.previous ?? []}
                filters={filters}
                asOf={asOf}
              />
            )}
            {section === "by-customer" && (
              <PipelineCustomerDetail rows={rows} />
            )}
          </>
        )}
      </div>
      {!movement && importControls}
    </div>
  );
}

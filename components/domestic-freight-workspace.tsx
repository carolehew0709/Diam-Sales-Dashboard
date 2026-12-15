"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import {
  domesticFreightCategories,
  domesticFreightMonth,
  domesticFreightTotal,
  type DomesticFreightCategory,
  type PublishedDomesticFreight,
} from "@/lib/domestic-freight";
import layout from "./shipment-register.module.css";
import styles from "./domestic-freight-workspace.module.css";

const pageSize = 25;
const months = Array.from({ length: 12 }, (_, index) => index + 1);

export default function DomesticFreightWorkspace({ tabs }: { tabs: ReactNode }) {
  const { locale, tr } = useI18n();
  const [sources, setSources] = useState<PublishedDomesticFreight[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [year, setYear] = useState<number>();
  const [category, setCategory] = useState<DomesticFreightCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const years = useMemo(() => [...new Set(sources?.map((source) => source.year))].sort((a, b) => b - a), [sources]);
  const selectedYear = year ?? years[0];
  const annual = useMemo(() => sources?.filter((source) => source.year === selectedYear) ?? [], [sources, selectedYear]);
  const selectedRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return annual.filter((source) => category === "all" || source.category === category).flatMap((source) =>
      source.rows
        .filter((row) => !query || [row.job, row.date, row.origin, row.destination].some((value) => value.toLocaleLowerCase().includes(query)))
        .map((row) => ({ row, source })),
    );
  }, [annual, category, search]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/domestic-freight", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Domestic freight could not be loaded");
        const data: { sources: PublishedDomesticFreight[] } = await response.json();
        if (!controller.signal.aborted) setSources(data.sources);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const number = new Intl.NumberFormat(locale);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "CNY", currencyDisplay: "narrowSymbol" });
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const amount = (cents?: number) => cents === undefined ? "—" : money.format(cents / 100);
  const monthLabel = (month: number) => monthFormat.format(Date.UTC(2000, month - 1, 1));
  const total = annual.reduce((sum, source) => sum + domesticFreightTotal(source), 0);
  const rowCount = annual.reduce((sum, source) => sum + source.rows.length, 0);
  const pageCount = Math.max(1, Math.ceil(selectedRows.length / pageSize));
  const activePage = Math.min(page, pageCount - 1);
  const hasDifference = annual.some((source) => domesticFreightTotal(source) !== source.summary.totalCents);
  const categoryLabel = (value: DomesticFreightCategory) => tr(`domesticFreight.${value}`);

  return (
    <main className={layout.page} aria-busy={!sources && !error}>
      <header className={layout.heading}>
        <div>
          <span className={layout.eyebrow}>{tr("departments.logistics")} / DDC</span>
          <h1>{tr("domesticFreight.title")}</h1>
          <p>{tr("domesticFreight.description")}</p>
        </div>
        {years.length > 0 && (
          <label className={layout.field}>
            {tr("domesticFreight.year")}
            <select value={selectedYear} onChange={(event) => {
              setYear(Number(event.target.value));
              setCategory("all");
              setPage(0);
            }}>
              {years.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
      </header>
      {tabs}
      {error ? (
        <section className={layout.panel} role="alert">
          <p>{tr("domesticFreight.loadError")}</p>
          <button type="button" className={layout.secondary} onClick={() => { setError(false); setAttempt((value) => value + 1); }}>
            {tr("common.retry")}
          </button>
        </section>
      ) : !sources ? (
        <p role="status" className={layout.muted}>{tr("domesticFreight.loading")}</p>
      ) : !annual.length ? (
        <section className={layout.panel}>{tr("domesticFreight.empty")}</section>
      ) : (
        <>
          <section className={styles.summary} aria-label={tr("domesticFreight.annual")}>
            <div className={styles.total}>
              <span>{tr("domesticFreight.annual")} · RMB</span>
              <strong>{amount(total)}</strong>
              <span>{tr("domesticFreight.count", { count: number.format(rowCount) })}</span>
            </div>
            <div className={styles.categories}>
              {domesticFreightCategories.map((value) => {
                const source = annual.find((item) => item.category === value);
                return (
                  <article className={layout.metric} key={value}>
                    <span>{categoryLabel(value)}</span>
                    <strong>{amount(source && domesticFreightTotal(source))}</strong>
                    <span>{source ? tr("domesticFreight.count", { count: number.format(source.rows.length) }) : tr("domesticFreight.missing")}</span>
                    {source && (
                      <span>{tr("domesticFreight.coverage", {
                        months: source.summary.months.map(({ month }) => monthLabel(month)).join(locale === "zh-CN" ? "、" : ", "),
                      })}</span>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
          <section className={layout.panel}>
            <h2>{tr("domesticFreight.monthly")} · RMB</h2>
            <p className={layout.muted}>{tr("domesticFreight.monthNote")}</p>
            {hasDifference && <p className={styles.review}>{tr("domesticFreight.monthReview")}</p>}
            <div className={layout.tableWrap} tabIndex={0}>
              <table className={`${layout.table} ${styles.monthTable}`}>
                <thead><tr>
                  <th scope="col">{tr("domesticFreight.month")}</th>
                  {domesticFreightCategories.map((value) => <th scope="col" key={value}>{categoryLabel(value)}</th>)}
                </tr></thead>
                <tbody>
                  {months.map((month) => <tr key={month}>
                    <th scope="row">{monthLabel(month)}</th>
                    {domesticFreightCategories.map((value) => {
                      const source = annual.find((item) => item.category === value);
                      return <td key={value}>{amount(source && domesticFreightMonth(source, month))}</td>;
                    })}
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>
          <section className={layout.panel} id="domestic-freight-details">
            <div className={layout.bar}>
              <div>
                <h2>{tr("domesticFreight.details")}</h2>
                <p>{tr("domesticFreight.filtered", {
                  count: number.format(selectedRows.length),
                  total: amount(selectedRows.reduce((sum, { row }) => sum + row.cents, 0)),
                })}</p>
              </div>
              <div className={styles.filters}>
                <label className={layout.field}>
                  {tr("domesticFreight.category")}
                  <select value={category} onChange={(event) => { setCategory(event.target.value as typeof category); setPage(0); }}>
                    <option value="all">{tr("domesticFreight.all")}</option>
                    {domesticFreightCategories.filter((value) => annual.some((source) => source.category === value))
                      .map((value) => <option key={value} value={value}>{categoryLabel(value)}</option>)}
                  </select>
                </label>
                <label className={layout.field}>
                  {tr("domesticFreight.search")}
                  <span className={styles.search}>
                    <Search size={15} aria-hidden />
                    <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder={tr("domesticFreight.searchHint")} />
                  </span>
                </label>
              </div>
            </div>
            {selectedRows.length ? (
              <div className={layout.tableWrap} tabIndex={0}>
                <table className={`${layout.table} ${styles.detailTable}`}>
                  <thead><tr>
                    {(["category", "date", "job", "origin", "destination", "amount", "sourceRow"] as const).map((key) =>
                      <th scope="col" key={key}>{tr(`domesticFreight.${key}`)}</th>,
                    )}
                  </tr></thead>
                  <tbody>
                    {selectedRows.slice(activePage * pageSize, (activePage + 1) * pageSize).map(({ row, source }) => (
                      <tr key={`${source.category}:${row.sourceRow}`}>
                        <td>{categoryLabel(source.category)}</td>
                        <td>{row.date || "—"}</td>
                        <td>{row.job || "—"}</td>
                        <td>{row.origin || "—"}</td>
                        <td>{row.destination || "—"}</td>
                        <td>{amount(row.cents)}</td>
                        <td>{source.sheet}!AL{row.sourceRow}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className={layout.muted}>{tr("domesticFreight.noResults")}</p>}
            {pageCount > 1 && <div className={layout.pagination}>
              <button type="button" className={layout.secondary} aria-label={tr("domesticFreight.previous")} disabled={activePage === 0} onClick={() => setPage(activePage - 1)}>
                <ChevronLeft size={16} aria-hidden />
              </button>
              <span aria-live="polite">{activePage + 1} / {pageCount}</span>
              <button type="button" className={layout.secondary} aria-label={tr("domesticFreight.next")} disabled={activePage + 1 === pageCount} onClick={() => setPage(activePage + 1)}>
                <ChevronRight size={16} aria-hidden />
              </button>
            </div>}
          </section>
          <details className={`${layout.panel} ${styles.sources}`} open={hasDifference || undefined}>
            <summary>{tr("domesticFreight.sources")} <ArrowDown size={15} aria-hidden /></summary>
            <ul>
              {annual.map((source) => {
                const difference = domesticFreightTotal(source) - source.summary.totalCents;
                return <li key={source.category}>
                  <strong>{categoryLabel(source.category)}</strong>
                  <span>{source.file} / {source.sheet}!AL{source.rows[0].sourceRow}:AL{source.rows.at(-1)?.sourceRow}</span>
                  {difference !== 0 && <p className={styles.review}>{tr("domesticFreight.difference", {
                    original: amount(source.summary.totalCents),
                    difference: amount(difference),
                    cell: `${source.summary.sheet}!${source.summary.column}${source.summary.totalRow}`,
                  })}</p>}
                  {!!source.summary.parkingCents && <span>{tr('domesticFreight.parking', { amount: amount(source.summary.parkingCents) })}</span>}
                </li>;
              })}
            </ul>
          </details>
        </>
      )}
    </main>
  );
}

"use client";

import { useSearchParams } from "next/navigation";
import { isReported, registrationStage, type ReviewInput, type SaveIntent } from "@/lib/logistics-registration";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ChevronDown, Download, FilePlus2, RefreshCw, RotateCcw, Search } from "lucide-react";
import { isMessageKey } from "@/lib/i18n";
import { LogisticsPagination } from "./logistics-pagination";
import { LogisticsRegistrationActions, LogisticsDetails, RegistrationStatus } from "./logistics-registration-actions";
import { DomesticFreightForm } from "./domestic-freight-form";
import { freightError, freightRequest } from "./freight-http";
import { useI18n } from "@/components/i18n-provider";
import {
  domesticFreightCategories,
  domesticEntryMonth,
  domesticStatement,
  domesticSum,
  domesticFreightTotal,
  type DomesticFreightCategory,
  type DomesticFreightData,
  type DomesticFreightEntry,
  type DomesticFreightInput,
  type DomesticFreightRow,
  type PublishedDomesticFreight,
} from "@/lib/domestic-freight";
import layout from "./shipment-register.module.css";
import styles from "./domestic-freight-workspace.module.css";

type WorkspaceData = DomesticFreightData & { writable: boolean; review: boolean; actorId: string };
type ExpenseDetail =
  | { row: DomesticFreightEntry; source?: undefined }
  | { row: DomesticFreightRow; source: PublishedDomesticFreight };
const pageSize = 50;
const endpoint = "/api/domestic-freight";
const months = Array.from({ length: 12 }, (_, index) => index + 1);

export default function DomesticFreightWorkspace({ tabs }: { tabs: ReactNode }) {
  const { locale, tr, display } = useI18n();
  const [data, setData] = useState<WorkspaceData>();
  const [current, setCurrent] = useState<DomesticFreightEntry | "new">();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState<string>();
  const params = useSearchParams();
  const [details, setDetails] = useState(params.get("details") === "1");
  const [allDetails, setAllDetails] = useState(params.get("details") === "1" && params.get("year") === "");
  const [stage, setStage] = useState(params.get("stage") ?? "");
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [year, setYear] = useState<number | undefined>(Number(params.get("year")) || undefined);
  const [month, setMonth] = useState(0);
  const [category, setCategory] = useState<DomesticFreightCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const ledger = useRef<HTMLDivElement>(null);
  const years = useMemo(() => [...new Set([
    ...(year && year >= 2000 && year <= 2099 ? [year] : []),
    ...(data?.sources.map((source) => source.year) ?? []),
    ...(data?.entries.map((entry) => entry.year) ?? []),
  ])].sort((a, b) => b - a), [data, year]);
  const selectedYear = year && years.includes(year) ? year : years[0];
  const exportQuery = new URLSearchParams({
    locale, stage, month: month ? String(month) : "", year: allDetails ? "" : selectedYear?.toString() ?? "", category: category === "all" ? "" : category, search,
  });
  const annual = useMemo(() => data?.sources.filter((source) => source.year === selectedYear) ?? [], [data, selectedYear]);
  const yearEntries = useMemo(() => data?.entries.filter((entry) => entry.year === selectedYear).reverse() ?? [], [data, selectedYear]);
  const availableMonths = useMemo(() => months.filter((value) =>
    annual.some((source) => source.summary.months.some((item) => item.month === value)) ||
    yearEntries.some((entry) => domesticEntryMonth(entry) === value)), [annual, yearEntries]);
  const sources = useMemo(() => month ? annual.map((source) => ({
    ...source, rows: source.rows.filter((row) => row.statementMonth === month),
  })) : annual, [annual, month]);
  const manual = useMemo(() => month ? yearEntries.filter((entry) => domesticEntryMonth(entry) === month) : yearEntries,
    [yearEntries, month]);
  const unassigned = annual.reduce((count, source) => count + source.rows.filter((row) => !row.statementMonth).length, 0)
    + yearEntries.filter((entry) => isReported(entry) && !domesticEntryMonth(entry)).length;
  const selectedRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const rows: ExpenseDetail[] = [
      ...(allDetails ? [...(data?.entries ?? [])].reverse() : manual).map((row) => ({ row })),
      ...(allDetails ? data?.sources ?? [] : sources).flatMap((source) => source.rows.map((row) => ({ row, source }))),
    ];
    return rows.filter(({ row, source }) =>
      (!stage || (source ? "imported" : registrationStage(row)) === stage) &&
      (category === "all" || (source ? source.category : row.category) === category) &&
      (!query || [row.job, row.date, row.origin, row.destination,
        source ? undefined : row.registration?.ownerName, source ? undefined : row.registration?.ownerEmail]
        .some((value) => value?.toLocaleLowerCase().includes(query))),
    );
  }, [sources, manual, category, search, stage, allDetails, data]);
  const includedRows = selectedRows.filter(({ source, row }) => source || isReported(row));

  useEffect(() => {
    const controller = new AbortController();
    freightRequest<WorkspaceData>(endpoint, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (ledger.current) ledger.current.scrollTop = 0;
  }, [page, category, search, selectedYear, month]);

  function openForm(entry: DomesticFreightEntry | "new") {
    setNotice(undefined);
    setSaveError("");
    setCurrent(entry);
  }

  async function save(input: (DomesticFreightInput & SaveIntent) | ReviewInput) {
    setSaving(true);
    setSaveError("");
    setNotice(undefined);
    try {
      const { entry } = await freightRequest<{ entry: DomesticFreightEntry }>(endpoint, input);
      setData((previous) => previous && {
        ...previous,
        entries: previous.entries.some(({ id }) => id === entry.id)
          ? previous.entries.map((item) => item.id === entry.id ? entry : item)
          : [...previous.entries, entry],
      });
      if (!("action" in input)) {
        setYear(entry.year);
        if (month) setMonth(domesticEntryMonth(entry) ?? 0);
        setCategory("all");
        setSearch("");
        setPage(0);
      }
      setCurrent(undefined);
      const action = "action" in input ? input.action : input.intent;
      setNotice(action ? `logistics.change.${action}` : "logistics.saved");
    } catch (reason) {
      setSaveError(freightError(reason));
    } finally {
      setSaving(false);
    }
  }

  const number = new Intl.NumberFormat(locale);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "CNY", currencyDisplay: "narrowSymbol" });
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const amount = (cents?: number) => cents === undefined ? "—" : money.format(cents / 100);
  const monthLabel = (month?: number) => month ? monthFormat.format(Date.UTC(2000, month - 1, 1)) : "—";
  const expenseLabel = month ? tr("domesticFreight.period", { month: monthLabel(month) }) : tr("domesticFreight.annual");
  const decimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const measurement = (value?: number) => value === undefined ? "—" : decimal.format(value);
  const statements = (month ? [month] : months).map((value) => domesticStatement(annual, value));
  const categories = domesticFreightCategories.map((category) => {
    const source = sources.find((item) => item.category === category);
    const entries = manual.filter((entry) => isReported(entry) && entry.category === category);
    const field = category === "installation" ? "cubic" : category === "kye" ? "chargeableWeight" : undefined;
    return {
      category,
      measure: field && <span className={styles.measure}>
        {tr(`domesticFreight.${field}`)}
        <b>{measurement(domesticSum([...(source?.rows ?? []), ...entries].map((row) => row[field])))}</b>
      </span>,
      count: (source?.rows.length ?? 0) + entries.length,
      cents: (source ? domesticFreightTotal(source) : 0) + entries.reduce((sum, entry) => sum + entry.cents, 0),
    };
  });
  const total = categories.reduce((sum, item) => sum + item.cents, 0);
  const rowCount = categories.reduce((sum, item) => sum + item.count, 0);
  const pageCount = Math.max(1, Math.ceil(selectedRows.length / pageSize));
  const activePage = Math.min(page, pageCount - 1);
  const hasDifference = annual.some((source) => domesticFreightTotal(source) !== source.summary.totalCents);
  const categoryLabel = (value: DomesticFreightCategory) => tr(`domesticFreight.${value}`);

  return (
    <main className={layout.page} aria-busy={!data && !error}>
      {tabs}
      <header className={layout.heading}>
        <div>
          <span className={layout.eyebrow}>{tr("shipment.title")} / DDC</span>
          <h1>{tr("domesticFreight.title")}</h1>
          <p>{tr("domesticFreight.description")}</p>
        </div>
        <div className={`${layout.actions} ${styles.headerControls}`}>
        {!current && years.length > 0 && (
          <label className={layout.field}>
            {tr("domesticFreight.year")}
            <select value={selectedYear} onChange={(event) => {
              setYear(Number(event.target.value));
              setMonth(0);
              setCategory("all");
              setPage(0);
            }}>
              {years.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        {!current && years.length > 0 && (
          <label className={layout.field}>
            {tr("domesticFreight.billingMonth")}
            <select value={month} onChange={(event) => {
              setMonth(Number(event.target.value));
              setCategory("all");
              setPage(0);
            }}>
              <option value={0}>{tr("domesticFreight.allMonths")}</option>
              {availableMonths.map((value) => <option key={value} value={value}>{monthLabel(value)}</option>)}
            </select>
          </label>
        )}
        {!current && data && <button type="button" className={layout.secondary}
          onClick={() => { setError(false); setAttempt((v) => v + 1); }}>
          <RefreshCw size={15} aria-hidden />{tr("freight.refresh")}
        </button>}
        {!current && data?.writable && (
          <button type="button" className={layout.primary} disabled={saving} onClick={() => openForm("new")}>
            <FilePlus2 size={16} aria-hidden />
            {tr("domesticFreight.new")}
          </button>
        )}
        </div>
      </header>
      {saving && <p role="status" className={layout.muted}>{tr("logistics.processing")}</p>}
      {saveError && <p className={layout.error} role="alert">{isMessageKey(saveError) ? tr(saveError) : display(saveError)}</p>}
      {notice && isMessageKey(notice) && <p className={layout.success} role="status">{tr(notice)}</p>}
      {error ? (
        <section className={layout.panel} role="alert">
          <p>{tr("domesticFreight.loadError")}</p>
          <button type="button" className={layout.secondary} onClick={() => { setError(false); setAttempt((value) => value + 1); }}>
            {tr("common.retry")}
          </button>
        </section>
      ) : !data ? (
        <p role="status" className={layout.muted}>{tr("domesticFreight.loading")}</p>
      ) : current ? (
        <DomesticFreightForm
          key={current === "new" ? current : current.id}
          initial={current === "new" ? undefined : current}
          year={selectedYear ?? new Date().getFullYear()}
          busy={saving}
          onClose={() => { setCurrent(undefined); setSaveError(""); }}
          onSave={(input) => void save(input)}
        />
      ) : !details && !rowCount && !annual.length && !yearEntries.length ? (
        <section className={layout.panel}>{tr("domesticFreight.empty")}</section>
      ) : (
        <>
          <section className={styles.summary} aria-label={expenseLabel}>
            <div className={styles.total}>
              <span>{expenseLabel} · RMB</span>
              <strong>{amount(rowCount ? total : undefined)}</strong>
              <span>{tr("domesticFreight.count", { count: number.format(rowCount) })}</span>
              <button type="button" className={layout.secondary} onClick={() => setDetails(true)}>{tr("logistics.viewDetails")}</button>
            </div>
            <div className={styles.categories}>
              {categories.map(({ category, measure, count, cents }) => (
                  <article className={layout.metric} key={category}>
                    <span>{categoryLabel(category)}</span>
                    <strong>{amount(count ? cents : undefined)}</strong>
                    <span>{count ? tr("domesticFreight.count", { count: number.format(count) }) : tr("domesticFreight.missing")}</span>
                    {measure}
                  </article>
              ))}
            </div>
          </section>
          {unassigned > 0 && <p className={styles.review}>{tr("domesticFreight.unassigned", { count: number.format(unassigned) })}</p>}
          {annual.length > 0 && <details className={layout.reviewPanel} open>
            <summary>{tr("domesticFreight.monthly")} · RMB <ChevronDown size={16} aria-hidden /></summary>
            <p className={layout.muted}>{tr("domesticFreight.monthNote")} {yearEntries.length > 0 && tr("domesticFreight.manualMonthNote")}</p>
            {hasDifference && <p className={styles.review}>{tr("domesticFreight.monthReview")}</p>}
            <div className={layout.tableWrap} tabIndex={0}>
              <table className={`${layout.table} ${styles.monthTable}`}>
                <thead><tr>
                  <th scope="col">{tr("domesticFreight.month")}</th>
                  {domesticFreightCategories.map((value) => <th scope="col" key={value}>{categoryLabel(value)}</th>)}
                  <th scope="col">{tr("domesticFreight.total")}</th>
                </tr></thead>
                <tbody>
                  {statements.map(({ month, amounts, total }) => <tr key={month}>
                    <th scope="row">{monthLabel(month)}</th>
                    {amounts.map((value, index) => <td key={domesticFreightCategories[index]}>{amount(value)}</td>)}
                    <td>{amount(total)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </details>}
          {details && <LogisticsDetails title={tr("domesticFreight.title")} stage={stage}
            onStage={(value) => { setStage(value); setPage(0); }}
            onClose={() => { setDetails(false); setAllDetails(false); setStage(""); setPage(0); }}>
            {saving && <p role="status">{tr("logistics.processing")}</p>}
            {saveError && <p role="alert" className={layout.error}>{isMessageKey(saveError) ? tr(saveError) : display(saveError)}</p>}
            {notice && isMessageKey(notice) && <p role="status" className={layout.success}>{tr(notice)}</p>}
          <section className={`${layout.panel} ${layout.ledgerPanel}`} id="domestic-freight-details">
            <div className={layout.bar}>
              <div>
                <h2>{tr("domesticFreight.details")} · {allDetails ? tr("logistics.allYears") : selectedYear}</h2>
                <p>{tr("domesticFreight.filtered", {
                  count: number.format(selectedRows.length),
                  total: amount(domesticSum(includedRows.map(({ row }) => row.cents))),
                })}</p>
              </div>
              <div className={styles.filters}>
                <label className={layout.field}>
                  {tr("domesticFreight.category")}
                  <select value={category} onChange={(event) => { setCategory(event.target.value as typeof category); setPage(0); }}>
                    <option value="all">{tr("domesticFreight.all")}</option>
                    {categories.filter(({ count, category }) => allDetails || count > 0 || manual.some((row) => row.category === category))
                      .map(({ category }) => <option key={category} value={category}>{categoryLabel(category)}</option>)}
                  </select>
                </label>
                <label className={layout.field}>
                  {tr("domesticFreight.search")}
                  <span className={styles.search}>
                    <Search size={15} aria-hidden />
                    <input type="search" maxLength={250} value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder={tr("domesticFreight.searchHint")} />
                  </span>
                </label>
                {(category !== "all" || search) && (
                  <button type="button" className={layout.secondary} onClick={() => { setCategory("all"); setSearch(""); setPage(0); }}>
                    <RotateCcw size={15} aria-hidden /> {tr("logistics.clearFilters")}
                  </button>
                )}
                <a className={layout.secondary} href={`${endpoint}/export?${exportQuery}`}>
                  <Download size={16} aria-hidden />
                  {tr("logistics.exportMine")}
                </a>
              </div>
            </div>
            {selectedRows.length ? (
              <div ref={ledger} className={`${layout.tableWrap} ${layout.registerScroll}`} tabIndex={0} aria-label={tr("domesticFreight.details")}>
                <table className={`${layout.table} ${layout.denseRegister}`}>
                  <thead><tr>
                    <th scope="col">{tr("domesticFreight.job")}</th>
                    <th scope="col">{tr("common.actions")}</th>
                    <th scope="col">{tr("logistics.registrationStatus")}</th>
                    {(["year", "billingMonth", "category", "date", "origin", "destination", "amount", "cubic", "chargeableWeight", "sourceRow"] as const).map((key) =>
                      <th scope="col" key={key}>{tr(`domesticFreight.${key}`)}</th>,
                    )}
                  </tr></thead>
                  <tbody>
                    {selectedRows.slice(activePage * pageSize, (activePage + 1) * pageSize).map(({ row, source }) => (
                      <tr key={source ? `${source.category}:${row.sourceRow}` : row.id}>
                        <td>{row.job || "—"}</td>
                        <td>{source ? "—" : <LogisticsRegistrationActions
                          record={row}
                          actor={{ id: data.actorId, edit: data.writable, review: data.review }}
                          disabled={saving}
                          onEdit={() => openForm(row)}
                          onChange={(input) => void save(input)}
                        />}</td>
                        <td><RegistrationStatus record={source ? { source } : row} /></td>
                        <td>{source ? source.year : row.year}</td>
                        <td>{monthLabel(source ? row.statementMonth : domesticEntryMonth(row))}</td>
                        <td>{categoryLabel(source ? source.category : row.category)}</td>
                        <td>{row.date || "—"}</td>
                        <td>{row.origin || "—"}</td>
                        <td>{row.destination || "—"}</td>
                        <td className={layout.tabular}>{amount(row.cents)}</td>
                        <td className={layout.tabular}>{measurement(row.cubic)}</td>
                        <td className={layout.tabular}>{measurement(row.chargeableWeight)}</td>
                        <td>{source ? `${source.sheet}!AL${row.sourceRow}` : tr("domesticFreight.manual")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className={layout.muted}>{tr("domesticFreight.noResults")}</p>}
            <LogisticsPagination page={activePage + 1} pageCount={pageCount} pageSize={pageSize}
              count={selectedRows.length} onPageChange={(value) => setPage(value - 1)} />
          </section>
          </LogisticsDetails>}
          {annual.length > 0 && <details className={`${layout.panel} ${styles.sources}`} open={hasDifference || undefined}>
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
          </details>}
        </>
      )}
    </main>
  );
}

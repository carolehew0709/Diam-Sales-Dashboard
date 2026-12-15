"use client";

import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, FilePlus2, RefreshCw } from "lucide-react";
import {
  emptyShipmentFilters,
  filterShipments,
  shipmentStatistics,
  shipmentWays,
  type ShipmentFilters,
  type ShipmentRecord,
} from "@/lib/shipment-register";
import { isMessageKey } from "@/lib/i18n";
import { ExportAccess } from "./export-access";
import { freightError, freightRequest } from "./freight-http";
import { useI18n } from "./i18n-provider";
import {
  ShipmentRegisterForm,
  type ShipmentEntity,
  type ShipmentEntry,
} from "./shipment-register-form";
import styles from "./shipment-register.module.css";

type WorkspaceData = {
  entities: ShipmentEntity[];
  records: ShipmentRecord[];
  writable: boolean;
};
const endpoint = "/api/logistics-statistics";
const pageSize = 20;
const costKeys = [
  "localFreight",
  "internationalFreight",
  "destinationFreight",
  "localTax",
  "destinationTax",
] as const;
const tableColumns = ["A", "E", "H", "J", "M", "N", "AA"] as const;

function numberLabel(value: string | null) {
  if (value === null) return "—";
  const [integer, decimals] = value.split(".");
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (decimals ? "." + decimals : "")
  );
}

export default function ShipmentRegisterWorkspace({ tabs }: { tabs: ReactNode }) {
  const { tr, locale, display } = useI18n();
  const canExport = useContext(ExportAccess);
  const [data, setData] = useState<WorkspaceData>();
  const [filters, setFilters] = useState(emptyShipmentFilters);
  const [current, setCurrent] = useState<ShipmentRecord | "new">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const records = useMemo(
    () => filterShipments(data?.records ?? [], filters),
    [data?.records, filters],
  );
  const stats = useMemo(() => shipmentStatistics(records), [records]);
  const lastPage = Math.max(1, Math.ceil(records.length / pageSize));
  const visiblePage = Math.min(page, lastPage);
  const exportUrl =
    endpoint + "/export?" + new URLSearchParams({ ...filters, locale });

  useEffect(() => {
    const controller = new AbortController();
    freightRequest<WorkspaceData>(endpoint, undefined, controller.signal)
      .then(setData)
      .catch((reason) => {
        if (!controller.signal.aborted) setError(freightError(reason));
      });
    return () => controller.abort();
  }, []);

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      setData(await freightRequest<WorkspaceData>(endpoint));
    } catch (reason) {
      setError(freightError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function save(input: ShipmentEntry) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { record } = await freightRequest<{ record: ShipmentRecord }>(
        endpoint,
        input,
      );
      setData(
        (old) =>
          old && {
            ...old,
            records: [
              record,
              ...old.records.filter(({ id }) => id !== record.id),
            ].sort(
              (a, b) =>
                (b.values.A ?? "").localeCompare(a.values.A ?? "") ||
                b.updatedAt.localeCompare(a.updatedAt),
            ),
          },
      );
      setCurrent(undefined);
      setPage(1);
      setNotice("shipment.saved");
    } catch (reason) {
      setError(freightError(reason));
    } finally {
      setBusy(false);
    }
  }

  function update(key: keyof ShipmentFilters, value: string) {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(1);
  }
  const errorLabel = isMessageKey(error) ? tr(error) : display(error);
  const showRecord = (record: ShipmentRecord) => {
    setCurrent(record);
    setError("");
    setNotice("");
  };

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>{tr("departments.logistics")}</p>
          <h1>{tr("domesticFreight.international")}</h1>
          <p>{tr("shipment.description")}</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy || !!current}
            onClick={() => void refresh()}
          >
            <RefreshCw size={16} />
            {tr("freight.refresh")}
          </button>
          {data?.writable && data.entities.some(({ edit }) => edit) && (
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                setError("");
                setNotice("");
                setCurrent("new");
              }}
              disabled={busy || !!current}
            >
              <FilePlus2 size={16} />
              {tr("shipment.new")}
            </button>
          )}
        </div>
      </header>

      {tabs}
      {error && (
        <p role="alert" className={styles.error}>
          {errorLabel}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.success}>
          {isMessageKey(notice) ? tr(notice) : notice}
        </p>
      )}
      {!data && !error && <p role="status">{tr("freight.loading")}</p>}
      {data && current && (
        <ShipmentRegisterForm
          key={current === "new" ? current : current.id}
          initial={current === "new" ? undefined : current}
          entities={data.entities}
          writable={data.writable}
          busy={busy}
          onClose={() => {
            setCurrent(undefined);
            setError("");
          }}
          onSave={(input) => void save(input)}
        />
      )}
      {data && !current && (
        <>
          <section className={styles.panel} aria-label={tr("shipment.filters")}>
            <div className={styles.filters}>
              <label className={styles.field}>
                {tr("shipment.search")}
                <input
                  type="search"
                  value={filters.search}
                  maxLength={250}
                  onChange={(event) => update("search", event.target.value)}
                />
              </label>
              <label className={styles.field}>
                {tr("common.entity")}
                <select
                  value={filters.entity}
                  onChange={(event) => update("entity", event.target.value)}
                >
                  <option value="">{tr("shipment.all")}</option>
                  {data.entities.map((entity) => (
                    <option key={entity.id} value={entity.id}>
                      {entity.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                {tr("shipment.field.K")}
                <select
                  aria-label={tr("shipment.field.K")}
                  value={filters.way}
                  onChange={(event) => update("way", event.target.value)}
                >
                  <option value="">{tr("shipment.all")}</option>
                  {shipmentWays.map((way) => (
                    <option key={way} value={way}>
                      {way}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                {tr("shipment.from")}
                <input
                  type="date"
                  value={filters.from}
                  onChange={(event) => update("from", event.target.value)}
                />
              </label>
              <label className={styles.field}>
                {tr("shipment.to")}
                <input
                  type="date"
                  value={filters.to}
                  onChange={(event) => update("to", event.target.value)}
                />
              </label>
            </div>
          </section>

          <section
            aria-label={tr("shipment.summary")}
            className={styles.metrics}
          >
            {(["count", "pieces", "volume"] as const).map((key) => (
              <div className={styles.metric} key={key}>
                <span>{tr(`shipment.${key}`)}</span>
                <strong>{numberLabel(stats[key]?.toString() ?? null)}</strong>
              </div>
            ))}
          </section>

          <div className={styles.summaryGrid}>
            <section className={styles.panel}>
              <h2>{tr("shipment.field.K")}</h2>
              <dl className={styles.breakdown}>
                {stats.ways.map(([way, count]) => (
                  <div key={way}>
                    <dt>{way}</dt>
                    <dd>{numberLabel(String(count))}</dd>
                  </div>
                ))}
              </dl>
              <p className={styles.muted}>{tr("shipment.multipleCount")}</p>
            </section>
            <section className={styles.panel}>
              <h2>{tr("shipment.field.M")}</h2>
              {stats.destinations.length ? (
                <dl className={styles.breakdown}>
                  {stats.destinations.map(([country, count]) => (
                    <div key={country}>
                      <dt>{country}</dt>
                      <dd>{numberLabel(String(count))}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className={styles.muted}>—</p>
              )}
            </section>
            <section className={styles.panel}>
              <h2>{tr("shipment.costs")}</h2>
              <dl className={styles.breakdown}>
                {costKeys.map((key) => (
                  <div key={key}>
                    <dt>{tr(`shipment.${key}`)}</dt>
                    <dd>{numberLabel(stats[key])}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <section className={styles.panel}>
            <div className={styles.bar}>
              <h2>{tr("shipment.register")}</h2>
              {canExport && records.length > 0 && (
                <a className={styles.secondary} href={exportUrl}>
                  <Download size={16} />
                  {tr("freight.downloadExcel")}
                </a>
              )}
            </div>
            {records.length ? (
              <div
                className={styles.tableWrap}
                tabIndex={0}
                aria-label={tr("shipment.register")}
              >
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">{tr("common.entity")}</th>
                      {tableColumns.map((column) => (
                        <th key={column} scope="col">
                          {tr(`shipment.field.${column}`)}
                        </th>
                      ))}
                      <th scope="col">{tr("shipment.field.K")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records
                      .slice(
                        (visiblePage - 1) * pageSize,
                        visiblePage * pageSize,
                      )
                      .map((record) => (
                        <tr key={record.id}>
                          <td>
                            {data.entities.find(
                              ({ id }) => id === record.entityId,
                            )?.code ?? record.entityId}
                          </td>
                          {tableColumns.map((column) => (
                            <td key={column}>
                              {column === "E" ? (
                                <button
                                  className={styles.recordLink}
                                  onClick={() => showRecord(record)}
                                >
                                  {record.values.E || tr("shipment.noInvoice")}
                                </button>
                              ) : (
                                record.values[column] || "—"
                              )}
                            </td>
                          ))}
                          <td>{record.ways.join(" / ") || "—"}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.muted}>{tr("shipment.empty")}</p>
            )}
            {lastPage > 1 && (
              <div className={styles.pagination}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={visiblePage === 1}
                  onClick={() => setPage(visiblePage - 1)}
                >
                  {tr("shipment.previous")}
                </button>
                <span>
                  {visiblePage} / {lastPage}
                </span>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={visiblePage === lastPage}
                  onClick={() => setPage(visiblePage + 1)}
                >
                  {tr("shipment.next")}
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

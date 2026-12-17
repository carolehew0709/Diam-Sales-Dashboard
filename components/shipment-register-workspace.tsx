"use client";

import { useContext, useEffect, useState, type ReactNode } from "react";
import { Download, FilePlus2, RefreshCw } from "lucide-react";
import {
  emptyShipmentFilters,
  type shipmentStatistics,
  shipmentCostKeys,
  shipmentExportFeeColumns,
  shipmentExportFeeKeys,
  sumShipmentValues,
  shipmentRegisterFieldLabel,
  shipmentRegisterFields,
  type ShipmentRegisterKind,
  shipmentWays,
  type ShipmentFilters,
  type ShipmentRecord,
} from "@/lib/shipment-register";
import { isMessageKey } from "@/lib/i18n";
import { registrationPermissions } from "@/lib/logistics-registration";
import { LogisticsRegistrationActions } from "./logistics-registration-actions";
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
  entities: (ShipmentEntity & { review: boolean })[];
  actorId: string;
  records: ShipmentRecord[];
  writable: boolean;
  statistics: ReturnType<typeof shipmentStatistics>;
  page: number;
  pageCount: number;
  pageSize: number;
};

type HistoryQuery = { filters: ShipmentFilters; page: number; delay?: number };
const endpoint = "/api/logistics-statistics";

function numberLabel(value: string | null) {
  if (value === null) return "—";
  const [integer, decimals] = value.split(".");
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (decimals ? "." + decimals : "")
  );
}

export default function ShipmentRegisterWorkspace({ register, tabs }: { register: ShipmentRegisterKind; tabs: ReactNode }) {
  const { tr, locale, display } = useI18n();
  const canExport = useContext(ExportAccess);
  const exportRegister = register === "international";
  const fields = shipmentRegisterFields(register);
  const title = exportRegister ? "domesticFreight.international"
    : register === "domestic-courier" ? "logistics.domesticCourier" : "logistics.internationalCourier";
  const registerLabel = exportRegister ? "shipment.register" : "shipment.courier.register";
  const [query, setQuery] = useState<HistoryQuery>({ filters: emptyShipmentFilters, page: 1 });
  const [loaded, setLoaded] = useState<{ query: HistoryQuery; data: WorkspaceData }>();
  const [failure, setFailure] = useState<{ query: HistoryQuery; message: string }>();
  const [slowQuery, setSlowQuery] = useState<HistoryQuery>();
  const [current, setCurrent] = useState<ShipmentRecord | "new">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { filters } = query;
  const data = loaded?.data;
  const currentEntity = typeof current === "object"
    ? data?.entities.find(({ id }) => id === current.entityId)
    : undefined;
  const queryError = failure?.query === query ? failure.message : "";
  const stale = loaded?.query !== query;
  const loading = stale && !queryError;
  const exportUrl =
    endpoint + "/export?" + new URLSearchParams({ ...filters, locale, register });

  useEffect(() => {
    const controller = new AbortController();
    const search = new URLSearchParams({ ...query.filters, page: String(query.page), register });
    const slow = setTimeout(() => setSlowQuery(query), 2000);
    const timeout = setTimeout(() => {
      controller.abort();
      setFailure({ query, message: "shipment.queryTimeout" });
    }, 30000);
    const start = setTimeout(() => {
      freightRequest<WorkspaceData>(endpoint + "?" + search, undefined, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setLoaded({ query, data: result });
        })
        .catch((reason) => {
          if (!controller.signal.aborted) setFailure({ query, message: freightError(reason) });
        })
        .finally(() => {
          clearTimeout(slow);
          clearTimeout(timeout);
        });
    }, query.delay);
    return () => {
      clearTimeout(start);
      clearTimeout(slow);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [query, register]);

  function refresh() {
    setQuery({ ...query, delay: 0 });
  }

  async function save(input: ShipmentEntry | { id: string; entityId: string; version: number; action: "confirm" | "return" }) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await freightRequest<{ record: ShipmentRecord }>(endpoint + "?" + new URLSearchParams({ register }), input);
      setCurrent(undefined);
      setQuery((previous) => ({ filters: previous.filters, page: "action" in input ? previous.page : 1 }));
      setNotice("action" in input ? `logistics.change.${input.action}` : "shipment.saved");
    } catch (reason) {
      setError(freightError(reason));
    } finally {
      setBusy(false);
    }
  }

  function update(key: keyof ShipmentFilters, value: string) {
    setQuery((previous) => ({
      filters: { ...previous.filters, [key]: value },
      page: 1,
      delay: key === "search" ? 250 : 0,
    }));
  }

  const formError = isMessageKey(error) ? tr(error) : display(error);
  const queryErrorLabel = isMessageKey(queryError) ? tr(queryError) : display(queryError);
  const queryStatus = queryError ? (
    <div className={`${styles.error} ${styles.queryNotice}`} role="alert">
      <span>{queryErrorLabel} {data && tr("shipment.previousResults")}</span>
      <button type="button" className={styles.secondary} onClick={refresh}>
        {tr("common.retry")}
      </button>
    </div>
  ) : loading ? (
    <p className={styles.queryNotice} role="status">
      {tr(slowQuery === query ? "shipment.querySlow" : "shipment.queryPending")}{" "}
      {data && tr("shipment.previousResults")}
    </p>
  ) : data ? (
    <p className={styles.queryNotice} role="status">
      {tr("shipment.queryResults", { count: numberLabel(String(data.statistics.count)) })}
    </p>
  ) : null;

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
          <h1>{tr(title)}</h1>
          <p>{tr(exportRegister ? "shipment.description" : "shipment.courier.description")}</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy || !!current || loading}
            onClick={refresh}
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
              {tr(exportRegister ? "shipment.new" : "shipment.courier.new")}
            </button>
          )}
        </div>
      </header>

      {tabs}
      {busy && <p role="status" className={styles.muted}>{tr("logistics.processing")}</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {formError}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.success}>
          {isMessageKey(notice) ? tr(notice) : notice}
        </p>
      )}
      {!data && queryStatus}
      {data && current && (
        <ShipmentRegisterForm
          key={current === "new" ? current : current.id}
          register={register}
          initial={current === "new" ? undefined : current}
          entities={data.entities}
          writable={data.writable && (current === "new" || registrationPermissions(current.registration, {
            id: data.actorId,
            edit: !!currentEntity?.edit,
            review: !!currentEntity?.review,
          }).edit)}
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
                {tr(exportRegister ? "shipment.search" : "shipment.courier.search")}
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
            {queryStatus}
          </section>

          <section
            aria-label={tr("shipment.summary")}
            aria-busy={loading}
            className={styles.metrics}
          >
            {(["count", "pieces", "volume"] as const).map((key) => (
              <div className={styles.metric} key={key}>
                <span>{tr(`shipment.${key}`)}</span>
                <strong>{numberLabel(data.statistics[key]?.toString() ?? null)}</strong>
              </div>
            ))}
          </section>

          <div className={styles.summaryGrid}>
            <section className={styles.panel}>
              <h2>{tr("shipment.field.K")}</h2>
              <dl className={styles.breakdown}>
                {data.statistics.ways.map(([way, count]) => (
                  <div key={way}>
                    <dt>{way}</dt>
                    <dd>{numberLabel(String(count))}</dd>
                  </div>
                ))}
              </dl>
              <p className={styles.muted}>{tr("shipment.multipleCount")}</p>
            </section>
            <section className={styles.panel}>
              <h2>{tr(shipmentRegisterFieldLabel(register, "M"))}</h2>
              {data.statistics.destinations.length ? (
                <dl className={styles.breakdown}>
                  {data.statistics.destinations.map(([country, count]) => (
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
                {shipmentCostKeys(register).map((key) => (
                  <div key={key}>
                    <dt>{tr(`shipment.${key}`)}</dt>
                    <dd>{numberLabel(data.statistics[key])}</dd>
                  </div>
                ))}
                {data.statistics.exportTotals && (["totalRmb", "totalUsd"] as const).map((key) => (
                  <div key={key}>
                    <dt>{tr(`shipment.calculated.${key}`)}</dt>
                    <dd>{numberLabel(data.statistics.exportTotals?.[key] ?? null)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <section className={styles.panel} aria-busy={loading}>
            <div className={styles.bar}>
              <h2>{tr(registerLabel)}</h2>
              {!stale && (
                <div className={styles.actions}>
                  <a className={styles.secondary} href={exportUrl}>
                    <Download size={16} aria-hidden />
                    {tr("logistics.exportMine")}
                  </a>
                  {canExport && data.entities.some(({ review }) => review) && (
                    <a className={styles.secondary} href={exportUrl + "&scope=team"}>
                      {tr("logistics.exportTeam")}
                    </a>
                  )}
                </div>
              )}
            </div>
            {data.records.length ? (
              <div
                className={`${styles.tableWrap} ${styles.registerScroll}`}
                tabIndex={0}
                aria-label={tr(registerLabel)}
              >
                <table className={`${styles.table} ${styles.denseRegister}`}>
                  <thead>
                    <tr>
                      <th scope="col">{tr("common.actions")}</th>
                      <th scope="col">{tr("logistics.registrationStatus")}</th>
                      <th scope="col">{tr("common.entity")}</th>
                      {fields.map(([column]) => (
                        <th key={column} scope="col">{tr(shipmentRegisterFieldLabel(register, column))}</th>
                      ))}
                      {exportRegister && <>
                        {shipmentExportFeeKeys.map((key) => <th key={key} scope="col">{tr(`shipment.calculated.${key}`)}</th>)}
                        <th scope="col">{tr("shipment.originCountry")}</th>
                        <th scope="col">{tr("shipment.importSource")}</th>
                        <th scope="col">{tr("shipment.importSourceValues")}</th>
                      </>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.records.map((record) => {
                      const entity = data.entities.find(({ id }) => id === record.entityId);
                      const source = record.source;
                      return (
                        <tr key={record.id}>
                          <td><LogisticsRegistrationActions
                            record={record}
                            actor={{ id: data.actorId, edit: !!entity?.edit && data.writable, review: !!entity?.review && data.writable }}
                            disabled={busy || stale}
                            onChange={(input) => void save({ ...input, entityId: record.entityId })}
                          /></td>
                          <td>{tr(`logistics.status.${record.registration?.status ?? (source ? "imported" : "unattributed")}`)}</td>
                          <td>{entity?.code ?? record.entityId}</td>
                          {fields.map(([column]) => (
                            <td key={column}>
                              {(column === "E" && (exportRegister || record.values.E) ||
                                !exportRegister && column === "Q" && record.values.Q) ? (
                                <button
                                  type="button"
                                  className={styles.recordLink}
                                  disabled={busy || stale}
                                  onClick={() => showRecord(record)}
                                >
                                  {record.values[column] || tr("shipment.noInvoice")}
                                </button>
                              ) : (column === "K" ? record.ways.join(" / ") : record.values[column]) || "—"}
                            </td>
                          ))}
                          {exportRegister && <>
                            {shipmentExportFeeKeys.map((key) => (
                              <td key={key}>{numberLabel(sumShipmentValues([record], shipmentExportFeeColumns[key]))}</td>
                            ))}
                            <td>{record.originCountry || "—"}</td>
                            <td>{source ? `${source.file} / ${source.sheet} / ${source.row}` : "—"}</td>
                            <td>{source ? Object.entries(source.evidence).map(([column, value]) => `${column} = ${value}`).join(" / ") || "—" : "—"}</td>
                          </>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.muted}>{tr(exportRegister ? "shipment.empty" : "shipment.courier.empty")}</p>
            )}
            {data.pageCount > 1 && (
              <div className={styles.pagination}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={stale || data.page === 1}
                  onClick={() => setQuery({ filters, page: data.page - 1 })}
                >
                  {tr("shipment.previous")}
                </button>
                <span>
                  {data.page} / {data.pageCount}
                </span>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={stale || data.page === data.pageCount}
                  onClick={() => setQuery({ filters, page: data.page + 1 })}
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

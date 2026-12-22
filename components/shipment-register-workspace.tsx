"use client";

import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, Download, FilePlus2, RefreshCw, RotateCcw } from "lucide-react";
import {
  emptyShipmentFilters,
  type shipmentStatistics,
  shipmentCostKeys,
  shipmentDimensions,
  shipmentGroupMetrics,
  shipmentNumberFormatter,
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
import { LogisticsPagination } from "./logistics-pagination";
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

export default function ShipmentRegisterWorkspace({ register, tabs }: { register: ShipmentRegisterKind; tabs: ReactNode }) {
  const { tr, locale, display } = useI18n();
  const canExport = useContext(ExportAccess);
  const exportRegister = register === "international";
  const countLabel = new Intl.NumberFormat(locale).format;
  const decimalLabel = shipmentNumberFormatter(locale);
  const fields = shipmentRegisterFields(register).filter(([column]) => column !== "E");
  const ledger = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (ledger.current) ledger.current.scrollTop = 0;
  }, [loaded]);

  function jumpTo(column: string) {
    const scroller = ledger.current;
    const target = scroller?.querySelector<HTMLElement>(`th[data-column="${column}"]`);
    const anchor = scroller?.querySelector("thead th");
    if (!scroller || !target || !anchor) return;
    scroller.scrollLeft += target.getBoundingClientRect().left - anchor.getBoundingClientRect().right;
  }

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
      {tr("shipment.queryResults", { count: countLabel(data.statistics.count) })}
    </p>
  ) : null;

  const showRecord = (record: ShipmentRecord) => {
    setCurrent(record);
    setError("");
    setNotice("");
  };

  return (
    <main className={styles.page}>
      {tabs}
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>{tr("shipment.title")}</p>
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
          <section
            aria-label={tr("shipment.summary")}
            aria-busy={loading}
            className={styles.exportMetrics}
          >
            {([
              ["count", "shipment.count"],
              ["chargeableWeight", "shipment.field.AE"],
              ["volume", "shipment.volume"],
            ] as const).map(([key, label]) => (
              <div className={styles.metric} key={key}>
                <span>{tr(label)}</span>
                <strong>{key === "count" ? countLabel(data.statistics.count) : decimalLabel(data.statistics[key])}</strong>
              </div>
            ))}
            {data.statistics.exportTotals ? (["totalRmb", "totalUsd"] as const).map((key) => (
              <div className={styles.feeMetric} key={key}>
                <span>{tr(`shipment.calculated.${key}`)}</span>
                <strong>{decimalLabel(data.statistics.exportTotals?.[key] ?? null)}</strong>
              </div>
            )) : (
              <div className={styles.feeMetric}>
                <span>{tr("shipment.courierTotal")}</span>
                <strong>{decimalLabel(data.statistics.courierTotal)}</strong>
              </div>
            )}
          </section>

          <section className={styles.filterPanel} aria-label={tr("shipment.filters")}>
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
            <div className={styles.filterMeta}>
              {queryStatus}
              <div className={styles.actions}>
                {Object.values(filters).some(Boolean) && (
                  <button type="button" className={styles.recordLink}
                    onClick={() => setQuery({ filters: emptyShipmentFilters, page: 1 })}>
                    <RotateCcw size={14} aria-hidden /> {tr("logistics.clearFilters")}
                  </button>
                )}
                {data.records.length > 0 && (
                  <a className={styles.recordLink} href="#logistics-register-details">
                    <ArrowDown size={14} aria-hidden /> {tr("logistics.viewDetails")}
                  </a>
                )}
              </div>
            </div>
          </section>

          <section className={styles.summaryGrid} aria-label={tr("logistics.breakdown")} aria-busy={loading}>
            {data.statistics.exportGroups ? (
              <ExportBreakdowns groups={data.statistics.exportGroups} />
            ) : (
              <>
                <section className={styles.panel}>
                  <h2>{tr("shipment.field.K")}</h2>
                  <dl className={styles.breakdown}>
                    {data.statistics.ways.map(([way, count]) => (
                      <div key={way}>
                        <dt>{way}</dt>
                        <dd>{countLabel(count)}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className={styles.muted}>{tr("shipment.multipleCount")}</p>
                </section>
                <section className={styles.panel}>
                  <h2>{tr(shipmentRegisterFieldLabel(register, "M"))}</h2>
                  {data.statistics.destinations.length ? (
                    <dl className={`${styles.breakdown} ${styles.destinationList}`}
                      tabIndex={data.statistics.destinations.length > 5 ? 0 : undefined}>
                      {data.statistics.destinations.map(([country, count]) => (
                        <div key={country}>
                          <dt>{country}</dt>
                          <dd>{countLabel(count)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className={styles.muted}>—</p>
                  )}
                </section>
              </>
            )}
            <section className={exportRegister ? `${styles.panel} ${styles.exportCosts}` : styles.panel}>
              <h2>{tr("shipment.costs")}</h2>
              <dl className={styles.breakdown}>
                {shipmentCostKeys(register).map((key) => (
                  <div key={key}>
                    <dt>{tr(`shipment.${key}`)}</dt>
                    <dd>{decimalLabel(data.statistics[key])}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </section>
          <section className={`${styles.panel} ${styles.ledgerPanel}`} id="logistics-register-details" aria-busy={loading}>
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
            {data.records.length > 0 && (
              <div className={styles.jumps} role="group" aria-label={tr("logistics.jumpColumns")}>
                <button type="button" onClick={() => jumpTo("A")}>{tr("shipment.section.identity")}</button>
                <button type="button" onClick={() => jumpTo("J")}>{tr("shipment.section.route")}</button>
                <button type="button" onClick={() => jumpTo("AH")}>{tr("shipment.costs")}</button>
                {exportRegister && <button type="button" onClick={() => jumpTo("totals")}>{tr("shipment.calculated.title")}</button>}
              </div>
            )}
            {data.records.length ? (
              <div
                ref={ledger}
                className={`${styles.tableWrap} ${styles.registerScroll}`}
                tabIndex={0}
                aria-label={tr(registerLabel)}
              >
                <table className={`${styles.table} ${styles.denseRegister}`}>
                  <thead>
                    <tr>
                      <th scope="col">{tr("shipment.field.E")}</th>
                      <th scope="col">{tr("common.actions")}</th>
                      <th scope="col">{tr("logistics.registrationStatus")}</th>
                      <th scope="col">{tr("common.entity")}</th>
                      {fields.map(([column]) => (
                        <th key={column} data-column={column} scope="col">{tr(shipmentRegisterFieldLabel(register, column))}</th>
                      ))}
                      {exportRegister && <>
                        {shipmentExportFeeKeys.map((key, index) => <th key={key} data-column={index === 0 ? "totals" : undefined} scope="col">{tr(`shipment.calculated.${key}`)}</th>)}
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
                      const status = record.registration?.status ?? (source ? "imported" : "unattributed");
                      return (
                        <tr key={record.id}>
                          <td>{(record.values.E || exportRegister) ? (
                            <button type="button" className={styles.recordLink} disabled={busy || stale} onClick={() => showRecord(record)}>
                              {record.values.E || tr("shipment.noInvoice")}
                            </button>
                          ) : "—"}</td>
                          <td><LogisticsRegistrationActions
                            record={record}
                            actor={{ id: data.actorId, edit: !!entity?.edit && data.writable, review: !!entity?.review && data.writable }}
                            disabled={busy || stale}
                            onChange={(input) => void save({ ...input, entityId: record.entityId })}
                          /></td>
                          <td><span className={styles.status} data-status={status}>{tr(`logistics.status.${status}`)}</span></td>
                          <td>{entity?.code ?? record.entityId}</td>
                          {fields.map(([column, , kind]) => (
                            <td key={column} className={kind === "number" ? styles.tabular : undefined}>
                              {(!exportRegister && column === "Q" && record.values.Q) ? (
                                <button
                                  type="button"
                                  className={styles.recordLink}
                                  disabled={busy || stale}
                                  onClick={() => showRecord(record)}
                                >
                                  {record.values[column] || tr("shipment.noInvoice")}
                                </button>
                              ) : kind === "number" ? decimalLabel(record.values[column])
                                : (column === "K" ? record.ways.join(" / ") : record.values[column]) || "—"}
                            </td>
                          ))}
                          {exportRegister && <>
                            {shipmentExportFeeKeys.map((key) => (
                              <td key={key} className={styles.tabular}>{decimalLabel(sumShipmentValues([record], shipmentExportFeeColumns[key]))}</td>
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
            <LogisticsPagination page={data.page} pageCount={data.pageCount} pageSize={data.pageSize}
              count={data.statistics.count} disabled={stale}
              onPageChange={(page) => setQuery({ filters, page })}
            />
          </section>
        </>
      )}
    </main>
  );
}

function ExportBreakdowns({ groups }: {
  groups: NonNullable<WorkspaceData["statistics"]["exportGroups"]>;
}) {
  const { tr, locale } = useI18n();
  const count = new Intl.NumberFormat(locale);
  const decimal = shipmentNumberFormatter(locale);
  return (
    <>
      {shipmentDimensions.map(([key, label]) => (
        <section className={`${styles.panel} ${styles.groupPanel}`} key={key}>
          <div className={styles.groupHeading}>
            <h2>{tr(label)}</h2>
            {groups[key].length > 3 && <span>
              {tr("shipment.groupSize", { count: count.format(groups[key].length) })}
              <ArrowDown size={13} aria-hidden />
            </span>}
          </div>
          <div className={styles.groupList} tabIndex={groups[key].length > 3 ? 0 : undefined}
            role="region" aria-label={tr(label)}>
            {groups[key].map((group) => (
              <div className={styles.groupRow} key={group.name}>
                <div className={styles.groupName}>
                  <strong>{group.name || tr("shipment.unspecified")}</strong>
                  <span>{tr("shipment.groupCount", { count: count.format(group.count) })}</span>
                </div>
                <dl className={styles.groupValues}>
                  {shipmentGroupMetrics.map(([metric, text]) => (
                    <div key={metric}>
                      <dt>{tr(text)}</dt>
                      <dd>{decimal(group[metric])}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            {!groups[key].length && <p className={styles.muted}>—</p>}
          </div>
        </section>
      ))}
      <p className={styles.modeNote}>{tr("shipment.modeNote")}</p>
    </>
  );
}

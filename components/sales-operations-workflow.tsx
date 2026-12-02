"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  FileText,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { pipelineFx } from "@/lib/pipeline";
import { opsWeek, opsWeekNumber } from "@/lib/sales-operations";
import {
  operationsStages,
  type OperationsStage,
  type OperationsWorkflowRecord,
} from "@/lib/sales-operations-workflow-types";
import {
  operationsStageTotals,
  operationsAmountKEUR,
  operationsOrderPeriods,
  operationsSumKEUR,
  type OperationsWorkflowView,
} from "@/lib/sales-operations-workflow";
import { useI18n } from "./i18n-provider";
import { opsCurrencyLabel } from "./sales-operations-register";
import styles from "./commercial.module.css";
import ops from "./sales-operations.module.css";

const summaryStages = operationsStages.filter((stage) => stage !== "orders");
const stageIcons = {
  shipments: Truck,
  invoices: FileText,
  receipts: Wallet,
};
const pageSize = 20;
const scopeMissing = (
  stage: OperationsWorkflowView["stages"][OperationsStage],
) =>
  stage.expected.filter(
    (entity) => !stage.sources.some((source) => source.entity === entity),
  );

export function SalesOperationsWorkflow({
  data,
}: {
  data: OperationsWorkflowView;
}) {
  const { tr, locale } = useI18n();
  const [stage, setStage] = useState<OperationsStage>("orders");
  const thousands = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  });
  const money = (value: number | null) =>
    value === null ? "—" : thousands.format(value);
  const periods = operationsOrderPeriods(data);
  const whole = new Intl.NumberFormat(locale);
  const missingOrderEntities = scopeMissing(data.stages.orders);
  const month = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${data.asOf}T00:00:00Z`));
  const arTotal = operationsSumKEUR(
    data.arBalances?.map(({ kEUR }) => kEUR) ?? [],
  );
  const periodCard = (
    title: string,
    period: typeof periods.ytd,
    Icon: typeof CalendarDays,
  ) => (
    <article className={`${styles.metric} ${ops.metricCard}`}>
      <header className={ops.metricHeading}>
        <span aria-hidden="true">
          <Icon size={17} strokeWidth={1.8} />
        </span>
        <h2>{title}</h2>
      </header>
      <div className={ops.stageFigures}>
        <div className={ops.metricFigures}>
          <div className={ops.metricFigure}>
            <strong>{money(period.kEUR)}</strong>
            <small>kEUR</small>
          </div>
        </div>
        <small>
          {tr("salesOps.periodCount", {
            count: period.hasSource ? whole.format(period.documents) : "—",
          })}
        </small>
      </div>
      <p className={ops.metricCaption}>
        {tr("salesOps.orderCoverage", {
          from: period.from,
          through: period.through,
        })}
        {period.missing > 0 && (
          <>
            <br />
            {tr("salesOps.workflowMissingAmounts", { count: period.missing })}
          </>
        )}
        {missingOrderEntities.length > 0 && (
          <>
            <br />
            {tr("salesOps.workflowMissing", {
              entities: missingOrderEntities.join(" / "),
            })}
          </>
        )}
      </p>
    </article>
  );
  return (
    <>
      <section
        className={`${styles.metrics} ${ops.metricGrid} ${ops.workflowMetrics}`}
        aria-label={tr("salesOps.workflow")}
      >
        {periodCard(
          tr("salesOps.ytdOrders", { year: data.asOf.slice(0, 4) }),
          periods.ytd,
          CalendarRange,
        )}
        {periodCard(
          tr("salesOps.monthOrders", { month }),
          periods.month,
          CalendarDays,
        )}
        {summaryStages.map((key) => {
          const source = data.stages[key];
          const totals = operationsStageTotals(source.records);
          const missing = scopeMissing(source);
          const Icon = stageIcons[key];
          const primaryAmount = key === "receipts" ? arTotal : totals.kEUR;
          return (
            <article
              className={`${styles.metric} ${ops.metricCard} ${stage === key ? ops.currentStage : ""}`}
              key={key}
              data-stage={key}
            >
              <header className={ops.metricHeading}>
                <span aria-hidden="true">
                  <Icon size={17} strokeWidth={1.8} />
                </span>
                <h2>
                  <button
                    className={ops.workflowTab}
                    type="button"
                    aria-pressed={stage === key}
                    onClick={() => setStage(key)}
                  >
                    {tr(`salesOps.workflow.${key}`)}
                  </button>
                </h2>
              </header>
              <div className={ops.stageFigures}>
                <div className={ops.metricFigures}>
                  <div className={ops.metricFigure}>
                    <strong>{money(primaryAmount)}</strong>
                    <small>kEUR</small>
                  </div>
                </div>
                {key !== "receipts" && (
                  <small>
                    {tr(
                      key === "invoices"
                        ? "salesOps.receivableDocumentCount"
                        : "salesOps.documentCount",
                      {
                        count: source.sources.length
                          ? whole.format(totals.documents)
                          : "—",
                      },
                    )}
                  </small>
                )}
              </div>
              {key !== "receipts" && (
                <p className={ops.metricCaption}>
                  {missing.length
                    ? tr("salesOps.workflowMissing", {
                        entities: missing.join(" / "),
                      })
                    : !source.expected.length
                      ? tr("salesOps.workflowShipmentsDdcOnly")
                      : totals.missing
                        ? tr(
                            key === "shipments"
                              ? "salesOps.workflowUnvaluedShipments"
                              : "salesOps.workflowMissingAmounts",
                            { count: totals.missing },
                          )
                        : tr(`salesOps.workflowBasis.${key}`)}
                </p>
              )}
            </article>
          );
        })}
      </section>
      <details className={styles.sourceDetails}>
        <summary>{tr("salesOps.currencyBasis")}</summary>
        <p className={styles.sourceBody}>
          {tr("pipeline.incomeBasis", {
            rmb: pipelineFx.RMB,
            usd: pipelineFx.USD,
            hkd: pipelineFx.HKD,
          })}
        </p>
      </details>
      <WorkflowRegister
        key={`${stage}/${data.entities.join("+")}/${data.from}/${data.asOf}`}
        data={data}
        stage={stage}
        onShowOrders={() => setStage("orders")}
      />
    </>
  );
}

function WorkflowRegister({
  data,
  stage,
  onShowOrders,
}: {
  data: OperationsWorkflowView;
  stage: OperationsStage;
  onShowOrders: () => void;
}) {
  const { tr, locale } = useI18n();
  const [week, setWeek] = useState("");
  const [customer, setCustomer] = useState("");
  const [team, setTeam] = useState("");
  const [currency, setCurrency] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [details, setDetails] = useState<OperationsWorkflowRecord[]>();
  const source = data.stages[stage];
  const currencyName = (value: OperationsWorkflowRecord["currency"]) =>
    value ? opsCurrencyLabel[value] : "—";
  const nf = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  });
  const money = (value: number | null) =>
    value === null ? "—" : nf.format(value);
  const matches = source.records.filter(
    (row) =>
      (!week || opsWeek(row.date) === week) &&
      (!customer || row.customer === customer) &&
      (!team || (row.team ?? "__unassigned") === team) &&
      (!currency || (row.currency ?? "__no_amount") === currency) &&
      [
        row.document,
        row.customer,
        row.order ?? "",
        row.originalOrder ?? "",
        row.item ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const count = operationsStageTotals(matches);
  const groups = new Map<string, OperationsWorkflowRecord[]>();
  for (const row of matches) {
    const key = JSON.stringify(
      stage === "shipments"
        ? [row.entity, row.document, row.sourceRow]
        : [row.entity, row.document, row.currency],
    );
    const prior = groups.get(key);
    if (prior) prior.push(row);
    else groups.set(key, [row]);
  }
  const rows = [...groups].sort(
    ([, a], [, b]) =>
      b[0].date.localeCompare(a[0].date) ||
      a[0].document.localeCompare(b[0].document),
  );
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const weeks = [...new Set(source.records.map((row) => opsWeek(row.date)))]
    .sort()
    .reverse();
  const customers = [
    ...new Set(source.records.map((row) => row.customer)),
  ].sort((a, b) => a.localeCompare(b, locale));
  const teams = [
    ...new Set(source.records.map((row) => row.team ?? "__unassigned")),
  ].sort();
  const currencies = [...new Set(source.records.map((row) => row.currency))];
  const missing = scopeMissing(source);
  const select = (
    label: string,
    value: string,
    update: (value: string) => void,
    options: [string, string][],
    all: string,
  ) => (
    <label className={ops.field}>
      {label}
      <select
        value={value}
        onChange={(event) => {
          update(event.target.value);
          setPage(0);
        }}
      >
        <option value="">{all}</option>
        {options.map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section
      className={styles.panel}
      aria-label={tr(`salesOps.workflow.${stage}`)}
    >
      <div className={styles.sectionHeading}>
        <h2>{tr(`salesOps.workflow.${stage}`)}</h2>
        <div className={styles.statusControls}>
          <span className={styles.status}>
            {data.from} – {data.asOf}
          </span>
          {stage !== "orders" && (
            <button className="apac-button" type="button" onClick={onShowOrders}>
              {tr("salesOps.orders")}
            </button>
          )}
        </div>
      </div>
      <p className={styles.note}>{tr(`salesOps.workflowBasis.${stage}`)}</p>
      {missing.length > 0 && (
        <p className={ops.valuationNote}>
          {tr("salesOps.workflowMissing", { entities: missing.join(" / ") })}
        </p>
      )}
      {source.sources.length > 0 && (
        <>
          <div className={ops.registerControls}>
            {select(
              tr("salesOps.byWeek"),
              week,
              setWeek,
              weeks.map((start) => [
                start,
                `W${opsWeekNumber(start)} · ${start}`,
              ]),
              tr("salesOps.allWeeks"),
            )}
            {select(
              tr("common.customer"),
              customer,
              setCustomer,
              customers.map((name) => [name, name]),
              tr("salesOps.allCustomers"),
            )}
            {teams.some((name) => name !== "__unassigned") &&
              select(
                tr("team.label"),
                team,
                setTeam,
                teams.map((name) => [
                  name,
                  name === "__unassigned" ? tr("team.unassigned") : name,
                ]),
                tr("team.all"),
              )}
            {currencies.length > 1 &&
              select(
                tr("salesOps.sourceCurrency"),
                currency,
                setCurrency,
                currencies.map((code) => [
                  code ?? "__no_amount",
                  code
                    ? opsCurrencyLabel[code]
                    : tr("salesOps.workflowNoAmount"),
                ]),
                tr("salesOps.allOriginalCurrencies"),
              )}
            <label className={ops.search}>
              <input
                type="search"
                aria-label={tr("salesOps.findDocument")}
                placeholder={tr("salesOps.findDocument")}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
            </label>
          </div>
          <p className={styles.note}>
            {tr("salesOps.workflowFiltered", { count: count.documents })}{" "}
            {count.kEUR !== null && `· ${money(count.kEUR)} kEUR`}
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {(
                    [
                      stage === "invoices"
                        ? "salesOps.receivableDocumentNumber"
                        : "salesOps.document",
                      "common.entity",
                      stage === "invoices"
                        ? "salesOps.invoiceDate"
                        : "salesOps.date",
                      "common.customer",
                      ...(stage === "shipments"
                        ? ([
                            "salesOps.order",
                            "salesOps.quantity",
                            "salesOps.originalOrder",
                          ] as const)
                        : []),
                      "salesOps.sourceCurrency",
                      "salesOps.workflowAmount",
                    ] as const
                  ).map((key) => (
                    <th scope="col" key={key}>
                      {tr(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice(page * pageSize, (page + 1) * pageSize)
                  .map(([key, entries]) => {
                    const row = entries[0];
                    const amount = operationsStageTotals(entries).kEUR;
                    return (
                      <tr key={key}>
                        <th scope="row">
                          {stage === "orders" || stage === "shipments" ? (
                            <button
                              type="button"
                              className={ops.orderButton}
                              onClick={() => setDetails(entries)}
                            >
                              {row.document}
                            </button>
                          ) : (
                            row.document
                          )}
                        </th>
                        <td>{row.entity}</td>
                        <td>{row.date}</td>
                        <td>{row.customer}</td>
                        {stage === "shipments" && (
                          <>
                            <td>{row.order}</td>
                            <td>{row.quantity}</td>
                            <td>{row.originalOrder ?? "—"}</td>
                          </>
                        )}
                        <td>{currencyName(row.currency)}</td>
                        <td>{money(amount)}</td>
                      </tr>
                    );
                  })}
                {rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={stage === "shipments" ? 9 : 6}
                      className={styles.empty}
                    >
                      {tr("salesOps.noDocuments")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className={ops.pagination}>
            <span role="status">
              {tr("salesOps.documentPage", {
                count: rows.length,
                current: page + 1,
                total: totalPages,
              })}
            </span>
            {totalPages > 1 && (
              <>
                <button
                  type="button"
                  className="apac-button"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  {tr("salesOps.previous")}
                </button>
                <button
                  type="button"
                  className="apac-button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  {tr("salesOps.next")}
                </button>
              </>
            )}
          </div>
          <details className={ops.sources}>
            <summary>{tr("salesOps.sources")}</summary>
            <ul>
              {source.sources.map((entry) => (
                <li key={`${entry.entity}/${entry.file}`}>
                  {entry.entity} · {entry.file} · {entry.sheet}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {details && (
        <WorkflowDetail
          rows={details}
          onClose={() => setDetails(undefined)}
          money={money}
          currencyName={currencyName}
        />
      )}
    </section>
  );
}

function WorkflowDetail({
  rows,
  onClose,
  money,
  currencyName,
}: {
  rows: OperationsWorkflowRecord[];
  onClose: () => void;
  money: (amount: number | null) => string;
  currencyName: (code: OperationsWorkflowRecord["currency"]) => string;
}) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={ops.dialog}
      aria-labelledby={title}
      onClose={onClose}
    >
      <header className={ops.dialogHeader}>
        <div>
          <h2 id={title}>{rows[0].document}</h2>
          <p>
            {rows[0].entity} · {rows[0].date} · {rows[0].customer}
          </p>
        </div>
        <button
          type="button"
          className="apac-button"
          aria-label={tr("snapshot.close")}
          onClick={() => ref.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              {(
                [
                  "salesOps.item",
                  "team.label",
                  "salesOps.quantity",
                  "salesOps.sourceCurrency",
                  "salesOps.workflowAmount",
                  "salesOps.sourceRow",
                ] as const
              ).map((key) => (
                <th key={key} scope="col">
                  {tr(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.sourceRow}>
                <th scope="row">{row.item || "—"}</th>
                <td>{row.team ?? tr("team.unassigned")}</td>
                <td>{row.quantity ?? "—"}</td>
                <td>{currencyName(row.currency)}</td>
                <td>{money(operationsAmountKEUR(row.amount, row.currency))}</td>
                <td>{row.sourceRow}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  );
}

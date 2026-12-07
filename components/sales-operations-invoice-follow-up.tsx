"use client";

import { useId } from "react";
import type { OperationsInvoiceFollowUp } from "@/lib/sales-operations-invoice-follow-up";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";
import ops from "./sales-operations.module.css";

export function SalesOperationsInvoiceFollowUp({
  data,
}: {
  data: OperationsInvoiceFollowUp;
}) {
  const { tr, locale } = useI18n();
  const title = useId();
  const invoiceTable = useId();
  const shippingTable = useId();
  const amount = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  const date = new Date(`${data.period}-01T00:00:00Z`);
  const period = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
  const month = new Intl.DateTimeFormat(locale, {
    month: locale === "zh-CN" ? "numeric" : "long",
    timeZone: "UTC",
  }).format(date);
  const invoiceAmounts = (
    row: OperationsInvoiceFollowUp["invoices"]["total"],
  ) => (
    <>
      <td>{amount.format(row.forecast)}</td>
      <td>{amount.format(row.approved)}</td>
      <td>{amount.format(row.pending)}</td>
      <td>{row.attainment === null ? "—" : percent.format(row.attainment)}</td>
      <td className={row.gap < 0 ? ops.negativeGap : undefined}>
        {amount.format(row.gap)}
      </td>
    </>
  );
  const shippingAmounts = (
    row: OperationsInvoiceFollowUp["shippedToInvoice"]["total"],
  ) => (
    <>
      <td>{amount.format(row.ddcCost)}</td>
      <td>{amount.format(row.dehkCustoms)}</td>
    </>
  );

  return (
    <section
      className={`${styles.panel} ${ops.invoiceFollowUp}`}
      aria-labelledby={title}
    >
      <header className={styles.sectionHeading}>
        <div>
          <h2 id={title}>{tr("salesOps.invoiceFollowUp.title")}</h2>
          <p className={styles.note}>
            {[
              period,
              data.reportWeek !== null
                ? tr("salesOps.invoiceFollowUp.sourceWeek", {
                    week: data.reportWeek,
                  })
                : null,
              data.unit,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </header>
      <div>
        <h3 id={invoiceTable}>
          {tr("salesOps.invoiceFollowUp.invoicing", { month })}
        </h3>
        <div
          className={styles.tableWrap}
          role="region"
          tabIndex={0}
          aria-labelledby={invoiceTable}
        >
          <table className={styles.table} aria-labelledby={invoiceTable}>
            <thead>
              <tr>
                {(
                  [
                    "team.label",
                    "salesOps.invoiceFollowUp.forecast",
                    "salesOps.invoiceFollowUp.approved",
                    "salesOps.invoiceFollowUp.pending",
                    "salesOps.invoiceFollowUp.attainment",
                    "salesOps.invoiceFollowUp.gap",
                  ] as const
                ).map((key) => (
                  <th scope="col" key={key}>
                    {tr(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.invoices.rows.map((row) => (
                <tr key={row.team}>
                  <th scope="row">{row.team}</th>
                  {invoiceAmounts(row)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{tr("salesOps.invoiceFollowUp.total")}</th>
                {invoiceAmounts(data.invoices.total)}
              </tr>
            </tfoot>
          </table>
        </div>
        <p className={styles.note}>
          {tr("salesOps.invoiceFollowUp.invoiceBasis")}
        </p>
      </div>
      <div className={ops.shippedFollowUp}>
        <h3 id={shippingTable}>{tr("salesOps.invoiceFollowUp.shipped")}</h3>
        <div
          className={styles.tableWrap}
          role="region"
          tabIndex={0}
          aria-labelledby={shippingTable}
        >
          <table className={styles.table} aria-labelledby={shippingTable}>
            <thead>
              <tr>
                {(
                  [
                    "team.label",
                    "salesOps.invoiceFollowUp.ddcCost",
                    "salesOps.invoiceFollowUp.dehkCustoms",
                  ] as const
                ).map((key) => (
                  <th scope="col" key={key}>
                    {tr(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.shippedToInvoice.rows.map((row) => (
                <tr key={row.team}>
                  <th scope="row">{row.team}</th>
                  {shippingAmounts(row)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{tr("salesOps.invoiceFollowUp.total")}</th>
                {shippingAmounts(data.shippedToInvoice.total)}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <details className={styles.sourceDetails}>
        <summary>{tr("common.source")}</summary>
        <div className={styles.sourceBody}>
          <p>{data.source.file}</p>
          <p>
            {data.invoices.source.sheet}!{data.invoices.source.range} ·{" "}
            {data.shippedToInvoice.source.sheet}!
            {data.shippedToInvoice.source.range}
          </p>
          <p>
            {tr("salesOps.invoiceFollowUp.activity", {
              from: data.invoiceActivity.start,
              through: data.invoiceActivity.end,
            })}
          </p>
        </div>
      </details>
    </section>
  );
}

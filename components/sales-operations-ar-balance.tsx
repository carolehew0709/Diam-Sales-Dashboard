"use client";

import { Wallet } from "lucide-react";
import {
  operationsArPeriods,
  type OperationsArBalances,
} from "@/lib/sales-operations-workflow";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";
import ops from "./sales-operations.module.css";

export function SalesOperationsArBalanceCards({
  balances,
  through,
}: {
  balances: OperationsArBalances | undefined;
  through: string;
}) {
  const { tr, locale } = useI18n();
  if (!balances || !Object.keys(balances).length) return null;

  const { ytd, month } = operationsArPeriods(balances, through);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month.month}-01T00:00:00Z`));
  const cards = [
    {
      range: "ytd",
      title: tr("salesOps.ytdArBalance", { year: through.slice(0, 4) }),
      from: through.slice(0, 4) + "-01-01",
      ...ytd,
    },
    {
      range: "month",
      title: tr("salesOps.monthArBalance", { month: monthLabel }),
      from: month.month + "-01",
      ...month,
    },
  ];
  return cards.map(({ range, title, from, kEUR, rows }) => (
    <article
      key={range}
      className={`${styles.metric} ${ops.metricCard} ${ops.arBalanceCard}`}
      data-stage="ar"
      data-period={range}
    >
      <header className={ops.metricHeading}>
        <span aria-hidden="true">
          <Wallet size={17} strokeWidth={1.8} />
        </span>
        <h2>{title}</h2>
      </header>
      <div className={ops.metricFigures}>
        <div className={ops.metricFigure}>
          <strong>{kEUR === null ? "—" : number.format(kEUR)}</strong>
          <small>kEUR</small>
        </div>
      </div>
      <p className={`${ops.metricCaption} ${ops.arSnapshots}`}>
        <span>
          {tr(
            range === "month" && month.fallback
              ? "salesOps.arPreviousMonth"
              : "salesOps.arSnapshotBasis",
          )}
        </span>
        {rows.map(({ entity, snapshot }) => (
          <span key={entity}>
            {entity} · {snapshot ? from + " – " + snapshot.date : tr("salesOps.arUnavailable")}
          </span>
        ))}
      </p>
    </article>
  ));
}

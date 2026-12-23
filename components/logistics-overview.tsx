"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { LogisticsOverview, LogisticsScope } from "@/lib/logistics-overview";
import { shipmentNumberFormatter } from "@/lib/shipment-register";
import { pagePath } from "@/lib/routes";
import { useI18n } from "./i18n-provider";
import { freightRequest } from "./freight-http";
import layout from "./shipment-register.module.css";
import styles from "./logistics-overview.module.css";

const labels = {
  domestic: "domesticFreight.title", international: "domesticFreight.international",
  "international-courier": "logistics.internationalCourier", "domestic-courier": "logistics.domesticCourier",
} as const;

export default function Overview({ tabs }: { tabs: ReactNode }) {
  const { tr, locale } = useI18n();
  const [data, setData] = useState<LogisticsOverview>();
  const [year, setYear] = useState("");
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    freightRequest<LogisticsOverview>("/api/logistics-statistics/overview", undefined, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  const period = data?.periods.find((item) => item.year === year) ?? data?.periods[0];
  const number = shipmentNumberFormatter(locale);
  const count = new Intl.NumberFormat(locale).format;
  const link = (scope: LogisticsScope, periodYear: string, stage = "") =>
    pagePath(locale, "logistics-statistics") + "?" + new URLSearchParams({ scope, year: periodYear, stage, details: "1" });
  return (
    <main className={layout.page} aria-busy={loading}>
      {tabs}
      <header className={layout.heading}>
        <div><span className={layout.eyebrow}>{tr("shipment.title")}</span>
          <h1>{tr("logistics.overview")}</h1>
          <p>{tr("logistics.reportedNote")}</p>
        </div>
        <div className={`${layout.actions} ${styles.controls}`}>
          <label className={layout.field}>{tr("domesticFreight.year")}
            <select value={period?.year ?? ""} onChange={(event) => setYear(event.target.value)}>
              {data?.periods.map((item) => <option value={item.year} key={item.year}>{item.year || tr("logistics.allYears")}</option>)}
            </select>
          </label>
          <button type="button" disabled={loading} className={layout.secondary} onClick={() => setReload(reload + 1)}>
            <RefreshCw size={15} />{tr("freight.refresh")}
          </button>
        </div>
      </header>
      {loading && <span role="status" className={layout.muted}>{tr("shipment.queryPending")}</span>}
      {failed && <p className={layout.error} role="alert">{tr("logistics.overviewError")}</p>}
      {period && data && <>
        <div className={styles.cards}>
          {(["total", "domestic", "international"] as const).map((key) => {
            const amounts = period[key];
            return <section className={layout.panel} key={key}>
              <h2>{tr(`logistics.overview.${key}`)}</h2>
              <strong><small>RMB</small> {number(amounts.rmb)}</strong>
              {key !== "domestic" && <strong><small>USD</small> {number(amounts.usd)}</strong>}
              <span>{tr("domesticFreight.count", { count: count(amounts.count) })}</span>
            </section>;
          })}
        </div>
        <section className={layout.panel}>
          <h2>{tr(data.review ? "logistics.workQueue" : "logistics.myEntries")}</h2>
          {period.tasks.length ? <div className={styles.tasks}>
            {period.tasks.map((task) => (
              <Link key={[task.scope,task.year,task.stage].join(":")} href={link(task.scope,task.year,task.stage)}>
                <span>{task.year} {tr(labels[task.scope])}</span>
                <b>{tr(`logistics.status.${task.stage}`)} · {count(task.count)}</b>
                <ArrowUpRight size={16} aria-hidden />
              </Link>
            ))}
          </div> : <p className={layout.muted}>{tr("logistics.noTasks")}</p>}
        </section>
        <section className={layout.panel}>
          <h2>{tr("logistics.sectionOverview")}</h2>
          <div className={layout.tableWrap} tabIndex={0}>
            <table className={`${layout.table} ${styles.overviewTable}`}>
              <thead><tr>
                <th>{tr("shipment.title")}</th><th>{tr("logistics.recordCount")}</th>
                <th>{tr("shipment.groupVolume")}</th><th>{tr("shipment.field.AE")}</th>
                <th>{tr("shipment.groupRmb")}</th><th>{tr("shipment.groupUsd")}</th>
              </tr></thead>
              <tbody>{period.sections.map((section) => (
                <tr key={section.scope}>
                  <th scope="row"><Link className={layout.recordLink} href={link(section.scope,period.year)}>
                    {tr(labels[section.scope])} <ArrowUpRight size={14} aria-hidden />
                  </Link></th>
                  <td>{count(section.count)}</td><td>{number(section.volume)}</td><td>{number(section.weight)}</td>
                  <td>{number(section.rmb)}</td><td>{number(section.usd)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className={layout.muted}>{tr("logistics.overviewBasis")} {data.undated > 0 && tr("logistics.undated", { count: count(data.undated) })}</p>
        </section>
      </>}
    </main>
  );
}

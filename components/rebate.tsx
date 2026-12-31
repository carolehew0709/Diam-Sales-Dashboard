"use client";
import { operationsThousands } from "@/lib/operations-analysis";
import { useRef, useEffect, useState, type ReactNode } from "react";
import {
  customerRateRanking,
  breakdown,
  rebateMonths,
  rebateStats,
  ratio,
  type RebateSource,
  type Dimension,
} from "@/lib/rebate";
import type { MessageKey } from "@/lib/i18n";
import { GraphicCard, SalesChartPresentation } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { useI18n } from "./i18n-provider";
import common from "./commercial.module.css";
import layout from "./operations-analysis.module.css";
import css from "./rebate.module.css";

const tabs = ["overview", "customers", "monthly"] as const;
type Tab = (typeof tabs)[number];
type Groups = ReturnType<typeof breakdown>;
export function Rebate() {
  const { locale, tr } = useI18n();
  const [source, setSource] = useState<RebateSource>();
  const [message, setMessage] = useState<MessageKey>("ar.loadingShort");
  const [tab, setTab] = useState<Tab>("overview");
  const [entity, setEntity] = useState("");
  const [team, setTeam] = useState("");
  const [month, setMonth] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sales-operations/analysis?section=rebate", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          setMessage(
            res.status === 403 ? "common.noAccess" : "salesOps.loadError",
          );
          return;
        }
        const { data } = await res.json();
        if (data?.rows.length) setSource(data);
        else
          setMessage(
            data ? "opsAnalysis.empty" : "salesOps.moduleSourcePending",
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("salesOps.loadError");
      });
    return () => controller.abort();
  }, []);
  function openMonth(label: string) {
    setMonth(Number(label));
    setTab("monthly");
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  const otherDialog = useRef<HTMLDialogElement>(null);
  const heading = tr("salesOps.section.rebate");
  if (!source)
    return (
      <div className={common.workspace}>
        <h1>{heading}</h1>
        <p role="status">{tr(message)}</p>
      </div>
    );
  const { rows, year, file } = source;
  const entities = [...new Set(rows.map((r) => r.entity))].sort();
  const within = rows.filter((r) => !entity || r.entity === entity);
  const teams = [...new Set(within.map((r) => r.team))].sort();
  const all = within.filter((r) => !team || r.team === team);
  const months = rebateMonths(all);
  const selected =
    months.find((m) => Number(m.label) === month) ?? months[months.length - 1];
  const previous = months.find(
    (m) => Number(m.label) === Number(selected.label) - 1,
  );
  const monthly = tab === "monthly";
  const active = monthly
    ? all.filter((r) => String(r.month) === selected.label)
    : all;
  const total = rebateStats(active);
  const ranking = customerRateRanking(active, tr("rebate.otherWeighted"));
  const annual = rebateStats(all);
  type Key<T> = T extends `rebate.${infer K}` ? K : never;
  const t = (key: Key<MessageKey>) => tr(`rebate.${key}`);
  const monthLabel = (n: string) =>
    new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(
      Date.UTC(year, Number(n) - 1),
    );
  const period =
    year +
    " · " +
    (monthly
      ? monthLabel(selected.label)
      : months.length === 1
        ? monthLabel(months[0].label)
        : monthLabel(months[0].label) +
          " – " +
          monthLabel(months[months.length - 1].label));
  const context = [period, entity || entities.join(" + "), team, "kEUR"]
    .filter(Boolean)
    .join(" · ");
  const warning = total.missing
    ? tr("rebate.warn", { count: total.missing })
    : "";
  const fmt = (v: number | null, digits = 2) =>
    v === null
      ? "—"
      : v.toLocaleString(locale, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        });
  const money = (v: number | null) => fmt(operationsThousands(v));
  const percent = (v: number | null) => (v === null ? "—" : fmt(100 * v) + "%");
  const rate = (v: number | null) => (
    <span
      className={
        v === null ? "" : v >= 0.045 ? css.high : v <= 0.02 ? css.low : ""
      }
    >
      {percent(v)}
    </span>
  );
  const groupLabel = (key: Dimension) =>
    ({
      month: tr("common.month"),
      team: tr("team.label"),
      group: t("group"),
      brand: tr("opsAnalysis.brand"),
      customer: tr("common.customer"),
      entity: tr("common.entity"),
    })[key];
  const byTeam = breakdown(active, "team"),
    groups = breakdown(active, "group"),
    brands = breakdown(active, "brand"),
    customers = breakdown(active, "customer");
  const metric = (label: string, value: string, sub?: string) => (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{sub}</small>
    </div>
  );
  function table(labels: string[], body: ReactNode[][]) {
    return (
      <div className={layout.scroll}>
        <table>
          <thead>
            <tr>
              {labels.map((name, i) => (
                <th key={i}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!body.length && <p>{tr("opsAnalysis.empty")}</p>}
      </div>
    );
  }
  function list(key: Dimension, items: Groups) {
    const search = tab === "customers" ? query.trim().toLowerCase() : "";
    const visible = items.filter((r) =>
      [r.label, r.brand, r.groups].join(" ").toLowerCase().includes(search),
    );
    return (
      <article>
        <h3>{key === "brand" ? t("byBrand") : groupLabel(key)}</h3>
        {table(
          [
            t("rank"),
            groupLabel(key),
            ...(["customer", "brand"].includes(key) ? [t("group")] : []),
            ...(key === "customer" ? [groupLabel("brand")] : []),
            t("sales") + " (kEUR)",
            t("value") + " (kEUR)",
            t("rate"),
            t("share"),
            t("salesShare"),
          ],
          visible.map((r) => [
            items.indexOf(r) + 1,
            r.label,
            ...(["customer", "brand"].includes(key) ? [r.groups] : []),
            ...(key === "customer" ? [r.brand] : []),
            money(r.sales),
            <b key="v">{money(r.value)}</b>,
            rate(r.rate),
            percent(ratio(r.value, total.value)),
            percent(ratio(r.sales, total.sales)),
          ]),
        )}
      </article>
    );
  }
  function chart(
    title: string,
    key: Dimension,
    items: Groups,
    measure: "value" | "share" | "rate",
    color = "#b6863d",
  ) {
    const vertical = key === "month";
    const score = (r: Groups[number]) =>
      measure === "share" ? ratio(r.value, total.value) : r[measure];
    const max = Math.max(
      0.000001,
      ...items.map((r) => Math.abs(score(r) ?? 0)),
    );
    const label = (r: Groups[number]) =>
      vertical ? monthLabel(r.label) : r.label;
    const width = vertical ? 660 : 620;
    const step = width / items.length;
    return (
      <GraphicCard
        title={title}
        context={context}
        note={[file, warning].filter(Boolean).join(" · ")}
        width={width}
        height={vertical ? 350 : Math.max(95, items.length * 35 + 10)}
        exportTable={{
          columns: [
            { label: groupLabel(key) },
            { label: t("sales") + " (kEUR)" },
            { label: t("value") + " (kEUR)" },
            { label: t("rate"), format: "0.00%" },
            { label: t("share"), format: "0.00%" },
          ],
          rows: items.map((r) => [
            label(r),
            operationsThousands(r.sales),
            operationsThousands(r.value),
            r.rate,
            ratio(r.value, total.value),
          ]),
        }}
      >
        {items.map((r, i) => {
          const amount = score(r);
          const size = Math.abs(amount ?? 0) / max;
          const text = measure === "value" ? money(amount) : percent(amount);
          const y = i * 35 + 6;
          const x = step * (i + 0.5);
          return (
            <ChartMark
              key={r === ranking.other ? "other" : "group:" + r.label}
              color={color}
              data={{
                title: label(r),
                rows: [
                  { label: t("sales"), value: money(r.sales) + " kEUR" },
                  { label: t("value"), value: money(r.value) + " kEUR" },
                  { label: t("rate"), value: percent(r.rate) },
                  {
                    label: t("share"),
                    value: percent(ratio(r.value, total.value)),
                  },
                ],
              }}
              onActivate={
                vertical
                  ? () => openMonth(r.label)
                  : r === ranking.other
                    ? () => otherDialog.current?.showModal()
                    : undefined
              }
              pressed={vertical ? false : undefined}
              hit={
                <rect
                  x={vertical ? step * i : 0}
                  y={vertical ? 0 : y}
                  width={vertical ? step : width}
                  height={vertical ? 350 : 34}
                  fill="transparent"
                />
              }
            >
              {vertical ? (
                <g textAnchor="middle" fontSize="15">
                  <rect
                    x={x - Math.min(11, step * 0.22)}
                    y={300 - size * 255}
                    width={Math.min(22, step * 0.44)}
                    height={size * 255}
                    rx="5"
                    fill={color}
                  />
                  <text x={x} y={290 - size * 255} fontWeight="600">
                    {text}
                  </text>
                  <text x={x} y={325}>
                    {label(r)}
                  </text>
                </g>
              ) : (
                <g fontSize="14">
                  <text x="0" y={y + 19}>
                    {r === ranking.other
                      ? r.label + "  ↗"
                      : r.label.length > 27
                        ? r.label.slice(0, 26) + "…"
                        : r.label}
                  </text>
                  <rect
                    x="222"
                    y={y + 9}
                    width="300"
                    height="11"
                    rx="5"
                    fill="#f2ece1"
                  />
                  <rect
                    x="222"
                    y={y + 9}
                    width={300 * size}
                    height="11"
                    rx="5"
                    fill={color}
                  />
                  <text x="615" y={y + 19} textAnchor="end" fontWeight="600">
                    {text}
                  </text>
                </g>
              )}
            </ChartMark>
          );
        })}
      </GraphicCard>
    );
  }
  function matrix(key: Dimension) {
    const values = months.map(
      (m) =>
        new Map(
          breakdown(
            all.filter((r) => String(r.month) === m.label),
            key,
          ).map((r) => [r.label, r.value]),
        ),
    );
    return (
      <details key={key}>
        <summary>
          {groupLabel(key)} · {t("matrix")}
        </summary>
        {table(
          [
            groupLabel(key),
            ...months.map((m) => monthLabel(m.label)),
            tr("graphics.total"),
          ],
          breakdown(all, key).map((r) => [
            r.label,
            ...values.map((v) => money(v.get(r.label) ?? null)),
            money(r.value),
          ]),
        )}
      </details>
    );
  }
  const peak = [...months].sort((a, b) => b.value - a.value)[0];
  const highest = months
    .filter((m) => m.rate !== null)
    .sort((a, b) => b.rate! - a.rate!)[0];
  const topShare = (items: Groups, n: number) =>
    percent(
      ratio(
        items.slice(0, n).reduce((s, r) => s + r.value, 0),
        total.value,
      ),
    );
  return (
    <SalesChartPresentation.Provider value>
      <div className={common.workspace}>
        <dialog
          onClick={(e) => {
            if (e.currentTarget === e.target) e.currentTarget.close();
          }}
          className={css.others}
          ref={otherDialog}
          aria-label={t("rates") + " · " + tr("opsAnalysis.others")}
        >
          <form method="dialog">
            <button className="apac-button">{tr("mix.close")}</button>
          </form>
          <h2>
            {tr("rebate.otherWeighted")} · {ranking.rest.length}
          </h2>
          <p>{context}</p>
          <p>{tr("rebate.weightedRule")}</p>
          {list("customer", ranking.rest)}
        </dialog>
        <header className={common.header}>
          <div>
            <h1>{heading}</h1>
            <p>{context}</p>
          </div>
          <div className={layout.filters}>
            <label>
              {groupLabel("entity")}
              <select
                value={entity}
                onChange={(e) => {
                  setEntity(e.target.value);
                  setTeam("");
                }}
              >
                <option value="">{t("all")}</option>
                {entities.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              {groupLabel("team")}
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">{t("all")}</option>
                {teams.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {monthly && (
              <label>
                {groupLabel("month")}
                <select
                  value={selected.label}
                  onChange={(e) => setMonth(Number(e.target.value))}
                >
                  {months.map((m) => (
                    <option key={m.label} value={m.label}>
                      {monthLabel(m.label)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>
        <nav aria-label={heading} className={css.tabs}>
          {tabs.map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={tab === k}
              onClick={() => setTab(k)}
            >
              {t(k)}
            </button>
          ))}
        </nav>
        <div className={layout.report}>
          <div className={layout.cards}>
            {metric(t("value"), money(total.value), "kEUR")}
            {metric(t("sales"), money(total.sales), "kEUR")}
            {metric(t("rate"), percent(total.rate))}
            {monthly ? (
              <>
                {metric(
                  t("mom"),
                  percent(selected.change),
                  t("compare") + " · " + money(previous?.value ?? null),
                )}
                {metric(t("salesMom"), percent(selected.salesChange))}
              </>
            ) : (
              <>
                {metric(t("coverage"), fmt(months.length, 0))}
                {metric(t("count"), fmt(total.customers, 0))}
              </>
            )}
          </div>
          {warning && <p className="apac-notice">{warning}</p>}
          {tab === "overview" && (
            <div className={css.insights}>
              {breakdown(all, "entity").map((e) => (
                <span key={e.label}>
                  {e.label} · {t("share")}{" "}
                  <b>{percent(ratio(e.value, total.value))}</b>
                </span>
              ))}
              <span>
                {t("peak")}{" "}
                <b>
                  {monthLabel(peak.label)} · {money(peak.value)} kEUR
                </b>
              </span>
              {highest && (
                <span>
                  {t("highest")}{" "}
                  <b>
                    {monthLabel(highest.label)} · {percent(highest.rate)}
                  </b>
                </span>
              )}
              <span>
                {t("leader")} <b>{topShare(byTeam, 2)}</b>
              </span>
              <span>
                {t("concentration")} <b>{topShare(brands, 10)}</b>
              </span>
            </div>
          )}
        </div>

        {tab !== "customers" && (
          <div className={css.charts}>
            {tab === "overview" && chart(t("trend"), "month", months, "value")}
            {tab === "overview" && (
              <>
                {chart(
                  t("rates"),
                  "customer",
                  ranking.visible,
                  "rate",
                  "#52748b",
                )}
              </>
            )}
            {chart(
              t(monthly ? "monthTeam" : "teamChart"),
              "team",
              byTeam,
              monthly ? "value" : "share",
            )}
            {chart(
              t(monthly ? "monthGroup" : "groupChart"),
              "group",
              groups,
              "share",
              "#51776e",
            )}
            {tab === "overview" && (
              <>
                {chart(
                  t("brands"),
                  "brand",
                  brands.slice(0, 10),
                  "value",
                  "#52748b",
                )}
                {chart(t("top"), "customer", customers.slice(0, 10), "value")}
              </>
            )}
          </div>
        )}
        <section className={layout.report}>
          {tab === "customers" && (
            <input
              className={css.search}
              type="search"
              aria-label={t("search")}
              placeholder={t("search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {tab !== "overview" && <p>{t("hint")}</p>}
          {monthly && (
            <>
              {list("team", byTeam)}
              {list("group", groups)}
            </>
          )}
          {tab !== "overview" && list("customer", customers)}
          {tab === "customers" && list("brand", brands)}
          {tab !== "customers" && (
            <>
              <h3>{t("summary")}</h3>
              {table(
                [
                  groupLabel("month"),
                  t("sales") + " (kEUR)",
                  t("value") + " (kEUR)",
                  t("rate"),
                  t("mom"),
                  t("salesMom"),
                  t("share"),
                ],
                months.map((m) => [
                  <button
                    key={m.label}
                    className={css.month}
                    aria-pressed={monthly && selected.label === m.label}
                    onClick={() => openMonth(m.label)}
                  >
                    {monthLabel(m.label)}
                  </button>,
                  money(m.sales),
                  money(m.value),
                  rate(m.rate),
                  percent(m.change),
                  percent(m.salesChange),
                  percent(ratio(m.value, annual.value)),
                ]),
              )}
              {(["team", "group", "entity"] as const).map(matrix)}
            </>
          )}
          <footer>
            {tr("common.source")} · {file} · {entity || entities.join(" / ")}
          </footer>
        </section>
      </div>
    </SalesChartPresentation.Provider>
  );
}

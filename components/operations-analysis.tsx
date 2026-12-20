"use client";
import { useState, useEffect, type ReactNode } from "react";
import type { Analysis, Stats } from "@/lib/operations-analysis";
import { isMessageKey, type MessageKey } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import common from "./commercial.module.css";
import css from "./operations-analysis.module.css";

type Section = "goods-on-the-way" | "finished-goods" | "freight";
export function OperationsAnalysis({ section }: { section: Section }) {
  const { tr, locale } = useI18n();
  const [data, setData] = useState<Analysis[]>([]);
  const [team, setTeam] = useState("");
  const [month, setMonth] = useState(0);
  const [status, setStatus] = useState<MessageKey | null>("ar.loadingShort");
  useEffect(() => {
    const controller = new AbortController();
    setStatus("ar.loadingShort");
    fetch(
      "/api/sales-operations/analysis?" +
        new URLSearchParams({ section, team }),
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (response) => {
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setStatus(
            response.status === 403 ? "common.noAccess" : "salesOps.loadError",
          );
          return;
        }
        setData(body.data);
        setStatus(
          body.data.some((a: Analysis) => a.series.length)
            ? null
            : "salesOps.moduleSourcePending",
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("salesOps.loadError");
      });
    return () => controller.abort();
  }, [section, team]);
  const months = [
    ...new Set(data.flatMap((d) => d.series.map((m) => m.month))),
  ].sort((a, b) => b - a);
  const teams = [...new Set(data.flatMap((d) => d.teams))].sort();
  const selected = month || months[0];
  const label = (k: string) => {
    const key = "opsAnalysis." + k;
    return isMessageKey(key) ? tr(key) : k;
  };
  const translate = (v: string) =>
    v === "未分配"
      ? label("unassigned")
      : ["国外运费", "国外快递费", "国内运费", "进口运费"].includes(v)
        ? label(v)
        : v;
  const fmt = (v: number | null | undefined) =>
    v == null ? "—" : v.toLocaleString(locale, { maximumFractionDigits: 2 });
  const pct = (v: number | null | undefined) =>
    v == null ? "—" : fmt(v * 100) + "%";
  const share = (a: number | null, b: number | null) =>
    pct(a != null && b ? a / b : null);
  const mom = (a: number | null, b?: number | null) =>
    a == null || b == null ? "—" : b ? pct(a / b - 1) : a ? label("new") : "—";
  function table(head: string[], rows: ReactNode[][]) {
    return (
      <div className={css.scroll}>
        <table>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, j) => (
              <tr key={j}>
                {r.map((cell, k) => (
                  <td key={k}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className={common.workspace}>
      <header className={common.header}>
        <h1>{tr(`salesOps.section.${section}`)}</h1>
        {months.length > 0 && (
          <div className={css.filters}>
            <label>
              {tr("team.label")}
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">{label("all")}</option>
                {teams.map((t) => (
                  <option value={t} key={t}>
                    {translate(t)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr("common.month")}
              <select
                value={selected}
                onChange={(e) => setMonth(+e.target.value)}
              >
                {months.map((m) => (
                  <option key={m} value={m}>
                    {data[0].year}-{String(m).padStart(2, "0")}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </header>
      {status && <p role="status">{tr(status)}</p>}
      {(!status || status === "ar.loadingShort") &&
        data.map((d) => {
          const stock = d.report === "stock",
            freight = d.report === "freight",
            hk = d.report === "transitDEHK";
          const base = hk ? "EUR" : "RMB",
            currency = freight ? base : "k" + base;
          const amount = (v: number | null) =>
            fmt(v == null ? null : v / (freight ? 1 : 1000));
          const current = d.series.find((m) => m.month === selected);
          const prior = d.series.find((m) => m.month === selected - 1)?.stats;
          const title = freight ? label("cost") : hk ? "DEHK" : "DDC";
          if (!current)
            return (
              <p key={d.report}>
                {title} · {label("empty")}
              </p>
            );
          const s = current.stats;
          const max = Math.max(
            1,
            ...d.series.flatMap((m) => [
              m.stats.value ?? 0,
              m.stats.billed ?? 0,
            ]),
          );
          const metric = (key: string, val: string, note?: string) => (
            <div>
              <span>{label(key)}</span>
              <strong>{val}</strong>
              <small>{note}</small>
            </div>
          );
          const risk = stock ? 180 : 90,
            older = stock ? 365 : 180;
          const rate = (n: number) => ">" + n + " " + label("days");
          const headers = freight
            ? ["records", "cost", "invoice", "gap", "ratio", "average"].map(
                label,
              )
            : [
                ...["amount", "qty", "avg", "age"].map(label),
                rate(risk),
                rate(older),
              ];
          const cells = (a: Stats) =>
            freight
              ? [
                  fmt(a.count),
                  amount(a.value),
                  amount(a.billed),
                  amount(a.delta),
                  pct(a.coverage),
                  fmt(a.unit),
                ]
              : [
                  amount(a.value),
                  fmt(a.quantity),
                  fmt(a.unit),
                  fmt(a.age),
                  share(a.risk, a.value),
                  share(a.older, a.value),
                ];
          const ranked = (
            name: string,
            rows: typeof current.teams,
            total: Stats,
          ) =>
            table(
              [
                name,
                ...headers,
                label("share"),
                label("previous"),
                label("change"),
              ],
              rows.map((r) => [
                translate(r.label),
                ...cells(r.stats),
                share(r.stats.value, total.value),
                amount(r.previous),
                mom(r.stats.value, r.previous),
              ]),
            );
          const flags = [10, 11, 12, 13, 44];
          return (
            <section key={d.report} className={css.report} aria-busy={!!status}>
              <header>
                <h2>
                  {title} · {d.year}-{String(selected).padStart(2, "0")}
                </h2>
                <span>
                  {freight
                    ? label("costUnit")
                    : tr("opsAnalysis.unit", { currency, base })}
                </span>
              </header>
              {s.count === 0 ? (
                <p>{label("empty")}</p>
              ) : (
                <>
                  <div className={css.cards}>
                    {metric(
                      freight ? "cost" : "amount",
                      amount(s.value),
                      label("change") + " " + mom(s.value, prior?.value),
                    )}
                    {freight ? (
                      <>
                        {metric(
                          "invoice",
                          amount(s.billed),
                          label("change") + " " + mom(s.billed, prior?.billed),
                        )}
                        {metric("ratio", pct(s.coverage))}
                        {metric("gap", amount(s.delta))}
                        {metric("records", fmt(s.count))}
                        {metric("average", fmt(s.unit))}
                      </>
                    ) : (
                      <>
                        {metric(
                          "qty",
                          fmt(s.quantity),
                          label("change") +
                            " " +
                            mom(s.quantity, prior?.quantity),
                        )}
                        {metric("avg", fmt(s.unit), base)}
                        {metric(
                          "age",
                          fmt(s.age),
                          stock
                            ? rate(older) + " · " + share(s.older, s.value)
                            : rate(risk) + " · " + share(s.risk, s.value),
                        )}
                        {metric(
                          "risk",
                          share(stock ? s.risk : s.older, s.value),
                          amount(stock ? s.risk : s.older) + " " + currency,
                        )}
                        {metric(
                          stock ? "rows" : hk ? "invoiceCount" : "docs",
                          fmt(stock ? s.count : s.docs),
                          hk
                            ? label("rows") + " " + fmt(s.count)
                            : "SKU · " + fmt(s.skus),
                        )}
                      </>
                    )}
                  </div>
                  {!freight && (
                    <p>
                      {label("note")} · {label("missing")} {s.missing} ·{" "}
                      {label("11")} {s.noQty}
                    </p>
                  )}
                  {team && (
                    <p>
                      {label("full")} · {amount(current.total.value)} {currency}{" "}
                      · {label("teamShare")}{" "}
                      {share(s.value, current.total.value)}
                    </p>
                  )}
                </>
              )}
              <div className={css.split}>
                <article>
                  <h3>
                    {label("trend")} · {currency}
                  </h3>
                  <p>
                    {label("trendHint")}
                    {freight
                      ? " · " + label("cost") + " / " + label("invoice")
                      : ""}
                  </p>
                  <div className={css.bars}>
                    {d.series.map((m) => (
                      <button
                        key={m.month}
                        aria-pressed={selected === m.month}
                        onClick={() => setMonth(m.month)}
                      >
                        <b>
                          {amount(m.stats.value)}
                          {freight && <em>{amount(m.stats.billed)}</em>}
                        </b>
                        <span>
                          <i
                            style={{
                              height: (100 * (m.stats.value ?? 0)) / max + "%",
                            }}
                          />
                          {freight && (
                            <i
                              style={{
                                height:
                                  (100 * (m.stats.billed ?? 0)) / max + "%",
                              }}
                            />
                          )}
                        </span>
                        {String(m.month).padStart(2, "0")}
                      </button>
                    ))}
                  </div>
                </article>
                {!freight && (
                  <article>
                    <h3>{label("aging")}</h3>
                    {table(
                      ["days", "amount", "share"].map(label),
                      current.bands.map((b, i) => [
                        (stock
                          ? ["0–90", "91–180", "181–270", "271–365", ">365"]
                          : [
                              "0–30",
                              "31–60",
                              "61–90",
                              "91–180",
                              "181–365",
                              ">365",
                            ])[i],
                        amount(b.value),
                        share(b.value, s.value),
                      ]),
                    )}
                  </article>
                )}
              </div>
              <details>
                <summary>
                  {label("trend")} · {label("rows")}
                </summary>
                {table(
                  [
                    tr("common.month"),
                    ...headers,
                    label("change"),
                    label("rows"),
                  ],
                  d.series.map((m) => [
                    m.month,
                    ...cells(m.stats),
                    mom(
                      m.stats.value,
                      d.series.find((a) => a.month === m.month - 1)?.stats
                        .value,
                    ),
                    m.stats.count,
                  ]),
                )}
              </details>
              <article>
                <h3>{label("compare")}</h3>
                <p>{label("scope")}</p>
                {ranked(tr("team.label"), current.teams, current.total)}
              </article>
              <article>
                <h3>
                  {label(freight ? "category" : stock ? "brand" : "brandTop")}
                </h3>
                {ranked(
                  label(freight ? "category" : "brand"),
                  stock || freight
                    ? current.brands
                    : current.brands.slice(0, 15),
                  s,
                )}
              </article>
              {freight && (
                <details open>
                  <summary>{label("matrix")}</summary>
                  {table(
                    [label("category"), ...d.teams.map(translate)],
                    current.matrix.map((r) => [
                      translate(r.label),
                      ...r.values.map(amount),
                    ]),
                  )}
                </details>
              )}
              {stock && (
                <>
                  {[current.sku, current.slow].map((list, i) => (
                    <details key={i}>
                      <summary>{label(i ? "slow" : "stock")}</summary>
                      {table(
                        [
                          "SKU",
                          ...[
                            "product",
                            "brand",
                            "amount",
                            "qty",
                            "risk",
                            "share",
                          ].map(label),
                        ],
                        list.map((r) => [
                          r.label,
                          r.name,
                          r.brand,
                          amount(r.stats.value),
                          fmt(r.stats.quantity),
                          amount(r.stats.risk),
                          share(
                            i ? r.stats.risk : r.stats.value,
                            i ? s.risk : s.value,
                          ),
                        ]),
                      )}
                    </details>
                  ))}
                  <details>
                    <summary>{label("quality")}</summary>
                    {table(
                      ["check", "rows", "amount"].map(label),
                      current.checks.map((c, i) => [
                        label(String(flags[i])),
                        c.count,
                        amount(c.value),
                      ]),
                    )}
                    <h3>{label("issues")}</h3>
                    {table(
                      [
                        label("line"),
                        tr("team.label"),
                        "SKU",
                        ...[
                          "brand",
                          "warehouse",
                          "lot",
                          "qty",
                          "amount",
                          "check",
                        ].map(label),
                      ],
                      current.issues.map((r) => [
                        r.line,
                        r.team,
                        r.sku,
                        r.brand,
                        r.warehouse,
                        r.lot,
                        fmt(r.quantity),
                        amount(r.value),
                        r.issue?.map((k) => label(String(k))).join(" · "),
                      ]),
                    )}
                  </details>
                </>
              )}
              <footer>
                {tr("common.source")} · {d.file} / {d.sheet}
              </footer>
            </section>
          );
        })}
    </div>
  );
}

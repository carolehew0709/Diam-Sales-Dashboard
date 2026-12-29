"use client";
import {
  formatStockValue,
  operationsThousands,
} from "@/lib/operations-analysis";
import { useState, useEffect, type ReactNode } from "react";
import { OperationsComparison } from "./operations-comparison";
import { OperationsCharts } from "./operations-charts";
import {
  periodShare,
  type Analysis,
  type Stats,
} from "@/lib/operations-analysis";
import { isMessageKey, type MessageKey } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import common from "./commercial.module.css";
import css from "./operations-analysis.module.css";

type Section = "goods-on-the-way" | "finished-goods" | "freight";
export function OperationsAnalysis({ section }: { section: Section }) {
  const { tr, locale } = useI18n();
  const [combined, setCombined] = useState<(Analysis & { fx: number }) | null>(
    null,
  );
  const [reports, setData] = useState<Analysis[]>([]);
  const [entity, setEntity] = useState("");
  const data = reports.filter((d) => !entity || d.report === entity);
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
        setCombined(body.combined ?? null);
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
  const selected = months.includes(month) ? month : months[0];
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
        {reports.some((d) => d.series.length > 0) && (
          <div className={css.filters}>
            {section === "goods-on-the-way" && (
              <label>
                {tr("common.entity")}
                <select
                  value={entity}
                  onChange={(event) => {
                    const id = event.target.value;
                    const target = reports.find((d) => d.report === id);
                    setEntity(id);
                    if (target && !target.teams.includes(team)) setTeam("");
                    if (
                      target &&
                      !target.series.some((m) => m.month === selected)
                    )
                      setMonth(0);
                  }}
                >
                  <option value="">{tr("filters.allBU")}</option>
                  {reports.map((d) => (
                    <option key={d.report} value={d.report}>
                      {d.report === "transitDDC" ? "DDC" : "DEHK"}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
        (combined && !entity ? [combined, ...data] : data).map((d) => {
          const fx = d === combined ? combined.fx : null;
          const stock = d.report === "stock",
            freight = d.report === "freight",
            hk = d.report === "transitDEHK";
          const currency = hk ? "kEUR" : "kRMB";
          const amount = (v: number | null) =>
            stock
              ? formatStockValue(locale, "amount", operationsThousands(v))
              : fmt(operationsThousands(v));
          const current = d.series.find((m) => m.month === selected);
          const prior = d.series.find((m) => m.month === selected - 1)?.stats;
          const title = fx
            ? "DDC + DEHK · 1 EUR = " + fx + " RMB"
            : freight
              ? label("cost")
              : hk
                ? "DEHK"
                : "DDC";
          if (!current)
            return (
              <p key={fx ? "combined" : d.report}>
                {title} · {label("empty")}
              </p>
            );
          const s = current.stats;
          const metric = (key: string, val: string, note?: string) => (
            <div>
              <span>{label(key)}</span>
              <strong>{val}</strong>
              <small>{note}</small>
            </div>
          );
          const risk = stock ? 180 : 90,
            older = stock ? 360 : 180;
          const rate = (n: number) => ">" + n + " " + label("days");
          const headers = freight
            ? ["records", "cost", "invoice", "gap", "ratio", "average"].map(
                label,
              )
            : [label("amount"), rate(risk), rate(older)];
          const cells = (a: Stats) =>
            freight
              ? [
                  fmt(a.count),
                  amount(a.value),
                  amount(a.billed),
                  amount(a.delta),
                  pct(a.coverage),
                  operationsThousands(a.unit)?.toLocaleString(locale, {
                    maximumFractionDigits: 5,
                  }) ?? "—",
                ]
              : [
                  amount(a.value),
                  share(a.risk, a.value),
                  share(stock ? a.over360 : a.older, a.value),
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
                ...(freight
                  ? [label("previous"), label("change")]
                  : stock
                    ? [label("change")]
                    : []),
              ],
              [
                ...rows.map((r) => [
                  translate(r.label),
                  ...cells(r.stats),
                  share(r.stats.value, total.value),
                  ...(freight ? [amount(r.previous)] : []),
                  ...(freight || stock ? [mom(r.stats.value, r.previous)] : []),
                ]),
                ...(freight
                  ? [
                      [
                        label("grand"),
                        ...cells(total),
                        share(total.value, total.value),
                        amount(prior?.value ?? null),
                        mom(total.value, prior?.value),
                      ],
                    ]
                  : []),
              ],
            );
          const flags = [10, 11, 12, 13, 44];
          return (
            <section
              key={fx ? "combined" : d.report}
              className={css.report}
              data-ux-report=""
              aria-busy={!!status}
            >
              <header>
                <h2>
                  {title} · {d.year}-{String(selected).padStart(2, "0")}
                </h2>
                <span>
                  {freight
                    ? label("costUnit")
                    : tr("opsAnalysis.unit", { currency })}
                </span>
              </header>
              {s.count === 0 ? (
                <p>{label("empty")}</p>
              ) : (
                <>
                  <div className={css.cards}>
                    {freight ? (
                      <>
                        {metric(
                          "cost",
                          amount(s.value),
                          label("periodShare") +
                            " " +
                            pct(periodShare(d, "value", s.value)),
                        )}
                        {metric(
                          "invoice",
                          amount(s.billed),
                          label("periodShare") +
                            " " +
                            pct(periodShare(d, "billed", s.billed)),
                        )}
                        {metric(
                          "ratio",
                          pct(s.coverage),
                          label("invoice") + " ÷ " + label("cost"),
                        )}
                        {metric("gap", amount(s.delta), currency)}
                      </>
                    ) : (
                      <>
                        {metric(
                          stock ? "stockValue" : "transitValue",
                          amount(s.value),
                          currency,
                        )}
                        {metric(
                          "change",
                          mom(s.value, prior?.value),
                          label("priorMonth") +
                            " · " +
                            amount(prior?.value ?? null) +
                            " " +
                            currency,
                        )}
                        {metric(
                          stock ? "over180" : "over90",
                          share(s.risk, s.value),
                          amount(s.risk) + " " + currency,
                        )}
                        {metric(
                          stock ? "over360" : "over180",
                          share(stock ? s.over360 : s.older, s.value),
                          amount(stock ? s.over360 : s.older) + " " + currency,
                        )}
                      </>
                    )}
                  </div>
                  {!freight && (
                    <p>
                      {label("note")} · {label("missing")} {s.missing}
                    </p>
                  )}
                  {d.selectedTeam && (
                    <p>
                      {label("full")} · {amount(current.total.value)} {currency}{" "}
                      · {label("teamShare")}{" "}
                      {share(s.value, current.total.value)}
                    </p>
                  )}
                </>
              )}
              <OperationsCharts
                d={d}
                fx={fx}
                current={current}
                unit={currency}
                label={label}
                translate={translate}
                choose={setMonth}
              />
              {!freight && (
                <details>
                  <summary>{label("trend")}</summary>
                  {table(
                    [tr("common.month"), ...headers, label("change")],
                    d.series.map((m) => [
                      m.month,
                      ...cells(m.stats),
                      mom(
                        m.stats.value,
                        d.series.find((a) => a.month === m.month - 1)?.stats
                          .value,
                      ),
                    ]),
                  )}
                </details>
              )}
              {freight ? (
                <article>
                  <h3>{label("compare")}</h3>
                  <p>
                    {d.selectedTeam
                      ? translate(d.selectedTeam)
                      : label("scope")}
                  </p>
                  {ranked(tr("team.label"), current.teams, s)}
                </article>
              ) : (
                [false, true].map((brand) => (
                  <OperationsComparison
                    key={[brand, selected, d.selectedTeam].join("/")}
                    brand={brand}
                    stock={stock}
                    current={current}
                    unit={currency}
                    translate={translate}
                    context={[
                      title,
                      d.year + "-" + String(selected).padStart(2, "0"),
                      d.selectedTeam ? translate(d.selectedTeam) : label("all"),
                    ].join(" · ")}
                    source={d.file + " · " + d.sheet}
                  >
                    {ranked(
                      brand ? label("brand") : tr("team.label"),
                      brand ? current.brands : current.teams,
                      s,
                    )}
                  </OperationsComparison>
                ))
              )}
              {freight && (
                <details open>
                  <summary>{label("matrix")}</summary>
                  <div className="ux-mobile">
                    {(d.selectedTeam ? [d.selectedTeam] : d.teams).map(
                      (t, i) => (
                        <details key={t}>
                          <summary>
                            {translate(t)} ·{" "}
                            {amount(
                              current.teams.find((r) => r.label === t)?.stats
                                .value ?? null,
                            )}
                          </summary>
                          {table(
                            [label("category"), translate(t)],
                            current.matrix.map((r) => [
                              translate(r.label),
                              amount(r.values[i]),
                            ]),
                          )}
                        </details>
                      ),
                    )}
                    <strong>
                      {label("grand")} · {amount(s.value)}
                    </strong>
                  </div>
                  <div className="ux-matrix">
                    {table(
                      [
                        label("category"),
                        ...(d.selectedTeam
                          ? [translate(d.selectedTeam)]
                          : d.teams.map(translate)),
                        label("grand"),
                      ],
                      [
                        ...current.matrix.map((r) => [
                          translate(r.label),
                          ...r.values.map(amount),
                          amount(
                            current.brands.find((b) => b.label === r.label)
                              ?.stats.value ?? null,
                          ),
                        ]),
                        [
                          label("grand"),
                          ...(d.selectedTeam ? [d.selectedTeam] : d.teams).map(
                            (t) =>
                              amount(
                                current.teams.find((r) => r.label === t)?.stats
                                  .value ?? null,
                              ),
                          ),
                          amount(s.value),
                        ],
                      ],
                    )}
                  </div>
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
                            ...(i === 0 ? ["skuTeam"] : []),
                            "amount",

                            "risk",
                            "share",
                          ].map(label),
                        ],
                        list.map((r) => [
                          r.label,
                          r.name,
                          r.brand,
                          ...(i === 0
                            ? [
                                (r.skuTeams ?? [])
                                  .map((name) =>
                                    name
                                      ? translate(name)
                                      : label("unassigned"),
                                  )
                                  .join(" / ") || "—",
                              ]
                            : []),
                          amount(r.stats.value),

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

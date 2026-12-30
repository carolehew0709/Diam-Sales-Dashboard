"use client";
import { useState, type ReactNode } from "react";
import { operationsThousands, type Analysis } from "@/lib/operations-analysis";
import { ChartMark } from "./chart-interaction";
import { GraphicCard } from "./graphic-card";
import { useI18n } from "./i18n-provider";
import css from "./operations-analysis.module.css";

export function OperationsComparison({
  current,
  stock,
  brand,
  unit,
  context,
  source,
  translate,
  children,
}: {
  current: Analysis["series"][number];
  stock: boolean;
  brand: boolean;
  unit: string;
  context: string;
  source: string;
  translate: (name: string) => string;
  children: ReactNode;
}) {
  const { tr, locale } = useI18n();
  const [page, setPage] = useState(0);
  const rows = brand ? current.brands : current.teams;
  const pages = Math.ceil(rows.length / 10);
  if (!rows.length) return null;
  const index = Math.min(page, pages - 1);
  const dim = tr(brand ? "opsAnalysis.brand" : "team.label");
  const heading = tr(brand ? "opsAnalysis.brand" : "opsAnalysis.compare");
  const metric = tr(
    stock ? "opsAnalysis.stockValue" : "opsAnalysis.transitValue",
  );
  const first = tr(stock ? "opsAnalysis.over180" : "opsAnalysis.over90");
  const second = tr(stock ? "opsAnalysis.over360" : "opsAnalysis.over180");
  const money = new Intl.NumberFormat(locale, {
    minimumFractionDigits: stock ? 1 : 2,
    maximumFractionDigits: stock ? 1 : 2,
  });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const pct = (v: number | null) => (v == null ? "—" : percent.format(v));
  const ratio = (a: number | null, b: number | null) =>
    a != null && b ? a / b : null;
  const items = rows
    .slice(index * 10, index * 10 + 10)
    .map(({ label, stats: s, previous }) => ({
      name: translate(label),
      amount: operationsThousands(s.value),
      share: ratio(s.value, current.stats.value),
      risk: ratio(s.risk, s.value),
      older: ratio(stock ? s.over360 : s.older, s.value),
      change: previous && s.value != null ? s.value / previous - 1 : null,
    }));
  const max = Math.max(0, ...rows.map((r) => r.stats.value ?? 0)) / 1000;
  const min = Math.min(0, ...rows.map((r) => r.stats.value ?? 0)) / 1000;
  const x = (v: number) => 170 + (332 * (v - min)) / (max - min || 1);
  const scale = Math.max(1, ...items.map((r) => r.risk ?? 0));
  const gold = "#a77a35",
    orange = "#df7938",
    red = "#b54035";
  const columns = [
    dim,
    metric + " (" + unit + ")",
    tr("opsAnalysis.share"),
    first,
    second,
    ...(stock ? [tr("opsAnalysis.change")] : []),
  ];
  const caption =
    context +
    (pages > 1
      ? " · " +
        (index * 10 + 1) +
        "–" +
        (index * 10 + items.length) +
        " / " +
        rows.length
      : "");
  return (
    <section
      className={css.comparison}
      data-comparison={brand ? "brand" : "team"}
    >
      <header>
        <h3>{heading}</h3>
        {pages > 1 && (
          <div className={css.pager}>
            <button
              type="button"
              disabled={!index}
              aria-label={tr("opsAnalysis.previousRank")}
              onClick={() => setPage(index - 1)}
            >
              ‹
            </button>
            <span aria-live="polite">
              {index + 1} / {pages}
            </span>
            <button
              type="button"
              aria-label={tr("opsAnalysis.nextRank")}
              disabled={index === pages - 1}
              onClick={() => setPage(index + 1)}
            >
              ›
            </button>
          </div>
        )}
      </header>
      <div className={css.charts}>
        {[false, true].map((age) => (
          <GraphicCard
            key={String(age)}
            title={
              age ? tr("opsAnalysis.ageShares") : metric + " (" + unit + ")"
            }
            width={720}
            height={58 + items.length * 40}
            context={dim + " · " + caption}
            note={source}
            exportTable={{
              columns: columns.map((label, i) => ({
                label,
                format: i > 1 ? "0.00%" : i === 1 ? "#,##0.00" : undefined,
              })),
              rows: items.map((r) => [
                r.name,
                r.amount,
                r.share,
                r.risk,
                r.older,
                ...(stock ? [r.change] : []),
              ]),
            }}
          >
            <g fontSize={15} fill="#555950">
              <rect
                x={4}
                y={9}
                width={12}
                height={12}
                rx={3}
                fill={age ? orange : gold}
              />
              <text x={23} y={20}>
                {age ? first : metric + " (" + unit + ")"}
              </text>
              {age ? (
                <>
                  <rect
                    x={235}
                    y={9}
                    width={12}
                    height={12}
                    rx={3}
                    fill={red}
                  />
                  <text x={254} y={20}>
                    {second} ·{" "}
                    {tr("opsAnalysis.included", { days: stock ? 180 : 90 })}
                  </text>
                </>
              ) : (
                <text x={711} y={20} textAnchor="end">
                  {tr("opsAnalysis.share")}
                </text>
              )}
            </g>
            {items.map((r, i) => {
              const y = 43 + i * 40;
              const value = r.amount == null ? "—" : money.format(r.amount);
              const riskWidth = (Math.max(0, r.risk ?? 0) * 332) / scale;
              const oldWidth = Math.min(
                riskWidth,
                (Math.max(0, r.older ?? 0) * 332) / scale,
              );
              return (
                <ChartMark
                  key={r.name}
                  color={age ? orange : gold}
                  lift={[0, 0]}
                  hit={
                    <rect
                      x={0}
                      y={y - 10}
                      width={720}
                      height={39}
                      fill="white"
                    />
                  }
                  data={{
                    title: r.name,
                    rows: [
                      value,
                      pct(r.share),
                      pct(r.risk),
                      pct(r.older),
                      ...(stock ? [pct(r.change)] : []),
                    ].map((v, k) => ({ label: columns[k + 1], value: v })),
                  }}
                >
                  <text x={4} y={y + 14} fontSize={16}>
                    {r.name.length > 18 ? r.name.slice(0, 17) + "…" : r.name}
                  </text>
                  <rect
                    x={170}
                    y={y}
                    width={332}
                    height={18}
                    rx={5}
                    fill="#f3efe6"
                  />
                  {age ? (
                    <>
                      <rect
                        x={170}
                        y={y}
                        width={riskWidth}
                        height={18}
                        rx={Math.min(5, riskWidth / 2)}
                        fill={orange}
                      />
                      <rect
                        x={170}
                        y={y}
                        width={oldWidth}
                        height={18}
                        rx={Math.min(5, oldWidth / 2)}
                        fill={red}
                      />
                    </>
                  ) : (
                    r.amount != null && (
                      <rect
                        x={Math.min(x(0), x(r.amount))}
                        y={y}
                        width={Math.abs(x(r.amount) - x(0))}
                        height={18}
                        rx={5}
                        fill={r.amount < 0 ? red : gold}
                      />
                    )
                  )}
                  <g textAnchor="end" fontSize={16}>
                    <text x={607} y={y + 14} fontWeight={700}>
                      {age ? pct(r.risk) : value}
                    </text>
                    {age && (
                      <text x={624} y={y + 14} fill="#9d9d98">
                        /
                      </text>
                    )}
                    <text x={711} y={y + 14} fill="#555950">
                      {pct(age ? r.older : r.share)}
                    </text>
                  </g>
                </ChartMark>
              );
            })}
          </GraphicCard>
        ))}
      </div>
      <details>
        <summary>
          {tr("graphics.viewData")} · {dim} ({rows.length})
        </summary>
        {children}
      </details>
    </section>
  );
}

"use client";
import { useRef } from "react";
import { GraphicCard } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { integerAxis } from "@/lib/chart-axis";
import {
  formatStockValue,
  composition,
  operationsThousands as money,
  type Analysis,
} from "@/lib/operations-analysis";
import { useI18n } from "./i18n-provider";
import css from "./operations-analysis.module.css";
const brandColors = [
  "#bd9557",
  "#262b29",
  "#9aada5",
  "#d0bd93",
  "#49697c",
  "#c39880",
  "#526d64",
  "#b6a283",
  "#766254",
  "#a4b6c4",
];
const agingColors = [
  "#526d64",
  "#9aada5",
  "#d0bd93",
  "#b6a283",
  "#876339",
  "#984e42",
];
const darkFills = new Set([
  "#262b29",
  "#49697c",
  "#526d64",
  "#766254",
  "#876339",
  "#984e42",
]);
const labelInk = (fill: string) =>
  darkFills.has(fill) ? "#fffefa" : "#191914";
type Kind = "freight" | "trend" | "age" | "risk" | "pie";
type Value = number | null;
export function OperationsCharts({
  d,
  fx,
  current,
  unit,
  label,
  translate,
  choose,
}: {
  d: Analysis;
  fx: number | null;
  current: Analysis["series"][number];
  unit: string;
  label: (key: string) => string;
  translate: (key: string) => string;
  choose: (month: number) => void;
}) {
  const { tr, locale } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const stock = d.report === "stock",
    freight = d.report === "freight",
    hk = d.report === "transitDEHK";
  const month = (m: number) =>
    new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(d.year, m - 1, 1)),
    );
  const num = (v: Value, digits = 0) =>
    v == null
      ? "—"
      : v.toLocaleString(locale, { maximumFractionDigits: digits });
  const amount = (v: Value) => formatStockValue(locale, "amount", v);
  const source = d.file + " · " + d.sheet;
  const context = [
    fx
      ? "DDC + DEHK · 1 EUR = " + fx + " RMB"
      : freight
        ? "DDC + DEHK"
        : hk
          ? "DEHK"
          : "DDC",
    d.year + "-" + String(current.month).padStart(2, "0"),
    d.selectedTeam ? translate(d.selectedTeam) : label("all"),
    unit,
  ].join(" · ");
  const bands = stock
    ? ["0–90", "91–180", "181–270", "271–365", ">365"]
    : ["0–30", "31–60", "61–90", "91–180", "181–365", ">365"];
  const W = 660,
    H = 386,
    bottom = 288;
  const chart = (kind: Kind) => {
    const pie = kind === "pie",
      age = kind === "age",
      risk = kind === "risk",
      compare = kind === "freight";
    const title = label(
      pie
        ? freight
          ? "mixChart"
          : "brand10"
        : compare
          ? "freightChart"
          : age
            ? stock
              ? "ageChart"
              : "transitAge"
            : risk
              ? stock
                ? "slowChart"
                : "over90"
              : stock
                ? "stockChart"
                : "transitChart",
    );
    const props = { title, context, note: source, width: W, height: H };
    if (pie) {
      const parts = composition(current, freight ? Infinity : 10).map((p) => ({
        ...p,
        other: p.name === "",
        name: p.name ? translate(p.name) : label("others"),
      }));
      const radius = freight ? 95 : stock ? 63 : 69,
        thickness = freight ? 56 : stock ? 126 : 110;
      let offset = 0;
      const valid =
        parts.some((p) => p.value > 0) && parts.every((p) => p.value >= 0);
      return (
        <GraphicCard
          key={kind}
          {...props}
          exportTable={{
            columns: [
              { label: label(freight ? "category" : "brand") },
              { label: unit },
              { label: label("share"), format: "0.00%" },
            ],
            rows: parts.map((p) => [p.name, money(p.value), p.share]),
          }}
        >
          {valid ? (
            parts.map(({ name, value, share, other }, i) => {
              const proportion = share ?? 0,
                angle = (offset + proportion / 2) * Math.PI * 2 - Math.PI / 2;
              const start = offset;
              offset += proportion;
              const color =
                !freight && other
                  ? "#ded9ce"
                  : brandColors[i % brandColors.length];
              const y = H / 2 + (i - (parts.length - 1) / 2) * 29;
              return (
                <ChartMark
                  key={i}
                  color={color}
                  onActivate={
                    other ? () => dialog.current?.showModal() : undefined
                  }
                  lift={[0, 0]}
                  data={{
                    title: name,
                    rows: [
                      {
                        label: unit,
                        value: stock
                          ? amount(money(value))
                          : num(money(value), 2),
                      },
                      {
                        label: label("share"),
                        value: num(proportion * 100, 2) + "%",
                      },
                    ],
                  }}
                >
                  {proportion > 0 && (
                    <circle
                      cx={157}
                      cy={192}
                      r={radius}
                      fill="none"
                      stroke={color}
                      strokeWidth={thickness}
                      pathLength={1}
                      strokeDasharray={proportion + " 1"}
                      strokeDashoffset={-start}
                      transform="rotate(-90 157 192)"
                    />
                  )}
                  {!freight && proportion >= 0.055 && (
                    <text
                      x={157 + 92 * Math.cos(angle)}
                      y={197 + 92 * Math.sin(angle)}
                      textAnchor="middle"
                      fontSize={14}
                      fill={labelInk(color)}
                    >
                      {num(proportion * 100)}%
                    </text>
                  )}
                  <rect
                    x={314}
                    y={y - 10}
                    width={11}
                    height={11}
                    fill={color}
                    rx={2}
                  />
                  <text
                    textDecoration={other ? "underline" : undefined}
                    x={334}
                    y={y}
                    fontSize={15}
                  >
                    {other ? "↗ " : ""}
                    {name.length > 26 ? name.slice(0, 25) + "…" : name}
                  </text>
                  <text x={640} y={y} textAnchor="end" fontSize={15}>
                    {num(proportion * 100, 1)}%
                  </text>
                </ChartMark>
              );
            })
          ) : (
            <text x={330} y={192} textAnchor="middle">
              {label("noBreakdown")}
            </text>
          )}
        </GraphicCard>
      );
    }
    const onlyLine = risk && !stock;
    const names = compare
      ? [label("cost"), label("invoice")]
      : age
        ? bands.map((b) => b + " " + label("dayUnit"))
        : risk
          ? [label(stock ? "stockRisk" : "share")]
          : [label("amount")];
    const palette = compare
      ? ["#d0bd93", "#718699"]
      : age
        ? stock
          ? [...agingColors.slice(0, 3), ...agingColors.slice(4)]
          : [...agingColors.slice(0, 3), "#df7938", "#c13e30", "#882038"]
        : risk
          ? stock
            ? ["#c39880", "#804237"]
            : ["#804237"]
          : ["#d0bd93", "#526d64"];
    const points = (
      compare ? [current] : d.series.filter((m) => m.month <= current.month)
    ).map((m) => {
      const s = m.stats,
        ratio = s.value && s.risk != null ? s.risk / s.value : null;
      const bars = compare
        ? [money(s.value), money(s.billed)]
        : age
          ? m.bands.map((b) => money(b.value))
          : risk
            ? stock
              ? [money(s.risk)]
              : []
            : [money(s.value)];
      const line = onlyLine ? ratio : null;
      return {
        m: m.month,
        bars,
        line,
        values: onlyLine ? [line] : bars,
        total: money(s.value),
      };
    });
    const axis = integerAxis(
      points.flatMap((p) =>
        age
          ? [
              p.bars.reduce<number>((n, v) => n + Math.min(0, v ?? 0), 0),
              p.bars.reduce<number>((n, v) => n + Math.max(0, v ?? 0), 0),
            ]
          : p.bars,
      ),
      5,
    );
    const right = integerAxis(
      points.map((p) => (p.line == null ? null : p.line * (risk ? 100 : 1))),
      5,
    );
    const y = (n: number) =>
      bottom - (240 * (n - axis.min)) / (axis.max - axis.min);
    const ly = (n: number) =>
      bottom -
      (240 * (n * (risk ? 100 : 1) - right.min)) / (right.max - right.min);
    const step = 500 / points.length,
      x = (i: number) => 80 + step * (i + 0.5);
    const lineColor = palette[names.length - 1];
    const linePath = points
      .map((p, i) =>
        p.line == null
          ? ""
          : (points[i - 1]?.line == null ? "M" : "L") + x(i) + " " + ly(p.line),
      )
      .join(" ");
    const valueLabel = (v: Value, j: number) =>
      v === null
        ? "—"
        : onlyLine
          ? num(v * 100, 2) + "%"
          : stock && j < points[0].bars.length
            ? amount(v)
            : num(v, 2);
    return (
      <GraphicCard
        key={kind}
        {...props}
        exportTable={{
          columns: [
            { label: tr("common.month") },
            ...names.map((name, i) => ({
              label:
                name +
                " · " +
                (i < points[0].bars.length
                  ? unit
                  : risk
                    ? "%"
                    : label("pieces")),
              format: onlyLine ? "0.00%" : "#,##0.00",
            })),
          ],
          rows: points.map((p) => [month(p.m), ...p.values]),
        }}
      >
        {(onlyLine ? right : axis).ticks.map((t) => {
          const py = onlyLine ? ly(t / 100) : y(t);
          return (
            <g key={t}>
              <line x1={80} x2={580} y1={py} y2={py} stroke="#e5e0d6" />
              {!onlyLine && (
                <text x={73} y={py + 5} textAnchor="end" fontSize={14}>
                  {num(t)}
                </text>
              )}
            </g>
          );
        })}
        {onlyLine &&
          right.ticks.map((t) => (
            <text
              key={t}
              x={590}
              y={ly(t / (risk ? 100 : 1)) + 5}
              fontSize={14}
            >
              {num(t)}
              {risk ? "%" : ""}
            </text>
          ))}
        {points.map((p, i) => {
          let base = 0,
            negative = 0;
          return (
            <g key={p.m}>
              {p.bars.map((v, j) => {
                if (v === null) return null;
                const start = v < 0 ? negative : base;
                if (age) {
                  if (v < 0) negative += v;
                  else base += v;
                }
                const w = compare
                    ? 92
                    : stock && (risk || age)
                      ? Math.min(45, step * 0.38)
                      : Math.min(70, step * 0.58),
                  cx = x(i) + (compare ? (j ? 67 : -67) : 0),
                  top = y(start + v),
                  height = Math.abs(y(start) - top);
                // Keep values above nearby line markers and their percentage labels.
                const labelY =
                  p.line !== null && Math.abs(top - ly(p.line)) < 34
                    ? Math.min(top - 9, ly(p.line) - (risk ? 32 : 18))
                    : top - 9;
                return (
                  <g key={j}>
                    <rect
                      x={cx - w / 2}
                      y={Math.min(top, y(start))}
                      width={w}
                      height={height}
                      rx={age ? 0 : 3}
                      fill={palette[j]}
                    />
                    {(!age || (height > 15 && stock && w > 40)) && (
                      <text
                        x={cx}
                        y={age ? top + height / 2 + 5 : labelY}
                        fontSize={compare ? 18 : 14}
                        textAnchor="middle"
                        fill={age ? labelInk(palette[j]) : "#262b29"}
                      >
                        {stock ? amount(v) : num(v)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text
                x={x(i)}
                y={311}
                fontSize={15}
                textAnchor="middle"
                fontWeight={p.m === current.month ? 700 : 400}
              >
                {month(p.m)}
              </text>
            </g>
          );
        })}
        {linePath && (
          <path d={linePath} stroke={lineColor} fill="none" strokeWidth={3.5} />
        )}
        {points.map((p, i) => (
          <ChartMark
            key={p.m}
            color={lineColor}
            lift={[0, 0]}
            pressed={current.month === p.m}
            onActivate={() => choose(p.m)}
            hit={
              <rect
                x={x(i) - step / 2}
                width={step}
                y={26}
                height={292}
                fill="transparent"
              />
            }
            data={{
              title: month(p.m) + " · " + unit,
              rows: names.map((label, j) => ({
                label,
                value:
                  valueLabel(p.values[j], j) +
                  (age && p.total && p.values[j] != null
                    ? " · " + num((100 * p.values[j]!) / p.total, 2) + "%"
                    : ""),
              })),
            }}
          >
            {p.line !== null && (
              <g>
                <circle cx={x(i)} cy={ly(p.line)} r={5} fill={lineColor} />
                {risk && (
                  <text
                    x={x(i)}
                    y={ly(p.line) - 10}
                    textAnchor="middle"
                    fontSize={points.length > 6 ? 12 : 15}
                    fill="#4c251f"
                  >
                    {num(p.line * 100, points.length > 6 ? 1 : 2)}%
                  </text>
                )}
              </g>
            )}
          </ChartMark>
        ))}
        {names.map((name, i) => {
          const left = age ? 50 + (i % 3) * 193 : onlyLine ? 230 : 87 + i * 264;
          const top = age ? 342 + Math.floor(i / 3) * 27 : 352;
          return (
            <g key={name}>
              <rect
                x={left}
                y={top - 11}
                width={13}
                height={13}
                rx={3}
                fill={palette[i]}
              />
              <text x={left + 19} y={top} fontSize={14}>
                {name}
                {!age && !compare
                  ? i === 0 && !onlyLine
                    ? " (" + unit + ")"
                    : risk
                      ? " (%)"
                      : " (" + label("pieces") + ")"
                  : ""}
              </text>
            </g>
          );
        })}
      </GraphicCard>
    );
  };
  const order: Kind[] = freight
    ? ["freight", "pie"]
    : ["pie", "trend", "age", "risk"];
  return (
    <>
      <div className={css.charts}>{order.map(chart)}</div>
      {!freight && (
        <dialog
          className={css.brandDialog}
          ref={dialog}
          aria-label={label("others")}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
        >
          <div>
            <header>
              <h3>
                {label("others")} · {label("brand")}
              </h3>
              <button onClick={() => dialog.current?.close()}>
                {tr("mix.close")} ×
              </button>
            </header>
            <p>{context}</p>
            <div className={css.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>{label("brand")}</th>
                    <th>{unit}</th>
                    <th>{label("shareAll")}</th>
                  </tr>
                </thead>
                <tbody>
                  {composition(current, Infinity)
                    .slice(10)
                    .map((p) => (
                      <tr key={p.name}>
                        <td>{translate(p.name)}</td>
                        <td>
                          {stock
                            ? amount(money(p.value))
                            : num(money(p.value), 2)}
                        </td>
                        <td>
                          {p.share == null ? "—" : num(p.share * 100, 2) + "%"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

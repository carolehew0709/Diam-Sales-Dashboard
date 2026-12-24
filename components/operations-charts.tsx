"use client";
import { GraphicCard } from "./graphic-card";
import { ChartMark } from "./chart-interaction";
import { integerAxis } from "@/lib/chart-axis";
import { composition, type Analysis } from "@/lib/operations-analysis";
import { useI18n } from "./i18n-provider";
import css from "./operations-analysis.module.css";
const colors = [
  "#3068fb",
  "#39b9fa",
  "#22b962",
  "#ff9905",
  "#fa6982",
  "#e44652",
  "#146784",
  "#fb793c",
  "#8799b8",
  "#7039c5",
  "#cbd5e2",
];
type Kind = "freight" | "trend" | "age" | "risk" | "pie";
type Value = number | null;
export function OperationsCharts({
  d,
  current,
  unit,
  divisor,
  label,
  translate,
  choose,
}: {
  d: Analysis;
  current: Analysis["series"][number];
  unit: string;
  divisor: number;
  label: (key: string) => string;
  translate: (key: string) => string;
  choose: (month: number) => void;
}) {
  const { tr, locale } = useI18n();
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
  const money = (v: Value) => (v === null ? null : v / divisor);
  const source = d.file + " · " + d.sheet;
  const context = [
    freight ? "DDC + DEHK" : hk ? "DEHK" : "DDC",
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
          : stock
            ? "brand10"
            : "brand8"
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
      const parts = composition(
        current,
        freight ? Infinity : stock ? 10 : 8,
      ).map((p) => ({
        ...p,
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
            parts.map(({ name, value, share }, i) => {
              const proportion = share ?? 0,
                angle = (offset + proportion / 2) * Math.PI * 2 - Math.PI / 2;
              const start = offset;
              offset += proportion;
              const color = freight
                ? [
                    "#156686",
                    "#e87730",
                    "#186e2c",
                    "#05a9cc",
                    "#ac418e",
                    "#90bc18",
                    "#483a85",
                  ][i % 7]
                : name === label("others")
                  ? "#cbd5e2"
                  : colors[i % colors.length];
              const y = H / 2 + (i - (parts.length - 1) / 2) * 29;
              return (
                <ChartMark
                  key={i}
                  color={color}
                  lift={[0, 0]}
                  data={{
                    title: name,
                    rows: [
                      { label: unit, value: num(money(value), 2) },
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
                      fill={i === 0 || i === 5 || i === 6 ? "white" : "#17202b"}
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
                  <text x={334} y={y} fontSize={15}>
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
          ? [...(stock ? [label("stockRisk")] : []), label("share")]
          : [label("amount"), label("qty")];
    const palette = compare
      ? ["#166686", "#e8782d"]
      : age
        ? stock
          ? [colors[0], colors[1], colors[3], colors[4], colors[5]]
          : colors
        : risk
          ? stock
            ? [colors[5], "#7859ed"]
            : ["#7859ed"]
          : [colors[0], "#f2a013"];
    const points = (
      compare ? [current] : d.series.filter((m) => m.month <= current.month)
    ).map((m) => {
      const s = m.stats,
        ratio = s.value && s.risk != null ? s.risk / s.value : null;
      const bars = compare
        ? [s.value, s.billed]
        : age
          ? m.bands.map((b) => money(b.value))
          : risk
            ? stock
              ? [money(s.risk)]
              : []
            : [money(s.value)];
      const line = age || compare ? null : risk ? ratio : s.quantity;
      return {
        m: m.month,
        bars,
        line,
        values: age || compare ? bars : [...bars, line],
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
        : risk && j === names.length - 1
          ? num(v * 100, 2) + "%"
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
              format: risk && i === names.length - 1 ? "0.00%" : "#,##0.00",
            })),
          ],
          rows: points.map((p) => [month(p.m), ...p.values]),
        }}
      >
        {(onlyLine ? right : axis).ticks.map((t) => {
          const py = onlyLine ? ly(t / 100) : y(t);
          return (
            <g key={t}>
              <line x1={80} x2={580} y1={py} y2={py} stroke="#deddd7" />
              {!onlyLine && (
                <text x={73} y={py + 5} textAnchor="end" fontSize={14}>
                  {num(t)}
                </text>
              )}
            </g>
          );
        })}
        {!age &&
          !compare &&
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
                const w = compare ? 92 : Math.min(70, step * 0.58),
                  cx = x(i) + (compare ? (j ? 67 : -67) : 0),
                  top = y(start + v),
                  height = Math.abs(y(start) - top);
                const nearLine =
                  p.line !== null && Math.abs(top - ly(p.line)) < 30;
                const inside = nearLine && height > 42;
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
                    {(!age || (height > 15 && stock)) && (
                      <text
                        x={cx}
                        y={
                          age
                            ? top + height / 2 + 5
                            : inside
                              ? top + 36
                              : nearLine
                                ? top - 38
                                : top - 9
                        }
                        fontSize={compare ? 18 : 14}
                        textAnchor="middle"
                        fill={inside || (age && j === 0) ? "white" : "#232321"}
                      >
                        {num(v)}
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
                value: valueLabel(p.values[j], j),
              })),
            }}
          >
            {p.line !== null && (
              <g>
                <circle
                  cx={x(i)}
                  cy={ly(p.line)}
                  r={5}
                  fill={risk ? lineColor : "#c85140"}
                />
                {risk && (
                  <text
                    x={x(i)}
                    y={ly(p.line) - 10}
                    textAnchor="middle"
                    fontSize={points.length > 6 ? 12 : 15}
                    fill="#5139a2"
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
    : stock
      ? ["trend", "pie", "age", "risk"]
      : ["trend", "age", "pie", "risk"];
  return <div className={css.charts}>{order.map(chart)}</div>;
}

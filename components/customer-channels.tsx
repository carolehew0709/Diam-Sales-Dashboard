import {
  rankedFinance,
  type CustomerFinance,
  type Channel,
} from "@/lib/finance-comparison";
import { weeklySourceReference } from "@/lib/fiscal-years";
import { months, type Dashboard } from "@/lib/dashboard";
import { salesNumber } from "@/lib/chart-tooltip";
import { GraphicCard } from "./graphic-card";
import { ComboPlot, graphicColors } from "./graphic-plots";
import { ChartMark } from "./chart-interaction";
import { useI18n } from "./i18n-provider";
import { AttainmentBars } from "./attainment-bars";

export function CustomerChannels({
  source,
  data,
  picks,
  pick,
}: {
  source: CustomerFinance;
  data: Dashboard;
  picks: Partial<Record<Channel, string>>;
  pick?: (channel: Channel, value: string) => void;
}) {
  const { tr, display, locale } = useI18n();
  const { year, month, evidence } = source;
  const fmt = (n: number | null) => salesNumber(n, locale);
  const pct = (n: number | null) => salesNumber(n, locale, 0, "percent");
  const titles = {
    all: tr("finance.all"),
    external: tr("finance.external"),
    group: tr("finance.group"),
  };
  const current = tr("graphics.ytdYear", { year }),
    prior = tr("graphics.ytdYear", { year: year - 1 }),
    budget = tr("graphics.annualBudget"),
    rate = tr("monthlyAttainment.rate"),
    growth = tr("graphics.yoy"),
    share = tr("opsAnalysis.share"),
    prospect = tr("commercial.prospect");
  const short = (v: string, n = 22) =>
    v.length > n ? v.slice(0, n - 1) + "…" : v;
  const week = [
    ...new Set(
      data.rows.flatMap((r) => (r.snapshot ? ["W" + r.snapshot.week] : [])),
    ),
  ].join("/");
  const columns = (names: string[]) =>
    names.map((label) => ({
      label,
      format: [rate, growth, share].includes(label) ? "0.00%" : undefined,
    }));
  return (
    <>
      {(["all", "external", "group"] as const).map((channel) => {
        if (
          data.filters.salesType !== "all" &&
          data.filters.salesType !== channel
        )
          return null;
        const rows = rankedFinance(
          source,
          channel,
          data.financeProspects,
          tr("opsAnalysis.others"),
        ).map((r) => ({
          ...r,
          name:
            channel === "group"
              ? r.name === "Intergroup D3"
                ? "D3"
                : r.name === "Intergroup FR"
                  ? "FR"
                  : tr("opsAnalysis.others")
              : r.name,
        }));
        if (!rows.length) return null;
        const title =
            data.filters.customer && data.filters.customer !== "all"
              ? data.filters.customer + " · " + titles[channel]
              : titles[channel],
          context = [
            tr("regions.China"),
            month,
            "FY" + year,
            prospect + " · " + week,
            "kEUR",
          ].join(" · ");
        const note = [
          evidence,
          ...data.rows.flatMap((r) =>
            r.snapshot ? [weeklySourceReference(r.snapshot)] : [],
          ),
          tr("finance.list"),
          tr("finance.missing"),
        ].join(" · ");
        const total = rows.reduce((a, r) => a + (r.current.ytd ?? 0), 0);
        const valid = total > 0 && rows.every((r) => (r.current.ytd ?? 0) >= 0);
        const ratio = (v: number | null) =>
          valid && v !== null ? v / total : null;
        const height = Math.max(250, rows.length * 31 + 52);
        const chosen = rows.find((r) => r.name === picks[channel]) ?? rows[0];
        let acc = 0;
        const points = chosen.current.months.map((monthly, i) => ({
          label: display(months[i]),
          monthly,
          ytd: monthly === null ? null : (acc += monthly),
          estimated: null,
        }));
        let priorAcc = 0;
        const previous = chosen.prior.months.map((monthly) => ({
          monthly,
          ytd: monthly === null ? null : (priorAcc += monthly),
        }));
        const compare = [
          prior,
          tr("graphics.actualYear", { year: year - 1 }),
          tr("graphics.forecastYear", { year: year - 1 }),
          current,
          tr("graphics.actualYear", { year }),
          tr("graphics.forecastYear", { year }),
          growth,
        ];
        const values = (r: typeof chosen) => [
          r.prior.ytd,
          r.prior.actual,
          null,
          r.current.ytd,
          r.current.actual,
          r.forecast,
          r.growth,
        ];
        const colors = [...graphicColors, "#835c60", "#406376", "#958979"];
        return (
          <div className="graphics-section" key={channel}>
            {source.cutoff === null ? (
              <GraphicCard
                title={title + " · " + year}
                context={context}
                note={note}
                height={rows.length * 36 + 70}
                exportTable={{
                  columns: columns([
                    tr("common.customer"),
                    current,
                    budget,
                    rate,
                  ]),
                  rows: rows.map((r) => [
                    r.name,
                    r.current.ytd,
                    r.current.budget,
                    r.rate,
                  ]),
                }}
              >
                <AttainmentBars
                  actual="YTD"
                  plan={budget}
                  rows={rows.map((r) => ({
                    name: short(r.name, 19),
                    actual: r.current.ytd,
                    plan: r.current.budget,
                    rate: r.rate,
                  }))}
                />
              </GraphicCard>
            ) : (
              <GraphicCard
                title={title + " · " + tr("commercial.salesProspectTitle")}
                context={context}
                note={note}
                height={height}
                exportTable={{
                  columns: columns([
                    tr("common.customer"),
                    current,
                    prospect,
                    share,
                    budget,
                    rate,
                    growth,
                  ]),
                  rows: rows.map((r) => [
                    r.name,
                    r.current.ytd,
                    r.prospect,
                    ratio(r.current.ytd),
                    r.current.budget,
                    r.rate,
                    r.growth,
                  ]),
                }}
              >
                <g fontSize="12">
                  <text
                    x="104"
                    y={height / 2 - 6}
                    textAnchor="middle"
                    fontSize="21"
                    fontWeight={600}
                  >
                    {rows.some((r) => r.current.ytd !== null)
                      ? fmt(total)
                      : "—"}
                  </text>
                  <text x="104" y={height / 2 + 15} textAnchor="middle">
                    YTD · kEUR
                  </text>
                  {["YTD", prospect, share, rate, growth].map((t, i) => (
                    <text
                      key={i}
                      x={462 + i * 82}
                      y={22}
                      textAnchor="end"
                      fontWeight={600}
                    >
                      {t}
                    </text>
                  ))}
                  {rows.map((r, i) => {
                    const fraction = ratio(r.current.ytd),
                      color = colors[i],
                      y = i * 31 + 49;
                    const offset = rows
                      .slice(0, i)
                      .reduce((a, b) => a + (ratio(b.current.ytd) ?? 0), 0);
                    const labels = [
                      fmt(r.current.ytd),
                      fmt(r.prospect),
                      pct(fraction),
                      pct(r.rate),
                      pct(r.growth),
                    ];
                    return (
                      <ChartMark
                        key={i}
                        color={color}
                        data={{
                          title: r.name,
                          rows: [
                            current,
                            prospect,
                            share,
                            rate,
                            growth,
                            budget,
                          ].map((label, j) => ({
                            label,
                            value: labels[j] ?? fmt(r.current.budget),
                          })),
                        }}
                        hit={
                          <rect x={210} width={590} y={y - 19} height={30} />
                        }
                      >
                        {!!fraction && (
                          <circle
                            cx={104}
                            cy={height / 2}
                            r={78}
                            pathLength={1}
                            fill="none"
                            strokeWidth={28}
                            stroke={color}
                            strokeDasharray={fraction + " " + (1 - fraction)}
                            strokeDashoffset={-offset}
                            transform={"rotate(-90 104 " + height / 2 + ")"}
                          />
                        )}
                        <circle cx={217} cy={y - 4} r={5} fill={color} />
                        <text x={230} y={y}>
                          {short(r.name)}
                        </text>
                        {labels.map((v, j) => (
                          <text
                            key={j}
                            x={462 + j * 82}
                            y={y}
                            textAnchor="end"
                            fontWeight={j === 0 ? 600 : 400}
                          >
                            {v}
                          </text>
                        ))}
                      </ChartMark>
                    );
                  })}
                </g>
              </GraphicCard>
            )}
            {(channel !== "all" || source.cutoff === null) && (
              <>
                <GraphicCard
                  title={title + " · " + tr("finance.compare")}
                  context={context}
                  note={note}
                  height={rows.length * 32 + 55}
                  exportTable={{
                    columns: columns([tr("common.customer"), ...compare]),
                    rows: rows.map((r) => [r.name, ...values(r)]),
                  }}
                >
                  <g fontSize={12}>
                    {compare.map((t, i) => (
                      <text
                        x={248 + i * 90}
                        y={22}
                        textAnchor="end"
                        key={i}
                        fontSize={10}
                        fontWeight={600}
                      >
                        {t}
                      </text>
                    ))}
                    {rows.map((r, i) => (
                      <g
                        key={i}
                        transform={"translate(0 " + (50 + i * 32) + ")"}
                      >
                        <text x={7}>{short(r.name)}</text>
                        {values(r).map((v, j) => (
                          <text key={j} x={248 + j * 90} textAnchor="end">
                            {j === 6 ? pct(v) : fmt(v)}
                          </text>
                        ))}
                      </g>
                    ))}
                  </g>
                </GraphicCard>
                {channel !== "all" && source.cutoff !== null && (
                  <GraphicCard
                    title={tr("finance.trend") + " · " + chosen.name}
                    context={title + " · " + context}
                    note={note}
                    height={395}
                    headerAction={
                      pick && (
                        <select
                          aria-label={title}
                          value={chosen.name}
                          onChange={(e) => pick(channel, e.target.value)}
                        >
                          {rows.map((r) => (
                            <option key={r.name}>{r.name}</option>
                          ))}
                        </select>
                      )
                    }
                    exportTable={{
                      columns: columns([
                        tr("common.month"),
                        String(year),
                        current,
                        String(year - 1),
                        prior,
                      ]),
                      rows: points.map((p, i) => [
                        p.label,
                        p.monthly,
                        p.ytd,
                        previous[i].monthly,
                        previous[i].ytd,
                      ]),
                    }}
                  >
                    <ComboPlot
                      points={points}
                      previous={{
                        points: previous,
                        monthlyLabel: String(year - 1),
                        ytdLabel: prior,
                      }}
                      monthlyLabel={String(year)}
                      ytdLabel={current}
                      empty={tr("graphics.noActuals")}
                      showPeriodLegend={false}
                    />
                  </GraphicCard>
                )}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

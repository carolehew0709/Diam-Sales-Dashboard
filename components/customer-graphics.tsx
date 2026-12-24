"use client";
import {
  memo,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { UpdateStatus } from "./update-status";
import { useI18n } from "./i18n-provider";
import { GraphicCard } from "./graphic-card";
import { DonutPlot, Legend, graphicColors } from "./graphic-plots";
import type { Filters } from "@/lib/types";
import type { customerAnalysisView } from "@/lib/customer-analysis";
import { integerAxis } from "@/lib/chart-axis";
import { formatK, type Dashboard } from "@/lib/dashboard";
import type { CustomerSalesActualSource } from "@/lib/customer-sales-ranking";
import type { MessageKey } from "@/lib/i18n";
import { customerGrowth, customerMetrics } from "@/lib/customer-metrics";
import type { ChartTable } from "@/lib/chart-workbook-types";
import { useWorkbookGroup } from "./use-workbook-group";
import { ChartMark } from "./chart-interaction";
import { chartAmount, salesNumber } from "@/lib/chart-tooltip";
import { customerAnalysisQuery } from "@/lib/dashboard-presentation";
import { KeyCustomerOrders } from "./key-customer-orders";

type View = ReturnType<typeof customerAnalysisView>;
type Variant = "overview" | "customer";
const groupKeys: Record<string, MessageKey> = {
  "Key Customer": "graphics.keyCustomers",
  "Other Customers": "graphics.otherCustomers",
  "Intergroup D3": "graphics.intergroupD3",
  "Intergroup FR": "graphics.intergroupFR",
  "Intergroup Other Customers": "graphics.intergroupOther",
};
const statusKeys: Record<string, MessageKey> = {
  "High Growth": "graphics.highGrowth",
  "Under Review": "graphics.underReview",
  Stable: "graphics.stable",
  Outperforming: "graphics.outperforming",
};

export const CustomerGraphics = memo(function CustomerGraphics({
  filters,
  revision,
  latest,
  variant,
  month,
  setMonth,
  orderbookData,
}: {
  filters: Filters;
  revision: number;
  latest?: View;
  variant: Variant;
  month: string;
  setMonth: (month: string) => void;
  orderbookData?: Dashboard;
}) {
  const [rankingLimit, setRankingLimit] = useState(6);
  const [renderPending, startTransition] = useTransition();
  const selectedMonth = month.startsWith(`${filters.year}-`) ? month : "";
  const query = customerAnalysisQuery(filters, selectedMonth);
  const [response, setResponse] = useState<{
    query: string;
    revision: number;
    data?: View;
    error?: boolean;
  }>();
  useEffect(() => {
    if (!selectedMonth && latest) return;
    const controller = new AbortController();
    fetch(`/api/customer-analysis?${query}`, { signal: controller.signal })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error("Customer analysis unavailable");
        if (!controller.signal.aborted)
          startTransition(() =>
            setResponse((previous) =>
              controller.signal.aborted
                ? previous
                : { query, revision, data: j.data },
            ),
          );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResponse({ query, revision, error: true });
      });
    return () => controller.abort();
  }, [query, revision, selectedMonth, latest]);
  const current = !selectedMonth && latest
    ? { data: latest }
    : response?.query === query && response.revision === revision
      ? response
      : undefined;
  const rankingActuals = (current?.data ?? (!current ? latest : undefined))
    ?.rankingActuals;
  return (
    <CustomerGraphicsView
      current={current ?? response ?? (latest ? { data: latest } : undefined)}
      pending={!current || renderPending}
      selectedMonth={selectedMonth}
      setMonth={setMonth}
      variant={variant}
      orderbookData={orderbookData}
      rankingActuals={rankingActuals}
      rankingLimit={rankingLimit}
      setRankingLimit={setRankingLimit}
    />
  );
});

function CustomerGraphicsView({
  current,
  pending = false,
  selectedMonth,
  setMonth,
  variant,
  exportOnly = false,
  orderbookData,
  rankingActuals,
  rankingLimit,
  setRankingLimit,
}: {
  current?: { data?: View; error?: boolean };
  pending?: boolean;
  selectedMonth: string;
  setMonth: (month: string) => void;
  variant: Variant;
  exportOnly?: boolean;
  orderbookData?: Dashboard;
  rankingActuals?: CustomerSalesActualSource | null;
  rankingLimit: number;
  setRankingLimit?: (limit: number) => void;
}) {
  const { tr, locale } = useI18n();
  const root = useRef<HTMLElement>(null);
  useWorkbookGroup(
    root,
    exportOnly
      ? null
      : () => (
          <CustomerGraphicsView
            current={current}
            selectedMonth={selectedMonth}
            setMonth={() => {}}
            variant={variant}
            exportOnly
            orderbookData={orderbookData}
            rankingActuals={rankingActuals}
            rankingLimit={rankingLimit}
          />
        ),
  );
  const view = current?.data,
    analysis = view?.analysis;
  const isOverview = variant === "overview";
  const [mix,setMix]=useState("");
  useEffect(()=>setMix(""),[analysis?.month]);
  const dialog=useRef<HTMLDialogElement>(null);
  const selectedMix=analysis?.mix?.find(row=>row.name===mix);
  useEffect(()=>{if(selectedMix) dialog.current?.showModal()},[selectedMix]);
  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en", {
      year: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(`${m}-01T00:00:00Z`));
  const priorLabel = analysis
    ? tr("graphics.ytdYear", { year: analysis.priorYear })
    : "";
  const currentLabel = analysis
    ? tr("graphics.ytdYear", { year: analysis.year })
    : "";
  const sourceReview = analysis?.sourceReview;
  const sourceAmount = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const reviewNotes = [
    analysis && sourceReview?.reportedMonth && tr("graphics.review.confirmedMonth", {
      reported: sourceReview.reportedMonth,
      confirmed: analysis.month,
    }),
    sourceReview?.keyCustomerYtd && tr("graphics.review.keyCustomerDetail", {
      breakdown: sourceAmount.format(sourceReview.keyCustomerYtd.breakdown),
      detail: sourceAmount.format(sourceReview.keyCustomerYtd.detail),
    }),
  ].filter(Boolean).join(" ");
  const context = analysis
    ? `${tr("graphics.monthlySource", { month: monthLabel(analysis.month) })} · ${tr("regions.China")} (DEHK + DCP + DDC) · ${view?.customerScoped ? `${view.customer} · ` : ""}kEUR${sourceReview?.reportedMonth ? "" : ` · ${analysis.sourceLabel}`}`
    : "";
  const sourceNote = analysis
    ? `${tr("graphics.customerRule")} ${reviewNotes} ${tr("graphics.source", { source: `${analysis.sourceFile} · ${analysis.breakdownSheet}!A4:E11; ${analysis.customerSheet}!A4:E${(analysis.customers.at(-1)?.sourceRow ?? 4) + 1}` })}`
    : "";
  const groupLabel = (name: string) =>
    groupKeys[name] ? tr(groupKeys[name]) : name;
  const detail = (value: number | null) => salesNumber(value, locale, 2);
  const yoy = (prior: number, amount: number, digits = 0) => {
    const growth = customerGrowth(prior, amount);
    return growth === null
      ? "—"
      : `${growth >= 0 ? "+" : ""}${salesNumber(growth, locale, digits, "percent")}`;
  };
  const metrics = analysis
    ? customerMetrics(analysis, view?.referenceTotal)
    : null;
  const metricsShare = (amount: number) =>
    metrics && metrics.keyTotal > 0
      ? salesNumber(amount / metrics.keyTotal, locale, 2, "percent")
      : "—";
  const contributionTable = !isOverview && analysis && (
    <table className="bu-table">
      <thead>
        <tr>
          <th>{tr("common.customer")}</th>
          <th className="numeric">{currentLabel} (kEUR)</th>
          <th className="numeric">{tr("graphics.share")}</th>
        </tr>
      </thead>
      <tbody>
        {analysis.customers.map((c) => (
          <tr key={c.name}>
            <td>{c.name}</td>
            <td className="numeric">{detail(c.current)}</td>
            <td className="numeric">{metricsShare(c.current)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const customerTable = !isOverview && analysis && (
    <table className="bu-table">
      <thead>
        <tr>
          <th>{tr("common.customer")}</th>
          <th className="numeric">{priorLabel}</th>
          <th className="numeric">{currentLabel}</th>
          <th className="numeric">{tr("graphics.yoy")}</th>
          <th>{tr("graphics.status")}</th>
        </tr>
      </thead>
      <tbody>
        {analysis.customers.map((c) => (
          <tr key={c.name}>
            <td>{c.name}</td>
            <td className="numeric">{detail(c.prior)}</td>
            <td className="numeric">{detail(c.current)}</td>
            <td className="numeric">{yoy(c.prior, c.current, 2)}</td>
            <td>
              {statusKeys[c.status] ? tr(statusKeys[c.status]) : c.status}
            </td>
          </tr>
        ))}
        <tr>
          <td>
            <strong>{tr("graphics.keyTotal")}</strong>
          </td>
          <td className="numeric">
            {detail(analysis.customers.reduce((n, c) => n + c.prior, 0))}
          </td>
          <td className="numeric">
            {detail(analysis.customers.reduce((n, c) => n + c.current, 0))}
          </td>
          <td className="numeric">
            {yoy(
              analysis.customers.reduce((n, c) => n + c.prior, 0),
              analysis.customers.reduce((n, c) => n + c.current, 0),
              2,
            )}
          </td>
          <td>—</td>
        </tr>
      </tbody>
    </table>
  );
  const columns = analysis
    ? [
        tr("graphics.actualYear", { year: analysis.priorYear }),
        priorLabel,
        tr("graphics.forecastYear", { year: analysis.year }),
        currentLabel,
      ]
    : [];
  const axis = integerAxis(
    analysis?.breakdown[0]?.values.map((_, i) =>
      analysis.breakdown.reduce((n, r) => n + r.values[i], 0),
    ) ?? [],
  );
  const max = axis.max;
  const maxCustomer = Math.max(
    1,
    ...(analysis?.customers.flatMap((c) => [c.prior, c.current]) ?? []),
  );
  const customerExport: ChartTable | null = !isOverview && analysis
    ? {
        columns: [
          { label: tr("common.customer") },
          { label: `${priorLabel} (kEUR)` },
          { label: `${currentLabel} (kEUR)` },
          { label: tr("graphics.yoy"), format: "0.0%" },
          { label: tr("graphics.status") },
        ],
        rows: analysis.customers.map((c) => [
          c.name,
          c.prior,
          c.current,
          customerGrowth(c.prior, c.current),
          statusKeys[c.status] ? tr(statusKeys[c.status]) : c.status,
        ]),
      }
    : null;
  return (
    <section
      ref={root}
      className="graphics-section customer-graphics"
      data-customer-status={
        pending || !current ? "loading" : current.error ? "error" : "ready"
      }
      aria-busy={pending}
      data-updating={pending || undefined}
      aria-labelledby={exportOnly ? undefined : "customer-graphics-title"}
    >
      <div className="graphics-section-heading">
        <UpdateStatus pending={pending} />
        <div>
          <p className="panel-kicker">{tr("graphics.monthlyKicker")}</p>
          <h2 id={exportOnly ? undefined : "customer-graphics-title"}>
            {tr(isOverview ? "graphics.customerOverview" : "graphics.customerTitle")}
          </h2>
        </div>
        {!!view?.months.length && (
          <label className="graphics-month-select">
            {tr("graphics.sourceMonth")}
            <select
              title={tr("graphics.sourceMonthScope")}
              value={selectedMonth || view.months[0]}
              onChange={(e) => setMonth(e.target.value)}
            >
              {view.months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {orderbookData && (
        <KeyCustomerOrders
          data={orderbookData}
          actuals={rankingActuals}
          limit={rankingLimit}
          setLimit={setRankingLimit}
          trendMonth={exportOnly || pending ? undefined : selectedMonth}
        />
      )}
      {!analysis ? (
        <div className="panel graphic-unavailable" role="status">
          {!current
            ? tr("graphics.loading")
            : current.error
              ? tr("graphics.loadError")
              : !view?.permitted || !view.scopeMatches
                ? tr(
                    view?.customerScoped
                      ? "graphics.customerExternalUnavailable"
                      : "graphics.customerScope",
                  )
                : tr("graphics.customerMissing")}
        </div>
      ) : (
        <>
          <p className="graphics-limitation">
            {tr("graphics.monthlySource", {
              month: monthLabel(analysis.month),
            })}{" "}
            · {tr("graphics.customerRule")}
          </p>
          {isOverview && <div className="graphics-customer-kpis">
            <div>
              <span>{tr("graphics.keyTotal")}</span>
              <strong>
                {formatK(metrics!.keyTotal)} <small>kEUR</small>
              </strong>
            </div>
            <div>
              <span>{tr("graphics.keyShare")}</span>
              <strong>
                {salesNumber(metrics!.keyShare, locale, 0, "percent")}
              </strong>
            </div>
            <div>
              <span>{tr("graphics.keyYoY")}</span>
              <strong>{yoy(metrics!.priorTotal, metrics!.keyTotal)}</strong>
            </div>
            <div>
              <span>{tr("graphics.sourceMonth")}</span>
              <strong className="graphics-month-value">
                {monthLabel(analysis.month)}
              </strong>
            </div>
          </div>}
          <div className="graphics-grid">
            {isOverview && (view?.customerScoped ? (
              <p className="graphic-wide graphic-unavailable">
                {tr("graphics.customerBreakdownUnavailable")}
              </p>
            ) : (
              <GraphicCard
                title={tr("graphics.customerBreakdown")}
                className="graphic-wide"
                context={context}
                note={`${tr("graphics.forecastRule")} ${sourceNote}`}
                height={410}
                exportTable={{
                  columns: [
                    { label: tr("common.customer") },
                    ...columns.map((label) => ({ label: `${label} (kEUR)` })),
                  ],
                  rows: [
                    ...analysis.breakdown.map((r) => [
                      groupLabel(r.name),
                      ...r.values,
                    ]),
                    [
                      tr("graphics.total"),
                      ...columns.map((_, i) =>
                        analysis.breakdown.reduce((n, r) => n + r.values[i], 0),
                      ),
                    ],
                  ],
                  summaryRows: [analysis.breakdown.length],
                }}
                table={
                  <table className="bu-table">
                    <thead>
                      <tr>
                        <th>{tr("common.customer")}</th>
                        {columns.map((c) => (
                          <th className="numeric" key={c}>
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.breakdown.map((r) => (
                        <tr key={r.name}>
                          <td>{groupLabel(r.name)}</td>
                          {r.values.map((v, i) => (
                            <td key={i} className="numeric">
                              {detail(v)}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <td>
                          <strong>{tr("graphics.total")}</strong>
                        </td>
                        {columns.map((c, i) => (
                          <td className="numeric" key={c}>
                            {detail(
                              analysis.breakdown.reduce(
                                (n, r) => n + r.values[i],
                                0,
                              ),
                            )}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                }
              >
                {axis.ticks
                  .map((value) => value / max)
                  .map((f) => (
                    <g key={f}>
                      <line
                        x1="70"
                        x2="770"
                        y1={290 - f * 250}
                        y2={290 - f * 250}
                        stroke="#e5e0d6"
                        strokeDasharray="3 4"
                      />
                      <text
                        x="60"
                        y={294 - f * 250}
                        textAnchor="end"
                        fontSize="12"
                        fill="#706f67"
                      >
                        {formatK(max * f)}
                      </text>
                    </g>
                  ))}
                <text x="70" y="17" fill="#706f67" fontSize="11">
                  kEUR
                </text>
                {columns.map((label, i) => {
                  let offset = 0;
                  const x = 114 + i * 166;
                  const columnTotal = analysis.breakdown.reduce(
                    (n, r) => n + r.values[i],
                    0,
                  );
                  return (
                    <g key={label}>
                      {analysis.breakdown.map((r, j) => {
                        const value = r.values[i],
                          y = 290 - ((offset + value) / max) * 250;
                        offset += value;
                        return (
                          <ChartMark
                            key={r.name}
                            onActivate={exportOnly?undefined:()=>setMix(r.name)}
                            group={`category-${j}`}
                            color={graphicColors[j]}
                            data={{
                              title: groupLabel(r.name),
                              subtitle: monthLabel(analysis.month),
                              rows: [
                                { label, value: chartAmount(value, locale) },
                                {
                                  label: tr("graphics.share"),
                                  value:
                                    columnTotal > 0
                                      ? salesNumber(value / columnTotal, locale, 0, "percent")
                                      : "—",
                                },
                              ],
                            }}
                          >
                            <rect
                              x={x}
                              y={y}
                              width="95"
                              height={(value / max) * 250}
                              fill={graphicColors[j]}
                            />
                          </ChartMark>
                        );
                      })}
                      <text
                        x={x + 47}
                        y={278 - (columnTotal / max) * 250}
                        textAnchor="middle"
                        fontWeight="600"
                      >
                        {formatK(columnTotal)}
                      </text>
                      <text
                        x={x + 47}
                        y="316"
                        textAnchor="middle"
                        fontSize="12"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
                {analysis.breakdown.map((r, i) => (
                  <g
                    key={r.name}
                    role={exportOnly?undefined:"button"}
                    tabIndex={exportOnly?undefined:0}
                    style={{cursor:"pointer"}}
                    onClick={()=>setMix(r.name)}
                    onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setMix(r.name)}}}
                    transform={`translate(${70 + (i % 3) * 234},${355 + Math.floor(i / 3) * 26})`}
                  >
                    <rect width="10" height="10" fill={graphicColors[i]} />
                    <text x="17" y="10" fontSize="12" fill="#706f67">
                      {groupLabel(r.name)}
                    </text>
                  </g>
                ))}
              </GraphicCard>
            ))}
            {selectedMix && <dialog ref={dialog} onClose={()=>setMix("")} aria-label={groupLabel(mix)} style={{width:"min(740px,94vw)",maxHeight:"80vh",border:"1px solid #ded6c7",borderRadius:16,padding:24}}>
              <div style={{display:"flex",justifyContent:"space-between"}}><h2>{groupLabel(mix)}</h2><button onClick={()=>dialog.current?.close()} aria-label={tr("mix.close")}>×</button></div>
              <p>{monthLabel(analysis.month)} · kEUR</p>
              <div style={{overflowX:"auto"}}><table className="bu-table"><thead><tr><th>{tr("common.customer")}</th><th>{priorLabel}</th><th>{currentLabel}</th><th>{tr("graphics.forecastYear",{year:analysis.priorYear})}</th><th>{columns[2]}</th></tr></thead>
              <tbody>{selectedMix.customers.map(c=><tr key={c.name}><td>{c.name}</td><td>{detail(c.prior)}</td><td>{detail(c.current)}</td><td>—</td><td>—</td></tr>)}
              <tr><th>{groupLabel(mix)}</th>{[1,3,-1,2].map(i=><th key={i}>{i<0?"—":detail(analysis.breakdown.find(r=>r.name===mix)?.values[i]??null)}</th>)}</tr></tbody></table></div>
              <p>{tr(selectedMix.customers.length?"mix.note":"mix.empty")}</p>
            </dialog>}
            {!isOverview && <><GraphicCard
              title={tr("graphics.customerPie")}
              context={context}
              note={`${tr("graphics.pieRule")} ${sourceNote}`}
              height={410}
              table={contributionTable}
              exportTable={{
                columns: [
                  { label: tr("common.customer") },
                  { label: `${currentLabel} (kEUR)` },
                  { label: "%", format: "0.0%" },
                ],
                rows: analysis.customers.map((c) => [
                  c.name,
                  c.current,
                  metrics!.keyTotal > 0 ? c.current / metrics!.keyTotal : null,
                ]),
              }}
            >
              <DonutPlot
                rows={analysis.customers.map((c) => ({
                  name: c.name,
                  value: c.current,
                }))}
                empty={tr("graphics.customerMissing")}
                totalLabel={tr("graphics.keyTotal")}
                otherLabel={tr("graphics.other")}
              />
            </GraphicCard>
            <GraphicCard
              title={tr("graphics.customerYoY")}
              context={context}
              note={`${tr("graphics.yoyRule")} ${sourceNote}`}
              height={410}
              table={customerTable}
              exportTable={customerExport!}
            >
              {analysis.customers.map((c, i) => (
                <g key={c.name} transform={`translate(0,${24 + i * 52})`}>
                  <ChartMark
                    color="#a77a35"
                    lift={[3, 0]}
                    data={{
                      title: c.name,
                      subtitle: monthLabel(analysis.month),
                      rows: [
                        {
                          label: priorLabel,
                          value: chartAmount(c.prior, locale),
                        },
                        {
                          label: currentLabel,
                          value: chartAmount(c.current, locale),
                        },
                        {
                          label: tr("graphics.yoy"),
                          value: yoy(c.prior, c.current),
                        },
                      ],
                    }}
                    hit={
                      <rect
                        x="15"
                        y="-2"
                        width="770"
                        height="42"
                        fill="white"
                      />
                    }
                  >
                    <text x="132" y="23" textAnchor="end" fontSize="13">
                      {c.name}
                    </text>
                    <rect
                      x="148"
                      width={(c.prior / maxCustomer) * 490}
                      height="16"
                      fill="#bebbb2"
                    />
                    <rect
                      x="148"
                      y="20"
                      width={(c.current / maxCustomer) * 490}
                      height="16"
                      fill="#a77a35"
                    />
                    <text
                      x="770"
                      y="23"
                      textAnchor="end"
                      fill={c.current < c.prior ? "#a34f3d" : "#2f7a5d"}
                      fontWeight="600"
                    >
                      {yoy(c.prior, c.current)}
                    </text>
                  </ChartMark>
                </g>
              ))}
              <Legend
                labels={[
                  { name: priorLabel, color: "#bebbb2" },
                  { name: currentLabel, color: "#a77a35" },
                ]}
                y={375}
              />
            </GraphicCard></>}
          </div>
        </>
      )}
    </section>
  );
}

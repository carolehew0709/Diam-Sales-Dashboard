"use client";

import { AttainmentBars } from "./attainment-bars";
import { chartAmount, salesNumber } from "@/lib/chart-tooltip";
import { type Dashboard } from "@/lib/dashboard";
import { GraphicCard } from "./graphic-card";
import { useI18n } from "./i18n-provider";

export function MonthlySalesAttainment({
  data,
  team,
  setTeam,
}: {
  data: Dashboard;
  team: string;
  setTeam: (name: string) => void;
}) {
  const { tr, locale } = useI18n();
  const report = data.graphics.invoiceProgress;
  const selected = report?.rows.find((r) => r.team === team);
  const value = selected ?? report?.total;
  const name = selected?.team ?? tr("team.all");
  const context = report
    ? [
        report.period,
        "W" + report.week,
        tr("nav.salesOperations"),
        "DDC + DEHK",
        name,
        "kEUR",
        report.source,
      ].join(" · ")
    : tr("invoicing.unavailable");
  const actualLabel = tr("salesOps.invoiceFollowUp.approved"),
    comparisonLabel = tr("salesOps.invoiceFollowUp.forecast"),
    attainmentLabel = tr("monthlyAttainment.rate");
  const sorted = report
    ? [...report.rows].sort((a, b) => a.team.localeCompare(b.team))
    : [];
  const points = report
    ? [
        ...(selected ? [selected] : sorted).map((r) => ({
          name: r.team,
          actual: r.approved,
          plan: r.forecast,
          rate: r.rate,
        })),
        ...(selected
          ? []
          : [
              {
                name: tr("graphics.total"),
                actual: report.total.approved,
                plan: report.total.forecast,
                rate: report.total.rate,
              },
            ]),
      ]
    : [];
  return (
    <GraphicCard
      title={tr("monthlyAttainment.title")}
      context={context}
      note={tr("invoicing.rule")}
      notice={report ? tr("invoicing.rule") : undefined}
      headerAction={
        report && (
          <select
            aria-label={tr("team.label")}
            value={selected?.team ?? ""}
            onChange={(e) => setTeam(e.target.value)}
          >
            <option value="">{tr("team.all")}</option>
            {sorted.map((r) => (
              <option key={r.team}>{r.team}</option>
            ))}
          </select>
        )
      }
      summary={
        value && (
          <strong>
            {comparisonLabel} {chartAmount(value.forecast, locale)} ·{" "}
            {actualLabel} {chartAmount(value.approved, locale)} ·{" "}
            {salesNumber(value.rate, locale, 0, "percent")}
          </strong>
        )
      }
      exportTable={{
        columns: [
          { label: tr("team.label") },
          { label: `${actualLabel} (kEUR)` },
          { label: `${comparisonLabel} (kEUR)` },
          { label: attainmentLabel, format: "0.00%" },
          { label: tr("common.source") },
        ],
        rows: points.map((r) => [r.name, r.actual, r.plan, r.rate, context]),
      }}
      height={Math.max(120, points.length * 36 + 70)}
    >
      <AttainmentBars
        rows={points}
        actual={actualLabel}
        plan={comparisonLabel}
      />
    </GraphicCard>
  );
}

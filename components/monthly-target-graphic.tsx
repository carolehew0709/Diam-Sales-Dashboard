"use client";

import { useRef } from "react";
import { GraphicCard } from "./graphic-card";
import { ComboPlot } from "./graphic-plots";
import { useI18n } from "./i18n-provider";
import { useWorkbookGroup } from "./use-workbook-group";
import { months } from "@/lib/dashboard";
import { salesNumber } from "@/lib/chart-tooltip";
import { monthlyTargetPoints, type MonthlyTarget } from "@/lib/monthly-target";

export function MonthlyTargetGraphic({
  target,
  exportOnly = false,
}: {
  target: MonthlyTarget;
  exportOnly?: boolean;
}) {
  const { tr, display, locale } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(
    root,
    exportOnly
      ? null
      : () => <MonthlyTargetGraphic target={target} exportOnly />,
  );
  const points = monthlyTargetPoints(target).map((point, index) => ({
    ...point,
    label: display(months[index]),
    estimated: null,
  }));
  const source = `${target.sourceFile} · ${target.sourceSheet}!${target.sourceRange}`;
  const monthlyLabel = tr("target.monthly");
  const cumulativeLabel = tr("target.cumulative");
  const headers = [
    tr("common.month"),
    `${monthlyLabel} (kEUR)`,
    `${cumulativeLabel} (kEUR)`,
  ];
  return (
    <div className="monthly-sales-graphic primary-sales-graphic" ref={root}>
      <GraphicCard
        title={tr("target.title", { year: target.year })}
        context={`${tr("regions.China")} · ${tr("target.annual")} ${salesNumber(target.annual, locale)} kEUR`}
        note={`${tr("target.scope")} ${tr("graphics.source", { source })}`}
        height={395}
        table={
          <table className="bu-table">
            <thead>
              <tr>
                {headers.map((header) => (
                  <th key={header}>{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map(({ label, monthly, ytd }) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{salesNumber(monthly, locale, 2)}</td>
                  <td>{salesNumber(ytd, locale, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
        exportTable={{
          columns: [...headers, tr("common.source")].map((label) => ({
            label,
          })),
          rows: points.map(({ label, monthly, ytd }) => [
            label,
            monthly,
            ytd,
            source,
          ]),
        }}
      >
        <ComboPlot
          points={points}
          monthlyLabel={monthlyLabel}
          ytdLabel={cumulativeLabel}
          empty={tr("graphics.noSales")}
        />
      </GraphicCard>
    </div>
  );
}

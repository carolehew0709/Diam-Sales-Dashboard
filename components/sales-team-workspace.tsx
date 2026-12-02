"use client";

import { useRef } from "react";
import type { Dashboard } from "@/lib/dashboard";
import { useI18n } from "./i18n-provider";
import { TeamBudgetGraphic } from "./team-actual-graphics";
import { TeamPerformanceGraphic } from "./team-performance-graphic";
import { TeamCustomerMonthlyDisclosure } from "./sales-trend-workspace";
import { useWorkbookGroup } from "./use-workbook-group";
import pageStyles from "./sales-performance.module.css";
import styles from "./sales-trend-workspace.module.css";

export function SalesTeamWorkspace({
  data,
  visible,
}: {
  data: Dashboard;
  visible: Dashboard;
}) {
  const { tr } = useI18n();
  const actuals = data.graphics.teamActuals;
  const showFinanceBudget =
    actuals?.unavailable === "year" ||
    (!actuals && data.graphics.monthlyTarget !== undefined);
  const financeDetail = (
    <TeamCustomerMonthlyDisclosure
      key={data.filters.year}
      data={data}
      team={visible.filters.salesTeam ?? "all"}
      customer={visible.filters.customer ?? "all"}
      defaultOpen={showFinanceBudget}
    />
  );
  return (
    <section
      id="sales-team-section"
      className={`graphics-section ${pageStyles.section}`}
      aria-labelledby="orderbook-graphics-title"
    >
      <div className="graphics-section-heading">
        <div>
          <p className="panel-kicker">
            {tr(
              data.graphics.teamActuals
                ? "teamActual.sectionKicker"
                : "graphics.obKicker",
            )}
          </p>
          <h2 id="orderbook-graphics-title">
            {tr(
              data.graphics.teamActuals
                ? "teamActual.sectionTitle"
                : "graphics.obTitle",
            )}
          </h2>
        </div>
      </div>
      <div
        className={showFinanceBudget ? styles.budgetFirst : styles.workspace}
      >
        {showFinanceBudget && financeDetail}
        <TeamSalesGraphics data={visible} showBudget={!showFinanceBudget} />
        {!showFinanceBudget && financeDetail}
      </div>
    </section>
  );
}

function TeamSalesGraphics({
  data,
  showBudget,
  exportOnly = false,
}: {
  data: Dashboard;
  showBudget: boolean;
  exportOnly?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(
    root,
    exportOnly
      ? null
      : () => (
          <TeamSalesGraphics data={data} showBudget={showBudget} exportOnly />
        ),
  );
  return (
    <div ref={root} className="team-contribution-graphic">
      <TeamPerformanceGraphic data={data} />
      {showBudget && (
        <TeamBudgetGraphic data={data} interactive={!exportOnly} />
      )}
    </div>
  );
}

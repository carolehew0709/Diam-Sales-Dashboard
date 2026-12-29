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
  const { teamActuals: actuals, approvedTeamBudget: approved } = data.graphics;
  const showFinanceBudget =
    !approved &&
    (actuals?.unavailable === "year" ||
      (!actuals && data.graphics.monthlyTarget !== undefined));
  return (
    <section
      id="sales-team-section"
      className={`graphics-section ${pageStyles.section}`}
      aria-labelledby="orderbook-graphics-title"
    >
      <div className="graphics-section-heading">
        <div>
          <p className="panel-kicker">
            {tr(actuals ? "teamActual.sectionKicker" : "graphics.obKicker")}
          </p>
          <h2 id="orderbook-graphics-title">
            {tr(
              actuals || approved
                ? "teamActual.sectionTitle"
                : "graphics.obTitle",
            )}
          </h2>
        </div>
      </div>
      <div className={styles.workspace}>
        <TeamSalesGraphics data={visible} showBudget={false} />
        <TeamCustomerMonthlyDisclosure
          independent
          data={data}
          team="all"
          customer="all"
          defaultOpen
        />
        {!data.hasIndependentFinance && (!!visible.graphics.approvedTeamBudget || !showFinanceBudget) && (
          <TeamSalesGraphics data={visible} showBudget />
        )}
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
  const budget = showBudget && (
    <TeamBudgetGraphic data={data} interactive={!exportOnly} />
  );
  return (
    <div ref={root} className="team-contribution-graphic">
      {showBudget ? budget : <TeamPerformanceGraphic data={data} />}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import type { Dashboard } from "@/lib/dashboard";
import { useI18n } from "./i18n-provider";
import { TeamBudgetGraphic } from "./team-actual-graphics";
import { TeamPerformanceGraphic } from "./team-performance-graphic";
import { TeamCustomerMonthlySales } from "./sales-trend-workspace";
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
  const [monthlyOpen, setMonthlyOpen] = useState(false);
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
      <div className={styles.workspace}>
        <TeamSalesGraphics data={visible} />
        <details
          className="graphics-entity-details"
          open={monthlyOpen}
          onToggle={(event) => setMonthlyOpen(event.currentTarget.open)}
        >
          <summary>{tr("monthlyDetail.title")}</summary>
          {monthlyOpen && (
            <TeamCustomerMonthlySales
              data={data}
              team={visible.filters.salesTeam ?? "all"}
              customer={visible.filters.customer ?? "all"}
            />
          )}
        </details>
      </div>
    </section>
  );
}

function TeamSalesGraphics({
  data,
  exportOnly = false,
}: {
  data: Dashboard;
  exportOnly?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useWorkbookGroup(
    root,
    exportOnly ? null : () => <TeamSalesGraphics data={data} exportOnly />,
  );
  return (
    <div ref={root} className="team-contribution-graphic">
      <TeamPerformanceGraphic data={data} />
      <TeamBudgetGraphic data={data} interactive={!exportOnly} />
    </div>
  );
}

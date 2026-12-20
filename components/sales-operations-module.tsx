"use client";

import { HandCoins } from "lucide-react";
import type { SalesOperationSection } from "@/lib/routes";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";
import ops from "./sales-operations.module.css";

import { OperationsAnalysis } from "./operations-analysis";
export function SalesOperationsModule({
  section,
}: {
  section: Exclude<SalesOperationSection, "overview">;
}) {
  const { tr } = useI18n();
  if (section !== "rebate")
    return <OperationsAnalysis key={section} section={section} />;
  const dimensions = ["team.label", "common.customer", "common.month"] as const;
  return (
    <div className={styles.workspace}>
      <header className={styles.header}>
        <div>
          <h1>{tr(`salesOps.section.${section}`)}</h1>
        </div>
      </header>
      <section className={`${styles.panel} ${ops.moduleFrame}`}>
        <div className={ops.moduleHeading}>
          <HandCoins size={22} aria-hidden="true" />
          <h2>{tr("salesOps.moduleSourcePending")}</h2>
        </div>
        <ul
          className={ops.dimensionList}
          aria-label={tr("salesOps.moduleDimensions")}
        >
          {dimensions.map((dimension) => (
            <li key={dimension}>{tr(dimension)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

"use client";

import {
  Boxes,
  ClipboardList,
  Coins,
  HandCoins,
  PackageCheck,
  Truck,
} from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import type { SalesOperationSection } from "@/lib/routes";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";
import ops from "./sales-operations.module.css";

const modules = {
  "goods-on-the-way": {
    icon: Truck,
    dimensions: ["common.entity", "team.label", "common.month"],
    entities: "DEHK · DDC",
  },
  "finished-goods": {
    icon: PackageCheck,
    dimensions: ["team.label", "common.month"],
    entities: "DDC",
  },
  "stock-reserve": {
    icon: Boxes,
    dimensions: ["team.label", "common.customer", "common.month"],
  },
  rebate: {
    icon: HandCoins,
    dimensions: ["team.label", "common.customer", "common.month"],
  },
  exchange: {
    icon: Coins,
    dimensions: ["team.label", "common.customer", "common.month"],
  },
  freight: {
    icon: ClipboardList,
    dimensions: ["team.label", "common.month"],
    measures: [
      "salesOps.freightLogisticsInvoice",
      "salesOps.freightSalesInvoice",
      "salesOps.freightSurplus",
    ],
  },
} satisfies Record<
  Exclude<SalesOperationSection, "overview">,
  {
    icon: typeof Truck;
    dimensions: MessageKey[];
    entities?: string;
    measures?: MessageKey[];
  }
>;

export function SalesOperationsModule({
  section,
}: {
  section: Exclude<SalesOperationSection, "overview">;
}) {
  const { tr } = useI18n();
  const config = modules[section];
  const Icon = config.icon;
  return (
    <div className={styles.workspace}>
      <header className={styles.header}>
        <div>
          <h1>{tr(`salesOps.section.${section}`)}</h1>
          {"entities" in config && <p>{config.entities}</p>}
        </div>
      </header>
      <section className={`${styles.panel} ${ops.moduleFrame}`}>
        <div className={ops.moduleHeading}>
          <Icon size={22} aria-hidden="true" />
          <h2>{tr("salesOps.moduleSourcePending")}</h2>
        </div>
        <ul
          className={ops.dimensionList}
          aria-label={tr("salesOps.moduleDimensions")}
        >
          {config.dimensions.map((dimension) => (
            <li key={dimension}>{tr(dimension)}</li>
          ))}
        </ul>
        {"measures" in config && (
          <ul
            className={ops.freightMeasures}
            aria-label={tr("salesOps.freightComparison")}
          >
            {config.measures.map((measure) => (
              <li key={measure}>{tr(measure)}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

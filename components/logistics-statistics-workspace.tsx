"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import { entities } from "@/lib/entities";
import { canView } from "@/lib/permissions";
import { pagePath } from "@/lib/routes";
import type { User } from "@/lib/types";
import layout from "./shipment-register.module.css";
import styles from "./domestic-freight-workspace.module.css";

const DomesticFreight = dynamic(() => import("./domestic-freight-workspace"));
const ShipmentRegister = dynamic(() => import("./shipment-register-workspace"));
const ddc = entities.find((entity) => entity.id === "ddc")!;
const sections = [
  { id: "international", label: "domesticFreight.international" },
  { id: "domestic", label: "domesticFreight.title" },
  { id: "international-courier", label: "logistics.internationalCourier" },
  { id: "domestic-courier", label: "logistics.domesticCourier" },
  { id: "international-import", label: "logistics.internationalImport" },
] as const;

export default function LogisticsStatisticsWorkspace({ user }: { user: User }) {
  const { locale, tr } = useI18n();
  const scope = useSearchParams().get("scope");
  const allowed = sections.filter(({ id }) => id !== "domestic" || canView(user, ddc));
  const section = allowed.find(({ id }) => id === scope) ?? allowed[0];
  const base = pagePath(locale, "logistics-statistics");
  const tabs = (
    <nav className={styles.tabs} aria-label={tr("shipment.title")}>
      {allowed.map(({ id, label }) => (
        <Link
          key={id}
          className={layout.secondary}
          href={id === "international" ? base : `${base}?scope=${id}`}
          aria-current={section.id === id ? "page" : undefined}
          scroll={false}
        >
          {tr(label)}
        </Link>
      ))}
    </nav>
  );
  if (section.id === "domestic") return <DomesticFreight tabs={tabs} />;
  if (section.id !== "international-import") return <ShipmentRegister key={section.id} register={section.id} tabs={tabs} />;
  return (
    <main className={layout.page}>
      <header className={layout.heading}>
        <h1>{tr(section.label)}</h1>
      </header>
      {tabs}
      <section className={layout.panel}>
        <p className={layout.muted}>{tr("logistics.fieldsPending")}</p>
      </section>
    </main>
  );
}

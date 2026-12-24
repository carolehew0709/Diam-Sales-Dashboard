"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { LayoutDashboard, Download, Package, PackageOpen, PlaneTakeoff, Truck } from "lucide-react";
import { useRouter,useSearchParams } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import { entities } from "@/lib/entities";
import { canView } from "@/lib/permissions";
import { pagePath } from "@/lib/routes";
import type { User } from "@/lib/types";
import layout from "./shipment-register.module.css";
import styles from "./domestic-freight-workspace.module.css";

const Overview = dynamic(() => import("./logistics-overview"));
const DomesticFreight = dynamic(() => import("./domestic-freight-workspace"));
const ShipmentRegister = dynamic(() => import("./shipment-register-workspace"));
const ddc = entities.find((entity) => entity.id === "ddc")!;
const sections = [
  { id: "overview", label: "logistics.overview", icon: LayoutDashboard },
  { id: "international", label: "domesticFreight.international", icon: PlaneTakeoff },
  { id: "domestic", label: "domesticFreight.title", icon: Truck },
  { id: "international-courier", label: "logistics.internationalCourier", icon: PackageOpen },
  { id: "domestic-courier", label: "logistics.domesticCourier", icon: Package },
  { id: "international-import", label: "logistics.internationalImport", icon: Download },
] as const;

export default function LogisticsStatisticsWorkspace({ user }: { user: User }) {
  const { locale, tr } = useI18n();
  const router=useRouter();
  const scope = useSearchParams().get("scope");
  const allowed = sections.filter(({ id }) => id !== "domestic" || canView(user, ddc));
  const section = allowed.find(({ id }) => id === scope) ?? allowed[0];
  const base = pagePath(locale, "logistics-statistics");
  const tabs = (
    <nav className={styles.tabs} aria-label={tr("shipment.title")}>
      <select aria-label={tr("ux.more")} className="ux-mobile ux-logistics" value={section.id} onChange={e=>router.push(e.target.value==="overview"?base:base+"?scope="+e.target.value)}>
      {allowed.map(({id,label})=><option key={id} value={id}>{tr(label)}{id==="international-import"?" · "+tr("ux.pending"):""}</option>)}
      </select>
      {allowed.map(({ id, label, icon: Icon }) => (
        <Link
          key={id}
          className={styles.tab}
          href={id === "overview" ? base : `${base}?scope=${id}`}
          aria-current={section.id === id ? "page" : undefined}
          scroll={false}
        >
          <Icon size={17} aria-hidden />
          {tr(label)}{id==="international-import" && <small> · {tr("ux.pending")}</small>}
        </Link>
      ))}
    </nav>
  );
  if (section.id === "overview") return <Overview tabs={tabs} />;
  if (section.id === "domestic") return <DomesticFreight tabs={tabs} />;
  if (section.id !== "international-import") return <ShipmentRegister key={section.id} register={section.id} tabs={tabs} />;
  return (
    <main className={layout.page}>
      {tabs}
      <header className={layout.heading}>
        <h1>{tr(section.label)}</h1>
      </header>
      <section className={layout.panel}>
        <p className={layout.muted}>{tr("logistics.fieldsPending")}</p>
      </section>
    </main>
  );
}

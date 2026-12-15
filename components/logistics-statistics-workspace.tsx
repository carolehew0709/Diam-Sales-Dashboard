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
const InternationalRegister = dynamic(() => import("./shipment-register-workspace"));
const ddc = entities.find((entity) => entity.id === "ddc")!;

export default function LogisticsStatisticsWorkspace({ user }: { user: User }) {
  const { locale, tr } = useI18n();
  const scope = useSearchParams().get("scope");
  const showDomestic = canView(user, ddc);
  const domestic = showDomestic && scope === "domestic";
  const base = pagePath(locale, "logistics-statistics");
  const tabs = showDomestic ? (
    <nav className={styles.tabs} aria-label={tr("shipment.title")}>
      <Link className={layout.secondary} href={base} aria-current={domestic ? undefined : "page"} scroll={false}>
        {tr("domesticFreight.international")}
      </Link>
      <Link className={layout.secondary} href={`${base}?scope=domestic`} aria-current={domestic ? "page" : undefined} scroll={false}>
        {tr("domesticFreight.title")}
      </Link>
    </nav>
  ) : null;
  return domestic ? <DomesticFreight tabs={tabs} /> : <InternationalRegister tabs={tabs} />;
}

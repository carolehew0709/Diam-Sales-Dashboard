import { useEffect, useState } from "react";
import Link from "next/link";
import { hasReceivablesAccess } from "@/lib/receivables";
import { History } from "lucide-react";
import { useI18n } from "./i18n-provider";
import type { User } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n";
import { canAccessPage } from "@/lib/permissions";
import { pagePath, salesPageLabels, type Page } from "@/lib/routes";
const names: Partial<Record<Page, MessageKey>> = {
  ...salesPageLabels,
  "ar-aging": "ar.title",
  pipeline: "pipeline.title",
  "sales-operations": "nav.salesOperations",
  "engineering-dashboard": "departments.engineeringDashboard",
  "freight-quotation": "freight.title",
  "logistics-statistics": "shipment.title",
  quotation: "quote.title",
};
export function RecentModules({ user, page }: { user: User; page: Page }) {
  const { locale, tr } = useI18n();
  const [recent, setRecent] = useState<Page[]>([]);
  useEffect(() => {
    try {
      const key = "diam.recent." + user.id;
      const value = JSON.parse(sessionStorage.getItem(key) || "[]");
      const valid: Page[] = Array.isArray(value)
        ? value.filter(
            (p) =>
              typeof p === "string" &&
              Object.hasOwn(names, p) &&
              canAccessPage(user, p as Page),
          )
        : [];
      const next =
        names[page] && canAccessPage(user, page)
          ? [page, ...valid.filter((p) => p !== page)].slice(0, 4)
          : valid;
      setRecent(next);
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      setRecent([]);
    }
  }, [user, page]);
  if (page !== "home" || !recent.length) return null;
  return (
    <nav className="ux-recent" aria-label={tr("ux.recent")}>
      <History size={16} />
      <strong>{tr("ux.recent")}</strong>
      {recent
        .filter(
          (p) =>
            canAccessPage(user, p) &&
            (p !== "ar-aging" || hasReceivablesAccess(user)),
        )
        .map((p) => (
          <Link key={p} href={pagePath(locale, p)}>
            {tr(names[p]!)}
          </Link>
        ))}
    </nav>
  );
}

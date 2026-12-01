"use client";

import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Calculator,
  GitBranch,
  Truck,
  WalletCards,
} from "lucide-react";
import { hasReceivablesAccess } from "@/lib/receivables";
import { canAccessModule } from "@/lib/permissions";
import { useI18n } from "@/components/i18n-provider";
import { pagePath } from "@/lib/routes";
import type { User } from "@/lib/types";
import styles from "./commercial.module.css";

export function WorkspaceHome({ user }: { user: User }) {
  const { tr, locale } = useI18n();
  return (
    <main className="workspace-home">
      <header className={styles.header}>
        <div>
          <h1>{tr("home.title")}</h1>
          <p>{tr("home.welcome", { name: user.name })}</p>
        </div>
      </header>
      <section className={styles.homeModules} aria-label={tr("home.modules")}>
        <div className="home-module-grid">
          {canAccessModule(user, "overview") && (
            <Link
              className="home-module-card"
              href={pagePath(locale, "overview")}
              aria-labelledby="home-sales-title"
              aria-describedby="home-sales-description"
            >
              <div className="home-card-top">
                <span className="home-module-icon">
                  <BarChart3 size={28} strokeWidth={1.6} aria-hidden="true" />
                </span>
              </div>
              <h3 id="home-sales-title">{tr("nav.performance")}</h3>
              <p id="home-sales-description">{tr("home.salesDescription")}</p>
              <div className="home-card-footer">
                <span>{tr("home.openSales")}</span>
                <span className="home-card-action">
                  <ArrowRight size={19} aria-hidden="true" />
                </span>
              </div>
            </Link>
          )}
          {hasReceivablesAccess(user) && (
            <Link
              className="home-module-card"
              href={pagePath(locale, "ar-aging")}
              aria-labelledby="home-ar-title"
              aria-describedby="home-ar-description"
            >
              <div className="home-card-top">
                <span className="home-module-icon">
                  <WalletCards size={28} strokeWidth={1.6} aria-hidden="true" />
                </span>
              </div>
              <h3 id="home-ar-title">{tr("ar.title")}</h3>
              <p id="home-ar-description">{tr("ar.homeDescription")}</p>
              <div className="home-card-footer">
                <span>{tr("ar.homeOpen")}</span>
                <span className="home-card-action">
                  <ArrowRight size={19} aria-hidden="true" />
                </span>
              </div>
            </Link>
          )}
          {(
            [
              { route: "pipeline", key: "pipeline", icon: GitBranch },
              { route: "sales-operations", key: "salesOps", icon: Truck },
            ] as const
          )
            .filter(({ route }) => canAccessModule(user, route))
            .map(({ route, key, icon: Icon }) => (
              <Link
                key={route}
                className="home-module-card"
                href={pagePath(locale, route)}
                aria-labelledby={`home-${route}-title`}
                aria-describedby={`home-${route}-description`}
              >
                <div className="home-card-top">
                  <span className="home-module-icon">
                    <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                </div>
                <h3 id={`home-${route}-title`}>{tr(`${key}.title`)}</h3>
                <p id={`home-${route}-description`}>
                  {tr(`${key}.homeDescription`)}
                </p>
                <div className="home-card-footer">
                  <span>{tr(`${key}.open`)}</span>
                  <span className="home-card-action">
                    <ArrowRight size={19} aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          {canAccessModule(user, "quotation") && (
            <Link
              className="home-module-card"
              href={pagePath(locale, "quotation")}
              aria-labelledby="home-quote-title"
              aria-describedby="home-quote-description"
            >
              <div className="home-card-top">
                <span className="home-module-icon">
                  <Calculator size={28} strokeWidth={1.6} aria-hidden="true" />
                </span>
              </div>
              <h3 id="home-quote-title">{tr("quote.title")}</h3>
              <p id="home-quote-description">{tr("quote.homeDescription")}</p>
              <div className="home-card-footer">
                <span>{tr("quote.open")}</span>
                <span className="home-card-action">
                  <ArrowRight size={19} aria-hidden="true" />
                </span>
              </div>
            </Link>
          )}
        </div>
      </section>
      <footer className="home-footer">
        <span>{tr("home.footerBrand")}</span>
        <span>{tr("home.footerNote")}</span>
      </footer>
    </main>
  );
}

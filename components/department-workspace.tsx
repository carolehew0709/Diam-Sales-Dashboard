"use client";

import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Calculator,
  DraftingCompass,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";
import { canAccessDepartment } from "@/lib/permissions";
import {
  departmentPages,
  pagePath,
  type DepartmentPage,
  type Page,
} from "@/lib/routes";
import type { User } from "@/lib/types";
import styles from "./commercial.module.css";
import departmentStyles from "./department-workspace.module.css";

const departments = {
  sales: {
    title: "departments.sales",
    description: "departments.salesDescription",
    icon: BarChart3,
  },
  engineering: {
    title: "departments.engineering",
    description: "departments.engineeringDescription",
    icon: DraftingCompass,
  },
  logistics: {
    title: "departments.logistics",
    description: "departments.logisticsDescription",
    icon: Truck,
  },
  "extra-tools": {
    title: "departments.extraTools",
    description: "departments.extraToolsDescription",
    icon: Wrench,
  },
} as const;

type Landing = Exclude<DepartmentPage, "sales"> | "engineering-dashboard";

export function DepartmentWorkspace({
  user,
  department,
}: {
  user: User;
  department?: Landing;
}) {
  const { tr, locale } = useI18n();

  if (department) {
    const isEngineeringDashboard = department === "engineering-dashboard";
    const {
      title,
      description,
      icon: Icon,
    } = departments[isEngineeringDashboard ? "engineering" : department];
    return (
      <main className="workspace-home">
        <header className={styles.header}>
          <div>
            <h1 id="department-title">
              {tr(
                isEngineeringDashboard
                  ? "departments.engineeringDashboard"
                  : title,
              )}
            </h1>
            <p>{tr(description)}</p>
          </div>
        </header>
        {department === "engineering" || department === "extra-tools" ? (
          <nav
            className={`home-module-grid ${departmentStyles.grid}`}
            aria-labelledby="department-title"
          >
            {department === "engineering" ? (
              <WorkspaceCard
                page="engineering-dashboard"
                title="departments.engineeringDashboard"
                description="departments.engineeringDescription"
                icon={DraftingCompass}
                pending
              />
            ) : (
              <WorkspaceCard
                page="quotation"
                title="quote.title"
                description="quote.homeDescription"
                icon={Calculator}
              />
            )}
          </nav>
        ) : (
          <section className={`${styles.panel} ${departmentStyles.empty}`}>
            <span className="home-module-icon">
              <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <div>
              <h2>{tr("departments.inPreparation")}</h2>
              <Link
                href={pagePath(
                  locale,
                  isEngineeringDashboard ? "engineering" : "home",
                )}
              >
                {tr(
                  isEngineeringDashboard
                    ? "departments.backToEngineering"
                    : "departments.back",
                )}
              </Link>
            </div>
          </section>
        )}
      </main>
    );
  }

  return (
    <main className="workspace-home">
      <header className={styles.header}>
        <div>
          <h1 id="department-title">{tr("departments.title")}</h1>
        </div>
      </header>
      <nav
        className={`home-module-grid ${departmentStyles.grid}`}
        aria-labelledby="department-title"
      >
        {departmentPages
          .filter((page) => canAccessDepartment(user, page))
          .map((page) => (
            <WorkspaceCard
              key={page}
              page={page}
              {...departments[page]}
              pending={page === "logistics"}
            />
          ))}
      </nav>
    </main>
  );
}

function WorkspaceCard({
  page,
  title,
  description,
  icon: Icon,
  pending = false,
}: {
  page: Page;
  title: MessageKey;
  description: MessageKey;
  icon: LucideIcon;
  pending?: boolean;
}) {
  const { tr, locale } = useI18n();
  return (
    <Link
      className={`home-module-card ${departmentStyles.card}`}
      href={pagePath(locale, page)}
      aria-labelledby={`department-${page}-title`}
      aria-describedby={`department-${page}-description`}
    >
      <div className="home-card-top">
        <span className="home-module-icon">
          <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
        </span>
        <ArrowRight size={19} className="home-card-arrow" aria-hidden="true" />
      </div>
      <h2 id={`department-${page}-title`}>{tr(title)}</h2>
      <p id={`department-${page}-description`}>
        {tr(description)}
        {pending && (
          <span className={departmentStyles.status}>
            {tr("departments.inPreparation")}
          </span>
        )}
      </p>
    </Link>
  );
}

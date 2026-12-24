"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import Image from "next/image";
import {useRouter} from "next/navigation";
import Link, { useLinkStatus } from "next/link";
import { ChevronDown, FileUp, House } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import {
  departmentPages,
  isDepartmentPage,
  isSalesPage,
  pagePath,
  pipelineSections,
  pipelineSectionLabels,
  pipelineSectionPath,
  salesOperationSections,
  salesOperationSectionPath,
  salesPageLabels,
  salesPages,
  type DepartmentPage,
  type Page,
  type PipelineSection,
  type SalesOperationSection,
} from "@/lib/routes";
import {
  canAccessDepartment,
  canAccessModule,
  canAccessPage,
  canAccessSuppliersPortal,
  canExportData,
} from "@/lib/permissions";
import { hasReceivablesAccess } from "@/lib/receivables";
import { hasPipelineAccess } from "@/lib/pipeline";
import type { User } from "@/lib/types";
import { useDashboardNavigation } from "./use-dashboard-navigation";
import { AccountMenu } from "./account-menu";
import { LanguageSwitcher } from "./language-switcher";
import { ExportAccess } from "./export-access";
import styles from "./dashboard-shell.module.css";

type Workspace = DepartmentPage | "suppliers-portal";
type Disclosure = "workspace" | "module";
type NavLink = {
  href: string;
  label: string;
  current?: "page" | "location";
};

const workspaceLabels: Record<Workspace, MessageKey> = {
  sales: "departments.sales",
  engineering: "departments.engineering",
  logistics: "departments.logistics",
  "extra-tools": "departments.extraTools",
  "suppliers-portal": "suppliers.title",
};

function workspaceForPage(page: Page): Workspace | undefined {
  if (isDepartmentPage(page) || page === "suppliers-portal") return page;
  if (page === "engineering-dashboard") return "engineering";
  if (page === "quotation") return "extra-tools";
  if (page === "freight-quotation" || page === "logistics-statistics") return "logistics";
  if (
    isSalesPage(page) ||
    page === "ar-aging" ||
    page === "pipeline" ||
    page === "sales-operations" ||
    page === "analysis" ||
    page === "business-units" ||
    page === "admin" ||
    page === "imports"
  )
    return "sales";
}

function LinkLabel({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return <span data-pending={pending || undefined}>{label}</span>;
}

function NavigationLinks({
  links,
  navigate,
}: {
  links: NavLink[];
  navigate: (href: string) => void;
}) {
  return links.map(({ href, label, current }) => (
    <Link
      key={href}
      href={href}
      scroll={false}
      aria-current={current}
      onNavigate={() => navigate(href)}
    >
      <LinkLabel label={label} />
    </Link>
  ));
}

function HeaderDisclosure({
  label,
  value,
  links,
  className,
  open,
  onToggle,
  onClose,
  navigate,
}: {
  label: string;
  value: string;
  links: NavLink[];
  className: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  navigate: (href: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, onClose]);

  return (
    <div
      ref={root}
      className={`${styles.disclosure} ${className}`}
      onBlur={(event) => {
        if (
          open &&
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          onClose();
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={styles.disclosureButton}
        aria-label={`${label} · ${value}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
      >
        <span className={styles.disclosureText}>
          <small>{label}</small>
          <span>{value}</span>
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <nav id={id} className={styles.popover} aria-label={label} hidden={!open}>
        {open && (
          <NavigationLinks
            links={links}
            navigate={(href) => {
              trigger.current?.focus({ preventScroll: true });
              navigate(href);
            }}
          />
        )}
      </nav>
    </div>
  );
}

export function DashboardShell({
  user,
  onLogout,
  page,
  fromPage,
  pipelineSection = "overview",
  salesOperationSection = "overview",
  salesExport,
  children,
}: {
  user: User;
  onLogout: () => Promise<void>;
  page: Page;
  fromPage?: Page;
  pipelineSection?: PipelineSection;
  salesOperationSection?: SalesOperationSection;
  salesExport?: ReactNode;
  children: ReactNode;
}) {
  const { tr, locale } = useI18n();
  const router=useRouter();
  const { header, prepareNavigation } = useDashboardNavigation(page, locale);
  const route = `${locale}/${page}/${pipelineSection}/${salesOperationSection}/${fromPage ?? ""}`;
  const [disclosure, setDisclosure] = useState<{
    route: string;
    kind: Disclosure;
  }>();
  const open = disclosure?.route === route ? disclosure.kind : undefined;
  const close = () => setDisclosure(undefined);
  const disclosureState = (kind: Disclosure) => ({
    open: open === kind,
    onToggle: () => setDisclosure(open === kind ? undefined : { route, kind }),
    onClose: close,
  });
  const navigate = (href: string) => {
    close();
    prepareNavigation(href);
  };

  const sourcePage = page === "imports" ? (fromPage ?? "overview") : page;
  const sourceWorkspace = workspaceForPage(sourcePage);
  const workspaces: Workspace[] = departmentPages.filter((name) =>
    canAccessDepartment(user, name),
  );
  if (canAccessSuppliersPortal(user)) workspaces.push("suppliers-portal");
  const workspace =
    sourceWorkspace && workspaces.includes(sourceWorkspace)
      ? sourceWorkspace
      : undefined;
  const workspaceLinks: NavLink[] = workspaces.map((target) => ({
    href: pagePath(locale, target),
    label: tr(workspaceLabels[target]),
    current:
      page === target
        ? "page"
        : sourceWorkspace === target
          ? "location"
          : undefined,
  }));

  const salesAccess = canAccessModule(user, "overview");
  const pipelineAccess = hasPipelineAccess(user);
  const onSalesPage = isSalesPage(sourcePage);
  const pipeline = sourcePage === "pipeline";
  const quotation = page === "quotation";
  const moduleLink = (
    target: Page,
    label: MessageKey,
    active = sourcePage === target,
  ): NavLink => ({
    href: pagePath(locale, target),
    label: tr(label),
    current: active
      ? page === target &&
        (!pipeline || pipelineSection === "overview") &&
        (page !== "sales-operations" || salesOperationSection === "overview")
        ? "page"
        : "location"
      : undefined,
  });
  const moduleLinks =
    workspace === "sales"
      ? [
          ...(salesAccess
            ? [moduleLink("overview", "nav.performance", onSalesPage)]
            : []),
          ...(hasReceivablesAccess(user)
            ? [moduleLink("ar-aging", "ar.nav")]
            : []),
          ...(pipelineAccess ? [moduleLink("pipeline", "pipeline.title")] : []),
          ...(canAccessModule(user, "sales-operations")
            ? [moduleLink("sales-operations", "nav.salesOperations")]
            : []),
        ]
      : workspace === "engineering" &&
          canAccessModule(user, "engineering-dashboard")
        ? [
            moduleLink(
              "engineering-dashboard",
              "departments.engineeringDashboard",
            ),
          ]
        : workspace === "extra-tools" && canAccessModule(user, "quotation")
          ? [moduleLink("quotation", "quote.title")]
          : workspace === "logistics"
            ? [
                ...(canAccessPage(user, "freight-quotation")
                  ? [moduleLink("freight-quotation", "freight.title")]
                  : []),
                ...(canAccessPage(user, "logistics-statistics")
                  ? [moduleLink("logistics-statistics", "shipment.title")]
                  : []),
              ]
            : [];
  const sectionLinks =
    isSalesPage(page) && salesAccess
      ? salesPages.map((section) => ({
          href: pagePath(locale, section),
          label: salesPageLabels[section],
          active: page === section,
        }))
      : page === "pipeline" && pipelineAccess
        ? pipelineSections.map((section) => ({
            href: pipelineSectionPath(locale, section),
            label: pipelineSectionLabels[section],
            active: pipelineSection === section,
          }))
        : page === "sales-operations" && canAccessPage(user, page)
          ? salesOperationSections.map((section) => ({
              href: salesOperationSectionPath(locale, section),
              label: `salesOps.section.${section}` as const,
              active: salesOperationSection === section,
            }))
          : [];
  const currentModule = moduleLinks.find(({ current }) => current)?.label;
  const showImport =
    sourceWorkspace === "sales" &&
    workspace === "sales" &&
    page !== "sales" &&
    page !== "pipeline" &&
    page !== "sales-operations" &&
    ["superadmin", "region_admin", "editor"].includes(user.role);
  const importHref =
    pagePath(locale, "imports") +
    `?from=${sourcePage === "ar-aging" || onSalesPage ? sourcePage : "overview"}`;
  const homeHref = pagePath(locale, "home");

  return (
    <ExportAccess.Provider value={canExportData(user)}>
      <header
        className={`topbar dashboard-header ${styles.header}`}
        ref={header}
      >
        <div className={styles.controls}>
          <Link
            className={styles.home}
            href={homeHref}
            scroll={false}
            aria-label={`DIAM · ${tr("nav.home")}`}
            aria-current={page === "home" ? "page" : undefined}
            onNavigate={() => navigate(homeHref)}
          >
            <Image
              className={styles.logo}
              src="/diam-logo.png"
              width={92}
              height={30}
              alt=""
            />
            <span className={styles.homeLabel}>
              <House size={14} aria-hidden="true" />
              <span>{tr("nav.home")}</span>
            </span>
          </Link>
          <div className={`topbar-actions ${styles.actions}`}>
            {showImport && (
              <Link
                className="import-data"
                href={importHref}
                scroll={false}
                onNavigate={() => navigate(importHref)}
                title={tr("nav.import")}
                aria-label={tr("nav.import")}
              >
                <FileUp size={15} aria-hidden="true" />
                <span>{tr("nav.import")}</span>
              </Link>
            )}
            {salesExport}
            {quotation && canAccessModule(user, "quotation") && (
              <button
                type="button"
                className="import-data apac-button"
                aria-label={tr("quote.importExcel")}
                title={tr("quote.importExcel")}
                onClick={() =>
                  document.getElementById("quotation-workbook-file")?.click()
                }
              >
                <FileUp size={15} aria-hidden="true" />
                <span>{tr("quote.importExcel")}</span>
              </button>
            )}
            <AccountMenu user={user} onLogout={onLogout} />
            <LanguageSwitcher />
          </div>
        </div>
        {workspaces.length > 0 && (
          <div className={styles.navigation}>
            <HeaderDisclosure
              {...disclosureState("workspace")}
              className={styles.workspace}
              label={tr("nav.workspace")}
              value={tr(
                workspace ? workspaceLabels[workspace] : "nav.chooseWorkspace",
              )}
              links={workspaceLinks}
              navigate={navigate}
            />
            {moduleLinks.length > 0 && (
              <>
                <nav
                  className={styles.moduleNav}
                  aria-label={tr("nav.modules")}
                >
                  <NavigationLinks links={moduleLinks} navigate={navigate} />
                </nav>
                <HeaderDisclosure
                  {...disclosureState("module")}
                  className={styles.compactModule}
                  label={tr("nav.module")}
                  value={currentModule ?? tr("nav.chooseModule")}
                  links={moduleLinks}
                  navigate={navigate}
                />
              </>
            )}
          </div>
        )}
        {sectionLinks.length > 0 && (
          <nav
            className="topnav"
            aria-label={tr(
              page === "pipeline"
                ? "pipeline.title"
                : page === "sales-operations"
                  ? "nav.salesOperations"
                  : "nav.performance",
            )}
          >
            {sectionLinks.length>3 && <select className="ux-section-select" aria-label={tr("ux.more")} value={sectionLinks.find(s=>s.active)?.href ?? ""} onChange={e=>{const href=e.target.value;if(page==="sales-operations") navigate(href);else window.scrollTo({top:0,behavior:"instant"});router.push(href,{scroll:false})}}>
              {sectionLinks.map(({href,label})=><option key={href} value={href}>{tr(label)}</option>)}
            </select>}
            <span className="topnav-links">
              {sectionLinks.map(({ href, label, active }) => (
                <Link
                  key={href}
                  href={href}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  onNavigate={() => {
                    if (page === "sales-operations") navigate(href);
                    else if (!active)
                      window.scrollTo({ top: 0, behavior: "instant" });
                  }}
                >
                  {tr(label)}
                </Link>
              ))}
            </span>
          </nav>
        )}
      </header>
      {children}
    </ExportAccess.Provider>
  );
}

"use client";

import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  CalendarDays,
  ChevronRight,
  Download,
  FileUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useI18n } from "./i18n-provider";
import { ExportAccess } from "./export-access";
import {
  EngineeringChartSet,
  EngineeringShares,
  type EngineeringBar,
} from "./engineering-charts";
import {
  engineeringPhotoUrl,
  ProjectRow,
  type EngineeringOpenPhoto,
} from "./engineering-project-row";
import { ChartWorkbookExport } from "./chart-workbook-export";
import styles from "./engineering-app.module.css";
import listStyles from "./engineering-list.module.css";
import type { MessageKey } from "@/lib/i18n";
import { pagePath } from "@/lib/routes";
import {
  engineeringProjects,
  engineeringProjectTotals,
  summaryStatuses,
  ongoingBrands,
  brandShares,
  engineeringEngineer,
  engineeringFilterQuery,
  engineeringItems,
  engineeringSourcePeriods,
  engineeringStage,
  engineeringTeams,
  engineeringTiming,
  engineeringTimezone,
  engineeringViews,
  filterEngineeringItems,
  isEngineeringTeamId,
  type EngineeringFilters,
  type EngineeringItem,
  type EngineeringMetric,
  type EngineeringSnapshot,
  type EngineeringTeamId,
  type EngineeringView,
} from "@/lib/engineering";

type Dashboard = {
  businessDate: string;
  revision: number;
  teams: EngineeringTeamId[];
  snapshots: EngineeringSnapshot[];
  canImport: boolean;
};

const allEngineers = "*";
const countdownOptions = engineeringTiming.slice(0, 4);
const defaultFilters: EngineeringFilters = { view: "team" };
const sourceRowKey = ({ snapshot, row }: EngineeringItem, sourceRow: number) =>
  `${snapshot.id}:${row.sourceSheet ?? snapshot.sheet}:${sourceRow}`;
const engineeringLabel = (key: string) => `engineering.${key}` as MessageKey;

export function EngineeringApp() {
  const { tr, locale } = useI18n();
  const canExport = useContext(ExportAccess);
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState<EngineeringFilters>(defaultFilters);
  const [pageSize, setPageSize] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(max-width:720px)").matches
      ? 5
      : 25,
  );
  const [page, setPage] = useState(1);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [workloadOpen, setWorkloadOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [openPhoto, setOpenPhoto] = useState<EngineeringOpenPhoto>();
  const list = useRef<HTMLElement>(null);
  const overview = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const activeLoad = useRef<AbortController>();

  const load = useCallback(async () => {
    activeLoad.current?.abort();
    const controller = new AbortController();
    activeLoad.current = controller;
    try {
      const response = await fetch("/api/engineering", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setDashboard(undefined);
          dialog.current?.close();
        }
        throw new Error();
      }
      const result: Dashboard = await response.json();
      if (controller.signal.aborted) return;
      setDashboard((current) =>
        current?.revision === result.revision &&
        current.businessDate === result.businessDate &&
        current.canImport === result.canImport &&
        current.teams.join(",") === result.teams.join(",")
          ? current
          : result,
      );
      setFailed(false);
      setFilters((current) =>
        current.team && !result.teams.includes(current.team)
          ? { view: current.view }
          : current,
      );
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    // The server owns the business date. Recheck shortly after Singapore midnight
    // while the view is open, including when a device clock differs from the server.
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      activeLoad.current?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  useEffect(() => {
    if (openPhoto && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [openPhoto]);

  useEffect(() => {
    const element = toolbar.current;
    if (!element) return;
    const measure = () =>
      workspace.current?.style.setProperty(
        "--engineering-toolbar-height",
        `${element.offsetHeight}px`,
      );
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => observer.disconnect();
  }, [dashboard?.teams.length]);

  const items = useMemo(
    () =>
      dashboard
        ? engineeringItems(dashboard.snapshots, dashboard.businessDate)
        : [],
    [dashboard],
  );
  const teams = dashboard?.teams ?? [];
  const sourcePeriods = engineeringSourcePeriods(
    teams,
    dashboard?.snapshots ?? [],
  );
  const lateCompletions = (dashboard?.snapshots ?? [])
    .map((snapshot) => ({
      team: snapshot.teamId,
      count: snapshot.rows.filter((row) =>
        row.review.includes("completionAfterCutoff"),
      ).length,
    }))
    .filter(({ count }) => count > 0);
  const primary = useMemo(
    () => filterEngineeringItems(items, defaultFilters),
    [items],
  );
  const scope = useMemo(
    () => filterEngineeringItems(items, { ...filters, metric: undefined }),
    [items, filters],
  );
  const allProjects = useMemo(() => engineeringProjects(primary), [primary]);
  const totals = useMemo(
    () => engineeringProjectTotals(allProjects),
    [allProjects],
  );
  const comparison = teams.map((teamId) => ({
    teamId,
    ...engineeringProjectTotals(
      allProjects.filter((p) => p.lead.snapshot.teamId === teamId),
    ),
  }));
  const projects = useMemo(() => engineeringProjects(scope), [scope]);
  const brands = useMemo(() => ongoingBrands(projects), [projects]);
  const sourceReview = filterEngineeringItems(items, {
    view: "team",
    team: filters.team,
    metric: { by: "sourceReview", value: "review" },
  });
  const rows = filters.metric ? filterEngineeringItems(items, filters) : scope;
  const groupList =
    filters.view !== "completed" &&
    (!filters.metric ||
      ["portfolio", "brand", "summaryStatus"].includes(filters.metric.by));
  const listProjects = groupList
    ? rows === scope
      ? projects
      : engineeringProjects(rows)
    : [];
  const members = new Map(listProjects.map((p) => [p.lead.row.id, p.members]));
  const filtered = groupList ? listProjects.map((p) => p.lead) : rows;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const teamRows =
    filters.view === "completed" || filters.view === "key"
      ? filterEngineeringItems(items, {
          view: filters.view,
          team: filters.team,
        })
      : primary.filter(
          ({ snapshot }) => !filters.team || snapshot.teamId === filters.team,
        );
  const engineerNames = new Map<string, string>();
  for (const { row } of teamRows) {
    const key = engineeringEngineer(row.engineer);
    if (!engineerNames.has(key))
      engineerNames.set(
        key,
        row.engineer?.trim() || tr("engineering.unassigned"),
      );
  }
  const related = useMemo(() => {
    const grouped = new Map<string, EngineeringItem[]>();
    for (const item of items) {
      if (item.row.projectNumber || !item.row.parentSourceRow) continue;
      const key = sourceRowKey(item, item.row.parentSourceRow);
      const matches = grouped.get(key) ?? [];
      matches.push(item);
      grouped.set(key, matches);
    }
    return grouped;
  }, [items]);

  function changeFilters(next: EngineeringFilters) {
    if (filters.team !== next.team || filters.view !== next.view)
      setWorkloadOpen(Boolean(next.team));
    setFilters(next);
    setPage(1);
    setExpanded(new Set());
  }

  function changeView(view: EngineeringView) {
    const team =
      filters.team ??
      (view === "engineer" && teams.length === 1 ? teams[0] : undefined);
    changeFilters({ view, team });
  }

  function reveal(target: React.RefObject<HTMLElement>) {
    requestAnimationFrame(() => {
      const section = target.current;
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: "start" });
    });
  }

  function drill(metric: EngineeringMetric) {
    const same =
      filters.metric?.by === metric.by &&
      filters.metric?.value === metric.value;
    changeFilters({ ...filters, metric: same ? undefined : metric });
    reveal(list);
  }

  function label(
    metric: EngineeringMetric,
    translate = tr,
    language = locale,
  ): string {
    if (metric.by === "brand") {
      if (!metric.value) return translate("engineering.unknownBrand");
      if (metric.value === "*") return translate("engineering.moreBrands");
      return language === "zh-CN"
        ? (brands.find((b) => b.name === metric.value)?.zh ?? metric.value)
        : metric.value;
    }
    if (metric.by === "sourceReview")
      return translate("engineering.sourceReview");
    if (
      metric.by === "engineer" ||
      metric.by === "engineerCompleted" ||
      metric.by === "engineerRemaining"
    ) {
      const name = metric.value
        ? (engineerNames.get(metric.value) ?? metric.value)
        : translate("engineering.unassigned");
      if (metric.by === "engineer") return name;
      const series =
        metric.by === "engineerCompleted"
          ? "engineering.completed"
          : "engineering.inProgress";
      return `${name} · ${translate(series)}`;
    }
    if (metric.by === "stage")
      return metric.value || translate("engineering.stageMissing");
    return translate(engineeringLabel(metric.value));
  }

  function countBars(
    by: "stage" | "engineer",
    values: readonly string[],
  ): EngineeringBar[] {
    const counts = new Map<string, { count: number; complete: number }>();
    for (const { row, countdown } of scope) {
      const key =
        by === "stage"
          ? engineeringStage(row.stage)
          : engineeringEngineer(row.engineer);
      const entry = counts.get(key) ?? { count: 0, complete: 0 };
      entry.count++;
      if (countdown.timing === "completed") entry.complete++;
      counts.set(key, entry);
    }
    const bars = values.map((value) => {
      const metric = { by, value };
      return {
        label: label(metric),
        count: counts.get(value)?.count ?? 0,
        complete:
          by === "engineer" ? (counts.get(value)?.complete ?? 0) : undefined,
        metric,
      };
    });
    return bars.sort((a, b) => b.count - a.count);
  }

  function toggleRow(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const mismatchedDates = Boolean(
    filters.from && filters.to && filters.from > filters.to,
  );
  const showCharts =
    filters.view === "team" ||
    filters.view === "key" ||
    (filters.view === "engineer" && filters.team);
  const selectedCountdown =
    filters.metric?.by === "portfolio" &&
    countdownOptions.some((option) => option === filters.metric?.value)
      ? filters.metric.value
      : "";
  const stageBars = showCharts
    ? countBars("stage", [
        ...new Set(scope.map(({ row }) => engineeringStage(row.stage))),
      ])
    : [];
  const statusBars = summaryStatuses.map((value) => ({
    label: tr(engineeringLabel(value)),
    metric: { by: "summaryStatus" as const, value },
    count: projects.filter((p) => p.summaryStatus === value).length,
  }));
  const brandBars = brandShares(brands).map(({ name, count }) => ({
    label: name,
    count,
    metric: { by: "brand" as const, value: name },
  }));
  const filtersVisible = dashboard && teams.length > 0;
  const inTeam = filters.team && engineeringTeams[filters.team];
  const largestTeam = Math.max(1, ...comparison.map((t) => t.all));
  const focusSources = [
    ...new Set(
      (dashboard?.snapshots ?? [])
        .filter((s) => !filters.team || filters.team === s.teamId)
        .map((s) => s.references?.keyProjects.fileName)
        .filter(Boolean),
    ),
  ];
  function showProjects(value: string, team?: EngineeringTeamId) {
    changeFilters({ view: "team", team, metric: { by: "portfolio", value } });
    reveal(list);
  }
  const chartSources = (dashboard?.snapshots ?? []).filter(
    ({ teamId }) => !filters.team || filters.team === teamId,
  );
  function chartCaption(translate: typeof tr, management = false) {
    const sources = management ? (dashboard?.snapshots ?? []) : chartSources;
    const commonDate =
      (!management && filters.team) || sourcePeriods.length === 1
        ? sources[0]?.reportDate
        : undefined;
    const context = [
      (!management && inTeam) || translate("engineering.allTeams"),
      !management &&
        filters.view === "key" &&
        [translate("engineering.view.key"), ...focusSources].join(" · "),
      !management && filters.engineer !== undefined
        ? label({ by: "engineer", value: filters.engineer }, translate)
        : undefined,
      commonDate
        ? `${translate("engineering.reportDate")} ${commonDate}`
        : translate("engineering.mixedCutoffs"),
      dashboard &&
        `${translate("engineering.businessDate")} ${dashboard.businessDate}`,
    ]
      .filter(Boolean)
      .join(" · ");
    const reportDates = sources.map(
      ({ teamId, reportDate }) => `${engineeringTeams[teamId]} ${reportDate}`,
    );
    const note = [
      !commonDate &&
        `${translate("engineering.reportDate")} · ${reportDates.join(" / ")}`,
      translate("engineering.countBasis"),
    ]
      .filter(Boolean)
      .join(" · ");
    return { context, note };
  }
  const exportQuery = engineeringFilterQuery(filters);
  exportQuery.set("locale", locale);
  if (dashboard) {
    exportQuery.set("date", dashboard.businessDate);
    exportQuery.set("revision", String(dashboard.revision));
  }

  return (
    <main
      className={styles.workspace}
      ref={workspace}
      aria-busy={failed || !dashboard}
      data-workbook-page={`engineering:${dashboard?.revision ?? 0}:${dashboard?.businessDate ?? ""}:${exportQuery}:${workloadOpen}`}
    >
      <header className={styles.header}>
        <div>
          <h1>{tr("departments.engineeringDashboard")}</h1>
          {dashboard && (
            <p className={styles.headerMeta}>
              {sourcePeriods.map(({ date, members }) => (
                <span className="graphics-period" key={date ?? "unpublished"}>
                  <CalendarDays size={14} aria-hidden="true" />
                  {tr("engineering.reportDate")}{" "}
                  {date ? (
                    <time dateTime={date}>{date}</time>
                  ) : (
                    tr("engineering.noPublication")
                  )}
                  {sourcePeriods.length > 1 && (
                    <span>
                      ·{" "}
                      {members
                        .map((team) => engineeringTeams[team])
                        .join(" / ")}
                    </span>
                  )}
                </span>
              ))}
              <span className="graphics-period">
                {tr("engineering.businessDate")}{" "}
                <time dateTime={dashboard.businessDate}>
                  {dashboard.businessDate}
                </time>{" "}
                · {engineeringTimezone}
              </span>
            </p>
          )}
        </div>
        <div className={styles.actions}>
          {(allProjects.length > 0 || (showCharts && scope.length > 0)) && (
            <ChartWorkbookExport dashboardRoot={workspace} disabled={failed} />
          )}
          {dashboard?.canImport && (
            <Link
              className="apac-button"
              href={`${pagePath(locale, "imports")}?from=engineering-dashboard`}
            >
              <FileUp size={16} /> {tr("nav.import")}
            </Link>
          )}
        </div>
      </header>
      {!dashboard && !failed && <p role="status">{tr("auth.loading")}</p>}
      {failed && (
        <p role="alert" className={styles.notice}>
          {tr("engineering.loadError")}{" "}
          <button className="apac-button" onClick={() => void load()}>
            {tr("engineering.retry")}
          </button>
        </p>
      )}
      {dashboard && teams.length === 0 && (
        <p className={styles.notice}>{tr("engineering.scopePending")}</p>
      )}
      {filtersVisible && (
        <>
          <section
            className={`${styles.panel} ${styles.management}`}
            aria-labelledby="engineering-summary"
          >
            <div className={styles.panelHeader}>
              <div>
                <h2 id="engineering-summary">
                  {tr("engineering.managementSummary")}
                </h2>
                <p>{tr("engineering.countBasis")}</p>
                {lateCompletions.map(({ team, count }) => (
                  <p key={team} className={styles.cutoffReview}>
                    {tr("engineering.cutoffReview", {
                      team: engineeringTeams[team],
                      count,
                    })}
                  </p>
                ))}
              </div>
              {teams.length > 1 && (
                <button
                  className="apac-button"
                  aria-expanded={comparisonOpen}
                  aria-controls="engineering-team-comparison"
                  onClick={() => setComparisonOpen((open) => !open)}
                >
                  {tr("engineering.compareTeams")}{" "}
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className={styles.summaryGrid}>
              {(["all", "overdue"] as const).map((key) => (
                <div key={key} className={styles.stat} data-timing={key}>
                  <button onClick={() => showProjects(key)}>
                    <span>
                      {tr(
                        key === "all"
                          ? "engineering.projects"
                          : "engineering.overdue",
                      )}
                    </span>
                    <strong>{totals[key]}</strong>
                  </button>
                  <div className={styles.breakdown}>
                    {(key === "all"
                      ? (["ongoing", "completed", "inactive"] as const)
                      : (["today", "atRisk"] as const)
                    ).map((value) => (
                      <button key={value} onClick={() => showProjects(value)}>
                        {tr(engineeringLabel(value))} <b>{totals[value]}</b>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {teams.length > 1 && allProjects.length > 0 && (
              <EngineeringShares
                teams={comparison.filter((t) =>
                  dashboard.snapshots.some((s) => s.teamId === t.teamId),
                )}
                caption={(translate) => chartCaption(translate, true)}
                onChoose={({ by, value }) => {
                  if (isEngineeringTeamId(value))
                    showProjects(
                      by === "ongoingTeam" ? "ongoing" : "overdue",
                      value,
                    );
                }}
              />
            )}
            {teams.length > 1 && (
              <div
                id="engineering-team-comparison"
                className={styles.scrollTable}
                hidden={!comparisonOpen}
              >
                <table className={`${styles.table} ${styles.teamTable}`}>
                  <thead>
                    <tr>
                      {[
                        "team",
                        "projects",
                        "ongoing",
                        "atRisk",
                        "overdue",
                        "completed",
                        "inactive",
                      ].map((key) => (
                        <th key={key} scope="col">
                          {tr(engineeringLabel(key))}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.map(({ teamId, ...counts }) => {
                      const snapshot = dashboard.snapshots.find(
                        (entry) => entry.teamId === teamId,
                      );
                      return (
                        <tr
                          key={teamId}
                          className={
                            filters.team === teamId
                              ? styles.selected
                              : undefined
                          }
                        >
                          <th scope="row">
                            <button
                              className={styles.textButton}
                              onClick={() => {
                                changeFilters({ view: "team", team: teamId });
                                reveal(overview);
                              }}
                            >
                              {engineeringTeams[teamId]}{" "}
                              <ChevronRight size={14} />
                            </button>
                          </th>

                          <td>
                            {snapshot ? (
                              <span className={styles.teamCount}>
                                <span
                                  className={styles.teamTrack}
                                  aria-hidden="true"
                                >
                                  <span
                                    style={{
                                      width: `${(counts.all / largestTeam) * 100}%`,
                                    }}
                                  />
                                </span>
                                <strong>{counts.all}</strong>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          {(
                            [
                              "ongoing",
                              "atRisk",
                              "overdue",
                              "completed",
                              "inactive",
                            ] as const
                          ).map((status) => (
                            <td key={status}>
                              {snapshot ? (
                                <button
                                  className={styles.textButton}
                                  onClick={() => showProjects(status, teamId)}
                                >
                                  {counts[status]}
                                </button>
                              ) : (
                                "—"
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className={styles.toolbar} ref={toolbar}>
            <div className={styles.toolbarViews}>
              <nav
                className={styles.views}
                aria-label={tr("departments.engineeringDashboard")}
              >
                {engineeringViews.map((view) => (
                  <button
                    key={view}
                    aria-pressed={filters.view === view}
                    onClick={() => changeView(view)}
                  >
                    {tr(engineeringLabel(`view.${view}`))}
                  </button>
                ))}
              </nav>
              <button
                className={`apac-button ${styles.jumpList}`}
                onClick={() => reveal(list)}
              >
                {tr("engineering.jumpList")} <span>{filtered.length}</span>
                <ArrowDown size={14} aria-hidden="true" />
              </button>
            </div>
            <div className={styles.filters}>
              <label>
                {tr("engineering.team")}
                <select
                  aria-label={tr("engineering.team")}
                  value={filters.team ?? ""}
                  onChange={({ target }) =>
                    changeFilters({
                      view: filters.view,
                      team: isEngineeringTeamId(target.value)
                        ? target.value
                        : undefined,
                    })
                  }
                >
                  <option value="">
                    {tr(
                      filters.view === "engineer"
                        ? "engineering.selectTeam"
                        : "engineering.allTeams",
                    )}
                  </option>
                  {teams.map((id) => (
                    <option key={id} value={id}>
                      {engineeringTeams[id]}
                    </option>
                  ))}
                </select>
              </label>
              {filters.view !== "team" && (
                <label>
                  {tr("engineering.engineer")}
                  <select
                    aria-label={tr("engineering.engineer")}
                    disabled={filters.view === "engineer" && !filters.team}
                    value={filters.engineer ?? allEngineers}
                    onChange={({ target }) =>
                      changeFilters({
                        ...filters,
                        metric: undefined,
                        engineer:
                          target.value === allEngineers
                            ? undefined
                            : target.value,
                      })
                    }
                  >
                    <option value={allEngineers}>
                      {tr("engineering.allEngineers")}
                    </option>
                    {[...engineerNames].map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                    {!engineerNames.has("") && (
                      <option value="">{tr("engineering.unassigned")}</option>
                    )}
                  </select>
                </label>
              )}
              {filters.view === "completed" && (
                <>
                  <label>
                    {tr("engineering.completedFrom")}
                    <input
                      type="date"
                      disabled={filters.undated}
                      value={filters.from ?? ""}
                      onChange={({ target }) =>
                        changeFilters({
                          ...filters,
                          from: target.value || undefined,
                        })
                      }
                    />
                  </label>
                  <label>
                    {tr("engineering.completedTo")}
                    <input
                      type="date"
                      disabled={filters.undated}
                      value={filters.to ?? ""}
                      onChange={({ target }) =>
                        changeFilters({
                          ...filters,
                          to: target.value || undefined,
                        })
                      }
                    />
                  </label>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={!!filters.undated}
                      onChange={({ target }) =>
                        changeFilters({
                          ...filters,
                          from: undefined,
                          to: undefined,
                          undated: target.checked,
                        })
                      }
                    />{" "}
                    {tr("engineering.undatedOnly")}
                  </label>
                </>
              )}
            </div>
            {mismatchedDates && (
              <p role="alert">{tr("engineering.invalidRange")}</p>
            )}
          </div>
          {filters.view !== "completed" && (
            <section
              ref={overview}
              tabIndex={-1}
              className={styles.overview}
              aria-labelledby="engineering-overview"
            >
              <div className={styles.panelHeader}>
                <div>
                  <h2 id="engineering-overview">
                    {inTeam && filters.view === "team"
                      ? `${inTeam} · ${tr("engineering.overview")}`
                      : tr(engineeringLabel(`view.${filters.view}`))}
                  </h2>
                  {scope.length > 0 && <p>{chartCaption(tr).context}</p>}
                  {filters.view === "key" && (
                    <p>{tr("engineering.keyBasis")}</p>
                  )}
                </div>
              </div>
              {showCharts && scope.length > 0 && (
                <EngineeringChartSet
                  stages={stageBars}
                  statuses={statusBars}
                  brands={filters.view !== "engineer" ? brandBars : undefined}
                  workloadOpen={workloadOpen}
                  toggleWorkload={() => setWorkloadOpen((open) => !open)}
                  workload={
                    filters.view === "team"
                      ? countBars("engineer", [...engineerNames.keys()])
                      : undefined
                  }
                  active={filters.metric}
                  caption={chartCaption}
                  label={label}
                  onChoose={drill}
                />
              )}
            </section>
          )}

          <section
            ref={list}
            tabIndex={-1}
            className={styles.panel}
            aria-labelledby="engineering-list"
          >
            <div className={styles.panelHeader}>
              <div>
                <h2 id="engineering-list">
                  {tr(
                    filters.view === "completed"
                      ? "engineering.view.completed"
                      : "engineering.list",
                  )}{" "}
                  <span className={styles.count}>{filtered.length}</span>
                  <small className={styles.unit}>
                    {tr(
                      groupList
                        ? "engineering.projects"
                        : "engineering.projectRows",
                    )}
                  </small>
                </h2>
                <label className="ux-page-size">
                  {tr("ux.rows")}{" "}
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    {[5, 10, 25, 50].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                {filters.metric && !selectedCountdown && (
                  <button
                    className={`apac-button ${styles.activeFilter}`}
                    aria-label={tr("engineering.clearFilter")}
                    onClick={() =>
                      changeFilters({ ...filters, metric: undefined })
                    }
                  >
                    {label(filters.metric)} <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              {canExport &&
                !failed &&
                !mismatchedDates &&
                filtered.length > 0 && (
                  <a
                    className="apac-button"
                    href={`/api/engineering/export?${exportQuery}`}
                    download
                  >
                    <Download size={16} /> {tr("engineering.export")}
                  </a>
                )}
            </div>
            {showCharts && (
              <div className={`${styles.filters} ${styles.listFilters}`}>
                {brands.length > 0 && (
                  <label>
                    {tr("engineering.ongoingBrand")}
                    <select
                      value={
                        filters.metric?.by === "brand"
                          ? "brand:" + filters.metric.value
                          : ""
                      }
                      onChange={(e) =>
                        changeFilters({
                          ...filters,
                          metric: e.target.value
                            ? { by: "brand", value: e.target.value.slice(6) }
                            : undefined,
                        })
                      }
                    >
                      <option value="">{tr("engineering.allBrands")}</option>
                      {filters.metric?.by === "brand" &&
                        filters.metric.value === "*" && (
                          <option value="brand:*">
                            {tr("engineering.moreBrands")}
                          </option>
                        )}
                      {brands.map((b) => (
                        <option key={b.name} value={"brand:" + b.name}>
                          {label({ by: "brand", value: b.name })} ({b.count})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {filters.view === "team" && sourceReview.length > 0 && (
                  <button
                    className="apac-button"
                    onClick={() =>
                      drill({ by: "sourceReview", value: "review" })
                    }
                  >
                    {tr("engineering.sourceReview")} ({sourceReview.length})
                  </button>
                )}
                <label htmlFor="engineering-list-countdown">
                  {tr("engineering.status")}
                  <select
                    id="engineering-list-countdown"
                    value={selectedCountdown}
                    onChange={({ target }) =>
                      changeFilters({
                        ...filters,
                        metric: target.value
                          ? { by: "portfolio", value: target.value }
                          : undefined,
                      })
                    }
                  >
                    <option value="">
                      {tr("engineering.allCountdownStatuses")}
                    </option>
                    {countdownOptions.map((value) => (
                      <option key={value} value={value}>
                        {tr(engineeringLabel(value))} (
                        {
                          projects.filter((project) => project.timing === value)
                            .length
                        }
                        )
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {filtered.length === 0 ? (
              <p>
                {tr(
                  filters.view === "engineer" && !filters.team
                    ? "engineering.selectTeam"
                    : "engineering.noRows",
                )}
              </p>
            ) : (
              <>
                <div className={styles.scrollTable}>
                  <table className={listStyles.projectTable} role="table">
                    <thead role="rowgroup">
                      <tr role="row">
                        {[
                          "projectNumber",
                          "photo",
                          "marketType",
                          "engineer",
                          "weeklyUpdate",
                          "stage",
                          "milestone",
                          "remainingDays",
                          ...(filters.view === "completed"
                            ? ["completedDate"]
                            : []),
                          "notes",
                          "source",
                        ].map((key) => (
                          <th key={key} scope="col" role="columnheader">
                            {tr(engineeringLabel(key))}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {visible.map((item) => {
                        const children = (
                          members.get(item.row.id) ?? [item]
                        ).flatMap((member) => [
                          ...(member === item ? [] : [member]),
                          ...(filters.view === "completed" || !groupList
                            ? []
                            : (related.get(
                                sourceRowKey(member, member.row.sourceRow),
                              ) ?? [])),
                        ]);
                        return (
                          <Fragment key={item.row.id}>
                            <ProjectRow
                              item={item}
                              onPhoto={setOpenPhoto}
                              completed={filters.view === "completed"}
                              continuationCount={children.length}
                              expanded={expanded.has(item.row.id)}
                              onExpand={() => toggleRow(item.row.id)}
                            />
                            {expanded.has(item.row.id) &&
                              children.map((child) => (
                                <ProjectRow
                                  key={child.row.id}
                                  item={child}
                                  onPhoto={setOpenPhoto}
                                  completed={false}
                                />
                              ))}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {pages > 1 && (
                  <nav
                    className={styles.pagination}
                    aria-label={tr("engineering.list")}
                  >
                    <button
                      className="apac-button"
                      disabled={currentPage === 1}
                      onClick={() => {
                        setPage(currentPage - 1);
                        reveal(list);
                      }}
                    >
                      {tr("engineering.previous")}
                    </button>
                    <span>
                      {currentPage} / {pages}
                    </span>
                    <button
                      className="apac-button"
                      disabled={currentPage === pages}
                      onClick={() => {
                        setPage(currentPage + 1);
                        reveal(list);
                      }}
                    >
                      {tr("engineering.next")}
                    </button>
                  </nav>
                )}
              </>
            )}
          </section>
        </>
      )}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="engineering-photo-title"
        onClose={() => setOpenPhoto(undefined)}
      >
        {openPhoto && (
          <>
            <header>
              <h2 id="engineering-photo-title">
                {openPhoto.item.row.projectNumber ??
                  openPhoto.item.row.parentProjectNumber}{" "}
                · {openPhoto.photo.cell}
              </h2>
              <button
                className="apac-button"
                onClick={() => dialog.current?.close()}
                aria-label={tr("engineering.closePhoto")}
              >
                <X size={18} />
              </button>
            </header>
            <EngineeringPhotoPreview
              key={`${openPhoto.item.row.id}:${openPhoto.photo.id}:${openPhoto.photo.cell}`}
              photo={openPhoto}
            />
          </>
        )}
      </dialog>
    </main>
  );
}

function EngineeringPhotoPreview({ photo }: { photo: EngineeringOpenPhoto }) {
  const { tr } = useI18n();
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);

  return (
    <>
      <div className={styles.photoStage}>
        {photo.previewSrc && status !== "ready" && (
          <img className={styles.photoPoster} src={photo.previewSrc} alt="" />
        )}
        <img
          key={attempt}
          src={engineeringPhotoUrl(photo)}
          alt={tr("engineering.photo")}
          fetchPriority="high"
          decoding="async"
          hidden={status !== "ready"}
          onLoad={() => setStatus("ready")}
          onError={() => setStatus("error")}
        />
      </div>
      {status === "loading" && (
        <p className={styles.photoFeedback} role="status">
          {tr("engineering.photoLoading")}
        </p>
      )}
      {status === "error" && (
        <div className={styles.photoFeedback}>
          <span role="alert">{tr("engineering.photoLoadError")}</span>
          <button
            className="apac-button"
            onClick={() => {
              setStatus("loading");
              setAttempt((value) => value + 1);
            }}
          >
            {tr("engineering.retry")}
          </button>
        </div>
      )}
    </>
  );
}

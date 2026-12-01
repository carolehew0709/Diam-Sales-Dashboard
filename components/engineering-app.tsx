"use client";

import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Download, FileUp, ImageOff, X } from "lucide-react";
import Link from "next/link";
import { useI18n } from "./i18n-provider";
import { ExportAccess } from "./export-access";
import styles from "./engineering-app.module.css";
import { isMessageKey, type MessageKey } from "@/lib/i18n";
import { pagePath } from "@/lib/routes";
import {
  engineeringBuckets,
  engineeringEngineer,
  engineeringFilterQuery,
  engineeringItems,
  engineeringStage,
  engineeringStatuses,
  engineeringTeams,
  engineeringTiming,
  engineeringTimezone,
  engineeringViews,
  filterEngineeringItems,
  isEngineeringTeamId,
  type EngineeringFilters,
  type EngineeringItem,
  type EngineeringMetric,
  type EngineeringPhoto,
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
type Bar = { label: string; count: number; metric: EngineeringMetric; complete?: number };
type OpenPhoto = { item: EngineeringItem; photo: EngineeringPhoto };
const pageSize = 25;
const allEngineers = "*";
const defaultFilters: EngineeringFilters = { view: "team" };
const engineeringLabel = (key: string) => `engineering.${key}` as MessageKey;

function photoUrl({ item, photo }: OpenPhoto, thumb = false) {
  const query = new URLSearchParams({ team: item.snapshot.teamId, row: item.row.id });
  if (thumb) query.set("size", "thumb");
  return `/api/engineering/photos/${encodeURIComponent(photo.id)}?${query}`;
}

export function EngineeringApp() {
  const { tr, locale } = useI18n();
  const canExport = useContext(ExportAccess);
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState<EngineeringFilters>(defaultFilters);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [openPhoto, setOpenPhoto] = useState<OpenPhoto>();
  const list = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const activeLoad = useRef<AbortController>();

  const load = useCallback(async () => {
    activeLoad.current?.abort();
    const controller = new AbortController();
    activeLoad.current = controller;
    try {
      const response = await fetch("/api/engineering", { cache: "no-store", signal: controller.signal });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) setDashboard(undefined);
        throw new Error();
      }
      const result: Dashboard = await response.json();
      if (controller.signal.aborted) return;
      setDashboard(result);
      setFailed(false);
      setFilters((current) => current.team && !result.teams.includes(current.team)
        ? { view: current.view }
        : current);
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
    if (openPhoto && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [openPhoto]);

  const items = useMemo(
    () => dashboard ? engineeringItems(dashboard.snapshots, dashboard.businessDate) : [],
    [dashboard],
  );
  const teams = dashboard?.teams ?? [];
  const primary = useMemo(() => filterEngineeringItems(items, defaultFilters), [items]);
  const scope = filterEngineeringItems(items, { ...filters, metric: undefined });
  const filtered = filterEngineeringItems(items, filters);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const teamRows = filters.view === "completed"
    ? filterEngineeringItems(items, { view: "completed", team: filters.team })
    : primary.filter(({ snapshot }) => !filters.team || snapshot.teamId === filters.team);
  const engineerNames = new Map<string, string>();
  for (const { row } of teamRows) {
    const key = engineeringEngineer(row.engineer);
    if (!engineerNames.has(key)) engineerNames.set(key, row.engineer?.trim() || tr("engineering.unassigned"));
  }
  const related = useMemo(() => {
    const grouped = new Map<string, EngineeringItem[]>();
    for (const item of items) {
      if (item.row.projectNumber || !item.row.parentSourceRow) continue;
      const key = `${item.snapshot.id}:${item.row.parentSourceRow}`;
      const matches = grouped.get(key) ?? [];
      matches.push(item);
      grouped.set(key, matches);
    }
    return grouped;
  }, [items]);

  function changeFilters(next: EngineeringFilters) {
    setFilters(next);
    setPage(1);
    setExpanded(new Set());
  }

  function changeView(view: EngineeringView) {
    const team = filters.team ?? (view === "engineer" && teams.length === 1 ? teams[0] : undefined);
    changeFilters({ view, team });
  }

  function drill(metric: EngineeringMetric) {
    const same = filters.metric?.by === metric.by && filters.metric?.value === metric.value;
    changeFilters({ ...filters, metric: same ? undefined : metric });
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }

  function label(metric: EngineeringMetric): string {
    if (metric.by === "engineer") return engineerNames.get(metric.value) ?? metric.value;
    if (metric.by === "stage") return metric.value || tr("engineering.stageMissing");
    return tr(engineeringLabel(metric.value));
  }

  function countBars(by: "status" | "bucket" | "stage" | "engineer", values: readonly string[]): Bar[] {
    const counts = new Map<string, { count: number; complete: number }>();
    for (const { row, countdown } of scope) {
      const key = by === "stage"
        ? engineeringStage(row.stage)
        : by === "engineer" ? engineeringEngineer(row.engineer) : countdown[by];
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
        complete: by === "engineer" ? counts.get(value)?.complete ?? 0 : undefined,
        metric,
      };
    });
    return by === "stage" || by === "engineer" ? bars.sort((a, b) => b.count - a.count) : bars;
  }

  function toggleRow(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const mismatchedDates = Boolean(filters.from && filters.to && filters.from > filters.to);
  const showCharts = filters.view === "team" || (filters.view === "engineer" && filters.team);
  const filtersVisible = dashboard && teams.length > 0;
  const inTeam = filters.team && engineeringTeams[filters.team];
  const exportQuery = engineeringFilterQuery(filters);
  exportQuery.set("locale", locale);
  if (dashboard) {
    exportQuery.set("date", dashboard.businessDate);
    exportQuery.set("revision", String(dashboard.revision));
  }

  return (
    <main className={styles.workspace}>
      <header className={styles.header}>
        <div>
          <h1>{tr("departments.engineeringDashboard")}</h1>
          {dashboard && <p>{tr("engineering.businessDate")} <time>{dashboard.businessDate}</time> · {engineeringTimezone}</p>}
        </div>
        {dashboard?.canImport && (
          <Link className="apac-button" href={`${pagePath(locale, "imports")}?from=engineering-dashboard`}>
            <FileUp size={16} /> {tr("nav.import")}
          </Link>
        )}
      </header>
      {!dashboard && !failed && <p role="status">{tr("auth.loading")}</p>}
      {failed && (
        <p role="alert" className={styles.notice}>
          {tr("engineering.loadError")}{" "}
          <button className="apac-button" onClick={() => void load()}>{tr("engineering.retry")}</button>
        </p>
      )}
      {dashboard && teams.length === 0 && <p className={styles.notice}>{tr("engineering.scopePending")}</p>}
      {filtersVisible && (
        <>
          <section className={styles.panel} aria-labelledby="engineering-summary">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="engineering-summary">{tr("engineering.managementSummary")}</h2>
                <p>{tr("engineering.countBasis")}</p>
              </div>
              <button className="apac-button" onClick={() => changeFilters(defaultFilters)}>
                {tr("engineering.allTeams")}
              </button>
            </div>
            <div className={styles.summaryGrid}>
              <div className={styles.stat}><span>{tr("engineering.projectRows")}</span><strong>{primary.length}</strong></div>
              {(["atRisk", "today", "overdue"] as const).map((value) => {
                const by = value === "atRisk" ? "status" : "timing";
                const metric = { by, value } as const;
                return (
                  <button key={value} className={styles.stat} onClick={() => {
                    changeFilters({ view: "team", metric });
                    requestAnimationFrame(() => {
                      list.current?.focus({ preventScroll: true });
                      list.current?.scrollIntoView({ block: "start" });
                    });
                  }}>
                    <span>{label(metric)}</span>
                    <strong>{primary.filter(({ countdown }) => countdown[by] === value).length}</strong>
                  </button>
                );
              })}
            </div>
            <div className={styles.scrollTable}>
              <table className={styles.table}>
                <thead><tr>
                  {["team", "reportDate", "projectRows", "atRisk", "overdue", "completed"].map((key) => (
                    <th key={key} scope="col">{tr(engineeringLabel(key))}</th>
                  ))}
                </tr></thead>
                <tbody>{teams.map((teamId) => {
                  const snapshot = dashboard.snapshots.find((entry) => entry.teamId === teamId);
                  const rows = primary.filter((entry) => entry.snapshot.teamId === teamId);
                  return (
                    <tr key={teamId} className={filters.team === teamId ? styles.selected : undefined}>
                      <th scope="row">
                        <button className={styles.textButton} onClick={() => changeFilters({ view: "team", team: teamId })}>
                          {engineeringTeams[teamId]} <ChevronRight size={14} />
                        </button>
                      </th>
                      <td>{snapshot?.reportDate ?? tr("engineering.noPublication")}</td>
                      <td>{snapshot ? rows.length : "—"}</td>
                      {(["atRisk", "overdue", "completed"] as const).map((status) => (
                        <td key={status}>{snapshot ? rows.filter((entry) => entry.countdown.status === status).length : "—"}</td>
                      ))}
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </section>

          <nav className={styles.views} aria-label={tr("departments.engineeringDashboard")}>
            {engineeringViews.map((view) => (
              <button key={view} className="apac-button" aria-pressed={filters.view === view} onClick={() => changeView(view)}>
                {tr(engineeringLabel(`view.${view}`))}
              </button>
            ))}
          </nav>
          <section className={styles.panel} aria-labelledby="engineering-overview">
            <div className={styles.panelHeader}>
              <h2 id="engineering-overview">{inTeam && filters.view === "team" ? `${inTeam} · ${tr("engineering.overview")}` : tr(engineeringLabel(`view.${filters.view}`))}</h2>
              <div className={styles.filters}>
                <label>{tr("engineering.team")}
                  <select aria-label={tr("engineering.team")} value={filters.team ?? ""} onChange={({ target }) => changeFilters({
                    view: filters.view,
                    team: isEngineeringTeamId(target.value) ? target.value : undefined,
                  })}>
                    <option value="">{tr(filters.view === "engineer" ? "engineering.selectTeam" : "engineering.allTeams")}</option>
                    {teams.map((id) => <option key={id} value={id}>{engineeringTeams[id]}</option>)}
                  </select>
                </label>
                {filters.view !== "team" && (
                  <label>{tr("engineering.engineer")}
                    <select
                      aria-label={tr("engineering.engineer")}
                      disabled={filters.view === "engineer" && !filters.team}
                      value={filters.engineer ?? allEngineers}
                      onChange={({ target }) => changeFilters({ ...filters, metric: undefined, engineer: target.value === allEngineers ? undefined : target.value })}
                    >
                      <option value={allEngineers}>{tr("engineering.allEngineers")}</option>
                      {[...engineerNames].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                      {!engineerNames.has("") && <option value="">{tr("engineering.unassigned")}</option>}
                    </select>
                  </label>
                )}
                {filters.view === "completed" && (
                  <>
                    <label>{tr("engineering.completedFrom")}
                      <input type="date" disabled={filters.undated} value={filters.from ?? ""}
                        onChange={({ target }) => changeFilters({ ...filters, from: target.value || undefined })} />
                    </label>
                    <label>{tr("engineering.completedTo")}
                      <input type="date" disabled={filters.undated} value={filters.to ?? ""}
                        onChange={({ target }) => changeFilters({ ...filters, to: target.value || undefined })} />
                    </label>
                    <label className={styles.check}>
                      <input type="checkbox" checked={!!filters.undated} onChange={({ target }) => changeFilters({
                        ...filters, from: undefined, to: undefined, undated: target.checked,
                      })} /> {tr("engineering.undatedOnly")}
                    </label>
                  </>
                )}
              </div>
            </div>
            {mismatchedDates && <p role="alert">{tr("engineering.invalidRange")}</p>}
            {showCharts && scope.length > 0 && (
              <div className={styles.chartGrid}>
                {filters.view === "team" && (
                  <EngineeringBars title={tr("engineering.stageChart")} bars={countBars("stage", [...new Set(scope.map(({ row }) => engineeringStage(row.stage)))])} active={filters.metric} onChoose={drill} />
                )}
                <EngineeringBars title={tr("engineering.statusChart")} bars={countBars("status", engineeringStatuses)} active={filters.metric} onChoose={drill} />
                {filters.view === "team" && (
                  <>
                    <EngineeringBars title={tr("engineering.countdownChart")} bars={countBars("bucket", engineeringBuckets)} active={filters.metric} onChoose={drill} />
                    <EngineeringBars title={tr("engineering.workloadChart")} bars={countBars("engineer", [...engineerNames.keys()])} active={filters.metric} onChoose={drill} />
                  </>
                )}
              </div>
            )}
            {showCharts && scope.length > 0 && (
              <div className={styles.chips}>
                {engineeringTiming.slice(0, 4).map((value) => (
                  <button key={value} className="apac-button" aria-pressed={filters.metric?.by === "timing" && filters.metric.value === value}
                    onClick={() => drill({ by: "timing", value })}>
                    {tr(engineeringLabel(value))} <strong>{scope.filter(({ countdown }) => countdown.timing === value).length}</strong>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section ref={list} tabIndex={-1} className={styles.panel} aria-labelledby="engineering-list">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="engineering-list">{tr(filters.view === "completed" ? "engineering.view.completed" : "engineering.list")} <span className={styles.count}>{filtered.length}</span></h2>
                {filters.metric && <button className={styles.textButton} onClick={() => changeFilters({ ...filters, metric: undefined })}>
                  {label(filters.metric)} <X size={14} aria-label={tr("engineering.clearFilter")} />
                </button>}
              </div>
              {canExport && !failed && !mismatchedDates && filtered.length > 0 && (
                <a className="apac-button" href={`/api/engineering/export?${exportQuery}`} download>
                  <Download size={16} /> {tr("engineering.export")}
                </a>
              )}
            </div>
            {filtered.length === 0 ? <p>{tr(filters.view === "engineer" && !filters.team ? "engineering.selectTeam" : "engineering.noRows")}</p> : (
              <>
                <div className={styles.scrollTable}>
                  <table className={`${styles.table} ${styles.projectTable}`}>
                    <thead><tr>
                      {["projectNumber", "photo", "marketType", "engineer", "weeklyUpdate", "stage", "milestone", "remainingDays",
                        ...(filters.view === "completed" ? ["completedDate"] : []), "notes", "source"].map((key) => (
                        <th key={key} scope="col">{tr(engineeringLabel(key))}</th>
                      ))}
                    </tr></thead>
                    <tbody>{visible.map((item) => {
                      const children = filters.view === "completed" || filters.metric
                        ? []
                        : related.get(`${item.snapshot.id}:${item.row.sourceRow}`) ?? [];
                      return (
                        <Fragment key={item.row.id}>
                          <ProjectRow item={item} onPhoto={setOpenPhoto} completed={filters.view === "completed"}
                            continuationCount={children.length} expanded={expanded.has(item.row.id)} onExpand={() => toggleRow(item.row.id)} />
                          {expanded.has(item.row.id) && children.map((child) => (
                            <ProjectRow key={child.row.id} item={child} onPhoto={setOpenPhoto} completed={false} />
                          ))}
                        </Fragment>
                      );
                    })}</tbody>
                  </table>
                </div>
                {pages > 1 && <nav className={styles.pagination} aria-label={tr("engineering.list")}>
                  <button className="apac-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{tr("engineering.previous")}</button>
                  <span>{currentPage} / {pages}</span>
                  <button className="apac-button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>{tr("engineering.next")}</button>
                </nav>}
              </>
            )}
          </section>
        </>
      )}
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="engineering-photo-title" onClose={() => setOpenPhoto(undefined)}>
        {openPhoto && (
          <>
            <header><h2 id="engineering-photo-title">{openPhoto.item.row.projectNumber ?? openPhoto.item.row.parentProjectNumber} · {openPhoto.photo.cell}</h2>
              <button className="apac-button" onClick={() => dialog.current?.close()} aria-label={tr("engineering.closePhoto")}><X size={18} /></button>
            </header>
            <img src={photoUrl(openPhoto)} alt={tr("engineering.photo")} />
          </>
        )}
      </dialog>
    </main>
  );
}

function EngineeringBars({ title, bars, active, onChoose }: {
  title: string; bars: Bar[]; active?: EngineeringMetric; onChoose: (metric: EngineeringMetric) => void;
}) {
  const { tr } = useI18n();
  const maximum = Math.max(1, ...bars.map(({ count }) => count));
  const hasCompleted = bars.some(({ complete }) => complete !== undefined);
  return (
    <section className={styles.chart}>
      <h3>{title}</h3>
      {hasCompleted && <p className={styles.legend}>
        <span>{tr("engineering.completed")}</span><span>{tr("engineering.open")}</span>
      </p>}
      <ul className={styles.barList}>
        {bars.map(({ label, metric, count, complete }) => (
          <li key={metric.value}>
            <button type="button" onClick={() => onChoose(metric)} aria-pressed={active?.by === metric.by && active.value === metric.value}
              aria-label={`${label}, ${count}`}>
              <span className={styles.barLabel} title={label}>{label}</span>
              <span className={styles.track} aria-hidden="true">
                {!!complete && <span className={styles.completeBar} style={{ width: `${complete / maximum * 100}%` }} />}
                <span className={styles.bar} style={{ width: `${(count - (complete ?? 0)) / maximum * 100}%` }} />
              </span>
              <strong>{count}</strong>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProjectRow({ item, onPhoto, completed, continuationCount = 0, expanded, onExpand }: {
  item: EngineeringItem;
  onPhoto: (photo: OpenPhoto) => void;
  completed: boolean;
  continuationCount?: number;
  expanded?: boolean;
  onExpand?: () => void;
}) {
  const { tr } = useI18n();
  const { row, snapshot, countdown } = item;
  const review = row.review.length > 0 || (!row.completedDate && countdown.timing === "completed");
  return (
    <tr className={!row.projectNumber ? styles.continuation : undefined}>
      <th scope="row">
        <span className={styles.copy}>{row.projectNumber ?? row.parentProjectNumber}</span>
        <small>{engineeringTeams[snapshot.teamId]}</small>
        {!row.projectNumber && <small>{tr("engineering.continuation")}</small>}
        {continuationCount > 0 && <button className={styles.textButton} onClick={onExpand} aria-expanded={expanded}>
          {tr("engineering.continuation")} ({continuationCount})
        </button>}
      </th>
      <td><div className={styles.photos}>{row.photos.map((photo) => (
        <button key={`${photo.id}:${photo.cell}`} className={styles.photo} onClick={() => onPhoto({ item, photo })}
          aria-label={`${tr("engineering.openPhoto")} · ${photo.cell}`}>
          <img loading="lazy" src={photoUrl({ item, photo }, true)} alt={tr("engineering.photo")} />
        </button>
      ))}{row.photos.length === 0 && <ImageOff size={17} aria-label={tr("engineering.noPhoto")} />}</div></td>
      <td><span className={styles.copy}>{row.market ?? "—"}</span><small>{row.projectType}</small><small>{row.typeDescription}</small></td>
      <td>{row.engineer ?? tr("engineering.unassigned")}</td>
      <td className={styles.copy}>{row.weeklyUpdate ?? "—"}</td>
      <td>{row.stage ?? tr("engineering.stageMissing")}</td>
      <td>{row.milestoneDate ?? (countdown.timing === "pending" ? tr("engineering.pending") : "—")}
        {(row.bomDate || row.bomSource) && <small>{tr("engineering.bom")} {row.bomDate ?? row.bomSource}</small>}
      </td>
      <td><span className={styles.timing} data-timing={countdown.timing}>{tr(engineeringLabel(countdown.timing))}</span>
        {countdown.days !== null && <small>{countdown.days}</small>}
      </td>
      {completed && <td>{row.completedDate ?? <small>{tr("engineering.dateMissing")}</small>}</td>}
      <td className={styles.copy}>{row.notes ?? "—"}</td>
      <td>
        {snapshot.reportDate}
        <small className={styles.copy}>{snapshot.fileName}</small>
        <small>{snapshot.sheet} · {row.sourceRow}</small>
        <small className={review ? styles.review : undefined}
          title={row.review.map((reason) => {
            const key = `engineering.reviewReason.${reason}`;
            return isMessageKey(key) ? tr(key) : tr("engineering.review");
          }).join(" · ") || undefined}>
          {tr(review ? "engineering.review" : "engineering.ready")}
        </small>
      </td>
    </tr>
  );
}

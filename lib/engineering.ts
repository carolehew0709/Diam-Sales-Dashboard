export const engineeringTeams = {
  d3: "D3",
  elc: "ELC Team",
  store: "整店工程",
  "el-tr-wade": "EL-TR-Wade",
  fenty: "FENTY",
  fr: "FR",
  lvmh: "LVMH",
  sephora: "Sephora",
  "sh-loreal": "SH Loreal",
} as const;

export type EngineeringTeamId = keyof typeof engineeringTeams;

export function isEngineeringTeamId(
  value: unknown,
): value is EngineeringTeamId {
  return typeof value === "string" && Object.hasOwn(engineeringTeams, value);
}

export type EngineeringPhoto = { id: string; cell: string };

export type EngineeringRow = {
  id: string;
  sourceRow: number;
  sourceSheet?: string;
  sourceFile?: string;
  brand?: { en: string; zh: string };
  keyProjectRows?: number[];
  // A mixed closed/paused archive cannot establish an active or completed project.
  archiveUnconfirmed?: boolean;
  archiveId?: string;
  projectNumber: string | null;
  parentProjectNumber: string | null;
  parentSourceRow: number | null;
  market: string | null;
  projectType: string | null;
  typeDescription: string | null;
  engineer: string | null;
  weeklyUpdate: string | null;
  td: string | null;
  vm: string | null;
  bomDate: string | null;
  bomSource: string | null;
  stage: string | null;
  milestoneDate: string | null;
  milestoneSource: string | null;
  completedDate: string | null;
  notes: string | null;
  sourceCountdown: string | null;
  sourceTiming?: string | null;
  sourceStatus: string | null;
  photos: EngineeringPhoto[];
  review: string[];
};

export type EngineeringSource = { fileName: string; fingerprint: string };

export type EngineeringSnapshot = {
  id: string;
  teamId: EngineeringTeamId;
  reportDate: string;
  calculatedDate: string | null;
  fileName: string;
  sheet: string;
  fingerprint: string;
  rows: EngineeringRow[];
  publishedAt?: string;
  sources?: EngineeringSource[];
  references?: { brands: EngineeringSource; keyProjects: EngineeringSource };
};

// The management summary covers all authorized Teams, even during a drilldown.
// An unpublished Team must never inherit another Team's cutoff.
export function engineeringSourcePeriods(
  teams: readonly EngineeringTeamId[],
  snapshots: readonly Pick<EngineeringSnapshot, "teamId" | "reportDate">[],
) {
  const groups = new Map<string | null, EngineeringTeamId[]>();
  for (const team of teams) {
    const date =
      snapshots.find((entry) => entry.teamId === team)?.reportDate ?? null;
    const members = groups.get(date) ?? [];
    members.push(team);
    groups.set(date, members);
  }
  return Array.from(groups, ([date, members]) => ({ date, members }));
}

export function hasPublishedEngineeringPhoto(
  snapshots: readonly EngineeringSnapshot[],
  teamId: EngineeringTeamId,
  rowId: string,
  photoId: string,
) {
  return snapshots.some(
    (snapshot) =>
      snapshot.teamId === teamId &&
      snapshot.rows.some(
        (row) =>
          row.id === rowId && row.photos.some((photo) => photo.id === photoId),
      ),
  );
}

export const engineeringTimezone = "Asia/Singapore";
const dayInMilliseconds = 86_400_000;
const businessDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: engineeringTimezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function businessDate(now = new Date()) {
  const parts = Object.fromEntries(
    businessDateFormatter
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isEngineeringDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
  );
}

export const engineeringTiming = [
  "overdue",
  "today",
  "dueSoon",
  "attention",
  "normal",
  "pending",
  "paused",
  "cancelled",
  "completed",
] as const;
export type EngineeringTiming = (typeof engineeringTiming)[number];
export const engineeringStatuses = [
  "overdue",
  "atRisk",
  "normal",
  "pending",
  "paused",
  "cancelled",
  "completed",
] as const;
export type EngineeringStatus = (typeof engineeringStatuses)[number];
export const engineeringBuckets = [
  "overdue",
  "days0to7",
  "days8to15",
  "days16to30",
  "days31plus",
  "pending",
  "paused",
  "cancelled",
  "completed",
] as const;
export type EngineeringBucket = (typeof engineeringBuckets)[number];

export function engineeringStage(value: string | null) {
  return value?.normalize("NFKC").trim() || "";
}

export function isEngineeringComplete(row: Pick<EngineeringRow, "stage">) {
  return engineeringStage(row.stage) === "已完成";
}

export function engineeringEngineer(value: string | null) {
  return value?.normalize("NFKC").replace(/\s+/g, "").toLowerCase() || "";
}

export function engineeringCountdown(
  row: EngineeringRow,
  date: string,
): {
  timing: EngineeringTiming;
  status: EngineeringStatus;
  bucket: EngineeringBucket;
  days: number | null;
} {
  const stage = engineeringStage(row.stage);
  const terminal =
    stage === "已完成"
      ? "completed"
      : /^(取消|已取消)$/.test(stage)
        ? "cancelled"
        : /^(暂停|暂停\/延期|暂停\/延期\/取消|延期|已暂停)$/.test(stage)
          ? "paused"
          : null;
  if (terminal)
    return { timing: terminal, status: terminal, bucket: terminal, days: null };
  if (!isEngineeringDate(row.milestoneDate) || !isEngineeringDate(date)) {
    return {
      timing: "pending",
      status: "pending",
      bucket: "pending",
      days: null,
    };
  }
  const days =
    (Date.parse(row.milestoneDate) - Date.parse(date)) / dayInMilliseconds;
  if (days < 0)
    return { timing: "overdue", status: "overdue", bucket: "overdue", days };
  if (days <= 7)
    return {
      timing: days === 0 ? "today" : days <= 2 ? "dueSoon" : "attention",
      status: "atRisk",
      bucket: "days0to7",
      days,
    };
  return {
    timing: "normal",
    status: "normal",
    bucket: days <= 15 ? "days8to15" : days <= 30 ? "days16to30" : "days31plus",
    days,
  };
}

export const engineeringViews = [
  "team",
  "engineer",
  "key",
  "completed",
] as const;
export type EngineeringView = (typeof engineeringViews)[number];
export type EngineeringMetric = {
  by:
    | "sourceReview"
    | "ongoingTeam"
    | "overdueTeam"
    | "portfolio"
    | "brand"
    | "summaryStatus"
    | "timing"
    | "status"
    | "bucket"
    | "stage"
    | "engineer"
    | "engineerCompleted"
    | "engineerRemaining";
  value: string;
};
export type EngineeringFilters = {
  view: EngineeringView;
  team?: EngineeringTeamId;
  engineer?: string;
  from?: string;
  to?: string;
  undated?: boolean;
  metric?: EngineeringMetric;
};

export type EngineeringItem = {
  snapshot: EngineeringSnapshot;
  row: EngineeringRow;
  countdown: ReturnType<typeof engineeringCountdown>;
};

export function engineeringItems(
  snapshots: EngineeringSnapshot[],
  date: string,
): EngineeringItem[] {
  return snapshots.flatMap((snapshot) =>
    snapshot.rows
      .filter(
        (row) =>
          row.projectNumber || (row.parentProjectNumber && row.parentSourceRow),
      )
      .map((row) => ({
        snapshot,
        row,
        countdown: engineeringCountdown(row, date),
      })),
  );
}

export function filterEngineeringItems(
  items: EngineeringItem[],
  filters: EngineeringFilters,
): EngineeringItem[] {
  const metric = filters.metric;
  if (
    metric &&
    (metric.by === "portfolio" ||
      metric.by === "brand" ||
      metric.by === "summaryStatus")
  ) {
    const scope = filterEngineeringItems(items, {
      ...filters,
      metric: undefined,
    });
    const projects = engineeringProjects(scope);
    if (metric.by === "brand" && metric.value === "*") {
      const top = new Set(
        ongoingBrands(projects)
          .filter((b) => b.name)
          .slice(0, 7)
          .map((b) => b.name),
      );
      return projects
        .filter(
          (p) => p.lifecycle === "ongoing" && p.brand && !top.has(p.brand),
        )
        .flatMap((p) => p.members);
    }
    return projects
      .filter((project) => matchesProject(project, metric))
      .flatMap((project) => project.members);
  }
  return items.filter(({ snapshot, row, countdown }) => {
    const reviewOnly =
      row.archiveUnconfirmed ||
      (row.projectNumber && !projectCode(row.projectNumber));
    if (Boolean(reviewOnly) !== (filters.metric?.by === "sourceReview"))
      return false;
    if (filters.view === "key" && !row.keyProjectRows?.length) return false;
    if (filters.team && filters.team !== snapshot.teamId) return false;
    if (filters.view === "completed") {
      if (!isEngineeringComplete(row)) return false;
      if (filters.undated && row.completedDate) return false;
      if (
        filters.from &&
        (!row.completedDate || row.completedDate < filters.from)
      )
        return false;
      if (filters.to && (!row.completedDate || row.completedDate > filters.to))
        return false;
    } else if (
      !row.projectNumber ||
      (filters.view === "engineer" && !filters.team)
    ) {
      return false;
    }
    if (
      filters.engineer !== undefined &&
      filters.engineer !== engineeringEngineer(row.engineer)
    ) {
      return false;
    }
    if (!filters.metric || filters.metric.by === "sourceReview") return true;
    const { by, value } = filters.metric;
    if (
      by === "engineer" ||
      by === "engineerCompleted" ||
      by === "engineerRemaining"
    ) {
      return (
        engineeringEngineer(row.engineer) === value &&
        (by === "engineer" ||
          isEngineeringComplete(row) === (by === "engineerCompleted"))
      );
    }
    if (by === "stage") return engineeringStage(row.stage) === value;
    return (
      (by === "timing" || by === "bucket" || by === "status") &&
      countdown[by] === value
    );
  });
}

export function engineeringFilterQuery(filters: EngineeringFilters) {
  const query = new URLSearchParams({ view: filters.view });
  if (filters.team) query.set("team", filters.team);
  if (filters.engineer !== undefined) query.set("engineer", filters.engineer);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.undated) query.set("undated", "1");
  if (filters.metric) {
    query.set("by", filters.metric.by);
    query.set("value", filters.metric.value);
  }
  return query;
}

export function parseEngineeringFilters(
  query: URLSearchParams,
): EngineeringFilters | null {
  const view = query.get("view") ?? "team";
  const team = query.get("team");
  const from = query.get("from");
  const to = query.get("to");
  const engineer = query.get("engineer");
  const by = query.get("by");
  const value = query.get("value");
  if (
    !engineeringViews.some((entry) => entry === view) ||
    (team !== null && !isEngineeringTeamId(team)) ||
    (from !== null && !isEngineeringDate(from)) ||
    (to !== null && !isEngineeringDate(to)) ||
    (from && to && from > to) ||
    (by === null) !== (value === null)
  )
    return null;
  let metric: EngineeringMetric | undefined;
  if (value !== null) {
    if (
      by !== "sourceReview" &&
      by !== "portfolio" &&
      by !== "brand" &&
      by !== "summaryStatus" &&
      by !== "timing" &&
      by !== "status" &&
      by !== "bucket" &&
      by !== "stage" &&
      by !== "engineer" &&
      by !== "engineerCompleted" &&
      by !== "engineerRemaining"
    )
      return null;
    metric = { by, value };
  }
  return {
    view: view as EngineeringView,
    team: team ?? undefined,
    from: from ?? undefined,
    to: to ?? undefined,
    engineer: engineer ?? undefined,
    undated: query.get("undated") === "1",
    metric,
  };
}

export const summaryStatuses = [
  "normal",
  "atRisk",
  "overdue",
  "pending",
  "paused",
  "other",
  "completed",
] as const;

export function projectCode(value: string | null) {
  const code = value?.normalize("NFKC").trim().toUpperCase() ?? "";
  return /^(?:X{3,}|\*+)$/.test(code) ? "" : code;
}

function earlierMilestone(first: EngineeringItem, second: EngineeringItem) {
  if (first.countdown.days !== null && second.countdown.days !== null)
    return second.countdown.days < first.countdown.days ? second : first;
  return engineeringTiming.indexOf(second.countdown.timing) <
    engineeringTiming.indexOf(first.countdown.timing)
    ? second
    : first;
}

export function engineeringProjects(items: EngineeringItem[]) {
  const groups = new Map<string, EngineeringItem[]>();
  for (const item of items) {
    const code = projectCode(item.row.projectNumber);
    if (!code || item.row.archiveUnconfirmed) continue;
    const key = item.snapshot.teamId + ":" + code;
    const members = groups.get(key) ?? [];
    members.push(item);
    groups.set(key, members);
  }
  return Array.from(groups, ([key, members]) => {
    // Earliest live milestone wins. An undated open task outranks any closed task.
    const lead = members.reduce(earlierMilestone);
    const { status, timing } = lead.countdown;
    const lifecycle =
      status === "completed"
        ? "completed"
        : status === "paused" || status === "cancelled"
          ? "inactive"
          : "ongoing";
    const summaryStatus = status === "cancelled" ? "other" : status;
    return {
      key,
      lead,
      members,
      lifecycle,
      summaryStatus,
      timing,
      brand: lead.row.brand?.en ?? "",
    };
  });
}

export type EngineeringProject = ReturnType<typeof engineeringProjects>[number];

function matchesProject(
  project: EngineeringProject,
  { by, value }: EngineeringMetric,
) {
  if (by === "brand")
    return project.lifecycle === "ongoing" && project.brand === value;
  if (by === "summaryStatus") return project.summaryStatus === value;
  return (
    value === "all" ||
    project.lifecycle === value ||
    project.timing === value ||
    project.summaryStatus === value
  );
}

export function engineeringProjectTotals(projects: EngineeringProject[]) {
  return {
    all: projects.length,
    ongoing: projects.filter((p) => p.lifecycle === "ongoing").length,
    completed: projects.filter((p) => p.lifecycle === "completed").length,
    inactive: projects.filter((p) => p.lifecycle === "inactive").length,
    overdue: projects.filter((p) => p.timing === "overdue").length,
    today: projects.filter((p) => p.timing === "today").length,
    atRisk: projects.filter((p) => p.summaryStatus === "atRisk").length,
  };
}

export function ongoingBrands(projects: EngineeringProject[]) {
  const groups = new Map<string, { name: string; zh: string; count: number }>();
  for (const project of projects) {
    if (project.lifecycle !== "ongoing") continue;
    const name = project.brand;
    const entry = groups.get(name) ?? {
      name,
      zh: project.lead.row.brand?.zh ?? name,
      count: 0,
    };
    entry.count++;
    groups.set(name, entry);
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
}

export function brandShares(brands: ReturnType<typeof ongoingBrands>) {
  const named = brands.filter((b) => b.name);
  const entries = named.slice(0, 7);
  if (named.length > 7)
    entries.push({
      name: "*",
      zh: "*",
      count: named.slice(7).reduce((n, b) => n + b.count, 0),
    });
  return entries.concat(brands.filter((b) => !b.name));
}

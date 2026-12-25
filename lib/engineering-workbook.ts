import { createHash, randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { validateEngineeringWorkbookArchive } from "./engineering-archive";
import {
  extractEngineeringPhotos,
  type EngineeringExtractedPhoto,
} from "./engineering-photos";
import {
  isEngineeringComplete,
  type EngineeringRow,
  type EngineeringSnapshot,
  type EngineeringTeamId,
} from "./engineering";
import type { Finding, ImportBatch } from "./types";

const fieldHeaders = {
  projectNumber: /^项目编号$/,
  parentProjectNumber: /^项目编号\(展开[·・.]?联动用\)$/,
  market: /^市场$/,
  projectType: /^项目类型$/,
  typeDescription: /^项目类型\(描述\)$/,
  engineer: /^工程师$/,
  weeklyUpdate: /^每周重点更新(?:\d{1,2}\/\d{1,2})?$/,
  td: /^TD$/i,
  vm: /^VM\/刀版\/POG$/i,
  bom: /^BOM预计(?:完成)?时间$/i,
  stage: /^工程状态$/,
  milestone: /^时间节点(?:\(看样\/出货\/其他\))?$/,
  completed: /^已完成日期$/,
  notes: /^备注$/,
  sourceCountdown: /^完成倒计时(?:\(含加工\))?(?:\d{1,2}\/\d{1,2})?$/,
  sourceTiming: /^状态和时间$/,
  sourceStatus: /^状态归类$/,
} as const;

type Field = keyof typeof fieldHeaders;

const requiredFields: Field[] = [
  "projectNumber",
  "parentProjectNumber",
  "market",
  "projectType",
  "engineer",
  "weeklyUpdate",
  "stage",
  "milestone",
  "completed",
  "sourceCountdown",
  "sourceStatus",
];

const detailInputs: Field[] = [
  "market",
  "projectType",
  "typeDescription",
  "engineer",
  "weeklyUpdate",
  "td",
  "vm",
  "stage",
  "notes",
  "bom",
  "milestone",
  "completed",
];

const teamPrefixes: Record<EngineeringTeamId, RegExp> = {
  d3: /^D3(?=\s|[^A-Za-z0-9]|$)/i,
  "el-tr-wade": /^EL[\s-]+TR(?=[\s-]|[^A-Za-z0-9]|$)/i,
  fenty: /^FENTY(?=\s|[^A-Za-z0-9]|$)/i,
  fr: /^FR(?=\s|[^A-Za-z0-9]|$)/i,
  lvmh: /^LV(?:MH)?(?=\s|[^A-Za-z0-9]|$)/i,
  sephora: /^SEPHORA(?=\s|[^A-Za-z0-9]|$)/i,
  "sh-loreal": /^(?:SH\s*欧莱雅|SH[\s-]*LOREAL)(?=\s|[^A-Za-z0-9]|$)/i,
};

function cellText(cell: XLSX.CellObject | undefined): string | null {
  if (cell?.t === "e" || cell?.v == null) return null;
  return String(cell.v).trim() || null;
}

function headerText(cell: XLSX.CellObject): string {
  return (cellText(cell) ?? "").normalize("NFKC").replace(/\s+/g, "");
}

function templateHeaders(sheet: XLSX.WorkSheet) {
  const headersByRow = new Map<
    number,
    { fields: Map<Field, number>; photos: number[]; duplicate: boolean }
  >();
  for (const [address, cell] of Object.entries(sheet)) {
    if (!/^[A-Z]+\d+$/.test(address)) continue;
    const { r, c } = XLSX.utils.decode_cell(address);
    if (r >= 20) continue;
    const header = headerText(cell as XLSX.CellObject);
    if (!header) continue;
    const group = headersByRow.get(r) ?? {
      fields: new Map<Field, number>(),
      photos: [],
      duplicate: false,
    };
    headersByRow.set(r, group);
    const field = (Object.keys(fieldHeaders) as Field[]).find((key) =>
      fieldHeaders[key].test(header),
    );
    if (field) {
      if (group.fields.has(field)) group.duplicate = true;
      group.fields.set(field, c);
    }
    if (/^项目照片[1-9]\d*$/.test(header)) group.photos.push(c + 1);
  }
  return [...headersByRow].filter(
    ([, group]) =>
      !group.duplicate &&
      group.photos.length > 0 &&
      requiredFields.every((field) => group.fields.has(field)),
  );
}

function knownTeam(value: string) {
  return (Object.keys(teamPrefixes) as EngineeringTeamId[]).find((team) =>
    teamPrefixes[team].test(value.trim()),
  );
}

function dateOnly(year: number, month: number, day: number): string | null {
  if (
    year < 1900 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  )
    return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return null;
  return date.toISOString().slice(0, 10);
}

export function engineeringReportDate(value: string): string | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return parts
    ? dateOnly(Number(parts[1]), Number(parts[2]), Number(parts[3]))
    : null;
}

function workbookDate(
  cell: XLSX.CellObject | undefined,
  date1904: boolean,
): string | null {
  if (
    cell?.t === "n" &&
    typeof cell.v === "number" &&
    typeof cell.z === "string" &&
    XLSX.SSF.is_date(cell.z) &&
    Number.isFinite(cell.v) &&
    cell.v > 0
  ) {
    const parts = XLSX.SSF.parse_date_code(cell.v, { date1904 });
    return parts ? dateOnly(parts.y, parts.m, parts.d) : null;
  }
  const text = cellText(cell);
  const parts =
    /^(\d{4})\s*(?:[-/.年])\s*(\d{1,2})\s*(?:[-/.月])\s*(\d{1,2})日?$/.exec(
      text ?? "",
    );
  return parts
    ? dateOnly(Number(parts[1]), Number(parts[2]), Number(parts[3]))
    : null;
}

function cachedDate(text: string, reportDate: string): string | null {
  const parts = /(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(text);
  if (!parts) return null;
  const year = Number(reportDate.slice(0, 4));
  const report = Date.parse(reportDate);
  return (
    [year, year - 1, year + 1]
      .map((candidate) =>
        dateOnly(candidate, Number(parts[1]), Number(parts[2])),
      )
      .filter((date): date is string => date !== null)
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a) - report) - Math.abs(Date.parse(b) - report),
      )[0] ?? null
  );
}

function fileDate(fileName: string) {
  let date: string | null = null;
  for (const [, year, month, day] of fileName.matchAll(
    /(?:^|\D)(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})(?!\d)/g,
  )) {
    date = dateOnly(Number(year), Number(month), Number(day)) ?? date;
  }
  return date;
}

type ParsedEngineeringWorkbook = {
  snapshot: EngineeringSnapshot;
  sheets: ImportBatch["sheets"];
  findings: Finding[];
  photos: EngineeringExtractedPhoto[];
};

export async function parseEngineeringWorkbook(
  bytes: Buffer,
  fileName: string,
  teamId: EngineeringTeamId,
  reportDate: string,
): Promise<ParsedEngineeringWorkbook> {
  if (!engineeringReportDate(reportDate))
    throw new Error("Invalid engineering report date");
  if (!/\.xlsx$/i.test(fileName) || fileName.startsWith("~$"))
    throw new Error("Select an Engineering .xlsx workbook");
  validateEngineeringWorkbookArchive(bytes);
  const workbook = XLSX.read(bytes, {
    type: "buffer",
    cellFormula: true,
    cellNF: true,
    cellText: false,
    bookVBA: false,
  });
  const candidates = workbook.SheetNames.flatMap((name, index) => {
    const normalized = name.normalize("NFKC").replace(/\s+/g, "");
    if (
      workbook.Workbook?.Sheets?.[index]?.Hidden ||
      (!normalized.includes("项目明细") && normalized !== "项目进度明细(新版)")
    )
      return [];
    const sheet = workbook.Sheets[name];
    return templateHeaders(sheet).map(([header, fields]) => ({
      name,
      sheet,
      header,
      ...fields,
    }));
  });
  const findings: Finding[] = [];
  const snapshot: EngineeringSnapshot = {
    id: randomUUID(),
    teamId,
    reportDate,
    calculatedDate: null,
    fileName,
    sheet: candidates.length === 1 ? candidates[0].name : "",
    fingerprint: createHash("sha256").update(bytes).digest("hex"),
    rows: [],
  };
  const sheets = workbook.SheetNames.map((name, index) => ({
    name,
    rows:
      XLSX.utils.decode_range(workbook.Sheets[name]["!ref"] ?? "A1").e.r + 1,
    kind:
      name === snapshot.sheet
        ? "Engineering detail"
        : workbook.Workbook?.Sheets?.[index]?.Hidden
          ? "Hidden supporting sheet"
          : "Supporting sheet",
  }));
  const result: ParsedEngineeringWorkbook = {
    snapshot,
    sheets,
    findings,
    photos: [],
  };
  if (candidates.length !== 1) {
    findings.push({
      severity: "error",
      code: "engineeringDetailTemplate",
      message:
        "A single visible Engineering project detail sheet with the required headers is needed.",
    });
    return result;
  }

  const { name, sheet, header, fields, photos: photoColumns } = candidates[0];
  const sheetTeam = knownTeam(name);
  const fileTeam = knownTeam(fileName);
  if (
    (sheetTeam && sheetTeam !== teamId) ||
    (fileTeam && fileTeam !== teamId)
  ) {
    findings.push({
      severity: "error",
      code: "engineeringTeamMismatch",
      message:
        "The workbook Team does not match the selected Engineering Team.",
    });
    return result;
  }
  if (!sheetTeam && !fileTeam)
    findings.push({
      severity: "review",
      code: "engineeringTeamUnverified",
      message:
        "The workbook does not identify a known Engineering Team. Verify the selected Team.",
    });
  const date1904 = workbook.Workbook?.WBProps?.date1904 === true;
  const get = (row: number, field: Field): XLSX.CellObject | undefined => {
    const column = fields.get(field);
    return column === undefined
      ? undefined
      : sheet[XLSX.utils.encode_cell({ r: row, c: column })];
  };
  const title = cellText(sheet.A1) ?? "";
  const weeklyHeader = cellText(get(header, "weeklyUpdate")) ?? "";
  const countdownHeader = cellText(get(header, "sourceCountdown")) ?? "";
  const calculatedDates = [
    ...new Set(
      [title, weeklyHeader, countdownHeader]
        .map((value) => cachedDate(value, reportDate))
        .filter((date): date is string => date !== null),
    ),
  ];
  snapshot.calculatedDate =
    calculatedDates.length === 1 ? calculatedDates[0] : null;
  const namedDate = fileDate(fileName);
  if (
    calculatedDates.some((date) => date !== reportDate) ||
    (namedDate && namedDate !== reportDate)
  ) {
    const cacheEvidence = calculatedDates.join(", ") || "—";
    findings.push({
      severity: "review",
      code: "engineeringPeriodMismatch",
      message: `Verify the reporting period ${reportDate}. Filename date ${namedDate ?? "—"}, workbook calculation date ${cacheEvidence}.`,
      params: {
        reportDate,
        fileDate: namedDate ?? "—",
        calculatedDate: cacheEvidence,
      },
    });
  }

  const rowNumbers = new Set<number>();
  const detailColumns = new Set(fields.values());
  const photoIndexes = new Set(photoColumns.map((column) => column - 1));
  for (const address of Object.keys(sheet)) {
    if (!/^[A-Z]+\d+$/.test(address)) continue;
    const { r, c } = XLSX.utils.decode_cell(address);
    if (r > header && (detailColumns.has(c) || photoIndexes.has(c)))
      rowNumbers.add(r);
  }
  const parents = new Map<string, number>();
  let previousProject: string | null = null;
  const identity = new Set<number>();
  const rowByNumber = new Map<number, EngineeringRow>();
  const isMarker = (source: string | null) =>
    source === "已完成" ||
    source === "待定" ||
    source === "暂停" ||
    source === "—" ||
    source === "-";
  for (const index of [...rowNumbers].sort((a, b) => a - b)) {
    const sourceRow = index + 1;
    const value = (field: Field) => cellText(get(index, field));
    const projectNumber = value("projectNumber");
    const expandedCell = get(index, "parentProjectNumber");
    const expanded = cellText(expandedCell);
    const stage = value("stage");
    const engineer = value("engineer");
    const hasInput = detailInputs.some((field) => {
      const cell = get(index, field);
      return Boolean(cellText(cell)) && !cell?.f && !cell?.F;
    });
    if (!projectNumber && !hasInput && !(expanded && (stage || engineer)))
      continue;
    const previousParent = expanded ? parents.get(expanded) : undefined;
    const canUseParent =
      previousParent !== undefined &&
      (!expandedCell?.f ||
        !/\bLOOKUP\s*\(/i.test(expandedCell.f) ||
        previousProject === expanded);
    const parentSourceRow =
      !projectNumber && canUseParent ? previousParent : null;
    const rowReview: string[] = [];
    if (projectNumber) {
      parents.set(projectNumber, sourceRow);
      previousProject = projectNumber;
      if (expanded && expanded !== projectNumber)
        rowReview.push("projectLinkMismatch");
    } else if (!parentSourceRow) rowReview.push("unlinkedProjectRow");
    if (projectNumber || parentSourceRow) identity.add(sourceRow);

    const bomCell = get(index, "bom");
    const bomSource = cellText(bomCell);
    const bomDate = workbookDate(bomCell, date1904);
    if (bomCell?.t === "e" || (bomSource && !bomDate && !isMarker(bomSource)))
      rowReview.push("invalidBomDate");
    const milestoneCell = get(index, "milestone");
    const milestoneSource = cellText(milestoneCell);
    const milestoneDate = workbookDate(milestoneCell, date1904);
    if (
      milestoneCell?.t === "e" ||
      (milestoneSource && !milestoneDate && !isMarker(milestoneSource))
    ) {
      rowReview.push("invalidMilestoneDate");
    }
    const completionCell = get(index, "completed");
    const complete = isEngineeringComplete({ stage });
    const completedDate =
      complete && !completionCell?.f && !completionCell?.F
        ? workbookDate(completionCell, date1904)
        : null;
    if (complete && !completedDate) rowReview.push("missingCompletionDate");
    if (completedDate && completedDate > reportDate)
      rowReview.push("completionAfterCutoff");
    const row: EngineeringRow = {
      id: `${snapshot.id}-${sourceRow}`,
      sourceRow,
      projectNumber,
      parentProjectNumber: projectNumber ? null : expanded,
      parentSourceRow,
      market: value("market"),
      projectType: value("projectType"),
      typeDescription: value("typeDescription"),
      engineer,
      weeklyUpdate: value("weeklyUpdate"),
      td: value("td"),
      vm: value("vm"),
      bomDate,
      bomSource,
      stage,
      milestoneDate,
      milestoneSource,
      completedDate,
      notes: value("notes"),
      sourceCountdown: value("sourceCountdown"),
      sourceTiming: value("sourceTiming"),
      sourceStatus: value("sourceStatus"),
      photos: [],
      review: rowReview,
    };
    rowByNumber.set(sourceRow, row);
    snapshot.rows.push(row);
  }
  if (!snapshot.rows.some((row) => row.projectNumber !== null)) {
    findings.push({
      severity: "error",
      code: "engineeringNoProjects",
      message:
        "The detail sheet has no project rows with a source project number.",
    });
    return result;
  }

  const extracted = await extractEngineeringPhotos(
    bytes,
    name,
    photoColumns,
    identity,
  );
  result.photos = extracted.photos;
  for (const photo of result.photos) {
    rowByNumber.get(photo.row)?.photos.push({ id: photo.id, cell: photo.cell });
  }
  for (const item of extracted.reviews) {
    const address = item.cell?.match(/^[A-Z]+(\d+)$/);
    if (address) {
      rowByNumber.get(Number(address[1]))?.review.push("photoReview");
    }
  }
  if (extracted.reviews.length)
    findings.push({
      severity: "review",
      code: "engineeringPhotoReview",
      message: `${extracted.reviews.length} photo references need review and are omitted from the published list.`,
      params: { count: extracted.reviews.length },
    });
  const knownRows = snapshot.rows.filter(
    (row) => row.projectNumber !== null,
  ).length;
  const continuations = snapshot.rows.filter(
    (row) => row.parentSourceRow !== null,
  ).length;
  const rowReviews = snapshot.rows.filter((row) => row.review.length).length;
  if (rowReviews)
    findings.push({
      severity: "review",
      code: "engineeringRowReview",
      message: `${rowReviews} detail rows have source fields that need review.`,
      params: { count: rowReviews },
    });
  findings.push({
    severity: "info",
    code: "engineeringRowsParsed",
    message: `${knownRows} project rows, ${continuations} linked continuation rows and ${result.photos.length} assigned photo references.`,
    params: {
      projects: knownRows,
      continuations,
      photos: result.photos.length,
    },
  });
  const detailInventory = sheets.find((entry) => entry.name === name);
  if (detailInventory) detailInventory.rows = snapshot.rows.length;
  return result;
}

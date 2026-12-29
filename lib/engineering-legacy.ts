import { createHash, randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { validateEngineeringWorkbookArchive } from "./engineering-archive";
import { extractEngineeringPhotos } from "./engineering-photos";
import {
  cellText,
  workbookDate,
  type ParsedEngineeringWorkbook,
} from "./engineering-workbook";
import { isEngineeringDate, type EngineeringRow } from "./engineering";
import { engineeringWorkbookContentType } from "./engineering-upload";

export type WorkbookInput = { fileName: string; bytes: Buffer };
export function sourceInfo({ fileName, bytes }: WorkbookInput) {
  return {
    fileName,
    fingerprint: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function readEngineeringSource(input: WorkbookInput) {
  if (
    !engineeringWorkbookContentType(input.fileName) ||
    !/\.xlsx$/i.test(input.fileName)
  )
    throw new Error("Expected an Engineering .xlsx source");
  validateEngineeringWorkbookArchive(input.bytes);
  return XLSX.read(input.bytes, {
    type: "buffer",
    cellNF: true,
    cellText: false,
    bookVBA: false,
  });
}

// Each layout has a different business plan, actuals and progress column.
// The two MAC sources have distinct layouts and may share project numbers.
const layouts = {
  "TR on going": { progress: "I", due: "H", risk: "J", action: "K" },
  BBW在做项目清单: { progress: "T", due: "M", risk: "U", action: "V" },
  MAC: { progress: "S", due: "M", risk: "T", action: "U" },
  "MAC on going": { progress: "L", due: "K", risk: "M", action: "N" },
  "TFO on going": { progress: "S", due: "M", risk: "T", action: "U" },
  整店: { progress: "S", due: "M", risk: "W", action: "X" },
} as const;

function checkIdentity(sheet: XLSX.WorkSheet, row: number) {
  for (const [column, expected] of Object.entries({
    A: "工程师",
    B: "项目号",
    C: "项目名称",
    D: "项目类别",
    F: "项目/照片",
  })) {
    if (cellText(sheet[column + row])?.replace(/\s/g, "") !== expected)
      throw new Error("Unrecognized legacy project columns");
  }
}

export async function parseLegacyTeam(
  files: WorkbookInput[],
  teamId: "store" | "elc",
  reportDate: string,
) {
  const sources = files.map(sourceInfo);
  if (
    !isEngineeringDate(reportDate) ||
    files.length !== (teamId === "store" ? 1 : 5)
  )
    throw new Error(
      "Provide one complete legacy Team for a single report date",
    );
  const result: ParsedEngineeringWorkbook = {
    snapshot: {
      id: randomUUID(),
      teamId,
      reportDate,
      calculatedDate: null,
      fileName: files.map((f) => f.fileName).join(" · "),
      sheet: "",
      sources,
      fingerprint: createHash("sha256")
        .update(JSON.stringify(sources))
        .digest("hex"),
      rows: [],
    },
    sheets: [],
    findings: [],
    photos: [],
  };
  const seen = new Set<string>();
  let photoReviews = 0;
  for (const input of files) {
    const book = readEngineeringSource(input);
    const active = book.SheetNames[0];
    const store = teamId === "store";
    const archive = store ? "已完成项目" : "已结案或已暂停项目";
    if (
      book.SheetNames.length !== 2 ||
      book.SheetNames[1] !== archive ||
      book.Workbook?.Sheets?.some((s) => s.Hidden) ||
      !Object.hasOwn(layouts, active) ||
      (active === "整店") !== store ||
      seen.has(active) ||
      !(store ? /^整店/ : /^ELC/i).test(input.fileName)
    )
      throw new Error("Legacy Team or sheet set mismatch");
    seen.add(active);
    const layout = layouts[active as keyof typeof layouts];
    const activeSheet = book.Sheets[active];
    checkIdentity(activeSheet, 4);
    const header = (col: string) => cellText(activeSheet[col + "4"]) ?? "";
    const dueHeader =
      layout.due === "M" && active === "BBW在做项目清单"
        ? cellText(activeSheet.M5)
        : header(layout.due);
    if (
      !header(layout.progress).endsWith("项目进度") ||
      !/^(工程端完成时间|项目完成时间|出货时间)$/.test(dueHeader ?? "") ||
      header(layout.risk) !== "风险预估" ||
      !header(layout.action).startsWith("解决方案")
    )
      throw new Error("Unrecognized legacy milestone or update fields");
    const date1904 = book.Workbook?.WBProps?.date1904 === true;
    for (const name of book.SheetNames) {
      const sheet = book.Sheets[name];
      const closed = name === archive;
      const start = closed && !store ? 2 : 6;
      const rows: EngineeringRow[] = [];
      const numbers = [
        ...new Set(
          Object.keys(sheet)
            .filter((a) => /^[A-Z]+\d+$/.test(a))
            .map((a) => XLSX.utils.decode_cell(a).r + 1)
            .filter((n) => n >= start),
        ),
      ].sort((a, b) => a - b);
      if (closed && (numbers.length || sheet.B1)) {
        checkIdentity(sheet, start === 2 ? 1 : 4);
        if (
          cellText(sheet[store ? "I4" : "I1"]) !==
          (store ? "项目实际完成时间" : "项目结案时间")
        )
          throw new Error("Unrecognized closure column");
      }
      for (const n of numbers) {
        const value = (col: string) => cellText(sheet[col + n]);
        const code = value("B");
        if (code && /^备注[：:]/.test(code)) continue;
        const merged =
          !code &&
          sheet["!merges"]?.find(
            (m) =>
              m.s.c === 1 && m.e.c === 1 && m.s.r < n - 1 && m.e.r >= n - 1,
          );
        const parent = merged
          ? rows.find((r) => r.sourceRow === merged.s.r + 1)
          : undefined;
        if (!code && !parent && !value("C") && !value("D") && !value("F"))
          continue;
        const literalDate = (col: string) => {
          const cell = sheet[col + n];
          return cell?.f || cell?.F ? null : workbookDate(cell, date1904);
        };
        const review: string[] = [];
        if (!code && !parent) review.push("unlinkedProjectRow");
        const closure = closed ? value("I") : null;
        // Some historical rows paste an entire active template past column J.
        const shifted =
          closed && !store && [..."KLMNOPQRSTUV"].some((col) => value(col));
        const closureDate = closed && !shifted ? literalDate("I") : null;
        const cancelled =
          closed && !store && /^(客户)?取消(制作)?$/.test(closure ?? "");
        const completed =
          closed &&
          !cancelled &&
          (store ||
            !!closureDate ||
            (!shifted &&
              /^(?:\d{4}\/)?\d{1,2}[-./]\d{1,2}完成$/.test(closure ?? "")));
        const archiveUnconfirmed = closed && !completed && !cancelled;
        if (archiveUnconfirmed) review.push("archiveUnconfirmed");
        if (completed && !closureDate) review.push("missingCompletionDate");
        if (closureDate && closureDate > reportDate)
          review.push("completionAfterCutoff");
        const milestoneDate = closed ? null : literalDate(layout.due);
        const milestoneSource = closed ? null : value(layout.due);
        if (
          milestoneSource &&
          !milestoneDate &&
          !/^(?:\/|-|TBD|待定)$/i.test(milestoneSource)
        )
          review.push("invalidMilestoneDate");
        const notes = closed
          ? [!closureDate && closure, value("J")]
          : [value(layout.risk), value(layout.action)];
        const plannedBom = !closed && layout.due === "M";
        rows.push({
          id: randomUUID(),
          sourceFile: input.fileName,
          sourceSheet: name,
          sourceRow: n,
          projectNumber: code,
          parentProjectNumber: parent?.projectNumber ?? null,
          parentSourceRow: parent?.sourceRow ?? null,
          engineer: value("A") ?? parent?.engineer ?? null,
          projectType: value("D"),
          typeDescription: value("C"),
          market: null,
          weeklyUpdate: closed ? null : value(layout.progress),
          td: null,
          vm: null,
          bomSource: plannedBom ? value("L") : null,
          bomDate: plannedBom ? literalDate("L") : null,
          milestoneDate,
          milestoneSource,
          completedDate: completed ? closureDate : null,
          stage: completed ? "已完成" : cancelled ? "取消" : null,
          archiveUnconfirmed,
          notes: notes.filter(Boolean).join("\n") || null,
          sourceCountdown: null,
          sourceStatus: null,
          photos: [],
          review,
        });
      }
      if (!closed && !rows.some((r) => r.projectNumber))
        throw new Error("Empty legacy detail");
      const byNumber = new Map(
        rows
          .filter((r) => r.projectNumber || r.parentSourceRow)
          .map((r) => [r.sourceRow, r]),
      );
      const extracted = await extractEngineeringPhotos(
        input.bytes,
        name,
        [6],
        new Set(byNumber.keys()),
      );
      for (const photo of extracted.photos)
        byNumber
          .get(photo.row)
          ?.photos.push({ id: photo.id, cell: photo.cell });
      for (const item of extracted.reviews)
        byNumber
          .get(Number(item.cell?.match(/\d+$/)?.[0]))
          ?.review.push("photoReview");
      result.photos.push(...extracted.photos);
      photoReviews += extracted.reviews.length;
      result.sheets.push({ name, rows: rows.length, kind: input.fileName });
      result.snapshot.rows.push(...rows);
    }
  }
  result.snapshot.sheet = [...seen].join(" · ");
  if (photoReviews)
    result.findings.push({
      severity: "review",
      code: "engineeringPhotoReview",
      message: "Legacy image links need review.",
      params: { count: photoReviews },
    });
  const rows = result.snapshot.rows;
  const count = rows.filter((r) => r.review.length).length;
  if (count)
    result.findings.push({
      severity: "review",
      code: "engineeringRowReview",
      message: "Legacy records need review.",
      params: { count },
    });
  result.findings.push({
    severity: "info",
    code: "engineeringRowsParsed",
    message: "Legacy project rows analyzed.",
    params: {
      projects: rows.filter((r) => r.projectNumber).length,
      continuations: rows.filter((r) => r.parentSourceRow).length,
      photos: result.photos.length,
    },
  });
  return result;
}

import { createHash } from "node:crypto";
import XLSX, { type CellObject, type WorkSheet } from "xlsx";
import type { DomesticFreightCategory, DomesticFreightRow, DomesticFreightSource } from "./domestic-freight";

const templates = {
  installation: { name: "国内安装运输", sheet: (year: number) => `${year % 100}年汇总`, summaryColumn: "D", summaryHeader: "总运费", countColumn: "B" },
  lalamove: { name: "货拉拉", sheet: () => "数据源", summaryColumn: "B", summaryHeader: "实付金额", countColumn: "" },
  kye: { name: "跨越", sheet: () => "Total", summaryColumn: "C", summaryHeader: "应付金额", countColumn: "B" },
} satisfies Record<DomesticFreightCategory, unknown>;
const sourceMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function cell(sheet: WorkSheet, address: string): CellObject | undefined {
  return sheet[address] as CellObject | undefined;
}

function sourceText(value: CellObject | undefined) {
  if (value?.v == null) return "";
  return String(value.w ?? value.v).trim();
}

function cents(value: CellObject | undefined, location: string) {
  const scaled = typeof value?.v === "number" ? value.v * 100 : NaN;
  const rounded = Math.round(scaled);
  if (!Number.isSafeInteger(rounded) || Math.abs(scaled - rounded) > 0.00001)
    throw new Error(`Expected a cached amount in RMB with cent precision at ${location}`);
  return rounded;
}

function detailDate(value: CellObject | undefined) {
  if (typeof value?.v === "number") {
    const date = XLSX.SSF.parse_date_code(value.v);
    if (date) return [date.y, date.m, date.d].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
  }
  return sourceText(value);
}

export function analyzeDomesticFreight(
  file: string,
  data: Buffer,
  year: number,
  category: DomesticFreightCategory,
): DomesticFreightSource {
  const template = templates[category];
  if (!template || !file.startsWith(String(year)) || !file.includes(template.name) || !/已对齐\.xlsx$/u.test(file))
    throw new Error("Expected an aligned workbook for the selected category and year");
  const sheet = template.sheet(year);
  const workbook = XLSX.read(data, { sheets: [sheet, "Summary"], cellFormula: true });
  const detail = workbook.Sheets[sheet];
  const summary = workbook.Sheets.Summary;
  if (!detail || !summary || sourceText(cell(detail, "AL3")) !== "总金额" ||
      !sourceText(cell(detail, "AH2")).includes("(RMB)"))
    throw new Error("The aligned detail headers or expected worksheets are missing");

  // Follow materialized AL cells rather than the formatted worksheet dimension.
  const rows: DomesticFreightRow[] = [];
  for (const address of Object.keys(detail)) {
    if (!/^AL\d+$/.test(address)) continue;
    const sourceRow = Number(address.slice(2));
    const value = cell(detail, address);
    if (sourceRow < 5 || (value?.v == null && !value?.f)) continue;
    rows.push({
      sourceRow,
      cents: cents(value, `${sheet}!${address}`),
      date: detailDate(cell(detail, `A${sourceRow}`)),
      job: sourceText(cell(detail, `I${sourceRow}`)),
      origin: sourceText(cell(detail, `L${sourceRow}`)),
      destination: sourceText(cell(detail, `M${sourceRow}`)),
    });
  }
  rows.sort((a, b) => a.sourceRow - b.sourceRow);
  const importedRows = new Set(rows.map(({ sourceRow }) => sourceRow));
  for (const address of Object.keys(detail)) {
    const match = /^(?:A|D|G|I|L|M)(\d+)$/.exec(address);
    if (match && Number(match[1]) >= 5 && sourceText(cell(detail, address)) && !importedRows.has(Number(match[1])))
      throw new Error(`Aligned detail without an amount at ${sheet}!${address}`);
  }

  const column = template.summaryColumn;
  const months: DomesticFreightSource["summary"]["months"] = [];
  let totalRow = 0;
  let count = 0;
  let hasHeader = false;
  for (let index = 1; index <= 25; index++) {
    const label = sourceText(cell(summary, `A${index}`));
    const amount = cell(summary, `${column}${index}`);
    if (sourceText(amount).includes(template.summaryHeader)) hasHeader = true;
    if (label === "总计") {
      totalRow = index;
      break;
    }
    const month = sourceMonths.indexOf(label) + 1;
    if (!month) continue;
    if (months.some((item) => item.month === month)) throw new Error(`Duplicate statement month ${month}`);
    months.push({ month, cents: cents(amount, `Summary!${column}${index}`) });
    if (template.countColumn) {
      const value = cell(summary, `${template.countColumn}${index}`)?.v;
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
        throw new Error(`Invalid statement row count for month ${month}`);
      count += value;
    }
  }
  if (!hasHeader || !totalRow || !months.length || !rows.length || (template.countColumn && count !== rows.length))
    throw new Error("The aligned details and source statement headers or row counts do not reconcile");
  const totalCents = cents(cell(summary, `${column}${totalRow}`), `Summary!${column}${totalRow}`);
  if (months.reduce((total, month) => total + month.cents, 0) !== totalCents)
    throw new Error("The monthly statement amounts do not reconcile with the source statement total");
  const parkingCents = category === "installation"
    ? cents(cell(summary, `E${totalRow}`), `Summary!E${totalRow}`)
    : undefined;
  return {
    year, category, file, sheet, rows,
    sha256: createHash("sha256").update(data).digest("hex"),
    summary: { sheet: "Summary", column, totalRow, totalCents, months, parkingCents },
  };
}

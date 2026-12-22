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

function measure(value: CellObject | undefined, address: string) {
  if (value?.v == null || value.v === "") return undefined;
  if (typeof value.v !== "number" || !Number.isFinite(value.v))
    throw new Error(`Invalid numeric measurement at ${address}`);
  return value.v;
}

// Use the existing ordered statement blocks only if every boundary can be verified.
// Never allocate an ambiguous block or infer a billing month from a shipping date.
function statementPeriods(
  workbook: XLSX.WorkBook, year: number, category: DomesticFreightCategory, rows: DomesticFreightRow[],
  months: DomesticFreightSource["summary"]["months"], counts: number[],
) {
  const periods: number[] = [];
  if (category === "lalamove") {
    const boundaries = new Map<number, number>();
    let sum = 0;
    rows.forEach((row, i) => {
      sum += row.cents;
      boundaries.set(sum, boundaries.has(sum) ? -1 : i + 1);
    });
    let running = 0;
    for (const [i, item] of months.entries()) {
      running += item.cents;
      const end = i === months.length - 1 ? rows.length : boundaries.get(running);
      if (end === undefined || end <= periods.length || (end === rows.length && sum !== running)) return;
      while (periods.length < end) periods.push(item.month);
    }
  } else {
    const installation = category === "installation";
    for (const [index, { month, cents: expected }] of months.entries()) {
      const name = installation ? `${year % 100}年${month}月` : String(month);
      const tab = workbook.Sheets[name];
      if (!tab) return;
      const header = Object.keys(tab).find((key) => /^[A-Z]+[1-4]$/.test(key) &&
        sourceText(cell(tab, key)).startsWith(installation ? "总运费" : "应付金额"));
      if (!header) return;
      const { r, c } = XLSX.utils.decode_cell(header);
      const freight = XLSX.utils.encode_col(c);
      const parking = XLSX.utils.encode_col(c + 1);
      const hasParking = installation && sourceText(cell(tab, parking + (r + 1))).startsWith("停车费");
      let subtotal = 0;
      for (let j = 0; j < counts[index]; j++) {
        const line = r + 2 + j;
        const amount = cell(tab, freight + line);
        if (typeof amount?.v !== "number") return;
        const original = cents(amount, `${name}!${freight}${line}`);
        const aligned = rows[periods.length].cents;
        if (original !== aligned) {
          const fee = hasParking && cell(tab, parking + line);
          if (!fee || typeof fee.v !== "number" || original + cents(fee, `${name}!${parking}${line}`) !== aligned) return;
        }
        subtotal += original;
        periods.push(month);
      }
      if (subtotal !== expected) return;
    }
  }
  if (periods.length === rows.length)
    rows.forEach((row, index) => { row.statementMonth = periods[index]; });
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
  const monthly = category === "lalamove" ? [] : sourceMonths.map((_, i) =>
    category === "kye" ? String(i + 1) : `${year % 100}年${i + 1}月`);
  const workbook = XLSX.read(data, { sheets: [sheet, "Summary", ...monthly], cellFormula: true });
  const detail = workbook.Sheets[sheet];
  const summary = workbook.Sheets.Summary;
  if (!detail || !summary || sourceText(cell(detail, "AL3")) !== "总金额" ||
      !sourceText(cell(detail, "AH2")).includes("(RMB)"))
    throw new Error("The aligned detail headers or expected worksheets are missing");

  if ((category === "installation" && !/^cubic/i.test(sourceText(cell(detail, "AA2")))) ||
      (category === "kye" && !/^chargeable weight\s*\(kgs?\)/i.test(sourceText(cell(detail, "AE2")))))
    throw new Error("Missing aligned Cubic or Chargeable weight header");

  // Follow materialized AL cells rather than the formatted worksheet dimension.
  const rows: DomesticFreightRow[] = [];
  for (const address of Object.keys(detail)) {
    if (!/^AL\d+$/.test(address)) continue;
    const sourceRow = Number(address.slice(2));
    const value = cell(detail, address);
    if (sourceRow < 5 || (value?.v == null && !value?.f)) continue;
    rows.push({
      sourceRow,
      cubic: category === "installation" ? measure(cell(detail, `AA${sourceRow}`), `${sheet}!AA${sourceRow}`) : undefined,
      chargeableWeight: category === "kye" ? measure(cell(detail, `AE${sourceRow}`), `${sheet}!AE${sourceRow}`) : undefined,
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
  const counts: number[] = [];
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
      counts.push(value);
      count += value;
    }
  }
  if (!hasHeader || !totalRow || !months.length || !rows.length || (template.countColumn && count !== rows.length))
    throw new Error("The aligned details and source statement headers or row counts do not reconcile");
  const totalCents = cents(cell(summary, `${column}${totalRow}`), `Summary!${column}${totalRow}`);
  if (months.reduce((total, month) => total + month.cents, 0) !== totalCents)
    throw new Error("The monthly statement amounts do not reconcile with the source statement total");
  statementPeriods(workbook, year, category, rows, months, counts);
  const parkingCents = category === "installation"
    ? cents(cell(summary, `E${totalRow}`), `Summary!E${totalRow}`)
    : undefined;
  return {
    year, category, file, sheet, rows,
    sha256: createHash("sha256").update(data).digest("hex"),
    summary: { sheet: "Summary", column, totalRow, totalCents, months, parkingCents },
  };
}

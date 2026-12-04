import * as XLSX from "xlsx";
import { excelDate } from "./receivables-parser";
import { isExcludedDdcInvoice } from "./receivables";
import type { Finding } from "./types";
import type { ReceivableRecord, AgingBucket } from "./receivables-types";
const text = (v: unknown) => String(v ?? "").trim();
const ddcOrganization = "迪亚姆展示设备（昆山）有限公司";
const currencyCode = (value: unknown) =>
  text(value) === "欧元" ? "EUR" : text(value) === "人民币" ? "RMB" : null;
const bucketFor = (days: number | null): AgingBucket =>
  days === null
    ? "unclassified"
    : days <= 0
      ? "not-due"
      : days <= 30
        ? "1-30"
        : days <= 60
          ? "31-60"
          : days <= 90
            ? "61-90"
            : days <= 120
              ? "91-120"
              : "over-120";
const isLedger = (ws: XLSX.WorkSheet) =>
  ws.A1?.v === "序号" && ws.Q1?.v === "余额" && ws.L1?.v === "最后到期日";
const isClassifiedDetail = (ws: XLSX.WorkSheet) =>
  ws.A1?.v === "序号" &&
  ws.G1?.v === "Customer Group" &&
  ws.M1?.v === "最后到期日" &&
  ws.R1?.v === "余额";
const reportLedgerHeaders = [
  "结算组织",
  "往来类型",
  "往来单位编码",
  "往来单位名称",
  "Customer Group",
  "币种",
  "数据范围",
  "收款条件",
  "单据编号",
  "业务日期",
  "最后到期日",
  "记账日期",
];
const reportDetailHeaders = [
  ...reportLedgerHeaders,
  "报表截止日期",
  "逾期天数",
  "应收金额",
  "余额",
  "Sales Team",
  "Status",
  "PIC",
];
const hasHeaders = (ws: XLSX.WorkSheet, headers: string[]) =>
  headers.every(
    (label, c) => text(ws[XLSX.utils.encode_cell({ r: 0, c })]?.v) === label,
  );
const isReportDetail = (ws: XLSX.WorkSheet) =>
  hasHeaders(ws, reportDetailHeaders);
const isReportLedger = (ws: XLSX.WorkSheet) =>
  hasHeaders(ws, [...reportLedgerHeaders, "应收金额", "余额"]);
export const isDdcAgingWorkbook = (wb: XLSX.WorkBook) =>
  wb.SheetNames.some(
    (name) =>
      isLedger(wb.Sheets[name]) ||
      isClassifiedDetail(wb.Sheets[name]) ||
      isReportDetail(wb.Sheets[name]),
  );
type Sheet = { name: string; ws: XLSX.WorkSheet };
const workbookDate = (file: string) => {
  const match = file.match(/(20\d{2})(\d{2})(\d{2})/);
  return match ? excelDate(match.slice(1).join("-")) : null;
};
function parseReportDetail(sheets: Sheet[], detail: Sheet, file: string) {
  const ledger = sheets.filter(({ ws }) => isReportLedger(ws));
  if (ledger.length > 1)
    throw Error("DDC report has multiple candidate reconciliation ledgers");
  const records: ReceivableRecord[] = [];
  const ids = new Set<string>();
  const dates = new Set<string>();
  const rowsOf = ({ ws }: Sheet) =>
    XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      range: 0,
      defval: null,
    });
  const validCache = ({ ws }: Sheet, r: number, columns: number[]) => {
    for (const c of columns) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell?.t === "e" || (cell?.f && cell.v == null))
        throw Error(`Invalid cached DDC report field at row ${r + 1}`);
    }
  };
  const identity = (row: unknown[], amount: unknown) =>
    JSON.stringify([
      text(row[3]),
      currencyCode(row[5]),
      excelDate(row[9]),
      amount,
    ]);
  const expected = new Map<string, string>();
  if (ledger[0]) {
    for (const [i, row] of rowsOf(ledger[0]).slice(1).entries()) {
      if (!row.some((v) => text(v))) continue;
      validCache(ledger[0], i + 1, [0, 3, 5, 8, 9, 13]);
      if (text(row[0]) !== ddcOrganization || !text(row[3]) || !text(row[8]))
        throw Error(`Invalid DDC reconciliation ledger row ${i + 2}`);
      if (
        isExcludedDdcInvoice({
          entityId: "ddc",
          category: "invoice",
          customer: text(row[3]),
        })
      )
        continue;
      if (expected.has(text(row[8])))
        throw Error(
          `Duplicate DDC reconciliation ledger record at row ${i + 2}`,
        );
      expected.set(text(row[8]), identity(row, row[13]));
    }
  }
  for (const [i, row] of rowsOf(detail).slice(1).entries()) {
    if (!row.some((v) => text(v))) continue;
    const sourceRow = i + 2;
    validCache(
      detail,
      i + 1,
      [0, 3, 4, 5, 8, 9, 10, 12, 13, 15, 16, 17, 18, 19],
    );
    const customer = text(row[3]);
    const currency = currencyCode(row[5]);
    const invoiceNumber = text(row[8]);
    const invoiceDate = excelDate(row[9]);
    const dueDate = excelDate(row[10]);
    const asOfDate = excelDate(row[12]);
    const days = row[13];
    const amount = row[15];
    if (
      text(row[0]) !== ddcOrganization ||
      !customer ||
      !currency ||
      !invoiceNumber ||
      !invoiceDate ||
      !dueDate ||
      !asOfDate ||
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      typeof days !== "number" ||
      days !==
        Math.max(
          0,
          Math.round((Date.parse(asOfDate) - Date.parse(dueDate)) / 86400000),
        )
    )
      throw Error(
        `Invalid DDC report identity, balance or aging at row ${sourceRow}`,
      );
    const sourceStatus = text(row[17]).toLowerCase();
    if (sourceStatus !== (days ? "overdue" : "not due"))
      throw Error(`Invalid DDC report aging status at row ${sourceRow}`);
    if (ids.has(invoiceNumber))
      throw Error(`Duplicate DDC report invoice at row ${sourceRow}`);
    ids.add(invoiceNumber);
    dates.add(asOfDate);
    if (
      isExcludedDdcInvoice({ entityId: "ddc", category: "invoice", customer })
    )
      throw Error(
        `A DDC external detail contains a DEHK invoice at row ${sourceRow}`,
      );
    if (ledger[0] && expected.get(invoiceNumber) !== identity(row, amount))
      throw Error(
        `DDC report invoice at row ${sourceRow} does not reconcile to the ledger`,
      );
    expected.delete(invoiceNumber);
    records.push({
      id: `ddc:${detail.name}:${sourceRow}`,
      entityId: "ddc",
      category: "invoice",
      customer,
      customerGroup: text(row[4]),
      classificationSource: { sheet: detail.name, row: sourceRow },
      subCustomer: "",
      salesTeam: text(row[16]),
      pic: text(row[18]),
      invoiceNumber,
      invoiceDate,
      receivedDate: null,
      dueDate,
      asOfDate,
      terms: null,
      overdueDays: days,
      aging: bucketFor(days),
      sourceAging: `逾期天数=${days}; Status=${text(row[17])}`,
      customerType: "External",
      amount,
      currency,
      note: text(row[19]),
      sourceFile: file,
      sourceSheet: detail.name,
      sourceRow,
    });
  }
  const namedDate = workbookDate(file);
  if (
    !records.length ||
    dates.size !== 1 ||
    (namedDate && !dates.has(namedDate))
  )
    throw Error(
      "DDC report must have one consistent as-of date and valid invoice rows",
    );
  if (expected.size)
    throw Error(
      "DDC report is missing external invoices from the reconciliation ledger",
    );
  const findings: Finding[] = [
    {
      severity: "review",
      code: "ar.ddcExternalDetail",
      params: {
        sheet: detail.name,
        count: records.length,
        date: records[0].asOfDate!,
      },
      message:
        "DDC external invoice detail replaces only DDC aging at the source cutoff.",
    },
  ];
  return {
    records,
    findings,
    sourceKind: "aging" as const,
    replacementEntityIds: ["ddc"],
    sheets: sheets.map(({ name, ws }) => ({
      name,
      rows: XLSX.utils.decode_range(ws["!ref"] ?? "A1").e.r + 1,
      kind: name === detail.name ? "DDC invoices" : "Supporting (not added)",
    })),
  };
}
/** A specifically identified DDC ledger replaces DDC invoices only, in original currencies. */
export function parseDdcAging(bytes: Buffer, file: string) {
  const wb = XLSX.read(bytes, { type: "buffer", cellFormula: true });
  const sheets = wb.SheetNames.map((name) => ({ name, ws: wb.Sheets[name] }));
  const ledgers = sheets.filter(({ ws }) => isLedger(ws));
  const details = sheets.filter(({ ws }) => isClassifiedDetail(ws));
  const reported = sheets.filter(({ ws }) => isReportDetail(ws));
  if (reported.length === 1 && !ledgers.length && !details.length)
    return parseReportDetail(sheets, reported[0], file);
  if (reported.length)
    throw Error("DDC workbook contains multiple invoice detail templates");
  if (ledgers.length !== 1 || details.length > 1)
    throw Error(
      "DDC requires one full invoice ledger and at most one classified detail sheet",
    );
  const [entry] = ledgers;
  const asOfDate = workbookDate(file);
  const records: ReceivableRecord[] = [],
    findings: Finding[] = [];
  if (!asOfDate) throw Error("DDC source reporting date is missing");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(entry.ws, {
    header: 1,
    range: 0,
    defval: null,
  });
  let mismatch = 0,
    missing = 0;
  rows.slice(1).forEach((r, index) => {
    if (!r[9] && !r[5]) return;
    if (text(r[2]) !== ddcOrganization)
      throw Error(`Unexpected settlement organization at row ${index + 2}`);
    const currency = currencyCode(r[6]);
    const invoiceDate = excelDate(r[10]),
      dueDate = excelDate(r[11]);
    if (
      !currency ||
      !invoiceDate ||
      !dueDate ||
      typeof r[16] !== "number" ||
      !Number.isFinite(r[16]) ||
      !r[9] ||
      !r[5]
    )
      throw Error(`Missing or invalid DDC invoice field at row ${index + 2}`);
    for (const c of [10, 11, 16]) {
      const cell = entry.ws[XLSX.utils.encode_cell({ r: index + 1, c })];
      if (cell?.t === "e" || (cell?.f && cell.v === undefined))
        throw Error(`Invalid cached DDC value at row ${index + 2}`);
    }
    const days =
      typeof r[12] === "number"
        ? r[12]
        : typeof r[13] === "number"
          ? -r[13]
          : null;
    const aging = bucketFor(days);
    if (days === null) missing++;
    else if (
      Math.round((Date.parse(asOfDate) - Date.parse(dueDate)) / 86400000) !==
      days
    )
      mismatch++;
    records.push({
      id: `ddc:${entry.name}:${index + 2}`,
      entityId: "ddc",
      category: "invoice",
      customer: text(r[5]),
      subCustomer: "",
      salesTeam: text(r[17]),
      pic: text(r[18]),
      invoiceNumber: text(r[9]),
      invoiceDate,
      receivedDate: null,
      dueDate,
      asOfDate,
      terms: null,
      overdueDays: days,
      aging,
      sourceAging: `逾期天数=${r[12] ?? ""}; 即将到期天数=${r[13] ?? ""}`,
      customerType: "External",
      amount: r[16],
      currency,
      note: text(r[19]),
      sourceFile: file,
      sourceSheet: entry.name,
      sourceRow: index + 2,
    });
  });
  if (!records.length) throw Error("No valid DDC invoices");
  const detail = details[0];
  if (detail) {
    const expected = {
      C1: "结算组织",
      F1: "往来单位名称",
      H1: "币种",
      K1: "单据编号",
      L1: "业务日期",
      N1: "逾期天数",
      O1: "即将到期天数",
      S1: "Sales Team",
    };
    for (const [address, label] of Object.entries(expected))
      if (detail.ws[address]?.v !== label)
        throw Error(
          `DDC classified detail has a missing or shifted ${label} column`,
        );
    const byInvoice = new Map<string, ReceivableRecord[]>();
    for (const record of records) {
      const matches = byInvoice.get(record.invoiceNumber) ?? [];
      matches.push(record);
      byInvoice.set(record.invoiceNumber, matches);
    }
    const seen = new Set<string>();
    const rows = XLSX.utils.sheet_to_json<unknown[]>(detail.ws, {
      header: 1,
      range: 0,
      defval: null,
    });
    for (const [index, r] of rows.slice(1).entries()) {
      if (!r[10] && !r[5]) continue;
      const row = index + 2;
      for (const c of [2, 5, 6, 7, 10, 11, 12, 13, 14, 17, 18]) {
        const cell = detail.ws[XLSX.utils.encode_cell({ r: row - 1, c })];
        if (cell?.t === "e" || (cell?.f && cell.v == null))
          throw Error(
            `Invalid cached DDC classified detail value at row ${row}`,
          );
      }
      const matches = byInvoice.get(text(r[10])) ?? [];
      const [record] = matches;
      const currency = currencyCode(r[7]);
      const days =
        typeof r[13] === "number"
          ? r[13]
          : typeof r[14] === "number"
            ? -r[14]
            : null;
      if (
        matches.length !== 1 ||
        seen.has(record.id) ||
        text(r[2]) !== ddcOrganization ||
        record.customer !== text(r[5]) ||
        record.currency !== currency ||
        record.invoiceDate !== excelDate(r[11]) ||
        record.dueDate !== excelDate(r[12]) ||
        record.overdueDays !== days ||
        typeof r[17] !== "number" ||
        Math.abs(record.amount - r[17]) > 0.000001
      )
        throw Error(
          `DDC classified detail row ${row} does not uniquely reconcile to the full ledger`,
        );
      seen.add(record.id);
      if (text(r[6])) record.customerGroup = text(r[6]);
      if (text(r[18])) record.salesTeam = text(r[18]);
      record.classificationSource = { sheet: detail.name, row };
    }
    if (!seen.size)
      throw Error("DDC classified detail has no matching invoice rows");
    findings.push({
      severity: "info",
      message: `DDC: ${seen.size} classified lines match the full ledger; ${records.length - seen.size} other ledger lines retain their original values.`,
    });
  }
  findings.push({
    severity: "review",
    message:
      "DDC invoices only; all DDC invoice rows use External. Preserve DEHK invoices and all Unknown/Advance receipts. Original EUR/RMB remain separate.",
  });
  if (missing)
    findings.push({
      severity: "review",
      message: `${missing} invoices have no source aging days; leave unclassified rather than recompute.`,
    });
  if (mismatch)
    findings.push({
      severity: "review",
      message: `${mismatch} source aging values differ from due-date arithmetic; preserve the source aging columns.`,
    });
  return {
    records,
    findings,
    sourceKind: "aging" as const,
    replacementEntityIds: ["ddc"],
    sheets: wb.SheetNames.map((name) => ({
      name,
      rows: XLSX.utils.decode_range(wb.Sheets[name]["!ref"] ?? "A1").e.r + 1,
      kind:
        name === entry.name
          ? "DDC invoices"
          : name === detail?.name
            ? "DDC invoice classifications"
            : "Supporting (not added)",
    })),
  };
}

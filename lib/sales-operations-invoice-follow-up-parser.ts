import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { excelDate } from "./receivables-parser";
import type {
  InvoiceFollowUpAmounts,
  OperationsInvoiceFollowUp,
  ShippedToInvoiceAmounts,
} from "./sales-operations-invoice-follow-up";

const text = (value: unknown) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const close = (actual: number, expected: number) =>
  Math.abs(actual - expected) <= 0.000001;
const summaryName = "汇总";
const isTotal = (name: string) => /^(?:总计|合计|total)$/i.test(name);

function sourceSheet(book: XLSX.WorkBook, name: string) {
  const sheet = book.Sheets[name];
  const range = sheet?.["!ref"];
  if (!range)
    throw new Error(`Missing invoice follow-up source sheet: ${name}`);
  const cell = (address: string) => {
    const entry = sheet[address];
    if (entry?.t === "e" || (entry?.f && entry.v == null))
      throw new Error(`${name}!${address}: invalid or missing cached value`);
    return entry;
  };
  const value = (address: string): unknown => cell(address)?.v;
  const number = (address: string) => {
    const amount = value(address);
    if (!finite(amount))
      throw new Error(`${name}!${address}: amount is missing or invalid`);
    return amount;
  };
  const headers = (fields: Record<string, string>) => {
    for (const [address, label] of Object.entries(fields))
      if (text(value(address)).toLowerCase() !== label.toLowerCase())
        throw new Error(
          `${name}!${address}: unsupported invoice follow-up header`,
        );
  };
  return {
    cell,
    value,
    number,
    headers,
    last: XLSX.utils.decode_range(range).e.r + 1,
  };
}

type SourceSheet = ReturnType<typeof sourceSheet>;

const titleRows = (sheet: SourceSheet, title: RegExp) =>
  Array.from({ length: sheet.last }, (_, index) => index + 1).filter((row) =>
    title.test(text(sheet.value(`B${row}`))),
  );

function summaryTable<Amounts>(
  summary: SourceSheet,
  title: RegExp,
  lastColumn: string,
  columns: string[],
  read: (row: number) => Amounts,
) {
  const matches = titleRows(summary, title);
  if (matches.length !== 1)
    throw new Error("Invoice follow-up requires one of each summary table");
  const [first] = matches;
  const headers = ["Team", ...columns];
  summary.headers(
    Object.fromEntries(
      headers.map((label, index) => [
        XLSX.utils.encode_col(index + 1) + (first + 1),
        label,
      ]),
    ),
  );
  const rows: ({ team: string } & Amounts)[] = [];
  const teams = new Set<string>();
  for (let row = first + 2; row <= summary.last; row++) {
    const team = text(summary.value(`B${row}`));
    if (isTotal(team) && rows.length) {
      return {
        source: { sheet: summaryName, range: `B${first}:${lastColumn}${row}` },
        rows,
        total: read(row),
      };
    }
    if (!team || teams.has(team.toLowerCase()) || isTotal(team))
      throw new Error(
        `${summaryName}!B${row}: missing or duplicate summary team`,
      );
    teams.add(team.toLowerCase());
    rows.push({ team, ...read(row) });
  }
  throw new Error("Invoice follow-up summary subtotal is missing");
}

const checkTotal = (expected: number, amounts: number[], label: string) => {
  if (
    !close(
      expected,
      amounts.reduce((sum, amount) => sum + amount, 0),
    )
  )
    throw new Error(`${label}: summary does not reconcile to source amounts`);
};

function invoiceEvidence(book: XLSX.WorkBook) {
  const sheet = sourceSheet(book, "本周开票");
  sheet.headers({
    A1: "结算组织",
    D1: "业务日期",
    E1: "单据状态",
    F1: "单据编号",
    K1: "金额",
    L1: "结算币种",
    M1: "欧元",
    N1: "销售组",
  });
  const dates: string[] = [];
  const teams = new Map<string, { approved: number; pending: number }>();
  for (let row = 2; row <= sheet.last; row++) {
    const date = sheet.value(`D${row}`);
    const document = text(sheet.value(`F${row}`));
    if (date == null && !document) continue;
    const day = excelDate(date);
    const org = text(sheet.value(`A${row}`)).replace(/[()（）\s]/g, "");
    const team = text(sheet.value(`N${row}`));
    const status = text(sheet.value(`E${row}`));
    if (
      !document ||
      !day ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      !["DEHK", "DDC", "迪亚姆展示设备昆山有限公司"].includes(org) ||
      !team ||
      !["已审核", "已提交", "暂存"].includes(status)
    )
      throw new Error(
        `本周开票 row ${row}: invalid invoice team, status, date or organization`,
      );
    const sourceAmount = sheet.number(`K${row}`);
    const amount = sheet.number(`M${row}`);
    const currency = text(sheet.value(`L${row}`));
    const formula = sheet.cell(`M${row}`)?.f?.replace(/\s/g, "").toUpperCase();
    const conversion = formula?.match(
      new RegExp(`^K${row}(?:/(\\d+(?:\\.\\d+)?))?/1000$`),
    );
    const rate = Number(conversion?.[1] ?? 1);
    if (
      !conversion ||
      !["欧元", "美元", "人民币", "港币"].includes(currency) ||
      (currency === "欧元" ? conversion[1] !== undefined : !conversion[1]) ||
      rate <= 0 ||
      !close(amount, sourceAmount / rate / 1000)
    )
      throw new Error(`本周开票!M${row}: kEUR conversion does not reconcile`);
    dates.push(day);
    const sums = teams.get(team) ?? { approved: 0, pending: 0 };
    if (status === "已审核") sums.approved += amount;
    else sums.pending += amount;
    teams.set(team, sums);
  }
  dates.sort();
  const start = dates[0],
    end = dates.at(-1);
  if (!start || !end || start.slice(0, 7) !== end.slice(0, 7))
    throw new Error(
      "Invoice follow-up invoice activity must cover one source month",
    );
  return { start, end, teams };
}

function goodsEvidence(
  book: XLSX.WorkBook,
  name: string,
  key: string,
  keyHeader: string,
  amountColumn: string,
  amountHeader: string,
) {
  const sheet = sourceSheet(book, name);
  sheet.headers({
    [key + 1]: keyHeader,
    [amountColumn + 1]: amountHeader,
    N1: "Sales Team",
  });
  const teams = new Map<string, number>();
  for (let row = 2; row <= sheet.last; row++) {
    if (!text(sheet.value(key + row))) continue;
    const amount = sheet.number(amountColumn + row);
    const team = text(sheet.value(`N${row}`));
    if (!team)
      throw new Error(`${name}!N${row}: missing goods-on-the-way team`);
    teams.set(team, (teams.get(team) ?? 0) + amount);
  }
  if (!teams.size)
    throw new Error(`${name}: goods-on-the-way detail is missing`);
  return teams;
}

/** Read the two finance-reviewed tables without changing either ERP registers or the source workbook. */
export function parseOperationsInvoiceFollowUp({
  file,
  bytes,
}: {
  file: string;
  bytes: Buffer;
}): OperationsInvoiceFollowUp {
  const book = XLSX.read(bytes, { type: "buffer", cellFormula: true });
  const summary = sourceSheet(book, summaryName);
  const { start, end, teams } = invoiceEvidence(book);
  const period = start.slice(0, 7);
  const month = Number(period.slice(5));
  const orderTitles = titleRows(
    summary,
    new RegExp(`^\\d{1,2}-${month}月新增订单$`),
  );
  const weekLabel =
    orderTitles.length === 1
      ? text(summary.value(`I${orderTitles[0] + 1}`)).match(
          /^W([1-9]\d?)$/i,
        )?.[1]
      : undefined;
  const fileWeek = file.match(/(?:^|[\s-])W([1-9]\d?)(?=[\s.\-_]|$)/i)?.[1];
  if (weekLabel && fileWeek && weekLabel !== fileWeek)
    throw new Error(
      "Invoice follow-up report week differs from the workbook label",
    );
  const invoices = summaryTable<InvoiceFollowUpAmounts>(
    summary,
    new RegExp(`^${month}月开票$`),
    "G",
    [
      `${month}月预测`,
      `${month}月已审核`,
      `${month}月已提交待审核`,
      "达成率",
      "差值",
    ],
    (row) => {
      const forecast = summary.number(`C${row}`);
      const approved = summary.number(`D${row}`);
      const pending = summary.number(`E${row}`);
      const rate = summary.value(`F${row}`);
      const gap = summary.number(`G${row}`);
      if (
        !close(gap, approved - forecast) ||
        (forecast
          ? !finite(rate) || !close(rate, (approved + pending) / forecast)
          : !(rate == null || (rate === 0 && approved === 0 && pending === 0)))
      )
        throw new Error(
          `${summaryName} row ${row}: attainment or approved gap does not reconcile`,
        );
      return {
        forecast,
        approved,
        pending,
        attainment: finite(rate) ? rate : null,
        gap,
      };
    },
  );
  for (const column of ["forecast", "approved", "pending", "gap"] as const)
    checkTotal(
      invoices.total[column],
      invoices.rows.map((row) => row[column]),
      column,
    );
  for (const row of invoices.rows) {
    const amounts = teams.get(row.team) ?? { approved: 0, pending: 0 };
    checkTotal(row.approved, [amounts.approved], `${row.team} approved`);
    checkTotal(row.pending, [amounts.pending], `${row.team} pending`);
    teams.delete(row.team);
  }
  if (teams.size)
    throw new Error("Invoice follow-up omits a source invoice team");

  const shippedToInvoice = summaryTable<ShippedToInvoiceAmounts>(
    summary,
    /^最新已出货待开票$/,
    "D",
    ["DDC（成本金额）", "DEHK（报关金额）"],
    (row) => ({
      ddcCost: summary.number(`C${row}`),
      dehkCustoms: summary.number(`D${row}`),
    }),
  );
  const ddc = goodsEvidence(
    book,
    "DDC goods on the way",
    "C",
    "单据编号",
    "J",
    "成本/欧元/1000",
  );
  const dehk = goodsEvidence(
    book,
    "DEHK goods on the way",
    "F",
    "Job number",
    "L",
    "Eur Amount/1000",
  );
  checkTotal(
    shippedToInvoice.total.ddcCost,
    shippedToInvoice.rows.map((row) => row.ddcCost),
    "DDC cost",
  );
  checkTotal(
    shippedToInvoice.total.dehkCustoms,
    shippedToInvoice.rows.map((row) => row.dehkCustoms),
    "DEHK customs",
  );
  // Authored summary labels preserve the contemporary team structure; the DDC ledger uses earlier names.
  checkTotal(
    shippedToInvoice.total.ddcCost,
    [...ddc.values()],
    "DDC cost detail",
  );
  for (const row of shippedToInvoice.rows) {
    checkTotal(
      row.dehkCustoms,
      [dehk.get(row.team) ?? 0],
      `${row.team} customs`,
    );
    dehk.delete(row.team);
  }
  if (dehk.size)
    throw new Error("Invoice follow-up omits a source customs team");
  return {
    period,
    asOf: null,
    reportWeek: weekLabel ? Number(weekLabel) : null,
    invoiceActivity: { start, end },
    unit: "kEUR",
    source: {
      file,
      fingerprint: createHash("sha256").update(bytes).digest("hex"),
    },
    invoices,
    shippedToInvoice,
  };
}

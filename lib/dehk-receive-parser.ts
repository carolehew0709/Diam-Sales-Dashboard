import * as XLSX from "xlsx";
import { excelDate } from "./receivables-parser";
import type { Finding } from "./types";
import type { AgingBucket, ReceivableRecord } from "./receivables-types";

const text = (v: unknown) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();
const normalized = (v: unknown) => text(v).toLowerCase();
const header = (v: unknown) => normalized(v).replace(/[^a-z0-9]/g, "");
const numeric = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const isDehkReceiveWorkbook = (book: XLSX.WorkBook) =>
  book.SheetNames.some((n) => /^NEW Aging \d{8}$/.test(n)) && !!book.Sheets.ALL;

/** This month-end contract includes current-month invoices, unlike legacy OVERDUE imports. */
export function parseDehkReceiveWorkbook(bytes: Buffer, sourceFile: string) {
  const book = XLSX.read(bytes, { type: "buffer", cellFormula: true });
  const findings: Finding[] = [];
  const records: ReceivableRecord[] = [];
  const sheets = book.SheetNames.map((name) => ({
    name,
    rows: XLSX.utils.decode_range(book.Sheets[name]["!ref"] ?? "A1").e.r + 1,
    kind: "Receivables",
  }));
  const error = (message: string) =>
    findings.push({ severity: "error", message });
  const finish = () => ({
    records,
    findings,
    sheets,
    sourceKind: "aging" as const,
    replacementEntityIds: ["dhk"],
  });
  const dated = book.SheetNames.filter((n) => /^NEW Aging \d{8}$/.test(n));
  if (dated.length !== 1 || !book.Sheets.ALL) {
    error(
      "DEHK receive status: one dated aging sheet and ALL ledger are required",
    );
    return finish();
  }
  const agingName = dated[0],
    aging = book.Sheets[agingName],
    all = book.Sheets.ALL;
  const monthEndWithPic = header(all.C1?.v) === "customergroup";
  const suffix = agingName.slice(-8),
    sourceDate = `${suffix.slice(0, 4)}-${suffix.slice(4, 6)}-${suffix.slice(6)}`;
  const grouped = header(aging.C2?.v) === "customergroup";
  const cutoffCell = monthEndWithPic ? "P1" : grouped ? "Q1" : "O1";
  const cutoff = excelDate(aging[cutoffCell]?.v);
  const stamp = Date.parse(sourceDate + "T00:00:00Z");
  if (
    !cutoff ||
    cutoff !== sourceDate ||
    !Number.isFinite(stamp) ||
    new Date(stamp).toISOString().slice(0, 10) !== cutoff ||
    new Date(stamp + 86400000).getUTCDate() !== 1
  ) {
    error(
      `DEHK receive status: dated sheet and ${cutoffCell} must agree on a valid month-end cutoff`,
    );
    return finish();
  }
  const month = Number(cutoff.slice(5, 7));
  const currentName = `${months[month - 1]} Invoice`,
    current = book.Sheets[currentName];
  if (!current) {
    error(
      `DEHK receive status: ${currentName} is required to reconcile the complete ledger`,
    );
    return finish();
  }
  const validCell = (
    ws: XLSX.WorkSheet,
    name: string,
    row: number,
    column: number,
  ) => {
    const address = XLSX.utils.encode_cell({ r: row, c: column }),
      cell = ws[address];
    if (cell?.t === "e" || (cell?.f && cell.v == null))
      error(`${name}!${address}: formula error or missing cached value`);
    return cell?.v;
  };
  const checkHeaders = (
    ws: XLSX.WorkSheet,
    name: string,
    row: number,
    expected: Record<number, string | string[]>,
  ) => {
    for (const [c, label] of Object.entries(expected)) {
      const allowed = Array.isArray(label) ? label : [label];
      if (!allowed.includes(header(validCell(ws, name, row, Number(c)))))
        error(`${name}: unsupported or shifted ${allowed[0]} header`);
    }
  };
  checkHeaders(all, "ALL", monthEndWithPic ? 0 : 1, monthEndWithPic ? {
    0: "date",
    1: "invoicenumber",
    2: "customergroup",
    3: "customer",
    4: "terms",
    5: "subcustomer",
    6: "project",
    7: "quantity",
    8: "amounteur",
    9: "amountusd",
    10: "amounthkd",
    11: "amountcny",
    12: "diversineur",
    13: "jobno",
    14: "pic",
    15: "salesteam",
  } : {
    0: "date",
    1: "invoicenumber",
    2: "customer",
    3: "terms",
    4: "subcustomer",
    5: "project",
    6: "quantity",
    7: "amounteur",
    8: "amountusd",
    9: "amounthkd",
    10: "amountcny",
    11: "diversineur",
    12: "jobno",
    13: "salesteam",
  });
  checkHeaders(
    aging,
    agingName,
    1,
    monthEndWithPic
      ? {
          0: "date",
          1: "invoicenumber",
          2: "customergroup",
          3: "customer",
          4: "salestype",
          5: "subcustomer",
          12: "diversineur",
          13: "jobno",
          14: "terms",
          15: "overdue",
          16: "aging",
          17: "salesteam",
          18: "pic",
        }
      : grouped
      ? {
          0: "date",
          1: "invoicenumber",
          2: "customergroup",
          3: "customer",
          4: "customer",
          5: "salestype",
          6: "subcustomer",
          13: "diversineur",
          14: "jobno",
          15: "terms",
          16: "overdue",
          17: "aging",
          18: "saleteam",
        }
      : {
          0: "date",
          1: "invoicenumber",
          2: "customer",
          3: "subcustomer",
          10: "diversineur",
          11: "jobno",
          12: "salesteam",
          13: "terms",
          14: "overdue",
          15: "aging",
        },
  );
  checkHeaders(current, currentName, 0, monthEndWithPic ? {
    0: "date",
    1: "invoicenumber",
    2: "customergroup",
    3: ["groupexternal", "groupextermal"],
    4: "customer",
    5: "terms",
    6: "subcustomer",
    13: "diversineur",
    14: "jobno",
    15: "pic",
    16: "salesteam",
  } : {
    0: "date",
    1: "invoicenumber",
    2: "groupexternal",
    3: "customer",
    4: "terms",
    5: "subcustomer",
    12: "diversineur",
    13: "jobno",
    14: "salesteam",
  });
  validCell(aging, agingName, 0, XLSX.utils.decode_cell(cutoffCell).c);
  if (findings.length) return finish();

  type Line = {
    row: number;
    date: string;
    invoice: string;
    customer: string;
    reportingCustomer?: string;
    sub: string;
    amount: number;
    terms: number;
    job: string;
    team: string;
    customerGroup?: string;
    pic?: string;
    type?: "External" | "Group";
    note: string;
  };
  const read = (
    name: string,
    start: number,
    cols: {
      customer: number;
      reportingCustomer?: number;
      sub: number;
      amount: number;
      terms: number;
      job: number;
      team: number;
      group?: number;
      pic?: number;
      type?: number;
      note?: number;
    },
  ) => {
    const ws = book.Sheets[name],
      result: Line[] = [],
      end = XLSX.utils.decode_range(ws["!ref"] ?? "A1").e.r;
    const letter = XLSX.utils.encode_col(cols.amount);
    const totalRow = Array.from({ length: end + 1 }, (_, r) => r).find((r) =>
      new RegExp(`^SUM\\(${letter}\\d+:${letter}\\d+\\)$`, "i").test(
        ws[`${letter}${r + 1}`]?.f ?? "",
      ),
    );
    for (let r = start; r < (totalRow ?? end + 1); r++) {
      const get = (c: number) => validCell(ws, name, r, c);
      const invoice = text(ws[XLSX.utils.encode_cell({ r, c: 1 })]?.v);
      if (
        !invoice ||
        !text(ws[XLSX.utils.encode_cell({ r, c: cols.customer })]?.v)
      )
        continue;
      const d = get(0),
        amount = get(cols.amount);
      // Summary/classification tables do not have an invoice date or detail amount.
      if (d == null && !numeric(amount)) continue;
      const date = excelDate(d),
        terms = get(cols.terms);
      if (
        !date ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(Date.parse(date)).toISOString().slice(0, 10) !== date ||
        !numeric(amount) ||
        !numeric(terms) ||
        terms < 0 ||
        !Number.isInteger(terms)
      ) {
        error(
          `${name} row ${r + 1}: invalid invoice date, EUR balance or numeric payment terms`,
        );
        continue;
      }
      if (
        date > cutoff ||
        (name === currentName && date.slice(0, 7) !== cutoff.slice(0, 7)) ||
        (name === agingName && date.slice(0, 7) >= cutoff.slice(0, 7))
      )
        error(`${name} row ${r + 1}: invoice lies outside the source period`);
      const kind = cols.type === undefined ? undefined : text(get(cols.type));
      if (kind !== undefined && kind !== "External" && kind !== "Group")
        error(
          `${name} row ${r + 1}: explicit External/Group classification required`,
        );
      result.push({
        row: r + 1,
        date,
        invoice,
        customer: text(get(cols.customer)),
        reportingCustomer:
          cols.reportingCustomer === undefined
            ? undefined
            : text(get(cols.reportingCustomer)),
        sub: text(get(cols.sub)),
        amount,
        terms,
        job: text(get(cols.job)),
        team: text(get(cols.team)),
        pic: cols.pic === undefined ? undefined : text(get(cols.pic)),
        customerGroup:
          cols.group === undefined ? undefined : text(get(cols.group)),
        type: kind as Line["type"],
        note: cols.note === undefined ? "" : text(get(cols.note)),
      });
    }
    if (!result.length)
      error(
        `${name}: no valid invoice detail; an empty ledger cannot replace DEHK`,
      );
    return result;
  };
  const old = read(
    agingName,
    2,
    monthEndWithPic
      ? {
          group: 2,
          customer: 3,
          reportingCustomer: 3,
          type: 4,
          sub: 5,
          amount: 12,
          job: 13,
          terms: 14,
          team: 17,
          pic: 18,
          note: 19,
        }
      : grouped
      ? {
          group: 2,
          customer: 4,
          reportingCustomer: 3,
          type: 5,
          sub: 6,
          amount: 13,
          job: 14,
          terms: 15,
          team: 18,
          note: 23,
        }
      : {
          customer: 2,
          sub: 3,
          amount: 10,
          terms: 13,
          job: 11,
          team: 12,
          note: 18,
        },
  );
  const added = read(currentName, 1, monthEndWithPic ? {
    group: 2,
    type: 3,
    customer: 4,
    reportingCustomer: 4,
    terms: 5,
    sub: 6,
    amount: 13,
    job: 14,
    pic: 15,
    team: 16,
  } : {
    customer: 3,
    sub: 5,
    amount: 12,
    terms: 4,
    job: 13,
    team: 14,
    type: 2,
  });
  const ledger = read("ALL", monthEndWithPic ? 1 : 2, monthEndWithPic ? {
    customer: 3,
    sub: 5,
    amount: 12,
    terms: 4,
    job: 13,
    team: 15,
  } : {
    customer: 2,
    sub: 4,
    amount: 11,
    terms: 3,
    job: 12,
    team: 13,
  });
  // The dated sheet explicitly maps customers to classifications in its summary.
  // Use the map only if unique and reconciled, never infer company ownership.
  const classes = new Map<string, Set<"External" | "Group">>();
  if (!grouped)
    for (
      let r = 2;
      r <= XLSX.utils.decode_range(aging["!ref"] ?? "A1").e.r;
      r++
    ) {
      const kind = text(aging[`B${r + 1}`]?.v),
        customer = text(aging[`C${r + 1}`]?.v);
      if ((kind === "External" || kind === "Group") && customer) {
        validCell(aging, agingName, r, 1);
        validCell(aging, agingName, r, 2);
        classes.set(
          normalized(customer),
          new Set([...(classes.get(normalized(customer)) ?? []), kind]),
        );
      }
    }
  if (!grouped)
    for (const line of old) {
      const choices = classes.get(normalized(line.customer));
      if (choices?.size !== 1)
        error(
          `${agingName} row ${line.row}: missing or conflicting source customer classification`,
        );
      else line.type = [...choices][0];
    }
  const key = (line: Line) =>
    JSON.stringify([
      line.date,
      line.invoice,
      ...(!grouped || line.date.slice(0, 7) === cutoff.slice(0, 7)
        ? [normalized(line.customer), normalized(line.team)]
        : []),
      normalized(line.sub),
      Number(line.amount.toFixed(6)),
      line.terms,
      normalized(line.job),
    ]);
  const sourceLines = new Map<string, Line[]>();
  for (const line of [...old, ...added])
    sourceLines.set(key(line), [...(sourceLines.get(key(line)) ?? []), line]);
  if (
    grouped &&
    [...sourceLines.values()].some(
      (lines) =>
        new Set(
          lines.map((line) =>
            JSON.stringify([
              line.customerGroup,
              line.reportingCustomer,
              line.team,
              line.pic,
              line.type,
            ]),
          ),
        ).size > 1,
    )
  )
    error(
      `${agingName}: conflicting classifications for identical invoice detail`,
    );
  for (const line of ledger) {
    const source = sourceLines.get(key(line))?.shift();
    if (!source) {
      error(
        `ALL row ${line.row}: invoice does not reconcile with dated aging plus current-month invoices`,
      );
      continue;
    }
    const overdueDays = Math.max(
      0,
      (Date.parse(cutoff) - Date.parse(line.date)) / 86400000 - line.terms,
    );
    const bucket: AgingBucket =
      overdueDays <= 0
        ? "not-due"
        : overdueDays <= 30
          ? "1-30"
          : overdueDays <= 60
            ? "31-60"
            : overdueDays <= 90
              ? "61-90"
              : overdueDays <= 120
                ? "91-120"
                : "over-120";
    const evidenceSheet = source.date.slice(0, 7) === cutoff.slice(0, 7) ? currentName : agingName;
    records.push({
      id: `dhk:ALL:${line.row}`,
      entityId: "dhk",
      category: "invoice",
      customer: source.reportingCustomer ?? line.customer,
      ...(source.reportingCustomer !== undefined
        ? { sourceCustomer: line.customer }
        : {}),
      ...(source.customerGroup ? { customerGroup: source.customerGroup } : {}),
      ...(source.reportingCustomer !== undefined
        ? { classificationSource: { sheet: evidenceSheet, row: source.row } }
        : {}),
      subCustomer: line.sub,
      salesTeam: grouped ? source.team : line.team,
      pic: source.pic ?? "",
      invoiceNumber: line.invoice,
      invoiceDate: line.date,
      receivedDate: null,
      dueDate: new Date(Date.parse(line.date) + line.terms * 86400000)
        .toISOString()
        .slice(0, 10),
      asOfDate: cutoff,
      terms: line.terms,
      overdueDays,
      aging: bucket,
      sourceAging: "",
      customerType: source.type ?? "Unclassified",
      amount: line.amount,
      currency: "EUR",
      note: `Aging calculated at ${cutoff} from invoice date + terms. Reconciled with ${evidenceSheet} row ${source.row}.${source.note ? ` Subsequent settlement (not deducted): ${source.note}` : ""}`,
      sourceFile,
      sourceSheet: "ALL",
      sourceRow: line.row,
    });
  }
  if ([...sourceLines.values()].some((list) => list.length))
    error("DEHK receive status: source invoices are missing from ALL ledger");
  for (const kind of ["External", "Group"] as const) {
    const [currentCol, priorCol, fullCol] = grouped && !monthEndWithPic ? [1, 4, 6] : [1, 2, 3];
    const controls = Array.from(
      { length: XLSX.utils.decode_range(aging["!ref"] ?? "A1").e.r + 1 },
      (_, r) => r,
    ).filter(
      (r) =>
        text(aging[`A${r + 1}`]?.v) === kind &&
        [currentCol, priorCol, fullCol].every((c) =>
          numeric(aging[XLSX.utils.encode_cell({ r, c })]?.v),
        ),
    );
    if (controls.length !== 1) {
      error(
        `${agingName}: one ${kind} prior/current/full EUR reconciliation is required`,
      );
      continue;
    }
    const sum = (lines: Line[]) =>
      lines
        .filter((line) => line.type === kind)
        .reduce((n, line) => n + line.amount, 0);
    for (const [column, expected] of [
      [currentCol, sum(added)],
      [priorCol, sum(old)],
      [fullCol, sum(added) + sum(old)],
    ]) {
      const actual = validCell(aging, agingName, controls[0], column);
      if (!numeric(actual) || Math.abs(actual - expected) > 0.005)
        error(
          `${agingName}: ${kind} EUR classification does not reconcile with source totals`,
        );
    }
  }
  const total = ledger.reduce((sum, line) => sum + line.amount, 0);
  const end = XLSX.utils.decode_range(all["!ref"] ?? "A1").e.r;
  const amountColumn = monthEndWithPic ? 12 : 11;
  const amountLetter = XLSX.utils.encode_col(amountColumn);
  const sumPattern = new RegExp(`^SUM\\(${amountLetter}\\d+:${amountLetter}\\d+\\)$`, "i");
  const totals = Array.from({ length: end + 1 }, (_, r) => ({
    r,
    cell: all[`${amountLetter}${r + 1}`],
  })).filter(({ cell }) => cell?.f && sumPattern.test(cell.f));
  if (totals.length !== 1)
    error("ALL: one cached EUR ledger control total is required");
  else {
    const value = validCell(all, "ALL", totals[0].r, amountColumn);
    if (!numeric(value) || Math.abs(value - total) > 0.005)
      error(
        "ALL: detail EUR balances do not reconcile with cached control total",
      );
  }
  findings.push({
    severity: "review",
    message: `DEHK only: ${records.length} complete invoices including ${currentName}; aging calculated from invoice date + terms at ${cutoff}. Old/forecast sheets are not added; subsequent settlement notes do not reduce the month-end balance. DDC and shared receipts remain unchanged.`,
  });
  if (monthEndWithPic)
    findings.push({
      severity: "info",
      message: `DEHK uses the published Customer Group, Customer, Sales Type, PIC and Sales Team from ${agingName} and ${currentName}. ALL column M supplies the signed EUR balance.`,
    });
  else if (grouped)
    findings.push({
      severity: "info",
      message: `DEHK uses Customer Group (C), Customer (D), Sales Type (F) and Sales Team (S) from ${agingName} (${old.length} prior-month lines). ${currentName} supplies its own Customer, Sales Type and Sales Team and has no Customer Group column.`,
    });
  return finish();
}

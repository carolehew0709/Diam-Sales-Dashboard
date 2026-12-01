import * as XLSX from "xlsx";
import type { MonthlyTarget } from "./monthly-target";

const sheets = [
  "Entity & Business Unit Breakdow",
  "Entity & Business Unit Breakdown",
];
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const categories = ["Key Customer", "Other Customers", "Intergroup"];
const subgroups = [
  "Intergroup D3",
  "Intergroup FR",
  "Intergroup Other Customers",
];
const controls = [...categories, ...subgroups, "Grand Total"];

export function parseMonthlyTargetWorkbook(bytes: Buffer, sourceFile: string) {
  const book = XLSX.read(bytes, { type: "buffer", cellFormula: true, sheets });
  const available = sheets.filter((name) => book.Sheets[name]);
  if (available.length !== 1)
    throw new Error("Expected one China customer breakdown sheet");
  const sourceSheet = available[0];
  const sheet = book.Sheets[sourceSheet];
  const end = XLSX.utils.decode_range(sheet["!ref"] ?? "A1").e.r + 1;
  const label = (address: string) => String(sheet[address]?.v ?? "").trim();
  if (!/^Unit:\s*(K€|kEUR)$/i.test(label("A2")))
    throw new Error("Monthly Target requires source amounts in kEUR");
  const candidates = Object.entries(sheet).flatMap(([address, cell]) => {
    const match = /^(20\d{2}) Target$/.exec(String(cell.v ?? "").trim());
    return match
      ? [{ ...XLSX.utils.decode_cell(address), year: Number(match[1]) }]
      : [];
  });
  if (candidates.length !== 1)
    throw new Error("Expected one annual Target column");
  const { r, c, year } = candidates[0];
  const header = r + 1;
  const annualColumn = XLSX.utils.encode_col(c);
  const monthColumns = months.map((_, i) => XLSX.utils.encode_col(c + 2 + i));
  if (
    label(`A${header}`) !== "TEAM" ||
    label(XLSX.utils.encode_col(c + 1) + header) !== `${year} Budget` ||
    !months.every(
      (month, i) => label(monthColumns[i] + header) === `${year} ${month}`,
    )
  )
    throw new Error(
      "Monthly Target requires annual Target and January to December headings",
    );

  const amount = (address: string) => {
    const cell = sheet[address];
    if (cell?.t === "e" || (cell?.f && typeof cell.v !== "number"))
      throw new Error(
        `Invalid monthly Target formula at ${sourceSheet}!${address}`,
      );
    if (cell?.v == null || cell.v === "") return null;
    if (typeof cell.v !== "number" || !Number.isFinite(cell.v))
      throw new Error(
        `Invalid monthly Target value at ${sourceSheet}!${address}`,
      );
    return cell.v;
  };
  const match = (a: number, b: number, address: string) => {
    if (Math.abs(a - b) > 1e-6)
      throw new Error(
        `Monthly Target does not reconcile at ${sourceSheet}!${address}`,
      );
  };
  const rollups = new Map<
    string,
    { row: number; annual: number; monthly: number[] }
  >();
  const leaves: { category: string; subgroup: string; monthly: number[] }[] =
    [];
  let category = "";
  let subgroup = "";
  for (let row = header + 1; row <= end; row++) {
    const name = label(`B${row}`);
    const annual = amount(annualColumn + row);
    const monthly = monthColumns.map((col) => amount(col + row));
    if (
      annual === null &&
      monthly.every((value) => value === null) &&
      !controls.includes(name)
    )
      continue;
    if (!name || annual === null)
      throw new Error(
        `Missing Target label or annual amount at ${sourceSheet}!${annualColumn}${row}`,
      );
    if (categories.includes(name)) {
      category = name;
      subgroup = "";
    }
    if (subgroups.includes(name)) {
      if (category !== "Intergroup")
        throw new Error("Invalid Target Intergroup subtotal");
      subgroup = name;
    }
    const numeric = monthly.map((value) => value ?? 0);
    match(
      numeric.reduce((total, value) => total + value, 0),
      annual,
      annualColumn + row,
    );
    if (controls.includes(name)) {
      if (rollups.has(name) || monthly.some((value) => value === null))
        throw new Error(
          `Missing or duplicate monthly Target subtotal: ${name}`,
        );
      rollups.set(name, { row, annual, monthly: numeric });
    } else {
      if (!category || (category === "Intergroup" && !subgroup))
        throw new Error(`Missing monthly Target category at row ${row}`);
      leaves.push({ category, subgroup, monthly: numeric });
    }
    if (name === "Grand Total") break;
  }
  if (!leaves.length) throw new Error("Missing monthly Target detail");
  for (const name of controls) {
    const subtotal = rollups.get(name);
    if (!subtotal) throw new Error(`Missing monthly Target subtotal: ${name}`);
    const children =
      name === "Grand Total"
        ? leaves
        : leaves.filter(
            (row) => row.category === name || row.subgroup === name,
          );
    subtotal.monthly.forEach((value, month) =>
      match(
        children.reduce((total, row) => total + row.monthly[month], 0),
        value,
        monthColumns[month] + subtotal.row,
      ),
    );
  }
  const total = rollups.get("Grand Total")!;
  const monthlyTargets: MonthlyTarget[] = [
    {
      year,
      annual: total.annual,
      monthly: total.monthly,
      sourceFile,
      sourceSheet,
      sourceRange: `A${header}:${monthColumns[11]}${total.row}`,
    },
  ];
  return {
    monthlyTargets,
    snapshots: [],
    lines: [],
    findings: [
      {
        severity: "review" as const,
        message:
          "China monthly Target only. The Target is independent of approved budgets, actual Sales and Prospect.",
        code: "target.scope",
      },
    ],
    sheets: book.SheetNames.map((name) => ({
      name,
      rows: name === sourceSheet ? total.row : 0,
      kind: name === sourceSheet ? "Monthly Target" : "Reference",
    })),
  };
}

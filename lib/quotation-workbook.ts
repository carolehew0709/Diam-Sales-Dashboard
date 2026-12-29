import type { WorkBook, WorkSheet } from "xlsx";

type CellValue = string | number | boolean | null;
type Cell = { value: CellValue; formula?: string; error?: boolean; standard?: boolean };
type Expression =
  | { kind: "value"; value: CellValue }
  | { kind: "reference"; address: string }
  | { kind: "operator"; symbol: string; left: Expression; right: Expression }
  | { kind: "call"; name: string; args: Expression[] };

export type CostSheet = {
  name: string;
  cells: Record<string, Cell>;
  template?: boolean;
  references?: ReadonlyMap<string, CostSheet>;
};
export type CostInputs = Record<string, string>;
export type CostSheetEdits = ReadonlyMap<string, { inputs?: CostInputs; standards?: CostInputs }>;
export type QuoteCostSource = {
  sheet: string;
  source: string;
  costUnits: string;
  usage?: string;
  coefficient?: string;
};
export type QuoteLine = QuoteCostSource & {
  id: number;
  item: string;
  description: string;
  picture: { data: string; width: number; height: number } | null;
  size: string;
  quantity: string;
  tiers?: number[];
  cover?: { sheet: string; row: number };
  quantityUnit?: string;
  additionalCharge?: string;
  priceFactor?: string;
  remark?: string;
  additionalSources?: QuoteCostSource[];
  inputs: CostInputs;
};

const addressPattern = /^[A-Z]{1,3}[1-9]\d*$/;
const externalSheet = /^\[\d+\]/;
const externalRateFormula = /^IF\(\$?[A-Z]{1,3}\$?6\s*=\s*"P"\s*,\s*#REF!\s*,\s*(?:\[\d+\]Data|'\[\d+\]Data')!\$?B\$?\d+\s*\)$/i;
const precedence: Record<string, number> = { "=": 1, "<>": 1, "+": 2, "-": 2, "*": 3, "/": 3 };
const cellToken = /\s+|"(?:[^"]|"")*"|#[A-Z0-9/?!]+|(?:(?:\[\d+\][\w ]+|'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\d+(?:\.\d*)?(?:E[+-]?\d+)?|\.\d+|[A-Z_][A-Z_0-9.]*|<>|[+*/=,()-]/giyu;
const visibleRows = 70;

function parseFormula(formula: string): Expression {
  const text = formula.replace(/^=/, "");
  const tokens: string[] = [];
  for (let offset = 0; offset < text.length;) {
    cellToken.lastIndex = offset;
    const match = cellToken.exec(text);
    if (!match) throw new Error("Unsupported formula");
    offset = cellToken.lastIndex;
    if (match[0].trim()) tokens.push(match[0]);
  }
  let index = 0;
  function take(expected: string) {
    if (tokens[index++] !== expected) throw new Error("Invalid formula");
  }
  function term(): Expression {
    const token = tokens[index++];
    if (!token) throw new Error("Incomplete formula");
    if (token === "(") {
      const inner = expression(0);
      take(")");
      return inner;
    }
    if (token === "-" || token === "+") {
      return { kind: "operator", symbol: token, left: { kind: "value", value: 0 }, right: term() };
    }
    if (token.startsWith('"')) return { kind: "value", value: token.slice(1, -1).replace(/""/g, '"') };
    if (Number.isFinite(Number(token))) return { kind: "value", value: Number(token) };
    if (tokens[index] === "(") {
      index++;
      const args: Expression[] = [];
      if (tokens[index] !== ")") {
        args.push(expression(0));
        while (tokens[index] === ",") {
          index++;
          args.push(expression(0));
        }
      }
      take(")");
      return { kind: "call", name: token.toUpperCase(), args };
    }
    return { kind: "reference", address: token };
  }
  function expression(minimum: number): Expression {
    let left = term();
    while ((precedence[tokens[index]] ?? -1) >= minimum) {
      const symbol = tokens[index++];
      left = { kind: "operator", symbol, left, right: expression(precedence[symbol] + 1) };
    }
    return left;
  }
  const result = expression(0);
  if (index !== tokens.length) throw new Error("Unsupported formula");
  return result;
}

function isCostSheet(sheet: WorkSheet) {
  return /^PART NAME$/i.test(String(sheet.A7?.v).trim()) &&
    /^PART QUANTITY$/i.test(String(sheet.A10?.v).trim()) &&
    typeof sheet.D69?.f === "string";
}

export function readCostSheets(workbook: WorkBook): CostSheet[] {
  const references = new Map<string, CostSheet>();
  const costs: CostSheet[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const cells: CostSheet["cells"] = {};
    for (const [address, cell] of Object.entries(sheet)) {
      if (!addressPattern.test(address)) continue;
      const { f, t, v } = cell;
      if (f || (t !== "z" && v != null)) cells[address] = { value: v ?? null, formula: f, error: t === "e" };
    }
    const source = { name, cells };
    references.set(name.toUpperCase(), source);
    if (isCostSheet(sheet)) costs.push({ ...source, references });
  }
  return costs;
}

function isExternalRate(cell: Cell | undefined): cell is Cell {
  return !!cell?.formula && externalRateFormula.test(cell.formula);
}

export function processStandardAddresses(sheet: CostSheet) {
  return Object.keys(sheet.cells).filter((address) =>
    /^B(?:[1-9]|[1-6]\d|70)$/.test(address) &&
    (sheet.cells[address].standard || typeof sheet.cells[address].value === "number" || !!sheet.cells[address].formula),
  ).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

function decodeAddress(address: string) {
  const [, column, row] = /^([A-Z]{1,3})([1-9]\d*)$/.exec(address) ?? [];
  if (!column) throw new Error("Invalid reference");
  return { column: [...column].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), row: Number(row) };
}

function columnName(index: number): string {
  if (index <= 26) return String.fromCharCode(64 + index);
  return columnName(Math.floor((index - 1) / 26)) + columnName((index - 1) % 26 + 1);
}

export function costSheetLayout(sheet: CostSheet) {
  const columns = new Set(Array.from({ length: 21 }, (_, index) => index + 1));
  for (const address of Object.keys(sheet.cells)) {
    const { column, row } = decodeAddress(address);
    if (row <= visibleRows) columns.add(column);
  }
  const sorted = [...columns].sort((a, b) => a - b);
  const total = sorted.find((index) =>
    index > 3 && /^TOTAL$/i.test(String(sheet.cells[columnName(index) + "7"]?.value).trim()),
  ) ?? 19;
  return {
    columns: sorted.map(columnName),
    partColumns: sorted.filter((index) => index >= 3 && index < total).map(columnName),
    summaryColumn: (column: string) => columnName(decodeAddress(column + "1").column + total - 19),
  };
}

function rangeAddresses(range: string, limit: number): string[] {
  const [first, last = first] = range.split(":");
  const start = decodeAddress(first);
  const end = decodeAddress(last);
  const width = end.column - start.column + 1;
  const height = end.row - start.row + 1;
  if (width <= 0 || height <= 0 || width * height > limit || end.row > 1048576 || end.column > 16384)
    throw new Error("Invalid reference range");
  return Array.from({ length: width * height }, (_, i) =>
    `${columnName(start.column + i % width)}${start.row + Math.floor(i / width)}`);
}

function toNumber(value: CellValue) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error("#VALUE!");
  return number;
}

export function calculateCosts(
  sheet: CostSheet,
  inputs: CostInputs = {},
  standards: CostInputs = {},
  now = Date.now(),
  edits?: CostSheetEdits,
) {
  const evaluators = new Map<string, (address: string) => CellValue>();
  function resolve(name: string, address: string): CellValue {
    if (!evaluators.has(name)) {
      const source = sheet.references?.get(name);
      if (!source) throw new Error("#REF!");
      const edit = edits?.get(source.name);
      evaluators.set(name, calculateSheet(source, edit?.inputs ?? {}, edit?.standards ?? {}, now, resolve));
    }
    return evaluators.get(name)!(address);
  }
  const value = calculateSheet(sheet, inputs, standards, now, resolve);
  evaluators.set(sheet.name.toUpperCase(), value);
  return { value };
}

function splitReference(reference: string) {
  const separator = reference.lastIndexOf("!");
  return {
    sheetName: separator < 0 ? undefined : reference.slice(0, separator).replace(/^'|'$/g, "").replace(/''/g, "'").toUpperCase(),
    address: reference.slice(separator + 1).replace(/\$/g, "").toUpperCase(),
  };
}

function calculateSheet(
  sheet: CostSheet,
  inputs: CostInputs,
  standards: CostInputs,
  now: number,
  resolve: (name: string, address: string) => CellValue,
) {
  const memo = new Map<string, CellValue>();
  const visiting = new Set<string>();
  const standardAddresses = new Set(processStandardAddresses(sheet));
  function value(address: string): CellValue {
    if (memo.has(address)) return memo.get(address) ?? null;
    if (visiting.has(address)) throw new Error(`${address} #CYCLE!`);
    const cell = sheet.cells[address];
    const override = standardAddresses.has(address) ? standards[address] : undefined;
    if (override !== undefined) {
      const rate = Number(override);
      if (!override.trim() || !Number.isFinite(rate) || rate < 0) throw new Error(`${address} #VALUE!`);
      return rate;
    }
    if (!cell?.formula) {
      const input = inputs[address];
      if (input === undefined) {
        if (cell?.error) throw new Error(`${address} #VALUE!`);
        return cell?.value ?? null;
      }
      if (!input.trim()) return null;
      return Number.isFinite(Number(input)) ? Number(input) : input;
    }
    visiting.add(address);
    try {
      const result = scalar(parseFormula(cell.formula), address);
      memo.set(address, result);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "#VALUE!";
      throw new Error(message.includes(" ") ? message : `${address} ${message}`);
    } finally {
      visiting.delete(address);
    }
  }
  function readReference(name: string | undefined, address: string, origin: string): CellValue {
    if (name && externalSheet.test(name)) {
      const cell = sheet.cells[origin];
      if (!standardAddresses.has(origin) || !isExternalRate(cell)) throw new Error("#REF!");
      if (cell.error || typeof cell.value !== "number" || !Number.isFinite(cell.value)) {
        throw new Error(`${origin} standardRequired`);
      }
      return cell.value;
    }
    if (!addressPattern.test(address)) throw new Error("#REF!");
    return name ? resolve(name, address) : value(address);
  }
  function values(node: Expression, origin: string): CellValue[] {
    if (node.kind === "reference" && !node.address.startsWith("#")) {
      const { sheetName, address } = splitReference(node.address);
      if (address.includes(":")) {
        return rangeAddresses(address, 10000).map((cell) => readReference(sheetName, cell, origin));
      }
    }
    return [scalar(node, origin)];
  }
  function scalar(node: Expression, origin: string): CellValue {
    if (node.kind === "value") return node.value;
    if (node.kind === "reference") {
      if (node.address.startsWith("#")) throw new Error(node.address);
      const { sheetName, address } = splitReference(node.address);
      if (!sheetName && address === "TRUE") return true;
      if (!sheetName && address === "FALSE") return false;
      return readReference(sheetName, address, origin);
    }
    if (node.kind === "operator") {
      const left = scalar(node.left, origin);
      const right = scalar(node.right, origin);
      if (node.symbol === "=" || node.symbol === "<>") {
        const equal = String(left ?? "").toUpperCase() === String(right ?? "").toUpperCase();
        return node.symbol === "=" ? equal : !equal;
      }
      const a = toNumber(left);
      const b = toNumber(right);
      if (node.symbol === "+") return a + b;
      if (node.symbol === "-") return a - b;
      if (node.symbol === "*") return a * b;
      if (b === 0) throw new Error("#DIV/0!");
      return a / b;
    }
    const { name, args } = node;
    if (name === "IF" && args.length === 3) return scalar(args[scalar(args[0], origin) ? 1 : 2], origin);
    if (name === "OR") return args.flatMap((arg) => values(arg, origin)).some(Boolean);
    if (name === "NOW" && args.length === 0) return now / 86400000 + 25569;
    if (name === "COLUMN" && args.length === 0) return decodeAddress(origin).column;
    if (name === "LEN" && args.length === 1) return String(scalar(args[0], origin) ?? "").length;
    if (name === "INT" && args.length === 1) return Math.floor(toNumber(scalar(args[0], origin)));
    if (name === "VLOOKUP" && args.length === 4 && args[1].kind === "reference") {
      const key = scalar(args[0], origin);
      const index = toNumber(scalar(args[2], origin));
      if (scalar(args[3], origin)) throw new Error("Unsupported formula");
      if (args[1].address.startsWith("#")) throw new Error(args[1].address);
      const { sheetName, address } = splitReference(args[1].address);
      const [first, last = first] = address.split(":");
      const width = decodeAddress(last).column - decodeAddress(first).column + 1;
      if (!Number.isInteger(index) || index < 1 || index > width) throw new Error("#REF!");
      const table = rangeAddresses(address, 10000);
      for (let row = 0; row < table.length; row += width) {
        const current = readReference(sheetName, table[row], origin);
        const equal = typeof key === "string" && typeof current === "string"
          ? key.toUpperCase() === current.toUpperCase()
          : key === current;
        if (equal) return readReference(sheetName, table[row + index - 1], origin);
      }
      throw new Error("#N/A");
    }
    if (name === "SUM" || name === "MAX") {
      const numbers = args.flatMap((arg) => values(arg, origin))
        .filter((x) => x !== null && x !== "" && Number.isFinite(Number(x))).map(Number);
      return name === "MAX" ? (numbers.length ? Math.max(...numbers) : 0) : numbers.reduce((sum, n) => sum + n, 0);
    }
    throw new Error("#NAME?");
  }
  return value;
}

export function normalizeCostReference(reference: string) {
  return reference.trim().toUpperCase().replace(/\s*[:：–—-]\s*/g, ":");
}

function costAddresses(reference: string) {
  const source = normalizeCostReference(reference);
  if (!/^\$?[A-Z]{1,3}\$?[1-9]\d{0,6}(?::\$?[A-Z]{1,3}\$?[1-9]\d{0,6})?$/.test(source))
    throw new Error("costSource");
  try {
    return rangeAddresses(source.replace(/\$/g, ""), 300);
  } catch {
    throw new Error("costSource");
  }
}

// A row in a part column can select one component. A sheet summary such as
// D69 can depend on every component, even though it sits in column D.
export function linkedPartColumns(partColumns: string[], sources: string[]) {
  const selected = new Set<string>();
  for (const source of sources) {
    for (const address of costAddresses(source)) {
      const { column, row } = decodeAddress(address);
      const name = columnName(column);
      if (row < 10 || row > 60 || !partColumns.includes(name)) return partColumns;
      selected.add(name);
    }
  }
  return partColumns.filter((column) => selected.has(column));
}

export function costMultipliers(line: QuoteCostSource) {
  const count = Number(line.costUnits);
  if (!Number.isSafeInteger(count) || count <= 0) throw new Error("costUnits");
  const usage = Number(line.usage ?? 1);
  const coefficient = Number(line.coefficient ?? 1);
  if (!Number.isFinite(usage) || usage <= 0) throw new Error("usage");
  if (!Number.isFinite(coefficient) || coefficient <= 0) throw new Error("coefficient");
  return { count, usage, coefficient };
}

export function quoteCostBasis(sheet: CostSheet, line: QuoteCostSource & { inputs: CostInputs }, exchange: string, standards: CostInputs = {}, edits?: CostSheetEdits) {
  const addresses = costAddresses(line.source);
  const { count, usage, coefficient } = costMultipliers(line);
  const fx = Number(exchange);
  if (!Number.isFinite(fx) || fx <= 0) throw new Error("exchange");
  const calc = calculateCosts(sheet, line.inputs, standards, Date.now(), edits);
  if (sheet.template && addresses.some((address) => sheet.cells[address]?.formula)) {
    const partColumns = linkedPartColumns([..."CDEFGHIJKLMNOPQR"], [line.source]);
    const activeParts = partColumns.filter((column) => Number(calc.value(column + "10")) > 0);
    if (!activeParts.length) throw new Error("costParts");
    for (const row of [32, 33, 34, 38, 40, 45, 46, 47, 48, 49, 50, 51, 53, 54]) {
      const address = "B" + row;
      const rate = standards[address] ?? sheet.cells[address]?.value;
      if ((rate === null || rate === undefined || String(rate).trim() === "") &&
        activeParts.some((column) => Number(calc.value(column + row)) > 0)) {
        throw new Error(address + " standardRequired");
      }
    }
  }
  let sourceCost = 0;
  let hasNumber = false;
  for (const address of addresses) {
    const value = calc.value(address);
    if (value === null || value === "") continue;
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("costSource");
    hasNumber = true;
    sourceCost += value;
  }
  if (!hasNumber) throw new Error("costSource");
  const cost = sourceCost / count * usage * coefficient * fx;
  if (!Number.isFinite(cost) || cost < 0) throw new Error("costSource");
  return { sourceCost, costUnits: count, exchange: fx, usage, coefficient, cost };
}

export function quotePriceFactor(line: Pick<QuoteLine, "priceFactor">, markup: string): number | null {
  if (line.priceFactor?.trim()) {
    const factor = Number(line.priceFactor);
    return Number.isFinite(factor) && factor > 0 ? factor : null;
  }
  const margin = Number(markup);
  return markup.trim() && Number.isFinite(margin) && margin >= 0 ? 1 + margin / 100 : null;
}

export function quoteAmounts(sheet: CostSheet, line: QuoteLine, markup: string, exchange: string, standards: CostInputs = {}, edits?: CostSheetEdits) {
  const { cost } = quoteCostBasis(sheet, line, exchange, standards, edits);
  return quoteAmountsFromCost(cost, line, markup);
}

export function quoteCostSources(line: QuoteLine): QuoteCostSource[] {
  const { sheet, source, costUnits, usage, coefficient } = line;
  return [{ sheet, source, costUnits, usage, coefficient }, ...(line.additionalSources ?? [])];
}

export function quoteSourceCosts(
  line: QuoteLine,
  sheets: ReadonlyMap<string, CostSheet>,
  exchange: string,
  edits: CostSheetEdits,
) {
  return quoteCostSources(line).map((source): { source: QuoteCostSource; cost?: number; error?: string } => {
    const sheet = sheets.get(source.sheet);
    if (!sheet) return { source, error: "costSheet" };
    const edit = edits.get(source.sheet);
    try {
      const { cost } = quoteCostBasis(sheet, { ...source, inputs: edit?.inputs ?? line.inputs }, exchange, edit?.standards, edits);
      return { source, cost };
    } catch (error) {
      return { source, error: (error as Error).message };
    }
  });
}

export function quoteAmountsFromCost(cost: number, line: QuoteLine, markup: string) {
  const factor = quotePriceFactor(line, markup);
  const additionalCharge = Number(line.additionalCharge ?? 0);
  if (!Number.isFinite(additionalCharge) || additionalCharge < 0) throw new Error("additionalCharge");
  const unit = factor === null ? null : cost * factor + additionalCharge;
  const unitCents = unit === null ? null : Math.round((unit + Number.EPSILON * unit) * 100);
  const quantity = Number(line.quantity);
  const amount = unitCents !== null && Number.isSafeInteger(quantity) && quantity > 0 ? unitCents * quantity : null;
  return {
    cost,
    unit: unitCents !== null && Number.isSafeInteger(unitCents) ? unitCents / 100 : null,
    cents: amount !== null && Number.isSafeInteger(amount) ? amount : null,
  };
}

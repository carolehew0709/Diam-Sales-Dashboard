import { createHash } from "node:crypto";
import XLSX, { type CellObject } from "xlsx";
import {
  normalizeShipmentCountry,
  normalizeShipmentWays,
  shipmentDecimal,
  shipmentFields,
  shipmentTerms,
  sumShipmentValues,
  type ShipmentColumn,
  type ShipmentRecord,
  type ShipmentValues,
} from "./shipment-register";

type ExportRow = Omit<ShipmentRecord, "id" | "entityId" | "version" | "updatedAt"> & {
  source: NonNullable<ShipmentRecord["source"]>;
};

const legacyAmountColumns: Partial<Record<ShipmentColumn, string>> = {
  AR: "AS", AS: "AT", AT: "AU",
  AV: "AW", AW: "AX", AX: "AY", AY: "AZ", AZ: "BA", BA: "BB", BB: "BC",
  BC: "BD", BD: "BE", BE: "BF", BF: "BG", BG: "BH", BH: "BI",
};
const refreshedAmountColumns: Partial<Record<ShipmentColumn, string>> = {
  AS: "AU", AT: "AS",
  AV: "AW", AW: "AX", AX: "AY", AY: "AZ", AZ: "BA", BA: "BB", BB: "BC",
  BC: "BE", BE: "BG", BF: "BH", BG: "BI", BH: "BJ", BI: "BK",
};
const refreshedControls = ["AV", "BD", "BF", "BL", "BP", "BQ"];
const sheetNames = /^DDC\s*(20\d{2})\s*发票登记[-－]汇总$/;
const sourceColumns = Array.from({ length: 69 }, (_, index) => XLSX.utils.encode_col(index));
const countryAliases: Record<string, string> = {
  KOREA: "South Korea", TAIWAN: "Taiwan, China", UK: "United Kingdom",
  "THE NETHERLANDS": "Netherlands", NEWZEALAND: "New Zealand",
};

function rawText(value: CellObject | undefined) {
  return value?.v == null ? "" : String(value.w ?? value.v).trim();
}

function numberText(value: CellObject | undefined) {
  const raw = value?.v;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const normalized = raw.toFixed(9).replace(/\.?0+$/, "");
    return shipmentDecimal.test(normalized) ? normalized : "";
  }
  return typeof raw === "string" && shipmentDecimal.test(raw.trim()) ? raw.trim() : "";
}

function dateText(value: CellObject | undefined, date1904: boolean) {
  if (typeof value?.v === "number" && value.v > 0) {
    const date = XLSX.SSF.parse_date_code(value.v, { date1904 });
    if (date && date.y >= 2000 && date.y <= 2099)
      return `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}`;
  }
  const raw = rawText(value);
  const parts = /^(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
  if (!parts) return "";
  const candidate = `${parts[1]}-${parts[2].padStart(2, "0")}-${parts[3].padStart(2, "0")}`;
  const date = new Date(candidate + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === candidate ? candidate : "";
}

export function analyzeShipmentRegister(file: string, bytes: Buffer) {
  const workbook = XLSX.read(bytes, { cellFormula: true });
  const sheets = workbook.SheetNames.filter((name) => sheetNames.test(name));
  if (sheets.length !== 1) throw new Error("Expected one DDC annual export detail sheet");
  const [sheet] = sheets;
  const data = workbook.Sheets[sheet];
  const get = (column: string, row: number) => data[`${column}${row}`] as CellObject | undefined;
  const refreshed = /海运费TOTAL/i.test(rawText(data.BD2)) && /DAP\/DDP Freight\s+TOTAL[\s\S]*USD/i.test(rawText(data.BF3));
  const checks = refreshed
    ? { A3: /Date/i, E3: /Invoice/i, I3: /JOB/i, AT3: /Duty[\s\S]*RMB/i, AW3: /Debit Note[\s\S]*USD/i, BM3: /HS code/i, BN3: /Duty/i, BO3: /TVA/i, BP2: /税金汇总/, BQ2: /运费汇总/ }
    : { A4: /Date/i, E4: /Invoice/i, I4: /JOB/i, AR4: /Duty[\s\S]*RMB/i, AW4: /Debit Note[\s\S]*USD/i, BJ4: /HS code/i, BK4: /Duty/i, BL4: /TVA/i };
  if (Object.entries(checks).some(([address, pattern]) => !pattern.test(rawText(data[address]))))
    throw new Error("The international export workbook headers have changed");
  const date1904 = !!workbook.Workbook?.WBProps?.date1904;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const firstDetailRow = refreshed ? 4 : 5;
  const amountColumns = refreshed ? refreshedAmountColumns : legacyAmountColumns;
  const rowNumbers = new Set<number>();
  for (const address of Object.keys(data)) {
    const match = /^([A-Z]+)(\d+)$/.exec(address);
    if (match && Number(match[2]) >= firstDetailRow && rawText(data[address]) &&
        (!refreshed || !refreshedControls.includes(match[1]))) rowNumbers.add(Number(match[2]));
  }
  const rows: ExportRow[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  let unidentified = 0;
  for (const row of [...rowNumbers].sort((a, b) => a - b)) {
    if (!["E", "I", "Q"].some((column) => rawText(get(column, row)))) {
      unidentified++;
      continue;
    }
    const fingerprintColumns = refreshed
      ? sourceColumns.filter((column) => !refreshedControls.includes(column))
      : sourceColumns.slice(0, 66);
    const fingerprintValues = fingerprintColumns.map((column) => {
      const value = get(column, row);
      return typeof value?.v === "number" ? value.v : rawText(value);
    });
    if (refreshed && !numberText(get("BN", row)) && !numberText(get("BO", row)))
      fingerprintValues.push(numberText(get("BP", row)));
    const fingerprint = createHash("sha256").update(JSON.stringify(fingerprintValues)).digest("hex");
    if (seen.has(fingerprint)) {
      duplicates++;
      continue;
    }
    seen.add(fingerprint);
    const values: ShipmentValues = {};
    const evidence: Record<string, string> = {};
    const read = (column: string) => rawText(get(column, row));
    const retain = (column: string) => {
      const value = get(column, row);
      const raw = rawText(value);
      if (raw) evidence[column] = raw;
      else if (value?.f) evidence[column] = "∅";
    };

    for (const [column, , kind] of shipmentFields) {
      if (["J", "K", "M", "AU", "BI", "BJ", "BK", "BL"].includes(column) || kind === "derived") continue;
      if (refreshed && column === "BD") continue;
      const input = amountColumns[column] ?? column;
      const value = get(input, row);
      const normalized = kind === "date" ? dateText(value, date1904)
        : kind === "number" ? numberText(value)
        : rawText(value).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
      if (normalized && normalized.length <= 250) values[column] = normalized;
      else retain(input);
    }

    const term = read("J").toUpperCase();
    if ((shipmentTerms as readonly string[]).includes(term)) values.J = term;
    else retain("J");
    const country = read("M").replace(/\s+/g, " ");
    const countryKey = country.toUpperCase();
    if (country) {
      values.M = normalizeShipmentCountry(country) ?? countryAliases[countryKey] ?? country;
      if (!normalizeShipmentCountry(values.M)) retain("M");
    }
    const ways = normalizeShipmentWays(read("K")) ?? [];
    if (!ways.length) retain("K");

    const mergeCharges = (target: "AU" | "BJ", columns: string[]) => {
      const entries = columns.flatMap((column) => {
        const amount = numberText(get(column, row));
        if (!amount) {
          retain(column);
          return [];
        }
        return [{ values: { [target]: amount } }];
      });
      const total = sumShipmentValues(entries, [target]);
      if (total !== null) values[target] = total;
    };
    const [duty, vat] = refreshed ? ["BN", "BO"] : ["BK", "BL"];
    const dutyAmount = numberText(get(duty, row));
    const vatAmount = numberText(get(vat, row));
    if (dutyAmount) values.BM = dutyAmount;
    if (vatAmount) values.BN = vatAmount;
    if (refreshed) {
      mergeCharges("AU", ["AT"]);
      mergeCharges("BJ", ["BN", "BO"]);
      const enteredTax = numberText(get("BP", row));
      if (values.BJ === undefined && enteredTax && Number(enteredTax) !== 0) values.BJ = enteredTax;
      for (const column of ["R", "BM", "BN", "BO", ...refreshedControls]) retain(column);
    } else {
      mergeCharges("AU", ["AR", "AV"]);
      mergeCharges("BJ", ["BK", "BL"]);
      for (const column of ["R", "BJ", "BK", "BL", "BM", "BN"]) retain(column);
    }

    rows.push({ values, ways, source: { file, sheet, row, sha256, fingerprint, evidence } });
  }
  if (!rows.length || unidentified) throw new Error(`Review required for ${unidentified} unidentified rows in the export detail`);
  return { file, sheet, sha256, rows, duplicates, refreshed };
}

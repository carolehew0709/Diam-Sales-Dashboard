import { quotationPartCategories, quotationPartDetails, type PartClassifications } from "./quotation-parts";
import type { CostSheetEdits, QuoteLine } from "./quotation-workbook";

export const quotationCurrencies = ["EUR", "SGD", "USD", "CNY", "HKD"] as const;
export const quotationWorkbookLimit = 20 * 1024 * 1024;
export const quotationStateLimit = 20 * 1024 * 1024;
export type QuotationCurrency = (typeof quotationCurrencies)[number];
export type QuotationDraftState = {
  fileName: string;
  lines: QuoteLine[];
  edits: [string, NonNullable<ReturnType<CostSheetEdits["get"]>>][];
  classifications: [string | number, PartClassifications][];
  markup: string;
  currency: QuotationCurrency;
  exchange: string;
};
export type QuotationDraftSummary = { id: string; title: string; revision: number; updatedAt: string };
export type QuotationDraft = QuotationDraftSummary & { state: QuotationDraftState; workbook: string | null };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const cell = /^[A-Z]{1,3}[1-9][0-9]{0,6}$/;
const column = /^[A-Z]{1,3}$/;
function inputs(value: unknown) {
  return record(value) && Object.entries(value).every(([key, text]) => cell.test(key) && typeof text === "string");
}
function costSource(value: unknown): value is Record<string, unknown> {
  return record(value) && ["sheet", "source", "costUnits"].every((key) => typeof value[key] === "string");
}
function picture(value: unknown) {
  return value === null || (
    record(value) && typeof value.data === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value.data) &&
    typeof value.width === "number" && value.width > 0 && value.width <= 800 &&
    typeof value.height === "number" && value.height > 0 && value.height <= 800
  );
}
function line(value: unknown) {
  return costSource(value) && Number.isSafeInteger(value.id) && Number(value.id) > 0
    && ["item", "description", "size", "quantity"].every((key) => typeof value[key] === "string")
    && ["quantityUnit", "additionalCharge", "priceFactor", "remark"].every((key) => value[key] === undefined || typeof value[key] === "string")
    && (value.additionalSources === undefined || (Array.isArray(value.additionalSources) && value.additionalSources.every(costSource)))
    && inputs(value.inputs) && picture(value.picture);
}
function partClassifications(value: unknown) {
  return record(value) && Object.entries(value).every(([key, entry]) => {
    if (!column.test(key)) return false;
    if (entry === null) return true;
    if (!record(entry)) return false;
    const category = quotationPartCategories.find((candidate) => candidate === entry.category);
    return category !== undefined && (entry.detail === undefined || quotationPartDetails[category]?.some((detail) => detail === entry.detail));
  });
}

export function isQuotationDraftState(value: unknown): value is QuotationDraftState {
  return record(value) && typeof value.fileName === "string" && typeof value.markup === "string" &&
    typeof value.exchange === "string" && quotationCurrencies.some((currency) => currency === value.currency) &&
    Array.isArray(value.lines) && value.lines.every(line) &&
    new Set(value.lines.map((entry) => entry.id)).size === value.lines.length &&
    Array.isArray(value.edits) && value.edits.every((entry) => Array.isArray(entry) && entry.length === 2 &&
      typeof entry[0] === "string" && record(entry[1]) &&
      (entry[1].inputs === undefined || inputs(entry[1].inputs)) &&
      (entry[1].standards === undefined || inputs(entry[1].standards))) &&
    Array.isArray(value.classifications) && value.classifications.every((entry) => Array.isArray(entry) && entry.length === 2 &&
      (typeof entry[0] === "string" || Number.isSafeInteger(entry[0])) && partClassifications(entry[1]));
}

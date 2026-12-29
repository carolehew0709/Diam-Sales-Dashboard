import { isCategoryCode, quotationPartDetails, type PartClassifications } from "./quotation-parts";
import type { CostSheetEdits, QuoteLine } from "./quotation-workbook";
import type { QuotationFee } from "./quotation-fees";

export const quotationCurrencies = ["EUR", "SGD", "USD", "CNY", "HKD"] as const;
export const quotationWorkbookLimit = 20 * 1024 * 1024;
export const quotationStateLimit = 20 * 1024 * 1024;
export type QuotationCurrency = (typeof quotationCurrencies)[number];
export type QuotationDraftState = {
  project?: string;
  version?: string;
  seriesId?: string;
  fees?: QuotationFee[];
  fileName: string;
  lines: QuoteLine[];
  edits: [string, NonNullable<ReturnType<CostSheetEdits["get"]>>][];
  classifications: [string | number, PartClassifications][];
  markup: string;
  currency: QuotationCurrency;
  exchange: string;
};
export type QuotationDraftSummary = {
  id: string; title: string; revision: number; updatedAt: string;
  project?: string; version?: string; seriesId?: string; fileName?: string;
};
export type QuotationDraft = QuotationDraftSummary & { state: QuotationDraftState; workbook: string | null };

export function quotationIdentity(title: string, state: Pick<QuotationDraftState, "project" | "version" | "fileName">) {
  const text = (title + " " + state.fileName).toUpperCase();
  return {
    project: state.project ?? text.match(/(?:^|[^A-Z0-9])([A-Z]{2,6}\d{2}[A-Z]{2,5}\d{3,6})(?![A-Z0-9])/)?.[1] ?? "",
    version: state.version ?? text.match(/(?:^|\s)\d{8}([A-Z]{1,8})(?=[\s_.-]|$)/)?.[1] ?? "A",
  };
}

export function nextQuotationVersion(current: string, taken: string[]) {
  const letters = current.split("");
  do {
    let position = letters.length - 1;
    while (position >= 0 && letters[position] === "Z") {
      letters[position--] = "A";
    }
    if (position < 0) letters.unshift("A");
    else letters[position] = String.fromCharCode(letters[position].charCodeAt(0) + 1);
  } while (taken.includes(letters.join("")));
  return letters.join("");
}

export function filterQuotations(drafts: QuotationDraftSummary[], search: string, version: string) {
  const terms = search.toLowerCase().trim().split(/\s+/);
  return drafts.filter((draft) => {
    if (version && version !== draft.version) return false;
    const text = [draft.project, draft.title, draft.fileName].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const cell = /^[A-Z]{1,3}[1-9][0-9]{0,6}$/;
const column = /^[A-Z]{1,3}$/;
function inputs(value: unknown) {
  return record(value) && Object.entries(value).every(([key, text]) => cell.test(key) && typeof text === "string");
}
function costSource(value: unknown): value is Record<string, unknown> {
  return record(value) && ["sheet", "source", "costUnits"].every((key) => typeof value[key] === "string") &&
    ["usage", "coefficient"].every((key) => value[key] === undefined || typeof value[key] === "string");
}
function fee(value: unknown) {
  return record(value) && typeof value.name === "string" && (value.basis === "unit" || value.basis === "total") &&
    typeof value.amount === "string" && typeof value.quantity === "string" && typeof value.included === "boolean";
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
    && (value.tiers === undefined || (Array.isArray(value.tiers) && value.tiers.every(qty => Number.isSafeInteger(qty) && qty > 0)))
    && (value.cover === undefined || (record(value.cover) && typeof value.cover.sheet === "string" && Number.isSafeInteger(value.cover.row) && Number(value.cover.row) > 0))
    && inputs(value.inputs) && picture(value.picture);
}
function partClassifications(value: unknown) {
  return record(value) && Object.entries(value).every(([key, entry]) => {
    if (!column.test(key)) return false;
    if (entry === null) return true;
    if (!record(entry)) return false;
    const category = entry.category;
    return isCategoryCode(category) && (entry.detail === undefined || quotationPartDetails[category]?.some((detail) => detail === entry.detail));
  });
}

export function isQuotationDraftState(value: unknown): value is QuotationDraftState {
  return record(value) && typeof value.fileName === "string" && typeof value.markup === "string" &&
    (value.project === undefined || (typeof value.project === "string" && value.project.length <= 100)) &&
    (value.version === undefined || (typeof value.version === "string" && /^[A-Z]{1,12}$/.test(value.version))) &&
    (value.seriesId === undefined || (typeof value.seriesId === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value.seriesId))) &&
    (value.fees === undefined || (Array.isArray(value.fees) && value.fees.every(fee))) &&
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

import {
  calculateCosts,
  costSheetLayout,
  type CostInputs,
  type CostSheet,
  type CostSheetEdits,
} from "./quotation-workbook";

export const quotationPartCategories = [
  "ironwork", "stainless-steel", "aluminum-extrusion", "die-casting", "rails",
  "small-hardware", "plastic", "injection-molded", "vacuum-formed",
  "plastic-extrusion", "wood", "fabric", "electronics", "packaging", "labor",
  "surface-treatment", "testing", "display", "graphics", "3d-printing",
  "ceramics", "other", "paper", "marble", "glass-mirror",
] as const;

export type QuotationPartCategory = (typeof quotationPartCategories)[number];
const origins = ["domestic", "imported"] as const;
const printingMaterials = ["plastic", "metal"] as const;
export type QuotationPartDetail = (typeof origins)[number] | (typeof printingMaterials)[number];

export const quotationPartDetails: Partial<Record<QuotationPartCategory, readonly QuotationPartDetail[]>> = {
  plastic: origins,
  fabric: origins,
  "3d-printing": printingMaterials,
};

export type PartClassification = { category: QuotationPartCategory; detail?: QuotationPartDetail };
export type PartClassifications = Partial<Record<string, PartClassification>>;

export type QuotationPart = {
  sheet: string;
  column: string;
  name: string;
  quantity: number | null;
  cost: number | null;
  classification?: PartClassification;
};

export function quotationParts(
  sheet: CostSheet,
  inputs: CostInputs,
  standards: CostInputs | undefined,
  edits: CostSheetEdits,
  classifications: PartClassifications,
): QuotationPart[] {
  const calc = calculateCosts(sheet, inputs, standards, Date.now(), edits);
  function read(address: string) {
    try {
      return calc.value(address);
    } catch {
      return null;
    }
  }
  function number(address: string) {
    const value = read(address);
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }
  return costSheetLayout(sheet).partColumns.flatMap((column) => {
    const rawName = read(column + "7");
    const label = typeof rawName === "number" || typeof rawName === "string" ? String(rawName).trim() : "";
    const name = label === "0" ? "" : label;
    const quantity = number(column + "10");
    const cost = number(column + "60");
    const classification = classifications[column];
    return name || quantity || cost || classification ? [{ sheet: sheet.name, column, name, quantity, cost, classification }] : [];
  });
}

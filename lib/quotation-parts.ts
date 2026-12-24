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
export type PartClassifications = Partial<Record<string, PartClassification | null>>;

// Use explicit terms first. A finish on a named material does not change its category.
const categoryTerms: [QuotationPartCategory, RegExp][] = [
  ["3d-printing", /\b3\s*d[- ]*print(?:ing|ed)?\b|3d打印/],
  ["stainless-steel", /\bstainless[\s-]*steel\b|\bsus\s*(?:201|304|316|430)\b|\bs\s*\/\s*s\b|不锈钢/],
  ["aluminum-extrusion", /\balumini?um\s+(?:extrusion|profile)s?\b|铝型材|铝挤型/],
  ["die-casting", /\bdie[- ]cast(?:ing)?\b|压铸/],
  ["rails", /\b(?:drawer slides?|guide rails?|slide rails?)\b|滑轨|导轨/],
  ["injection-molded", /\binjection[- ]mould(?:ed|ing)?\b|\binjection[- ]mold(?:ed|ing)?\b|注塑/],
  ["vacuum-formed", /\bvacuum[- ]form(?:ed|ing)?\b|吸塑/],
  ["plastic-extrusion", /\b(?:extruded plastic|plastic extrusion)\b|塑料挤出/],
  ["packaging", /\b(?:cartons?|cardboard|carboard|packaging|pallets?|bubble wrap)\b|纸箱|卡纸板|包装|包材|托盘/],
  ["display", /\b(?:lcd|oled|display screen|touchscreen)\b|显示屏|液晶屏/],
  ["electronics", /\b(?:led strips?|led modules?|pcb|power supply|power adapter|transformer|wiring harness)\b|灯带|电源适配器|变压器|电子件/],
  ["graphics", /\b(?:graphics?|visual print|printed graphics?)\b|喷绘画面|印刷画面|图片\/画面/],
  ["plastic", /\b(?:acrylic|pmma|polycarbonate|plastic)\b|亚克力|有机玻璃|塑料/],
  ["wood", /\b(?:mdf|plywood|wood|timber|wooden)\b|木板|实木|胶合板|中纤板/],
  ["fabric", /\b(?:fabric|textile|cloth|felt)\b|布料|纺织|毛毡/],
  ["ceramics", /\b(?:ceramics?|porcelain)\b|陶瓷/],
  ["marble", /\bmarble\b|大理石/],
  ["glass-mirror", /\b(?:glass|mirrors?)\b|玻璃|镜子/],
  ["paper", /\b(?:paper stock|paper sheet|paper leaflet)\b|纸质品|纸质说明书/],
  ["small-hardware", /\b(?:screws?|rivets?|washers?|bolts?|hinges?)\b|螺丝|铆钉|合页|小五金/],
  ["ironwork", /\b(?:carbon steel|mild steel|iron|steel)\b|铁件|冷轧钢|碳钢/],
  ["labor", /\b(?:labour|labor|assembly labour|assembly labor)\b|人工费|工时费/],
  ["surface-treatment", /\b(?:powder coating|electroplating|anodizing|surface treatment)\b|表面处理|电镀|阳极氧化/],
  ["testing", /\b(?:testing fee|test fee|certification fee)\b|测试费|检测费/],
];

export function inferPartClassification(name: unknown, material: unknown): PartClassification | undefined {
  const terms = [name, material].filter((value): value is string => typeof value === "string").join(" ").toLowerCase();
  const category = categoryTerms.find(([, pattern]) => pattern.test(terms))?.[0];
  if (!category) return;
  if (category === "3d-printing") {
    const plastic = /\b(?:plastic|resin|polymer)\b|塑料|树脂/.test(terms);
    const metal = /\b(?:metal|steel|aluminium|aluminum)\b|金属|不锈钢/.test(terms);
    if (plastic !== metal) return { category, detail: plastic ? "plastic" : "metal" };
  }
  if (category === "plastic" || category === "fabric") {
    const domestic = /\bdomestic\b|国产|国内/.test(terms);
    const imported = /\bimported\b|进口/.test(terms);
    if (domestic !== imported) return { category, detail: domestic ? "domestic" : "imported" };
  }
  return { category };
}

export function resolvePartClassification(manual: PartClassification | null | undefined, name: unknown, material: unknown) {
  return manual === undefined ? inferPartClassification(name, material) : manual ?? undefined;
}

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
    const classification = resolvePartClassification(classifications[column], rawName, read(column + "11"));
    return name || quantity || cost || classification ? [{ sheet: sheet.name, column, name, quantity, cost, classification }] : [];
  });
}

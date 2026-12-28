import {
  calculateCosts,
  costSheetLayout,
  linkedPartColumns,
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
  ["3d-printing", /\b3[\s-]*d[\s-]*print(?:ing|ed|s)?\b|3\s*d\s*打印|三维打印/],
  ["stainless-steel", /\bstainless[\s-]*steel\b|\b(?:sus|ss)[\s-]*(?:201|304l?|316l?|430)\b|\bs\s*\/\s*s\b|不锈钢|不銹鋼/],
  ["aluminum-extrusion", /\b(?:alumini?um[\s-]+(?:extrusions?|profiles?)|extruded[\s-]+alumini?um)\b|铝型材|铝挤型|挤压铝/],
  ["die-casting", /\bdie[\s-]*cast(?:ing|ings)?\b|压铸/],
  ["rails", /\b(?:drawer slides?|guide rails?|slide rails?|linear rails?)\b|滑轨|导轨/],
  ["injection-molded", /\binjection[\s-]+mou?ld(?:ed|ing)?\b|注塑|射出成型/],
  ["vacuum-formed", /\bvacuum[\s-]+form(?:ed|ing)?\b|吸塑|真空成型/],
  ["plastic-extrusion", /\b(?:extruded[\s-]+(?:plastics?|acrylic|pmma|pvc)|plastic[\s-]+extrusions?)\b|塑[料胶]挤出/],
  ["packaging", /\b(?:cartons?|cardboard|carboard|packaging|packing materials?|pallets?|bubble wrap)\b|纸箱|卡纸板|包装|包材|托盘/],
  ["display", /\b(?:lcd|oled|led screens?|display screens?|touch[\s-]*screens?)\b|显示屏|液晶屏|触摸屏/],
  ["electronics", /\b(?:electronic components?|electronics|led strips?|led modules?|pcbs?|circuit boards?|power supply|power adapter|transformer|wiring harness)\b|灯带|电源适配器|变压器|电子件|电子元件|电路板/],
  ["graphics", /\b(?:images?|graphics?|visual prints?|printed graphics?)\b|图片|画面|喷绘/],
  ["plastic", /\b(?:acrylic|pmma|polycarbonate|plastic|abs|pvc|petg)\b|亚克力|有机玻璃|塑料|塑胶/],
  ["wood", /\b(?:mdf|plywood|wood|timber|wooden|particleboard)\b|木头|木材|木板|实木|胶合板|中纤板/],
  ["fabric", /\b(?:fabrics?|textiles?|cloth|felt)\b|布料|织物|纺织|毛毡/],
  ["ceramics", /\b(?:ceramics?|porcelain)\b|陶瓷/],
  ["marble", /\bmarble\b|大理石/],
  ["glass-mirror", /\b(?:glass|mirrors?)\b|玻璃|镜子/],
  ["paper", /\b(?:paper products?|paper stock|paper sheets?|paper leaflets?)\b|纸质品|纸制品|纸质说明书/],
  ["small-hardware", /\b(?:small hardware|fasteners?|screws?|rivets?|washers?|bolts?|hinges?)\b|螺丝|螺钉|螺栓|垫圈|铆钉|合页|小五金/],
  ["ironwork", /\b(?:ironwork|carbon steel|mild steel|iron|steel)\b|铁件|铁制品|冷轧钢|碳钢/],
  ["labor", /\b(?:labour|labor)\b|人工|工时费/],
  ["surface-treatment", /\b(?:powder coating|electroplating|anodi[sz](?:ing|ed)|surface treatment|pvd plating)\b|表面处理|电镀|阳极氧化/],
  ["testing", /\b(?:testing fees?|test fees?|certification fees?)\b|测试费|检测费/],
];

const explicitOther = /^(?:others?|misc(?:ellaneous)?\.?|其他|其它)(?:\s*\((?:不被归类|unclassified)\))?$/;

export function inferPartClassification(name: unknown, material: unknown): PartClassification | undefined {
  const fields = [name, material]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.normalize("NFKC").replace(/[\u2010-\u2015\u2212_]/g, "-").trim().toLowerCase());
  const terms = fields.join(" ");
  const category = categoryTerms.find(([, pattern]) => pattern.test(terms))?.[0];
  if (!category) return fields.some((value) => explicitOther.test(value)) ? { category: "other" } : undefined;
  if (category === "3d-printing") {
    const plastic = /\b(?:plastic|resin|polymer|pla|abs|nylon)\b|塑料|塑胶|树脂|尼龙/.test(terms);
    const metal = /\b(?:metal|steel|alumini?um)\b|金属|不锈钢|铝合金/.test(terms);
    if (plastic !== metal) return { category, detail: plastic ? "plastic" : "metal" };
  }
  if (category === "plastic" || category === "fabric") {
    const domestic = /\b(?:domestic|locally sourced)\b|国产|国内/.test(terms);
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
  sources?: string[],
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
  const { partColumns } = costSheetLayout(sheet);
  const columns = sources ? linkedPartColumns(partColumns, sources) : partColumns;
  return columns.flatMap((column) => {
    const rawName = read(column + "7");
    const label = typeof rawName === "number" || typeof rawName === "string" ? String(rawName).trim() : "";
    const name = label === "0" ? "" : label;
    const quantity = number(column + "10");
    const cost = number(column + "60");
    const classification = resolvePartClassification(classifications[column], rawName, read(column + "11"));
    return name || quantity || cost || classification ? [{ sheet: sheet.name, column, name, quantity, cost, classification }] : [];
  });
}

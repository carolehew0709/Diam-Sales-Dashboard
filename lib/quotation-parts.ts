import {
  calculateCosts,
  costSheetLayout,
  costMultipliers,
  quoteCostSources,
  linkedPartColumns,
  type QuoteLine,
  type CostInputs,
  type CostSheet,
  type CostSheetEdits,
} from "./quotation-workbook";

export const quotationPartCategories = [
  "ironwork", "stainless-steel", "aluminum-extrusion", "die-casting", "rails",
  "small-hardware", "plastic", "injection-molded", "vacuum-formed",
  "plastic-extrusion", "wood", "fabric", "electronics", "packaging", "labor",
  "surface-treatment", "testing", "display", "graphics", "3d-printing",
  "ceramics", "other", "paper", "marble", "glass-mirror", "fire-rated-board", "aluminum-sheet",
] as const;

export type QuotationPartCategory = (typeof quotationPartCategories)[number];
export type PartCategoryCode = QuotationPartCategory | `custom:${string}`;
export type CategoryRule = { category: PartCategoryCode; keywords: string[] };

export function isBuiltinCategory(value: unknown): value is QuotationPartCategory {
  return quotationPartCategories.some(code => code === value);
}

export function isCategoryCode(value: unknown): value is PartCategoryCode {
  return isBuiltinCategory(value) || (typeof value === "string" &&
    /^custom:[^\x00-\x1f]{1,60}$/u.test(value) && value.slice(7).trim() === value.slice(7));
}

export function categoryLabel(category: PartCategoryCode, tr: (key: `quote.category.${QuotationPartCategory}`) => string) {
  return isBuiltinCategory(category) ? tr(`quote.category.${category}`) : category.slice(7);
}

function normalizeTerm(text: string) {
  return text.normalize("NFKC").replace(/[\u2010-\u2015\u2212_]/g, "-").trim().toLowerCase();
}

function ruleTerms(rule: CategoryRule) {
  return isBuiltinCategory(rule.category) ? rule.keywords : [rule.category.slice(7), ...rule.keywords];
}

export function validRules(value: unknown): value is CategoryRule[] {
  if (!Array.isArray(value) || value.length > 300) return false;
  const names = new Set<string>();
  const terms = new Set<string>();
  return value.every((rule) => {
    if (!rule || !isCategoryCode(rule.category) || !Array.isArray(rule.keywords) || rule.keywords.length > 100) return false;
    const code = normalizeTerm(rule.category);
    if (names.has(code)) return false;
    names.add(code);
    return ruleTerms(rule).every((term) => {
      if (typeof term !== "string" || term.length > 60 || /[\x00-\x1f]/.test(term)) return false;
      const normalized = normalizeTerm(term);
      if (!normalized || terms.has(normalized)) return false;
      terms.add(normalized);
      return true;
    });
  });
}

export function appendCategoryRule(rules: CategoryRule[], addition: CategoryRule) {
  if (!validRules([addition])) return null;
  const { category, keywords } = addition;
  const current = rules.find(rule => rule.category === category);
  if (!keywords.length && (current || isBuiltinCategory(category))) return null;
  const next = current
    ? rules.map(rule => rule === current ? { category, keywords: [...rule.keywords, ...keywords] } : rule)
    : [...rules, { category, keywords }];
  return validRules(next) ? next : null;
}

// Match literal material words, keeping short codes like PC out of PCB and PCS.
function keywordCategory(fields: string[], rules: CategoryRule[]) {
  let found: PartCategoryCode | undefined;
  let longest = 0;
  for (const rule of rules) {
    for (const value of ruleTerms(rule)) {
      const word = normalizeTerm(value);
      if (!word || word.length <= longest) continue;
      for (const field of fields) {
        for (let at = field.indexOf(word); at >= 0; at = field.indexOf(word, at + 1)) {
          if (/^[a-z0-9]/.test(word) && /[a-z0-9]/.test(field[at - 1] ?? "")) continue;
          if (/[a-z0-9]$/.test(word) && /[a-z0-9]/.test(field[at + word.length] ?? "")) continue;
          found = rule.category;
          longest = word.length;
          break;
        }
      }
    }
  }
  return found;
}

const origins = ["domestic", "imported"] as const;
const printingMaterials = ["plastic", "metal"] as const;
export type QuotationPartDetail = (typeof origins)[number] | (typeof printingMaterials)[number];

export const quotationPartDetails: Partial<Record<PartCategoryCode, readonly QuotationPartDetail[]>> = {
  plastic: origins,
  fabric: origins,
  "3d-printing": printingMaterials,
};

export type PartClassification = { category: PartCategoryCode; detail?: QuotationPartDetail };
export type PartClassifications = Partial<Record<string, PartClassification | null>>;

// Use explicit terms first. A finish on a named material does not change its category.
const categoryTerms: [QuotationPartCategory, RegExp][] = [
  ["3d-printing", /\b3[\s-]*d[\s-]*print(?:ing|ed|s)?\b|3\s*d\s*打印|三维打印/],
  ["stainless-steel", /\bstainless[\s-]*steel\b|\b(?:sus|ss)[\s-]*(?:201|304l?|316l?|430)\b|\bs\s*\/\s*s\b|不锈钢|不銹鋼/],
  ["fire-rated-board", /\b(?:hpl|high[\s-]+pressure laminates?|fire[\s-]*(?:proof|rated|resistant|retardant)[\s-]*(?:boards?|panels?|laminates?))\b|防火板|防火饰面板|防火飾面板/],
  ["aluminum-sheet", /\b(?:alumini?um|alu|al)[\s-]*(?:plates?|sheets?)\b|铝板|铝片|鋁板|鋁片/],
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
  ["plastic", /\b(?:acrylic|pmma|polycarbonate|polystyrene|polyethylene terephthalate|plastics?|abs|pvc|petg|pc|pet|ps)(?:\b|(?=\d+(?:\.\d+)?\s*mm\b))|亚克力|亚加力|有机玻璃|聚碳酸酯|聚苯乙烯|聚对苯二甲酸乙二醇酯|塑料|塑胶/],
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

export function inferPartClassification(name: unknown, material: unknown, rules: CategoryRule[] = []): PartClassification | undefined {
  const fields = [name, material]
    .filter((value): value is string => typeof value === "string")
    .map(normalizeTerm);
  const terms = fields.join(" ");
  const category = keywordCategory(fields, rules) ?? categoryTerms.find(([, pattern]) => pattern.test(terms))?.[0];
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

export function resolvePartClassification(manual: PartClassification | null | undefined, name: unknown, material: unknown, rules: CategoryRule[] = []) {
  return manual === undefined ? inferPartClassification(name, material, rules) : manual ?? undefined;
}

export type QuotationPart = {
  sheet: string;
  column: string;
  name: string;
  quantity: number | null;
  cost: number | null;
  classification?: PartClassification;
  basis?: { reference: string; originalQuantity: number | null; count: number; usage: number; coefficient: number; subtotal: number | null; adjusted: number | null };
};

export function quotationParts(
  sheet: CostSheet,
  inputs: CostInputs,
  standards: CostInputs | undefined,
  edits: CostSheetEdits,
  classifications: PartClassifications,
  sources?: string[],
  rules: CategoryRule[] = [],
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
    const classification = resolvePartClassification(classifications[column], rawName, read(column + "11"), rules);
    return name || quantity || cost || classification ? [{ sheet: sheet.name, column, name, quantity, cost, classification }] : [];
  });
}

// An item may use the same sheet twice with different ranges and usage.
// Keep independent source rows so each choice can be reconciled in Excel.
export function quotationLineParts(
  line: QuoteLine, sheets: ReadonlyMap<string, CostSheet>, edits: CostSheetEdits,
  classifications: ReadonlyMap<string | number, PartClassifications>, rules: CategoryRule[] = [],
): QuotationPart[] {
  return quoteCostSources(line).flatMap((source) => {
    const sheet = sheets.get(source.sheet);
    if (!sheet) throw new Error("chooseCostSheet");
    const edit = edits.get(source.sheet);
    const labels = classifications.get(sheet.template ? line.id : source.sheet) ?? {};
    const { count, usage, coefficient } = costMultipliers(source);
    const parts = quotationParts(sheet, edit?.inputs ?? line.inputs, edit?.standards, edits, labels, [source.source], rules);
    return parts.map((part) => {
      const quantity = part.quantity === null ? null : part.quantity / count * usage;
      const subtotal = part.cost === null ? null : part.cost / count * usage;
      const adjusted = subtotal === null ? null : subtotal * coefficient;
      if ([quantity, subtotal, adjusted].some(value => value !== null && !Number.isFinite(value))) throw new Error("costSource");
      return { ...part, quantity, basis: { reference: source.source, originalQuantity: part.quantity, count, usage, coefficient, subtotal, adjusted } };
    });
  });
}

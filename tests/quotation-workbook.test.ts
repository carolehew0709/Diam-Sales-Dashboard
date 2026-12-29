import assert from "node:assert/strict";
import { test } from "node:test";
import { read, utils } from "xlsx";
import en from "../locales/en.json";
import zh from "../locales/zh-CN.json";
import { buildQuotationPartsWorkbook, buildQuotationWorkbook } from "../lib/quotation-export";
import { appendCategoryRule, quotationLineParts, resolvePartClassification, inferPartClassification, quotationPartCategories, quotationPartDetails, quotationParts } from "../lib/quotation-parts";
import {
  calculateCosts,
  costSheetLayout,
  processStandardAddresses,
  quoteAmountsFromCost,
  quoteSourceCosts,
  quoteAmounts,
  quoteCostBasis,
  readCostSheets,
  type QuoteLine,
} from "../lib/quotation-workbook";
import { createEmptyCostSheet } from "../lib/quotation-template";
import { coverLine, readCoverItems, selectTier } from "../lib/quotation-cover";
import { priceFee, quotationTotal } from "../lib/quotation-fees";

test("part classification follows recognized materials and preserves manual choices", () => {
  assert.deepEqual(inferPartClassification("Stainless steel clip （网购）", undefined), { category: "stainless-steel" });
  assert.deepEqual(inferPartClassification("Gold frame with PVD plating", "SUS 304"), { category: "stainless-steel" });
  assert.deepEqual(inferPartClassification("进口亚克力", null), { category: "plastic", detail: "imported" });
  assert.equal(inferPartClassification("Insert", ""), undefined);
  const blank = createEmptyCostSheet();
  const inputs = { C7: "Stainless steel clip", D7: "Stainless steel clip", E7: "Stainless steel clip" };
  const parts = quotationParts(blank, inputs, undefined, new Map(), { D: { category: "small-hardware" }, E: null });
  assert.deepEqual(parts.map(({ classification }) => classification?.category), ["stainless-steel", "small-hardware", undefined]);
});

test("the classifier recognizes every category label in English and Chinese", () => {
  for (const category of quotationPartCategories) {
    const key = `quote.category.${category}` as const;
    assert.equal(inferPartClassification(en[key], "")?.category, category, en[key]);
    assert.equal(inferPartClassification(zh[key], "")?.category, category, zh[key]);
  }
  assert.deepEqual(inferPartClassification("Stainless‑steel clip", ""), { category: "stainless-steel" });
  assert.deepEqual(inferPartClassification("钢夹", "ＳＵＳ３０４"), { category: "stainless-steel" });
  assert.deepEqual(inferPartClassification("Locally sourced acrylic", ""), { category: "plastic", detail: "domestic" });
  assert.deepEqual(inferPartClassification("进口织物", ""), { category: "fabric", detail: "imported" });
  assert.deepEqual(inferPartClassification("3D-printed nylon", ""), { category: "3d-printing", detail: "plastic" });
  assert.deepEqual(inferPartClassification("３Ｄ 打印 金属", ""), { category: "3d-printing", detail: "metal" });
  assert.deepEqual(inferPartClassification("Other stainless steel clip", ""), { category: "stainless-steel" });
  assert.equal(inferPartClassification("Display stand", ""), undefined);
  assert.equal(inferPartClassification("Insert", ""), undefined);
});

test("part classification export keeps quote lines, stable codes and source subtotals", async () => {
  assert.equal(quotationPartCategories.length, 27);
  assert.deepEqual(quotationPartDetails.plastic, ["domestic", "imported"]);
  assert.deepEqual(quotationPartDetails.fabric, quotationPartDetails.plastic);
  assert.deepEqual(quotationPartDetails["3d-printing"], ["plastic", "metal"]);
  const sheet = createEmptyCostSheet();
  const first = { ...line, item: "Display", sheet: sheet.name, quantity: "30" };
  const parts = quotationParts(sheet, {
    C7: "Acrylic block", C10: "2", C23: "7.25",
    D7: "Test fixture", D10: "1", D23: "3",
    E7: "Insert", E10: "1.25", E23: "1.5",
  }, undefined, new Map(), {
    C: { category: "plastic", detail: "imported" },
    D: { category: "other" },
  });
  assert.deepEqual(parts.map((part) => part.column), ["C", "D", "E"]);
  const bytes = await buildQuotationPartsWorkbook([{ line, parts: [] }, { line: first, parts }], {
    title: "Part categories",
    headers: ["Quote line", "Item", "Sheet", "Column", "Part", "Code", "Category", "Detail code", "Detail", "Qty", "Subtotal"],
    unclassified: "Unclassified",
    categoryLabel: (code) => code === "other" ? "Other" : "Plastic products",
    detailLabel: () => "Imported",
  });
  const exported = read(bytes).Sheets["Part categories"];
  assert.equal(exported["!autofilter"]?.ref, "A1:K4");
  const rows = utils.sheet_to_json(exported, { header: 1, defval: null });
  assert.deepEqual(rows.slice(1), [
    [2, "Display", sheet.name, "C", "Acrylic block", "plastic", "Plastic products", "imported", "Imported", 2, 14.5],
    [2, "Display", sheet.name, "D", "Test fixture", "other", "Other", null, null, 1, 3],
    [2, "Display", sheet.name, "E", "Insert", null, "Unclassified", null, null, 1.25, 1.875],
  ]);
});

const workbook = utils.book_new();
utils.book_append_sheet(workbook, utils.aoa_to_sheet([["Item", "Unit price"]]), "Summary");
utils.book_append_sheet(workbook, {
  "!ref": "A1:S145",
  A7: { t: "s", v: "PART NAME" },
  A10: { t: "s", v: "PART QUANTITY" },
  D10: { t: "n", v: 2 },
  B45: { t: "n", f: "B46", v: 0.5 },
  B46: { t: "n", f: "B47", v: 0.5 },
  B47: { t: "n", f: 'IF($S$6="P",#REF!,[4]Data!B43)', v: 0.5 },
  B49: { t: "n", v: 0.2 },
  S6: { t: "s", v: "d" },
  D60: { t: "n", f: "D145+D10*10" },
  D69: { t: "n", f: "SUM(D60:D61)" },
  D145: { t: "n", f: "D10*(B45+B49)" },
}, "Cost");
const [sheet] = readCostSheets(workbook);
const line: QuoteLine = {
  id: 1, sheet: "Cost", source: "D69", costUnits: "1", quantity: "3",
  item: "Sample", description: "", picture: null, size: "", inputs: {},
};

test("blank costing template keeps inputs and process standards empty", () => {
  const blank = createEmptyCostSheet();
  assert.ok(processStandardAddresses(blank).length >= 14);
  for (const address of processStandardAddresses(blank)) assert.equal(blank.cells[address].value, null);
  assert.equal(blank.cells.C7.value, null);
  assert.equal(blank.cells.C23.value, null);
  assert.equal(blank.cells.C10.value, null);
  assert.equal(blank.cells.D69.formula, "SUM(E63:E68)");
  const calc = calculateCosts(blank);
  for (const [address, cell] of Object.entries(blank.cells)) {
    if (cell.formula) assert.equal(typeof calc.value(address), "number", address);
  }
  assert.throws(() => quoteAmounts(blank, line, "5", "1"), /costParts/);
});

test("blank template prices entered costs and requires standards only for active processes", () => {
  const blank = createEmptyCostSheet();
  const entered = { ...line, source: "D69", inputs: { C7: "Part", C10: "2", C23: "10", C49: "2" } };
  assert.throws(() => quoteAmounts(blank, entered, "5", "1"), /B49 standardRequired/);
  const basis = quoteCostBasis(blank, entered, "1.2818", { B49: "0.12" });
  assert.equal(basis.sourceCost, 20.48);
  assert.equal(basis.exchange, 1.2818);
  assert.equal(basis.costUnits, 1);
  assert.ok(Math.abs(basis.cost - 20.48 * 1.2818) < 1e-12);
  assert.equal(quoteAmounts(blank, entered, "5", "1.2818", { B49: "0.12" }).unit, 27.56);
  assert.equal(quoteCostBasis(blank, entered, "1", { B49: "0" }).sourceCost, 20);
});

test("reads cost sheets and recalculates helpers below the visible rows", () => {
  assert.deepEqual(readCostSheets(workbook).map((cost) => cost.name), ["Cost"]);
  assert.deepEqual(processStandardAddresses(sheet), ["B45", "B46", "B47", "B49"]);
  assert.equal(calculateCosts(sheet).value("D69"), 21.4);
  assert.equal(calculateCosts(sheet, { D10: "4" }).value("D69"), 42.8);
});

test("process standards cascade and still allow local overrides", () => {
  const updated = calculateCosts(sheet, {}, { B47: "1.5", B49: "0" });
  assert.equal(updated.value("B45"), 1.5);
  assert.equal(updated.value("D69"), 23);
  assert.equal(calculateCosts(sheet, {}, { B45: "2", B47: "1.5" }).value("B45"), 2);
  assert.throws(() => calculateCosts(sheet, { S6: "P" }).value("D69"), /B47 #REF!/);
  assert.equal(calculateCosts(sheet, { S6: "P" }, { B47: "1" }).value("D69"), 22.4);
});

test("imported costs follow hidden rate tables, other cost sheets and wide part columns", () => {
  const source = utils.book_new();
  utils.book_append_sheet(source, utils.aoa_to_sheet([["PMMA", 4], ["PET", 3]]), "Data's rates");
  utils.book_append_sheet(source, {
    "!ref": "A7:Z69",
    A7: { t: "s", v: "PART NAME" },
    A10: { t: "s", v: "PART QUANTITY" },
    X7: { t: "s", v: "part X" },
    X10: { t: "n", v: 2 },
    X11: { t: "s", v: "pmma" },
    X12: { t: "n", f: `IF(OR(LEN(X10)=0,LEN(X11)=0),0,VLOOKUP(X11,'Data''s rates'!$A$1:$B$2,2,FALSE))`, v: 4 },
    X60: { t: "n", f: "X10*X12", v: 8 },
    Z7: { t: "s", v: "TOTAL" },
    D69: { t: "n", f: "X60", v: 8 },
  }, "Primary cost");
  utils.book_append_sheet(source, {
    "!ref": "A6:AB69",
    A7: { t: "s", v: "PART NAME" },
    A10: { t: "s", v: "PART QUANTITY" },
    AB6: { t: "s", v: "d" },
    AB7: { t: "s", v: "TOTAL" },
    B32: { t: "n", f: 'IF($AB$6="P",#REF!,[3]Data!B46)', v: 0.5 },
    B33: { t: "n", f: 'IF($AB$6="P",#REF!,[3]Data!B47)' },
    D69: { t: "n", f: "'Primary cost'!X60+B32", v: 8.5 },
    E69: { t: "n", f: "B33" },
    F69: { t: "n", f: "'Second cost'!F69" },
  }, "Second cost");
  utils.book_set_sheet_visibility(source, "Data's rates", 1);
  const [primary, second] = readCostSheets(source);
  assert.ok(costSheetLayout(primary).partColumns.includes("X"));
  assert.ok(costSheetLayout(primary).columns.includes("Z"));
  assert.ok(!costSheetLayout(primary).partColumns.includes("Z"));
  assert.equal(costSheetLayout(second).summaryColumn("S"), "AB");
  assert.equal(quoteCostBasis(primary, { ...line, source: "X60" }, "1").cost, 8);
  assert.equal(calculateCosts(second).value("D69"), 8.5);
  const edits = new Map([["Primary cost", { inputs: { X11: "PET", X10: "3" } }]]);
  assert.equal(quoteAmounts(second, line, "5", "1", { B32: "1" }, edits).cents, 3150);
  assert.throws(() => calculateCosts(second).value("E69"), /B33 standardRequired/);
  assert.equal(calculateCosts(second, {}, { B33: "0" }).value("E69"), 0);
  assert.throws(() => calculateCosts(second, { AB6: "P" }).value("D69"), /B32 #REF!/);
  assert.throws(() => calculateCosts(second).value("F69"), /#CYCLE!/);
});

test("markup applies to unit cost and order quantity affects only line amount", () => {
  assert.deepEqual(quoteAmounts(sheet, line, "5", "1"), { cost: 21.4, unit: 22.47, cents: 6741 });
  assert.deepEqual(quoteAmounts(sheet, { ...line, quantity: "2" }, "5", "1"), { cost: 21.4, unit: 22.47, cents: 4494 });
  assert.deepEqual(quoteAmounts(sheet, { ...line, source: "D60:D61", costUnits: "2" }, "5", "2"), { cost: 21.4, unit: 22.47, cents: 6741 });
  assert.equal(quoteAmounts(sheet, line, "", "1").cents, null);
  assert.throws(() => quoteAmounts(sheet, line, "5", ""), /exchange/);
});

test("each quote line uses its own multiplier or the default markup", () => {
  const override = { ...line, priceFactor: "1.20", additionalCharge: "0.32", quantity: "2" };
  assert.deepEqual(quoteAmounts(sheet, override, "5", "1"), { cost: 21.4, unit: 26, cents: 5200 });
  assert.equal(quoteAmounts(sheet, override, "", "1").unit, 26);
  assert.equal(quoteAmounts(sheet, { ...override, priceFactor: "" }, "5", "1").unit, 22.79);
  assert.equal(quoteAmounts(sheet, { ...line, priceFactor: "1.01" }, "5", "1").unit, 21.61);
  assert.deepEqual(quoteAmounts(sheet, { ...line, priceFactor: "0" }, "5", "1"), { cost: 21.4, unit: null, cents: null });
});

test("links numeric cells and formula ranges with independent per-source usage and factors", () => {
  const source = { ...sheet, cells: { ...sheet.cells, D23: { value: 2.1 }, E23: { value: 6.13 } } };
  const entry = {
    ...line, source: "$D$23", usage: "3", coefficient: "1.2",
    additionalSources: [{ sheet: source.name, source: "D60:D61", costUnits: "2", usage: "4", coefficient: "1.5" }],
  };
  const sheets = new Map([[source.name, source]]);
  const edits = new Map([[source.name, { inputs: { D23: "2.5" } }]]);
  const prices = quoteSourceCosts(entry, sheets, "2", edits);
  assert.equal(prices[0].cost, 18);
  assert.ok(Math.abs(prices[1].cost! - 128.4) < 1e-10);
  assert.equal(quoteCostBasis(source, { ...line, source: "d23:e23" }, "1").cost, 8.23);
  assert.equal(quoteCostBasis(source, { ...entry, inputs: { D23: "0" } }, "1").cost, 0);
  for (const ref of ["D22", "A7", "D23:XFD23", "XFE1", "D1048577", "D2$3"])
    assert.throws(() => quoteCostBasis(source, { ...line, source: ref }, "1"), /costSource/);
  assert.throws(() => quoteCostBasis(source, { ...entry, usage: "" }, "1"), /usage/);
  assert.throws(() => quoteCostBasis(source, { ...entry, coefficient: "-1" }, "1"), /coefficient/);
  const blank = createEmptyCostSheet();
  assert.equal(quoteCostBasis(blank, { ...line, source: "D23", inputs: { D23: "2.1" } }, "1").cost, 2.1);
  const partInputs = { D7: "Acrylic", E7: "Steel", F7: "Wood" };
  const linked = quotationParts(blank, partInputs, {}, new Map(), {}, ["D23", "E60", "D60"]);
  assert.deepEqual(linked.map((part) => part.column), ["D", "E"]);
  assert.equal(quotationParts(blank, partInputs, {}, new Map(), {}, ["D69"]).length, 3);
  assert.equal(quoteCostBasis(blank, { ...line, source: "D60", inputs: { D10: "1", D23: "2.1", E10: "2", E49: "3" } }, "1").cost, 2.1);
});

test("fixed fees retain the original split total and put alternatives outside the Excel sum", async () => {
  const sea = { name: "Sea", amount: "1899", quantity: "3", basis: "unit", included: true } as const;
  const fees = [
    priceFee(sea)!,
    priceFee({ ...sea, name: "Air", amount: "4236", included: false })!,
    priceFee({ ...sea, name: "Tooling", amount: "100", basis: "total" })!,
  ];
  assert.equal(fees[2].unit, 100 / 3);
  assert.equal(priceFee({ ...sea, amount: "" }), null);
  assert.equal(priceFee({ ...sea, quantity: "0" }), null);
  assert.equal(quotationTotal([{ cents: 4241394 }], fees), 48210.94);
  const bytes = await buildQuotationWorkbook([], {
    title: "Quote", headers: ["Item", "Description", "PIC", "Size", "Qty", "Cost", "Price", "Amount"],
    markup: null, markupLabel: "Markup", currency: "USD", totalLabel: "Total", fees,
    project: "Demo", projectLabel: "Project", versionLabel: "Version", version: "AB", optionalLabel: "Optional", splitLabel: "Split",
  });
  const exported = read(bytes).Sheets.Quote;
  assert.equal(exported.B2.v, "Demo");
  assert.equal(exported.E2.v, "AB");
  assert.equal(exported.G4.v, 1899);
  assert.equal(exported.H4.v, 5697);
  assert.equal(exported.H5.v, 100);
  assert.match(exported.G5.f!, /H5\/E5/);
  assert.equal(exported.H6.f, "SUM(H4:H5)");
  assert.equal(exported.H6.v, 5797);
  assert.equal(exported.A7.v, "Optional");
  assert.equal(exported.H8.v, 12708);
});

test("combines cost sheets using each source range and unit count", () => {
  const second = { ...sheet, name: " Frame -400 ", cells: { ...sheet.cells, X60: { value: 30, formula: "20+10" } } };
  const third = { ...sheet, name: "Packing", cells: { ...sheet.cells, D69: { value: 3, formula: "1+2" } } };
  const sheets = new Map([sheet, second, third].map((source) => [source.name, source]));
  const combined = {
    ...line, priceFactor: "1.2", quantity: "3",
    additionalSources: [
      { sheet: second.name, source: "X60", costUnits: "2" },
      { sheet: third.name, source: "D69", costUnits: "1" },
    ],
  };
  const sources = quoteSourceCosts(combined, sheets, "2", new Map());
  assert.deepEqual(sources.map(({ cost }) => cost), [42.8, 30, 6]);
  assert.deepEqual(quoteAmountsFromCost(sources.reduce((sum, { cost }) => sum + cost!, 0), combined, "5"), {
    cost: 78.8, unit: 94.56, cents: 28368,
  });
  const missing = { ...combined, additionalSources: [{ ...combined.additionalSources[0], source: "X61" }] };
  assert.equal(quoteSourceCosts(missing, sheets, "2", new Map())[1].error, "costSource");
});

test("Excel uses the per-line factor when set and retains the editable default otherwise", async () => {
  const first = { ...line, priceFactor: "1.2", additionalCharge: "0.32", remark: "Optional finish", quantity: "2" };
  const second = { ...line, quantity: "2" };
  const entries = [first, second].map((entry) => {
    const { cost, unit, cents } = quoteAmounts(sheet, entry, "5", "1");
    return { line: entry, cost, unit: unit!, cents: cents! };
  });
  const bytes = await buildQuotationWorkbook(entries, {
    title: "Quote", headers: ["Item", "Description", "PIC", "Size", "Qty", "Cost", "Price", "Amount"],
    markup: 5, markupLabel: "Default markup", currency: "EUR", totalLabel: "Total",
    priceFactorLabel: "Quote multiplier",
  });
  const quote = read(bytes).Sheets.Quote;
  assert.equal(quote.B1.v, 0.05);
  assert.equal(quote.K3.v, "Quote multiplier");
  assert.equal(quote.K4.v, 1.2);
  assert.equal(quote.K5, undefined);
  assert.equal(quote.G4.v, 26);
  assert.equal(quote.G5.v, 22.47);
  assert.match(quote.G4.f!, /F4\*IF\(K4="",1\+\$B\$1,K4\)\+I4/);
  assert.match(quote.G5.f!, /F5\*IF\(K5="",1\+\$B\$1,K5\)/);
  assert.equal(quote.H6.v, 96.94);
});

test("per-unit quoted additions are added after markup and rounded together", () => {
  assert.deepEqual(quoteAmounts(sheet, { ...line, additionalCharge: "11.832" }, "5", "1"), {
    cost: 21.4, unit: 34.3, cents: 10290,
  });
  assert.deepEqual(quoteAmounts(sheet, { ...line, additionalCharge: "" }, "5", "1"), {
    cost: 21.4, unit: 22.47, cents: 6741,
  });
  assert.throws(() => quoteAmounts(sheet, { ...line, additionalCharge: "-1" }, "5", "1"), /additionalCharge/);
});

test("Excel retains quoted additions, quantity units, multiline remarks and live price formulas", async () => {
  const entry = { ...line, additionalCharge: "11.832", quantityUnit: "sets", remark: "Store A\nCopy pending" };
  const amounts = quoteAmounts(sheet, entry, "5", "1");
  const bytes = await buildQuotationWorkbook([{
    line: entry, cost: amounts.cost, unit: amounts.unit!, cents: amounts.cents!,
  }], {
    title: "Quotation", headers: ["Item", "Description", "PIC", "Size", "Qty", "Cost", "Price", "Amount"],
    markup: 5, markupLabel: "Markup", currency: "SGD", totalLabel: "Total",
  });
  const exported = read(bytes, { cellNF: true }).Sheets.Quotation;
  assert.equal(exported.I4.v, 11.832);
  assert.equal(exported.J4.v, entry.remark);
  assert.equal(exported.E4.z, '0"sets"');
  assert.equal(exported.G4.f, "ROUND(F4*(1+$B$1)+I4,2)");
  assert.equal(exported.G4.v, 34.3);
  assert.equal(exported.H5.v, 102.9);
  assert.equal(exported.C4, undefined);
});

test("both range notations sum all four linked cells and exclude neighbouring parts", () => {
  const cells = { E60: { value: 4.13 }, F60: { value: 29.93 }, G60: { value: 0.5 }, H60: { value: 4.75 } };
  for (const source of ["E60:H60", "E60-H60", "e60 ： h60"]) {
    const result = quoteCostBasis({ ...sheet, cells }, { ...line, source }, "1");
    assert.equal(result.cost.toFixed(2), "39.31");
  }
  assert.throws(() => quoteCostBasis({ ...sheet, cells }, { ...line, source: "E60 F60" }, "1"));
});

test("classification distinguishes sheet metal, fire-rated boards and short plastic codes", () => {
  for (const name of ["亚克力", "acrylic", "PMMA", "PC板", "PET", "ＰＳ", "PETG", "ABS", "PC2mm"])
    assert.equal(inferPartClassification(name, "")?.category, "plastic", name);
  assert.equal(inferPartClassification("PCB", "")?.category, "electronics");
  assert.equal(inferPartClassification("3 pcs", ""), undefined);
  for (const name of ["铝板", "1mm aluminium plate", "Alu sheet"])
    assert.equal(inferPartClassification(name, "")?.category, "aluminum-sheet");
  for (const name of ["防火板", "HPL", "fireproof panel"])
    assert.equal(inferPartClassification(name, "")?.category, "fire-rated-board");
  const custom = appendCategoryRule([], { category: "custom:软木", keywords: ["cork"] })!;
  const rules = appendCategoryRule(custom, { category: "plastic", keywords: ["ExampleResin"] })!;
  assert.equal(inferPartClassification("软木板", "", rules)?.category, "custom:软木");
  assert.equal(inferPartClassification("part", "CORK", rules)?.category, "custom:软木");
  assert.equal(inferPartClassification("ExampleResin", "", rules)?.category, "plastic");
  assert.equal(resolvePartClassification({ category: "wood" }, "cork", "", rules)?.category, "wood");
  assert.equal(resolvePartClassification(null, "cork", "", rules), undefined);
  assert.equal(appendCategoryRule(rules, { category: "other", keywords: ["Cork"] }), null);
  assert.equal(appendCategoryRule(rules, { category: "custom: ", keywords: ["abc"] }), null);
});

test("cost sources scale parts per quoted unit independently while preserving original EUR and quantities", async () => {
  const a = { ...createEmptyCostSheet(), name: "Tray" };
  const b = { ...a, name: "Panel" };
  const product = { ...line, sheet: a.name, quantity: "50", source: "D69", usage: "3", coefficient: "1.2",
    inputs: { C7: "Tray", C10: "1", C23: "10", D7: "Plate", D10: "2", D23: "5" },
    additionalSources: [
      { sheet: b.name, source: "C60", costUnits: "1", usage: "7" },
      { sheet: a.name, source: "D60", costUnits: "2", usage: "4" },
    ],
  };
  const parts = quotationLineParts(product, new Map([[a.name, a], [b.name, b]]), new Map(), new Map());
  assert.deepEqual(parts.map(p => [p.sheet, p.column, p.quantity, p.basis?.subtotal, p.basis?.adjusted]),
    [["Tray", "C", 3, 30, 36], ["Tray", "D", 6, 30, 36], ["Panel", "C", 7, 70, 70], ["Tray", "D", 4, 20, 20]]);
  const bytes = await buildQuotationPartsWorkbook([{line: product, parts}], {
    title: "Parts", headers: Array.from({length: 18}, (_, i) => String(i)), unclassified: "Unknown",
    categoryLabel: String, detailLabel: String,
  });
  const output = read(bytes).Sheets.Parts;
  assert.equal(output["!autofilter"]?.ref, "A1:R5");
  assert.deepEqual([..."JKLMNOPQR"].map(c => output[c+"2"]?.v), [3,10,1,"D69",1,3,1.2,30,36]);
});

test("cover import keeps separate visible quotation sheets and tiers, excludes tooling and avoids ambiguous cost links", () => {
  const book = utils.book_new();
  const cover = utils.aoa_to_sheet([
    ["Name","Size(mm)","Description","Qty","Unit price Ex-work"],
    ["Small","300*100","A",566,12], [null,null,null,1132,11], [null,null,null,1482,10],
    ["Large","500*200","B",80,14], [null,null,null,120,13],
    ["Tooling cost"], ["Name", "Comments", "Description","Unit price","Qty"], ["Dies",null,null,500,1],
  ]);
  cover["!merges"] = ["A2:A4", "A5:A6"].map(ref => utils.decode_range(ref));
  for (const addr of ["E2","E3","E4"]) cover[addr].f = "'Tray'!$D$69*1.05";
  cover.E5.f = "'Tray'!D69+E2";
  cover.E6.f = "'Tray'!D69";
  utils.book_append_sheet(book, cover, "Quote 1");
  utils.book_append_sheet(book, utils.aoa_to_sheet([["品项","描述","数量"],["Other","single",5]]), "Quote 2");
  utils.book_append_sheet(book, cover, "Hidden");
  utils.book_set_sheet_visibility(book, 2, 1);
  const rows = readCoverItems(book, [{...sheet, name:"Tray"}]);
  assert.deepEqual(rows.map(r => r.tiers), [[566,1132,1482],[80,120],[5]]);
  const lines = rows.map((row,index) => coverLine(row,index+1));
  assert.equal(lines[0].sheet, "Tray");
  assert.equal(lines[1].sheet, "");
  assert.deepEqual(lines.map(item => item.quantity), ["","","5"]);
  const tier2 = selectTier(lines,1);
  assert.deepEqual(tier2.map(item => item.quantity), ["1132","120","5"]);
  assert.deepEqual(selectTier(tier2,2).map(item => item.quantity), ["1482","","5"]);
});

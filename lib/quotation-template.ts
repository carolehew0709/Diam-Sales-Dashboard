import type { CostSheet } from "./quotation-workbook";

/** Shared costing structure. Project inputs and process rates start empty. */
export function createEmptyCostSheet(): CostSheet {
  const cells: CostSheet["cells"] = {};
  const value = (address: string, content: string | number | null) => {
    cells[address] = { value: content };
  };
  const formula = (address: string, expression: string) => {
    cells[address] = { value: null, formula: expression };
  };
  const labels: Record<number, string> = {
    7: "PART NAME",
    8: "REF",
    10: "PART QUANTITY",
    11: "MATERIAL",
    12: "Cost / KG",
    13: "Part Weight (g)",
    14: "Injection Power",
    15: "Injection Cost / H",
    16: "Cavity Quantity",
    17: "Hourly Output",
    19: "Material Cost",
    20: "Injection Labour Cost",
    21: "Injection Costs",
    23: "Purchasing Unit Price",
    24: "Purchasing Cost",
    26: "Subcontract Unit Price",
    27: "Subcontract Cost",
    29: "Internal Subcontract Unit Price",
    30: "Internal Subcontract Cost",
    32: "CNC Machining (min/pc)",
    33: "Polishing (min/pc)",
    34: "Labour Without Machine",
    36: "Machining Costs",
    38: "Special Decoration",
    39: "Pass Times",
    40: "Normal Decoration",
    41: "Pass Times",
    43: "Decoration Cost",
    45: "Manual Painting",
    46: "Folding",
    47: "Drilling",
    48: "Rivet / Screwing",
    49: "Assembly",
    50: "Assembly with Machine",
    51: "Visual",
    53: "Cleaning",
    54: "Packaging",
    56: "Labour Cost",
    58: "Tooling (kEUR)",
    60: "Part Total Cost",
    62: "COST",
    63: "Labour",
    64: "Material",
    65: "Purchasing",
    66: "Subcontract",
    67: "Internal Subcontract",
    68: "Transport",
    69: "TOTAL",
  };
  for (const [row, label] of Object.entries(labels)) value("A" + row, label);
  value("B2", "CUSTOMER");
  value("H2", "PROJECT");
  value("C62", "Markup %");
  value("E62", "Euros");
  value("S7", "TOTAL");
  value("P65", "Packaging");
  value("Q65", "Length");
  value("R65", "Width");
  value("S65", "Height");
  value("P66", "Carton Dimensions");
  value("P67", "Pallet Dimensions");
  value("P68", "Cartons / Pallet");
  value("P69", "Truck Costs");
  value("P70", "Pallets / Truck");
  for (const row of [
    32, 33, 34, 38, 40, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54,
  ]) {
    cells["B" + row] = { value: null, standard: true };
  }
  const columns = [..."CDEFGHIJKLMNOPQR"];
  for (const [index, c] of columns.entries()) {
    value(c + "8", String(index + 1));
    for (const row of [
      7, 10, 11, 12, 13, 14, 15, 16, 17, 23, 26, 29, 32, 33, 34, 38, 39, 40, 41,
      45, 46, 47, 48, 49, 50, 51, 53, 54, 58,
    ])
      value(c + row, null);
    formula(c + "19", `IF(${c}13,${c}12*${c}13*${c}10/1000,0)`);
    formula(c + "20", `IF(${c}17,${c}10*${c}15/(${c}16*${c}17),0)`);
    formula(c + "21", `${c}19+${c}20`);
    formula(c + "24", `${c}23*${c}10`);
    formula(c + "27", `${c}26*${c}10`);
    formula(c + "30", `${c}29*${c}10`);
    formula(c + "36", `SUM(${c}128:${c}130)`);
    formula(c + "43", `SUM(${c}134:${c}137)`);
    formula(c + "56", `SUM(${c}141:${c}152)`);
    formula(
      c + "60",
      `${c}56+${c}43+${c}36+${c}30*(1+$C$67/100)+${c}27*(1+$C$66/100)+${c}24*(1+$C$65/100)+${c}21`,
    );
    formula(c + "109", `${c}13*${c}10`);
    formula(c + "113", `IF(${c}17,60*${c}10/(${c}17*${c}16),0)`);
    for (const [costRow, inputRow] of [
      [128, 32],
      [129, 33],
      [130, 34],
      [141, 45],
      [142, 46],
      [143, 47],
      [144, 48],
      [145, 49],
      [146, 50],
      [147, 51],
      [149, 53],
      [150, 54],
    ]) {
      formula(c + costRow, `$B$${inputRow}*${c}${inputRow}*${c}$10`);
    }
    formula(c + "134", `$B$38*${c}38*${c}39*${c}10`);
    formula(c + "136", `$B$40*${c}40*${c}41*${c}10`);
  }
  for (const row of [19, 20, 21, 24, 27, 30, 36, 43, 56, 58, 113])
    formula("S" + row, `SUM(C${row}:R${row})`);
  formula("S109", "SUM(C109:R109)/1000");
  formula("S13", "S109");
  formula("S17", "S113");
  for (const [costRow, inputRow] of [
    [128, 32],
    [129, 33],
    [130, 34],
    [141, 45],
    [142, 46],
    [143, 47],
    [144, 48],
    [145, 49],
    [146, 50],
    [147, 51],
    [149, 53],
    [150, 54],
  ]) {
    formula(
      "S" + costRow,
      `SUM(${columns.map((c) => `${c}${inputRow}*${c}10`).join(",")})`,
    );
    formula("S" + inputRow, "S" + costRow);
  }
  for (const [costRow, inputRow, passes] of [
    [134, 38, 39],
    [136, 40, 41],
  ]) {
    formula(
      "S" + costRow,
      `SUM(${columns.map((c) => `${c}${inputRow}*${c}${passes}*${c}10`).join(",")})`,
    );
    formula("S" + inputRow, "S" + costRow);
  }
  formula("E4", "D69");
  formula("O4", "S63");
  formula("E63", "(S56+S43+S36+S20)*(1+C63/100)");
  for (const [row, total] of [
    [64, 19],
    [65, 24],
    [66, 27],
    [67, 30],
  ])
    formula("E" + row, `S${total}*(1+C${row}/100)`);
  formula(
    "S68",
    "IF(Q66,IF(R66,IF(S66,INT(S67/S66)*MAX(INT(Q67/Q66)*INT(R67/R66),INT(Q67/R66)*INT(R67/Q66)),0),0),0)",
  );
  formula("E68", "IF(S70,(1+C68/100)*(S69/(S70*S68)+3/S68),0)");
  formula("D69", "SUM(E63:E68)");
  formula("S62", "IF(S4,S58*1000/S4,0)");
  formula("S63", "D69+S62");
  formula("J63", "S17");
  formula("J64", "SUM(S32:S34)");
  formula("J65", "SUM(S38:S41)");
  formula("J66", "SUM(S45:S54)");
  formula("J67", "SUM(J63:J66)");
  return { name: "Cost", template: true, cells };
}

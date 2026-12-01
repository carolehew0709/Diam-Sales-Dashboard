import type { QuoteLine } from "./quotation-workbook";

export async function buildQuotationWorkbook(
  lines: { line: QuoteLine; cost: number; unit: number; cents: number }[],
  options: {
    title: string; headers: string[]; markup: number; markupLabel: string; currency: string; totalLabel: string;
    additionalChargeLabel?: string; remarkLabel?: string;
  },
) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(options.title);
  sheet.views = [{ state: "frozen", ySplit: 3 }];
  sheet.addRow([options.markupLabel, options.markup / 100, options.currency]);
  sheet.getCell("B1").numFmt = "0.00%";
  sheet.addRow([]);
  const hasAdditionalCharge = lines.some(({ line }) => Number(line.additionalCharge ?? 0) !== 0);
  const hasRemark = lines.some(({ line }) => !!line.remark);
  const headers = [...options.headers];
  const widths = [32, 44, 20, 28, 12, 19, 19, 22];
  if (hasAdditionalCharge) {
    headers.push(options.additionalChargeLabel ?? "Additional quoted amount per unit");
    widths.push(23);
  }
  if (hasRemark) {
    headers.push(options.remarkLabel ?? "Remark");
    widths.push(26);
  }
  const header = sheet.addRow(headers);
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  header.height = 30;
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF26241F" } };
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  const money = `"${options.currency} "#,##0.00`;
  for (const { line, cost, unit, cents } of lines) {
    const values: (string | number | null)[] = [line.item, line.description || null, null, line.size || null, Number(line.quantity), cost, null, null];
    if (hasAdditionalCharge) values.push(Number(line.additionalCharge ?? 0));
    if (hasRemark) values.push(line.remark || null);
    const row = sheet.addRow(values);
    const r = row.number;
    const descriptionLines = line.description.split("\n").reduce((count, text) => count + Math.max(1, Math.ceil(text.length / 41)), 0);
    row.height = Math.max(line.picture ? 70 : 32, descriptionLines * 15 + 8);
    row.alignment = { vertical: "middle", wrapText: true };
    sheet.getCell(`G${r}`).value = { formula: `ROUND(F${r}*(1+$B$1)${hasAdditionalCharge ? `+I${r}` : ""},2)`, result: unit };
    sheet.getCell(`H${r}`).value = { formula: `ROUND(G${r}*E${r},2)`, result: cents / 100 };
    for (const column of ["F", "G", "H"]) sheet.getCell(column + r).numFmt = money;
    if (hasAdditionalCharge) sheet.getCell(`I${r}`).numFmt = `"${options.currency} "#,##0.000`;
    if (line.quantityUnit) sheet.getCell(`E${r}`).numFmt = `0"${line.quantityUnit.replace(/"/g, '""')}"`;
    if (line.picture) {
      const { data, width, height } = line.picture;
      const scale = Math.min(112 / width, 78 / height);
      const id = workbook.addImage({ base64: data, extension: "jpeg" });
      sheet.addImage(id, { tl: { col: 2.08, row: r - 0.94 }, ext: { width: width * scale, height: height * scale }, editAs: "oneCell" });
    }
  }
  const total = sheet.addRow([options.totalLabel]);
  total.font = { bold: true };
  const cell = total.getCell(8);
  cell.numFmt = money;
  cell.value = { formula: `SUM(H4:H${total.number - 1})`, result: lines.reduce((sum, row) => sum + row.cents, 0) / 100 };
  return workbook.xlsx.writeBuffer();
}

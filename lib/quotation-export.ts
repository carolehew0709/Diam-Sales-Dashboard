import type { Row } from "exceljs";
import type { QuotationPart, PartCategoryCode, QuotationPartDetail } from "./quotation-parts";
import type { QuoteLine } from "./quotation-workbook";
import { quotationTotal, type PricedFee } from "./quotation-fees";

function styleHeader(row: Row) {
  row.height = 30;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF26241F" } };
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
}

export async function buildQuotationWorkbook(
  lines: { line: QuoteLine; cost: number; unit: number; cents: number }[],
  options: {
    title: string; headers: string[]; markup: number | null; markupLabel: string; currency: string; totalLabel: string;
    additionalChargeLabel?: string; remarkLabel?: string; priceFactorLabel?: string;
    project?: string; version?: string; projectLabel?: string; versionLabel?: string;
    fees?: PricedFee[]; optionalLabel?: string; splitLabel?: string;
  },
) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(options.title);
  sheet.views = [{ state: "frozen", ySplit: 3 }];
  sheet.addRow([options.markupLabel, options.markup === null ? null : options.markup / 100, options.currency]);
  sheet.getCell("B1").numFmt = "0.00%";
  sheet.addRow(options.version ? [options.projectLabel, options.project || null, null, options.versionLabel, options.version] : []);
  const hasAdditionalCharge = lines.some(({ line }) => Number(line.additionalCharge ?? 0) !== 0);
  const hasRemark = lines.some(({ line }) => !!line.remark);
  const hasPriceFactor = lines.some(({ line }) => !!line.priceFactor?.trim());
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
  if (hasPriceFactor) {
    headers.push(options.priceFactorLabel ?? "Quote multiplier");
    widths.push(18);
  }
  const header = sheet.addRow(headers);
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  styleHeader(header);
  const priceFactorColumn = hasPriceFactor ? sheet.getColumn(headers.length).letter : null;
  const money = `"${options.currency} "#,##0.00`;
  for (const { line, cost, unit, cents } of lines) {
    const values: (string | number | null)[] = [line.item, line.description || null, null, line.size || null, Number(line.quantity), cost, null, null];
    if (hasAdditionalCharge) values.push(Number(line.additionalCharge ?? 0));
    if (hasRemark) values.push(line.remark || null);
    if (hasPriceFactor) values.push(line.priceFactor?.trim() ? Number(line.priceFactor) : null);
    const row = sheet.addRow(values);
    const r = row.number;
    const descriptionLines = line.description.split("\n").reduce((count, text) => count + Math.max(1, Math.ceil(text.length / 41)), 0);
    row.height = Math.max(line.picture ? 70 : 32, descriptionLines * 15 + 8);
    row.alignment = { vertical: "middle", wrapText: true };
    const priceFactorAddress = priceFactorColumn ? priceFactorColumn + r : null;
    const factor = priceFactorAddress ? `IF(${priceFactorAddress}="",1+$B$1,${priceFactorAddress})` : "(1+$B$1)";
    const unitPrice = `ROUND(F${r}*${factor}${hasAdditionalCharge ? `+I${r}` : ""},2)`;
    const lineAmount = `ROUND(G${r}*E${r},2)`;
    sheet.getCell(`G${r}`).value = {
      formula: priceFactorAddress ? `IF(AND(${priceFactorAddress}="",$B$1=""),"",${unitPrice})` : unitPrice,
      result: unit,
    };
    sheet.getCell(`H${r}`).value = {
      formula: priceFactorAddress ? `IF(G${r}="","",${lineAmount})` : lineAmount,
      result: cents / 100,
    };
    if (priceFactorAddress) sheet.getCell(priceFactorAddress).numFmt = "0.00####";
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
  function appendFee({ fee, unit, cents }: PricedFee) {
    const row = sheet.addRow([fee.name, fee.basis === "total" ? options.splitLabel : null, null, null, Number(fee.quantity)]);
    const index = row.number;
    const price = row.getCell(7);
    const amount = row.getCell(8);
    if (fee.basis === "total") {
      price.value = { formula: `IF(E${index}>0,H${index}/E${index},"")`, result: unit };
      amount.value = cents / 100;
      price.numFmt = money + "####";
    } else {
      price.value = unit;
      price.numFmt = money;
      amount.value = { formula: `ROUND(G${index},2)*E${index}`, result: cents / 100 };
    }
    amount.numFmt = money;
    row.height = Math.max(28, Math.ceil(fee.name.length / 27) * 16);
    row.alignment = { vertical: "middle", wrapText: true };
  }
  const fees = options.fees ?? [];
  fees.filter(({ fee }) => fee.included).forEach(appendFee);
  const total = sheet.addRow([options.totalLabel]);
  total.font = { bold: true };
  const cell = total.getCell(8);
  cell.numFmt = money;
  cell.value = { formula: `SUM(H4:H${total.number - 1})`, result: quotationTotal(lines, fees)! };
  const optional = fees.filter(({ fee }) => !fee.included);
  if (optional.length) {
    styleHeader(sheet.addRow([options.optionalLabel ?? "Options", null, null, null, headers[4], null, headers[6], headers[7]]));
    optional.forEach(appendFee);
  }
  return workbook.xlsx.writeBuffer();
}

export async function buildQuotationPartsWorkbook(
  lines: { line: QuoteLine; parts: QuotationPart[] }[],
  options: {
    title: string;
    headers: string[];
    unclassified: string;
    categoryLabel: (category: PartCategoryCode) => string;
    detailLabel: (detail: QuotationPartDetail) => string;
  },
) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(options.title, { views: [{ state: "frozen", ySplit: 1 }] });
  const widths = [12, 27, 27, 11, 44, 23, 28, 18, 19, 20, 27, 16, 18, 14, 16, 16, 27, 28];
  widths.slice(0, options.headers.length).forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  styleHeader(sheet.addRow(options.headers));
  for (const [index, { line, parts }] of lines.entries()) {
    for (const { sheet: sourceSheet, column, name, quantity, cost, classification, basis } of parts) {
      const row = sheet.addRow([
        index + 1, line.item || null, sourceSheet, column, name || null,
        classification?.category ?? null,
        classification ? options.categoryLabel(classification.category) : options.unclassified,
        classification?.detail ?? null,
        classification?.detail ? options.detailLabel(classification.detail) : null,
        quantity, cost,
        ...(basis ? [basis.originalQuantity, basis.reference, basis.count, basis.usage, basis.coefficient, basis.subtotal, basis.adjusted] : []),
      ]);
      row.alignment = { vertical: "middle", wrapText: true };
      row.getCell(11).numFmt = '#,##0.00####';
      if (basis) {
        row.getCell(17).numFmt = row.getCell(18).numFmt = '#,##0.00####';
      }
    }
  }
  sheet.autoFilter = `A1:${sheet.getColumn(options.headers.length).letter}${sheet.rowCount}`;
  return workbook.xlsx.writeBuffer();
}

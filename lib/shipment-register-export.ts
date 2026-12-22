import { registrationOwner } from "./logistics-registration";
import { entities } from "./entities";
import { translate, type Locale } from "./i18n";
import {
  destinationTaxDetailColumns,
  shipmentCostKeys,
  shipmentDimensions,
  shipmentGroupMetrics,
  shipmentExportFeeColumns,
  shipmentExportFeeKeys,
  sumShipmentValues,
  shipmentRegisterFieldLabel,
  shipmentRegisterFields,
  type ShipmentRegisterKind,
  shipmentStatistics,
  type ShipmentRecord,
} from "./shipment-register";

function excelNumber(value: string) {
  return value.replace(/[^0-9]/g, "").replace(/^0+/, "").length <= 15
    ? Number(value)
    : value;
}

export async function shipmentRegisterWorkbook(
  records: readonly ShipmentRecord[],
  locale: Locale,
  register: ShipmentRegisterKind = "international",
) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "DIAM";
  const shipmentFields = shipmentRegisterFields(register);
  const exportRegister = register === "international";
  const details = book.addWorksheet(translate(locale, exportRegister ? "shipment.register" : "shipment.courier.register"), {
    views: [{ state: "frozen", xSplit: 2, ySplit: 1 }],
  });
  const hasSources = records.some(({ source }) => source);
  const header = details.addRow([
    translate(locale, "common.entity"),
    ...shipmentFields.map(([column]) =>
      translate(locale, shipmentRegisterFieldLabel(register, column)),
    ),
    ...(exportRegister ? [translate(locale, "shipment.originCountry")] : []),
    ...(hasSources ? [translate(locale, "shipment.importSource"), translate(locale, "shipment.importSourceValues")] : []),
    translate(locale, "logistics.inputSource"),
    translate(locale, "logistics.registrationStatus"),
    ...(exportRegister ? shipmentExportFeeKeys.map((key) => translate(locale, `shipment.calculated.${key}`)) : []),
  ]);
  header.height = 32;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF292A24" },
    };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  details.columns.forEach((column, index) => {
    column.width = index === 0 ? 12 : 23;
  });
  details.autoFilter = {
    from: "A1",
    to: header.getCell(header.cellCount).address,
  };
  const fieldIndices = new Map(shipmentFields.map(([column], index) => [column, index + 2]));
  for (const record of records) {
    const row = details.addRow([
      entities.find((entity) => entity.id === record.entityId)?.code ??
        record.entityId,
      ...shipmentFields.map(([column, , kind]) => {
        if (column === "K") return record.ways.join(" / ");
        const value = record.values[column];
        if (value === undefined) return null;
        if (kind === "number") return excelNumber(value);
        if (kind === "date") return new Date(value + "T00:00:00Z");
        return value;
      }),
      ...(exportRegister ? [record.originCountry ?? null] : []),
      ...(hasSources ? [
        record.source ? `${record.source.file} / ${record.source.sheet} / ${record.source.row}` : null,
        record.source ? Object.entries(record.source.evidence).map(([column, value]) => `${column} = ${value}`).join("\n") : null,
      ] : []),
      record.registration ? registrationOwner(record.registration) : record.source?.file ?? null,
      translate(locale, `logistics.status.${record.registration?.status ?? (record.source ? "imported" : "unattributed")}`),
    ]);
    if (!exportRegister) continue;
    const firstTotal = header.cellCount - shipmentExportFeeKeys.length + 1;
    const reference = (column: (typeof shipmentFields)[number][0]) => row.getCell(fieldIndices.get(column)!).address;
    const taxTotal = row.getCell(firstTotal + shipmentExportFeeKeys.indexOf("taxUsd")).address;
    const dutyAndVat = destinationTaxDetailColumns.map(reference).join(",");
    for (const [offset, key] of shipmentExportFeeKeys.entries()) {
      const fields = shipmentExportFeeColumns[key];
      const result = sumShipmentValues([record], fields);
      const cell = row.getCell(firstTotal + offset);
      const references = fields.map((column) => key === "totalUsd" && column === "BJ" ? taxTotal : reference(column)).join(",");
      const saved = result === null ? "" : excelNumber(result);
      const inputs = key === "taxUsd" || key === "totalUsd" ? [...fields, ...destinationTaxDetailColumns] : fields;
      const textInputs = inputs.some((column) => {
        const value = record.values[column];
        return value !== undefined && typeof excelNumber(value) === "string";
      });
      const subtotal = `IF(COUNT(${references})=0,"",SUM(${references}))`;
      const formula = key === "taxUsd" ? `IF(COUNT(${dutyAndVat})>0,SUM(${dutyAndVat}),${subtotal})` : subtotal;
      cell.value = textInputs ? saved : { formula, result: saved };
      cell.numFmt = "#,##0.00########";
    }
  }
  shipmentFields.forEach(([, , kind], index) => {
    if (kind === "date") details.getColumn(index + 2).numFmt = "yyyy-mm-dd";
    if (kind === "number")
      details.getColumn(index + 2).numFmt = "#,##0.#########";
  });
  const summary = book.addWorksheet(translate(locale, "shipment.summary"), {
    views: [{ showGridLines: false }],
  });
  summary.columns = [{ width: 40 }, { width: 20 }];
  const stats = shipmentStatistics(records, register);
  const metricKeys = ["count", "pieces", "volume", ...shipmentCostKeys(register)] as const;
  for (const key of metricKeys) {
    const value = stats[key];
    summary.addRow([
      translate(locale, `shipment.${key}`),
      typeof value === "string" ? excelNumber(value) : value,
    ]);
  }
  if (stats.exportTotals) {
    for (const key of ["totalRmb", "totalUsd"] as const) {
      const total = stats.exportTotals[key];
      summary.addRow([translate(locale, `shipment.calculated.${key}`), total === null ? null : excelNumber(total)]);
    }
  }
  if (stats.exportGroups) {
    summary.addRow([translate(locale, "shipment.field.AE"), stats.chargeableWeight === null ? null : excelNumber(stats.chargeableWeight)]);
    shipmentGroupMetrics.forEach((_, index) => { summary.getColumn(index + 3).width = 25; });
    for (const [key, label] of shipmentDimensions) {
      summary.addRow([]);
      summary.addRow([
        translate(locale, label), translate(locale, "shipment.count"),
        ...shipmentGroupMetrics.map(([, field]) => translate(locale, field)),
      ]).font = { bold: true };
      for (const group of stats.exportGroups[key]) {
        const row = summary.addRow([
          group.name || translate(locale, "shipment.unspecified"), group.count,
          ...shipmentGroupMetrics.map(([metric]) => group[metric] === null ? null : excelNumber(group[metric])),
        ]);
        shipmentGroupMetrics.forEach((_, index) => { row.getCell(index + 3).numFmt = "#,##0.00"; });
      }
      if (key === "ways") {
        const note = summary.addRow([translate(locale, "shipment.modeNote")]);
        summary.mergeCells(note.number, 1, note.number, 6);
      }
    }
  } else {
    summary.addRow([]);
    summary.addRow([translate(locale, "shipment.field.K")]).font = { bold: true };
    summary.addRows(stats.ways);
    summary.addRow([]);
    summary.addRow([translate(locale, shipmentRegisterFieldLabel(register, "M"))]).font = { bold: true };
    summary.addRows(stats.destinations);
  }
  return book.xlsx.writeBuffer();
}

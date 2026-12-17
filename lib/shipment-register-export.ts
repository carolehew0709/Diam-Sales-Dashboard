import { registrationOwner } from "./logistics-registration";
import { entities } from "./entities";
import { translate, type Locale } from "./i18n";
import {
  shipmentCostKeys,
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
  for (const record of records) {
    details.addRow([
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
  summary.addRow([]);
  summary.addRow([translate(locale, "shipment.field.K")]).font = { bold: true };
  summary.addRows(stats.ways);
  summary.addRow([]);
  summary.addRow([translate(locale, shipmentRegisterFieldLabel(register, "M"))]).font = { bold: true };
  summary.addRows(stats.destinations);
  return book.xlsx.writeBuffer();
}

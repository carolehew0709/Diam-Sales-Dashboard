import assert from "node:assert/strict";
import test from "node:test";
import XLSX from "xlsx";
import { analyzeShipmentRegister } from "../lib/shipment-register-import";
import { publishShipmentRegister } from "../lib/shipment-register-service";
import { shipmentStatistics } from "../lib/shipment-register";
import type { Store, User } from "../lib/types";

function exportFixture() {
  const sheet = XLSX.utils.aoa_to_sheet([]);
  const put = (address: string, value: string | number) =>
    XLSX.utils.sheet_add_aoa(sheet, [[value]], { origin: address });
  for (const [address, value] of Object.entries({
    A4: "Date", E4: "Invoice NO.", I4: "JOB NO.", AR4: "Duty (RMB)", AW4: "Debit Note (USD)",
    BJ4: "Destination HS code", BK4: "Duty", BL4: "TVA",
  })) put(address, value);
  for (const row of [5, 6, 7]) {
    for (const [column, value] of Object.entries({
      E: "00041", I: row === 7 ? "JOB-B" : "JOB-A", K: "BY AIR--TRCUK", M: "USA", P: "ATD 5/17",
      AI: 100.25, AR: 5, AS: 10.25, AW: "USD-001", AX: 125.10, BD: 25.5,
      BJ: "8410100000", BK: 8, BL: 11.25,
    })) put(column + row, value);
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "DDC2026发票登记-汇总");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("international intake maps costs by header, preserves source evidence, and keeps different shipments sharing one invoice", () => {
  const batch = analyzeShipmentRegister("fixture.xlsx", exportFixture());
  assert.equal(batch.duplicates, 1);
  assert.equal(batch.rows.length, 2);
  const [first, second] = batch.rows;
  assert.equal(first.values.E, "00041");
  assert.equal(second.values.E, "00041");
  assert.equal(first.values.A, undefined);
  assert.equal(first.values.AR, "10.25");
  assert.equal(first.values.AU, "5");
  assert.equal(first.values.AV, "USD-001");
  assert.equal(first.values.BI, undefined);
  assert.equal(first.values.BJ, "19.25");
  assert.equal(first.source.evidence.BJ, "8410100000");
  assert.equal(first.source.evidence.P, "ATD 5/17");
  assert.deepEqual(first.ways, ["BY AIR", "BY TRUCK"]);
});

test("international publication respects DDC publish scope and exact source row history", () => {
  const batch = analyzeShipmentRegister("fixture.xlsx", exportFixture());
  const state = { audit: [], shipmentRegister: [] } as unknown as Store;
  const actor: User = {
    id: "ddc-admin", name: "Test", email: "test@example.test", role: "region_admin",
    region: "APAC", crossRegionView: false,
    permissions: { ddc: ["edit", "view"] },
    access: { modules: ["logistics-statistics"], export: false },
  };
  assert.throws(() => publishShipmentRegister(state, { ...actor, role: "editor" }, batch), { status: 403 });
  assert.equal(publishShipmentRegister(state, actor, batch).added, 2);
  assert.equal(publishShipmentRegister(state, actor, batch).alreadyPresent, 2);
  assert.equal(state.audit.length, 1);
  const stats = shipmentStatistics(state.shipmentRegister ?? []);
  assert.equal(stats.localFreight, "221");
  assert.equal(stats.internationalFreight, "250.2");
  assert.equal(stats.destinationFreight, "51");
  assert.equal(stats.localTax, "10");
  assert.equal(stats.destinationTax, "38.5");
});

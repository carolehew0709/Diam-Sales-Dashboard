import assert from "node:assert/strict";
import test from "node:test";
import { read, utils } from "xlsx";
import { logisticsOverview } from "../lib/logistics-overview";
import { isReported, registrationStage } from "../lib/logistics-registration";
import { saveShipment, shipmentHistoryPage } from "../lib/shipment-register-service";
import { shipmentRegisterWorkbook } from "../lib/shipment-register-export";
import { saveDomesticFreight } from "../lib/domestic-freight-service";
import type { Store, User } from "../lib/types";

const operator: User = {
  id: "operator", name: "Operator", email: "op@example.test", role: "editor", region: "APAC",
  crossRegionView: false, permissions: { ddc: ["view", "edit"] },
  access: { modules: ["logistics-statistics"], export: true },
};
const manager: User = { ...operator, id: "manager", role: "superadmin" };
const other: User = { ...operator, id: "other" };
const state = () => ({ users: [operator, manager, other], audit: [], shipmentRegister: [] }) as unknown as Store;
const input = { entityId: "ddc", values: { A: "2026-06-01", E: "01", AI: "12.50", AW: "0.025", AA: "8" }, ways: ["BY AIR", "BY TRUCK"] };
const history = (s: Store, u: User, stage = "") => shipmentHistoryPage(s, u, new URLSearchParams({ stage }));
const overall = (s: Store, u = operator) => logisticsOverview(s, u).periods[0];

test("only an approved version enters reports, including export summaries and all pages", async () => {
  const s = state();
  const draft = saveShipment(s, operator, { ...input, registration: { status: "approved" } });
  const key = { id: draft.id, entityId: draft.entityId };
  assert.equal(history(s, manager).detailCount, 0);
  assert.equal(history(s, operator).detailCount, 1);
  assert.equal(history(s, operator).statistics.count, 0);
  assert.equal(overall(s).tasks[0].stage, "draft");
  assert.throws(() => saveShipment(s, manager, { ...key, version: 1, action: "approve" }), { status: 403 });
  const pending = saveShipment(s, operator, { ...input, ...key, version: 1, intent: "submit" });
  assert.equal(pending.registration?.status, "submitted");
  assert.equal(history(s, manager, "submitted").records[0].id, draft.id);
  assert.equal(history(s, other).detailCount, 0);
  assert.equal(history(s, manager).statistics.volume, null);
  assert.equal(overall(s, manager).total.count, 0);
  assert.throws(() => saveShipment(s, operator, { ...input, ...key, version: 2 }), { status: 403 });
  assert.throws(() => saveShipment(s, operator, { ...key, version: 2, action: "approve" }), { status: 403 });
  const book = read(await shipmentRegisterWorkbook([pending], "en"));
  assert.equal(book.Sheets[book.SheetNames[1]].B1.v, 0);
  assert.equal(utils.sheet_to_json(book.Sheets[book.SheetNames[0]]).length, 1);
  const returned = saveShipment(s, manager, { ...key, version: 2, action: "return", note: "Check fees" });
  assert.equal(returned.registration?.returnNote, "Check fees");
  assert.throws(() => saveShipment(s, other, { ...input, ...key, version: 3 }), { status: 403 });
  saveShipment(s, operator, { ...input, ...key, version: 3, intent: "submit" });
  assert.throws(() => saveShipment(s, manager, { ...key, version: 2, action: "approve" }), { status: 409 });
  const approved = saveShipment(s, manager, { ...input, ...key, values: { ...input.values, AI: "14.90" }, version: 4, intent: "approve" });
  assert.equal(approved.registration?.reviewedBy, manager.id);
  assert.equal(approved.registration?.ownerId, operator.id);
  assert.equal(history(s, other).statistics.exportTotals?.totalRmb, "14.9");
  assert.equal(overall(s).total.usd, "0.025");
  assert.equal(overall(s).tasks.length, 0);
  assert.throws(() => saveShipment(s, operator, { ...input, ...key, version: 5 }), { status: 403 });
  const modified = saveShipment(s, manager, { ...input, ...key, version: 5 });
  assert.equal(isReported(modified), false);
  assert.equal(history(s, manager).statistics.count, 0);
  saveShipment(s, manager, { ...key, version: 6, action: "approve" });
  assert.equal(history(s, manager, "submitted").detailCount, 0);
  assert.equal(history(s, manager, "submitted").statistics.count, 1);
  assert.equal(s.audit.filter((event) => event.action === "shipment.approve").length, 2);
});

test("overview separates currencies, years, scopes, published sources and pending manual entries", () => {
  const s = state();
  const r = saveShipment(s, operator, { ...input, intent: "submit" });
  r.registration!.status = "confirmed";
  assert.equal(registrationStage(r), "submitted");
  assert.equal(isReported(r), false);
  const source = { file: "example", sheet: "1", row: 5, fingerprint: "a", sha256: "a", evidence: {} };
  const row = { ...r, source, registration: undefined };
  s.shipmentRegister!.push(
    { ...row, id: "1", values: { AI: "1.25", AW: "4.20", AE: "1.5" } },
    { ...row, id: "2", register: "international-courier", values: { A: "2026-01-01", AK: "0.20", AE: "0" } },
    { ...row, id: "3", register: "domestic-courier", values: { A: "2025-01-01", AL: "0.10" } },
    { ...row, id: "4", entityId: "ddi", values: { A: "2024-09-01", AW: "9999" } },
  );
  const body = { id: "6bb576d4-3ad2-4d8c-8c99-9bb7619a4867", year: 2026, version: 0,
    date: "", job: "007", origin: "", destination: "", category: "installation", amount: "25.10", cubic: 3.127 };
  const pending = saveDomesticFreight(s, operator, { ...body, intent: "submit" });
  assert.equal(overall(s).total.count, 3);
  assert.equal(overall(s).domestic.rmb, "0.1");
  assert.throws(() => saveDomesticFreight(s, operator, { ...body, version: 1, intent: "approve" }), { status: 403 });
  const result = saveDomesticFreight(s, manager, { ...body, version: pending.version, amount: "28.30", intent: "approve" });
  assert.equal(result.registration?.ownerId, operator.id);
  const data = logisticsOverview(s, operator);
  assert.equal(data.undated, 1);
  assert.deepEqual(data.periods.map((p) => p.year), ["", "2026", "2025"]);
  assert.equal(data.periods[1].total.rmb, "28.5");
  assert.equal(data.periods[1].total.usd, null);
  assert.equal(data.periods[0].total.rmb, "29.85");
  assert.equal(data.periods[0].total.usd, "4.2");
  assert.equal(data.periods[0].domestic.volume, "3.127");
  assert.equal(data.periods[0].international.weight, "1.5");
  const india = overall(s, { ...operator, permissions: { ddi: ["view"] } });
  assert.equal(india.total.rmb, null);
  assert.equal(india.total.usd, "9999");
  assert.equal(india.sections.some((item) => item.scope === "domestic"), false);
  assert.throws(() => logisticsOverview(s, { ...operator, access: undefined }), { status: 403 });
});

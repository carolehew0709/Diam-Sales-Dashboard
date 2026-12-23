import { strict as assert } from "node:assert";
import { test } from "node:test";
import { read } from "xlsx";
import {
  filterShipments,
  emptyShipmentFilters,
  normalizeShipmentWays,
  portsForCountry,
  shipmentFields,
  shipmentRegisterFields,
  shipmentPorts,
  shipmentStatistics,
  shipmentNumberFormatter,
  shipmentTerms,
} from "../lib/shipment-register";
import {
  requireShipmentAccess,
  saveShipment,
  shipmentExportScope,
  shipmentHistoryPage,
  shipmentWorkspace,
} from "../lib/shipment-register-service";
import { shipmentRegisterWorkbook } from "../lib/shipment-register-export";
import type { Store, User } from "../lib/types";

const editor: User = {
  id: "logistics",
  name: "Logistics QA",
  email: "qa@example.test",
  role: "editor",
  region: "APAC",
  crossRegionView: false,
  permissions: { ddc: ["view", "edit"] },
  access: { modules: ["logistics-statistics"], export: true },
};
function state(): Store {
  return {
    audit: [],
    users: [],
    batches: [],
    lines: [],
    snapshots: [],
    revision: 1,
    version: 1,
  };
}
const values = {
  A: "2026-12-04",
  E: "0000125",
  J: "CRF",
  M: "France",
  N: "Le Havre",
  AA: "0.123456789",
  X: "10",
  AI: "1.20",
  AU: "0",
  AW: "0.03",
  BC: "71.99",
  BJ: "3.5",
  BK: "999",
  BL: "500",
  R: "IGNORE",
};
const entry = { entityId: "ddc", values, ways: "BY AIR-- TRCUK" };

test("uses the final options and country-specific ports", () => {
  assert.equal(shipmentFields.length, 64);
  assert.equal(shipmentTerms.length, 11);
  assert.equal((shipmentTerms as readonly string[]).includes("CRF"), false);
  assert.equal(Object.keys(shipmentPorts).length, 91);
  assert.equal(Object.values(shipmentPorts).flat().length, 387);
  assert.deepEqual(portsForCountry("France"), [
    "Le Havre",
    "Marseille-Fos",
    "Dunkirk",
    "Nantes-Saint-Nazaire",
    "Bordeaux",
  ]);
  assert.deepEqual(portsForCountry("constructor"), []);
  assert.deepEqual(portsForCountry("Hong Kong (China)"), ["Hong Kong (China)"]);
  assert.deepEqual(normalizeShipmentWays("BY AIR--TRUCK"), [
    "BY AIR",
    "BY TRUCK",
  ]);
  assert.deepEqual(normalizeShipmentWays(["BY TRUCK", "BY AIR", "BY TRUCK"]), [
    "BY AIR",
    "BY TRUCK",
  ]);
  assert.equal(normalizeShipmentWays(["BY RAIL"]), null);
});

test("saves scoped registrations, rejects stale updates and counts each shipment once", () => {
  const store = state();
  const saved = saveShipment(store, editor, entry);
  assert.deepEqual(saved.ways, ["BY AIR", "BY TRUCK"]);
  assert.equal(saved.values.J, undefined);
  assert.equal(saved.values.E, "0000125");
  assert.equal(saved.values.R, undefined);
  assert.throws(
    () => saveShipment(store, editor, { ...entry, entityId: "ddi" }),
    { status: 403 },
  );
  assert.throws(
    () => saveShipment(store, editor, { ...entry, id: saved.id, version: 0 }),
    { status: 409 },
  );
  assert.throws(
    () =>
      saveShipment(store, editor, {
        ...entry,
        values: { ...values, A: "2026-02-30" },
      }),
    { status: 400 },
  );
  const next = saveShipment(store, editor, {
    ...entry,
    id: saved.id,
    version: 1,
    values: { ...values, J: "CFR" },
  });
  assert.equal(next.version, 2);
  assert.equal(next.values.J, "CFR");
  assert.equal(shipmentWorkspace(store, editor).records.length, 1);
  const scopedOut: User = { ...editor, permissions: { ddi: ["view", "edit"] } };
  assert.deepEqual(shipmentWorkspace(store, scopedOut).records, []);
  const viewer: User = {
    ...editor,
    role: "viewer",
    permissions: { ddc: ["view"] },
  };
  assert.equal(shipmentWorkspace(store, viewer).records.length, 1);
  assert.throws(() => saveShipment(store, viewer, entry), { status: 403 });
  assert.throws(
    () =>
      requireShipmentAccess({
        ...editor,
        access: { modules: ["freight-quotation"], export: true },
      }),
    { status: 403 },
  );
  assert.equal(store.audit.length, 2);

  assert.equal(shipmentStatistics(store.shipmentRegister!).count, 0);
  const totals = shipmentStatistics([{ ...next, registration: { ...next.registration!, status: "approved" } }]);
  assert.equal(totals.count, 1);
  assert.deepEqual(totals.ways, [
    ["BY AIR", 1],
    ["BY SEA", 0],
    ["BY TRUCK", 1],
  ]);
  assert.equal(totals.volume, "0.123456789");
  assert.equal(totals.localFreight, "1.2");
  assert.equal(totals.localTax, "0");
  assert.equal(totals.internationalFreight, "0.03");
  assert.equal(totals.destinationFreight, "71.99");
  assert.equal(shipmentStatistics([]).volume, null);
  assert.equal(shipmentStatistics([]).chargeableWeight, null);
  assert.equal(
    filterShipments([saved], { ...emptyShipmentFilters, way: "BY TRUCK" })
      .length,
    1,
  );
  assert.deepEqual(
    shipmentExportScope(store, editor, new URLSearchParams({ way: "BY SEA" })),
    [],
  );
});

test("confirmed shipments can be edited or returned by a supervisor, then edited by the original account", () => {
  const store = state();
  const manager: User = { ...editor, id: "manager", role: "region_admin" };
  const colleague: User = { ...editor, id: "colleague" };
  const draft = saveShipment(store, editor, entry);
  assert.equal(draft.registration?.ownerId, editor.id);
  const update = { ...entry, id: draft.id, version: draft.version };
  assert.throws(() => saveShipment(store, colleague, update), { status: 403 });
  assert.throws(() => saveShipment(store, colleague, { ...update, action: "confirm" }), { status: 403 });
  const confirmed = saveShipment(store, editor, { ...update, action: "confirm" });
  assert.equal(confirmed.registration?.status, "submitted");
  assert.throws(() => saveShipment(store, editor, { ...update, version: confirmed.version }), { status: 403 });
  assert.throws(() => saveShipment(store, editor, { ...update, version: confirmed.version, action: "return" }), { status: 403 });
  const edited = saveShipment(store, manager, { ...update, version: confirmed.version });
  assert.equal(edited.registration?.status, "submitted");
  assert.equal(edited.registration?.ownerId, editor.id);
  const returned = saveShipment(store, manager, { ...update, version: edited.version, action: "return" });
  assert.equal(returned.registration?.status, "returned");
  assert.equal(saveShipment(store, editor, { ...update, version: returned.version }).registration?.status, "returned");
});

test("logistics display rounds exact decimals only after aggregation", () => {
  for (const locale of ["zh-CN", "en"]) {
    const format = shipmentNumberFormatter(locale);
    assert.equal(format("139779.206"), "139,779.21");
    assert.equal(format("174345.195"), "174,345.20");
    assert.equal(format("999999999999999.125"), "999,999,999,999,999.13");
    assert.equal(format("-0.003"), "0.00");
    assert.equal(format("0"), "0.00");
    assert.equal(format(null), "—");
    assert.equal(format(""), "—");
    assert.equal(format("pending"), "pending");
  }
});

test("history pages keep full filtered totals and cannot widen entity access", () => {
  const store = state();
  store.shipmentRegister = Array.from({ length: 77 }, (_, index) => ({
    id: String(index).padStart(3, "0"),
    entityId: index === 76 ? "ddi" : "ddc",
    ways: ["BY AIR"],
    registration: { ownerId: editor.id, ownerName: editor.name, status: "approved" },
    updatedAt: "2026-12-01T00:00:00Z",
    version: 1,
    values: {
      A: "2026-11-24", E: String(index), H: index < 55 || index === 76 ? "Target" : "Other",
      X: "100", AA: "0.1", AE: index === 0 ? undefined : "0.125",
    },
  }));
  const query = new URLSearchParams({ from: "2026-11-01", way: "BY AIR", search: "target" });
  const first = shipmentHistoryPage(store, editor, query);
  assert.equal(first.records.length, 50);
  assert.equal(first.pageCount, 2);
  assert.equal(first.statistics.count, 55);
  assert.equal(first.statistics.volume, "5.5");
  assert.equal(first.statistics.chargeableWeight, "6.75");
  assert.equal(first.statistics.pieces, "5500");
  assert.equal(first.statistics.exportGroups?.ways[0].count, 55);
  assert.equal(first.statistics.exportGroups?.ways[0].chargeableWeight, "6.75");
  query.set("page", "99");
  const second = shipmentHistoryPage(store, editor, query);
  assert.equal(second.page, 2);
  assert.deepEqual(second.records.map(({ id }) => id), ["050", "051", "052", "053", "054"]);
  assert.deepEqual(second.statistics, first.statistics);
  assert.equal(shipmentExportScope(store, editor, query).length, 55);
  query.set("entity", "ddi");
  assert.deepEqual(shipmentHistoryPage(store, editor, query).records, []);
});

test("loading port uses an optional origin country while legacy text remains editable", () => {
  const store = state();
  const old = saveShipment(store, editor, {
    ...entry,
    values: { ...values, L: "SHANGHAI" },
  });
  assert.equal(old.originCountry, undefined);
  assert.equal(old.values.L, "SHANGHAI");
  const withCountry = saveShipment(store, editor, {
    ...entry,
    id: old.id,
    version: old.version,
    originCountry: "china",
    values: old.values,
  });
  assert.equal(withCountry.originCountry, "China");
  assert.equal(withCountry.values.L, "Shanghai");
  assert.equal(
    filterShipments([withCountry], { ...emptyShipmentFilters, search: "China" })
      .length,
    1,
  );
  const manual = saveShipment(store, editor, {
    ...entry,
    id: withCountry.id,
    version: withCountry.version,
    values: { ...withCountry.values, L: "Pudong Airport" },
  });
  assert.equal(manual.originCountry, "China");
  assert.equal(manual.values.L, "Pudong Airport");
  assert.throws(
    () => saveShipment(store, editor, { ...entry, originCountry: "unlisted" }),
    { status: 400 },
  );
});

test("courier registers keep their own fields, currency statistics, and record scopes", async () => {
  const store = state();
  const route = { A: "2026-12-04", L: "Suzhou", M: "Shanghai", Q: "000987", AE: "0" };
  const local = saveShipment(store, editor, {
    ...entry, values: { ...route, AH: "000123", AI: "100.10", AJ: "6", AK: "6.01", AL: "106.11", BM: "999" },
  }, "domestic-courier");
  const intl = saveShipment(store, editor, {
    ...entry, values: { ...route, M: "Osaka", AH: "000789", AI: "80", AJ: "9.1", AK: "89.1", AL: "999" },
  }, "international-courier");
  assert.equal(local.values.E, undefined);
  assert.equal(local.values.Q, "000987");
  assert.equal(intl.values.M, "Osaka");
  assert.equal(intl.values.AL, undefined);
  assert.throws(() => saveShipment(store, editor, {
    ...entry, id: local.id, version: local.version, action: "confirm",
  }, "international-courier"), { status: 404 });
  assert.throws(() => saveShipment(store, editor, {
    ...entry, values: { ...route, AJ: "105" },
  }, "domestic-courier"), { status: 400 });
  assert.equal(shipmentWorkspace(store, editor).records.length, 0);
  for (const [register, record, tax, total, lastColumn] of [
    ["domestic-courier", local, "6.01", "106.11", "AL"],
    ["international-courier", intl, "9.1", "89.1", "AK"],
  ] as const) {
    const query = new URLSearchParams({ register, search: "000987" });
    assert.equal(shipmentHistoryPage(store, editor, query).statistics.count, 0);
    const pending = saveShipment(store, editor, { entityId: "ddc", id: record.id, version: 1, action: "submit" }, register);
    saveShipment(store, { ...editor, id: "manager", role: "superadmin" }, {
      entityId: "ddc", id: pending.id, version: pending.version, action: "approve",
    }, register);
    const page = shipmentHistoryPage(store, editor, query);
    assert.deepEqual(page.records.map(({ id }) => id), [record.id]);
    assert.equal(page.statistics.chargeableWeight, "0");
    assert.equal(page.statistics.courierTax, tax);
    assert.equal(page.statistics.courierTotal, total);
    assert.equal(page.statistics.localFreight, null);
    const groups = page.statistics.exportGroups;
    const expected = { count: 1, chargeableWeight: "0", volume: null, totalRmb: total, totalUsd: null };
    assert.deepEqual(groups.destinations, [{ name: record.values.M, ...expected }]);
    assert.deepEqual(groups.terms, [{ name: "", ...expected }]);
    assert.deepEqual(groups.ways, [{ name: "BY AIR", ...expected }, { name: "BY TRUCK", ...expected }]);
    assert.equal(shipmentRegisterFields(register).at(-1)?.[0], lastColumn);
    assert.equal(shipmentRegisterFields(register).some(([column]) => String(column) === "R"), false);
    const bytes = await shipmentRegisterWorkbook(shipmentExportScope(store, editor, query), "zh-CN", register);
    const workbook = read(bytes);
    const details = workbook.Sheets[workbook.SheetNames[0]];
    const table = (await import("xlsx")).utils.sheet_to_json<(string | number)[]>(details, { header: 1 });
    const summary = (await import("xlsx")).utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[1]], { header: 1, defval: null });
    for (const label of ["出运方式", "到达城市", "贸易方式"]) {
      assert.deepEqual(summary.find(([key]) => key === label), [label, "出运票数", "体积（m³）", "计费重量（kg）", "总金额（RMB）"]);
    }
    for (const key of ["BY TRUCK", "BY AIR", record.values.M, "未填写"])
      assert.deepEqual(summary.find(([k]) => k === key), [key, 1, null, 0, Number(total)]);
    assert(table[0].includes("总金额（RMB）"));
    assert(table[0].includes("录入来源"));
    assert(table[1].includes("000987"));
    assert.equal(table[0].includes("增值税税率（%）"), register === "domestic-courier");
  }
});

test("courier breakdowns follow filtered records across pages and use only the billed amount", () => {
  for (const register of ["domestic-courier", "international-courier"] as const) {
    const store = state();
    const amounts = register === "domestic-courier" ? { AK: "999", AL: "0.125" } : { AK: "0.125" };
    for (let i = 0; i < 53; i++) {
      saveShipment(store, editor, {
        ...entry, ways: [], values: {
          A: "2026-08-01", Q: String(i), J: i === 0 ? "DAP" : "", M: i === 52 ? "Tokyo" : "Shanghai",
          AA: i === 1 ? "0.009" : "", AE: "0.1", AI: "345", F: "456", ...amounts,
        },
      }, register);
    }
    for (const record of store.shipmentRegister!) record.registration!.status = "approved";
    const page = shipmentHistoryPage(store, editor, new URLSearchParams({ register, search: "Shanghai", page: "2" }));
    assert.equal(page.records.length, 2);
    const groups = page.statistics.exportGroups;
    const aggregate = { count: 52, volume: "0.009", chargeableWeight: "5.2", totalRmb: "6.5", totalUsd: null };
    assert.deepEqual(groups.ways, [{ name: "", ...aggregate }]);
    assert.deepEqual(groups.destinations, [{ name: "Shanghai", ...aggregate }]);
    assert.deepEqual(groups.terms.map(({ name, count }) => [name, count]), [["DAP", 1], ["", 51]]);
    assert.equal(page.statistics.courierTotal, "6.5");
  }
});

test("international groups retain precision, original currencies, unknowns and multimodal participation", () => {
  const saved = saveShipment(state(), editor, entry);
  saved.registration!.status = "approved";
  const stats = shipmentStatistics([
    { ...saved, values: { ...saved.values, J: "DAP", AE: "0", F: "990000" } },
    { ...saved, ways: ["BY AIR"], values: { J: "DAP", M: "France", AA: "0.000000001", AE: "1.25", AU: "-0.20", AW: "1.48" } },
    { ...saved, ways: [], values: { J: "FOB", AE: "0" } },
  ]);
  const groups = stats.exportGroups!;
  assert.deepEqual(stats.exportTotals, { totalRmb: "1", totalUsd: "77" });
  const expected = { count: 2, volume: "0.12345679", chargeableWeight: "1.25", totalRmb: "1", totalUsd: "77" };
  assert.deepEqual(groups.terms[0], { name: "DAP", ...expected });
  assert.deepEqual(groups.destinations[0], { name: "France", ...expected });
  assert.deepEqual(groups.ways[0], { name: "BY AIR", ...expected });
  assert.deepEqual(groups.ways[2], { name: "BY TRUCK", count: 1, volume: "0.123456789",
    chargeableWeight: "0", totalRmb: "1.2", totalUsd: "75.52" });
  assert.equal(groups.ways[3].name, "");
  assert.equal(groups.terms[1].totalRmb, null);
  assert.equal(groups.terms[1].volume, null);
  assert.equal(groups.destinations[1].name, "");
});

test("Excel preserves identifiers, both selected ways, date cells, exact values and blank fields", async () => {
  const store = state();
  const record = saveShipment(store, editor, {
    ...entry,
    originCountry: "China",
    values: { ...values, L: "Shanghai", AF: "=SOURCE" },
  });
  record.registration!.status = "approved";
  const bytes = await shipmentRegisterWorkbook([record], "zh-CN");
  const book = read(bytes, { cellDates: true });
  assert.equal(book.SheetNames.length, 2);
  const sheet = book.Sheets[book.SheetNames[0]];
  assert.equal(sheet.B2.t, "d");
  assert.equal(sheet.F2.v, "0000125");
  assert.equal(sheet.K2, undefined);
  assert.equal(sheet.L2.v, "BY AIR / BY TRUCK");
  assert.equal(sheet.AB2.v, 0.123456789);
  assert.equal(sheet.AG2.v, "=SOURCE");
  assert.equal(sheet.AG2.f, undefined);
  assert.equal(sheet.M2.v, "Shanghai");
  assert.equal(sheet.BP1.v, "起运国家／地区");
  assert.equal(sheet.BP2.v, "China");
  const headers = (await import("xlsx")).utils.sheet_to_json<string[]>(sheet, { header: 1 })[0];
  const totalUsd = (await import("xlsx")).utils.encode_cell({ r: 1, c: headers.indexOf("总计（USD）") });
  assert.match(sheet[totalUsd].f, /SUM\(/);
  assert.equal(sheet[totalUsd].v, 75.52);
  const groups = (await import("xlsx")).utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[1]], { header: 1, defval: null });
  for (const label of ["BY AIR", "BY TRUCK", "France", "未填写"]) {
    assert.deepEqual(groups.find(([key]) => key === label), [label, 1, 0.123456789, null, 1.2, 75.52]);
  }
  assert.ok(groups.some(([name]) => name === "贸易方式"));
});

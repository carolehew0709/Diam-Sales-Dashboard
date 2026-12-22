import assert from "node:assert/strict";
import test from "node:test";
import XLSX from "xlsx";
import { domesticEntryMonth, domesticFreightMonth, domesticFreightTotal, domesticStatement, domesticSum } from "../lib/domestic-freight";
import { analyzeDomesticFreight } from "../lib/domestic-freight-import";
import { publishDomesticFreight, requireDomesticFreightAccess, saveDomesticFreight } from "../lib/domestic-freight-service";
import { canAccessDepartment } from "../lib/permissions";
import type { Store, User } from "../lib/types";

const file = "2026年 货拉拉明细--已对齐.xlsx";
const user: User = {
  id: "domestic-test",
  email: "fixture@example.test",
  name: "Logistics",
  role: "editor",
  region: "APAC",
  crossRegionView: false,
  permissions: { ddc: ["view", "edit"] },
  access: { modules: ["logistics-statistics"], export: false },
};

function fixture({ total = 120.37, missing = false } = {}) {
  const detail = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(detail, [["国内段\n(RMB)"]], { origin: "AH2" });
  XLSX.utils.sheet_add_aoa(detail, [["总金额"]], { origin: "AL3" });
  XLSX.utils.sheet_add_aoa(detail, [[undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, "00001"]], { origin: "A5" });
  XLSX.utils.sheet_add_aoa(detail, [[123.45], [-3.08], [0]], { origin: "AL5" });
  if (missing) delete detail.AL5;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, detail, "数据源");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ["MONTH", "求和项:实付金额"], ["Jan", total], ["总计", total],
  ]), "Summary");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[500_000]]), "Old copy");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("aligned detail keeps cent precision, adjustments, zero, blank dates and source rows", () => {
  const source = analyzeDomesticFreight(file, fixture(), 2026, "lalamove");
  assert.equal(domesticFreightTotal(source), 12037);
  assert.deepEqual(source.rows.map((row) => [row.sourceRow, row.cents]), [[5, 12345], [6, -308], [7, 0]]);
  assert.equal(source.rows[0].job, "00001");
  assert.equal(source.rows[0].date, "");
  assert.equal(domesticFreightMonth(source, 1), 12037);
  assert.equal(domesticFreightMonth(source, 12), undefined);
});

test("an inconsistent summary neither overrides the annual details nor creates monthly amounts", () => {
  const source = analyzeDomesticFreight(file, fixture({ total: 100 }), 2026, "lalamove");
  assert.equal(domesticFreightTotal(source), 12037);
  assert.equal(source.summary.totalCents, 10000);
  assert.equal(domesticFreightMonth(source, 1), undefined);
  assert.throws(() => analyzeDomesticFreight(file, fixture({ missing: true }), 2026, "lalamove"), /detail without an amount/);
});

test("domestic freight uses the Logistics Statistics module and is restricted to internal DDC readers", () => {
  assert.equal(canAccessDepartment(user, "logistics"), true);
  assert.doesNotThrow(() => requireDomesticFreightAccess(user));
  for (const account of [
    { ...user, access: undefined },
    { ...user, access: { modules: ["freight-quotation" as const], export: true } },
    { ...user, permissions: { ddi: ["view", "edit"] } } as User,
    { ...user, disabled: true },
    { ...user, systemIdentity: "apac-health" as const },
  ]) {
    assert.throws(() => requireDomesticFreightAccess(account), { status: 403 });
  }
});

test("manual domestic entries validate cents, use DDC edit permissions and keep a versioned audit trail", () => {
  const sheet = analyzeDomesticFreight(file, fixture(), 2026, "lalamove");
  const state = { audit: [], domesticFreight: [{ ...sheet, publishedAt: "", publishedBy: "" }] } as unknown as Store;
  const input = {
    id: "827f6aa7-8a63-401e-874f-494a4db2ecf1",
    version: 0,
    category: "lalamove",
    year: 2026,
    date: "",
    job: "0000027",
    origin: "Shenzhen",
    destination: "Guangzhou",
    amount: "-12.30",
  };
  const viewer: User = { ...user, role: "viewer", permissions: { ddc: ["view"] } };
  assert.throws(() => saveDomesticFreight(state, viewer, input), { status: 403 });
  assert.throws(() => saveDomesticFreight(state, user, { ...input, amount: "1.001" }), { status: 400 });
  assert.throws(() => saveDomesticFreight(state, user, { ...input, date: "2026-02-30" }), { status: 400 });
  const created = saveDomesticFreight(state, user, input);
  assert.equal(created.cents, -1230);
  assert.equal(created.job, "0000027");
  assert.deepEqual(saveDomesticFreight(state, user, input), created);
  assert.equal(state.audit.length, 1);
  assert.throws(() => saveDomesticFreight(state, user, { ...input, amount: "7" }), { status: 409 });
  assert.equal(saveDomesticFreight(state, user, { ...input, version: 1, amount: "0" }).cents, 0);
  assert.equal(state.domesticFreightEntries?.length, 1);
  assert.equal(domesticFreightTotal(state.domesticFreight![0]), 12037);
});

test("domestic confirmations enforce owner and supervisor permissions", () => {
  const state = { audit: [], users: [user] } as unknown as Store;
  const input = {
    id: "a247d052-08cc-4881-93fb-8a05110659fd", version: 0, category: "kye", year: 2026,
    date: "", job: "007", origin: "", destination: "", amount: "27.10",
  };
  const entry = saveDomesticFreight(state, user, input);
  assert.equal(entry.registration?.ownerId, user.id);
  const confirm = { id: entry.id, version: entry.version, action: "confirm" };
  assert.throws(() => saveDomesticFreight(state, { ...user, id: "other" }, confirm), { status: 403 });
  const confirmed = saveDomesticFreight(state, user, confirm);
  assert.throws(() => saveDomesticFreight(state, user, { ...input, version: confirmed.version }), { status: 403 });
  const upper: User = { ...user, id: "upper", role: "region_admin" };
  const edited = saveDomesticFreight(state, upper, { ...input, version: confirmed.version, amount: "36.00" });
  assert.equal(edited.registration?.ownerId, user.id);
  const returned = saveDomesticFreight(state, upper, { id: edited.id, version: edited.version, action: "return" });
  const corrected = saveDomesticFreight(state, user, { ...input, version: returned.version, amount: "32.00" });
  assert.equal(corrected.registration?.status, "returned");
  assert.equal(corrected.cents, 3200);
});

test("publishing requires publish access and replaces only the same category and year", () => {
  const source = analyzeDomesticFreight(file, fixture(), 2026, "lalamove");
  const state = { audit: [] } as unknown as Store;
  assert.throws(() => publishDomesticFreight(state, user, [source]), { status: 403 });
  const admin: User = { ...user, role: "region_admin" };
  assert.equal(publishDomesticFreight(state, admin, [source])[0].changed, true);
  assert.equal(publishDomesticFreight(state, admin, [source])[0].changed, false);
  const nextYear = { ...source, year: 2027 };
  const replacement = analyzeDomesticFreight(file, fixture({ total: 100 }), 2026, "lalamove");
  publishDomesticFreight(state, admin, [nextYear, replacement]);
  assert.equal(state.audit.length, 3);
  assert.equal(state.domesticFreight?.length, 2);
  assert.equal(state.domesticFreight?.find((item) => item.year === 2026)?.sha256, replacement.sha256);
  assert.equal(state.domesticFreight?.find((item) => item.year === 2027)?.sha256, nextYear.sha256);
});

test("aligned AA and AE are scoped by carrier and billing months reconcile even with parking", () => {
  function sample(installation: boolean) {
    const book = XLSX.utils.book_new();
    const detail = XLSX.utils.aoa_to_sheet([]);
    for (const [address, value] of Object.entries({
      AH2: "国内段 (RMB)", AL3: "总金额", AA2: "Cubic", AE2: "Chargeable weight (KGS)",
      AA5: 2.34567, AE5: 3.78, AE6: 0, AL5: installation ? 110 : 100, AL6: -10, A5: "2025-12-20",
    })) XLSX.utils.sheet_add_aoa(detail, [[value]], { origin: address });
    XLSX.utils.book_append_sheet(book, detail, installation ? "26年汇总" : "Total");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["MONTH", "笔数", "应付金额", "总运费", "停车费"], ["Jan", 1, 100, 100, 10],
      ["Feb", 1, -10, -10, 0], ["总计", 2, 90, 90, 10],
    ]), "Summary");
    for (const [i, value] of [100, -10].entries()) {
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
        [installation ? "总运费" : "应付金额", "停车费"], [value, i ? 0 : 10],
      ]), installation ? `26年${i + 1}月` : String(i + 1));
    }
    return analyzeDomesticFreight(installation ? "2026年 国内安装运输已对齐.xlsx" : "2026年 跨越已对齐.xlsx",
      XLSX.write(book, { type: "buffer", bookType: "xlsx" }), 2026, installation ? "installation" : "kye");
  }
  const a = sample(true), b = sample(false);
  assert.deepEqual(a.rows.map((r) => [r.cubic, r.chargeableWeight, r.statementMonth]),
    [[2.34567, undefined, 1], [undefined, undefined, 2]]);
  assert.deepEqual(b.rows.map((r) => [r.cubic, r.chargeableWeight, r.statementMonth]),
    [[undefined, 3.78, 1], [undefined, 0, 2]]);
  assert.equal(domesticFreightTotal(a), 10000);
  assert.deepEqual(domesticStatement([a, b], 1), { month: 1, amounts: [10000, undefined, 10000], total: 20000 });
  assert.equal(domesticStatement([a, b], 2).total, -2000);
  assert.equal(domesticStatement([a, b], 3).total, undefined);
  assert.equal(domesticSum([0, undefined]), 0);
});

test("Lalamove statement boundaries must be unique and same-file enrichment preserves evidence", () => {
  function split(first: number) {
    const book = XLSX.read(fixture());
    book.Sheets.Summary = XLSX.utils.aoa_to_sheet([
      ["MONTH", "实付金额"], ["Jan", first], ["Feb", 120.37 - first], ["总计", 120.37],
    ]);
    return analyzeDomesticFreight(file, XLSX.write(book, { type: "buffer", bookType: "xlsx" }), 2026, "lalamove");
  }
  const source = split(123.45);
  assert.deepEqual(source.rows.map((r) => r.statementMonth), [1, 2, 2]);
  assert.equal(split(120.37).rows.some((r) => r.statementMonth), false);
  const old = structuredClone(source);
  for (const row of old.rows) delete row.statementMonth;
  const state = { audit: [] } as unknown as Store;
  const admin: User = { ...user, role: "region_admin" };
  publishDomesticFreight(state, admin, [old]);
  assert.equal(publishDomesticFreight(state, admin, [source])[0].changed, true);
  assert.equal(publishDomesticFreight(state, admin, [source])[0].changed, false);
  assert.equal(state.audit.length, 2);
  source.rows[0].cents++;
  assert.throws(() => publishDomesticFreight(state, admin, [source]), /detail changed/);
});

test("manual measurements are optional, category-specific and respect the reporting year", () => {
  const input = {
    id: "827f6aa7-8a63-401e-874f-494a4db2ecf1", version: 0, category: "installation", year: 2026,
    date: "2026-11-09", job: "07", origin: "", destination: "", amount: "1.10", cubic: 1.2345, chargeableWeight: 50,
  };
  const state = { audit: [], users: [user] } as unknown as Store;
  assert.throws(() => saveDomesticFreight(state, user, { ...input, cubic: -1 }), { status: 400 });
  const entry = saveDomesticFreight(state, user, input);
  assert.equal(entry.cubic, 1.2345);
  assert.equal(entry.chargeableWeight, undefined);
  assert.equal(domesticEntryMonth(entry), 11);
  assert.equal(domesticEntryMonth({ ...entry, date: "2025-11-01" }), undefined);
  assert.equal(domesticEntryMonth({ ...entry, date: "" }), undefined);
});

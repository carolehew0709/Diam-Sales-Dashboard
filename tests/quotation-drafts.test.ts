import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getCategoryRules, saveCategoryRules } from "../lib/quotation-category-storage";
import { getQuotationDraft, listQuotationDrafts, saveQuotationDraft } from "../lib/quotation-draft-storage";
import { filterQuotations, isQuotationDraftState, nextQuotationVersion, quotationIdentity, type QuotationDraftState } from "../lib/quotation-drafts";

test("version labels roll over and the list searches new and legacy quotation metadata", () => {
  assert.equal(nextQuotationVersion("Z", []), "AA");
  assert.equal(nextQuotationVersion("AA", ["AB", "AC"]), "AD");
  assert.equal(nextQuotationVersion("ZZ", []), "AAA");
  const title = "20261225C ABC26DHK015--Shop";
  const identity = quotationIdentity(title, { fileName: "Source.xlsx" });
  assert.deepEqual(identity, { version: "C", project: "ABC26DHK015" });
  const item = { ...identity, title, id: randomUUID(), revision: 1, updatedAt: new Date().toISOString() };
  assert.deepEqual(filterQuotations([item], "abc26dhk015 shop", "C"), [item]);
  assert.deepEqual(filterQuotations([item], "Shop", "B"), []);
  assert.deepEqual(filterQuotations([{ ...item, title: "Legacy", project: "" }], "Legacy", ""), [{ ...item, title: "Legacy", project: "" }]);
});

test("quotation drafts preserve workbook and edits with account and revision isolation", async (t) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "diam-quotation-test-"));
  const previous = { DATABASE_URL: process.env.DATABASE_URL, VERCEL: process.env.VERCEL, DIAM_DATA_PATH: process.env.DIAM_DATA_PATH };
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  process.env.DIAM_DATA_PATH = path.join(folder, "state.json");
  t.after(async () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (path.dirname(folder) === path.resolve(os.tmpdir()) && path.basename(folder).startsWith("diam-quotation-test-")) {
      await fs.rm(folder, { recursive: true, force: true });
    }
  });

  // The dictionary is shared but does not change either user's draft list.
  const rules = [{ category: "custom:Foam" as const, keywords: ["蜂窝泡棉"] }];
  const attempts = await Promise.all(["first-owner", "second-owner"].map(owner => saveCategoryRules(owner, 0, rules)));
  assert.equal(attempts.filter(Boolean).length, 1);
  assert.deepEqual(await getCategoryRules(), { revision: 1, rules });
  assert.equal(await saveCategoryRules("first-owner", 0, []), null);
  assert.deepEqual(await listQuotationDrafts("first-owner"), []);

  const state: QuotationDraftState = {
    fileName: "Costing.xlsx", markup: "5", currency: "EUR", exchange: "",
    lines: [{
      tiers: [1, 2, 3], cover: { sheet: "Quote", row: 6 }, id: 1, sheet: " Primary ", source: "D69", costUnits: "1",
      item: "Display", description: "", size: "", picture: null, quantity: "2", inputs: {}, priceFactor: "1.2",
      additionalSources: [{ sheet: "Packing", source: "X4", costUnits: "2" }],
    }],
    classifications: [[" Primary ", { C: { category: "stainless-steel" }, D: null, E: { category: "custom:Foam" } }]],
    edits: [[" Primary ", { standards: { B32: "0.3" }, inputs: { C7: "Stainless steel clip" } }]],
  };
  assert.equal(isQuotationDraftState(state), true);
  assert.equal(isQuotationDraftState({ ...state, lines: [{ ...state.lines[0], tiers: [1,-1] }] }), false);
  assert.equal(isQuotationDraftState({ ...state, classifications: [[" Primary ", { C: { category: "wood", detail: "imported" } }]] }), false);
  const id = randomUUID();
  const original = Buffer.from("PK draft fixture");
  const initial = { id, title: "Display", revision: 0, state, workbook: original };
  const first = await saveQuotationDraft("first-owner", initial);
  assert.equal(first?.revision, 1);
  assert.deepEqual(await listQuotationDrafts("second-owner"), []);
  assert.equal(await getQuotationDraft("second-owner", id), null);
  assert.equal(await saveQuotationDraft("second-owner", { id, title: "Conflict", revision: 1, state }), null);
  const changes = { id, title: "Updated display", revision: 1, state: { ...state, markup: "8" } };
  const updates = await Promise.all([saveQuotationDraft("first-owner", changes), saveQuotationDraft("first-owner", changes)]);
  assert.equal(updates.filter(Boolean).length, 1);
  const saved = await getQuotationDraft("first-owner", id);
  assert.equal(saved?.revision, 2);
  assert.equal(saved?.workbook, original.toString("base64"));
  assert.deepEqual(saved?.state, changes.state);
  assert.deepEqual((await listQuotationDrafts("first-owner")).map(({ id: draftId }) => draftId), [id]);
  const version = {
    ...state, seriesId: id, version: "AA", project: "DEMO",
    fees: [{ name: "Packing", basis: "total" as const, quantity: "3", amount: "50", included: true }],
    lines: [{ ...state.lines[0], usage: "4", coefficient: "1.3" }],
  };
  assert.equal(isQuotationDraftState(version), true);
  assert.equal(isQuotationDraftState({ ...version, fees: [{ ...version.fees[0], included: "yes" }] }), false);
  assert.equal(isQuotationDraftState({ ...version, version: "A-1" }), false);
  const copies = await Promise.all([1, 2].map(() =>
    saveQuotationDraft("first-owner", { ...initial, id: randomUUID(), state: version })));
  assert.equal(copies.filter(Boolean).length, 1);
  const summary = copies.find(Boolean)!;
  assert.equal(summary.version, "AA");
  assert.equal(summary.project, "DEMO");
  assert.equal((await getQuotationDraft("first-owner", summary.id))?.workbook, original.toString("base64"));
  assert.deepEqual((await getQuotationDraft("first-owner", id))?.state, changes.state);
});

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getQuotationDraft, listQuotationDrafts, saveQuotationDraft } from "../lib/quotation-draft-storage";
import { isQuotationDraftState, type QuotationDraftState } from "../lib/quotation-drafts";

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

  const state: QuotationDraftState = {
    fileName: "Costing.xlsx", markup: "5", currency: "EUR", exchange: "",
    lines: [{
      id: 1, sheet: " Primary ", source: "D69", costUnits: "1",
      item: "Display", description: "", size: "", picture: null, quantity: "2", inputs: {}, priceFactor: "1.2",
      additionalSources: [{ sheet: "Packing", source: "X4", costUnits: "2" }],
    }],
    classifications: [[" Primary ", { C: { category: "stainless-steel" }, D: null }]],
    edits: [[" Primary ", { standards: { B32: "0.3" }, inputs: { C7: "Stainless steel clip" } }]],
  };
  assert.equal(isQuotationDraftState(state), true);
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
});

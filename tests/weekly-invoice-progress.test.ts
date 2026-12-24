import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFilters, invoiceProgress } from "../lib/dashboard";
import { verifyLoginPassword } from "../lib/auth";
import { passwordHash } from "../lib/storage";
import { splitPannyTeam } from "../lib/team-names";
import type { User, Store } from "../lib/types";
test("progress excludes pending, zero denominator and unauthorized scopes", () => {
  const total = { forecast: 100, approved: 5, pending: 50 };
  const state = {
    salesOperationsInvoiceFollowUp: {
      period: "2026-12",
      reportWeek: 1,
      source: { file: "test" },
      invoices: {
        source: {},
        total,
        rows: [{ team: "A", ...total, forecast: 0 }],
      },
    },
  } as unknown as Store;
  const user = {
    role: "viewer",
    region: "APAC",
    permissions: { dhk: ["view"], ddc: ["view"] },
    access: { modules: ["overview"], export: false },
  } as unknown as User;
  const result = invoiceProgress(state, user, defaultFilters);
  assert.equal(result?.total.rate, 0.05);
  assert.equal(result?.rows[0].rate, null);
  assert.equal(
    invoiceProgress(
      state,
      { ...user, permissions: { ddc: ["view"] } },
      defaultFilters,
    ),
    undefined,
  );
  assert.equal(
    invoiceProgress(
      state,
      { ...user, salesTeamPermissions: ["A"] },
      defaultFilters,
    ),
    undefined,
  );
  assert.equal(
    invoiceProgress(state, user, { ...defaultFilters, year: 2027 }),
    undefined,
  );
  assert.equal(splitPannyTeam("Elly team"), "Elly Team");
});
test("async login retains existing account hashes", async () => {
  const password = "synthetic-test-only";
  const hash = passwordHash(password);
  assert.equal(await verifyLoginPassword(password, hash), true);
  assert.equal(await verifyLoginPassword(password + "x", hash), false);
});

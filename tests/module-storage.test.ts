import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { reportQuery } from "../lib/report-reader";
import type { User } from "../lib/types";

const viewer: User = {
  id: "staff",
  name: "Test",
  email: "staff@example.test",
  crossRegionView: false,
  role: "viewer",
  region: "APAC",
  permissions: { ddc: ["view"] },
  access: { modules: ["engineering-dashboard", "ar-aging"], export: false },
  engineeringTeamPermissions: { fr: ["view"] },
};

test("module cutover, scoped updates, compatibility and rollback preserve data", async () => {
  const db = await PGlite.create();
  try {
    const state = {
      version: 2,
      revision: 1,
      users: [{ name: "Test" }],
      engineeringSnapshots: [{ teamId: "fr" }, { teamId: "d3" }],
      shipmentRegister: [{ id: 1 }],
      customField: { nested: null },
      extra: null,
      batches: [
        { status: "review", receivablesKind: "aging" },
        {
          status: "published",
          receivablesKind: "aging",
          receivables: [{ entityId: "ddc" }, { entityId: "dhk" }],
        },
        { status: "published", engineering: {} },
      ],
    };
    await db.exec(
      "CREATE TABLE diam_dashboard_state(id integer PRIMARY KEY, payload jsonb NOT NULL)",
    );
    await db.query("INSERT INTO diam_dashboard_state VALUES(1,$1)", [
      JSON.stringify(state),
    ]);
    const read = async () =>
      (
        await db.query<{ payload: unknown }>(
          "SELECT payload FROM diam_dashboard_state WHERE id=1",
        )
      ).rows[0].payload;
    const report = async (name: "engineering" | "aging", modular: boolean) => {
      const { text, values } = reportQuery(name, viewer, null, modular);
      if (modular)
        assert.doesNotMatch(text, /d\.payload|shipmentRegister|users/);
      const res = await db.query<{ body: string }>(text, values);
      return JSON.parse(res.rows[0].body);
    };
    const original = await report("aging", false);
    const migrate = await readFile("scripts/dashboard-modules.sql", "utf8");
    await db.exec(migrate);
    assert.deepEqual(await read(), state);
    assert.deepEqual(await report("aging", true), original);
    assert.deepEqual((await report("engineering", true)).engineeringSnapshots, [
      { teamId: "fr" },
    ]);
    const stamp = async () =>
      (
        await db.query(
          "SELECT field,xmin::text,ctid::text FROM diam_dashboard_modules WHERE field IN ('batches','shipmentRegister') ORDER BY field",
        )
      ).rows;
    const before = await stamp();
    const patch = {
      users: [{ name: "Changed" }],
      shipmentRegister: state.shipmentRegister,
    };
    await db.query(
      "SELECT diam_dashboard_apply(1,ARRAY['users','shipmentRegister','extra'],$1)",
      [JSON.stringify(patch)],
    );
    assert.deepEqual(await stamp(), before);
    await assert.rejects(
      db.query("SELECT diam_dashboard_apply(1,ARRAY['users'],$1)", [
        JSON.stringify(patch),
      ]),
      /Invalid dashboard patch/,
    );
    await db.exec(
      'BEGIN; SELECT payload FROM diam_dashboard_state WHERE id=1 FOR UPDATE; UPDATE diam_dashboard_state SET payload=payload || \'{"revision":2,"batches":[]}\'::jsonb; COMMIT;',
    );
    assert.deepEqual((await report("aging", true)).batches, []);
    const latest = { ...state, ...patch, revision: 2, batches: [] };
    Reflect.deleteProperty(latest, "extra");
    assert.deepEqual(await read(), latest);
    await db.exec(
      await readFile("scripts/dashboard-modules-rollback.sql", "utf8"),
    );
    assert.deepEqual(await read(), latest);
    assert.deepEqual(
      (
        await db.query<{ payload: unknown }>(
          "SELECT payload FROM diam_dashboard_backup_v1",
        )
      ).rows[0].payload,
      state,
    );
  } finally {
    await db.close();
  }
});

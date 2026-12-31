import { restoreRegistrationOwners, type RegistrationRecord } from "./logistics-registration";
import type { DomesticFreightData } from "./domestic-freight";
import { trackedUpdate, recentReceipts, type WriteReceipt } from "./write-receipt";
import { ensureGovernance } from "./governance";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { hasModules, moduleFrom, moduleValue } from "./module-storage";
import source from "@/data/apac-dashboard.json";
import { entities } from "./entities";
import { configuredIndiaEditor } from "./india-account";
import {
  hasPublishedEngineeringPhoto,
  type EngineeringTeamId,
} from "./engineering";
import type { Store, Snapshot, OrderBookLine, User } from "./types";
import { passwordHash } from "./passwords";
export { passwordHash } from "./passwords";
function initial(): Store {
  const seed = source as unknown as {
    meta?: { generatedAt?: string };
    snapshots: Snapshot[];
    lines: OrderBookLine[];
  };
  const password = process.env.DIAM_ADMIN_PASSWORD;
  const indiaEditor = configuredIndiaEditor(process.env);
  return {
    version: 2,
    revision: 1,
    dataUpdatedAt: seed.meta?.generatedAt,
    users: [
      ...(password
        ? [
            {
              id: "admin",
              name: "APAC Administrator",
              email: process.env.DIAM_ADMIN_EMAIL ?? "admin@diam.local",
              role: "superadmin",
              region: "APAC",
              crossRegionView: false,
              permissions: Object.fromEntries(
                entities.map((e) => [e.id, ["view", "edit"]]),
              ),
              passwordHash: passwordHash(password),
              sessionVersion: 1,
            },
          ]
        : []),
      ...(indiaEditor &&
      indiaEditor.email !==
        (process.env.DIAM_ADMIN_EMAIL ?? "admin@diam.local").toLowerCase()
        ? [indiaEditor]
        : []),
    ] as Store["users"],
    snapshots: seed.snapshots ?? [],
    lines: seed.lines ?? [],
    batches: [],
    audit: [],
  };
}
// Project only the fields a module needs. Listing the fields in SQL avoids
// serializing and transferring unrelated workbooks or registration archives.
const salesFields = [
  "snapshots", "lines", "audit", "teamActualData", "monthlySalesCloses",
  "monthlyTargets", "retainedTeamSource", "approvedTeamBudgets", "budgetVersions",
  "correctionVersions", "customerAnalyses", "receivables", "receivablesUpdatedAt",
] as const;
const projections = {
  sales: [...salesFields,"salesOperationsInvoiceFollowUp"],
  imports: [...salesFields, "engineeringSnapshots", "batches", "users"],
  engineering: ["engineeringSnapshots"],
  pipeline: ["pipelineSnapshots", "teamActualData"],
  operations: ["salesOperations", "salesOperationsWorkflow", "salesOperationsInvoiceFollowUp", "teamActualData", "receivables", "batches"],
  freight: ["freightQuotes"],
  admin: [],
  logisticsOverview: ["shipmentRegister", "domesticFreight", "domesticFreightEntries"],
  domestic: ["domesticFreightEntries"],
  shipment: ["shipmentRegister"],
  execution: ["salesOperations", "teamActualData"],
  followUp: ["salesOperationsInvoiceFollowUp"],
  operationsAnalysis: ["operationsAnalysis"],
} as const satisfies Record<string, readonly (keyof Store)[]>;
type Projection = keyof typeof projections;

type WriteScope = Exclude<Projection, "logisticsOverview" | "sales" | "engineering" | "operations">;
function writeFields(scope: WriteScope) {
  return [...new Set(["version", "revision", "dataUpdatedAt", ...projections[scope], "users", "audit", "writeReceipts"])] as (keyof Store)[];
}
function projectedStore(row: Record<string, unknown>) {
  return ensureGovernance(Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== null),
  ) as Store);
}
function selectState(scope?: Projection, lock = false, modular = false) {
  if (!scope) return "SELECT payload FROM diam_dashboard_state WHERE id=1";
  const fields = lock ? writeFields(scope as WriteScope) : ["version", "revision", "dataUpdatedAt", ...projections[scope]];
  if (modular) {
    return "SELECT f.* FROM " + moduleFrom(fields as (keyof Store)[], scope === "operations") +
      " WHERE d.id=1" + (lock ? " FOR UPDATE OF d" : "");
  }
  const columns = fields.map((key) => '"' + key + '" jsonb').join(", ");
  // Workflow AR cards use both current invoices and published aging history.
  // Avoid delivering unrelated Excel batches (including photos) to Node.
  const selection = scope === "operations" ? fields.map(key =>
    key === "batches"
      ? `jsonb_path_query_array(fields.batches, '$[*] ? (@.receivablesKind == "aging" && @.status == "published")') AS batches`
      : 'fields."' + key + '"'
  ).join(", ") : "fields.*";
  return "SELECT " + selection + " FROM diam_dashboard_state, " +
    "LATERAL jsonb_to_record(payload) AS fields(" + columns + ") WHERE id=1" + (lock ? " FOR UPDATE OF diam_dashboard_state" : "");
}

export interface StorageAdapter {
  read(scope?: Projection): Promise<Store>;
  readUsers(): Promise<User[]>;
  readShipmentRegister(): Promise<NonNullable<Store["shipmentRegister"]>>;
  readDomesticFreight(): Promise<DomesticFreightData>;
  hasEngineeringPhoto(
    teamId: EngineeringTeamId,
    rowId: string,
    photoId: string,
  ): Promise<boolean>;
  transaction<T>(update: (state: Store) => T | Promise<T>, scope?: WriteScope): Promise<T>;
}
const storageFile = () =>
  path.resolve(process.env.DIAM_DATA_PATH ?? ".local/dashboard-store.json");
let queue: Promise<unknown> = Promise.resolve();
async function fileRead() {
  try {
    return JSON.parse(await fs.readFile(storageFile(), "utf8")) as Store;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return initial();
  }
}
export const fileAdapter: StorageAdapter = {
  readShipmentRegister: async () => {
    await queue;
    const state = await fileRead();
    return restoreRegistrationOwners(state.shipmentRegister ?? [], state.audit, state.users, "shipment.create");
  },
  readDomesticFreight: async () => {
    await queue;
    const state = await fileRead();
    return {
      sources: state.domesticFreight ?? [],
      entries: restoreRegistrationOwners(state.domesticFreightEntries ?? [], state.audit, state.users, "domestic-freight.create"),
    };
  },
  readUsers: async () => {
    await queue;
    return (await fileRead()).users;
  },
  read: async () => {
    await queue;
    return ensureGovernance(await fileRead());
  },
  hasEngineeringPhoto: async (teamId, rowId, photoId) => {
    await queue;
    return hasPublishedEngineeringPhoto(
      (await fileRead()).engineeringSnapshots ?? [],
      teamId,
      rowId,
      photoId,
    );
  },
  transaction: async (update) => {
    if (process.env.VERCEL)
      throw new Error(
        "Persistent storage is not configured. Set DATABASE_URL before publishing or managing users.",
      );
    const task = queue.then(async () => {
      const file = storageFile();
      const state = ensureGovernance(await fileRead());
      const result = await trackedUpdate(state, update);
      await fs.mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
      await fs.writeFile(temp, JSON.stringify(state));
      await fs.rename(temp, file);
      return result;
    });
    queue = task.catch(() => {});
    return task;
  },
};
let pool: Pool | undefined;
let ready: Promise<unknown> | undefined;
// Authentication must not queue behind large reads or the write lock.
// Reuse account data only after PostgreSQL verifies the exact row version.
let authPool: Pool | undefined;
let accounts: { version: string; users: User[] } | undefined;
function createPool(max: number) {
  const db = new Pool({
    connectionString: process.env.DATABASE_URL, max,
    connectionTimeoutMillis: 12000, keepAlive: true, keepAliveInitialDelayMillis: 10000,
  });
  // pg removes a disconnected idle client. Let the next request reconnect.
  db.on("error", () => console.warn("Idle PostgreSQL connection closed"));
  return db;
}
export async function database() {
  pool ??= createPool(5);
  if (!ready)
    ready = pool.query(
      "CREATE TABLE IF NOT EXISTS diam_dashboard_state (id integer PRIMARY KEY, payload jsonb NOT NULL)",
    ).catch(error => {
      ready = undefined;
      throw error;
    });
  await ready;
  return pool;
}
async function sourceFor(db: Pool) {
  const modular = await hasModules(db);
  return {
    table: modular ? "diam_dashboard_heads d" : "diam_dashboard_state d",
    field: (key: keyof Store) => modular ? moduleValue(key) : `(d.payload -> '${key}')`,
  };
}

async function recoverPostgresRegistrationOwners<T extends RegistrationRecord>(records: T[], action: string) {
  if (records.every(({ registration, source }) => registration || source)) return records;
  const db = await database();
  const { table, field } = await sourceFor(db);
  const [audit, users] = await Promise.all([
    db.query<Pick<Store["audit"][number], "subject" | "actor" | "action">>(
      `SELECT item->>'subject' AS subject, item->>'actor' AS actor, item->>'action' AS action
       FROM ${table}, jsonb_array_elements(${field("audit")}) AS item
       WHERE id=1 AND item->>'action'=$1`,
      [action],
    ),
    postgresAdapter.readUsers(),
  ]);
  return restoreRegistrationOwners(records, audit.rows, users, action);
}

export const postgresAdapter: StorageAdapter = {
  readShipmentRegister: async () => {
    const db = await database();
    const { table, field } = await sourceFor(db);
    const result = await db.query<{ records: Store["shipmentRegister"] }>(
      `SELECT ${field("shipmentRegister")} AS records FROM ${table} WHERE id=1`,
    );
    return recoverPostgresRegistrationOwners(result.rows[0]?.records ?? [], "shipment.create");
  },
  readDomesticFreight: async () => {
    const db = await database();
    const { table, field } = await sourceFor(db);
    const result = await db.query<Partial<DomesticFreightData>>(
      `SELECT ${field("domesticFreight")} AS sources,
              ${field("domesticFreightEntries")} AS entries
       FROM ${table} WHERE id=1`,
    );
    const data = result.rows[0];
    return {
      sources: data?.sources ?? [],
      entries: await recoverPostgresRegistrationOwners(data?.entries ?? [], "domestic-freight.create"),
    };
  },
  readUsers: async () => {
    authPool ??= createPool(2);
    const cached = accounts;
    const { table, field } = await sourceFor(authPool);
    const result = await authPool.query<{ version: string; users: User[] | null }>(
      `SELECT d.xmin::text AS version, CASE WHEN d.xmin::text = $1 THEN NULL ELSE ${field("users")} END AS users FROM ${table} WHERE id=1`,
      [cached?.version ?? ""],
    ).catch(async (error) => {
      if (error.code !== "42P01") throw error;
      await database();
      return authPool!.query<{version:string;users:User[]|null}>("SELECT xmin::text AS version, payload -> 'users' AS users FROM diam_dashboard_state WHERE id=1");
    });
    const row = result.rows[0];
    if (!row) return initial().users;
    if (cached && cached.version === row.version) return structuredClone(cached.users);
    if (!row.users) throw new Error("Account data unavailable");
    accounts = { version: row.version, users: row.users };
    return structuredClone(row.users);
  },
  read: async (scope) => {
    const db = await database();
    const result = await db.query(selectState(scope, false, !!scope && await hasModules(db)));
    const row = result.rows[0];
    if (!row) return ensureGovernance(initial());
    if (!scope) return ensureGovernance(row.payload);
    return projectedStore(row);
  },
  hasEngineeringPhoto: async (teamId, rowId, photoId) => {
    const db = await database();
    // Match one active Team snapshot and one exact row without shipping the store to Node.
    const reference = [
      { teamId, rows: [{ id: rowId, photos: [{ id: photoId }] }] },
    ];
    const { table, field } = await sourceFor(db);
    const result = await db.query<{ present: boolean | null }>(
      `SELECT ${field("engineeringSnapshots")} @> $1::jsonb AS present FROM ${table} WHERE id=1`,
      [JSON.stringify(reference)],
    );
    return result.rows[0]?.present === true;
  },
  transaction: async (update, scope) => {
    const db = await database();
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(7312601)");
      const modular = await hasModules(client);
      const result = await client.query(
        scope ? selectState(scope, true, modular) : "SELECT payload FROM diam_dashboard_state WHERE id=1 FOR UPDATE",
      );
      const row = result.rows[0];
      const state = row && scope ? projectedStore(row) : ensureGovernance(row?.payload ?? initial());
      const value = await trackedUpdate(state, update);
      if (modular) {
        const fields = row && scope ? writeFields(scope) : null;
        const patch = fields ? Object.fromEntries(fields.map(key => [key, state[key]])) : state;
        await client.query("SELECT diam_dashboard_apply(1,$1::text[],$2::jsonb)", [fields, JSON.stringify(patch)]);
      } else if (row && scope) {
        // Replace exactly the selected top-level fields, preserving unrelated modules,
        // nested nulls, unknown fields and any changes committed before the lock.
        const fields = writeFields(scope);
        const patch = Object.fromEntries(fields.map(key => [key, state[key]]));
        await client.query(
          "UPDATE diam_dashboard_state SET payload=(payload - $1::text[]) || $2::jsonb WHERE id=1",
          [fields, JSON.stringify(patch)],
        );
      } else {
        await client.query(
          "INSERT INTO diam_dashboard_state(id,payload) VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload",
          [JSON.stringify(state)],
        );
      }
      await client.query("COMMIT");
      return value;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  },
};
export const storage: StorageAdapter = process.env.DATABASE_URL
  ? postgresAdapter
  : fileAdapter;
export const storageStatus = () => ({
  kind: process.env.DATABASE_URL
    ? "postgres"
    : process.env.VERCEL
      ? "unconfigured"
      : "local-file",
  writable: !!process.env.DATABASE_URL || !process.env.VERCEL,
});

export async function readOperationsAnalysis(): Promise<Store["operationsAnalysis"]> {
  if (!process.env.DATABASE_URL) return (await storage.read()).operationsAnalysis;
  const db = await database();
  const { table, field } = await sourceFor(db);
  const result = await db.query(
    `SELECT ${field("operationsAnalysis")} AS analysis FROM ${table} WHERE id=1`,
  );
  return result.rows[0]?.analysis;
}

export async function findReceipt(key: string) {
  let receipts: WriteReceipt[] | undefined;
  if (process.env.DATABASE_URL) {
    const db = await database();
    const { table, field } = await sourceFor(db);
    const result = await db.query<{ receipts: WriteReceipt[] }>(
      `SELECT ${field("writeReceipts")} AS receipts FROM ${table} WHERE id=1`,
    );
    receipts = result.rows[0]?.receipts ?? [];
  } else {
    // Atomic file replacement lets a status check safely see the last commit
    // even while a large import is being processed.
    receipts = (await fileRead()).writeReceipts;
  }
  return recentReceipts(receipts).find(item => item.key === key);
}

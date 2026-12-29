import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { database } from "./storage";
import type { CategoryRule } from "./quotation-parts";

type Config = { revision: number; rules: CategoryRule[] };
const defaults: Config = { revision: 0, rules: [] };
const filePath = () => path.join(
  path.dirname(path.resolve(process.env.DIAM_DATA_PATH ?? ".local/dashboard-store.json")), "quotation-categories.json",
);
let ready: Promise<unknown> | undefined;
async function categoryDatabase() {
  const db = await database();
  ready ??= db.query(`CREATE TABLE IF NOT EXISTS diam_quotation_categories (
    singleton boolean PRIMARY KEY CHECK(singleton), revision integer NOT NULL, rules jsonb NOT NULL,
    updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
  )`).catch(error => { ready = undefined; throw error; });
  await ready;
  return db;
}

export async function getCategoryRules(): Promise<Config> {
  if (process.env.DATABASE_URL) {
    const db = await categoryDatabase();
    const result = await db.query<Config>("SELECT revision,rules FROM diam_quotation_categories WHERE singleton");
    return result.rows[0] ?? defaults;
  }
  if (process.env.VERCEL) return defaults;
  try {
    const { revision, rules } = JSON.parse(await fs.readFile(filePath(), "utf8"));
    return { revision, rules };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return defaults;
    throw error;
  }
}

let pending: Promise<unknown> = Promise.resolve();
export async function saveCategoryRules(userId: string, revision: number, rules: CategoryRule[]) {
  if (process.env.DATABASE_URL) {
    const db = await categoryDatabase();
    const result = revision === 0
      ? await db.query<Config>(
        "INSERT INTO diam_quotation_categories (singleton,revision,rules,updated_by) VALUES(true,1,$1,$2) ON CONFLICT DO NOTHING RETURNING revision,rules",
        [JSON.stringify(rules), userId])
      : await db.query<Config>(
        "UPDATE diam_quotation_categories SET revision=revision+1,rules=$1,updated_by=$2,updated_at=now() WHERE singleton AND revision=$3 RETURNING revision,rules",
        [JSON.stringify(rules), userId, revision]);
    return result.rows[0] ?? null;
  }
  if (process.env.VERCEL) throw new Error("Persistent quotation storage is unavailable");
  const write = pending.catch(() => undefined).then(async () => {
    if ((await getCategoryRules()).revision !== revision) return null;
    const config = { revision: revision + 1, rules };
    const file = filePath();
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = file + "." + randomUUID() + ".tmp";
    await fs.writeFile(temp, JSON.stringify({ ...config, updatedBy: userId }), { mode: 0o600 });
    await fs.rename(temp, file);
    return config;
  });
  pending = write;
  return write;
}

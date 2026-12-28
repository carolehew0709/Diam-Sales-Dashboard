import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { quotationIdentity, type QuotationDraft, type QuotationDraftState, type QuotationDraftSummary } from "./quotation-drafts";
import { database } from "./storage";

type SavedDraft = QuotationDraftSummary & { state: QuotationDraftState; workbook: Buffer | null };
type DraftWrite = { id: string; title: string; revision: number; state: QuotationDraftState; workbook?: Buffer };

let ready: Promise<unknown> | undefined;
async function draftsDatabase() {
  const db = await database();
  ready ??= db.query(`
    CREATE TABLE IF NOT EXISTS diam_quotation_drafts (
      owner_id text NOT NULL,
      id uuid NOT NULL,
      title text NOT NULL,
      revision integer NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      state jsonb NOT NULL,
      workbook bytea,
      PRIMARY KEY (owner_id, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS diam_quote_series_version
      ON diam_quotation_drafts (owner_id, (state->>'seriesId'), (state->>'version'))
      WHERE state ? 'seriesId' AND state ? 'version'
  `).catch((error) => { ready = undefined; throw error; });
  await ready;
  return db;
}

const columns = `id, title, revision, updated_at AS "updatedAt",
  state->>'project' AS project, state->>'version' AS version,
  state->>'seriesId' AS "seriesId", state->>'fileName' AS "fileName"`;
const ownerFolder = (ownerId: string) => path.join(
  path.dirname(path.resolve(process.env.DIAM_DATA_PATH ?? ".local/dashboard-store.json")),
  "quotation-drafts", "account-" + encodeURIComponent(ownerId),
);
const draftsFile = (ownerId: string, id: string) => path.join(ownerFolder(ownerId), id + ".json");
const queue = new Map<string, Promise<unknown>>();

function summary(draft: QuotationDraftSummary & { state?: QuotationDraftState }): QuotationDraftSummary {
  const { id, title, revision, updatedAt } = draft;
  const { project, version, seriesId, fileName = "" } = draft.state ?? draft;
  return { id, title, revision, updatedAt, fileName, seriesId: seriesId ?? id,
    ...quotationIdentity(title, { project, version, fileName }) };
}

async function readLocal(ownerId: string, id: string): Promise<QuotationDraft | null> {
  try {
    return JSON.parse(await fs.readFile(draftsFile(ownerId, id), "utf8")) as QuotationDraft;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listQuotationDrafts(ownerId: string): Promise<QuotationDraftSummary[]> {
  if (process.env.DATABASE_URL) {
    const db = await draftsDatabase();
    const result = await db.query<QuotationDraftSummary>(
      `SELECT ${columns} FROM diam_quotation_drafts WHERE owner_id=$1 ORDER BY updated_at DESC, id`,
      [ownerId],
    );
    return result.rows.map(summary);
  }
  if (process.env.VERCEL) return [];
  let files: string[];
  try {
    files = await fs.readdir(ownerFolder(ownerId));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const drafts: QuotationDraftSummary[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const draft = await readLocal(ownerId, file.slice(0, -5));
    if (draft) drafts.push(summary(draft));
  }
  return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getQuotationDraft(ownerId: string, id: string): Promise<QuotationDraft | null> {
  if (process.env.DATABASE_URL) {
    const db = await draftsDatabase();
    const { rows: [draft] } = await db.query<SavedDraft>(
      `SELECT ${columns}, state, workbook FROM diam_quotation_drafts WHERE owner_id=$1 AND id=$2`,
      [ownerId, id],
    );
    return draft ? { ...draft, workbook: draft.workbook?.toString("base64") ?? null } : null;
  }
  return process.env.VERCEL ? null : readLocal(ownerId, id);
}

export async function saveQuotationDraft(ownerId: string, draft: DraftWrite): Promise<QuotationDraftSummary | null> {
  if (process.env.DATABASE_URL) {
    const db = await draftsDatabase();
    const params = [ownerId, draft.id, draft.title, JSON.stringify(draft.state), draft.workbook ?? null];
    const result = draft.revision === 0
      ? await db.query<QuotationDraftSummary>(
        `INSERT INTO diam_quotation_drafts (owner_id,id,title,revision,state,workbook)
         VALUES($1,$2,$3,1,$4,$5) ON CONFLICT DO NOTHING RETURNING ${columns}`, params,
      )
      : await db.query<QuotationDraftSummary>(
        `UPDATE diam_quotation_drafts SET title=$3, state=$4,
         workbook=COALESCE($5,workbook), revision=revision+1, updated_at=now()
         WHERE owner_id=$1 AND id=$2 AND revision=$6 RETURNING ${columns}`,
        [...params, draft.revision],
      );
    return result.rows[0] ? summary(result.rows[0]) : null;
  }
  if (process.env.VERCEL) throw new Error("Persistent quotation storage is unavailable");
  const destination = draftsFile(ownerId, draft.id);
  const pending = (queue.get(ownerId) ?? Promise.resolve()).catch(() => undefined).then(async () => {
    const previous = await readLocal(ownerId, draft.id);
    if ((previous?.revision ?? 0) !== draft.revision) return null;
    if (!previous && draft.state.seriesId && draft.state.seriesId !== draft.id) {
      const existing = await listQuotationDrafts(ownerId);
      if (existing.some((item) => item.seriesId === draft.state.seriesId && item.version === draft.state.version)) return null;
    }
    const next: QuotationDraft = {
      id: draft.id, title: draft.title, revision: draft.revision + 1, updatedAt: new Date().toISOString(),
      state: draft.state, workbook: draft.workbook?.toString("base64") ?? previous?.workbook ?? null,
    };
    await fs.mkdir(ownerFolder(ownerId), { recursive: true });
    const temp = destination + "." + randomUUID() + ".tmp";
    await fs.writeFile(temp, JSON.stringify(next), { mode: 0o600 });
    await fs.rename(temp, destination);
    return summary(next);
  });
  queue.set(ownerId, pending);
  try {
    return await pending;
  } finally {
    if (queue.get(ownerId) === pending) queue.delete(ownerId);
  }
}

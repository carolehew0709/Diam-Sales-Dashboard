import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Store } from "./types";

export type WriteReceipt = {
  key: string;
  at: number;
  batchId?: string;
  recordId?: string;
};
const context = new AsyncLocalStorage<{ key: string; batch: boolean }>();
const lifetime = 24 * 60 * 60 * 1000;

export class DuplicateWrite extends Error {}

// A receipt only proves a commit for this session and random operation ID.
// Never persist a cookie, a form payload, or a response (e.g. a one-time invite).
export function receiptKey(request: Request) {
  const id = request.headers.get("x-diam-write");
  if (!id || !/^[a-f0-9]{32}$/.test(id)) return;
  const guest = new URL(request.url).pathname.startsWith("/api/freight/guest/");
  const prefix = guest ? "diam_freight_guest=" : "diam_session=";
  const session = request.headers
    .get("cookie")
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(prefix));
  if (session && session.length > prefix.length)
    return createHash("sha256")
      .update(session)
      .update("\n")
      .update(id)
      .digest("hex");
}

export function withReceipt<T>(request: Request, action: () => T) {
  const key = receiptKey(request);
  return key
    ? context.run(
        {
          key,
          batch: new URL(request.url).pathname.startsWith("/api/import/"),
        },
        action,
      )
    : action();
}

export function recentReceipts(receipts: WriteReceipt[] = []) {
  return receipts.filter((r) => Date.now() - r.at < lifetime);
}

export async function trackedUpdate<T>(
  state: Store,
  update: (store: Store) => T | Promise<T>,
) {
  const operation = context.getStore();
  if (!operation) return update(state);
  const recent = recentReceipts(state.writeReceipts);
  if (recent.some((r) => r.key === operation.key)) throw new DuplicateWrite();
  const result = await update(state);
  const batchId =
    operation.batch &&
    result &&
    typeof result === "object" &&
    "id" in result &&
    typeof result.id === "string"
      ? result.id
      : undefined;
  // Record references only. Full results must be read again through the
  // requesting user's scoped endpoints (never store invitation codes).
  let recordId: string | undefined;
  if (!operation.batch && result && typeof result === "object") {
    for (const field of ["entry", "assignment", "record", "inquiry", "user"]) {
      const item = (result as Record<string, unknown>)[field];
      if (
        item &&
        typeof item === "object" &&
        "id" in item &&
        typeof item.id === "string"
      ) {
        recordId = item.id;
        break;
      }
    }
  }
  state.writeReceipts = [
    ...recent.slice(-511),
    { key: operation.key, at: Date.now(), batchId, recordId },
  ];
  return result;
}

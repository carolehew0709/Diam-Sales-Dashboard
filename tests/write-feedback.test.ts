import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Store } from "../lib/types";
import { fileAdapter } from "../lib/storage";
import {
  trackedUpdate,
  DuplicateWrite,
  receiptKey,
  withReceipt,
  recentReceipts,
} from "../lib/write-receipt";
import { writeRequest } from "../lib/write-request";
import { supplierFeedback } from "../lib/supplier-feedback";

const request = (cookie: string, url = "/api/import/analyze") =>
  new Request("https://example.test" + url, {
    headers: { cookie, "x-diam-write": "a".repeat(32) },
  });

test("receipt proof follows the matching browser session, including the guest cookie path", () => {
  const cookie = "diam_session=one; diam_freight_guest=two";
  const id = receiptKey(request(cookie));
  assert.ok(id);
  assert.equal(
    id,
    receiptKey(request("diam_session=one", "/api/write-status")),
  );
  assert.notEqual(id, receiptKey(request("diam_session=other")));
  const guest = receiptKey(request(cookie, "/api/freight/guest/quote"));
  assert.notEqual(guest, id);
  assert.equal(
    guest,
    receiptKey(
      request("diam_freight_guest=two", "/api/freight/guest/write-status"),
    ),
  );
  assert.equal(receiptKey(request("")), undefined);
  assert.deepEqual(recentReceipts([{ key: id, at: 1 }]), []);
});

test("commit, rollback and concurrent replay share the same transaction boundary", async () => {
  const previous = process.env.DIAM_DATA_PATH;
  const tmp = await mkdtemp(path.join(os.tmpdir(), "diam-write-"));
  const file = path.join(tmp, "store.json");
  process.env.DIAM_DATA_PATH = file;
  try {
    const req = request("diam_session=first");
    const save = () =>
      withReceipt(req, () =>
        fileAdapter.transaction((s) => {
          s.revision++;
          return { id: "batch-id", secret: "must-not-be-stored" };
        }),
      );
    const outcomes = await Promise.allSettled([save(), save()]);
    assert.equal(outcomes[0].status, "fulfilled");
    assert.ok(
      outcomes[1].status === "rejected" &&
        outcomes[1].reason instanceof DuplicateWrite,
    );
    await assert.rejects(
      withReceipt(request("diam_session=second"), () =>
        fileAdapter.transaction((s) => {
          s.revision++;
          throw Error("aborted");
        }),
      ),
    );
    const state = JSON.parse(await readFile(file, "utf8"));
    assert.equal(state.revision, 2);
    assert.equal(state.writeReceipts.length, 1);
    assert.equal(state.writeReceipts[0].batchId, "batch-id");
    assert.equal(state.writeReceipts[0].key, receiptKey(req));
    assert.doesNotMatch(
      JSON.stringify(state.writeReceipts),
      /diam_session|must-not-be-stored/,
    );
  } finally {
    if (previous === undefined) delete process.env.DIAM_DATA_PATH;
    else process.env.DIAM_DATA_PATH = previous;
    await rm(tmp, { recursive: true, force: true });
  }
});

test("ambiguous writes only retry status reads and never repeat the form", async (t) => {
  const target = new EventTarget();
  const phases: string[] = [];
  target.addEventListener("diam:write-feedback", (e) =>
    phases.push((e as CustomEvent).detail?.state ?? "done"),
  );
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: target,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  for (const kind of ["aborted", "gateway", "truncated", "empty"]) {
    const calls: string[] = [];
    let id: string | null = null;
    const mock = t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        calls.push(url);
        const header = new Headers(init.headers).get("x-diam-write");
        if (init.method === "POST") {
          id = header;
          if (kind === "aborted") throw new TypeError("connection lost");
          if (kind === "gateway")
            return new Response("<html>", { status: 504 });
          return new Response(kind === "empty" ? "{}" : '{"ok":');
        }
        assert.ok(header && header === id);
        return Response.json({
          ok: true,
          committed: true,
          batchId: "confirmed",
        });
      },
    );
    const recovered = await writeRequest(
      "/api/import/analyze",
      { method: "POST" },
      {
        recover: ({ batchId }) => Response.json({ id: batchId }),
      },
    );
    assert.deepEqual(await recovered.json(), { id: "confirmed" });
    assert.deepEqual(calls, ["/api/import/analyze", "/api/write-status"]);
    assert.deepEqual(phases.splice(0), ["checking", "done"]);
    mock.mock.restore();
  }
});

test("permission, size, conflict and validation errors stay actionable", async (t) => {
  for (const status of [400, 401, 403, 409, 413]) {
    const mock = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ ok: false, error: "invalid" }, { status }),
    );
    const result = await writeRequest("/api/admin/users", { method: "POST" });
    assert.equal(result.status, status);
    assert.equal((await result.json()).error, "invalid");
    assert.equal(mock.mock.calls.length, 1);
    mock.mock.restore();
  }
});

test("supplier client keeps confirmed writes distinct from list reloads", async () => {
  const client = supplierFeedback(
    "/admin.js",
    "async function refresh(d){await loadApps(); showQr(d.app.id);}",
  );
  const notices: string[] = [];
  const portal = new Function(
    "document",
    "fetch",
    "loadApps",
    "toast",
    client + ";return {refresh, diamPortalRequest}",
  )(
    { documentElement: { lang: "en" } },
    async () => new Response("<html>", { status: 504 }),
    async () => {
      throw Error("offline");
    },
    (msg: string) => notices.push(msg),
  );
  await portal.refresh({});
  assert.match(notices[0], /Changes saved/);
  await assert.rejects(
    portal.diamPortalRequest("/api/apps", { method: "POST" }),
    /could not confirm/,
  );
  assert.equal(supplierFeedback("/other.js", "data"), "data");
});

test("a freight receipt contains a reference but no participant or invitation data", async () => {
  const req = request("diam_session=operator", "/api/freight");
  const state = {} as Store;
  const saved = await withReceipt(req, () =>
    trackedUpdate(state, () => ({
      assignment: { id: "assignment-1", contact: "private" },
      code: "invitation-secret",
    })),
  );
  assert.equal(saved.assignment.id, "assignment-1");
  assert.equal(state.writeReceipts?.[0].recordId, "assignment-1");
  assert.doesNotMatch(
    JSON.stringify(state.writeReceipts),
    /private|invitation-secret|operator/,
  );
});

test("after confirmation, a failed detail read can be retried without a second write", async (t) => {
  const target = new EventTarget();
  const phases: string[] = [];
  target.addEventListener("diam:write-feedback", (event) => {
    const prompt = (event as CustomEvent).detail;
    phases.push(prompt?.state ?? "done");
    if (prompt?.answer) prompt.answer(true);
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: target,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push((init.method ?? "GET") + " " + url);
    if (init.method === "POST")
      return Response.json({ committed: true, ok: false }, { status: 409 });
    return Response.json({ ok: true, committed: true, recordId: "one" });
  });
  let reads = 0;
  const response = await writeRequest(
    "/api/freight",
    { method: "POST" },
    {
      recover: ({ recordId }) => {
        if (++reads === 1) throw new TypeError("offline");
        return Response.json({ id: recordId });
      },
    },
  );
  assert.equal((await response.json()).id, "one");
  assert.equal(reads, 2);
  assert.deepEqual(requests, ["POST /api/freight", "GET /api/write-status"]);
  assert.deepEqual(phases, ["checking", "saved", "checking", "done"]);
});

test("a delayed write can be confirmed before its original response finishes", async (t) => {
  const target = new EventTarget();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: target,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url === "/api/freight/guest/quote")
      return new Promise<Response>(() => {});
    return Response.json({ ok: true, committed: true });
  });
  const pending = writeRequest(
    "/api/freight/guest/quote",
    { method: "POST" },
    { recover: () => Response.json({ ok: true }) },
  );
  t.mock.timers.tick(5999);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  assert.equal((await pending).ok, true);
  assert.deepEqual(calls, [
    "/api/freight/guest/quote",
    "/api/freight/guest/write-status",
  ]);
});

test("a lost supplier submission distinguishes the saved draft from an unconfirmed final application", async () => {
  const send = new Function(
    "document",
    "fetch",
    supplierFeedback("/form.js", "") + ";return diamPortalRequest",
  )(
    { documentElement: { lang: "en" } },
    async () => new Response("<html>", { status: 504 }),
  );
  await assert.rejects(
    send("/api/form/abc/save", { method: "POST" }),
    /could not confirm/,
  );
  await assert.rejects(
    send("/api/form/abc/submit", { method: "POST" }),
    /Draft saved/,
  );
});

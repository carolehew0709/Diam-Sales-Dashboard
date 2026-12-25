import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { requestSignal } from "../lib/request-signal";
import { readSession } from "../lib/client-session";

function without(t: TestContext, ...methods: ("any" | "timeout")[]) {
  for (const method of methods) {
    const original = Object.getOwnPropertyDescriptor(AbortSignal, method);
    Object.defineProperty(AbortSignal, method, {
      value: undefined,
      configurable: true,
    });
    t.after(() => {
      if (original) Object.defineProperty(AbortSignal, method, original);
      else Reflect.deleteProperty(AbortSignal, method);
    });
  }
}

function serve(t: TestContext, ...answers: (Response | Error)[]) {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      const next = answers.shift();
      if (!next || next instanceof Error)
        throw next ?? new Error("Unexpected request");
      return next;
    },
  );
  return requests;
}

test("without AbortSignal.any the login screen still gets a real unauthenticated result", async (t) => {
  without(t, "any");
  const controller = new AbortController();
  const requests = serve(t, new Response(null, { status: 401 }));
  try {
    assert.equal(await readSession(controller.signal), null);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "/api/auth/session");
    assert.equal(requests[0].init?.cache, "no-store");
    assert.equal(requests[0].init?.signal?.aborted, false);
  } finally {
    controller.abort();
  }
  assert.equal(requests[0].init?.signal?.aborted, true);
});

test("without either static API, timeouts and caller cancellation remain effective", async (t) => {
  without(t, "any", "timeout");
  const parent = new AbortController();
  const signal = requestSignal(1000, parent.signal);
  parent.abort();
  assert.equal(signal.aborted, true);
  assert.equal(requestSignal(1000, parent.signal).aborted, true);
  const timeout = requestSignal(5);
  await new Promise<void>((resolve) =>
    timeout.addEventListener("abort", () => resolve(), { once: true }),
  );
  assert.equal(timeout.reason.name, "TimeoutError");
});

test("one fresh session GET recovers a transient gateway error or incomplete JSON", async (t) => {
  const user = { id: "test-user" };
  const success = () => Response.json({ ok: true, user });
  const calls = serve(
    t,
    new Response("<html>", { status: 504 }),
    success(),
    new Response('{"ok":'),
    success(),
  );
  const controller = new AbortController();
  assert.deepEqual(await readSession(controller.signal), user);
  assert.deepEqual(await readSession(controller.signal), user);
  assert.equal(calls.length, 4);
  for (const { url, init } of calls) {
    assert.equal(url, "/api/auth/session");
    assert.equal(init?.method ?? "GET", "GET");
    assert.equal(init?.body, undefined);
  }
});

test("stop after two interrupted reads and never retry access denials or rate limits", async (t) => {
  const calls = serve(
    t,
    new TypeError("offline"),
    new TypeError("still offline"),
    new Response(null, { status: 403 }),
    new Response(null, { status: 429 }),
  );
  const controller = new AbortController();
  for (const count of [2, 3, 4]) {
    await assert.rejects(readSession(controller.signal));
    assert.equal(calls.length, count);
  }
});

test("abandoning a page cancels the session check without retrying", async (t) => {
  const controller = new AbortController();
  const calls = serve(t, new TypeError("interrupted"));
  const pending = readSession(controller.signal);
  controller.abort();
  await assert.rejects(pending);
  await assert.rejects(readSession(controller.signal));
  assert.equal(calls.length, 1);
});

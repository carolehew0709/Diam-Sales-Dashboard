import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { startupRecoveryScript } from "../lib/startup-recovery";
import { POST } from "../app/api/client-events/route";

const chunk = "8791-65b4acc4627da7b4.js";
const src = "https://example.test/_next/static/chunks/" + chunk;
const loadError = { target: { tagName: "SCRIPT", src } };

function setup(
  storage: Map<string, string> | null = new Map(),
  locale = "zh-CN",
) {
  const events = new Map<string, (data?: unknown) => void>();
  const calls: { url: string; init: RequestInit }[] = [];
  let reloads = 0;
  let timeout = () => {};
  let changed = () => {};
  const nodes: {
    textContent?: string;
    isConnected?: boolean;
  }[] = [];
  const location = {
    href: "https://example.test/" + locale + "/home?query=private#sensitive",
    pathname: "/" + locale + "/home",
    origin: "https://example.test",
    reload: () => {
      reloads++;
    },
  };
  const context = {
    location,
    URL,
    navigator: { onLine: true },
    window: {
      addEventListener(name: string, callback: () => void) {
        events.set(name, callback);
      },
    },
    sessionStorage: storage
      ? {
          getItem: storage.get.bind(storage),
          setItem: storage.set.bind(storage),
          removeItem: storage.delete.bind(storage),
        }
      : undefined,
    fetch: async (url: string, init: RequestInit) => {
      calls.push({ url, init });
    },
    setTimeout(callback: () => void, ms: number) {
      assert.equal(ms, 25000);
      timeout = callback;
    },
    clearTimeout() {
      timeout = () => {};
    },
    MutationObserver: class {
      constructor(cb: () => void) {
        changed = cb;
      }
      observe() {}
      disconnect() {
        changed = () => {};
      }
    },
    document: {
      createElement() {
        const node = {
          style: {},
          setAttribute() {},
          append() {},
          remove() {},
          isConnected: false,
        };
        nodes.push(node);
        return node;
      },
      body: {
        appendChild(n: { isConnected: boolean }) {
          n.isConnected = true;
        },
      },
    },
  };
  vm.runInNewContext(startupRecoveryScript, context);
  return {
    fire: (name: string, data?: unknown) => events.get(name)?.(data),
    expire: () => timeout(),
    replaceBody: () => {
      nodes[0].isConnected = false;
      changed();
    },
    calls,
    nodes,
    reloads: () => reloads,
  };
}

test("one interrupted Next script reloads once; success unlocks the next independent visit", () => {
  const storage = new Map<string, string>();
  const a = setup(storage);
  a.fire("error", loadError);
  a.fire("error", loadError);
  a.expire();
  assert.equal(a.reloads(), 1);
  assert.equal(a.calls.length, 1);
  assert.equal(a.calls[0].url, "/api/client-events");
  assert.equal(a.calls[0].init.credentials, "omit");
  assert.equal(a.calls[0].init.referrerPolicy, "no-referrer");
  assert.equal(new Headers(a.calls[0].init.headers).get("x-diam-asset"), chunk);
  const b = setup(storage);
  b.fire("diam:mounted");
  b.expire();
  assert.equal(storage.size, 0);
  assert.equal(b.reloads(), 0);
  assert.equal(
    new Headers(b.calls[0].init.headers).get("x-diam-event"),
    "recovered",
  );
});

test("persistent stall stops at a localized prompt, including after a framework body swap", () => {
  const storage = new Map<string, string>();
  const a = setup(storage);
  a.expire();
  assert.equal(a.reloads(), 1);
  const b = setup(storage);
  b.fire("error", loadError);
  b.expire();
  assert.equal(b.reloads(), 0);
  assert.equal(b.nodes.at(-1)?.textContent, "重新加载");
  b.replaceBody();
  assert.equal(b.nodes.at(-1)?.textContent, "重新加载");
  b.fire("click", { target: b.nodes[0] });
  assert.equal(b.reloads(), 0);
  b.fire("click", { target: b.nodes.at(-1), stopPropagation() {} });
  assert.equal(b.reloads(), 1);
  assert.equal(storage.size, 0);
  const c = setup(null, "en");
  c.expire();
  assert.equal(c.reloads(), 0);
  assert.equal(c.nodes.at(-1)?.textContent, "Reload page");
  c.fire("click", { target: c.nodes.at(-1), stopPropagation() {} });
  assert.equal(c.reloads(), 1);
});

test("third-party failures do not reload; interactive pages and writes are never replayed", () => {
  const a = setup();
  a.fire("error", {
    target: {
      tagName: "SCRIPT",
      src: src.replace("example.test", "other.test"),
    },
  });
  assert.equal(a.calls.length, 0);
  a.fire("diam:mounted");
  a.fire("error", loadError);
  a.fire("unhandledrejection", {
    reason: {
      name: "ChunkLoadError",
      request: src + "?private=1",
      message: "sensitive",
    },
  });
  a.fire("diam:fatal");
  a.expire();
  assert.equal(a.reloads(), 0);
  assert.equal(a.nodes.length, 0);
  assert.equal(a.calls.length, 3);
  assert.ok(
    a.calls.every(
      (x) => x.url === "/api/client-events" && x.init.body === undefined,
    ),
  );
  assert.doesNotMatch(
    JSON.stringify(a.calls),
    /private|sensitive|example\.test/,
  );
});

test("diagnostic route accepts only same-origin, bodyless, bounded signals", () => {
  function send(extra: Record<string, string> = {}, body?: string) {
    return POST(
      new Request("https://example.test/api/client-events", {
        method: "POST",
        body,
        headers: {
          "sec-fetch-site": "same-origin",
          origin: "https://example.test",
          "x-diam-event": "script",
          "x-diam-phase": "start",
          "x-diam-asset": chunk,
          ...extra,
        },
      }),
    ).status;
  }
  assert.equal(send(), 204);
  assert.equal(send({ origin: "https://other.test" }), 403);
  assert.equal(send({ "sec-fetch-site": "cross-site" }), 403);
  assert.equal(send({ "x-diam-event": "password" }), 400);
  assert.equal(send({ "x-diam-asset": src }), 400);
  assert.equal(send({}, "body"), 400);
});

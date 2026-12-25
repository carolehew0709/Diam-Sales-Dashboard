import { requestSignal } from "./request-signal";
// Only the status endpoint may be retried. Never replay a POST on a timeout.
export class WriteInterrupted extends Error {}
type Receipt = { committed: boolean; batchId?: string; recordId?: string };
type Prompt = {
  state: "checking" | "unknown" | "saved" | "invite";
  answer?: (retry: boolean) => void;
};
export const feedbackEvent = "diam:write-feedback";
function notify(prompt?: Prompt) {
  window.dispatchEvent(new CustomEvent(feedbackEvent, { detail: prompt }));
}

function promptUser(state: Prompt["state"]) {
  return new Promise<boolean>((answer) => notify({ state, answer }));
}

export async function recoverBatch(
  id?: string,
  engineering = false,
  restore = false,
) {
  if (!id) return;
  const query = new URLSearchParams({ id });
  if (engineering) query.set("kind", "engineering");
  const response = await fetch("/api/import/batches?" + query, {
    cache: "no-store",
    signal: requestSignal(20000),
  });
  if (!response.ok) return;
  const result = await response.json();
  if (result.ok && result.batch?.id === id)
    return Response.json(restore ? { ok: true, result: result.batch } : result);
}

type Options = {
  recover?: (
    receipt: Receipt,
  ) => Response | undefined | Promise<Response | undefined>;
  invite?: boolean;
  valid?: (body: Record<string, unknown>) => boolean;
};
async function lookup(url: string, id: string, timeout: number) {
  const endpoint = url.startsWith("/api/freight/guest/")
    ? "/api/freight/guest/write-status"
    : "/api/write-status";
  const response = await fetch(endpoint, {
    cache: "no-store",
    headers: { "X-Diam-Write": id },
    signal: requestSignal(timeout),
  });
  if (response.ok) {
    const body = await response.json();
    if (body?.ok === true && body.committed === true) return body as Receipt;
  }
}

async function send(
  url: string,
  init: RequestInit,
  headers: Headers,
  options: Options,
) {
  try {
    const response = await fetch(url, { ...init, headers });
    if (
      response.status >= 400 &&
      response.status < 500 &&
      ![408, 409].includes(response.status)
    )
      return response;
    const body = await response
      .clone()
      .json()
      .catch(() => null);
    if (response.status === 409 && !body?.committed) return response;
    if (
      response.ok &&
      body &&
      (options.valid ? options.valid(body) : body.ok === true)
    )
      return response;
    if (body?.ok === false && body.error && response.status === 503)
      return response;
  } catch {
    // A broken body or network error tells us nothing about the commit.
  }
}

// A gateway can keep the POST open long after COMMIT. Race only read-only
// checks against that same promise. Never cancel or repeat a write.
const waiting = Symbol("waiting");
async function before<T>(task: Promise<T>, delay: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<typeof waiting>((resolve) => {
        timer = setTimeout(() => resolve(waiting), delay);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function writeRequest(
  url: string,
  init: RequestInit,
  options: Options = {},
): Promise<Response> {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const headers = new Headers(init.headers);
  headers.set("X-Diam-Write", id);
  const sent = send(url, init, headers, options);
  let outcome = await before(sent, 6000);
  if (outcome instanceof Response) return outcome;
  do {
    notify({ state: "checking" });
    // Bound the entire checking dialog when the status service is slow too.
    const until = Date.now() + 25000;
    for (const delay of [0, 800, 1800, 3600, 6000, 9000]) {
      if (Date.now() + delay >= until) break;
      if (delay) {
        if (outcome === waiting) outcome = await before(sent, delay);
        else await new Promise((resolve) => setTimeout(resolve, delay));
        if (outcome instanceof Response) {
          notify();
          return outcome;
        }
      }
      const budget = Math.min(9000, until - Date.now());
      if (budget <= 0) break;
      const status = lookup(url, id, budget).catch(() => undefined);
      const receipt =
        outcome === waiting
          ? await Promise.race([
              sent.then<Response | Receipt | undefined>(
                (result) => result ?? status,
              ),
              status,
            ])
          : await status;
      if (receipt instanceof Response) {
        notify();
        return receipt;
      }
      if (!receipt) continue;
      let retry = false;
      do {
        if (retry) notify({ state: "checking" });
        retry = true;
        try {
          const recovered = await options.recover?.(receipt);
          if (recovered?.ok) {
            notify();
            return recovered;
          }
        } catch {
          // A refresh failure cannot invalidate a confirmed commit.
        }
      } while (await promptUser(options.invite ? "invite" : "saved"));
      notify();
      throw new WriteInterrupted();
    }
    // An original response arriving during manual confirmation still counts.
    if (outcome === waiting) {
      const choice = promptUser("unknown");
      const result = await Promise.race([
        sent.then<Response | boolean>((response) => response ?? choice),
        choice,
      ]);
      if (result instanceof Response) {
        notify();
        return result;
      }
      if (!result) break;
    } else if (!(await promptUser("unknown"))) break;
  } while (true);
  notify();
  throw new WriteInterrupted();
}

export type { Prompt };

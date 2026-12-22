// Only the status endpoint may be retried. Never replay a POST on a timeout.
export class WriteInterrupted extends Error {}
type Receipt = { committed: boolean; batchId?: string };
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
    signal: AbortSignal.timeout(20000),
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
async function lookup(url: string, id: string) {
  const endpoint = url.startsWith("/api/freight/guest/")
    ? "/api/freight/guest/write-status"
    : "/api/write-status";
  const response = await fetch(endpoint, {
    cache: "no-store",
    headers: { "X-Diam-Write": id },
    signal: AbortSignal.timeout(10000),
  });
  if (response.ok) {
    const body = await response.json();
    if (body?.ok === true && body.committed === true) return body as Receipt;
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

  let receipt: Receipt | undefined;
  do {
    notify({ state: "checking" });
    for (const delay of [0, 800, 1800, 3600, 6000]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      receipt = await lookup(url, id).catch(() => undefined);
      if (receipt) break;
    }
    if (receipt) {
      try {
        const recovered = await options.recover?.(receipt);
        if (recovered?.ok) {
          notify();
          return recovered;
        }
      } catch {
        // The commit is confirmed even if a subsequent GET fails.
      }
      await promptUser(options.invite ? "invite" : "saved");
      break;
    }
  } while (await promptUser("unknown"));
  notify();
  throw new WriteInterrupted();
}

export type { Prompt };

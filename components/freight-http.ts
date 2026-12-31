import { requestSignal } from "@/lib/request-signal";
import { writeRequest, WriteInterrupted } from "@/lib/write-request";

// Some embedded browsers have getRandomValues but no randomUUID.
function loginAttempt() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export async function freightRequest<T>(
  url: string,
  input?: object,
  signal?: AbortSignal,
  assignmentId?: string,
): Promise<T> {
  const action = input && "action" in input ? input.action : undefined;
  const session = action === "sign-in" || action === "sign-out";
  const attempt = action === "sign-in" ? loginAttempt() : undefined;
  const context = assignmentId ? { "X-Diam-Assignment": assignmentId } : undefined;
  const init: RequestInit = input
    ? {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...context,
          ...(attempt ? { "X-Diam-Login": attempt } : {}),
        },
        body: JSON.stringify(input),
        signal: session && !signal ? requestSignal(20000) : signal,
      }
    : { cache: "no-store", headers: context, signal };
  const guest = url.startsWith("/api/freight/guest/");
  const key = guest
    ? "quote"
    : url.startsWith("/api/domestic-freight")
      ? "entry"
      : url.startsWith("/api/logistics-statistics")
        ? "record"
        : action === "create" || action === "updateInquiry"
          ? "inquiry"
          : "assignment";
  try {
    const response =
      input && !session && action !== "link"
        ? await writeRequest(url, init, {
            invite: action === "invite" || action === "rotate",
            valid: (data) =>
              !!data[key] &&
              (!(action === "invite" || action === "rotate") || !!data.code),
            recover: async ({ recordId }) => {
              // The registration workspace reloads its own filtered page.
              if (key === "record" && recordId)
                return Response.json({ committed: true });
              const signal = requestSignal(15000);
              const options: RequestInit = { cache: "no-store", headers: context, signal };
              if (!guest && !recordId) return;
              if (action === "invite" || action === "rotate") {
                // This is the existing read-only link lookup, never a rotation.
                const read = await fetch(url, {
                  ...options,
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "link", id: recordId }),
                });
                if (!read.ok) return;
                const saved = await read.json();
                if (saved.assignment?.id === recordId && saved.code)
                  return Response.json(saved);
                return;
              }
              const read = await fetch(url, options);
              if (!read.ok) return;
              const current = await read.json();
              if (guest)
                return current?.quote ? Response.json(current) : undefined;
              const collection =
                key === "entry"
                  ? current.entries
                  : key === "inquiry"
                    ? current.inquiries
                    : current.assignments;
              const record = collection?.find(
                (row: { id: string }) => row.id === recordId,
              );
              if (record) return Response.json({ [key]: record });
            },
          })
        : await fetch(url, init);
    const result = await response.json().catch(() => null);
    if (
      response.status >= 400 &&
      (response.status < 500 || !session) &&
      result?.error
    )
      throw new Error(result.error);
    if (
      !response.ok ||
      !result ||
      typeof result !== "object" ||
      (action === "sign-out" && !result.ok) ||
      (action === "link" && (!result.assignment || !result.code)) ||
      (guest && action !== "sign-out" && !result.quote)
    )
      throw new Error("freight.requestFailed");
    return result as T;
  } catch (error) {
    if (
      attempt &&
      (error instanceof TypeError ||
        (error as Error)?.name === "TimeoutError" ||
        (error as Error)?.message === "freight.requestFailed")
    ) {
      const current = await fetch(url, {
        cache: "no-store",
        headers: { "X-Diam-Login": attempt },
        signal: requestSignal(12000),
      }).catch(() => null);
      const data = current?.ok && (await current.json().catch(() => null));
      if (data?.quote) return data as T;
      throw new Error("write.signInCheck");
    }
    if (action === "sign-out") {
      const check = await fetch(url, {
        cache: "no-store",
        signal: requestSignal(12000),
      }).catch(() => null);
      if (check?.status === 401) return { ok: true } as T;
    }
    throw error;
  }
}

export function freightError(error: unknown) {
  if (error instanceof WriteInterrupted) return "";
  return error instanceof Error &&
    !(error instanceof TypeError || error instanceof SyntaxError)
    ? error.message
    : "freight.requestFailed";
}

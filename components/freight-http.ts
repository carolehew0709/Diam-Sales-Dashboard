import { writeRequest, WriteInterrupted } from "@/lib/write-request";

export async function freightRequest<T>(
  url: string,
  input?: object,
  signal?: AbortSignal,
): Promise<T> {
  const action = input && "action" in input ? input.action : undefined;
  const session = action === "sign-in" || action === "sign-out";
  const init: RequestInit = input
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal,
      }
    : { cache: "no-store", signal };
  const guest = url.startsWith("/api/freight/guest/");
  const key = guest
    ? "quote"
    : url.startsWith("/api/domestic-freight")
      ? "entry"
      : url.startsWith("/api/logistics-statistics")
        ? "record"
        : action === "create"
          ? "inquiry"
          : "assignment";
  try {
    const response =
      input && !session && action !== "link"
        ? await writeRequest(url, init, {
            invite: action === "invite" || action === "rotate",
            valid: (data) => !!data[key] &&
              (!(action === "invite" || action === "rotate") || !!data.code),
            recover: guest
              ? async () => {
                  const r = await fetch(url, {
                    cache: "no-store",
                    signal: AbortSignal.timeout(15000),
                  });
                  if (r.ok && (await r.clone().json())?.quote) return r;
                }
              : undefined,
          })
        : await fetch(url, init);
    const result = await response.json().catch(() => null);
    if (!response.ok && result?.error) throw new Error(result.error);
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
    if (action === "sign-out") {
      const check = await fetch(url, { cache: "no-store" }).catch(() => null);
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

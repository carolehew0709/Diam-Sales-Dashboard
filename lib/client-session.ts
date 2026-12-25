import { requestSignal } from "./request-signal";
import type { User } from "./types";

// Only retry the read. Login, logout and business writes must never be replayed.
// The two attempts and short delay share the original 18-second budget.
export async function readSession(signal: AbortSignal): Promise<User | null> {
  for (const [attempt, timeout] of [8000, 9750].entries()) {
    if (signal.aborted) break;
    const response = await fetch("/api/auth/session", {
      cache: "no-store",
      signal: requestSignal(timeout, signal),
    }).catch(() => null);
    if (signal.aborted) break;
    if (response?.status === 401) return null;
    if (response?.ok) {
      const result = await response.json().catch(() => null);
      if (signal.aborted) break;
      if (result?.ok && result.user) return result.user;
    } else if (response && response.status !== 408 && response.status < 500) {
      break;
    }
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Session check failed");
}

import { api, writeApi, ApiError, sameOrigin } from "@/lib/auth";
import { storage } from "@/lib/storage";
import {
  activeFreightInvite,
  freightGuestEnabled,
  freightGuestView,
  freightInput,
  freightSignIn,
  saveFreightGuest,
} from "@/lib/freight-quote-service";
import {
  endFreightGuestSession,
  freightGuestCredential,
  startFreightGuestSession,
} from "@/lib/freight-guest-session";

// A second supplier link in another tab may have replaced the session cookie.
// The optional id can only narrow the authenticated session, never select one.
function checkAssignment(request: Request, id: string) {
  const expected = request.headers.get("X-Diam-Assignment");
  if (expected && expected !== id) throw new ApiError(409, "freight.otherSession");
}

export async function GET(request: Request) {
  return api(async () => {
    if (!freightGuestEnabled())
      throw new ApiError(403, "freight.guestDisabled");
    const credential = await freightGuestCredential(
      request.headers.get("X-Diam-Login"),
    );
    checkAssignment(request, credential.id);
    const state = await storage.read("freight");
    return {
      quote: freightGuestView(
        state,
        activeFreightInvite(state, credential.hash, credential.id),
      ),
    };
  });
}

export async function POST(request: Request) {
  return writeApi(request, async () => {
    sameOrigin(request);
    if (!freightGuestEnabled())
      throw new ApiError(403, "freight.guestDisabled");
    if (Number(request.headers.get("content-length")) > 32768)
      throw new ApiError(413, "freight.invalidInput");
    const input = freightInput(await request.json().catch(() => null));
    if (input.action === "sign-in") {
      if (typeof input.code !== "string")
        throw new ApiError(401, "freight.inviteInvalid");
      const state = await storage.read("freight");
      const assignment = freightSignIn(state, input.code);
      const attempt = request.headers.get("X-Diam-Login");
      await startFreightGuestSession(
        assignment,
        attempt && /^[a-f0-9-]{36}$/.test(attempt) ? attempt : undefined,
      );
      return { quote: freightGuestView(state, assignment) };
    }
    if (input.action === "sign-out") {
      await endFreightGuestSession();
      return { ok: true };
    }
    const credential = await freightGuestCredential();
    checkAssignment(request, credential.id);
    if (input.action !== "save" && input.action !== "submit")
      throw new ApiError(400, "freight.invalidInput");
    const quote = await storage.transaction(
      (state) =>
        saveFreightGuest(state, credential, input, input.action === "submit"),
      "freight",
    );
    return { quote };
  });
}

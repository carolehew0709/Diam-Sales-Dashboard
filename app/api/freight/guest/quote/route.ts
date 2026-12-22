import { api, ApiError, sameOrigin } from "@/lib/auth";
import { storage } from "@/lib/storage";
import {
  activeFreightInvite,
  freightGuestEnabled,
  freightGuestView,
  freightInput,
  hashInvite,
  saveFreightGuest,
} from "@/lib/freight-quote-service";
import {
  endFreightGuestSession,
  freightGuestCredential,
  startFreightGuestSession,
} from "@/lib/freight-guest-session";

export async function GET() {
  return api(async () => {
    if (!freightGuestEnabled())
      throw new ApiError(403, "freight.guestDisabled");
    const credential = await freightGuestCredential();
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
  return api(async () => {
    sameOrigin(request);
    if (!freightGuestEnabled())
      throw new ApiError(403, "freight.guestDisabled");
    if (Number(request.headers.get("content-length")) > 32768)
      throw new ApiError(413, "freight.invalidInput");
    const input = freightInput(await request.json().catch(() => null));
    if (input.action === "sign-in") {
      if (
        typeof input.code !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.code)
      )
        throw new ApiError(401, "freight.inviteInvalid");
      const state = await storage.read("freight");
      const assignment = activeFreightInvite(state, hashInvite(input.code));
      await startFreightGuestSession(assignment);
      return { quote: freightGuestView(state, assignment) };
    }
    if (input.action === "sign-out") {
      await endFreightGuestSession();
      return { ok: true };
    }
    const credential = await freightGuestCredential();
    if (input.action !== "save" && input.action !== "submit")
      throw new ApiError(400, "freight.invalidInput");
    const quote = await storage.transaction((state) =>
      saveFreightGuest(state, credential, input, input.action === "submit"),
    );
    return { quote };
  });
}

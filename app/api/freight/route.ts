import { api, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { storage, storageStatus } from "@/lib/storage";
import {
  changeFreightInvitation,
  createFreightInquiry,
  freightInput,
  inviteFreightContact,
  listFreightQuotes,
  requireFreightStaff,
  reviewFreightQuote,
} from "@/lib/freight-quote-service";

export async function GET() {
  return api(async () => {
    const user = await currentUser();
    requireFreightStaff(user);
    return {
      ...listFreightQuotes(await storage.read("freight"), user),
      writable: storageStatus().writable,
    };
  });
}

export async function POST(request: Request) {
  return api(async () => {
    sameOrigin(request);
    const user = await currentUser();
    requireFreightStaff(user);
    if (!storageStatus().writable)
      throw new ApiError(503, "freight.unavailable");
    if (Number(request.headers.get("content-length")) > 16384)
      throw new ApiError(413, "freight.invalidInput");
    const input = freightInput(await request.json().catch(() => null));
    return storage.transaction((state) => {
      switch (input.action) {
        case "create":
          return { inquiry: createFreightInquiry(state, user, input) };
        case "invite":
          return inviteFreightContact(state, user, input);
        case "rotate":
          return changeFreightInvitation(state, user, input, false);
        case "revoke":
          return changeFreightInvitation(state, user, input, true);
        case "return":
          return {
            assignment: reviewFreightQuote(state, user, input, "returned"),
          };
        case "confirm":
          return {
            assignment: reviewFreightQuote(state, user, input, "confirmed"),
          };
        default:
          throw new ApiError(400, "freight.invalidInput");
      }
    });
  });
}

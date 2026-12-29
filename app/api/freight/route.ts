import { api, writeApi, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { storage, storageStatus } from "@/lib/storage";
import {
  changeFreightInvitation,
  createFreightInquiry,
  updateFreightInquiry,
  freightInput,
  freightInvitationLink,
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
  return writeApi(request, async () => {
    sameOrigin(request);
    const user = await currentUser();
    requireFreightStaff(user);
    if (!storageStatus().writable)
      throw new ApiError(503, "freight.unavailable");
    if (Number(request.headers.get("content-length")) > 16384)
      throw new ApiError(413, "freight.invalidInput");
    const input = freightInput(await request.json().catch(() => null));
    if (input.action === "link") {
      return freightInvitationLink(await storage.read("freight"), user, input.id);
    }
    return storage.transaction((state) => {
      switch (input.action) {
        case "updateInquiry":
          return { inquiry: updateFreightInquiry(state, user, input) };
        case "create": {
          const count = state.freightQuotes?.inquiries.length ?? 0;
          const inquiry = createFreightInquiry(state, user, input);
          return { inquiry, reused: state.freightQuotes?.inquiries.length === count };
        }
        case "invite":
        case "rotate": {
          const { assignment } = input.action === "invite"
            ? inviteFreightContact(state, user, input)
            : changeFreightInvitation(state, user, input, false);
          return freightInvitationLink(state, user, assignment.id);
        }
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
    }, "freight");
  });
}

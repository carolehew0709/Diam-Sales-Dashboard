import { api, writeApi, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { canEditDomesticFreight, canReviewDomesticFreight, requireDomesticFreightAccess, saveDomesticFreight } from "@/lib/domestic-freight-service";
import { visibleRegistration } from "@/lib/logistics-registration";
import { storage, storageStatus } from "@/lib/storage";

export async function GET() {
  return api(async () => {
    const user = await currentUser();
    requireDomesticFreightAccess(user);
    const { sources, entries } = await storage.readDomesticFreight();
    const review = canReviewDomesticFreight(user);
    return {
      sources, entries: entries.filter((entry) => visibleRegistration(entry, user.id, review)),
      writable: storageStatus().writable && canEditDomesticFreight(user),
      review: storageStatus().writable && review,
      actorId: user.id,
    };
  });
}

export async function POST(request: Request) {
  return writeApi(request, async () => {
    sameOrigin(request);
    const user = await currentUser();
    if (!canEditDomesticFreight(user)) throw new ApiError(403, "common.noAccess");
    if (!storageStatus().writable) throw new ApiError(503, "shipment.storageUnavailable");
    if (Number(request.headers.get("content-length")) > 8192)
      throw new ApiError(413, "domesticFreight.invalid");
    const input = await request.json().catch(() => null);
    return storage.transaction((state) => {
      const current = state.users.find(({ id }) => id === user.id);
      if (!current || (current.sessionVersion ?? 1) !== (user.sessionVersion ?? 1))
        throw new ApiError(401, "common.noAccess");
      return { entry: saveDomesticFreight(state, current, input) };
    }, "domestic");
  });
}

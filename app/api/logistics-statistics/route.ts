import { api, writeApi, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import {
  requireShipmentAccess,
  saveShipment,
  shipmentHistoryPage,
  shipmentRegisterKind,
} from "@/lib/shipment-register-service";
import { storage, storageStatus } from "@/lib/storage";

export async function GET(request: Request) {
  return api(async () => {
    const user = await currentUser();
    requireShipmentAccess(user);
    return {
      ...shipmentHistoryPage(
        { shipmentRegister: await storage.readShipmentRegister() },
        user,
        new URL(request.url).searchParams,
      ),
      writable: storageStatus().writable,
      actorId: user.id,
    };
  });
}

export async function POST(request: Request) {
  return writeApi(request, async () => {
    sameOrigin(request);
    const user = await currentUser();
    requireShipmentAccess(user);
    if (!storageStatus().writable)
      throw new ApiError(503, "shipment.storageUnavailable");
    if (Number(request.headers.get("content-length")) > 32768)
      throw new ApiError(413, "shipment.invalid");
    const register = shipmentRegisterKind(new URL(request.url).searchParams);
    const input = await request.json().catch(() => null);
    return storage.transaction((state) => {
      const current = state.users.find(({ id }) => id === user.id);
      if (!current || (current.sessionVersion ?? 1) !== (user.sessionVersion ?? 1))
        throw new ApiError(401, "common.noAccess");
      return { record: saveShipment(state, current, input, register) };
    }, "shipment");
  });
}

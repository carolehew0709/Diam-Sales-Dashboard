import { api, currentUser } from "@/lib/auth";
import { logisticsOverview } from "@/lib/logistics-overview";
import { requireShipmentAccess } from "@/lib/shipment-register-service";
import { storage } from "@/lib/storage";

export async function GET() {
  return api(async () => {
    const user = await currentUser();
    requireShipmentAccess(user);
    return logisticsOverview(await storage.read("logisticsOverview"), user);
  });
}

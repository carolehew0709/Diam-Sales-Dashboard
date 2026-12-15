import { api, currentUser } from "@/lib/auth";
import { requireDomesticFreightAccess } from "@/lib/domestic-freight-service";
import { storage } from "@/lib/storage";

export async function GET() {
  return api(async () => {
    const user = await currentUser();
    requireDomesticFreightAccess(user);
    return { sources: await storage.readDomesticFreight() };
  });
}

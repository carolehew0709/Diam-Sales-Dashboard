import { api, ApiError, currentUser } from "@/lib/auth";
import { entities } from "@/lib/entities";
import { canExportData, canPublish } from "@/lib/permissions";
import {
  shipmentExportScope,
  shipmentRegisterKind,
  requireShipmentAccess,
} from "@/lib/shipment-register-service";
import { shipmentRegisterWorkbook } from "@/lib/shipment-register-export";
import { isLocale } from "@/lib/i18n";
import { storage } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await currentUser();
    requireShipmentAccess(user);
    const query = new URL(request.url).searchParams;
    const team = query.get("scope") === "team";
    const register = shipmentRegisterKind(query);
    const reviewable = new Set<string>(entities.filter((entity) => canPublish(user, entity)).map(({ id }) => id));
    if (team && (!canExportData(user) || !reviewable.size)) throw new ApiError(403, "common.noAccess");
    const locale = query.get("locale");
    const records = shipmentExportScope(
      { shipmentRegister: await storage.readShipmentRegister() }, user, query,
    ).filter((record) => team ? reviewable.has(record.entityId) : record.registration?.ownerId === user.id);
    return new Response(
      new Uint8Array(
        await shipmentRegisterWorkbook(
          records,
          isLocale(locale) ? locale : "en",
          register,
        ),
      ),
      {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition":
            `attachment; filename="DDC-${register === "international" ? "Export" : register}-Register.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    return api(() => {
      throw error;
    });
  }
}

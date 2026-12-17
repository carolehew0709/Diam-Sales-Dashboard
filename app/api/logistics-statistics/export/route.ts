import { api, ApiError, currentUser } from "@/lib/auth";
import { canExportData } from "@/lib/permissions";
import {
  shipmentExportScope,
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
    if (!canExportData(user)) throw new ApiError(403, "common.noAccess");
    const query = new URL(request.url).searchParams;
    const locale = query.get("locale");
    const records = shipmentExportScope(
      { shipmentRegister: await storage.readShipmentRegister() }, user, query,
    );
    return new Response(
      new Uint8Array(
        await shipmentRegisterWorkbook(
          records,
          isLocale(locale) ? locale : "en",
        ),
      ),
      {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition":
            'attachment; filename="DDC-Export-Register.xlsx"',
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

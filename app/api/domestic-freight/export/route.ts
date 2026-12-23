import { api, ApiError, currentUser } from "@/lib/auth";
import { domesticEntryMonth, domesticFreightCategories, type DomesticFreightCategory } from "@/lib/domestic-freight";
import { requireDomesticFreightAccess } from "@/lib/domestic-freight-service";
import { isLocale, translate } from "@/lib/i18n";
import { registrationOwner, registrationStage } from "@/lib/logistics-registration";
import { storage } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await currentUser();
    requireDomesticFreightAccess(user);
    const params = new URL(request.url).searchParams;
    const language = params.get("locale");
    const locale = isLocale(language) ? language : "en";
    const year = params.get("year") ?? "";
    const month = params.get("month") ?? "";
    const category = params.get("category") ?? "";
    const stage = params.get("stage");
    const search = (params.get("search") ?? "").trim().toLocaleLowerCase();
    if ((year && !/^20\d{2}$/.test(year)) ||
        (month && !/^(?:[1-9]|1[0-2])$/.test(month)) ||
        (category && !domesticFreightCategories.includes(category as DomesticFreightCategory)) ||
        search.length > 250)
      throw new ApiError(400, "domesticFreight.invalid");
    const { entries } = await storage.readDomesticFreight();
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(translate(locale, "domesticFreight.details"), {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const fields = ["year", "category", "date", "job", "origin", "destination", "amount"] as const;
    sheet.addRow([
      ...fields.map((field) => translate(locale, `domesticFreight.${field}`)),
      translate(locale, "logistics.inputSource"),
      translate(locale, "logistics.registrationStatus"),
      translate(locale, "domesticFreight.cubic"),
      translate(locale, "domesticFreight.chargeableWeight"),
    ]).font = { bold: true };
    sheet.columns.forEach((column) => { column.width = 24; });
    sheet.getColumn(3).numFmt = "yyyy-mm-dd";
    sheet.getColumn(7).numFmt = "0.00";
    sheet.getColumn(10).numFmt = sheet.getColumn(11).numFmt = "0.00";
    sheet.autoFilter = "A1:K1";
    for (const entry of entries) {
      const registration = entry.registration;
      if (!registration || registration.ownerId !== user.id ||
          (stage && registrationStage(entry) !== stage) ||
          (month && domesticEntryMonth(entry) !== Number(month)) ||
          (year && entry.year !== Number(year)) || (category && entry.category !== category) ||
          (search && ![entry.job, entry.date, entry.origin, entry.destination, registration.ownerName, registration.ownerEmail]
            .some((value) => value?.toLocaleLowerCase().includes(search)))) continue;
      sheet.addRow([
        entry.year, translate(locale, `domesticFreight.${entry.category}`),
        entry.date ? new Date(entry.date + "T00:00:00Z") : null,
        entry.job, entry.origin, entry.destination, entry.cents / 100, registrationOwner(registration),
        translate(locale, `logistics.status.${registrationStage(entry)}`),
        entry.cubic ?? null, entry.chargeableWeight ?? null,
      ]);
    }
    return new Response(new Uint8Array(await workbook.xlsx.writeBuffer()), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="Domestic-Freight-My-Entries.xlsx"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return api(() => { throw error; });
  }
}

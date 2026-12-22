import { api, ApiError, currentUser } from "@/lib/auth";
import { confirmedFreightQuote } from "@/lib/freight-quote-service";
import {
  freightDocument,
  freightQuoteExcel,
  freightQuotePdf,
} from "@/lib/freight-quote-export";
import { isLocale } from "@/lib/i18n";
import { storage } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await currentUser();
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    const format = query.get("format");
    const locale = query.get("locale");
    if (
      !id ||
      !/^[a-f\d-]{36}$/.test(id) ||
      (format !== "pdf" && format !== "xlsx")
    )
      throw new ApiError(400, "freight.invalidInput");
    const { inquiry, revision } = confirmedFreightQuote(
      await storage.read("freight"),
      user,
      id,
    );
    const document = freightDocument(
      inquiry,
      revision,
      id,
      isLocale(locale) ? locale : "en",
    );
    const content =
      format === "pdf"
        ? await freightQuotePdf(document)
        : await freightQuoteExcel(document);
    return new Response(new Uint8Array(content), {
      headers: {
        "Content-Type":
          format === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="Freight-Quotation-' +
          id.slice(0, 12) +
          "-v" +
          revision.number +
          "." +
          format +
          '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof ApiError))
      console.error("Freight quotation export failed", error);
    return api(() => {
      throw error;
    });
  }
}

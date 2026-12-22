import { createHash, createHmac, randomUUID } from "node:crypto";
import { ApiError, writeApi, currentUser, sameOrigin } from "@/lib/auth";
import {
  canPublishOperationsInvoiceFollowUp,
  type OperationsInvoiceFollowUp,
} from "@/lib/sales-operations-invoice-follow-up";
import { parseOperationsInvoiceFollowUp } from "@/lib/sales-operations-invoice-follow-up-parser";
import { storage, storageStatus } from "@/lib/storage";
import { archiveWorkbook } from "@/lib/workbook-intake";

const maxUpload = 12 * 1024 * 1024;

export async function POST(request: Request) {
  return writeApi(request, async () => {
    sameOrigin(request);
    const user = await currentUser();
    if (!canPublishOperationsInvoiceFollowUp(user))
      throw new ApiError(403, "common.noAccess");
    if (!storageStatus().writable)
      throw new ApiError(503, "salesOps.importStorage");
    if (Number(request.headers.get("content-length")) > maxUpload + 8192)
      throw new ApiError(413, "salesOps.importFiles");
    const form = await request.formData().catch(() => {
      throw new ApiError(400, "salesOps.importFiles");
    });
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      !/\.xlsx$/i.test(file.name) ||
      file.size === 0 ||
      file.size > maxUpload
    )
      throw new ApiError(400, "salesOps.importFiles");
    const review = form.get("review");
    if (
      review !== null &&
      (typeof review !== "string" || !/^[a-f\d]{64}$/.test(review))
    )
      throw new ApiError(400, "salesOps.importRefresh");

    const bytes = Buffer.from(await file.arrayBuffer());
    let next: OperationsInvoiceFollowUp;
    try {
      next = parseOperationsInvoiceFollowUp({
        file: file.name.split(/[\\/]/).at(-1)!,
        bytes,
      });
    } catch (error) {
      throw new ApiError(
        400,
        error instanceof Error
          ? error.message.slice(0, 400)
          : "salesOps.importFiles",
      );
    }

    const unchanged = (previous: OperationsInvoiceFollowUp | undefined) =>
      previous?.source.fingerprint === next.source.fingerprint;
    const reviewToken = (previous: OperationsInvoiceFollowUp | undefined) =>
      createHmac("sha256", process.env.DIAM_SESSION_SECRET!)
        .update(
          JSON.stringify([
            "sales-operations-invoice-follow-up",
            user.id,
            user.sessionVersion,
            next.source.file,
            next.source.fingerprint,
            previous &&
              createHash("sha256")
                .update(JSON.stringify(previous))
                .digest("hex"),
          ]),
        )
        .digest("hex");
    const checkPeriod = (previous: OperationsInvoiceFollowUp | undefined) => {
      if (!previous) return;
      if (
        next.period < previous.period ||
        (next.period === previous.period &&
          ((next.asOf && previous.asOf && next.asOf < previous.asOf) ||
            (next.reportWeek !== null &&
              previous.reportWeek !== null &&
              next.reportWeek < previous.reportWeek)))
      )
        throw new ApiError(409, "salesOps.importOlder");
    };

    if (review === null) {
      const previous = (await storage.read("followUp")).salesOperationsInvoiceFollowUp;
      checkPeriod(previous);
      return {
        ok: true,
        review: reviewToken(previous),
        previous: previous ?? null,
        next,
        unchanged: unchanged(previous),
      };
    }

    return storage.transaction(async (state) => {
      const actor = state.users.find(
        (candidate) =>
          candidate.id === user.id &&
          candidate.sessionVersion === user.sessionVersion,
      );
      if (!actor || !canPublishOperationsInvoiceFollowUp(actor))
        throw new ApiError(403, "common.noAccess");
      const previous = state.salesOperationsInvoiceFollowUp;
      if (unchanged(previous))
        return { ok: true, data: previous, unchanged: true };
      if (review !== reviewToken(previous))
        throw new ApiError(409, "salesOps.importRefresh");
      checkPeriod(previous);
      await archiveWorkbook(bytes);
      state.salesOperationsInvoiceFollowUp = next;
      const id = randomUUID();
      state.audit.push({
        id,
        at: new Date().toISOString(),
        actor: actor.id,
        action: "publish-sales-operations-invoice-follow-up",
        subject: `DDC+DEHK/${next.period}/${next.source.fingerprint}`,
      });
      return { ok: true, data: next, unchanged: false };
    }, "followUp");
  });
}

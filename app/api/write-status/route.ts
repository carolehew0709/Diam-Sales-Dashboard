import { api, ApiError, sameOrigin } from "@/lib/auth";
import { receiptKey } from "@/lib/write-receipt";
import { findReceipt } from "@/lib/storage";

export async function GET(request: Request) {
  return api(async () => {
    sameOrigin(request);
    const key = receiptKey(request);
    if (!key) throw new ApiError(400, "Missing operation identifier");
    const receipt = await findReceipt(key);
    return {
      ok: true,
      committed: Boolean(receipt),
      batchId: receipt?.batchId,
      recordId: receipt?.recordId,
    };
  });
}

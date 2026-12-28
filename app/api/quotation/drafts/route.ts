import { api, ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { canAccessModule } from "@/lib/permissions";
import { getQuotationDraft, listQuotationDrafts, saveQuotationDraft } from "@/lib/quotation-draft-storage";
import { isQuotationDraftState, quotationIdentity, quotationStateLimit, quotationWorkbookLimit } from "@/lib/quotation-drafts";
import { storageStatus } from "@/lib/storage";

export const dynamic = "force-dynamic";

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

async function owner() {
  const user = await currentUser();
  if (!canAccessModule(user, "quotation") || user.systemIdentity) throw new ApiError(403, "No quotation access");
  return user.id;
}

export function GET(request: Request) {
  return api(async () => {
    const ownerId = await owner();
    const id = new URL(request.url).searchParams.get("id");
    if (id === null) return { ok: true, drafts: await listQuotationDrafts(ownerId), writable: storageStatus().writable };
    if (!idPattern.test(id)) throw new ApiError(400, "Invalid draft ID");
    const draft = await getQuotationDraft(ownerId, id);
    if (!draft) throw new ApiError(404, "Quotation draft not found");
    return { ok: true, draft };
  });
}

export function POST(request: Request) {
  return api(async () => {
    sameOrigin(request);
    const ownerId = await owner();
    if (!storageStatus().writable) throw new ApiError(503, "Persistent quotation storage unavailable");
    if (Number(request.headers.get("content-length")) > quotationWorkbookLimit + quotationStateLimit + 4096) {
      throw new ApiError(413, "Quotation draft exceeds the size limit");
    }
    const form = await request.formData().catch(() => { throw new ApiError(400, "Invalid quotation draft form"); });
    const id = form.get("id");
    const title = form.get("title");
    const previousRevision = form.get("revision");
    const serialized = form.get("state");
    const file = form.get("workbook");
    if (typeof id !== "string" || !idPattern.test(id) || typeof title !== "string" || !title.trim() || title.length > 200 ||
      typeof previousRevision !== "string" || !/^\d{1,9}$/.test(previousRevision) ||
      typeof serialized !== "string" || (file !== null && !(file instanceof File))) {
      throw new ApiError(400, "Invalid quotation draft details");
    }
    if (Buffer.byteLength(serialized) > quotationStateLimit || (file instanceof File && file.size > quotationWorkbookLimit)) {
      throw new ApiError(413, "Quotation draft exceeds the size limit");
    }
    let state: unknown;
    try { state = JSON.parse(serialized); } catch { throw new ApiError(400, "Invalid draft data"); }
    if (!isQuotationDraftState(state)) throw new ApiError(400, "Invalid draft data");
    const revision = Number(previousRevision);
    const copyFrom = form.get("copyFrom");
    let workbook = file instanceof File ? Buffer.from(await file.arrayBuffer()) : undefined;
    if (copyFrom !== null) {
      if (typeof copyFrom !== "string" || !idPattern.test(copyFrom) || copyFrom === id || revision !== 0 || file || !state.version)
        throw new ApiError(400, "Invalid version source");
      const original = await getQuotationDraft(ownerId, copyFrom);
      if (!original) throw new ApiError(404, "Quotation draft not found");
      if (String(original.revision) !== form.get("copyRevision") ||
          original.state.fileName !== state.fileName || quotationIdentity(original.title, original.state).version === state.version)
        throw new ApiError(409, "Quotation version conflict");
      state.seriesId = original.state.seriesId ?? original.id;
      workbook = original.workbook ? Buffer.from(original.workbook, "base64") : undefined;
    } else if (revision === 0 && state.version) {
      state.seriesId = id;
    }
    if (revision === 0 && Boolean(state.fileName) !== Boolean(workbook)) throw new ApiError(400, "Missing draft workbook");
    if (workbook && (workbook.length < 4 || workbook[0] !== 0x50 || workbook[1] !== 0x4b)) {
      throw new ApiError(400, "Invalid draft workbook");
    }
    const draft = await saveQuotationDraft(ownerId, { id, title: title.trim(), revision, state, workbook });
    if (!draft) throw new ApiError(409, "Quotation draft changed elsewhere");
    return { ok: true, draft };
  });
}

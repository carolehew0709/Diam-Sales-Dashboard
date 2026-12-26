import { ApiError } from "./auth";
import {
  canEditEngineeringTeam,
  isEngineeringTeamId,
} from "./engineering-access";
import {
  engineeringExcelContentType,
  engineeringMacroContentType,
  engineeringUploadHeaders,
  engineeringWorkbookContentType,
  engineeringWorkbookMaxBytes,
} from "./engineering-upload";
import { engineeringReportDate } from "./engineering-workbook";
import type { User } from "./types";

const multipartOverheadBytes = 8192;

function uploadMetadata(
  user: User,
  fileName: string,
  team: unknown,
  reportDate: unknown,
) {
  if (!engineeringWorkbookContentType(fileName))
    throw new ApiError(400, "engineering.importFile");
  if (
    !isEngineeringTeamId(team) ||
    typeof reportDate !== "string" ||
    !engineeringReportDate(reportDate)
  )
    throw new ApiError(400, "engineering.importSelection");
  if (!canEditEngineeringTeam(user, team))
    throw new ApiError(403, "common.noAccess");
  return { fileName, team, reportDate };
}

function bodyReadError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  throw new ApiError(400, "engineering.importFile");
}

function boundedBody(
  requestBody: ReadableStream<Uint8Array>,
  contentType: string,
  maxBytes: number,
) {
  let received = 0;
  const stream = requestBody.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxBytes)
          throw new ApiError(413, "engineering.importTooLarge");
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(stream, { headers: { "Content-Type": contentType } });
}

export async function readEngineeringUpload(request: Request, user: User) {
  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";", 1)[0].trim().toLowerCase();
  const isRaw =
    mediaType === engineeringExcelContentType ||
    mediaType === engineeringMacroContentType;
  if (!isRaw && mediaType !== "multipart/form-data")
    throw new ApiError(400, "engineering.importFile");

  const maxRequestBytes =
    engineeringWorkbookMaxBytes + (isRaw ? 0 : multipartOverheadBytes);
  if (Number(request.headers.get("content-length")) > maxRequestBytes)
    throw new ApiError(413, "engineering.importTooLarge");
  if (!request.body) throw new ApiError(400, "engineering.importFile");

  if (isRaw) {
    let fileName: string;
    try {
      fileName = decodeURIComponent(
        request.headers.get(engineeringUploadHeaders.fileName) ?? "",
      );
    } catch {
      throw new ApiError(400, "engineering.importFile");
    }
    if (mediaType !== engineeringWorkbookContentType(fileName))
      throw new ApiError(400, "engineering.importFile");
    const metadata = uploadMetadata(
      user,
      fileName,
      request.headers.get(engineeringUploadHeaders.team),
      request.headers.get(engineeringUploadHeaders.reportDate),
    );
    const body = boundedBody(request.body, contentType, maxRequestBytes);
    const bytes = Buffer.from(await body.arrayBuffer().catch(bodyReadError));
    if (!bytes.length) throw new ApiError(400, "engineering.importFile");
    return { ...metadata, bytes };
  }

  const body = boundedBody(request.body, contentType, maxRequestBytes);
  const form = await body.formData().catch(bodyReadError);
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    throw new ApiError(400, "engineering.importFile");
  if (file.size > engineeringWorkbookMaxBytes)
    throw new ApiError(413, "engineering.importTooLarge");
  const metadata = uploadMetadata(
    user,
    file.name,
    form.get("team"),
    form.get("reportDate"),
  );
  return {
    ...metadata,
    bytes: Buffer.from(await file.arrayBuffer().catch(bodyReadError)),
  };
}

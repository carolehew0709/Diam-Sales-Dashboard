import assert from "node:assert/strict";
import test from "node:test";
import { readEngineeringUpload } from "../lib/engineering-upload-request";
import {
  engineeringExcelContentType,
  engineeringUploadHeaders,
  engineeringWorkbookMaxBytes,
} from "../lib/engineering-upload";
import type { User } from "../lib/types";

const importUrl = "https://example.test/api/import/analyze?kind=engineering";
const fileName = "D3 工程周报 20261214.xlsx";
const reportDate = "2026-12-14";
const editor: User = {
  id: "engineering-editor",
  name: "Engineering Editor",
  email: "editor@example.test",
  role: "editor",
  region: "APAC",
  crossRegionView: false,
  permissions: {},
  access: { modules: ["engineering-dashboard"], export: false },
  engineeringTeamPermissions: { d3: ["view", "edit"] },
};

function rawUpload(
  body: BodyInit | null,
  overrides: Record<string, string> = {},
) {
  return new Request(importUrl, {
    method: "POST",
    headers: {
      "Content-Type": engineeringExcelContentType,
      [engineeringUploadHeaders.fileName]: encodeURIComponent(fileName),
      [engineeringUploadHeaders.team]: "d3",
      [engineeringUploadHeaders.reportDate]: reportDate,
      ...overrides,
    },
    body,
  });
}

function multipartUpload(contents: Uint8Array<ArrayBuffer>) {
  const form = new FormData();
  form.set("team", "d3");
  form.set("reportDate", reportDate);
  form.set(
    "file",
    new File([contents], fileName, { type: engineeringExcelContentType }),
  );
  return new Request(importUrl, { method: "POST", body: form });
}

test("binary engineering upload preserves the encoded name and accepts the exact 33 MiB limit", async () => {
  const bytes = new Uint8Array(engineeringWorkbookMaxBytes);
  bytes[0] = 1;
  bytes[bytes.length - 1] = 2;
  const parsed = await readEngineeringUpload(rawUpload(bytes), editor);
  assert.equal(parsed.fileName, fileName);
  assert.equal(parsed.team, "d3");
  assert.equal(parsed.reportDate, reportDate);
  assert.equal(parsed.bytes.length, 33 * 1024 * 1024);
  assert.equal(parsed.bytes[0], 1);
  assert.equal(parsed.bytes[parsed.bytes.length - 1], 2);
});

test("engineering uploads enforce both declared and consumed limits", async () => {
  const oversized = { status: 413, message: "engineering.importTooLarge" };
  await assert.rejects(
    readEngineeringUpload(
      rawUpload("x", {
        "Content-Length": String(engineeringWorkbookMaxBytes + 1),
      }),
      editor,
    ),
    oversized,
  );
  const raw = rawUpload(new Uint8Array(engineeringWorkbookMaxBytes + 1));
  assert.equal(raw.headers.has("content-length"), false);
  await assert.rejects(readEngineeringUpload(raw, editor), oversized);
  await assert.rejects(
    readEngineeringUpload(
      multipartUpload(new Uint8Array(engineeringWorkbookMaxBytes + 1)),
      editor,
    ),
    oversized,
  );
});

test("engineering upload still reads the original multipart fields", async () => {
  const parsed = await readEngineeringUpload(
    multipartUpload(Uint8Array.of(1, 2, 3)),
    editor,
  );
  assert.deepEqual(parsed, {
    fileName,
    reportDate,
    team: "d3",
    bytes: Buffer.from([1, 2, 3]),
  });
});

test("binary engineering uploads distinguish invalid files, dates, and Team permissions", async () => {
  const invalidFile = { status: 400, message: "engineering.importFile" };
  for (const request of [
    rawUpload(null),
    rawUpload(""),
    rawUpload("data", { [engineeringUploadHeaders.fileName]: "%zz" }),
    rawUpload("data", {
      [engineeringUploadHeaders.fileName]:
        encodeURIComponent("../project.xlsx"),
    }),
    rawUpload("data", { [engineeringUploadHeaders.fileName]: "project.csv" }),
  ])
    await assert.rejects(readEngineeringUpload(request, editor), invalidFile);

  await assert.rejects(
    readEngineeringUpload(
      rawUpload("data", {
        [engineeringUploadHeaders.reportDate]: "2026-02-30",
      }),
      editor,
    ),
    { status: 400, message: "engineering.importSelection" },
  );

  const denied = rawUpload("data", {
    [engineeringUploadHeaders.team]: "fenty",
  });
  await assert.rejects(readEngineeringUpload(denied, editor), {
    status: 403,
    message: "common.noAccess",
  });
  assert.equal(denied.bodyUsed, false);
});

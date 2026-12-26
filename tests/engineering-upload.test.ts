import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CFB } from "xlsx";
import { engineeringArchivePart } from "../lib/engineering-archive";
import { repackEngineeringUpload } from "../lib/engineering-repack";
import { engineeringDirectory } from "../lib/engineering-zip";
import { readEngineeringUpload } from "../lib/engineering-upload-request";
import {
  engineeringExcelContentType,
  engineeringMacroContentType,
  engineeringUploadHeaders,
  engineeringWorkbookContentType,
  engineeringWorkbookMaxBytes,
} from "../lib/engineering-upload";
import { archiveWorkbook } from "../lib/workbook-intake";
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

function multipartUpload(contents: Uint8Array<ArrayBuffer>, name = fileName) {
  const form = new FormData();
  form.set("team", "d3");
  form.set("reportDate", reportDate);
  form.set(
    "file",
    new File([contents], name, {
      type: engineeringWorkbookContentType(name) ?? "",
    }),
  );
  return new Request(importUrl, { method: "POST", body: form });
}

test("binary engineering upload preserves the encoded name and accepts the exact 40 MiB limit", async () => {
  const bytes = new Uint8Array(engineeringWorkbookMaxBytes);
  bytes[0] = 1;
  bytes[bytes.length - 1] = 2;
  const parsed = await readEngineeringUpload(rawUpload(bytes), editor);
  assert.equal(parsed.fileName, fileName);
  assert.equal(parsed.team, "d3");
  assert.equal(parsed.reportDate, reportDate);
  assert.equal(parsed.bytes.length, 40 * 1024 * 1024);
  assert.equal(parsed.bytes[0], 1);
  assert.equal(parsed.bytes[parsed.bytes.length - 1], 2);
});

test("Engineering accepts .xlsm in both upload formats and stores the workbook unchanged with its own extension", async () => {
  const name = "D3 自动归档.XLSM";
  const data = Uint8Array.of(80, 75, 3, 4, 23);
  assert.equal(
    engineeringWorkbookContentType(name),
    engineeringMacroContentType,
  );
  for (const request of [
    rawUpload(data, {
      "Content-Type": "application/vnd.ms-excel.sheet.macroEnabled.12",
      [engineeringUploadHeaders.fileName]: encodeURIComponent(name),
    }),
    multipartUpload(data, name),
  ]) {
    const parsed = await readEngineeringUpload(request, editor);
    assert.deepEqual(parsed, {
      fileName: name,
      reportDate,
      team: "d3",
      bytes: Buffer.from(data),
    });
  }

  const prior = process.env.DIAM_IMPORT_ARCHIVE;
  const root = await mkdtemp(join(tmpdir(), "engineering-archive-test-"));
  try {
    process.env.DIAM_IMPORT_ARCHIVE = root;
    const content = Buffer.from(data);
    const hash = await archiveWorkbook(content, "xlsm");
    assert.deepEqual(await readFile(join(root, hash + ".xlsm")), content);
    await assert.rejects(readFile(join(root, hash + ".xlsx")), {
      code: "ENOENT",
    });
    const legacy = await archiveWorkbook(content);
    assert.deepEqual(await readFile(join(root, legacy + ".xlsx")), content);
  } finally {
    if (prior === undefined) delete process.env.DIAM_IMPORT_ARCHIVE;
    else process.env.DIAM_IMPORT_ARCHIVE = prior;
    await rm(root, { recursive: true, force: true });
  }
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

test("oversized Engineering files are repacked only when every part survives and the result fits", async () => {
  const workbook = CFB.utils.cfb_new();
  const contents = {
    "xl/workbook.xml": Buffer.from("<workbook/>"),
    "xl/worksheets/sheet1.xml": Buffer.from(
      "<sheet>" + "X".repeat(8192) + "</sheet>",
    ),
    "xl/vbaProject.bin": Buffer.from([0, 255, 42, 91]),
    "xl/media/image1.png": Buffer.alloc(10240, 3),
  };
  for (const [name, data] of Object.entries(contents))
    CFB.utils.cfb_add(workbook, name, data);
  const raw = CFB.write(workbook, {
    type: "buffer",
    fileType: "zip",
    compression: false,
  }) as Buffer;
  const input = new File([Uint8Array.from(raw)], "Engineering.xlsm", {
    type: engineeringMacroContentType,
  });
  assert.equal(await repackEngineeringUpload(input, input.size), input);
  const compressed = await repackEngineeringUpload(input, 4096);
  assert.ok(compressed.size <= 4096);
  assert.equal(compressed.name, input.name);
  assert.equal(compressed.type, input.type);
  const packed = Buffer.from(await compressed.arrayBuffer());
  for (const [name, expected] of Object.entries(contents))
    assert.deepEqual(engineeringArchivePart(packed, name), expected);
  assert.deepEqual(Buffer.from(await input.arrayBuffer()), raw);
  await assert.rejects(
    repackEngineeringUpload(input, 20),
    /engineering.importTooLarge/,
  );

  const { entries } = engineeringDirectory(raw, raw.length);
  const sheet = entries.get("xl/worksheets/sheet1.xml")!;
  const badCrc = Uint8Array.from(raw);
  badCrc[sheet.start] ^= 1;
  const badOffset = Buffer.from(raw);
  badOffset.writeUInt32LE(raw.length, sheet.central + 42);
  for (const broken of [badCrc, Uint8Array.from(badOffset)]) {
    await assert.rejects(
      repackEngineeringUpload(new File([broken], input.name), 4096),
      /engineering.importTooLarge/,
    );
  }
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
    rawUpload("data", { [engineeringUploadHeaders.fileName]: "project.xlsm" }),
    rawUpload("data", { "Content-Type": engineeringMacroContentType }),
    multipartUpload(Uint8Array.of(1), "~$D3.xlsm"),
    multipartUpload(Uint8Array.of(1), "D3.xlsb"),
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

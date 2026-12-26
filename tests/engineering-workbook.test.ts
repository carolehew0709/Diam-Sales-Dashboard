import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import ExcelJS from "exceljs";
import sharp from "sharp";
import * as XLSX from "xlsx";
import {
  engineeringCountdown,
  engineeringItems,
  filterEngineeringItems,
} from "../lib/engineering";
import { parseEngineeringWorkbook } from "../lib/engineering-workbook";

const sampleDirectory = process.env.DIAM_ENGINEERING_SAMPLE_DIR;
const dateSerial = (day: string) =>
  (Date.parse(day) - Date.parse("1899-12-30")) / 86_400_000;

const detailName = "SH欧莱雅工程组项目明细";
const archiveName = "已完成";

function workbook(
  detailName = "SH欧莱雅工程组项目明细（11月）",
  configure?: (book: XLSX.WorkBook, sheet: XLSX.WorkSheet) => void,
) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Team项目进度管理简报-12/01"],
    [],
    [
      "项目编号",
      "市 场",
      "项目类型",
      "项目类型（描述）",
      "项目照片1",
      "项目照片2",
      "每周重点更新12/01",
      "工程师",
      "工程师邮箱",
      "TD",
      "VM/刀版/POG",
      "BOM预计时间",
      "工程状态",
      "完成倒计时\n（含加工）12/01",
      "时间节点（看样/出货/其他）",
      "状态和时间",
      "状态归类",
      "已完成日期",
      "备注",
      "项目编号（展开·联动用）",
    ],
    [
      "P-1",
      "APAC",
      "Sample",
      "Original description",
      null,
      null,
      "Ready to review",
      "Engineer A",
      "synthetic@example.invalid",
      "TD",
      "VM",
      null,
      "制作中",
      25,
      null,
      "正常",
      "正常",
      null,
      "Evidence",
      "P-1",
    ],
    [
      "P-1",
      "APAC",
      "Sample",
      null,
      null,
      null,
      null,
      "Engineer B",
      null,
      null,
      null,
      null,
      "已完成",
      "已完成",
      "已完成",
      "已完成",
      "已完成",
      null,
      null,
      "P-1",
    ],
    [
      null,
      "APAC",
      "Sample",
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      "已完成",
      "已完成",
      "已完成",
      "已完成",
      "已完成",
      null,
      null,
      "P-1",
    ],
    [
      "P-2",
      "APAC",
      "Sample",
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      "暂停/延期",
      null,
      17,
      null,
      "待定",
      null,
      null,
      "P-2",
    ],
    [null, null, "Orphan detail"],
    [
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      "待定",
      null,
      "待定",
      "待定",
    ],
  ]);
  sheet.L4 = { t: "n", v: dateSerial("2026-12-02"), z: "yyyy/mm/dd" };
  sheet.O4 = { t: "n", v: dateSerial("2026-12-04"), z: "yyyy/mm/dd" };
  sheet.R5 = { t: "n", v: dateSerial("2026-11-25"), z: "yyyy/mm/dd" };
  sheet.R6 = {
    t: "n",
    v: dateSerial("2026-12-01"),
    z: "yyyy/mm/dd",
    f: 'IF(M6="已完成",IF(R6="",TODAY(),R6),"")',
  };
  XLSX.utils.book_append_sheet(book, sheet, detailName);
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([["Independent counts only"], ["P-3"]]),
    "已完成",
  );
  configure?.(book, sheet);
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function archiveWorkbook(
  configure?: (
    detail: XLSX.WorkSheet,
    archive: XLSX.WorkSheet,
    book: XLSX.WorkBook,
  ) => void,
  bookType: "xlsm" | "xlsx" = "xlsm",
) {
  const book = XLSX.read(workbook(detailName), {
    type: "buffer",
    cellNF: true,
  });
  const detail = book.Sheets[detailName];
  const archive = structuredClone(detail);
  for (const sheet of [detail, archive]) {
    for (const key of Object.keys(sheet)) {
      if (Number(key.match(/^(?:[A-Z]+)(\d+)$/)?.[1]) > 4) delete sheet[key];
    }
    sheet["!ref"] = "A1:W4";
    sheet.W3 = { t: "s", v: "DIAM_ARCHIVE_V1" };
  }
  detail.W4 = { t: "s", v: "row-1" };
  archive.W4 = { t: "s", v: "row-2" };
  archive.M4 = { t: "s", v: "已完成" };
  archive.H4 = { t: "s", v: "Engineer B" };
  archive.R4 = { t: "n", v: dateSerial("2026-11-29"), z: "yyyy/mm/dd" };
  book.Sheets[archiveName] = archive;
  XLSX.utils.book_append_sheet(book, structuredClone(archive), "全量统计源");
  XLSX.utils.book_set_sheet_visibility(book, 2, 2);
  configure?.(detail, archive, book);
  return XLSX.write(book, { type: "buffer", bookType }) as Buffer;
}

function parseArchive(bytes: Buffer, ext = "xlsm") {
  return parseEngineeringWorkbook(
    bytes,
    `SH Loreal 20261225.${ext}`,
    "sh-loreal",
    "2026-12-21",
  );
}

test("Engineering dual sources retain repeated project numbers and distinct sheet/row evidence across Save As formats", async () => {
  for (const type of ["xlsm", "xlsx"] as const) {
    const { snapshot, findings, sheets } = await parseArchive(
      archiveWorkbook(undefined, type),
      type,
    );
    assert(!findings.some((f) => f.severity === "error"));
    assert.equal(snapshot.reportDate, "2026-12-21");
    assert.equal(snapshot.rows.length, 2);
    assert.equal(sheets[0].rows, 1);
    assert.equal(sheets[1].rows, 1);
    assert.equal(sheets[1].kind, "Engineering archive");
    assert.deepEqual(
      snapshot.rows.map(
        ({ sourceSheet, sourceRow, archiveId, projectNumber, engineer }) => [
          sourceSheet,
          sourceRow,
          archiveId,
          projectNumber,
          engineer,
        ],
      ),
      [
        [detailName, 4, "row-1", "P-1", "Engineer A"],
        [archiveName, 4, "row-2", "P-1", "Engineer B"],
      ],
    );
    assert.notEqual(snapshot.rows[0].id, snapshot.rows[1].id);
    const items = engineeringItems([snapshot], "2026-12-25");
    assert.equal(filterEngineeringItems(items, { view: "team" }).length, 2);
    const completed = filterEngineeringItems(items, { view: "completed" });
    assert.equal(completed.length, 1);
    assert.equal(completed[0].row.completedDate, "2026-11-29");
    assert.equal(completed[0].countdown.status, "completed");
  }
});

test("Engineering accepts all projects moved out of the detail tab and restoration to an empty archive", async () => {
  for (const done of [true, false]) {
    const { snapshot, findings } = await parseArchive(
      archiveWorkbook((detail, archive) => {
        (done ? detail : archive)["!ref"] = "A1:W3";
      }),
    );
    assert(!findings.some((f) => f.severity === "error"));
    assert.equal(snapshot.rows.length, 1);
    assert.equal(snapshot.rows[0].sourceSheet, done ? archiveName : detailName);
  }
});

test("Engineering never infers a parent across archive moves and flags unfinished automation for review", async () => {
  const { snapshot, findings } = await parseArchive(
    archiveWorkbook((detail) => {
      delete detail.W4;
      detail.M4 = { t: "s", v: "已完成" };
      detail["!ref"] = "A1:W5";
      detail.C5 = { t: "s", v: "orphan" };
      detail.T5 = { t: "s", v: "P-1" };
    }),
  );
  assert(!findings.some((f) => f.severity === "error"));
  assert(snapshot.rows[0].review.includes("missingArchiveId"));
  assert(snapshot.rows[0].review.includes("pendingArchive"));
  assert(snapshot.rows[0].review.includes("missingCompletionDate"));
  assert.equal(snapshot.rows[0].completedDate, null);
  assert.equal(snapshot.rows[1].parentSourceRow, null);
  assert(snapshot.rows[1].review.includes("unlinkedProjectRow"));
  assert.equal(engineeringItems([snapshot], "2026-12-25").length, 2);
});

test("Engineering rejects incomplete archive pairs, duplicate identifiers and inconsistent completed records", async () => {
  const template = "engineeringArchiveTemplate";
  const invalid: [
    string,
    NonNullable<Parameters<typeof archiveWorkbook>[0]>,
  ][] = [
    [
      template,
      (detail) => {
        delete detail.W3;
      },
    ],
    [
      template,
      (_, archive) => {
        delete archive.W3;
      },
    ],
    [
      template,
      (_, archive) => {
        archive.W3.v = "DIAM_ARCHIVE_V2";
      },
    ],
    [
      template,
      (_, archive) => {
        delete archive.H3;
      },
    ],
    [
      template,
      (_, archive) => {
        delete archive.F3;
      },
    ],
    [
      template,
      (_, archive) => {
        archive.W4.f = '"row-2"';
      },
    ],
    [
      template,
      (_, __, book) => XLSX.utils.book_set_sheet_visibility(book, 1, 1),
    ],
    [
      "engineeringArchiveDuplicate",
      (_, archive) => {
        archive.W4.v = " ROW-1 ";
      },
    ],
    [
      "engineeringArchiveDuplicate",
      (detail) => {
        detail["!ref"] = "A1:W5";
        detail.A5 = { t: "s", v: "P-2" };
        detail.W5 = { t: "s", v: "row-1" };
      },
    ],
    [
      "engineeringArchiveStage",
      (_, archive) => {
        archive.M4.v = "制作中";
      },
    ],
  ];
  for (const [error, configure] of invalid) {
    const { snapshot, findings, photos } = await parseArchive(
      archiveWorkbook(configure, "xlsx"),
      "xlsx",
    );
    assert.equal(
      findings.find((f) => f.severity === "error")?.code,
      error,
      configure.toString(),
    );
    assert.deepEqual(snapshot.rows, []);
    assert.deepEqual(photos, []);
  }
  const unmarked = await parseArchive(workbook(detailName));
  assert.equal(unmarked.findings[0].code, template);
});

test("Engineering photos at the same cell in different tabs stay on their own row", async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(
    Uint8Array.from(archiveWorkbook(undefined, "xlsx")).buffer,
  );
  for (const [name, width] of [
    [detailName, 12],
    [archiveName, 24],
  ] as const) {
    const buffer = await sharp({
      create: { width, height: 16, channels: 3, background: "navy" },
    })
      .png()
      .toBuffer();
    const photo = book.addImage({
      extension: "png",
      base64: buffer.toString("base64"),
    });
    book.getWorksheet(name)!.addImage(photo, {
      tl: { col: 4, row: 3 },
      ext: { width: 12, height: 10 },
    });
  }
  const { snapshot, photos, findings } = await parseArchive(
    Buffer.from(await book.xlsx.writeBuffer()),
    "xlsx",
  );
  assert(!findings.some((f) => f.severity === "error"));
  assert.equal(photos.length, 2);
  assert.notEqual(photos[0].id, photos[1].id);
  for (const [index, row] of snapshot.rows.entries()) {
    assert.deepEqual(row.photos, [{ cell: "E4", id: photos[index].id }]);
    assert.equal(
      (await sharp(photos[index].bytes).metadata()).width,
      index ? 24 : 12,
    );
  }
});

test("Engineering detail retains duplicate row assignments, follows T and rejects dates without reliable evidence", async () => {
  const { snapshot, findings, sheets } = await parseEngineeringWorkbook(
    workbook(),
    "SH Loreal sample 20261130.xlsx",
    "sh-loreal",
    "2026-11-30",
  );
  assert.equal(snapshot.calculatedDate, "2026-12-01");
  assert.equal(sheets[0].rows, 5);
  assert.equal(snapshot.rows.length, 5);
  const [first, second, linked, paused, orphan] = snapshot.rows;
  assert.equal(first.sourceRow, 4);
  assert.equal(first.projectNumber, second.projectNumber);
  assert.notEqual(first.id, second.id);
  assert.equal(first.engineer, "Engineer A");
  assert.equal(second.engineer, "Engineer B");
  assert.equal(first.typeDescription, "Original description");
  assert.equal(first.bomDate, "2026-12-02");
  assert.equal(first.milestoneDate, "2026-12-04");
  assert.equal(first.sourceCountdown, "25");
  assert.equal(first.sourceTiming, "正常");
  assert.equal(second.completedDate, "2026-11-25");
  assert.equal(linked.projectNumber, null);
  assert.equal(linked.parentProjectNumber, "P-1");
  assert.equal(linked.parentSourceRow, second.sourceRow);
  assert.equal(linked.completedDate, null);
  assert.ok(linked.review.includes("missingCompletionDate"));
  assert.equal(paused.engineer, null);
  assert.equal(paused.milestoneDate, null);
  assert.ok(paused.review.includes("invalidMilestoneDate"));
  assert.ok(orphan.review.includes("unlinkedProjectRow"));
  assert.ok(
    findings.some((finding) => finding.code === "engineeringPeriodMismatch"),
  );
  assert.ok(!JSON.stringify(snapshot).includes("@example.invalid"));
});

test("Engineering recognizes the revised SH Loreal detail tab independently of the template date", async () => {
  const name = "项目进度明细（新版）";
  const fileName = "SH Loreal template 20261225.xlsx";
  const bytes = workbook(name, (_, sheet) => {
    sheet.D3.v = "项目照片1";
    sheet.E3.v = "项目照片2";
    sheet.F3.v = "项目照片3";
    delete sheet.D4;
    sheet.A1.v = "Team项目进度管理简报-12/25";
    sheet.G3.v = "每周重点更新12/25";
    sheet.N3.v = "完成倒计时\n（含加工）12/25";
  });
  const { snapshot, findings } = await parseEngineeringWorkbook(
    bytes,
    fileName,
    "sh-loreal",
    "2026-12-21",
  );
  assert.ok(!findings.some(({ severity }) => severity === "error"));
  assert.equal(snapshot.sheet, name);
  assert.equal(snapshot.fileName, fileName);
  assert.equal(snapshot.rows.length, 5);
  assert.equal(snapshot.rows[0].typeDescription, null);
  assert.equal(snapshot.rows[2].parentSourceRow, 5);
  assert.equal(snapshot.reportDate, "2026-12-21");
  assert.equal(snapshot.calculatedDate, "2026-12-25");
  assert.deepEqual(
    findings.find(({ code }) => code === "engineeringPeriodMismatch")?.params,
    {
      reportDate: "2026-12-21",
      fileDate: "2026-12-25",
      calculatedDate: "2026-12-25",
    },
  );
});

test("Engineering still requires a unique visible detail tab with complete headers", async () => {
  const name = "项目进度明细（新版）";
  for (const bytes of [
    workbook(name + "备份"),
    workbook(name, (book) => XLSX.utils.book_set_sheet_visibility(book, 0, 1)),
    workbook(name, (_, sheet) => {
      delete sheet.M3;
    }),
    workbook(name, (book, sheet) => {
      XLSX.utils.book_append_sheet(book, sheet, "SH欧莱雅工程组项目明细");
    }),
  ]) {
    const { snapshot, findings } = await parseEngineeringWorkbook(
      bytes,
      "SH Loreal sample.xlsx",
      "sh-loreal",
      "2026-12-21",
    );
    assert.equal(findings[0]?.code, "engineeringDetailTemplate");
    assert.equal(findings[0]?.severity, "error");
    assert.deepEqual(snapshot.rows, []);
  }
});

test("Engineering flags only reliable completions after the cutoff and preserves the source stage and date", async () => {
  const bytes = workbook();
  for (const cutoff of ["2026-11-24", "2026-11-25", "2026-11-26"]) {
    const { snapshot } = await parseEngineeringWorkbook(
      bytes,
      "SH Loreal sample.xlsx",
      "sh-loreal",
      cutoff,
    );
    const [, completed, linked] = snapshot.rows;
    assert.equal(completed.stage, "已完成");
    assert.equal(completed.completedDate, "2026-11-25");
    assert.equal(
      completed.review.includes("completionAfterCutoff"),
      cutoff === "2026-11-24",
    );
    assert.deepEqual(linked.review, ["missingCompletionDate"]);
  }
});

test("Engineering review uses the rightmost valid filename date alongside the selected report date", async () => {
  const { snapshot, findings } = await parseEngineeringWorkbook(
    workbook(),
    "SH Loreal template 20261208 report 20261214 (invalid 2026-02-30).xlsx",
    "sh-loreal",
    "2026-12-14",
  );
  assert.equal(snapshot.reportDate, "2026-12-14");
  assert.equal(snapshot.calculatedDate, "2026-12-01");
  const periodReview = findings.find(
    (finding) => finding.code === "engineeringPeriodMismatch",
  );
  assert.equal(periodReview?.severity, "review");
  assert.deepEqual(periodReview?.params, {
    reportDate: "2026-12-14",
    fileDate: "2026-12-14",
    calculatedDate: "2026-12-01",
  });
});

test("Engineering analysis rejects a mismatched Team and invalid report date before returning row data", async () => {
  const bytes = workbook();
  const wrongTeam = await parseEngineeringWorkbook(
    bytes,
    "upload.xlsx",
    "fr",
    "2026-11-30",
  );
  assert.ok(
    wrongTeam.findings.some(
      (finding) =>
        finding.severity === "error" &&
        finding.code === "engineeringTeamMismatch",
    ),
  );
  assert.deepEqual(wrongTeam.snapshot.rows, []);
  assert.deepEqual(wrongTeam.photos, []);
  await assert.rejects(
    parseEngineeringWorkbook(bytes, "upload.xlsx", "sh-loreal", "2026-02-30"),
    /report date/,
  );
});

test(
  "FR and SH Loreal reconcile to their two source templates in the private sample directory",
  {
    skip: !sampleDirectory,
  },
  async () => {
    const directory = sampleDirectory!;
    const files = await readdir(directory);
    const sources = [
      {
        team: "fr",
        prefix: "FR",
        date: "2026-11-30",
        primary: 53,
        continuation: 13,
        complete: 13,
        dated: 9,
        buckets: [4, 0, 3, 2, 2, 29, 10, 1, 2],
      },
      {
        team: "sh-loreal",
        prefix: "SH Loreal",
        date: "2026-11-24",
        primary: 11,
        continuation: 9,
        complete: 1,
        dated: 0,
        buckets: [2, 0, 3, 0, 5, 1, 0, 0, 0],
      },
    ] as const;
    for (const expected of sources) {
      const name = files.find(
        (file) => file.startsWith(expected.prefix) && file.endsWith(".xlsx"),
      );
      assert.ok(name, `Missing private ${expected.team} sample`);
      const { snapshot, findings } = await parseEngineeringWorkbook(
        await readFile(join(directory, name)),
        name,
        expected.team,
        expected.date,
      );
      assert.ok(
        !findings.some((finding) => finding.severity === "error"),
        expected.team,
      );
      const primary = snapshot.rows.filter((row) => row.projectNumber !== null);
      assert.equal(primary.length, expected.primary);
      assert.equal(
        snapshot.rows.filter((row) => row.parentSourceRow).length,
        expected.continuation,
      );
      assert.equal(
        snapshot.rows.filter((row) => row.stage === "已完成").length,
        expected.complete,
      );
      assert.equal(
        snapshot.rows.filter((row) => row.completedDate).length,
        expected.dated,
      );
      const buckets = primary.map(
        (row) => engineeringCountdown(row, expected.date).bucket,
      );
      const sourceBucketOrder = [
        "days0to7",
        "days8to15",
        "days16to30",
        "days31plus",
        "overdue",
        "pending",
        "completed",
        "paused",
        "cancelled",
      ];
      assert.deepEqual(
        sourceBucketOrder.map(
          (bucket) => buckets.filter((value) => value === bucket).length,
        ),
        expected.buckets,
      );
    }
  },
);

import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import * as XLSX from "xlsx";
import { engineeringCountdown } from "../lib/engineering";
import { parseEngineeringWorkbook } from "../lib/engineering-workbook";

const sampleDirectory = process.env.DIAM_ENGINEERING_SAMPLE_DIR;
const dateSerial = (day: string) =>
  (Date.parse(day) - Date.parse("1899-12-30")) / 86_400_000;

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

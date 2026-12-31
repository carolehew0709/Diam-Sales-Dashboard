import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import {
  parsePipelineWorkbook,
  validPipelineDate,
} from "../lib/pipeline-workbook";
import {
  isPipelineExternalCustomer,
  pipelineFilters,
  pipelineForWeek,
  pipelineIncomeKEUR,
  pipelineMovement,
  pipelineRows,
  pipelineTotals,
  weekLabel,
  weekStart,
  type PipelineSnapshot,
} from "../lib/pipeline";
import type { User } from "../lib/types";

const headings = [
  "商机编号",
  "商机名称",
  "项目编号.项目编码",
  "组织",
  "商业状态",
  "结算币别.名称",
  "预计收入",
  "制单时间",
  "输赢日期",
  "销售组",
  "客户",
  "品牌.名称",
  "币别.名称",
  "销售阶段进度条",
  "重点项目",
];
const rows = [
  [
    "A",
    "Alpha",
    "P",
    "DEHK",
    "执行中",
    "欧元",
    50,
    "2026-10-29",
    "",
    "Team",
    "",
    "Brand",
    "美元",
    "🔵报价",
    "是",
  ],
  [
    "B",
    "Beta",
    "P",
    "DEHK",
    "输单",
    "欧元",
    null,
    "2026-11-02",
    "2026-11-16",
    "Team",
    "",
    "Brand",
  ],
  [
    "C",
    "Other",
    "Q",
    "迪亚姆展示设备（昆山）有限公司",
    "赢单",
    "人民币",
    0,
    "2026-11-16",
    "",
    "Team",
    "Customer",
    "Brand",
  ],
];

function workbook(
  records: (string | number | null)[][] = rows,
  columns = headings,
) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([columns, ...records]),
    "列表数据",
  );
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("CRM team, brand group and brand use separately supplied fields", () => {
  const first = headings.map((_, index) =>
    index === 9 ? "Lynn Team" : (rows[0][index] ?? null),
  );
  const second = headings.map((_, index) =>
    index === 9 ? "Panny Team-S" : (rows[2][index] ?? null),
  );
  const parsed = parsePipelineWorkbook(
    workbook(
      [
        [...first, "Lily Team", "Brand Parent"],
        [...second, "", "Brand Parent"],
      ],
      [...headings, "Sales Team", "品牌.分组（所属集团）.名称"],
    ),
    "2026-11-16",
  );
  assert.deepEqual(
    parsed.rows.map(({ team, brand, customerGroup }) => [
      team,
      brand,
      customerGroup,
    ]),
    [
      ["Lily Team", "Brand", "Brand Parent"],
      ["Panny Team-S", "Brand", "Brand Parent"],
    ],
  );
  assert.ok(
    ["", " D3 LLC ", "DIAM Japan K.K.", "DIAM POLAND SP. Z O.O"].every(
      (name) => !isPipelineExternalCustomer(name),
    ),
  );
  assert.equal(isPipelineExternalCustomer("Diamond Beauty"), true);
});

test("ERP administrative statuses stay outside funnel and HKD uses the approved fixed conversion", () => {
  const hkd = [...rows[0]];
  hkd[5] = "港币";
  hkd[6] = 8700;
  const expired = [...rows[1]];
  expired[4] = "失效";
  const approved = [...rows[2]];
  approved[4] = "已审核";
  const parsed = parsePipelineWorkbook(
    workbook([hkd, expired, approved]),
    "2026-11-16",
  );
  assert.deepEqual(parsed.exceptions, { dhk: { 失效: 1 }, ddc: { 已审核: 1 } });
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].currency, "HKD");
  const converted = pipelineIncomeKEUR(pipelineTotals(parsed.rows).amounts);
  assert.ok(converted !== null && Math.abs(converted - 1) < 1e-9);
});

test("Pipeline movement values convert the same dated opportunities used by the counts", () => {
  const [created, lost, recent] = parsePipelineWorkbook(
    workbook(),
    "2026-11-16",
  ).rows;
  const result = pipelineMovement(
    [
      { ...created, amount: 2000 },
      { ...lost, currency: "USD", amount: 1100 },
      { ...recent, amount: 7700 },
      { ...lost, id: "missing", decided: "2026-11-15" },
      { ...lost, id: "undated", decided: null, amount: 44_000 },
      { ...recent, id: "future", created: "2026-11-17", amount: 77_000 },
    ],
    "2026-11-16",
  );
  const income = Object.fromEntries(
    Object.entries(result.income).map(([key, value]) => [
      key,
      { ...value, kEUR: Number(value.kEUR?.toFixed(6)) },
    ]),
  );
  assert.deepEqual(income, {
    ytdAdded: { kEUR: 48, missing: 1 },
    ytdLost: { kEUR: 1, missing: 1 },
    weekAdded: { kEUR: 1, missing: 0 },
    weekLost: { kEUR: 1, missing: 0 },
  });
  assert.deepEqual(pipelineMovement([lost], "2026-11-16").income.weekLost, {
    kEUR: null,
    missing: 1,
  });
  assert.deepEqual(pipelineMovement([], "2026-11-16").income.ytdAdded, {
    kEUR: 0,
    missing: 0,
  });
});

test("Pipeline preserves grain, original currency, source filters and missing income", () => {
  const parsed = parsePipelineWorkbook(workbook(), "2026-11-16");
  assert.equal(parsed.currencyConflicts, 1);
  assert.deepEqual(
    parsed.rows.map((row) => [
      row.entityId,
      row.currency,
      row.amount,
      row.customerGroup,
    ]),
    [
      ["dhk", "EUR", 50, "Brand"],
      ["dhk", "EUR", null, "Brand"],
      ["ddc", "RMB", 0, "Brand"],
    ],
  );
  assert.equal(parsed.rows[0].stage, "quote");
  assert.equal(parsed.rows[0].keyProject, true);
  assert.deepEqual(pipelineTotals(parsed.rows), {
    projects: 2,
    opportunities: 3,
    withoutAmount: 1,
    amounts: { EUR: 50, RMB: 0, USD: null },
  });
  assert.throws(
    () => parsePipelineWorkbook(workbook([rows[0], rows[0]]), "2026-11-16"),
    /invalidRow:3/,
  );
  assert.throws(
    () => parsePipelineWorkbook(workbook(), "2026-11-15"),
    /dateBeforeSource:3/,
  );
  assert.equal(validPipelineDate("2026-02-29"), false);
});

test("Pipeline report totals convert settlement currencies without filling missing amounts", () => {
  assert.equal(pipelineIncomeKEUR({ EUR: 2000, RMB: 7700, USD: 1100 }), 4);
  assert.equal(pipelineIncomeKEUR({ EUR: null, RMB: null, USD: null }), null);
  assert.equal(pipelineIncomeKEUR({ EUR: null, RMB: 0, USD: null }), 0);
  assert.equal(pipelineIncomeKEUR({ EUR: null, RMB: -7700, USD: null }), -1);
});

test("Pipeline uses creation and loss dates and only serves authorized weekly snapshots", () => {
  const parsed = parsePipelineWorkbook(workbook(), "2026-11-16");
  const make = (entityId: string, asOf: string): PipelineSnapshot => ({
    entityId,
    asOf,
    id: asOf + entityId,
    fileName: "test.xlsx",
    fingerprint: "synthetic",
    sheet: parsed.sheet,
    rows: parsed.rows.filter(
      (row) => row.entityId === entityId && row.created <= asOf,
    ),
  });
  const snapshots = [
    make("dhk", "2026-10-30"),
    make("dhk", "2026-11-16"),
    make("ddc", "2026-11-16"),
  ];
  const reader: User = {
    id: "viewer",
    name: "Viewer",
    email: "viewer@example.invalid",
    role: "viewer",
    region: "APAC",
    crossRegionView: false,
    permissions: { dhk: ["view"] },
  };
  const data = pipelineForWeek(snapshots, reader, null);
  assert.deepEqual(data.weeks, ["2026-11-16", "2026-10-26"]);
  assert.deepEqual(
    data.current.map((s) => s.entityId),
    ["dhk"],
  );
  assert.equal(data.previous[0].asOf, "2026-10-30");
  const scoped = pipelineRows(data.current, {
    ...pipelineFilters,
    group: "Brand",
    brand: "Brand",
    customer: "__missing__",
  });
  const movement = pipelineMovement(scoped, "2026-11-16");
  assert.deepEqual(
    [
      movement.ytdAdded,
      movement.ytdLost,
      movement.weekAdded,
      movement.weekLost,
    ],
    [2, 1, 0, 1],
  );
  assert.deepEqual(movement.trend.at(-1), {
    week: "2026-11-16",
    added: 2,
    lost: 1,
  });
  assert.equal(
    pipelineForWeek(snapshots, reader, "2026-10-26").current[0].asOf,
    "2026-10-30",
  );
  assert.equal(weekLabel(weekStart("2027-01-01")), "2026 · W53");
  const byWeek = pipelineForWeek([
    make("dhk","2027-01-08"), make("ddc","2027-01-01"),
    make("dhk","2026-12-30"),make("dhk","2026-12-31"),
    make("dhk","2026-12-18")
  ],reader,null,undefined,"week");
  assert.equal(weekLabel(byWeek.week),"2027 · W01");
  assert.deepEqual(byWeek.previous.map(s=>[s.entityId,s.asOf]),[["dhk","2026-12-31"]]);
  assert.equal(pipelineForWeek(snapshots,reader,null,undefined,"week").previous.length,0);
});

test("CRM accepts an unnamed opportunity only with an identifiable named project", () => {
  const row = [...rows[0]];
  row[1] = "";
  assert.throws(() => parsePipelineWorkbook(workbook([row]), "2026-12-18"), /invalidRow/);
  const parsed = parsePipelineWorkbook(
    workbook([[...row, "Project"]], [...headings, "项目编号.项目名称"]),
    "2026-12-18",
  );
  assert.equal(parsed.rows[0].name, "");
  assert.equal(parsed.rows[0].projectName, "Project");
});

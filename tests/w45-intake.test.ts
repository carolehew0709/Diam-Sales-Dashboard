import test from "node:test";
import assert from "node:assert/strict";
import * as X from "xlsx";
import { parseDdcAging } from "../lib/ddc-aging-parser";
import { identifyWorkbook } from "../lib/workbook-intake";
import { orderDimensionColumns } from "../lib/order-dimensions";
import { reviewedPublish } from "./review-helper";
test("W45 explicit Team/Brands and single-Nov header resolve left dimensions", () => {
  assert.deepEqual(
    orderDimensionColumns(
      { B23: { v: "Team" }, C23: { v: "Brands" }, D23: { v: "Nov" } } as any,
      22,
      3,
    ),
    { team: 1, product: 2, shifted: true },
  );
  assert.deepEqual(orderDimensionColumns({ C23: { v: "Nov" } } as any, 22, 3), {
    team: 0,
    product: 1,
    shifted: true,
  });
});
test("recognizes the inserted month at the sales anchor with blank Team and Brands headers", () => {
  const sheet = {
    D23: { v: "Nov" },
    E23: { v: "Order  (Tooling including) to be delivered" },
    F23: { v: "External or Group" },
    G23: { v: "Customers orders" },
    D24: { v: 42 },
  } as Parameters<typeof orderDimensionColumns>[0];
  assert.deepEqual(orderDimensionColumns(sheet, 22, 3), {
    team: 1,
    product: 2,
    shifted: true,
  });
  assert.deepEqual(orderDimensionColumns({ D23: { v: "Nov" } }, 22, 3), {
    team: 3,
    product: 4,
    shifted: false,
  });
});
function book(overrides: Record<string, unknown> = {}) {
  const wb = X.utils.book_new(),
    row = Array(20).fill(null);
  Object.assign(row, {
    2: "迪亚姆展示设备（昆山）有限公司",
    5: "Client",
    6: "人民币",
    9: "INV-1",
    10: "2026-09-01",
    11: "2026-10-01",
    12: 30,
    16: 123,
    17: "Team",
  });
  for (const [k, v] of Object.entries(overrides)) row[Number(k)] = v;
  X.utils.book_append_sheet(
    wb,
    X.utils.aoa_to_sheet([
      [
        "序号",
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
        "最后到期日",
        null,
        null,
        null,
        null,
        "余额",
      ],
      row,
    ]),
    "sheet1",
  );
  return X.write(wb, { type: "buffer", bookType: "xlsx" });
}
test("DDC ledger preserves currency, exact source aging, and explicit Entity-only scope", () => {
  const p = parseDdcAging(book(), "DDC-20261031.xlsx")!;
  assert.deepEqual(p.replacementEntityIds, ["ddc"]);
  assert.equal(p.records[0].asOfDate, "2026-10-31");
  assert.equal(p.records[0].aging, "1-30");
  assert.equal(p.records[0].amount, 123);
  assert.equal(p.records[0].customerType, "External");
  assert.equal(p.records[0].currency, "RMB");
});
test("DDC ledger rejects foreign organization/currency/missing balance rather than dropping rows", () => {
  for (const o of [{ 2: "Other" }, { 6: "USD" }, { 16: null }])
    assert.throws(() => parseDdcAging(book(o), "DDC-20261031.xlsx"));
  const p = parseDdcAging(
    book({ 12: null, 13: 10, 16: -2 }),
    "DDC-20261031.xlsx",
  )!;
  assert.equal(p.records[0].aging, "not-due");
  assert.equal(p.records[0].amount, -2);
});
test("DDC source-cutoff detail reconciles the external ledger and preserves its own dates and classification", () => {
  const wb = X.utils.book_new();
  const shared = [
    "结算组织",
    "往来类型",
    "往来单位编码",
    "往来单位名称",
    "Customer Group",
    "币种",
    "数据范围",
    "收款条件",
    "单据编号",
    "业务日期",
    "最后到期日",
    "记账日期",
  ];
  const row = [
    "迪亚姆展示设备（昆山）有限公司",
    "客户",
    "ABC",
    "Customer A",
    "Group A",
    "人民币",
    "",
    "Terms A",
    "INV-1",
    "2026-10-01",
    "2026-12-10",
    "2026-10-01",
  ];
  const ledger = X.utils.aoa_to_sheet([
    [...shared, "应收金额", "余额"],
    [...row, 123, 123],
    [
      ...row.slice(0, 3),
      "DEHK LIMITED",
      "",
      "欧元",
      "",
      "",
      "INT-1",
      ...row.slice(9),
      400,
      400,
    ],
  ]);
  const detail = X.utils.aoa_to_sheet([
    [
      ...shared,
      "报表截止日期",
      "逾期天数",
      "应收金额",
      "余额",
      "Sales Team",
      "Status",
      "PIC",
    ],
    [
      ...row.slice(0, 10),
      "2026-12-12",
      row[11],
      "2026-11-30",
      0,
      123,
      123,
      "Team",
      "Not due",
      "Person",
      "Note",
    ],
  ]);
  X.utils.book_append_sheet(wb, ledger, "Ledger");
  X.utils.book_append_sheet(wb, detail, "External detail");
  X.utils.book_append_sheet(
    wb,
    X.utils.aoa_to_sheet([["Summary", 246]]),
    "Summary",
  );
  const bytes = () =>
    X.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  assert.equal(identifyWorkbook(bytes()), "ddc-aging");
  const result = parseDdcAging(bytes(), "DDC-20261130.xlsx");
  assert.deepEqual(result.replacementEntityIds, ["ddc"]);
  assert.equal(result.records.length, 1);
  assert.deepEqual(
    (({
      amount,
      currency,
      dueDate,
      asOfDate,
      aging,
      customerGroup,
      salesTeam,
      sourceSheet,
    }) => ({
      amount,
      currency,
      dueDate,
      asOfDate,
      aging,
      customerGroup,
      salesTeam,
      sourceSheet,
    }))(result.records[0]),
    {
      amount: 123,
      currency: "RMB",
      dueDate: "2026-12-12",
      asOfDate: "2026-11-30",
      aging: "not-due",
      customerGroup: "Group A",
      salesTeam: "Team",
      sourceSheet: "External detail",
    },
  );
  assert.throws(
    () => parseDdcAging(bytes(), "DDC-20261129.xlsx"),
    /consistent as-of date/,
  );
  detail.P2.v = 124;
  assert.throws(
    () => parseDdcAging(bytes(), "DDC-20261130.xlsx"),
    /does not reconcile/,
  );
  detail.P2.v = 123;
  detail.N2.v = 12;
  assert.throws(
    () => parseDdcAging(bytes(), "DDC-20261130.xlsx"),
    /balance or aging/,
  );
  detail.N2.v = 0;
  X.utils.sheet_add_aoa(
    ledger,
    [[...row.slice(0, 8), "INV-2", ...row.slice(9), 50, 50]],
    { origin: "A4" },
  );
  assert.throws(
    () => parseDdcAging(bytes(), "DDC-20261130.xlsx"),
    /missing external invoices/,
  );
});
test("DDC supplemental groups and teams match the ledger and preserve uncovered signed balances", () => {
  const wb = X.read(book(), { type: "buffer" });
  X.utils.sheet_add_aoa(
    wb.Sheets.sheet1,
    [
      [
        null,
        null,
        "迪亚姆展示设备（昆山）有限公司",
        null,
        null,
        "Other",
        "欧元",
        null,
        null,
        "INV-2",
        "2026-09-01",
        "2026-10-01",
        30,
        null,
        null,
        null,
        -42,
        "Prior team",
      ],
    ],
    { origin: "A3" },
  );
  const classifications = X.utils.aoa_to_sheet([
    [
      "序号",
      "合计列",
      "结算组织",
      "往来类型",
      "往来单位编码",
      "往来单位名称",
      "Customer Group",
      "币种",
      "数据范围",
      "收款条件",
      "单据编号",
      "业务日期",
      "最后到期日",
      "逾期天数",
      "即将到期天数",
      "记账日期",
      "应收金额",
      "余额",
      "Sales Team",
    ],
    [
      null,
      null,
      "迪亚姆展示设备（昆山）有限公司",
      null,
      null,
      "Client",
      "Portfolio A",
      "人民币",
      null,
      null,
      "INV-1",
      "2026-09-01",
      "2026-10-01",
      30,
      null,
      null,
      null,
      123,
      "New team",
    ],
  ]);
  X.utils.book_append_sheet(wb, classifications, "Classified details");
  const run = () =>
    parseDdcAging(
      X.write(wb, { type: "buffer", bookType: "xlsx" }),
      "DDC-20261031.xlsx",
    );
  const [classified, other] = run().records;
  assert.equal(classified.customerGroup, "Portfolio A");
  assert.equal(classified.salesTeam, "New team");
  assert.deepEqual(classified.classificationSource, {
    sheet: "Classified details",
    row: 2,
  });
  assert.equal(other.amount, -42);
  assert.equal(other.currency, "EUR");
  assert.equal(other.customerGroup, undefined);
  classifications.R2.v = 124;
  assert.throws(run, /does not uniquely reconcile/);
  wb.SheetNames = ["Classified details"];
  assert.throws(run, /full invoice ledger/);
});
test("scoped DDC publication preserves DEHK invoices and shared receipts", async () => {
  const fs = await import("node:fs/promises"),
    os = await import("node:os"),
    path = await import("node:path");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "diam-w45-")),
    file = path.join(dir, "state.json");
  process.env.DIAM_DATA_PATH = file;
  const actor: any = {
    id: "admin",
    role: "superadmin",
    name: "QA",
    email: "qa@example.test",
    region: "APAC",
    crossRegionView: false,
    permissions: {},
  };
  const record = parseDdcAging(book(), "DDC-20261031.xlsx")!.records[0];
  const old = [
    { ...record, id: "hk", entityId: "dhk" },
    {
      ...record,
      id: "payment",
      entityId: "china-payments",
      category: "unknown",
    },
    { ...record, id: "old-ddc" },
  ];
  await fs.writeFile(
    file,
    JSON.stringify({
      version: 2,
      revision: 1,
      users: [actor],
      snapshots: [],
      lines: [],
      batches: [],
      audit: [],
      receivables: old,
    }),
  );
  try {
    const { repository } = await import("../lib/repository");
    const batch: any = {
      id: "ddc-update",
      fileName: "DDC.xlsx",
      sourceType: "Excel",
      status: "review",
      entityIds: ["ddc"],
      submittedBy: "admin",
      submittedAt: "2026-11-09",
      snapshots: [],
      lines: [],
      sheets: [],
      findings: [],
      receivables: [record],
      receivablesKind: "aging",
      receivablesEntityIds: ["ddc"],
    };
    await repository.createImportBatch(batch, actor);
    await reviewedPublish(repository, batch.id, actor);
    const state = await repository.read();
    assert.deepEqual(
      state.receivables!.filter((r) => r.entityId !== "ddc"),
      old.filter((r) => r.entityId !== "ddc"),
    );
    assert.equal(
      state.receivables!.filter((r) => r.entityId === "ddc").length,
      1,
    );
    assert.equal(
      (await reviewedPublish(repository, batch.id, actor)).revision,
      2,
    );
  } finally {
    await fs.unlink(file);
    await fs.rmdir(dir);
    delete process.env.DIAM_DATA_PATH;
  }
});

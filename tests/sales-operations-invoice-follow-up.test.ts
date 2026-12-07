import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseOperationsInvoiceFollowUp } from "../lib/sales-operations-invoice-follow-up-parser";
import {
  canPublishOperationsInvoiceFollowUp,
  hasOperationsInvoiceFollowUpAccess,
} from "../lib/sales-operations-invoice-follow-up";
import {
  filterOperationsWorkflow,
  type OperationsWorkflowView,
} from "../lib/sales-operations-workflow";
import type { User } from "../lib/types";

test("combined follow-up requires both source Entities and the Sales Operations module", () => {
  const viewer: User = {
    id: "invoice-fixture",
    name: "Test viewer",
    email: "viewer@example.test",
    role: "viewer",
    region: "APAC",
    crossRegionView: false,
    permissions: { dhk: ["view"], ddc: ["view"] },
    access: { modules: ["sales-operations"], export: false },
  };
  assert.equal(hasOperationsInvoiceFollowUpAccess(viewer), true);
  assert.equal(canPublishOperationsInvoiceFollowUp(viewer), false);
  assert.equal(
    hasOperationsInvoiceFollowUpAccess({
      ...viewer,
      permissions: { ddc: ["view"] },
    }),
    false,
  );
  assert.equal(
    hasOperationsInvoiceFollowUpAccess({
      ...viewer,
      access: { modules: ["ar-aging"], export: false },
    }),
    false,
  );
  const editor: User = {
    ...viewer,
    role: "editor",
    permissions: { dhk: ["view", "edit"], ddc: ["view", "edit"] },
  };
  assert.equal(canPublishOperationsInvoiceFollowUp(editor), false);
  assert.equal(
    canPublishOperationsInvoiceFollowUp({ ...editor, role: "region_admin" }),
    true,
  );

  const source = { expected: [], records: [], sources: [] };
  const workflow: OperationsWorkflowView = {
    from: "2026-10-01",
    asOf: "2026-11-25",
    entities: ["DDC", "DEHK"],
    stages: {
      orders: source,
      shipments: source,
      invoices: source,
      receipts: source,
    },
    invoiceFollowUp: parse(),
  };
  assert.equal(
    filterOperationsWorkflow(workflow, "").invoiceFollowUp,
    workflow.invoiceFollowUp,
  );
  assert.equal(
    filterOperationsWorkflow(workflow, "DDC").invoiceFollowUp,
    undefined,
  );
  assert.equal(
    filterOperationsWorkflow(workflow, "DEHK").invoiceFollowUp,
    undefined,
  );
});

function fixture() {
  const book = XLSX.utils.book_new();
  const sheet = (name: string, rows: unknown[][]) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  sheet("汇总", [
    [null, "12月开票"],
    [
      null,
      "Team",
      "12月预测",
      "12月已审核",
      "12月已提交待审核",
      "达成率",
      "差值",
    ],
    [null, "Team A", 100, 15, 4, 0.19, -85],
    [null, "Team B", 20, 0, 2, 0.1, -20],
    [null, "Team C", 0, 0, 0, 0, 0],
    [null, "总计", 120, 15, 6, 0.175, -105],
    [],
    [null, "最新已出货待开票"],
    [null, "Team", "DDC（成本金额）", "DEHK（报关金额）"],
    [null, "Team A", 8, 20.5],
    [null, "Team B", 2.5, 12.25],
    [null, "总计", 10.5, 32.75],
    [],
    [null, "8-12月新增订单"],
    [null, null, null, null, null, null, null, null, "W1"],
  ]);
  sheet("本周开票", [
    [
      "结算组织",
      null,
      null,
      "业务日期",
      "单据状态",
      "单据编号",
      null,
      null,
      null,
      null,
      "金额",
      "结算币种",
      "欧元",
      "销售组",
    ],
    [
      "DEHK",
      null,
      null,
      "2026-12-01",
      "已审核",
      "INV-1",
      null,
      null,
      null,
      null,
      30000,
      "美元",
      15,
      "Team A",
    ],
    [
      "DDC",
      null,
      null,
      "2026-12-02",
      "已提交",
      "INV-2",
      null,
      null,
      null,
      null,
      4000,
      "欧元",
      4,
      "Team A",
    ],
    [
      "迪亚姆展示设备（昆山）有限公司",
      null,
      null,
      "2026-12-04",
      "暂存",
      "INV-3",
      null,
      null,
      null,
      null,
      2000,
      "欧元",
      2,
      "Team B",
    ],
  ]);
  const invoice = book.Sheets["本周开票"];
  invoice.M2.f = "K2/2/1000";
  invoice.M3.f = "K3/1000";
  invoice.M4.f = "K4/1000";
  sheet("DDC goods on the way", [
    [
      null,
      null,
      "单据编号",
      null,
      null,
      null,
      null,
      null,
      null,
      "成本/欧元/1000",
      null,
      null,
      null,
      "Sales Team",
    ],
    [
      null,
      null,
      "OUT-1",
      null,
      null,
      null,
      null,
      null,
      null,
      8,
      null,
      null,
      null,
      "Old group A",
    ],
    [
      null,
      null,
      "OUT-2",
      null,
      null,
      null,
      null,
      null,
      null,
      2.5,
      null,
      null,
      null,
      "Old group B",
    ],
  ]);
  sheet("DEHK goods on the way", [
    [
      null,
      null,
      null,
      null,
      null,
      "Job number",
      null,
      null,
      null,
      null,
      null,
      "Eur Amount/1000",
      null,
      "Sales team",
    ],
    [
      null,
      null,
      null,
      null,
      null,
      "JOB-1",
      null,
      null,
      null,
      null,
      null,
      20.5,
      null,
      "Team A",
    ],
    [
      null,
      null,
      null,
      null,
      null,
      "JOB-2",
      null,
      null,
      null,
      null,
      null,
      12.25,
      null,
      "Team B",
    ],
  ]);
  sheet("新增订单", [["Independent detail"], [900000]]);
  return book;
}

function parse(book = fixture(), file = "Synthetic follow-up.xlsx") {
  const bytes = XLSX.write(book, {
    type: "buffer",
    bookType: "xlsx",
  }) as Buffer;
  return parseOperationsInvoiceFollowUp({ file, bytes });
}

test("follow-up reconciles both source tables, combined pending status, units and separate source dates", () => {
  const result = parse();
  assert.equal(result.period, "2026-12");
  assert.equal(result.asOf, null);
  assert.equal(result.reportWeek, 1);
  assert.equal(result.unit, "kEUR");
  assert.deepEqual(result.invoiceActivity, {
    start: "2026-12-01",
    end: "2026-12-04",
  });
  assert.deepEqual(result.invoices.source, { sheet: "汇总", range: "B1:G6" });
  assert.deepEqual(result.invoices.total, {
    forecast: 120,
    approved: 15,
    pending: 6,
    attainment: 0.175,
    gap: -105,
  });
  assert.equal(result.invoices.rows[2].attainment, 0);
  assert.deepEqual(result.shippedToInvoice.source, {
    sheet: "汇总",
    range: "B8:D12",
  });
  assert.deepEqual(result.shippedToInvoice.total, {
    ddcCost: 10.5,
    dehkCustoms: 32.75,
  });
  assert.deepEqual(result.shippedToInvoice.rows[0], {
    team: "Team A",
    ddcCost: 8,
    dehkCustoms: 20.5,
  });
  assert.ok(!JSON.stringify(result).includes("INV-1"));
  assert.ok(!JSON.stringify(result).includes("Independent detail"));
  assert.match(result.source.fingerprint, /^[0-9a-f]{64}$/);
});

test("publication intake rejects stale controls, mixed invoice periods and conflicting source week", () => {
  const malformed = [
    (book: XLSX.WorkBook) => {
      book.Sheets["汇总"].F3.v = 0.15;
    },
    (book: XLSX.WorkBook) => {
      book.Sheets["汇总"].E3 = { t: "e", v: 15 };
    },
    (book: XLSX.WorkBook) => {
      book.Sheets["本周开票"].D4.v = "2026-11-30";
    },
    (book: XLSX.WorkBook) => {
      book.Sheets["本周开票"].E4.v = "已删除";
    },
    (book: XLSX.WorkBook) => {
      book.Sheets["本周开票"].M2.f = "K2/1000";
    },
    (book: XLSX.WorkBook) => {
      book.Sheets["DDC goods on the way"].J2.v = 9;
    },
    (book: XLSX.WorkBook) => {
      book.Sheets["DEHK goods on the way"].L2.v = 18;
    },
  ];
  for (const invalidate of malformed) {
    const book = fixture();
    invalidate(book);
    assert.throws(() => parse(book));
  }
  assert.throws(
    () => parse(fixture(), "Synthetic follow-up - W2.xlsx"),
    /week differs/,
  );
});

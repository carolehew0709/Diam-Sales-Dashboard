import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseOperationsInvoices } from "../lib/sales-operations-workflow-parser";
import {
  opsSelectedOrders,
  salesOperationsOrder,
  salesOperationsView,
} from "../lib/sales-operations";
import type {
  OpsOrderLine,
  SalesOperationsSnapshot,
} from "../lib/sales-operations-types";
import {
  filterOperationsWorkflow,
  operationsArPeriods,
  operationsArSnapshot,
  operationsPeriods,
  operationsReportingWeeks,
  operationsStageTotals,
  operationsWorkflowView,
  type OperationsWorkflowView,
} from "../lib/sales-operations-workflow";
import type {
  OperationsEntity,
  OperationsWorkflowDataset,
  OperationsWorkflowRecord,
} from "../lib/sales-operations-workflow-types";

test("invoice amounts use approved gross receivable headers once and invoice dates", () => {
  const header = {
    A: "*单据编号",
    B: "*单据状态",
    M: "结算组织.名称",
    Y: "价税合计",
    Z: "*结算币种.货币代码",
    AM: "销售组.名称",
    BP: "单据类型.名称",
    CE: "发票日期",
    CZ: "付款客户.名称",
    EV: "实际开票客户.名称",
    EY: "开票客户.名称",
  };
  const columns = Object.keys(header) as (keyof typeof header)[];
  const base = {
    A: "1",
    B: "已审核",
    M: "迪亚姆展示设备（昆山）有限公司",
    Y: 7700,
    Z: "CNY",
    AM: "Team A",
    BP: "标准销售应收",
    CE: "2026-11-20",
    CZ: "External buyer",
    EV: "",
    EY: "",
  };
  const workbook = (extra: Partial<typeof base> = {}) => {
    const rows = [
      header,
      base,
      { ...base, AM: "Team B", ...extra },
      { ...base, A: "2", EV: "DEHK LIMITED" },
      { ...base, A: "3", M: "DEHK", Y: -1000, Z: "EUR", BP: "服务销售应收" },
      { ...base, A: "4", CE: "2026-11-26" },
      { ...base, A: "5", B: "暂存" },
      { ...base, A: "6", BP: "其他应收" },
    ];
    const sheet = XLSX.utils.aoa_to_sheet(
      rows.map((row) => {
        const cells = [];
        for (const column of columns)
          cells[XLSX.utils.decode_col(column)] = row[column];
        return cells;
      }),
    );
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "sheet1");
    return {
      file: "synthetic.xlsx",
      bytes: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
    };
  };
  const data = parseOperationsInvoices(workbook(), "2026-10-01", "2026-11-25");
  assert.deepEqual(
    data.flatMap(({ records }) =>
      records.map(({ entity, document, amount, team }) => [
        entity,
        document,
        amount,
        team,
      ]),
    ),
    [
      ["DDC", "1", 7700, null],
      ["DEHK", "3", -1000, "Team A"],
    ],
  );
  assert.throws(
    () =>
      parseOperationsInvoices(workbook({ Y: 1 }), "2026-10-01", "2026-11-25"),
    /conflicting invoice header/,
  );
});

const line: OpsOrderLine = {
  order: "order-1",
  line: 1,
  date: "2026-10-02",
  customer: "Customer A",
  currency: "CNY",
  item: "Item",
  description: "",
  quantity: 3,
  ordered: 90,
  shipped: 60,
  open: 30,
  openQuantity: 1,
  team: "Team A",
  sourceRow: 5,
};
const snapshot: SalesOperationsSnapshot = {
  entityId: "ddc",
  from: "2026-10-01",
  asOf: "2026-11-25",
  sources: [],
  lines: [
    line,
    { ...line, line: 2, ordered: null, shipped: null, open: null, team: null },
    {
      ...line,
      order: "order-2",
      date: "2026-10-06",
      currency: "EUR",
      ordered: 20,
    },
  ],
  shipments: [
    {
      order: line.order,
      line: 1,
      document: "out-1",
      date: "2026-10-06",
      currency: "CNY",
      quantity: 1,
      amount: 30,
      sourceRow: 5,
    },
    {
      order: line.order,
      line: 1,
      document: "out-2",
      date: "2026-10-09",
      currency: "CNY",
      quantity: 1,
      amount: 30,
      sourceRow: 6,
    },
  ],
  receivables: [
    {
      document: "ar-1",
      date: "2026-10-09",
      due: "",
      currency: "CNY",
      amount: 60,
      settled: 10,
      balance: 50,
      status: "未核销",
      invoices: ["invoice-1"],
      sourceRow: 2,
    },
  ],
  receivableLinks: [
    { order: line.order, line: 1, document: "ar-1" },
    { order: line.order, line: 2, document: "ar-1" },
  ],
  payments: [
    {
      receipt: "receipt-1",
      receivable: "ar-1",
      receivableEntry: "ar-line-1",
      date: "2026-10-10",
      currency: "CNY",
      received: 8,
      settled: 10,
      sourceRow: 2,
    },
  ],
};

test("the workflow uses independent order, outbound, invoice and receipt Entity scope", () => {
  const external: OperationsWorkflowRecord = {
    entity: "DDC",
    date: line.date,
    document: "direct-1",
    customer: line.customer,
    team: line.team,
    amount: 20,
    currency: "CNY",
    sourceRow: 2,
  };
  const internal = {
    ...external,
    document: "internal-1",
    customer: "DEHK LIMITED",
  };
  const hk = {
    ...external,
    entity: "DEHK" as const,
    document: "hk-1",
    customer: "Customer B",
    currency: "USD" as const,
  };
  const batch = (
    entity: OperationsEntity,
    records: OperationsWorkflowRecord[],
  ): OperationsWorkflowDataset => ({
    entity,
    file: "synthetic.xlsx",
    sheet: "sheet1",
    fingerprint: "synthetic",
    from: snapshot.from,
    asOf: snapshot.asOf,
    records,
  });
  const sources = {
    orders: [batch("DDC", [external, internal]), batch("DEHK", [hk])],
    invoices: [batch("DDC", [external, internal]), batch("DEHK", [hk])],
    receipts: [
      batch("DDC", [
        { ...external, division: "external" },
        { ...internal, division: "internal" },
      ]),
      batch("DEHK", [{ ...hk, division: "unknown" }]),
    ],
  };
  const data: SalesOperationsSnapshot = {
    ...snapshot,
    lines: [
      { ...line, customer: "DEHK LIMITED" },
      { ...line, line: 2 },
    ],
    shipments: [snapshot.shipments[0], { ...snapshot.shipments[1], line: 2 }],
    originalPricing: {
      id: "price-review",
      sources: [],
      prices: [
        {
          order: line.order,
          line: 1,
          originalOrder: "hk-1",
          sourceRows: [2],
          currency: "USD",
          grossUnitPrice: 40,
        },
      ],
    },
  };
  const view = operationsWorkflowView(sources, data, ["DDC", "DEHK"])!;
  assert.deepEqual(
    view.stages.orders.records.map(({ document }) => document),
    ["direct-1", "hk-1"],
  );
  assert.deepEqual(
    view.stages.invoices.records.map(({ document }) => document),
    ["direct-1", "hk-1"],
  );
  assert.deepEqual(
    view.stages.receipts.records.map(({ document }) => document),
    ["direct-1"],
  );
  assert.deepEqual(
    view.stages.shipments.records.map(({ quantity, amount, originalOrder }) => [
      quantity,
      amount,
      originalOrder,
    ]),
    [
      [1, 40, "hk-1"],
      [1, null, undefined],
    ],
  );
  assert.deepEqual(operationsStageTotals(view.stages.shipments.records), {
    documents: 2,
    missing: 1,
    amounts: [["USD", 40]],
    kEUR: 40 / 1.1 / 1000,
  });
  const periods = operationsPeriods(view, "orders");
  assert.equal(periods.ytd.from, view.from);
  assert.equal(periods.ytd.through, view.asOf);
  assert.equal(
    periods.month.documents,
    new Set(
      view.stages.orders.records
        .filter((row) => row.date.startsWith(view.asOf.slice(0, 7)))
        .map((row) => `${row.entity}:${row.document}`),
    ).size,
  );
  const ddcSelection = filterOperationsWorkflow(view, "DDC");
  assert.ok(
    ddcSelection.stages.orders.records.every((row) => row.entity === "DDC"),
  );
  assert.deepEqual(ddcSelection.stages.shipments, view.stages.shipments);
  assert.deepEqual(ddcSelection.stages.receipts.expected, ["DDC"]);
  const dehkSelection = filterOperationsWorkflow(view, "DEHK");
  assert.ok(
    dehkSelection.stages.orders.records.every((row) => row.entity === "DEHK"),
  );
  assert.deepEqual(dehkSelection.stages.shipments, {
    records: [],
    sources: [],
    expected: [],
  });
  assert.deepEqual(dehkSelection.stages.receipts.expected, ["DEHK"]);
  const onlyHk = operationsWorkflowView(sources, data, ["DEHK"])!;
  assert.equal(onlyHk.stages.shipments.records.length, 0);
  assert.deepEqual(
    onlyHk.stages.orders.records.map(({ entity }) => entity),
    ["DEHK"],
  );
  const onlyDdc = operationsWorkflowView(sources, data, ["DDC"])!;
  assert.ok(
    onlyDdc.stages.shipments.records.every(
      (row) => row.amount === null && !row.originalOrder,
    ),
  );
});

test("reporting weeks use covered intervals and period totals preserve scope and cash dates", () => {
  const receipt = (
    entity: OperationsEntity,
    date: string,
    amount: number | null,
    document = date,
  ): OperationsWorkflowRecord => ({
    entity,
    date,
    amount,
    document,
    customer: "Customer A",
    team: null,
    currency: "EUR",
    sourceRow: 2,
    division: "external",
  });
  const source = (entity: OperationsEntity, from: string, asOf: string) => ({
    entity,
    from,
    asOf,
    file: "receipts.xlsx",
    sheet: "Receipts",
  });
  const emptyStage = { records: [], sources: [], expected: [] };
  const workflow: OperationsWorkflowView = {
    from: "2026-06-01",
    asOf: "2026-10-14",
    entities: ["DDC", "DEHK"],
    arBalances: { DDC: [{ date: "2026-10-01", yearKEUR: 900, monthKEUR: 900 }], DEHK: [] },
    stages: {
      orders: emptyStage,
      shipments: emptyStage,
      invoices: emptyStage,
      receipts: {
        records: [
          receipt("DDC", "2026-06-30", 99000),
          receipt("DDC", "2026-07-02", 7100),
          receipt("DDC", "2026-08-05", 98000),
          receipt("DDC", "2026-10-07", 4000, "adjustment"),
          receipt("DDC", "2026-10-07", -1000, "adjustment"),
          receipt("DDC", "2026-10-08", null),
          receipt("DEHK", "2026-10-08", 97000),
          receipt("DEHK", "2026-10-13", 6000),
          receipt("DDC", "2026-10-14", 5000),
        ],
        sources: [
          source("DDC", "2026-06-01", "2026-07-03"),
          source("DDC", "2026-10-07", "2026-10-13"),
          source("DDC", "2026-10-14", "2026-10-14"),
          source("DEHK", "2026-10-13", "2026-10-14"),
        ],
        expected: ["DDC", "DEHK"],
      },
    },
  };
  assert.deepEqual(operationsReportingWeeks(workflow), [
    { week: "2026-10-12", through: "2026-10-14" },
    { week: "2026-10-05", through: "2026-10-11" },
    { week: "2026-06-29", through: "2026-07-03" },
  ]);
  const latest = operationsPeriods(workflow, "receipts");
  assert.deepEqual(latest.ytd.coverage, [
    { entity: "DDC", from: "2026-07-01", through: "2026-07-03" },
    { entity: "DDC", from: "2026-10-07", through: "2026-10-14" },
    { entity: "DEHK", from: "2026-10-13", through: "2026-10-14" },
  ]);
  assert.equal(latest.ytd.kEUR, 21.1);
  assert.equal(latest.ytd.from, "2026-07-01");
  assert.equal(latest.month.kEUR, 14);
  assert.equal(latest.month.from, "2026-10-07");
  assert.equal(latest.month.documents, 4);
  assert.equal(latest.month.missing, 1);
  const prior = operationsPeriods(workflow, "receipts", "2026-10-11");
  assert.equal(prior.month.kEUR, 3);
  assert.equal(prior.month.through, "2026-10-11");
  assert.equal(prior.month.documents, 2);
  const dehk = filterOperationsWorkflow(workflow, "DEHK");
  assert.deepEqual(operationsReportingWeeks(dehk), [
    { week: "2026-10-12", through: "2026-10-14" },
  ]);
  assert.equal(operationsPeriods(dehk, "receipts").month.kEUR, 6);
  assert.equal(operationsPeriods(dehk, "receipts", "2026-10-11").month.hasSource, false);
  assert.equal(operationsPeriods(dehk, "shipments").month.kEUR, null);
});

test("AR cards use dated balances, with a single prior-month fallback by scope", () => {
  const history = {
    DDC: [
      { date: "2026-10-31", yearKEUR: 900, monthKEUR: 900 },
      { date: "2026-11-30", yearKEUR: 1_000, monthKEUR: 350 },
      { date: "2026-12-10", yearKEUR: 0, monthKEUR: 0 },
    ],
    DEHK: [{ date: "2026-10-31", yearKEUR: 2_000, monthKEUR: 2_000 }],
  };
  const fallback = operationsArPeriods(history, "2026-12-07");
  assert.equal(fallback.ytd.kEUR, 3_000);
  assert.equal(fallback.month.month, "2026-11");
  assert.equal(fallback.month.kEUR, 350);
  assert.equal(fallback.month.fallback, true);
  assert.equal(fallback.month.rows[1].snapshot, undefined);

  const current = operationsArPeriods(history, "2026-12-10");
  assert.equal(current.ytd.kEUR, 2_000);
  assert.equal(current.month.month, "2026-12");
  assert.equal(current.month.kEUR, 0);
  assert.equal(current.month.fallback, false);

  const previousYear = operationsArPeriods(history, "2027-01-04");
  assert.equal(previousYear.ytd.kEUR, null);
  assert.equal(previousYear.month.month, "2026-12");
  assert.equal(previousYear.month.kEUR, 0);
  assert.equal(operationsArPeriods(history, "2027-02-07").month.kEUR, null);
});

test("periods use January in later years and keep explicit zero amounts", () => {
  const orders = operationsWorkflowView({
    orders: [{
      entity: "DDC",
      from: "2026-12-31",
      asOf: "2027-01-07",
      file: "orders.xlsx",
      sheet: "Orders",
      fingerprint: "orders",
      records: [
        {
          entity: "DDC",
          date: "2026-12-31",
          amount: 1000,
          document: "old-year",
          customer: "Customer A",
          team: null,
          currency: "EUR",
          sourceRow: 2,
        },
        {
          entity: "DDC",
          date: "2027-01-01",
          amount: 0,
          document: "current-year",
          customer: "Customer A",
          team: null,
          currency: "EUR",
          sourceRow: 3,
        },
      ],
    }],
    invoices: [],
    receipts: [],
  }, undefined, ["DDC"])!;
  const { ytd, month } = operationsPeriods(orders, "orders");
  assert.deepEqual(ytd, month);
  assert.equal(ytd.from, "2027-01-01");
  assert.equal(ytd.kEUR, 0);
  assert.equal(ytd.documents, 1);
});

test("partial receipt exports add verified documents without replacing the covered period", () => {
  const receipt: OperationsWorkflowRecord = {
    entity: "DDC",
    date: "2026-11-10",
    document: "receipt-1",
    customer: "Customer A",
    team: null,
    amount: 20,
    currency: "CNY",
    sourceRow: 2,
    division: "external",
  };
  const base: OperationsWorkflowDataset = {
    entity: "DDC",
    from: snapshot.from,
    asOf: snapshot.asOf,
    file: "original-receipts.xlsx",
    sheet: "sheet1",
    fingerprint: "original",
    records: [receipt],
  };
  const supplemental: OperationsWorkflowDataset = {
    ...base,
    from: "2026-11-02",
    file: "new-receipts.xlsx",
    fingerprint: "partial",
    supplemental: true,
    records: [
      { ...receipt, sourceRow: 3 },
      { ...receipt, document: "receipt-2", date: "2026-11-25", amount: 12 },
    ],
  };
  const partialOnly = operationsWorkflowView(
    { orders: [], invoices: [], receipts: [supplemental] },
    snapshot,
    ["DDC"],
  )!;
  assert.deepEqual(partialOnly.stages.receipts.records, []);
  assert.deepEqual(partialOnly.stages.receipts.sources, []);
  const combined = operationsWorkflowView(
    { orders: [], invoices: [], receipts: [supplemental, base] },
    snapshot,
    ["DDC"],
  )!;
  assert.deepEqual(
    combined.stages.receipts.sources.map(({ file }) => file),
    [base.file, supplemental.file],
  );
  assert.deepEqual(operationsStageTotals(combined.stages.receipts.records), {
    documents: 2,
    missing: 0,
    amounts: [["CNY", 32]],
    kEUR: 32 / 7.7 / 1000,
  });
});

test("weekly shipments follow outbound dates while open balances follow the original order cohort", () => {
  const view = salesOperationsView(snapshot);
  const weeks = view.weekly.filter(({ currency }) => currency === "CNY");
  assert.deepEqual(
    weeks.map(({ week, orders, ordered, shipped, open }) => [
      week,
      orders,
      ordered,
      shipped,
      open,
    ]),
    [
      ["2026-09-28", 1, 90, null, 30],
      ["2026-10-05", 0, null, 60, null],
    ],
  );
  assert.equal(view.missingOrderAmounts, 1);
  assert.equal(
    view.currencies.find(({ currency }) => currency === "EUR")?.matchedCash,
    null,
  );
});

test("weekly register drills into shipments from other order weeks without adding their original order amounts", () => {
  const view = salesOperationsView(snapshot);
  const early = view.weekly.find((row) => row.week === "2026-09-28");
  assert.deepEqual(
    [early?.partial, early?.weekFrom, early?.weekTo],
    [true, "2026-10-01", "2026-10-04"],
  );
  const rows = opsSelectedOrders(view.orders, {
    dimension: "byWeek",
    week: "2026-10-05",
    currency: "CNY",
  });
  assert.deepEqual(
    rows.map(({ order, ordered, shipped, open }) => [
      order,
      ordered,
      shipped,
      open,
    ]),
    [["order-1", null, 60, null]],
  );
});

test("team selections use the approved aliases and only retain matching line amounts", () => {
  const mixed = {
    ...snapshot,
    lines: snapshot.lines.map((row, index) => ({
      ...row,
      team:
        index === 0
          ? "LVMH+Exclusive Team"
          : index === 1
            ? "Sephora Team"
            : "Panny Team",
    })),
  };
  const view = salesOperationsView(mixed);
  assert.deepEqual(
    new Set(view.teams.map(({ name }) => name)),
    new Set(["Panny Team-L", "Panny Team-S", "Panny Team"]),
  );
  assert.equal(view.splitTeamOrders, 1);
  const rows = opsSelectedOrders(view.orders, {
    dimension: "byTeam",
    name: "Panny Team-S",
    currency: "CNY",
  });
  assert.equal(rows[0].ordered, null);
  assert.equal(rows[0].lineCount, 1);
  const detail = salesOperationsOrder(mixed, line.order)!;
  assert.equal(detail.lines[0].team, "LVMH+Exclusive Team");
  assert.equal(detail.lines[0].reportingTeam, "Panny Team-L");
});

test("shared receivables and allocations appear once in the register with a whole-document scope", () => {
  const shared = {
    ...snapshot,
    receivableLinks: [
      ...snapshot.receivableLinks,
      { order: "order-2", line: 1, document: "ar-1" },
    ],
  };
  const view = salesOperationsView(shared);
  assert.equal(view.receivableRegister.length, 1);
  assert.deepEqual(view.receivableRegister[0].orders, ["order-1", "order-2"]);
  assert.equal(view.receivableRegister[0].amount, 60);
  assert.equal(view.paymentRegister.length, 1);
  assert.deepEqual(view.paymentRegister[0].orders, ["order-1", "order-2"]);
  assert.equal(
    salesOperationsOrder(shared, line.order)?.receivables[0].linkedOrderCount,
    2,
  );
});

test("DEHK pricing values the DDC order and actual shipment quantities in the source currency", () => {
  const priced: SalesOperationsSnapshot = {
    ...snapshot,
    lines: snapshot.lines.map((row) =>
      row.order === line.order ? { ...row, customer: "DEHK LIMITED" } : row,
    ),
    originalPricing: {
      id: "review-1",
      sources: [],
      prices: [
        {
          order: line.order,
          line: 1,
          originalOrder: "dehk-1",
          sourceRows: [10],
          currency: "USD",
          grossUnitPrice: 50,
        },
      ],
    },
  };
  const view = salesOperationsView(priced, undefined, true);
  assert.equal(view.orderCount, 2);
  assert.equal(view.orders.length, 3);
  assert.deepEqual(view.coverage, { confirmed: 1, pending: 1, sources: [] });
  const corrected = view.orders.find(({ currency }) => currency === "USD")!;
  assert.deepEqual(
    [corrected.ordered, corrected.shipped, corrected.open],
    [150, 100, 50],
  );
  const pending = view.orders.find(({ currency }) => currency === "PENDING")!;
  assert.deepEqual(
    [pending.ordered, pending.shipped, pending.open, pending.openLines],
    [null, null, null, 1],
  );
  assert.deepEqual(view.receiptTotals, [{ currency: "CNY", matchedCash: 8 }]);
  assert.equal(view.receivableRegister[0].currency, "CNY");
  assert.equal(view.receivableRegister[0].amount, 60);
  const shipmentWeek = view.weekly.find(
    ({ week, currency }) => week === "2026-10-05" && currency === "USD",
  );
  assert.equal(shipmentWeek?.shipped, 100);
  assert.equal(
    salesOperationsOrder(priced, line.order, undefined, true)?.lines[0]
      .originalPrice?.originalOrder,
    "dehk-1",
  );
  assert.equal(
    salesOperationsOrder(priced, line.order)?.lines[0].originalPrice,
    undefined,
  );
  assert.equal(salesOperationsView(priced).currencies[0].ordered, 90);
});

test("multiple line links do not duplicate receivable amounts or actual cash in the order drill-down", () => {
  const detail = salesOperationsOrder(snapshot, line.order)!;
  assert.equal(detail.links.length, 2);
  assert.equal(detail.receivables.length, 1);
  assert.equal(detail.payments.length, 1);
  assert.equal(detail.payments[0].received, 8);
  assert.equal(detail.payments[0].settled, 10);
  assert.equal(salesOperationsOrder(snapshot, "outside-scope"), null);
});

test("AR separates invoice cohorts within one month-end outstanding snapshot", () => {
  const row = (invoiceDate: string | null, amount: number) => ({ invoiceDate, amount, currency: "EUR" as const });
  const date = "2026-11-30";
  const snapshot = operationsArSnapshot(date, [
    row("2025-12-31", 10000), row("2026-01-01", 2000), row("2026-10-31", 3000),
    row("2026-11-01", 4000), row(date, -1000), row("2026-12-01", 7000), row(null, 9000),
    { invoiceDate: date, amount: 7700, currency: "RMB" },
  ]);
  assert.deepEqual(snapshot, { date, yearKEUR: 9, monthKEUR: 4 });
  assert.equal(operationsArSnapshot(date, [row("2026-10-31", 1000)]).monthKEUR, 0);
  assert.equal(operationsArSnapshot(date, [row(null, 1000)]).monthKEUR, null);
});

import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseSalesOperations } from "../lib/sales-operations-parser";

function workbook(
  file: string,
  rows: Partial<Record<number, Record<string, string | number>>>,
) {
  const cells: unknown[][] = [];
  for (const [row, values] of Object.entries(rows)) {
    if (!values) continue;
    const cellsInRow: unknown[] = [];
    for (const [column, value] of Object.entries(values))
      cellsInRow[XLSX.utils.decode_col(column)] = value;
    cells[Number(row) - 1] = cellsInRow;
  }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(cells), "sheet1");
  return {
    file,
    bytes: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer,
  };
}

const issuer = "迪亚姆展示设备（昆山）有限公司";
const range = "订单日期：2026-07-01 至 2026-12-07；单据状态：已审核";
const department = {
  A: 1,
  C: issuer,
  D: "ORDER-1",
  E: "标准销售订单",
  G: "2026-07-02",
  H: "Synthetic Customer",
};

function fixtures({
  shifted,
  secondIssuer,
  changedOutbound,
  unmatchedReceivable,
}: {
  shifted: boolean;
  secondIssuer?: string;
  changedOutbound?: boolean;
  unmatchedReceivable?: boolean;
}) {
  const summaryLine = {
    ...department,
    I: "人民币",
    J: 1,
    L: "ITEM",
    M: "Sample",
    R: 2,
    S: 160,
    Y: 1,
    Z: 80,
    AA: 1,
    AB: 80,
  };
  const detailLine = {
    ...department,
    J: "人民币",
    K: 1,
    M: "ITEM",
    T: changedOutbound ? 3 : 2,
    U: changedOutbound ? 240 : 160,
    AA: "SHIP-1",
    AB: "2026-07-03",
    AC: changedOutbound ? 2 : 1,
    AD: changedOutbound ? 160 : 80,
    AQ: "AR-1",
  };
  const summary = workbook("summary.xlsx", {
    2: { A: range },
    4: {
      D: "订单编号",
      J: "订单行号",
      S: "含税金额",
      Z: "已出金额",
      AB: "未出金额",
      AM: "财务应收金额",
    },
    5: summaryLine,
    ...(secondIssuer
      ? { 6: { ...summaryLine, A: 2, C: secondIssuer, D: "OTHER-ORDER" } }
      : {}),
  });
  const detail = workbook("detail.xlsx", {
    2: { A: range },
    4: {
      D: "订单编号",
      K: "订单行号",
      AA: "单据编号",
      AB: "业务日期",
      AQ: "单据编号",
      AW: "业务日期",
    },
    5: detailLine,
    ...(secondIssuer
      ? {
          6: {
            ...detailLine,
            A: 2,
            C: secondIssuer,
            D: "OTHER-ORDER",
            AQ: "OUT-OF-SCOPE",
          },
        }
      : {}),
  });
  const finance = workbook("finance.xlsx", {
    1: {
      A: "*单据编号",
      Y: "价税合计",
      AM: "销售组.名称",
      EZ: "发票号码",
      FW: "核心单据号",
      GF: "核心单据行号",
    },
    2: {
      A: "AR-1",
      B: "已审核",
      AF: issuer,
      N: "2026-07-03",
      Z: "人民币",
      Y: 80,
      AM: "Team A",
      FW: "ORDER-1",
      GF: unmatchedReceivable ? 2 : 1,
      EZ: "INVOICE-1",
    },
  });
  const receipts = workbook("receipts.xlsx", {
    1: {
      A: "*单据编号",
      U: "*收款金额",
      ...(shifted
        ? {
            EJ: "实收金额",
            FA: "已核销金额",
            FG: "源单分录ID",
            IE: "源单编码",
            HN: "收款用途.名称",
            BE: "源单编码",
            JD: "已核销金额",
          }
        : {
            EI: "实收金额",
            EZ: "已核销金额",
            FF: "源单分录ID",
            ID: "源单编码",
          }),
    },
    2: {
      A: "RECEIPT-1",
      B: "已收款",
      M: issuer,
      N: "2026-07-06",
      AV: "人民币",
      BF: "财务应收单",
      ...(shifted
        ? {
            EJ: 82,
            FA: 80,
            FG: "ENTRY-1",
            IE: "AR-1",
            HN: "销售回款",
            BE: "UNRELATED-AR",
            JD: 999,
          }
        : { EI: 82, EZ: 80, FF: "ENTRY-1", ID: "AR-1", HM: "销售回款" }),
    },
  });
  return [summary, detail, finance, receipts] as const;
}

test("both receipt layouts keep the detail allocation, reconciled order line and shipment", () => {
  for (const shifted of [false, true]) {
    const result = parseSalesOperations(...fixtures({ shifted }));
    assert.equal(result.lines.length, 1);
    assert.equal(result.shipments.length, 1);
    assert.equal(result.receivableLinks.length, 1);
    assert.equal(result.payments.length, 1);
    assert.deepEqual(
      result.payments.map(({ receivable, received, settled }) => ({
        receivable,
        received,
        settled,
      })),
      [{ receivable: "AR-1", received: 82, settled: 80 }],
    );
  }
});

test("execution import can use three workbooks and retains all non-receipt evidence", () => {
  const [summary, detail, finance, receipts] = fixtures({ shifted: true });
  const withReceipts = parseSalesOperations(summary, detail, finance, receipts);
  const withoutReceipts = parseSalesOperations(summary, detail, finance);
  assert.deepEqual(withoutReceipts, {
    ...withReceipts,
    sources: withReceipts.sources.filter(({ file }) => file !== receipts.file),
    payments: [],
  });
  assert.throws(
    () => parseSalesOperations(summary, detail, finance, finance),
    /unrecognized ERP export layout/,
  );
});

test("mixed execution export requires explicit DDC projection and rejects unsupported Entities", () => {
  const combined = fixtures({ shifted: true, secondIssuer: "DEHK" });
  assert.throws(() => parseSalesOperations(...combined), /unexpected Entity/);
  const projected = parseSalesOperations(...combined, { projectDdc: true });
  assert.equal(projected.entityId, "ddc");
  assert.deepEqual(
    projected.lines.map(({ order }) => order),
    ["ORDER-1"],
  );
  assert.equal(projected.receivableLinks.length, 1);
  const unrelated = fixtures({ shifted: true, secondIssuer: "DDI" });
  assert.throws(
    () => parseSalesOperations(...unrelated, { projectDdc: true }),
    /unexpected Entity/,
  );
});

test("only a reviewed detail refresh takes actual outbound rows without changing summary order and open amounts", () => {
  const changed = fixtures({ shifted: true, changedOutbound: true });
  assert.throws(
    () => parseSalesOperations(...changed),
    /Execution reports disagree/,
  );
  const reviewed = parseSalesOperations(...changed, {
    reviewedShipmentDetail: true,
  });
  assert.equal(reviewed.lines[0].quantity, 2);
  assert.equal(reviewed.lines[0].ordered, 160);
  assert.equal(reviewed.lines[0].open, 80);
  assert.equal(reviewed.lines[0].shipped, 160);
  assert.equal(reviewed.shipments[0].quantity, 2);
});

test("a scoped partial finance review keeps the shipment and omits unconfirmed receivable and receipt links", () => {
  const changed = fixtures({ shifted: true, unmatchedReceivable: true });
  assert.throws(
    () => parseSalesOperations(...changed),
    /missing its order-line link/,
  );
  const reviewed = parseSalesOperations(...changed, {
    reviewedPartialReceivableLinks: true,
  });
  assert.equal(reviewed.shipments.length, 1);
  assert.equal(reviewed.receivableLinks.length, 0);
  assert.equal(reviewed.receivables.length, 0);
  assert.equal(reviewed.payments.length, 0);
});

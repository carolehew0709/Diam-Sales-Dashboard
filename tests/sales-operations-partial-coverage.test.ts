import {packOverview,unpackOverview} from "../lib/operations-summary";
import {operationsRegister} from "../lib/operations-register";
import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import {
  operationsPeriods,
  operationsWorkflowView,
} from "../lib/sales-operations-workflow";
import { parseOperationsRegister } from "../lib/sales-operations-workflow-parser";
import type {
  OperationsEntity,
  OperationsWorkflowDataset,
  OperationsWorkflowRecord,
} from "../lib/sales-operations-workflow-types";

test("receipt parser accepts the approved legacy and expanded relation headers", () => {
  const workbook = (expanded: boolean, unexpected = false) => {
    const code = "关联方/非关联方（客户）.编码";
    const name = "关联方/非关联方（客户）.名称";
    const tuples = {
      A: ["*单据编号", "REC001"],
      B: ["*单据状态", "已收款"],
      M: ["收款组织.名称", "迪亚姆展示设备（昆山）有限公司"],
      N: ["*业务日期", "2026-11-27"],
      U: ["*收款金额", 7700],
      AV: ["*收款币种.货币代码", "CNY"],
      BU: ["付款单位.名称", "Customer A"],
      CW: ["单据类型.名称", "销售收款"],
      EF: expanded ? [unexpected ? "Other code" : code, "ERP-001"] : [name, "非关联方"],
      ...(expanded ? { EG: [name, "非关联方"] } : {}),
    };
    const rows: (string | number)[][] = [[], [], []];
    for (const [column, [header, value]] of Object.entries(tuples)) {
      const index = XLSX.utils.decode_col(column);
      rows[0][index] = header;
      rows[1][index] = value;
      rows[2][index] = value;
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "sheet1");
    return { file: "synthetic.xlsx", bytes: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) };
  };
  const parse = (wb: ReturnType<typeof workbook>) =>
    parseOperationsRegister(wb, "receipts", "DDC", "2026-07-01", "2026-11-27").records;
  const legacy = parse(workbook(false));
  assert.deepEqual(parse(workbook(true)), legacy);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].division, "external");
  assert.throws(() => parse(workbook(true, true)), /unsupported operations export layout/);
});

const record = (
  entity: OperationsEntity,
  document: string,
  date: string,
  amount: number,
  sourceRow = 2,
): OperationsWorkflowRecord => ({
  entity, document, date, amount, sourceRow, currency: "EUR",
  team: null, customer: "Customer A", division: "external",
});

const dataset = (
  entity: OperationsEntity,
  file: string,
  from: string,
  asOf: string,
  records: OperationsWorkflowRecord[],
): OperationsWorkflowDataset => ({ entity, file, from, asOf, records, sheet: "sheet1", fingerprint: file });

test("longer invoice coverage preserves other stages and authorized receipt supplements", () => {
  const ddcOrders = dataset("DDC", "orders", "2026-07-01", "2026-12-05", [
    record("DDC", "order", "2026-12-05", 200),
  ]);
  const dehkInvoices = dataset("DEHK", "dehk-invoices", "2026-07-01", "2026-12-07", [
    record("DEHK", "invoice", "2026-12-07", 1000),
  ]);
  const ddcInvoices = dataset("DDC", "ddc-invoices", "2026-07-01", "2026-11-30", [
    record("DDC", "invoice", "2026-11-30", 2500),
    record("DEHK", "out-of-scope", "2026-11-30", 99999),
  ]);
  const ddcReceipts = dataset("DDC", "receipts", "2026-07-01", "2026-11-27", [
    record("DDC", "base", "2026-11-26", 600),
  ]);
  const extra = {
    ...dataset("DDC", "extra", "2026-11-25", "2026-12-10", [
      record("DDC", "base", "2026-11-26", 1234),
      record("DDC", "new-receipt", "2026-11-27", 400),
      record("DDC", "outside-coverage", "2026-12-01", 777),
    ]),
    supplemental: true as const,
  };
  const sources = { orders: [ddcOrders], invoices: [ddcInvoices, dehkInvoices], receipts: [extra, ddcReceipts] };
  const combined = operationsWorkflowView(sources, undefined, ["DDC", "DEHK"])!;
  assert.equal(combined.asOf, "2026-12-07");
  assert.equal(operationsPeriods(combined, "orders").month.kEUR, 0.2);
  assert.equal(operationsPeriods(combined, "invoices").month.kEUR, 1);
  assert.equal(operationsPeriods(combined, "invoices").ytd.kEUR, 3.5);
  const receipts = operationsPeriods(combined, "receipts");
  assert.equal(receipts.month.hasSource, false);
  assert.equal(receipts.ytd.kEUR, 1);
  assert.equal(receipts.ytd.through, "2026-11-27");
  assert.deepEqual(receipts.ytd.coverage.map(({ entity }) => entity), ["DDC"]);
  const dehk = operationsWorkflowView(sources, undefined, ["DEHK"])!;
  assert.equal(dehk.asOf, "2026-12-07");
  assert.equal(dehk.stages.orders.records.length, 0);
  assert.equal(dehk.stages.receipts.sources.length, 0);
  assert.equal(dehk.stages.invoices.records.length, 1);
});

test("overlapping base workbooks preserve earlier dates and replace overlapping records once", () => {
  const older = dataset("DDC", "old", "2026-07-01", "2026-11-25", [
    record("DDC", "earlier", "2026-08-01", 700),
    record("DDC", "moved", "2026-08-01", 900),
    record("DDC", "superseded", "2026-11-20", 999),
  ]);
  const latest = dataset("DDC", "new", "2026-10-01", "2026-12-07", [
    record("DDC", "moved", "2026-11-26", 100),
    record("DDC", "moved", "2026-11-26", 200, 3),
  ]);
  const result = operationsWorkflowView(
    { orders: [older, latest], invoices: [], receipts: [] }, undefined, ["DDC"],
  )!;
  assert.deepEqual(result.stages.orders.records.map(({ document }) => document), ["moved", "moved", "earlier"]);
  assert.equal(operationsPeriods(result, "orders").ytd.kEUR, 1);
  assert.equal(operationsPeriods(result, "orders").ytd.documents, 2);
});

test("compact overview preserves KPIs and register pages group before slicing",()=>{
 const date="2026-11-30";
 const lines=Array.from({length:22},(_,i)=>({...record("DDC","INV"+String(i).padStart(3,"0"),date,1000,i+2),team:i%2?"Team B":null,item:"detail-only"}));
 const invoices=[dataset("DDC","invoices","2026-07-01",date,[...lines,{...lines[0],sourceRow:30}])];
 const raw=operationsWorkflowView({orders:[],invoices,receipts:[]},undefined,["DDC"])!;
 const packed=JSON.stringify(packOverview(raw));
 assert.ok(!packed.includes("detail-only"));
 assert.deepEqual(operationsPeriods(unpackOverview(JSON.parse(packed)),"invoices"),operationsPeriods(raw,"invoices"));
 const page=(s:string)=>operationsRegister(raw,"invoices",date,new URLSearchParams(s));
 assert.equal(page("").rows.length,20);
 assert.equal(page("").rows[0][1].length,1); // Duplicate invoice from the source is excluded.
 assert.equal(page("page=1").rows.length,2);
 assert.equal(page("page=1").count.kEUR,22);
 assert.equal(page("team=__unassigned").count.documents,11);
 assert.equal(page("query=inv001").count.documents,1);
 assert.equal(page("query=absent").rows.length,0);
});

import {matchOrderBrands,orderBrands} from "../lib/operations-order-brands";
test("Brand overview uses exact authorized SKUs, keeps conflicts and missing as unknown and reconciles",()=>{
 const date="2026-11-30";
 const orders=["ABC","ABC1","AB","XYZ"].map((item,i)=>({...record("DDC","ORD"+i,date,1000,i+1),item}));
 const rows=["ABC","ABC","ABC1","ABC1","XYZ"].map((sku,i)=>({sku,brand:["A","Private","B","C","D"][i],team:i===1?"Other":"Lynn Team",month:11,value:null,quantity:null}));
 const matched=matchOrderBrands(orders,[{rows,sheet:"a",year:2026,file:"a",source:"a"}],{salesTeamPermissions:["Lynn Team"]} as import("../lib/types").User);
 assert.deepEqual(matched.map(r=>r.brand),["A",undefined,undefined,"D"]);
 const raw=operationsWorkflowView({orders:[dataset("DDC","orders","2026-07-01",date,matched)],invoices:[],receipts:[]},undefined,["DDC"])!;
 const {visible}=orderBrands(unpackOverview(packOverview(raw)).stages.orders.records,1);
 assert.deepEqual(visible.map(r=>r.kEUR),[1,1,2]);
 assert.equal(visible[1].other,true);
 assert.equal(visible[2].key,"");
});

test("orders read only the validated job column, preserving alphanumeric codes", () => {
  function parse(header: string) {
    const rows: (string | number)[][] = [[], []];
    for (const [col, [title, value]] of Object.entries({
      A: ["*单据编号", "O"],
      B: ["*单据状态", "已审核"],
      M: ["销售组织.名称", "DEHK"],
      Q: ["销售组.名称", "Team"],
      U: ["订货客户.名称", "Demo"],
      AD: ["*结算币种.货币代码", "EUR"],
      BL: ["*订单日期", "2026-12-01"],
      GD: ["*物料编码.编码", "XYZ123"],
      IC: [header, " 3ce0001 "],
      IZ: ["*数量", 1],
      JK: ["价税合计", 50],
    })) {
      const i = XLSX.utils.decode_col(col);
      rows[0][i] = title;
      rows[1][i] = value;
    }
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "sheet1");
    return parseOperationsRegister(
      {
        file: "test.xlsx",
        bytes: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
      },
      "orders",
      "DEHK",
      "2026-12-01",
      "2026-12-01",
    ).records[0];
  }
  assert.equal(parse("*项目编码.项目编码").jobPrefix, "3CE");
  assert.equal(parse("other").jobPrefix, undefined);
});

test("job fallback respects exact SKU priority, conflicts and archived workbook boundaries", () => {
  const date = "2026-11-30";
  const orders = ["ABC", "CON", "XYZ", "XYZ", "XYZ", "ABC99"].map(
    (item, i) => ({
      ...record("DDC", "O" + i, date, 1000, i + 2),
      item,
      jobPrefix: i < 3 ? "3CE" : undefined,
    }),
  );
  const rows = ["ABC", "CON", "CON"].map((sku, i) => ({
    sku,
    brand: i === 2 ? "B" : "A",
    team: "Team",
    month: 11,
    value: null,
    quantity: null,
  }));
  const origins = new WeakMap<OperationsWorkflowRecord, string>();
  const source = {
    ...dataset("DDC", "orders", "2026-07-01", date, orders),
    sheet: "sheet1",
    fingerprint: "reviewed",
  };
  const workflow = operationsWorkflowView(
    { orders: [source], invoices: [], receipts: [] },
    undefined,
    ["DDC"],
    undefined,
    undefined,
    origins,
  )!;
  const matched = matchOrderBrands(
    workflow.stages.orders.records,
    [{ rows, sheet: "stock", year: 2026, file: "a", source: "a" }],
    {} as import("../lib/types").User,
    {
      file: "file",
      sheet: "codes",
      source: "b",
      codes: { "3CE": "C" },
      legacy: { reviewed: { 5: "3CE" }, other: { 6: "3CE" } },
    },
    origins,
  );
  assert.deepEqual(
    matched.map((r) => r.brand),
    ["A", undefined, "C", "C", undefined, undefined],
  );
  assert.equal(
    orderBrands(matched).detail.reduce((sum, r) => sum + (r.kEUR ?? 0), 0),
    6,
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import { defaultFilters, getDashboardSnapshot } from "../lib/dashboard";
import { canExportData } from "../lib/permissions";
import { pipelineForWeek, type Opportunity, type PipelineSnapshot } from "../lib/pipeline";
import { defaultReceivablesFilters, getReceivables } from "../lib/receivables";
import { receivablesAgingSnapshots } from "../lib/receivables-trends";
import type { ReceivableRecord } from "../lib/receivables-types";
import { scopeInvoiceFollowUp, type OperationsInvoiceFollowUp } from "../lib/sales-operations-invoice-follow-up";
import { operationsWorkflowView } from "../lib/sales-operations-workflow";
import type { OperationsWorkflowDataset } from "../lib/sales-operations-workflow-types";
import { validSalesTeamPermissions } from "../lib/sales-team-scope";
import type { OrderBookLine, Snapshot, Store, User } from "../lib/types";

const user: User = {
  id: "team-viewer", email: "test@example.com", name: "Viewer", region: "APAC", role: "viewer",
  crossRegionView: false, permissions: {},
  salesTeamEntityPermissions: { dhk: ["view"], ddc: ["view"], dcp: ["view"] },
  access: { modules: ["overview", "pipeline", "sales-operations", "ar-aging"], export: true },
  salesTeamPermissions: ["Panny Team-L", "Panny Team-S"],
};
const months = (value: number | null) => Array<number | null>(12).fill(value);
const split = (external: number | null) => ({ external, group: null });
const monthly = (value: number | null) => ({ external: months(value), group: months(null) });
const snapshot: Snapshot = {
  entityId: "dhk", week: 49, year: 2026, month: 12, asOfDate: "2026-12-04",
  turnover: split(341227), monthTurnover: split(341227), monthEstimate: split(341227),
  orderbook: split(341227), nextOrderbook: split(341227), baseOverride: 341227,
  monthlyBaseOverride: months(341227), prospect: 341227, nextProspect: 341227,
  annualBudget: 341227, nextAnnualBudget: 341227, monthlyBudget: months(341227),
  monthlyProspect: months(341227), monthlySales: monthly(341227),
  monthlyOrderbook: monthly(341227), nextMonthlyOrderbook: monthly(341227),
  sourceFile: "week49.xlsx", sourceSheet: "Detail", sourceCells: { private: "Out-of-scope workbook total" },
  sourceNote: "Out-of-scope workbook total", findings: ["Out-of-scope workbook total"], sourceCheck: "Ready",
  policyMetrics: { "2026:all": { sales: 341227 } },
};
const state: Store = {
  version: 2, revision: 1, users: [user], snapshots: [snapshot], audit: [], batches: [], lines: [],
};
const line = (salesTeam: string, customer: string, total2026: number): OrderBookLine => ({
  id: customer, entityId: "dhk", week: 49, year: 2026, salesTeam, customer, product: customer,
  dgc: "", customerType: "External", quantity: 1, total2026, total2027: 0,
  monthly2026: [total2026, ...months(0).slice(1)], monthly2027: months(0),
  sourceFile: "week49.xlsx", sourceSheet: "Detail", sourceRow: 38,
});
const assertNoForeign = (data: unknown) =>
  assert.doesNotMatch(JSON.stringify(data), /Foreign account|Unnamed account|341227|Out-of-scope workbook total/);

test("sales snapshots and direct filters cannot expose another team or unallocated entity metrics", () => {
  const lines = [
    line("LVMH+Exclusive Team", "Owned L", 11),
    line("Panny Team-S", "Owned S", 7),
    line("Lynn Team", "Foreign account", 341227),
    line("Panny Team", "Unnamed account", 341227),
  ];
  const source = { ...state, lines, retainedTeamSource: { snapshots: [snapshot], lines, retainedAt: "2026-12-05" } };
  const permitted = getDashboardSnapshot(source, user, { ...defaultFilters, region: "China", year: 2026 });
  assert.equal(permitted.totals.orderbook, 18);
  assert.equal(permitted.totals.budget, null);
  assert.equal(permitted.totals.sales, null);
  assert.deepEqual(permitted.salesTeams, ["Panny Team-L", "Panny Team-S"]);
  assertNoForeign(permitted);
  assertNoForeign(getDashboardSnapshot(source, user, { ...defaultFilters, salesTeam: "Lynn Team" }));
  const actual = getDashboardSnapshot({
    ...source,
    teamActualData: {
      month: 10, year: 2026, reportingWeek: 44, currency: "EUR", unit: "kEUR",
      sourceFile: "team.xlsx", sourceSheet: "Actuals", mappings: {},
      rows: [["Panny Team-L", 9], ["Panny Team-S", 5], ["Lynn Team", 341227]].map(([team, amount]) => ({
        entityId: "dhk", salesType: "external", team: String(team), originalTeam: String(team),
        customer: String(team), monthly: months(Number(amount)), ytd: Number(amount), budget: Number(amount), sourceRow: 7,
      })),
    },
  }, user, { ...defaultFilters, region: "China", year: 2026 });
  assert.equal(actual.totals.sales, 14);
  assert.equal(actual.totals.budget, 14);
  assertNoForeign(actual);
  assert.equal(canExportData(user), false);
  assert.deepEqual(getDashboardSnapshot(state, { ...user, salesTeamPermissions: undefined }, defaultFilters).entities, []);
  assert.equal(validSalesTeamPermissions(["all"]), false);
  assert.equal(validSalesTeamPermissions(["Panny Team-L", "Panny Team–L"]), false);
});

test("Pipeline scopes current and comparison opportunity rows before totals", () => {
  const row = (team: string, name: string, amount: number): Opportunity => ({
    team, name, project: name, id: name, brand: "", customer: name, customerGroup: name, entityId: "dhk",
    status: "active", stage: "quote", currency: "EUR", amount, created: "2026-11-02", decided: null,
    keyProject: false, sourceRow: 2,
  });
  const crm: PipelineSnapshot = {
    id: "crm", entityId: "dhk", asOf: "2026-12-04", fileName: "crm.xlsx", sheet: "CRM", fingerprint: "crm",
    sourceExceptions: { 已审核: 341227 },
    rows: [row("Panny Team-L", "Owned", 9), row("Lynn Team", "Foreign account", 341227), row("", "Unnamed account", 341227)],
  };
  const data = pipelineForWeek([crm, {...crm, asOf: "2026-11-24"}], user, null);
  assert.deepEqual(data.current[0].rows.map((r) => r.name), ["Owned"]);
  assert.deepEqual(data.previous[0].rows.map((r) => r.name), ["Owned"]);
  assertNoForeign(data);
});

test("AR hides shared receipts and filters each historical cutoff before ranking", () => {
  const invoice = (salesTeam: string, customer: string, amount: number): ReceivableRecord => ({
    id: customer, entityId: "dhk", category: "invoice", salesTeam, customer, customerGroup: customer,
    subCustomer: "", pic: "", invoiceNumber: customer, invoiceDate: "2026-11-02", receivedDate: null,
    dueDate: null, asOfDate: "2026-11-30", terms: null, overdueDays: null, aging: "not-due", sourceAging: "",
    customerType: "External", amount, currency: "EUR", note: "", sourceFile: "ar.xlsx", sourceSheet: "AR", sourceRow: 2,
  });
  const owned = invoice("Panny Team-S", "Own AR", 13);
  const source = {...state, receivables: [
    owned,
    invoice("Lynn Team", "Foreign account", 341227),
    invoice("", "Unnamed account", 341227),
    {...owned, id: "shared", entityId: "china-payments", category: "unknown" as const, amount: 341227},
  ]};
  const current = getReceivables(source, user, defaultReceivablesFilters);
  assert.match(JSON.stringify(current), /Own AR/);
  assertNoForeign(current);
  assert.deepEqual(receivablesAgingSnapshots(source, ["dhk"], "2026-11-01", "2026-12-07", user).get("dhk")?.get("2026-11-30"), [owned]);
});

test("Sales Operations workflow and invoice follow-up use team-attributed amounts only", () => {
  const dataset: OperationsWorkflowDataset = {
    entity: "DEHK", from: "2026-07-01", asOf: "2026-12-07", file: "orders.xlsx", sheet: "Orders", fingerprint: "orders",
    records: [ ["Panny Team-S", "Own order", 18], ["Lynn Team", "Foreign account", 341227], [null, "Unnamed account", 341227] ]
      .map(([team, customer, amount]) => ({
        entity: "DEHK", team: team as string | null, customer: String(customer),
        document: String(customer), amount: Number(amount), currency: "EUR", date: "2026-12-07", sourceRow: 2,
      })),
  };
  const workflow = operationsWorkflowView({orders:[dataset], receipts:[], invoices:[]}, undefined, ["DEHK"], undefined, user);
  assert.deepEqual(workflow?.stages.orders.records.map(({ amount }) => amount), [18]);
  assertNoForeign(workflow);
  const location = {sheet:"Summary", range:"A1:G10"};
  const invoice = {forecast:10, approved:3, pending:2, gap:-7, attainment:0.5};
  const shipped = {ddcCost:20, dehkCustoms:5};
  const report: OperationsInvoiceFollowUp = {
    source:{file:"follow-up.xlsx", fingerprint:"follow-up"}, period:"2026-12", asOf:null, reportWeek:1, unit:"kEUR",
    invoiceActivity:{start:"2026-12-01",end:"2026-12-07"},
    invoices:{source:location, rows:[{team:"Panny Team-L",...invoice},{team:"Lynn Team",...invoice, forecast:341227}], total:{...invoice,forecast:341227}},
    shippedToInvoice:{source:location,rows:[{team:"Panny Team-S",...shipped},{team:"",...shipped,ddcCost:341227}],total:{...shipped,ddcCost:341227}},
  };
  const scoped = scopeInvoiceFollowUp(report, user);
  assert.deepEqual(scoped?.invoices.total, invoice);
  assert.deepEqual(scoped?.shippedToInvoice.total, shipped);
  assertNoForeign(scoped);
});

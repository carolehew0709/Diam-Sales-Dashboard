import type { TeamActualData } from "./team-actual-types";
import type { ReceivableRecord } from "./receivables-types";
import type { CustomerAnalysis } from "./graphics-types";
import type { MonthlyTarget } from "./monthly-target";
import type { EngineeringSnapshot, EngineeringTeamId } from "./engineering";
export type Role =
  "superadmin" | "region_admin" | "editor" | "viewer" | "audit_viewer";
export type Permission = "view" | "edit";
export type WorkspaceModule =
  | "overview"
  | "pipeline"
  | "sales-operations"
  | "ar-aging"
  | "quotation"
  | "engineering-dashboard"
  | "freight-quotation"
  | "logistics-statistics";
export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  region: string;
  crossRegionView: boolean;
  permissions: Record<string, Permission[]>;
  salesTeamPermissions?: string[];
  salesTeamEntityPermissions?: Record<string, Permission[]>;
  engineeringTeamPermissions?: Partial<Record<EngineeringTeamId, Permission[]>>;
  passwordHash?: string;
  disabled?: boolean;
  sessionVersion?: number;
  systemIdentity?: "apac-health" | "india-health";
  access?: { modules: WorkspaceModule[]; export: boolean };
};
export type Entity = {
  id: string;
  code: string;
  name: string;
  region: string;
  reportingRegion: string;
  businessUnit: string;
  description: string;
  aliases: string[];
};
export type Amount = number | null;
export type SalesType = "all" | "external" | "group";
export type Scenario = "Sales" | "Sales + Prospect";
export type Split = { external: Amount; group: Amount };
export type OrderBookLine = {
  amountsByYear?: Record<string, { total: Amount; monthly: Amount[] }>;
  id: string;
  entityId: string;
  week: number;
  year: number;
  product: string;
  customer: string;
  customerType: "External" | "Group" | "Unclassified";
  dgc: string;
  salesTeam?: string;
  quantity: Amount;
  total2026: number;
  total2027: number;
  monthly2026: Amount[];
  monthly2027: Amount[];
  sourceFile: string;
  sourceSheet: string;
  sourceRow: number;
};
export type Snapshot = {
  teamActualSource?: {year:number;month:number;week?:number;sourceFile:string;sourceSheet:string;budget:Split};
  managedCorrections?: boolean;
  managedBudgets?: Record<
    string,
    { value: Amount; pending: boolean; reason: string }
  >;
  policyMetrics?: Record<
    string,
    Partial<Record<"sales" | "orderbook" | "prospect" | "annual", number>>
  >;
  teamScope?: boolean;
  entityId: string;
  year: number;
  week: number;
  month: number;
  asOfDate: string;
  turnover: Split;
  monthTurnover: Split;
  monthEstimate: Split;
  orderbook: Split;
  nextOrderbook: Split;
  nextOrderbookOverride?: Amount;
  ddcAnnualTotal?: Amount;
  salesCardValue?: Amount;
  sourceExternalOrderbook?: Amount;
  sourceExternalMonthlyOrderbook?: Amount[];
  baseOverride: Amount;
  monthlyBaseOverride: Amount[] | null;
  prospect: Amount;
  nextProspect: Amount;
  annualBudget: Amount;
  nextAnnualBudget: Amount;
  monthlyBudget: Amount[];
  monthlyProspect: Amount[];
  monthlySales: { external: Amount[]; group: Amount[] };
  monthlyOrderbook: { external: Amount[]; group: Amount[] };
  nextMonthlyOrderbook: { external: Amount[]; group: Amount[] };
  sourceFile: string;
  sourceSheet: string;
  sourceNote: string;
  sourceCells: Record<string, string>;
  findings: string[];
  sourceCheck: "Ready" | "Review";
  publishedAt?: string;
};
export type Finding = {
  severity: "error" | "review" | "info";
  message: string;
  code?: string;
  params?: Record<string, string | number>;
};
export type PublicationSlice = {
  engineeringSnapshots?: EngineeringSnapshot[];
  monthlyTargets?: MonthlyTarget[];
  monthlySalesCloses?: MonthlySalesClose[];
  budgetVersions?: BudgetVersion[];
  correctionVersions?: CorrectionVersion[];
  teamActualData?: TeamActualData;
  snapshots: Snapshot[];
  lines: OrderBookLine[];
  customerAnalyses: CustomerAnalysis[];
  receivables: ReceivableRecord[];
};
export type MonthlySalesClose = {
  entityId: string;
  year: number;
  /** Closed monthly invoiced amounts from January, in kEUR. */
  monthly: number[];
  sourceFile: string;
  sourceSheet: string;
  sourceRange: string;
  sourceNote: string;
};
export type Publication = {
  teamReference?: { before: Store["retainedTeamSource"]; after: Store["retainedTeamSource"] };
  scopes: string[];
  before: PublicationSlice;
  after: PublicationSlice;
  reason: string;
  reviewVersion: string;
  restoredAt?: string;
  restoredBy?: string;
};
export type BudgetVersion = {
  id: string;
  entityId: string;
  year: number;
  total: Amount;
  external: Amount;
  group: Amount;
  pending?: boolean;
  reason: string;
  actor: string;
  at: string;
  revokedAt?: string;
};
export type CorrectionVersion = {
  id: string;
  entityId: string;
  year: number;
  weeks: number[];
  salesType: SalesType;
  metric: "sales" | "orderbook" | "prospect" | "annual";
  value: number;
  reason: string;
  actor: string;
  at: string;
  revokedAt?: string;
};
export type ImportBatch = {
  engineeringSnapshot?: EngineeringSnapshot;
  monthlyTargets?: MonthlyTarget[];
  monthlySalesCloses?: MonthlySalesClose[];
  receivablesEntityIds?: string[];
  adjustment?: {
    kind: "budget" | "correction";
    entityId: string;
    year: number;
    reason: string;
    total?: number | null;
    external?: number | null;
    group?: number | null;
    weeks?: number[];
    salesType?: string;
    metric?: string;
    value?: number;
  };
  adjustedRecordId?: string;
  adjustmentBase?: string;
  updateTeamReporting?: boolean;
  teamActualData?: TeamActualData;
  fingerprint?: string;
  templateVersion?: string;
  publication?: Publication;
  selectedScopes?: string[];
  customerAnalysis?: CustomerAnalysis;
  receivables?: ReceivableRecord[];
  receivablesKind?: "aging" | "payments";
  id: string;
  fileName: string;
  sourceType: "Excel" | "Manual";
  status: "review" | "published" | "rejected" | "restored";
  entityIds: string[];
  submittedBy: string;
  submittedAt: string;
  publishedBy?: string;
  publishedAt?: string;
  findings: Finding[];
  snapshots: Snapshot[];
  lines: OrderBookLine[];
  sheets: { name: string; rows: number; kind: string }[];
  revision?: number;
};
export type AuditEvent = {
  id: string;
  at: string;
  actor: string;
  action: string;
  subject: string;
};
export type Store = {
  writeReceipts?: import("./write-receipt").WriteReceipt[];
  domesticFreightEntries?: import("./domestic-freight").DomesticFreightEntry[];
  domesticFreight?: import("./domestic-freight").PublishedDomesticFreight[];
  freightQuotes?: import("./freight-quote").FreightStore;
  shipmentRegister?: import("./shipment-register").ShipmentRecord[];
  shipmentRegisterArchives?: {
    previousSha: string;
    replacementSha: string;
    archivedAt: string;
    records: import("./shipment-register").ShipmentRecord[];
  }[];
  engineeringSnapshots?: EngineeringSnapshot[];
  monthlyTargets?: MonthlyTarget[];
  operationsAnalysis?: { at: string; hashes: Record<import("./operations-analysis").Report, string> & { rebate?: string; jobBrands?: string } };
  salesOperations?: import("./sales-operations-types").SalesOperationsSnapshot;
  salesOperationsWorkflow?: import("./sales-operations-workflow-types").OperationsWorkflowSources;
  salesOperationsInvoiceFollowUp?: import("./sales-operations-invoice-follow-up").OperationsInvoiceFollowUp;
  pipelineSnapshots?: import("./pipeline").PipelineSnapshot[];
  monthlySalesCloses?: MonthlySalesClose[];
  teamActualData?: TeamActualData;
  retainedTeamSource?: { snapshots: Snapshot[]; lines: OrderBookLine[]; retainedAt: string; reviewedScopes?: string[]; reviewedAt?: string };
  approvedTeamBudgets?: import("./approved-team-budgets").ApprovedTeamBudget[];
  budgetVersions?: BudgetVersion[];
  correctionVersions?: CorrectionVersion[];
  customerAnalyses?: CustomerAnalysis[];
  receivables?: ReceivableRecord[];
  receivablesUpdatedAt?: string;
  version: number;
  revision: number;
  dataUpdatedAt?: string;
  users: User[];
  snapshots: Snapshot[];
  lines: OrderBookLine[];
  batches: ImportBatch[];
  audit: AuditEvent[];
};
export type Filters = {
  week?: number;
  salesTeam?: string;
  customer?: string;
  region: string;
  bu: string;
  entity: string;
  year: number;
  scenario: Scenario;
  salesType: SalesType;
};

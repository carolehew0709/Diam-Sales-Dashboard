import { entities } from "./entities";
import { canAccessModule, canPublish, canView } from "./permissions";
import { canViewSalesTeam } from "./sales-team-scope";
import type { Store, User } from "./types";

export type InvoiceFollowUpAmounts = {
  forecast: number;
  approved: number;
  pending: number;
  attainment: number | null;
  gap: number;
};

export type ShippedToInvoiceAmounts = {
  ddcCost: number;
  dehkCustoms: number;
};

type FollowUpSummary<Amounts> = {
  source: { sheet: string; range: string };
  rows: ({ team: string } & Amounts)[];
  total: Amounts;
};

export type OperationsInvoiceFollowUp = {
  period: string;
  asOf: string | null;
  reportWeek: number | null;
  invoiceActivity: { start: string; end: string };
  unit: "kEUR";
  source: { file: string; fingerprint: string };
  invoices: FollowUpSummary<InvoiceFollowUpAmounts>;
  shippedToInvoice: FollowUpSummary<ShippedToInvoiceAmounts>;
};

const invoiceFollowUpEntities = [
  entities.find(({ id }) => id === "ddc")!,
  entities.find(({ id }) => id === "dhk")!,
];

export function hasOperationsInvoiceFollowUpAccess(user: User) {
  return (
    canAccessModule(user, "sales-operations") &&
    invoiceFollowUpEntities.every((entity) => canView(user, entity))
  );
}

export function canPublishOperationsInvoiceFollowUp(user: User) {
  return (
    canAccessModule(user, "sales-operations") &&
    invoiceFollowUpEntities.every((entity) => canPublish(user, entity))
  );
}

export function scopeInvoiceFollowUp(
  report: OperationsInvoiceFollowUp | undefined,
  user: User,
  mappings?: Store["teamActualData"],
) {
  if (!report || user.salesTeamPermissions === undefined) return report;
  const invoices = report.invoices.rows.filter(({ team }) => canViewSalesTeam(user, team, mappings));
  const shipped = report.shippedToInvoice.rows.filter(({ team }) => canViewSalesTeam(user, team, mappings));
  if (!invoices.length && !shipped.length) return undefined;
  const sum = <Key extends string>(rows: Record<Key, number>[], key: Key) =>
    rows.reduce((total, row) => total + row[key], 0);
  const forecast = sum(invoices, "forecast");
  const approved = sum(invoices, "approved");
  const pending = sum(invoices, "pending");
  return {
    ...report,
    invoices: {
      ...report.invoices,
      rows: invoices,
      total: {
        forecast, approved, pending,
        gap: approved - forecast,
        attainment: forecast ? (approved + pending) / forecast : null,
      },
    },
    shippedToInvoice: {
      ...report.shippedToInvoice,
      rows: shipped,
      total: { ddcCost: sum(shipped, "ddcCost"), dehkCustoms: sum(shipped, "dehkCustoms") },
    },
  };
}

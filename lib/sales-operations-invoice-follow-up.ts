import { entities } from "./entities";
import { canAccessModule, canPublish, canView } from "./permissions";
import type { User } from "./types";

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

import type { AuditEvent, User } from "./types";

export type RegistrationRecord = { id: string; version: number; registration?: LogisticsRegistration; source?: unknown };

export function newRegistration(user: Pick<User, "id" | "name" | "email">): LogisticsRegistration {
  return { ownerId: user.id, ownerName: user.name, ownerEmail: user.email, status: "draft" };
}

export function restoreRegistrationOwners<T extends RegistrationRecord>(
  records: T[],
  audit: readonly Pick<AuditEvent, "subject" | "actor" | "action">[],
  users: readonly Pick<User, "id" | "name" | "email">[],
  createAction: string,
) {
  if (records.every(({ registration, source }) => registration || source)) return records;
  const creators = new Map(audit.filter(({ action }) => action === createAction)
    .map(({ subject, actor }) => [subject, actor]));
  const accounts = new Map(users.map((user) => [user.id, user]));
  return records.map((record) => {
    if (record.registration || record.source) return record;
    const ownerId = creators.get(record.id);
    if (!ownerId) return record;
    const user = accounts.get(ownerId);
    return { ...record, registration: user ? newRegistration(user) : { ownerId, ownerName: ownerId, status: "draft" as const } };
  });
}

export type LogisticsRegistration = {
  ownerId: string;
  ownerName: string;
  ownerEmail?: string;
  status: "draft" | "confirmed" | "submitted" | "approved" | "returned";
  reviewedBy?: string;
  reviewedAt?: string;
  returnNote?: string;
};

export type LogisticsActor = { id: string; edit: boolean; review: boolean };

export const registrationStages = ["draft", "submitted", "returned", "approved", "imported"] as const;
export type RegistrationStage = typeof registrationStages[number];
export type ReviewAction = "submit" | "approve" | "return";
export type ReviewInput = { id: string; version: number; action: ReviewAction; note?: string };
export type SaveIntent = { intent?: "submit" | "approve" };

export function registrationStage(record: Pick<RegistrationRecord, "registration" | "source">) {
  const status = record.registration?.status;
  // Legacy confirmation was performed by the operator, never by a reviewer.
  return status === "confirmed" ? "submitted" : status ?? (record.source ? "imported" : "unattributed");
}

export function isReported(record: Pick<RegistrationRecord, "registration" | "source">) {
  const stage = registrationStage(record);
  return stage === "approved" || stage === "imported";
}

export function visibleRegistration(record: RegistrationRecord, id: string, review: boolean) {
  return isReported(record) || record.registration?.ownerId === id ||
    (review && registrationStage(record) !== "draft");
}

export function registrationPermissions(registration: LogisticsRegistration | undefined, actor: LogisticsActor) {
  const owns = registration?.ownerId === actor.id;
  const stage = registrationStage({ registration });
  const pending = stage === "submitted";
  const editable = owns && (stage === "draft" || stage === "returned");
  const reviewer = actor.edit && actor.review;
  return {
    edit: actor.edit && (editable || (reviewer && (pending || !registration || stage === "approved"))),
    submit: actor.edit && editable,
    approve: reviewer && pending,
    return: reviewer && pending,
  };
}

export function registrationOwner(registration: LogisticsRegistration) {
  return registration.ownerEmail
    ? `${registration.ownerName} (${registration.ownerEmail})`
    : registration.ownerName;
}

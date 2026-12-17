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
  status: "draft" | "confirmed" | "returned";
};

export type LogisticsActor = { id: string; edit: boolean; review: boolean };

export function registrationPermissions(registration: LogisticsRegistration | undefined, actor: LogisticsActor) {
  const owns = registration?.ownerId === actor.id;
  const confirmed = registration?.status === "confirmed";
  return {
    edit: actor.edit && (actor.review || (owns && !confirmed)),
    confirm: actor.edit && owns && !confirmed,
    return: actor.review && confirmed,
  };
}

export function registrationOwner(registration: LogisticsRegistration) {
  return registration.ownerEmail
    ? `${registration.ownerName} (${registration.ownerEmail})`
    : registration.ownerName;
}

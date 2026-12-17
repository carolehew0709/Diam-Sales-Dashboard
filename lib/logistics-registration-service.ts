import { randomUUID } from "node:crypto";
import { ApiError } from "./auth";
import { registrationPermissions, type LogisticsActor, type RegistrationRecord } from "./logistics-registration";
import type { AuditEvent, User } from "./types";

export function updateRegistration<T extends RegistrationRecord>(
  record: T,
  body: Record<string, unknown>,
  actor: LogisticsActor,
  audit: AuditEvent[],
  actionPrefix: string,
): T {
  if (record.version !== body.version) throw new ApiError(409, "shipment.conflict");
  const action = body.action;
  if (action !== "confirm" && action !== "return") throw new ApiError(400, "shipment.invalid");
  if (!record.registration || !registrationPermissions(record.registration, actor)[action])
    throw new ApiError(403, "logistics.registrationRestricted");

  const at = new Date().toISOString();
  const next: T = {
    ...record,
    version: record.version + 1,
    registration: { ...record.registration, status: action === "confirm" ? "confirmed" : "returned" },
  };
  audit.push({ id: randomUUID(), at, actor: actor.id, action: `${actionPrefix}.${action}`, subject: record.id });
  return next;
}

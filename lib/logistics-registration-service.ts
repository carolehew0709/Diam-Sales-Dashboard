import { randomUUID } from "node:crypto";
import { ApiError } from "./auth";
import {
  newRegistration, registrationPermissions, type LogisticsActor, type LogisticsRegistration, type RegistrationRecord,
} from "./logistics-registration";
import type { AuditEvent, User } from "./types";

function review(registration: LogisticsRegistration, actor: LogisticsActor, action: unknown, note?: unknown): LogisticsRegistration {
  if (action !== "submit" && action !== "approve" && action !== "return")
    throw new ApiError(400, "shipment.invalid");
  if (!registrationPermissions(registration, actor)[action])
    throw new ApiError(403, "logistics.registrationRestricted");
  const { ownerId, ownerName, ownerEmail } = registration;
  const owner = { ownerId, ownerName, ownerEmail };
  if (action === "submit") return { ...owner, status: "submitted" };
  const decision = { reviewedBy: actor.id, reviewedAt: new Date().toISOString() };
  if (action === "approve") return { ...owner, status: "approved", ...decision };
  if (note !== undefined && (typeof note !== "string" || note.length > 500))
    throw new ApiError(400, "shipment.invalid");
  return { ...owner, status: "returned", ...decision, returnNote: note?.trim() };
}

// Saving changes and submitting or approving them is a single versioned write.
export function savedRegistration(
  previous: RegistrationRecord | undefined, user: User, actor: LogisticsActor, intent: unknown,
): LogisticsRegistration {
  const prior = previous?.registration;
  if (previous && !registrationPermissions(prior, actor).edit)
    throw new ApiError(403, "logistics.registrationRestricted");
  let registration = prior ?? newRegistration(user);
  if (previous && (!prior || prior.status === "approved")) {
    // Editing a published row invalidates the earlier approval.
    registration = { ...registration, status: "submitted", reviewedAt: undefined, reviewedBy: undefined };
  }
  if (intent === undefined) return registration;
  if (intent !== "submit" && intent !== "approve") throw new ApiError(400, "shipment.invalid");
  if (intent === "approve" && !previous) throw new ApiError(403, "logistics.registrationRestricted");
  return review(registration, actor, intent);
}

export function updateRegistration<T extends RegistrationRecord>(
  record: T,
  body: Record<string, unknown>,
  actor: LogisticsActor,
  audit: AuditEvent[],
  actionPrefix: string,
): T {
  if (record.version !== body.version) throw new ApiError(409, "shipment.conflict");
  if (!record.registration) throw new ApiError(403, "logistics.registrationRestricted");
  const action = body.action === "confirm" ? "submit" : body.action;
  const registration = review(record.registration, actor, action, body.note);
  audit.push({
    id: randomUUID(), at: new Date().toISOString(), actor: actor.id, action: `${actionPrefix}.${action}`, subject: record.id,
  });
  return { ...record, version: record.version + 1, registration };
}

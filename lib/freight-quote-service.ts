import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { ApiError } from "./auth";
import { entities } from "./entities";
import {
  freightContainerTypes,
  freightCurrencies,
  freightDefaults,
  freightFeeIds,
  nonFclFees,
  freightIncoterms,
  freightMinorUnits,
  freightModes,
  type FreightAssignment,
  type FreightDraft,
  type FreightFee,
  type FreightGuestQuote,
  type FreightInquiry,
  type FreightLine,
  type FreightStaffAssignment,
  type FreightStore,
} from "./freight-quote";
import {
  canAccessModule,
  canEdit,
  canExportData,
  canView,
} from "./permissions";
import type { Store, User } from "./types";

const inviteLifetime = 14 * 24 * 60 * 60 * 1000;
const emptyStore: FreightStore = { inquiries: [], assignments: [] };

export function freightGuestEnabled() {
  return (
    process.env.NODE_ENV !== "production" ||
    (process.env.DIAM_FREIGHT_GUEST_ENABLED === "1" &&
      !!process.env.DATABASE_URL)
  );
}

export function freightState(state: Store) {
  return state.freightQuotes ?? emptyStore;
}

function writeState(state: Store) {
  return (state.freightQuotes ??= { inquiries: [], assignments: [] });
}

export function freightInput(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ApiError(400, "freight.invalidInput");
  return value as Record<string, unknown>;
}

function field(value: unknown, length: number, required = false) {
  if (typeof value !== "string")
    throw new ApiError(400, "freight.invalidInput");
  const result = value.trim();
  if (
    result.length > length ||
    (required && !result) ||
    /[\u0000-\u001f\u007f]/.test(result)
  )
    throw new ApiError(400, "freight.invalidInput");
  return result;
}

function option<T extends string>(value: unknown, options: readonly T[]) {
  if (typeof value !== "string" || !options.includes(value as T))
    throw new ApiError(400, "freight.invalidInput");
  return value as T;
}

function selectedFees(value: unknown, allowed: readonly FreightFee[]) {
  if (!Array.isArray(value) || !value.length || value.length > allowed.length)
    throw new ApiError(400, "freight.selectFees");
  const selected = value.map((id) => option(id, allowed));
  if (new Set(selected).size !== selected.length)
    throw new ApiError(400, "freight.selectFees");
  return allowed.filter((id) => selected.includes(id));
}

function measurement(value: unknown) {
  const result = field(value ?? "", 20);
  if (result && !/^\d{1,10}(?:\.\d{1,6})?$/.test(result))
    throw new ApiError(400, "freight.invalidInput");
  return result;
}

export function requireFreightStaff(user: User) {
  if (!canAccessModule(user, "freight-quotation"))
    throw new ApiError(403, "common.noAccess");
}

function scopedEntity(user: User, entityId: string, write: boolean) {
  requireFreightStaff(user);
  const entity = entities.find((item) => item.id === entityId);
  if (!entity || !(write ? canEdit(user, entity) : canView(user, entity)))
    throw new ApiError(403, "common.noAccess");
}

function findInquiry(data: FreightStore, id: unknown) {
  const inquiry = data.inquiries.find((item) => item.id === id);
  if (!inquiry) throw new ApiError(404, "freight.notFound");
  return inquiry;
}

function findAssignment(data: FreightStore, id: unknown) {
  const assignment = data.assignments.find((item) => item.id === id);
  if (!assignment) throw new ApiError(404, "freight.notFound");
  return assignment;
}

function audit(state: Store, actor: string, action: string, subject: string) {
  state.audit.push({
    id: randomUUID(),
    at: new Date().toISOString(),
    actor,
    action,
    subject,
  });
}

function staffAssignment(
  assignment: FreightAssignment,
): FreightStaffAssignment {
  const { inviteHash, draft, ...safe } = assignment;
  return safe;
}

// Compare business fields in a fixed order, independent of PostgreSQL JSON key order.
function inquiryKey(q: FreightInquiry) {
  return JSON.stringify([
    q.entityId, q.project, q.customer, q.origin, q.destination, q.deliveryAddress,
    q.mode, q.container?.type, q.container?.count, q.incoterm, q.currency, q.pieces || "",
    q.dimensions || "", q.chargeableKg || "", q.grossKg, q.volumeM3,
    q.ddcServiceFee, q.riskSurcharge, [...q.feeIds].sort(),
  ]);
}

const retryWindow = 5 * 60 * 1000;

function recentMatch(a: FreightInquiry, b: FreightInquiry) {
  return Math.abs(Date.parse(a.createdAt) - Date.parse(b.createdAt)) <= retryWindow &&
    inquiryKey(a) === inquiryKey(b);
}

export function listFreightQuotes(state: Store, user: User) {
  requireFreightStaff(user);
  const data = freightState(state);
  const viewable = entities.filter((entity) => canView(user, entity));
  const allowed = new Set(viewable.map((entity) => entity.id));
  const invited = new Set(data.assignments.map((item) => item.inquiryId));
  const visible = data.inquiries
    .filter((item) => allowed.has(item.entityId))
    .slice()
    .reverse();
  // Hide only redundant empty retries. Never discard a supplier link or a revision.
  const groups = new Map<string, FreightInquiry[]>();
  const keep = new Set(invited);
  for (const item of visible) {
    const key = inquiryKey(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    for (const item of group) {
      if (!group.some((other) => keep.has(other.id) && recentMatch(item, other)))
        keep.add(item.id);
    }
  }
  const inquiries = visible.filter((item) => keep.has(item.id));
  const ids = new Set(inquiries.map((inquiry) => inquiry.id));
  return {
    inquiries,
    assignments: data.assignments
      .filter((assignment) => ids.has(assignment.inquiryId))
      .map(staffAssignment),
    editableEntities: viewable
      .filter((entity) => canEdit(user, entity))
      .map(({ id, code }) => ({ id, code })),
    guestEnabled: freightGuestEnabled(),
  };
}

function inquiryFields(
  user: User,
  input: Record<string, unknown>,
) {
  const entityId = field(input.entityId, 30, true);
  scopedEntity(user, entityId, true);
  if (
    typeof input.ddcServiceFee !== "boolean" ||
    typeof input.riskSurcharge !== "boolean"
  )
    throw new ApiError(400, "freight.invalidInput");
  const pieces = field(input.pieces ?? "", 10);
  if (pieces && !/^[1-9]\d{0,9}$/.test(pieces))
    throw new ApiError(400, "freight.invalidInput");
  const mode = option(input.mode, freightModes);
  const count = field(input.containerCount ?? "", 10);
  const type = field(input.containerType ?? "", 8);
  if (mode === "sea-fcl" ? !/^[1-9]\d{0,9}$/.test(count) || !type : !!(type || count))
    throw new ApiError(400, "freight.invalidContainer");
  return {
    entityId,
    project: field(input.project, 100, true),
    customer: field(input.customer, 120, true),
    origin: field(input.origin, 100, true),
    destination: field(input.destination, 100, true),
    deliveryAddress: field(input.deliveryAddress ?? "", 200),
    mode,
    ...(mode === "sea-fcl" ? {
      container: { type: option(type, freightContainerTypes), count: Number(count) },
    } : {}),
    incoterm: option(input.incoterm, freightIncoterms),
    currency: option(input.currency, freightCurrencies),
    pieces,
    dimensions: field(input.dimensions ?? "", 200),
    chargeableKg: measurement(input.chargeableKg),
    grossKg: measurement(input.grossKg),
    volumeM3: measurement(input.volumeM3),
    ddcServiceFee: input.ddcServiceFee,
    riskSurcharge: input.riskSurcharge,
    feeIds: selectedFees(input.feeIds, mode === "sea-fcl" ? freightFeeIds : nonFclFees),
  };
}

export function updateFreightInquiry(state: Store, user: User, input: Record<string, unknown>) {
  const data = freightState(state);
  const current = findInquiry(data, input.id);
  scopedEntity(user, current.entityId, true);
  if (data.assignments.some((item) => item.inquiryId === current.id))
    throw new ApiError(409, "freight.inquiryLocked");
  const version = current.version ?? 1;
  if (input.version !== version) throw new ApiError(409, "freight.versionConflict");
  const updated: FreightInquiry = {
    ...inquiryFields(user, input),
    id: current.id,
    createdAt: current.createdAt,
    version: version + 1,
  };
  if (data.inquiries.some((other) => other.id !== current.id && recentMatch(updated, other)))
    throw new ApiError(409, "freight.identicalInquiry");
  data.inquiries[data.inquiries.indexOf(current)] = updated;
  audit(state, user.id, "freight.inquiryUpdated", current.id);
  return updated;
}

export function createFreightInquiry(state: Store, user: User, input: Record<string, unknown>) {
  const inquiry: FreightInquiry = {
    ...inquiryFields(user, input),
    id: randomUUID(),
    version: 1,
    createdAt: new Date().toISOString(),
  };
  const data = writeState(state);
  const matches = data.inquiries.filter((other) => recentMatch(inquiry, other)).reverse();
  if (matches.length) {
    const invited = new Set(data.assignments.map((item) => item.inquiryId));
    return matches.find((other) => invited.has(other.id)) ?? matches[0];
  }
  data.inquiries.push(inquiry);
  audit(state, user.id, "freight.inquiryCreated", inquiry.id);
  return inquiry;
}

export function inviteFreightContact(
  state: Store,
  user: User,
  input: Record<string, unknown>,
) {
  const data = writeState(state);
  const inquiry = findInquiry(data, input.inquiryId);
  scopedEntity(user, inquiry.entityId, true);
  if (!freightGuestEnabled()) throw new ApiError(403, "freight.guestDisabled");
  if ((input.inquiryVersion ?? 1) !== (inquiry.version ?? 1))
    throw new ApiError(409, "freight.versionConflict");
  const contact = field(input.contact, 100, true);
  const feeIds = selectedFees(input.feeIds, inquiry.feeIds);
  const code = randomBytes(32).toString("base64url");
  const assignment: FreightAssignment = {
    id: randomUUID(),
    inquiryId: inquiry.id,
    contact,
    feeIds,
    status: "draft",
    version: 1,
    inviteHash: hashInvite(code),
    inviteExpiresAt: new Date(Date.now() + inviteLifetime).toISOString(),
    draft: freightDefaults(feeIds),
    revisions: [],
  };
  data.assignments.push(assignment);
  audit(state, user.id, "freight.invited", assignment.id);
  return { assignment: staffAssignment(assignment), code };
}

export function changeFreightInvitation(
  state: Store,
  user: User,
  input: Record<string, unknown>,
  revoke: boolean,
) {
  const data = freightState(state);
  const assignment = findAssignment(data, input.id);
  const inquiry = findInquiry(data, assignment.inquiryId);
  scopedEntity(user, inquiry.entityId, true);
  if (!revoke && !freightGuestEnabled())
    throw new ApiError(403, "freight.guestDisabled");
  const code = revoke ? "" : randomBytes(32).toString("base64url");
  assignment.inviteHash = code ? hashInvite(code) : "";
  assignment.inviteExpiresAt = new Date(
    Date.now() + (code ? inviteLifetime : 0),
  ).toISOString();
  // Rotating access changes the credential, while keeping any saved draft and quote versions.
  audit(
    state,
    user.id,
    revoke ? "freight.inviteRevoked" : "freight.inviteRotated",
    assignment.id,
  );
  return { assignment: staffAssignment(assignment), code };
}

export function hashInvite(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

// Bind the shareable code to the current invitation so rotation revokes both
// the original code and any links issued to staff for that invitation.
function shareCode(assignment: FreightAssignment) {
  const secret = process.env.DIAM_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new ApiError(503, "freight.unavailable");
  return createHmac("sha256", secret)
    .update("diam.freight.share.v1:")
    .update(JSON.stringify([assignment.id, assignment.inviteHash, assignment.inviteExpiresAt]))
    .digest("base64url");
}

export function freightInvitationLink(state: Store, user: User, id: unknown) {
  const data = freightState(state);
  const assignment = findAssignment(data, id);
  const inquiry = findInquiry(data, assignment.inquiryId);
  scopedEntity(user, inquiry.entityId, true);
  activeFreightInvite(state, assignment.inviteHash, assignment.id);
  return { assignment: staffAssignment(assignment), code: shareCode(assignment) };
}

export function freightSignIn(state: Store, code: string) {
  if (!freightGuestEnabled()) throw new ApiError(403, "freight.guestDisabled");
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new ApiError(401, "freight.inviteInvalid");
  const hash = hashInvite(code);
  const supplied = Buffer.from(code);
  const assignment = freightState(state).assignments.find((item) =>
    item.inviteHash && Date.parse(item.inviteExpiresAt) > Date.now() &&
    (item.inviteHash === hash || timingSafeEqual(Buffer.from(shareCode(item)), supplied)),
  );
  if (!assignment) throw new ApiError(401, "freight.inviteInvalid");
  return assignment;
}

export function activeFreightInvite(state: Store, hash: string, id?: string) {
  if (!freightGuestEnabled()) throw new ApiError(403, "freight.guestDisabled");
  const assignment = freightState(state).assignments.find(
    (item) =>
      (!id || item.id === id) &&
      hash &&
      item.inviteHash === hash &&
      Date.parse(item.inviteExpiresAt) > Date.now(),
  );
  if (!assignment) throw new ApiError(401, "freight.inviteInvalid");
  return assignment;
}

export function freightGuestView(
  state: Store,
  assignment: FreightAssignment,
): FreightGuestQuote {
  const inquiry = findInquiry(freightState(state), assignment.inquiryId);
  const latest = assignment.revisions.at(-1);
  return {
    inquiry: {
      id: inquiry.id,
      project: inquiry.project,
      customer: inquiry.customer,
      origin: inquiry.origin,
      destination: inquiry.destination,
      deliveryAddress: inquiry.deliveryAddress,
      mode: inquiry.mode,
      container: inquiry.container,
      incoterm: inquiry.incoterm,
      currency: inquiry.currency,
      pieces: inquiry.pieces,
      dimensions: inquiry.dimensions,
      chargeableKg: inquiry.chargeableKg,
      grossKg: inquiry.grossKg,
      volumeM3: inquiry.volumeM3,
    },
    assignment: {
      id: assignment.id,
      contact: assignment.contact,
      version: assignment.version,
      status: assignment.status,
      feeIds: assignment.feeIds,
      draft: assignment.draft,
    },
    returnNote:
      latest?.review?.outcome === "returned" ? latest.review.note : "",
  };
}

function parseDraft(
  input: Record<string, unknown>,
  feeIds: readonly FreightFee[],
) {
  const validUntil = field(input.validUntil, 10);
  if (validUntil) {
    const date = new Date(validUntil + "T00:00:00Z");
    if (
      !/^\d{4}-\d\d-\d\d$/.test(validUntil) ||
      !Number.isFinite(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== validUntil
    )
      throw new ApiError(400, "freight.validDate");
  }
  if (!Array.isArray(input.lines) || input.lines.length !== feeIds.length)
    throw new ApiError(400, "freight.fieldsScope");
  const mapped = new Map<FreightFee, FreightLine>();
  for (const row of input.lines) {
    const value = freightInput(row);
    if (
      Object.keys(value).some(
        (key) => !["feeId", "name", "amount", "note"].includes(key),
      )
    )
      throw new ApiError(400, "freight.fieldsScope");
    const feeId = option(value.feeId, feeIds);
    if (mapped.has(feeId)) throw new ApiError(400, "freight.fieldsScope");
    const amount = field(value.amount, 16);
    if (amount && freightMinorUnits(amount) === null)
      throw new ApiError(400, "freight.validAmount");
    mapped.set(feeId, {
      feeId,
      name: field(value.name, 100),
      amount,
      note: field(value.note, 240),
    });
  }
  return {
    validUntil,
    lines: feeIds.map((id) => mapped.get(id)!),
  } satisfies FreightDraft;
}

function requireVersion(assignment: FreightAssignment, version: unknown) {
  if (assignment.version !== version)
    throw new ApiError(409, "freight.versionConflict");
}

export function saveFreightGuest(
  state: Store,
  credential: { id: string; hash: string },
  input: Record<string, unknown>,
  submit: boolean,
) {
  const assignment = activeFreightInvite(state, credential.hash, credential.id);
  requireVersion(assignment, input.version);
  if (assignment.status !== "draft" && assignment.status !== "returned")
    throw new ApiError(409, "freight.readOnly");
  if (
    Object.keys(input).some(
      (key) => !["action", "lines", "validUntil", "version"].includes(key),
    )
  )
    throw new ApiError(400, "freight.fieldsScope");
  const draft = parseDraft(input, assignment.feeIds);
  if (
    submit &&
    (!draft.validUntil || !draft.lines.some((line) => line.amount !== ""))
  )
    throw new ApiError(400, "freight.submitRequirements");
  assignment.draft = draft;
  assignment.version++;
  if (submit) {
    assignment.status = "submitted";
    assignment.revisions.push({
      ...draft,
      number: assignment.revisions.length + 1,
      submittedAt: new Date().toISOString(),
    });
    audit(state, assignment.id, "freight.submitted", assignment.id);
  }
  return freightGuestView(state, assignment);
}

export function reviewFreightQuote(
  state: Store,
  user: User,
  input: Record<string, unknown>,
  outcome: "returned" | "confirmed",
) {
  const data = freightState(state);
  const assignment = findAssignment(data, input.id);
  const inquiry = findInquiry(data, assignment.inquiryId);
  scopedEntity(user, inquiry.entityId, true);
  requireVersion(assignment, input.version);
  const revision = assignment.revisions.at(-1);
  if (assignment.status !== "submitted" || !revision)
    throw new ApiError(409, "freight.reviewState");
  const feeInput =
    input.fees === undefined
      ? {
          ddc: inquiry.ddcServiceFee,
          risk: inquiry.riskSurcharge,
          riskBase: "",
        }
      : freightInput(input.fees);
  if (typeof feeInput.ddc !== "boolean" || typeof feeInput.risk !== "boolean")
    throw new ApiError(400, "freight.invalidInput");
  const riskBase = feeInput.risk ? field(feeInput.riskBase ?? "", 16) : "";
  if (riskBase !== "" && freightMinorUnits(riskBase) === null)
    throw new ApiError(400, "freight.validAmount");
  revision.review = {
    outcome,
    at: new Date().toISOString(),
    actor: user.id,
    note: field(input.note ?? "", 240, outcome === "returned"),
    ...(outcome === "confirmed"
      ? { fees: { ddc: feeInput.ddc, risk: feeInput.risk, riskBase } }
      : {}),
  };
  assignment.status = outcome;
  assignment.version++;
  audit(state, user.id, "freight." + outcome, assignment.id);
  return staffAssignment(assignment);
}

export function confirmedFreightQuote(state: Store, user: User, id: string) {
  if (!canExportData(user)) throw new ApiError(403, "common.noAccess");
  const data = freightState(state);
  const assignment = findAssignment(data, id);
  const inquiry = findInquiry(data, assignment.inquiryId);
  scopedEntity(user, inquiry.entityId, false);
  const revision = assignment.revisions.at(-1);
  if (
    assignment.status !== "confirmed" ||
    revision?.review?.outcome !== "confirmed"
  )
    throw new ApiError(409, "freight.confirmFirst");
  return { inquiry, revision };
}

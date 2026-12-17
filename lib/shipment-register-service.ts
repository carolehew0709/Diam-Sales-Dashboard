import { randomUUID } from "node:crypto";
import { ApiError } from "./auth";
import { newRegistration, registrationPermissions, restoreRegistrationOwners } from "./logistics-registration";
import { updateRegistration } from "./logistics-registration-service";
import { entities } from "./entities";
import { canAccessModule, canEdit, canPublish, canView } from "./permissions";
import {
  emptyShipmentFilters,
  filterShipments,
  normalizeShipmentCountry,
  normalizeShipmentPort,
  normalizeShipmentTerm,
  normalizeShipmentWays,
  shipmentDecimal,
  shipmentRegisterFields,
  shipmentRegisterKinds,
  shipmentStatistics,
  shipmentTerms,
  shipmentWays,
  type ShipmentFilters,
  type ShipmentRecord,
  type ShipmentRegisterKind,
  type ShipmentValues,
} from "./shipment-register";
import type { Store, User } from "./types";
import type { analyzeShipmentRegister } from "./shipment-register-import";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ApiError(400, "shipment.invalid");
  return value as Record<string, unknown>;
}

function cleanText(value: unknown, max = 250) {
  if (value === undefined) return "";
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new ApiError(400, "shipment.invalid");
  return value.trim();
}

function isShipmentDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function requireShipmentAccess(user: User) {
  if (!canAccessModule(user, "logistics-statistics"))
    throw new ApiError(403, "common.noAccess");
}

type ShipmentRegisterState = Pick<Store, "shipmentRegister">;
const historyPageSize = 50;

export function shipmentRegisterKind(query: URLSearchParams): ShipmentRegisterKind {
  const value = query.get("register") ?? "international";
  const kind = shipmentRegisterKinds.find((item) => item === value);
  if (!kind) throw new ApiError(400, "shipment.invalid");
  return kind;
}

export function shipmentWorkspace(
  state: ShipmentRegisterState,
  user: User,
  filters: ShipmentFilters = emptyShipmentFilters,
  register: ShipmentRegisterKind = "international",
) {
  requireShipmentAccess(user);
  const scope = entities.filter((entity) => canView(user, entity));
  const permitted = new Set<string>(scope.map((entity) => entity.id));
  return {
    records: filterShipments(
      (state.shipmentRegister ?? []).filter((record) =>
        permitted.has(record.entityId) && (record.register ?? "international") === register,
      ),
      filters,
    ).sort(
        (a, b) =>
          (b.values.A ?? "").localeCompare(a.values.A ?? "") ||
          b.updatedAt.localeCompare(a.updatedAt) ||
          a.id.localeCompare(b.id),
    ),
    entities: scope.map((entity) => ({
      id: entity.id,
      code: entity.code,
      edit: canEdit(user, entity),
      review: canPublish(user, entity),
    })),
  };
}

export function saveShipment(
  state: Store,
  user: User,
  input: unknown,
  register: ShipmentRegisterKind = "international",
): ShipmentRecord {
  requireShipmentAccess(user);
  const body = object(input);
  const entity = entities.find((item) => item.id === body.entityId);
  if (!entity || !canEdit(user, entity))
    throw new ApiError(403, "common.noAccess");
  const records = (state.shipmentRegister ??= []);
  const index =
    body.id === undefined
      ? -1
      : records.findIndex(
          (record) => record.id === body.id && record.entityId === entity.id &&
            (record.register ?? "international") === register,
        );
  if (body.id !== undefined && index < 0)
    throw new ApiError(404, "shipment.notFound");
  const existing = records[index];
  const [previous] = existing ? restoreRegistrationOwners([existing], state.audit, state.users, "shipment.create") : [];
  const actor = { id: user.id, edit: true, review: canPublish(user, entity) };
  if (body.action !== undefined) {
    if (!previous) throw new ApiError(404, "shipment.notFound");
    const changed = updateRegistration(previous, body, actor, state.audit, "shipment");
    records[index] = changed;
    return changed;
  }
  if (previous && !registrationPermissions(previous.registration, actor).edit)
    throw new ApiError(403, "logistics.registrationRestricted");
  if (previous && previous.version !== body.version)
    throw new ApiError(409, "shipment.conflict");
  const rawValues = object(body.values);
  const values: ShipmentValues = {};
  const ways = normalizeShipmentWays(body.ways);
  if (!ways) throw new ApiError(400, "shipment.invalid");
  for (const [column, , kind] of shipmentRegisterFields(register)) {
    if (column === "K" || kind === "derived") continue;
    const raw = cleanText(rawValues[column]);
    const value = column === "J" ? normalizeShipmentTerm(raw) : raw;
    if (!value) continue;
    if (kind === "date" && !isShipmentDate(value))
      throw new ApiError(400, "shipment.invalidDate");
    if (kind === "number" && !shipmentDecimal.test(value))
      throw new ApiError(400, "shipment.invalidNumber");
    if (column === "J" && !(shipmentTerms as readonly string[]).includes(value))
      throw new ApiError(400, "shipment.invalid");
    values[column] = value;
  }
  if (register === "international") {
    if ((!values.A && (!previous?.source || previous.values.A)) ||
        (!values.E && (!previous?.source || previous.values.E)))
      throw new ApiError(400, "shipment.required");
  } else if (!values.A || (!values.E && !values.Q)) {
    throw new ApiError(400, "shipment.courier.required");
  }
  if (register === "domestic-courier" && values.AJ &&
      (Number(values.AJ) < 0 || Number(values.AJ) > 100))
    throw new ApiError(400, "shipment.courier.invalidRate");
  if (register === "international" && values.M) {
    const country = normalizeShipmentCountry(values.M);
    if (country) values.M = country;
    else if (!previous?.source || values.M !== previous.values.M)
      throw new ApiError(400, "shipment.invalidCountry");
  }
  if (register === "international" && values.N) {
    if (values.M) values.N = normalizeShipmentPort(values.M, values.N);
    else if (!previous?.source || values.N !== previous.values.N)
      throw new ApiError(400, "shipment.invalidCountry");
  }
  const rawOrigin = register === "international"
    ? cleanText(body.originCountry === undefined ? previous?.originCountry : body.originCountry)
    : "";
  const originCountry = rawOrigin
    ? normalizeShipmentCountry(rawOrigin)
    : undefined;
  if (rawOrigin && !originCountry)
    throw new ApiError(400, "shipment.invalidOriginCountry");
  if (originCountry && values.L)
    values.L = normalizeShipmentPort(originCountry, values.L);
  const now = new Date().toISOString();
  const record: ShipmentRecord = {
    id: previous?.id ?? randomUUID(),
    entityId: entity.id,
    ...(register === "international" ? {} : { register }),
    ...(originCountry ? { originCountry } : {}),
    values,
    ways,
    registration: previous ? previous.registration : newRegistration(user),
    ...(previous?.source ? { source: previous.source } : {}),
    version: (previous?.version ?? 0) + 1,
    updatedAt: now,
  };
  if (previous) records[index] = record;
  else records.push(record);
  state.audit.push({
    id: randomUUID(),
    at: now,
    actor: user.id,
    action: previous ? "shipment.update" : "shipment.create",
    subject: record.id,
  });
  return record;
}

export function publishShipmentRegister(
  state: Store,
  actor: User,
  analyzed: ReturnType<typeof analyzeShipmentRegister>,
) {
  requireShipmentAccess(actor);
  const entity = entities.find(({ id }) => id === "ddc");
  if (!entity || !canPublish(actor, entity)) throw new ApiError(403, "common.noAccess");
  const register = (state.shipmentRegister ??= []);
  const existing = new Set(register.filter((record) => record.entityId === entity.id).map((record) => record.source?.fingerprint));
  const now = new Date().toISOString();
  let added = 0;
  for (const row of analyzed.rows) {
    if (existing.has(row.source.fingerprint)) continue;
    existing.add(row.source.fingerprint);
    register.push({ ...row, id: randomUUID(), entityId: entity.id, version: 1, updatedAt: now });
    added++;
  }
  if (added) state.audit.push({
    id: randomUUID(), at: now, actor: actor.id,
    action: "shipment.workbook.publish", subject: analyzed.sha256,
  });
  return { added, alreadyPresent: analyzed.rows.length - added, duplicates: analyzed.duplicates };
}

function shipmentQueryFilters(query: URLSearchParams): ShipmentFilters {
  const filters: ShipmentFilters = {
    entity: cleanText(query.get("entity") ?? "", 40),
    search: cleanText(query.get("search") ?? ""),
    from: cleanText(query.get("from") ?? "", 10),
    to: cleanText(query.get("to") ?? "", 10),
    way: cleanText(query.get("way") ?? "", 20),
  };
  if (
    (filters.from && !isShipmentDate(filters.from)) ||
    (filters.to && !isShipmentDate(filters.to))
  )
    throw new ApiError(400, "shipment.invalidDate");
  if (filters.way && !(shipmentWays as readonly string[]).includes(filters.way))
    throw new ApiError(400, "shipment.invalid");
  return filters;
}

export function shipmentHistoryPage(
  state: ShipmentRegisterState,
  user: User,
  query: URLSearchParams,
) {
  const requestedPage = Number(query.get("page") ?? 1);
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1)
    throw new ApiError(400, "shipment.invalid");
  const register = shipmentRegisterKind(query);
  const { records, entities } = shipmentWorkspace(state, user, shipmentQueryFilters(query), register);
  const pageCount = Math.max(1, Math.ceil(records.length / historyPageSize));
  const page = Math.min(requestedPage, pageCount);
  const offset = (page - 1) * historyPageSize;
  return {
    entities,
    records: records.slice(offset, offset + historyPageSize),
    statistics: shipmentStatistics(records, register),
    page,
    pageCount,
    pageSize: historyPageSize,
  };
}

export function shipmentExportScope(
  state: ShipmentRegisterState,
  user: User,
  query: URLSearchParams,
) {
  return shipmentWorkspace(state, user, shipmentQueryFilters(query), shipmentRegisterKind(query)).records;
}

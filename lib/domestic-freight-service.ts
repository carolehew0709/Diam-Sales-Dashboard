import { randomUUID } from "node:crypto";
import { ApiError } from "./auth";
import { domesticFreightCategories, domesticFreightTotal, type DomesticFreightCategory, type DomesticFreightEntry, type DomesticFreightSource } from "./domestic-freight";
import { registrationPermissions, restoreRegistrationOwners } from "./logistics-registration";
import { savedRegistration, updateRegistration } from "./logistics-registration-service";
import { entities } from "./entities";
import { canAccessModule, canEdit, canPublish, canView } from "./permissions";
import type { Store, User } from "./types";

const ddc = entities.find((entity) => entity.id === "ddc")!;

export function requireDomesticFreightAccess(user: User) {
  if (!canAccessModule(user, "logistics-statistics") || !canView(user, ddc))
    throw new ApiError(403, "common.noAccess");
}

export function canEditDomesticFreight(user: User) {
  return canAccessModule(user, "logistics-statistics") && canEdit(user, ddc);
}

export function canReviewDomesticFreight(user: User) {
  return canAccessModule(user, "logistics-statistics") && canPublish(user, ddc);
}

function entryText(input: unknown, max = 250) {
  if (typeof input !== "string" || input.length > max || /[\u0000-\u001f\u007f]/.test(input))
    throw new ApiError(400, "domesticFreight.invalid");
  return input.trim();
}

export function saveDomesticFreight(state: Store, actor: User, input: unknown) {
  if (!canEditDomesticFreight(actor)) throw new ApiError(403, "common.noAccess");
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new ApiError(400, "domesticFreight.invalid");
  const body = input as Record<string, unknown>;
  const id = body.id;
  const version = body.version;
  const entries = (state.domesticFreightEntries ??= []);
  const index = entries.findIndex((entry) => entry.id === id);
  const existing = entries[index];
  const [previous] = existing ? restoreRegistrationOwners([existing], state.audit, state.users, "domestic-freight.create") : [];
  const permissions = { id: actor.id, edit: true, review: canReviewDomesticFreight(actor) };
  if (body.action !== undefined) {
    if (!previous) throw new ApiError(404, "shipment.notFound");
    const next = updateRegistration(previous, body, permissions, state.audit, "domestic-freight");
    entries[index] = next;
    return next;
  }
  if (previous && !registrationPermissions(previous.registration, permissions).edit)
    throw new ApiError(403, "logistics.registrationRestricted");
  const year = body.year;
  const category = body.category as DomesticFreightCategory;
  if (typeof id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id) ||
      typeof version !== "number" || !Number.isSafeInteger(version) || version < 0 ||
      typeof year !== "number" || !Number.isInteger(year) || year < 2000 || year > 2099 ||
      !domesticFreightCategories.includes(category))
    throw new ApiError(400, "domesticFreight.invalid");

  const date = entryText(body.date, 10);
  if (date) {
    const parsed = new Date(date + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== date)
      throw new ApiError(400, "shipment.invalidDate");
  }
  const amount = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(entryText(body.amount, 16));
  if (!amount) throw new ApiError(400, "domesticFreight.invalidAmount");
  const [, sign, whole, fraction = ""] = amount;
  const magnitude = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  const measurement = category === "installation" ? "cubic" : category === "kye" ? "chargeableWeight" : undefined;
  const value = measurement ? body[measurement] : undefined;
  if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value >= 1e12))
    throw new ApiError(400, "domesticFreight.invalid");
  const fields = {
    cubic: measurement === "cubic" ? value : undefined,
    chargeableWeight: measurement === "chargeableWeight" ? value : undefined,
    year, category, date, cents: sign && magnitude ? -magnitude : magnitude,
    job: entryText(body.job), origin: entryText(body.origin), destination: entryText(body.destination),
  };
  if (body.intent === undefined && previous?.version === version + 1 &&
      Object.entries(fields).every(([key, value]) => previous[key as keyof typeof fields] === value))
    return previous;
  if ((previous?.version ?? 0) !== version)
    throw new ApiError(409, "domesticFreight.conflict");

  const entry: DomesticFreightEntry = {
    ...fields, id, version: version + 1,
    registration: savedRegistration(previous, actor, permissions, body.intent),
  };
  if (previous) entries[index] = entry;
  else entries.push(entry);
  state.audit.push({
    id: randomUUID(), at: new Date().toISOString(), actor: actor.id,
    action: previous ? "domestic-freight.update" : "domestic-freight.create", subject: id,
  });
  if (body.intent) state.audit.push({
    id: randomUUID(), at: new Date().toISOString(), actor: actor.id, action: `domestic-freight.${body.intent}`, subject: id,
  });
  return entry;
}

export function publishDomesticFreight(state: Store, actor: User, sources: DomesticFreightSource[]) {
  requireDomesticFreightAccess(actor);
  if (!canPublish(actor, ddc)) throw new ApiError(403, "common.noAccess");
  const published = (state.domesticFreight ??= []);
  const now = new Date().toISOString();
  return sources.map((source) => {
    const index = published.findIndex(({ year, category }) => year === source.year && category === source.category);
    const previous = published[index];
    if (previous?.sha256 === source.sha256) {
      // A reviewed re-import can add missing dimensions but cannot rewrite existing evidence.
      let enriched = false;
      if (previous.rows.length !== source.rows.length) throw new Error("Source row count changed");
      const rows = previous.rows.map((row, i) => {
        const incoming = source.rows[i];
        const next = { ...row };
        for (const field of ["sourceRow", "cents", "date", "job", "origin", "destination"] as const)
          if (row[field] !== incoming[field]) throw new Error("Source detail changed");
        for (const field of ["statementMonth", "cubic", "chargeableWeight"] as const) {
          if (incoming[field] === undefined) continue;
          if (row[field] !== undefined && row[field] !== incoming[field]) throw new Error("Source dimension changed");
          if (row[field] === undefined) {
            next[field] = incoming[field];
            enriched = true;
          }
        }
        return next;
      });
      if (!enriched) return { category: source.category, changed: false, cents: domesticFreightTotal(previous) };
      source = { ...previous, rows };
    }
    const entry = { ...source, publishedAt: now, publishedBy: actor.id };
    if (previous) published[index] = entry;
    else published.push(entry);
    state.audit.push({
      id: randomUUID(),
      at: now,
      actor: actor.id,
      action: "domestic-freight.publish",
      subject: `${source.year}:${source.category}:${source.sha256}`,
    });
    return { category: source.category, changed: true, cents: domesticFreightTotal(source) };
  });
}

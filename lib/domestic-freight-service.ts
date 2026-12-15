import { randomUUID } from "node:crypto";
import { ApiError } from "./auth";
import { domesticFreightTotal, type DomesticFreightSource } from "./domestic-freight";
import { entities } from "./entities";
import { canAccessModule, canPublish, canView } from "./permissions";
import type { Store, User } from "./types";

const ddc = entities.find((entity) => entity.id === "ddc")!;

export function requireDomesticFreightAccess(user: User) {
  if (!canAccessModule(user, "logistics-statistics") || !canView(user, ddc))
    throw new ApiError(403, "common.noAccess");
}

export function publishDomesticFreight(state: Store, actor: User, sources: DomesticFreightSource[]) {
  requireDomesticFreightAccess(actor);
  if (!canPublish(actor, ddc)) throw new ApiError(403, "common.noAccess");
  const published = (state.domesticFreight ??= []);
  const now = new Date().toISOString();
  return sources.map((source) => {
    const index = published.findIndex(({ year, category }) => year === source.year && category === source.category);
    const previous = published[index];
    if (previous?.sha256 === source.sha256)
      return { category: source.category, changed: false, cents: domesticFreightTotal(previous) };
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

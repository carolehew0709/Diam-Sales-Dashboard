import type { Store, User } from "./types";
import { entities } from "./entities";
import { canPublish, canView } from "./permissions";
import { isReported, registrationStage, visibleRegistration, type RegistrationRecord } from "./logistics-registration";
import { courierTotal, exportAmounts, sumShipmentValues, type ShipmentRecord, type ShipmentRegisterKind } from "./shipment-register";
import { requireShipmentAccess } from "./shipment-register-service";
import { domesticSum } from "./domestic-freight";

export type LogisticsScope = ShipmentRegisterKind | "domestic";
type Totals = { count: number; rmb: string | null; usd: string | null; weight: string | null; volume: string | null };
type Task = { scope: LogisticsScope; year: string; stage: "draft" | "submitted" | "returned"; count: number };

function combined(rows: Totals[]): Totals {
  const sum = (key: keyof Omit<Totals, "count">) =>
    sumShipmentValues(rows.map((r) => ({ values: { AA: r[key] ?? undefined } })), ["AA"]);
  return {
    count: rows.reduce((n, r) => n + r.count, 0),
    rmb: sum("rmb"), usd: sum("usd"), volume: sum("volume"), weight: sum("weight"),
  };
}

export function logisticsOverview(state: Pick<Store, "shipmentRegister" | "domesticFreight" | "domesticFreightEntries">, user: User) {
  requireShipmentAccess(user);
  const visible = entities.filter((entity) => canView(user, entity));
  const allowed = new Set<string>(visible.map(({ id }) => id));
  const reviewers = new Set<string>(visible.filter((entity) => canPublish(user, entity)).map(({ id }) => id));
  const years = new Set<string>();
  const tasks: Task[] = [];
  function include(record: RegistrationRecord, scope: LogisticsScope, entity: string, year: string) {
    if (!allowed.has(entity) || !visibleRegistration(record, user.id, reviewers.has(entity))) return false;
    if (year) years.add(year);
    const stage = registrationStage(record);
    if (stage === "draft" || stage === "submitted" || stage === "returned") {
      const task = tasks.find((item) => item.scope === scope && item.year === year && item.stage === stage);
      if (task) task.count++;
      else tasks.push({ scope, year, stage, count: 1 });
    }
    return isReported(record);
  }
  const shipments = (state.shipmentRegister ?? []).filter((r) =>
    include(r, r.register ?? "international", r.entityId, r.values.A?.slice(0, 4) ?? ""));
  const sources = allowed.has("ddc") ? state.domesticFreight ?? [] : [];
  for (const s of sources) years.add(String(s.year));
  const manual = (state.domesticFreightEntries ?? []).filter((r) => include(r, "domestic", "ddc", String(r.year)));

  function period(year: string) {
    const rows = shipments.filter((r) => !year || r.values.A?.slice(0, 4) === year);
    function shipment(register: ShipmentRegisterKind): Totals & { scope: LogisticsScope } {
      const items: ShipmentRecord[] = rows.filter((r) => (r.register ?? "international") === register);
      const fees = register === "international" ? exportAmounts(items) : null;
      return {
        scope: register, count: items.length, rmb: fees ? fees.totalRmb : courierTotal(items, register),
        usd: fees?.totalUsd ?? null, weight: sumShipmentValues(items, ["AE"]), volume: sumShipmentValues(items, ["AA"]),
      };
    }
    const freight = [
      ...sources.filter((s) => !year || String(s.year) === year).flatMap((s) => s.rows),
      ...manual.filter((r) => !year || String(r.year) === year),
    ];
    const measure = (field: "cubic" | "chargeableWeight") =>
      domesticSum(freight.map((r) => r[field]))?.toFixed(9) ?? null;
    const domestic = [shipment("domestic-courier")];
    if (allowed.has("ddc")) domestic.unshift({
      scope: "domestic", count: freight.length,
      rmb: freight.length ? (freight.reduce((sum, r) => sum + r.cents, 0) / 100).toFixed(2) : null,
      usd: null, weight: measure("chargeableWeight"), volume: measure("cubic"),
    });
    const international = [shipment("international"), shipment("international-courier")];
    return {
      year, domestic: combined(domestic), international: combined(international),
      total: combined([...domestic, ...international]), sections: [...domestic, ...international],
      tasks: tasks.filter((task) => !year || task.year === year),
    };
  }
  return {
    periods: ["", ...Array.from(years).sort().reverse()].map(period),
    undated: shipments.filter((r) => !r.values.A).length,
    review: reviewers.size > 0,
  };
}
export type LogisticsOverview = ReturnType<typeof logisticsOverview>;

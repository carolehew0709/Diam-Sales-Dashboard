"use client";

import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Dashboard } from "@/lib/dashboard";
import { dashboardFilterKey } from "@/lib/dashboard-presentation";
import { DashboardFilters, DashboardFilterState } from "./dashboard-filters";
import { useI18n } from "./i18n-provider";
import { useDataReveal } from "./use-data-reveal";

export function SalesDimensionWorkspace({
  data,
  includeTeam,
  heading,
  children,
}: {
  data: Dashboard;
  includeTeam: boolean;
  heading: (data: Dashboard) => ReactNode;
  children: (data: Dashboard) => ReactNode;
}) {
  const { tr } = useI18n();
  const globalPending = useContext(DashboardFilterState)?.pending;
  const { bu, entity: entityId, region, year, salesType } = data.filters;
  const scopeKey = JSON.stringify([region, year, includeTeam ? null : salesType]);
  const entity = `${bu}/${entityId}`;
  const [selection, setSelection] = useState({
    scopeKey,
    entity,
    team: "all",
    customer: "all",
  });
  const scopeChanged = selection.scopeKey !== scopeKey;
  const team = scopeChanged ? "all" : selection.team;
  const customer =
    scopeChanged || selection.entity !== entity ? "all" : selection.customer;
  // Preserve the team across Entity changes and clear its dependent customer.
  if (scopeChanged || selection.entity !== entity)
    setSelection({ scopeKey, entity, team, customer });

  const isScoped = team !== "all" || customer !== "all";
  const baseKey = `${dashboardFilterKey(data.filters)}|${data.revision}`;
  const query = new URLSearchParams({
    ...Object.fromEntries(
      Object.entries(data.filters).map(([key, value]) => [key, String(value)]),
    ),
    salesTeam: team,
    customer,
    summary: "1",
  }).toString();
  const request = `${query}|${data.revision}`;
  const [result, setResult] = useState<{
    response?: {
      request: string;
      baseKey: string;
      team: string;
      data: Dashboard;
    };
    failed?: string;
  }>({});
  useEffect(() => {
    if (!isScoped || globalPending) return;
    const controller = new AbortController();
    void fetch(`/api/dashboard?${query}`, { signal: controller.signal })
      .then(async (result) => {
        const payload = await result.json();
        if (!result.ok || !payload.ok) throw new Error();
        if (!controller.signal.aborted)
          setResult({
            response: { request, baseKey, team, data: payload.data },
          });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult((current) => ({ ...current, failed: request }));
      });
    return () => controller.abort();
  }, [isScoped, globalPending, query, request, baseKey, team]);
  const response = result.response;
  const previous = response?.baseKey === baseKey ? response : undefined;
  const failed = isScoped && result.failed === request;
  const pending = isScoped && response?.request !== request && !failed;
  const visible = isScoped ? (response?.data ?? data) : data;
  const root = useRef<HTMLDivElement>(null);
  useDataReveal(root, visible, ".china-strip, .kpi-card");

  const teams = new Set([
    ...data.salesTeams,
    ...(team === "all" ? [] : [team]),
  ]);
  const customers = new Set([
    ...(team === "all"
      ? data.customers
      : previous?.team === team
        ? previous.data.customers
        : []),
    ...(customer === "all" ? [] : [customer]),
  ]);
  const dimensionFilters = (
    <>
      {includeTeam && (
        <div className="filter-field">
          <label htmlFor="sales-team">{tr("team.label")}</label>
          <select
            id="sales-team"
            value={team}
            onChange={(event) =>
              setSelection({
                ...selection,
                team: event.target.value,
                customer: "all",
              })
            }
          >
            <option value="all">{tr("team.all")}</option>
            {[...teams].sort().map((name) => (
              <option key={name} value={name}>
                {name === "__unassigned__" ? tr("team.unassigned") : name}
              </option>
            ))}
          </select>
        </div>
      )}
      {!includeTeam && <div className="filter-field">
        <label htmlFor="customer">{tr("common.customer")}</label>
        <select
          id="customer"
          title={tr(data.useFinanceList?"finance.list":"filters.customerSource")}
          value={customer}
          disabled={team !== "all" && pending && previous?.team !== team}
          onChange={(event) =>
            setSelection({ ...selection, customer: event.target.value })
          }
        >
          <option value="all">{tr("filters.allAvailable")}</option>
          {[...customers].sort().map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>}
    </>
  );
  return (
    <div
      ref={root}
      data-customer-status={pending ? "loading" : failed ? "error" : undefined}
    >
      {heading(visible)}
      <DashboardFilters
        data={data}
        dimensionFilters={dimensionFilters}
        dimensionLayout={includeTeam ? "team" : "customer"}
        scopePending={pending}
        scenarioProspect={visible.totals.prospect}
      />
      {failed && (
        <p className="apac-notice" role="alert">
          {tr("filters.scopeLoadFailed")}
        </p>
      )}
      <div aria-busy={pending}>{children(visible)}</div>
    </div>
  );
}

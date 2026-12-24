import { opsWeek } from "./sales-operations";
import {
  operationsPeriods,
  operationsStageTotals,
  type OperationsWorkflowView,
} from "./sales-operations-workflow";
import type { OperationsWorkflowRecord } from "./sales-operations-workflow-types";
export function operationsRegister(
  data: OperationsWorkflowView,
  stage: "shipments" | "invoices",
  through: string,
  filters: URLSearchParams,
) {
  const [week, customer, team, currency, query] = [
    "week",
    "customer",
    "team",
    "currency",
    "query",
  ].map((key) => filters.get(key) ?? "");
  const locale = filters.get("locale") === "zh-CN" ? "zh-CN" : "en";
  const pageSize = 20,
    page = Math.max(0, Number.parseInt(filters.get("page") || "0", 10) || 0);
  const source = data.stages[stage];
  const period = operationsPeriods(data, stage, through).ytd;
  const periodRows = source.records.filter(({ date, entity }) =>
    period.coverage.some(
      (item) =>
        item.entity === entity && date >= item.from && date <= item.through,
    ),
  );
  const matches = periodRows.filter(
    (row) =>
      (!week || opsWeek(row.date) === week) &&
      (!customer || row.customer === customer) &&
      (!team || (row.team ?? "__unassigned") === team) &&
      (!currency || (row.currency ?? "__no_amount") === currency) &&
      [
        row.document,
        row.customer,
        row.order ?? "",
        row.originalOrder ?? "",
        row.item ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const count = operationsStageTotals(matches);
  const groups = new Map<string, OperationsWorkflowRecord[]>();
  for (const row of matches) {
    const key = JSON.stringify(
      stage === "shipments"
        ? [row.entity, row.document, row.sourceRow]
        : [row.entity, row.document, row.currency],
    );
    const prior = groups.get(key);
    if (prior) prior.push(row);
    else groups.set(key, [row]);
  }
  const rows = [...groups].sort(
    ([, a], [, b]) =>
      b[0].date.localeCompare(a[0].date) ||
      a[0].document.localeCompare(b[0].document),
  );
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const weeks = [...new Set(periodRows.map((row) => opsWeek(row.date)))]
    .sort()
    .reverse();
  const customers = [...new Set(periodRows.map((row) => row.customer))].sort(
    (a, b) => a.localeCompare(b, locale),
  );
  const teams = [
    ...new Set(periodRows.map((row) => row.team ?? "__unassigned")),
  ].sort();
  const currencies = [...new Set(periodRows.map((row) => row.currency))];

  return {
    weeks,
    customers,
    teams,
    currencies,
    count,
    totalPages,
    rows: rows.slice(page * pageSize, (page + 1) * pageSize),
  };
}

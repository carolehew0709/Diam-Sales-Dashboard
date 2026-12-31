import { isDehkOrder, opsLineKey } from "./sales-operations-pricing";
import { isoDate, pipelineFx, previousMonth, weekStart } from "./pipeline";
import type { SalesOperationsSnapshot } from "./sales-operations-types";
import { teamReportingName } from "./team-actuals";
import { canViewSalesTeam } from "./sales-team-scope";
import type { Store, User } from "./types";
import type { OperationsInvoiceFollowUp } from "./sales-operations-invoice-follow-up";
import { operationsStages } from "./sales-operations-workflow-types";
import type {
  OperationsEntity,
  OperationsStage,
  OperationsWorkflowRecord,
  OperationsWorkflowSources,
} from "./sales-operations-workflow-types";

type StageSource = {
  entity: OperationsEntity;
  file: string;
  sheet: string;
  from: string;
  asOf: string;
  supplemental?: true;
};
type StageView = {
  records: OperationsWorkflowRecord[];
  sources: StageSource[];
  expected: OperationsEntity[];
};
const coversDate = (source: Pick<StageSource, "from" | "asOf">, date: string) =>
  date >= source.from && date <= source.asOf;

export function operationsWorkflowView(
  sources: OperationsWorkflowSources,
  execution: SalesOperationsSnapshot | undefined,
  entities: OperationsEntity[],
  mappings?: Store["teamActualData"],
  user?: User,
  orderOrigins?: WeakMap<OperationsWorkflowRecord,string>,
) {
  const allowedExecution = entities.includes("DDC") ? execution : undefined;
  // Keep source precedence and document deduplication independent of access.
  // Resolve repeated team labels once and omit out-of-scope rows before
  // constructing presentation records or looking up shipment prices.
  const labels = new Map<string, string | null | undefined>();
  function visibleTeam(value: string | null | undefined) {
    const key = value ?? "";
    if (!labels.has(key)) {
      const name = teamReportingName(key, mappings) || null;
      labels.set(key, user?.salesTeamPermissions !== undefined && !canViewSalesTeam(user, name) ? undefined : name);
    }
    return labels.get(key);
  }
  const baseSources = (kind: keyof OperationsWorkflowSources) => sources[kind]
    .filter((source) => !source.supplemental && entities.includes(source.entity))
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || a.from.localeCompare(b.from));
  const windows = [
    ...baseSources("orders"),
    ...baseSources("invoices"),
    ...baseSources("receipts"),
    ...(allowedExecution ? [allowedExecution] : []),
  ];
  if (windows.length === 0) return null;
  const from = windows.map((source) => source.from).sort()[0];
  const asOf = windows.map((source) => source.asOf).sort().at(-1)!;
  const documentStage = (
    kind: keyof OperationsWorkflowSources,
    filter: (row: OperationsWorkflowRecord) => boolean,
  ): StageView => {
    const covering = baseSources(kind);
    const available =
      kind === "receipts"
        ? [
            ...covering,
            ...sources.receipts.filter(
              (source) =>
                source.supplemental &&
                covering.some((base) =>
                  base.entity === source.entity &&
                  source.from <= base.asOf && source.asOf >= base.from,
                ),
            ),
          ]
        : covering;
    const earlierDocuments = new Set<string>();
    const records = available.flatMap((source) => {
      const documents = new Set<string>();
      const selected = source.records.filter((row) => {
        if (row.entity !== source.entity || !coversDate(source, row.date))
          return false;
        // Prefer the latest reviewed base in overlapping dates. A supplement
        // can add documents only to an already covered Entity and date.
        const preferred = covering.find((base) =>
          base.entity === row.entity && coversDate(base, row.date),
        );
        if (source.supplemental ? !preferred : preferred !== source) return false;
        const key = JSON.stringify([row.entity, row.document]);
        if (earlierDocuments.has(key)) return false;
        if (kind !== "orders" && documents.has(key)) return false;
        documents.add(key);
        return filter(row);
      });
      for (const key of documents) earlierDocuments.add(key);
      return selected.flatMap((row) => {
        const team = visibleTeam(row.team);
        if (team === undefined) return [];
        const visible = { ...row, team };
        // Keep provenance server-side, without adding it to the register payload or version.
        if (kind === "orders" && source.sheet === "sheet1")
          orderOrigins?.set(visible, source.fingerprint);
        return [visible];
      });
    });
    return {
      expected: entities,
      sources: available.map(({ entity, file, sheet, from, asOf, supplemental }) => ({
        entity,
        file,
        sheet,
        from,
        asOf,
        ...(supplemental ? { supplemental } : {}),
      })),
      records,
    };
  };
  const orders = documentStage(
    "orders",
    (row) => row.entity === "DEHK" || !isDehkOrder(row),
  );
  const receipts = documentStage(
    "receipts",
    (row) => row.division === "external" && !isDehkOrder(row),
  );
  const invoices = documentStage(
    "invoices",
    (row) => row.entity === "DEHK" || !isDehkOrder(row),
  );
  const shipments: StageView = {
    records: [],
    sources: [],
    expected: entities.includes("DDC") ? ["DDC"] : [],
  };
  if (allowedExecution) {
    const { from, asOf } = allowedExecution;
    const byOrderLine = new Map(
      allowedExecution.lines.map((row) => [opsLineKey(row), row]),
    );
    const pricing = entities.includes("DEHK") && user?.salesTeamPermissions === undefined
      ? allowedExecution.originalPricing
      : undefined;
    const byPrice = new Map(
      pricing?.prices.map((row) => [opsLineKey(row), row]),
    );
    shipments.sources = [
      ...allowedExecution.sources
        .slice(0, 2)
        .map((source) => ({ ...source, entity: "DDC" as const, from, asOf })),
      ...(pricing?.sources ?? []).map((source) => ({
        file: source.file,
        sheet: source.sheet,
        entity: "DEHK" as const,
        from,
        asOf,
      })),
    ];
    for (const row of allowedExecution.shipments) {
      const key = opsLineKey(row);
      const order = byOrderLine.get(key);
      if (!order || !coversDate(allowedExecution, row.date)) continue;
      const team = visibleTeam(order.team);
      if (team === undefined) continue;
      const price = isDehkOrder(order) ? byPrice.get(key) : undefined;
      shipments.records.push({
        entity: "DDC",
        document: row.document,
        date: row.date,
        customer: order.customer,
        order: order.order,
        team,
        quantity: row.quantity,
        item: order.item,
        sourceRow: row.sourceRow,
        currency: price?.currency ?? null,
        amount: price ? row.quantity * price.grossUnitPrice : null,
        originalOrder: price?.originalOrder,
      });
    }
  }
  const stages = { orders, shipments, invoices, receipts };
  return {
    from,
    asOf,
    entities,
    stages,
  };
}

export function operationsArSnapshot(
  date: string,
  rows: Pick<import("./receivables-types").ReceivableRecord, "invoiceDate" | "amount" | "currency">[],
) {
  const dated = rows.filter(row => row.invoiceDate && row.invoiceDate <= date);
  function balance(from: string) {
    if (!dated.length) return null;
    return dated.reduce((sum, row) =>
      row.invoiceDate! >= from ? sum + operationsAmountKEUR(row.amount, row.currency)! : sum, 0);
  }
  return {
    date,
    yearKEUR: balance(date.slice(0, 4) + "-01-01"),
    monthKEUR: balance(date.slice(0, 7) + "-01"),
  };
}
type OperationsArSnapshot = ReturnType<typeof operationsArSnapshot>;
export type OperationsArBalances = Partial<
  Record<OperationsEntity, OperationsArSnapshot[]>
>;

export type OperationsWorkflowView = NonNullable<
  ReturnType<typeof operationsWorkflowView>
> & {
  brandSources?:string[];
  invoiceFollowUp?: OperationsInvoiceFollowUp;
  version?: string;
  arBalances?: OperationsArBalances;
};

export function filterOperationsWorkflow(
  workflow: OperationsWorkflowView,
  entity: OperationsEntity | "",
): OperationsWorkflowView {
  if (!entity || !workflow.entities.includes(entity)) return workflow;
  const forEntity = (stage: OperationsStage): StageView => {
    const source = workflow.stages[stage];
    const expected = source.expected.filter((code) => code === entity);
    return {
      expected,
      records: source.records.filter((row) => row.entity === entity),
      // DEHK reference orders remain evidence for priced DDC shipments.
      sources: source.sources.filter(
        (row) =>
          expected.length > 0 &&
          (stage === "shipments" || row.entity === entity),
      ),
    };
  };
  return {
    ...workflow,
    entities: [entity],
    invoiceFollowUp: undefined,
    arBalances: workflow.arBalances && {
      [entity]: workflow.arBalances[entity] ?? [],
    },
    stages: {
      orders: forEntity("orders"),
      shipments: forEntity("shipments"),
      invoices: forEntity("invoices"),
      receipts: forEntity("receipts"),
    },
  };
}

export function operationsAmountKEUR(
  amount: number | null,
  currency: keyof typeof pipelineFx | "CNY" | "PENDING" | null,
) {
  if (amount === null || currency === null || currency === "PENDING")
    return null;
  const rate = pipelineFx[currency === "CNY" ? "RMB" : currency];
  return amount / rate / 1000;
}

export function operationsSumKEUR(amounts: (number | null)[]) {
  const known = amounts.filter((amount): amount is number => amount !== null);
  return known.length ? known.reduce((sum, amount) => sum + amount, 0) : null;
}

export function operationsArPeriods(
  balances: OperationsArBalances,
  through: string,
) {
  const year = through.slice(0, 4);
  const month = through.slice(0, 7);
  const entities = Object.entries(balances).map(([entity, snapshots]) => ({
    entity,
    snapshots: snapshots.filter(({ date }) => date <= through),
  }));
  const monthInScope = entities.some(({ snapshots }) =>
    snapshots.some(({ date }) => date.startsWith(month)),
  );
  const monthForBalance = monthInScope ? month : previousMonth(month);
  const latest = (prefix: string, field: "yearKEUR" | "monthKEUR") => {
    const rows = entities.map(({ entity, snapshots }) => ({
      entity,
      snapshot: snapshots.reduce<OperationsArSnapshot | undefined>(
        (newest, row) =>
          row.date.startsWith(prefix) && (!newest || row.date > newest.date)
            ? row
            : newest,
        undefined,
      ),
    }));
    return {
      rows,
      kEUR: operationsSumKEUR(
        rows.map(({ snapshot }) => snapshot?.[field] ?? null),
      ),
    };
  };
  return {
    ytd: latest(year, "yearKEUR"),
    month: {
      ...latest(monthForBalance, "monthKEUR"),
      month: monthForBalance,
      fallback: !monthInScope,
    },
  };
}

export const operationsReportingStart = "2026-07-01";

export function operationsYearStart(through: string) {
  const firstOfYear = `${through.slice(0, 4)}-01-01`;
  return firstOfYear > operationsReportingStart
    ? firstOfYear
    : operationsReportingStart;
}

type PeriodCoverage = { entity: OperationsEntity; from: string; through: string };

function daysAfter(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return isoDate(day);
}

function operationsCoverage(
  workflow: OperationsWorkflowView,
  stage: OperationsStage,
  from: string,
  through: string,
): PeriodCoverage[] {
  const lower = from > workflow.from ? from : workflow.from;
  const upper = through < workflow.asOf ? through : workflow.asOf;
  const { sources, expected } = workflow.stages[stage];
  const intervals = sources
    .filter((source) => !source.supplemental && expected.includes(source.entity))
    .map((source) => ({
      entity: source.entity,
      from: source.from > lower ? source.from : lower,
      through: source.asOf < upper ? source.asOf : upper,
    }))
    .filter((interval) => interval.from <= interval.through)
    .sort((a, b) => a.entity.localeCompare(b.entity) || a.from.localeCompare(b.from));
  const merged: PeriodCoverage[] = [];
  for (const interval of intervals) {
    const prior = merged.at(-1);
    if (prior?.entity === interval.entity && interval.from <= daysAfter(prior.through, 1)) {
      if (interval.through > prior.through) prior.through = interval.through;
    } else {
      merged.push(interval);
    }
  }
  return merged;
}

export function operationsReportingWeeks(workflow: OperationsWorkflowView) {
  const weeks = new Map<string, string>();
  for (const stage of operationsStages) {
    for (const interval of operationsCoverage(workflow, stage, operationsReportingStart, workflow.asOf)) {
      for (let week = weekStart(interval.from); week <= interval.through; week = daysAfter(week, 7)) {
        const sunday = daysAfter(week, 6);
        const through = sunday < interval.through ? sunday : interval.through;
        if (through > (weeks.get(week) ?? "")) weeks.set(week, through);
      }
    }
  }
  return [...weeks]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([week, through]) => ({ week, through }));
}

export function operationsPeriods(
  workflow: OperationsWorkflowView,
  stage: OperationsStage,
  through = workflow.asOf,
) {
  const cutoff = through < workflow.asOf ? through : workflow.asOf;
  const yearStart = operationsYearStart(cutoff);
  const firstOfMonth = `${cutoff.slice(0, 7)}-01`;
  const monthStart = firstOfMonth > yearStart ? firstOfMonth : yearStart;
  const period = (start: string) => {
    const coverage = operationsCoverage(workflow, stage, start, cutoff);
    const records = workflow.stages[stage].records.filter((row) =>
      coverage.some(
        (interval) =>
          row.entity === interval.entity &&
          row.date >= interval.from && row.date <= interval.through,
      ),
    );
    return {
      from: coverage.map((interval) => interval.from).sort()[0] ?? start,
      through: coverage.map((interval) => interval.through).sort().at(-1) ?? cutoff,
      hasSource: coverage.length > 0,
      coverage,
      ...operationsStageTotals(records),
    };
  };
  return { ytd: period(yearStart), month: period(monthStart) };
}

export function operationsStageTotals(rows: OperationsWorkflowRecord[]) {
  const amounts = new Map<
    NonNullable<OperationsWorkflowRecord["currency"]>,
    number
  >();
  const documents = new Set<string>();
  let missing = 0;
  for (const row of rows) {
    documents.add(JSON.stringify([row.entity, row.document]));
    if (row.amount === null || row.currency === null) missing++;
    else
      amounts.set(row.currency, (amounts.get(row.currency) ?? 0) + row.amount);
  }
  return {
    documents: documents.size,
    missing,
    amounts: [...amounts].sort(([a], [b]) => a.localeCompare(b)),
    kEUR: operationsSumKEUR(
      [...amounts].map(([currency, amount]) =>
        operationsAmountKEUR(amount, currency),
      ),
    ),
  };
}

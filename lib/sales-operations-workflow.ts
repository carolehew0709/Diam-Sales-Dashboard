import { isDehkOrder, opsLineKey } from "./sales-operations-pricing";
import { isoDate, pipelineFx, weekStart } from "./pipeline";
import type { SalesOperationsSnapshot } from "./sales-operations-types";
import { teamReportingName } from "./team-actuals";
import type { Store } from "./types";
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
};
type StageView = {
  records: OperationsWorkflowRecord[];
  sources: StageSource[];
  expected: OperationsEntity[];
};

export function operationsWorkflowView(
  sources: OperationsWorkflowSources,
  execution: SalesOperationsSnapshot | undefined,
  entities: OperationsEntity[],
  mappings?: Store["teamActualData"],
) {
  const scoped = sources.orders.filter((source) =>
    entities.includes(source.entity),
  );
  const window =
    (entities.includes("DDC") ? execution : undefined) ?? scoped[0];
  if (!window) return null;
  const { from, asOf } = window;
  const inPeriod = ({ date }: Pick<OperationsWorkflowRecord, "date">) =>
    date >= from && date <= asOf;
  const documentStage = (
    kind: keyof OperationsWorkflowSources,
    filter: (row: OperationsWorkflowRecord) => boolean,
  ): StageView => {
    const covering = sources[kind].filter(
      (source) =>
        !source.supplemental &&
        entities.includes(source.entity) &&
        source.from <= from &&
        source.asOf >= asOf,
    );
    const available =
      kind === "receipts"
        ? [
            ...covering,
            ...sources.receipts.filter(
              (source) =>
                source.supplemental &&
                covering.some(({ entity }) => entity === source.entity) &&
                source.from <= asOf &&
                source.asOf >= from,
            ),
          ]
        : covering;
    const receiptDocuments = new Set<string>();
    const records = available.flatMap((source) =>
      source.records.filter((row) => {
        if (!inPeriod(row) || row.date < source.from || row.date > source.asOf)
          return false;
        if (kind === "receipts") {
          const key = JSON.stringify([row.entity, row.document]);
          if (receiptDocuments.has(key)) return false;
          receiptDocuments.add(key);
        }
        return filter(row);
      }),
    );
    return {
      expected: entities,
      sources: available.map(({ entity, file, sheet, from, asOf }) => ({
        entity,
        file,
        sheet,
        from,
        asOf,
      })),
      records: records.map((row) => ({
        ...row,
        team: teamReportingName(row.team ?? undefined, mappings) || null,
      })),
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
  if (execution && entities.includes("DDC")) {
    const byOrderLine = new Map(
      execution.lines.map((row) => [opsLineKey(row), row]),
    );
    const pricing = entities.includes("DEHK")
      ? execution.originalPricing
      : undefined;
    const byPrice = new Map(
      pricing?.prices.map((row) => [opsLineKey(row), row]),
    );
    shipments.sources = [
      ...execution.sources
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
    for (const row of execution.shipments) {
      const key = opsLineKey(row);
      const order = byOrderLine.get(key);
      if (!order || !inPeriod(row)) continue;
      const price = isDehkOrder(order) ? byPrice.get(key) : undefined;
      shipments.records.push({
        entity: "DDC",
        document: row.document,
        date: row.date,
        customer: order.customer,
        order: order.order,
        team: teamReportingName(order.team ?? undefined, mappings) || null,
        quantity: row.quantity,
        item: order.item,
        sourceRow: row.sourceRow,
        currency: price?.currency ?? null,
        amount: price ? row.quantity * price.grossUnitPrice : null,
        originalOrder: price?.originalOrder,
      });
    }
  }
  return {
    from,
    asOf,
    entities,
    stages: { orders, shipments, invoices, receipts },
  };
}

export type OperationsWorkflowView = NonNullable<
  ReturnType<typeof operationsWorkflowView>
> & {
  invoiceFollowUp?: OperationsInvoiceFollowUp;
  arBalances?: {
    entity: OperationsEntity;
    dates: string[];
    kEUR: number | null;
  }[];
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
    arBalances: workflow.arBalances?.filter((row) => row.entity === entity),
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
    .filter((source) => expected.includes(source.entity))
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

import {
  operationsStages,
  type OperationsWorkflowRecord as Row,
} from "./sales-operations-workflow-types";
import type { OperationsWorkflowView as Workflow } from "./sales-operations-workflow";
// Compact repeated identifiers without rounding, sorting, or merging document lines.
type Tuple = [
  Row["entity"],
  number,
  number,
  number,
  number | null,
  Row["amount"],
  Row["currency"],
  number,
  number?,
];
export function packOverview(workflow: Workflow) {
  const ids = new Map<string, number>();
  function id(value: string) {
    if (!ids.has(value)) ids.set(value, ids.size);
    return ids.get(value)!;
  }
  const stage = (key: (typeof operationsStages)[number]) => {
    const source = workflow.stages[key];
    return {
      ...source,
      records: source.records.map((r): Tuple => [
        r.entity,
        id(r.document),
        id(r.date),
        id(r.customer),
        r.team === null ? null : id(r.team),
        r.amount,
        r.currency,
        r.sourceRow,
        r.brand ? id(r.brand) : undefined,
      ]),
    };
  };
  const stages = {
    orders: stage("orders"),
    shipments: stage("shipments"),
    invoices: stage("invoices"),
    receipts: stage("receipts"),
  };
  return { ...workflow, stages, labels: [...ids.keys()] };
}
export function unpackOverview({
  labels,
  stages,
  ...rest
}: ReturnType<typeof packOverview>): Workflow {
  function stage(key: (typeof operationsStages)[number]) {
    const source = stages[key];
    return {
      ...source,
      records: source.records.map(
        ([
          entity,
          doc,
          date,
          customer,
          team,
          amount,
          currency,
          sourceRow,
          brand,
        ]) => ({
          ...(brand == null ? {} : { brand: labels[brand] }),
          entity,
          document: labels[doc],
          date: labels[date],
          customer: labels[customer],
          team: team === null ? null : labels[team],
          amount,
          currency,
          sourceRow,
        }),
      ),
    };
  }
  return {
    ...rest,
    stages: {
      orders: stage("orders"),
      shipments: stage("shipments"),
      invoices: stage("invoices"),
      receipts: stage("receipts"),
    },
  };
}

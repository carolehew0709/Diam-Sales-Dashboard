"use client";
import type { SalesOperationSection } from "@/lib/routes";
import { OperationsAnalysis } from "./operations-analysis";
import { Rebate } from "./rebate";

export function SalesOperationsModule({
  section,
}: {
  section: Exclude<SalesOperationSection, "overview">;
}) {
  return section === "rebate" ? (
    <Rebate />
  ) : (
    <OperationsAnalysis key={section} section={section} />
  );
}

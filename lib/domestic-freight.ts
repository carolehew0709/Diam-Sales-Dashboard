import type { LogisticsRegistration } from './logistics-registration';

export const domesticFreightCategories = ["installation", "lalamove", "kye"] as const;
export type DomesticFreightCategory = (typeof domesticFreightCategories)[number];

export type DomesticFreightRow = {
  sourceRow: number;
  statementMonth?: number;
  cubic?: number;
  chargeableWeight?: number;
  cents: number;
  date: string;
  job: string;
  origin: string;
  destination: string;
};

export type DomesticFreightEntry = Omit<DomesticFreightRow, "sourceRow" | "statementMonth"> & {
  registration?: LogisticsRegistration;
  id: string;
  version: number;
  year: number;
  category: DomesticFreightCategory;
};

export type DomesticFreightInput = Omit<DomesticFreightEntry, "cents" | "registration"> & { amount: string };

export type DomesticFreightSource = {
  year: number;
  category: DomesticFreightCategory;
  file: string;
  sheet: string;
  sha256: string;
  rows: DomesticFreightRow[];
  summary: {
    sheet: string;
    column: string;
    totalRow: number;
    totalCents: number;
    months: { month: number; cents: number }[];
    parkingCents?: number;
  };
};

export type PublishedDomesticFreight = DomesticFreightSource & {
  publishedAt: string;
  publishedBy: string;
};

export type DomesticFreightData = {
  sources: PublishedDomesticFreight[];
  entries: DomesticFreightEntry[];
};

export function domesticFreightTotal(source: DomesticFreightSource) {
  return source.rows.reduce((total, row) => total + row.cents, 0);
}

export function domesticFreightMonth(source: DomesticFreightSource, month: number) {
  if (domesticFreightTotal(source) !== source.summary.totalCents &&
      (!source.rows.length || !source.rows.every((row) => row.statementMonth))) return undefined;
  return source.summary.months.find((item) => item.month === month)?.cents;
}

// Imported rows follow the reconciled billing period. A shipping date can fall in a different year.
export function domesticEntryMonth(entry: DomesticFreightEntry) {
  return entry.date.startsWith(`${entry.year}-`) ? Number(entry.date.slice(5, 7)) || undefined : undefined;
}

export function domesticSum(values: (number | undefined)[]) {
  const known = values.filter((value): value is number => value !== undefined);
  return known.length ? known.reduce((sum, value) => sum + value, 0) : undefined;
}

export function domesticStatement(sources: DomesticFreightSource[], month: number) {
  const amounts = domesticFreightCategories.map((category) => {
    const source = sources.find((item) => item.category === category);
    return source && domesticFreightMonth(source, month);
  });
  return { month, amounts, total: domesticSum(amounts) };
}

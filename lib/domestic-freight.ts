import type { LogisticsRegistration } from './logistics-registration';

export const domesticFreightCategories = ["installation", "lalamove", "kye"] as const;
export type DomesticFreightCategory = (typeof domesticFreightCategories)[number];

export type DomesticFreightRow = {
  sourceRow: number;
  cents: number;
  date: string;
  job: string;
  origin: string;
  destination: string;
};

export type DomesticFreightEntry = Omit<DomesticFreightRow, "sourceRow"> & {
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
  if (domesticFreightTotal(source) !== source.summary.totalCents) return undefined;
  return source.summary.months.find((item) => item.month === month)?.cents;
}

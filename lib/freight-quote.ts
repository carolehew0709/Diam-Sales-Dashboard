export const freightCurrencies = ["CNY", "USD", "EUR"] as const;
export type FreightCurrency = (typeof freightCurrencies)[number];
export const freightModes = [
  "air",
  "sea-lcl",
  "sea-fcl",
  "rail-lcl",
  "rail-fcl",
  "mixed",
] as const;
export type FreightMode = (typeof freightModes)[number];

export const freightContainerTypes = ["20GP", "40GP", "40HQ"] as const;
export type FreightContainer = { type: (typeof freightContainerTypes)[number]; count: number };

export function freightModeLabel(modeLabel: string, inquiry: Pick<FreightInquiry, "mode" | "container">) {
  const box = inquiry.container;
  return inquiry.mode === "sea-fcl" && box ? `${modeLabel} · ${box.count} × ${box.type}` : modeLabel;
}

export const freightIncoterms = [
  "EXW",
  "FCA",
  "FAS",
  "FOB",
  "CFR",
  "CIF",
  "CPT",
  "CIP",
  "DAP",
  "DPU",
  "DDP",
] as const;

export const freightGroups = {
  origin: ["origin-clearance", "origin-trucking", "origin-handling"],
  seaFcl: ["booking", "thc", "manifest", "documentation"],
  freight: ["main-freight", "baf", "caf", "isps", "gri", "freight-other"],
  destination: [
    "dest-service",
    "dest-handling",
    "dest-arrival",
    "dest-clearance",
  ],
  delivery: ["delivery", "palletisation", "unloading"],
  additional: [
    "origin-discharge",
    "origin-inspection",
    "dest-inspection",
    "storage",
    "other",
  ],
} as const;
export type FreightGroup = keyof typeof freightGroups;
export type FreightFee = (typeof freightGroups)[FreightGroup][number];
export const freightFeeIds = Object.values(freightGroups).flat();
export const nonFclFees = freightFeeIds.filter((id) =>
  !freightGroups.seaFcl.some((fee) => fee === id),
);
export const defaultFreightFees: FreightFee[] = [
  "origin-clearance",
  "origin-trucking",
  "origin-handling",
  "main-freight",
  "dest-service",
  "dest-handling",
  "delivery",
];

export const freightCargoFields = ["pieces", "dimensions", "grossKg", "volumeM3", "chargeableKg"] as const;

export type FreightInquiry = {
  version?: number;
  id: string;
  entityId: string;
  project: string;
  customer: string;
  origin: string;
  destination: string;
  deliveryAddress: string;
  mode: FreightMode;
  container?: FreightContainer;
  incoterm: (typeof freightIncoterms)[number];
  currency: FreightCurrency;
  pieces?: string;
  dimensions?: string;
  chargeableKg?: string;
  grossKg: string;
  volumeM3: string;
  ddcServiceFee: boolean;
  riskSurcharge: boolean;
  feeIds: FreightFee[];
  createdAt: string;
};
export type FreightLine = {
  feeId: FreightFee;
  name: string;
  amount: string;
  note: string;
};
export type FreightDraft = { validUntil: string; lines: FreightLine[] };
export type FreightStatus = "draft" | "submitted" | "returned" | "confirmed";
export type FreightReviewFees = {
  ddc: boolean;
  risk: boolean;
  riskBase: string;
};
export type FreightRevision = FreightDraft & {
  number: number;
  submittedAt: string;
  review?: {
    outcome: "returned" | "confirmed";
    at: string;
    actor: string;
    note: string;
    fees?: FreightReviewFees;
  };
};
export type FreightAssignment = {
  id: string;
  inquiryId: string;
  contact: string;
  feeIds: FreightFee[];
  status: FreightStatus;
  version: number;
  inviteHash: string;
  inviteExpiresAt: string;
  draft: FreightDraft;
  revisions: FreightRevision[];
};
export type FreightStore = {
  inquiries: FreightInquiry[];
  assignments: FreightAssignment[];
};
export type FreightStaffAssignment = Omit<
  FreightAssignment,
  "inviteHash" | "draft"
>;
export type FreightGuestQuote = {
  assignment: Pick<
    FreightAssignment,
    "id" | "contact" | "version" | "status" | "feeIds" | "draft"
  >;
  inquiry: Omit<
    FreightInquiry,
    "entityId" | "feeIds" | "ddcServiceFee" | "riskSurcharge" | "createdAt" | "version"
  >;
  returnNote: string;
};

// Parse pasted links locally. Only the code goes to the sign-in endpoint.
export function invitationCode(value: string) {
  const trimmed = value.trim();
  const hash = trimmed.indexOf("#");
  const code = hash < 0 ? trimmed : new URLSearchParams(trimmed.slice(hash + 1)).get("access");
  return code && /^[A-Za-z0-9_-]{43}$/.test(code) ? code : "";
}

export function freightLineLabel(standard: string, name: string) {
  return name && name !== standard ? `${standard} · ${name}` : standard;
}

export function freightMinorUnits(amount: string): number | null {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ""] = amount.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function freightTotal(lines: readonly FreightLine[]) {
  return lines.reduce(
    (sum, line) => sum + (freightMinorUnits(line.amount) ?? 0),
    0,
  );
}

export function freightFeeCheck(total: number, fees: FreightReviewFees) {
  const riskBase = freightMinorUnits(fees.riskBase);
  return {
    ddc: fees.ddc ? Math.round((total * 15) / 100) : 0,
    risk: fees.risk
      ? riskBase === null
        ? null
        : Math.round(riskBase / 100)
      : 0,
  };
}

export function freightMoney(cents: number, currency: FreightCurrency) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "code",
  }).format(cents / 100);
}

export function freightDefaults(feeIds: readonly FreightFee[]): FreightDraft {
  return {
    validUntil: "",
    lines: feeIds.map((feeId) => ({ feeId, name: "", amount: "", note: "" })),
  };
}

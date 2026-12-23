import { isReported, type LogisticsRegistration } from "./logistics-registration";
import type { MessageKey } from "./i18n";
import portIndex from "@/data/shipment-ports.json";
import { freightIncoterms } from "./freight-quote";

export const shipmentTerms = freightIncoterms;
export const shipmentWays = ["BY AIR", "BY SEA", "BY TRUCK"] as const;
export type ShipmentWay = (typeof shipmentWays)[number];
export const shipmentPorts: Readonly<Record<string, readonly string[]>> =
  portIndex;
export const shipmentCountries = [
  ...Object.keys(shipmentPorts),
  "Hong Kong (China)",
].sort((a, b) => a.localeCompare(b, "en"));

export function portsForCountry(destination: string): readonly string[] {
  if (destination === "Hong Kong (China)") return ["Hong Kong (China)"];
  return Object.hasOwn(shipmentPorts, destination)
    ? shipmentPorts[destination]
    : [];
}

export function normalizeShipmentWays(value: unknown): ShipmentWay[] | null {
  const ways =
    typeof value === "string"
      ? value
          .trim()
          .toUpperCase()
          .replace(/\bTRCUK\b/g, "TRUCK")
          .split(/\s*(?:-+|[,;/+])\s*|\s+(?=BY\s)/)
          .filter(Boolean)
          .map((way) => (/^(AIR|SEA|TRUCK)$/.test(way) ? "BY " + way : way))
      : value;
  if (
    !Array.isArray(ways) ||
    ways.some((way) => !(shipmentWays as readonly unknown[]).includes(way))
  )
    return null;
  return shipmentWays.filter((way) => ways.includes(way));
}

const countriesByName = new Map(
  shipmentCountries.map((country) => [country.toUpperCase(), country]),
);
countriesByName.set("USA", "United States");
countriesByName.set("HONGKONG", "Hong Kong (China)");
countriesByName.set("HONG KONG", "Hong Kong (China)");

export function normalizeShipmentCountry(value: string) {
  return countriesByName.get(value.toUpperCase());
}

export function normalizeShipmentPort(destination: string, value: string) {
  const normalized = value.toUpperCase();
  if (destination === "Hong Kong (China)" && /^(HONG ?KONG)$/.test(normalized))
    return "Hong Kong (China)";
  return (
    portsForCountry(destination).find(
      (port) => port.toUpperCase() === normalized,
    ) ?? value
  );
}

export function normalizeShipmentTerm(value: string) {
  const term = value.trim().toUpperCase();
  return term === "CRF" ? "" : term;
}

const sections = [
  "identity",
  "route",
  "forwarder",
  "cargo",
  "local",
  "mainFreight",
  "arrival",
  "reportedTotals",
] as const;
export type ShipmentSection = (typeof sections)[number];
type Field = readonly [
  column: string,
  source: string,
  kind?: "date" | "number" | "derived",
];
export const shipmentFieldGroups = {
  identity: [
    ["A", "Date", "date"],
    ["B", "Logistic"],
    ["C", "Sales"],
    ["D", "Group"],
    ["E", "InvoiceNO."],
    ["F", "Ammount", "number"],
    ["G", "备注"],
    ["H", "Customer"],
    ["I", "JOBNO."],
  ],
  route: [
    ["J", "TransportTerm"],
    ["K", "ShipmentWays"],
    ["L", "Loading Port"],
    ["M", "Destination"],
    ["N", "Discharging Port"],
    ["O", "Final ETD", "date"],
    ["P", "Final ETA", "date"],
    ["Q", "B/L  /AWB"],
    ["R", "Carrier code（不用填，来源于Q列）", "derived"],
    ["S", "Carrier — vessel + voyage / flight no."],
    ["T", "Transit/Direct"],
    ["U", "Transit Hub 中转机场"],
  ],
  forwarder: [
    ["V", "Forwarder"],
    ["W", "供应商代码"],
  ],
  cargo: [
    ["X", "总数量", "number"],
    ["Y", "DDCN.W", "number"],
    ["Z", "DDCG.W", "number"],
    ["AA", "Cubic", "number"],
    ["AB", "Packing Qty"],
    ["AC", "集装箱数量", "number"],
    ["AD", "FCL/LCL"],
    ["AE", "Chargeable weight (KGS)", "number"],
    ["AF", "品名"],
    ["AG", "HS CODE"],
  ],
  local: [
    ["AH", "发票号码"],
    ["AI", "订舱费", "number"],
    ["AJ", "THC", "number"],
    ["AK", "电放费", "number"],
    ["AL", "舱单费", "number"],
    ["AM", "文件费", "number"],
    ["AN", "报关费", "number"],
    ["AO", "EDI", "number"],
    ["AP", "VGM", "number"],
    ["AQ", "运输费", "number"],
    ["AR", "进仓费", "number"],
    ["AS", "其他", "number"],
    ["AT", "国际快递费", "number"],
    ["AU", "国际快递税金", "number"],
  ],
  mainFreight: [
    ["AV", "发票号码"],
    ["AW", "海空运费", "number"],
    ["AX", "BAF", "number"],
    ["AY", "CAF", "number"],
    ["AZ", "ISPS", "number"],
    ["BA", "GRI", "number"],
    ["BB", "其他", "number"],
  ],
  arrival: [
    ["BC", "Import Service Charge 目的港服务费", "number"],
    ["BD", "Handling 手续费", "number"],
    ["BE", "THC 目的港码头费", "number"],
    ["BF", "Delivery 送货费", "number"],
    ["BG", "Discharge container at departure port", "number"],
    ["BH", "Custom inspection at departure port", "number"],
    ["BI", "其他", "number"],
    ["BJ", "目的港税金", "number"],
  ],
  reportedTotals: [
    ["BK", "运费汇总", "number"],
    ["BL", "税金汇总", "number"],
  ],
} as const satisfies Record<ShipmentSection, readonly Field[]>;

export type ShipmentColumn =
  (typeof shipmentFieldGroups)[ShipmentSection][number][0] | "BM" | "BN";
export const shipmentSections = sections;
export const shipmentFields = sections.flatMap<
  (typeof shipmentFieldGroups)[ShipmentSection][number]
>((section) => shipmentFieldGroups[section]);
export const shipmentRegisterKinds = ["international", "domestic-courier", "international-courier"] as const;
export type ShipmentRegisterKind = (typeof shipmentRegisterKinds)[number];

const courierCharges = {
  "domestic-courier": [
    ["AH", "发票号码"],
    ["AI", "金额", "number"],
    ["AJ", "增值税税率", "number"],
    ["AK", "税金", "number"],
    ["AL", "总金额", "number"],
  ],
  "international-courier": [
    ["AH", "发票号码"],
    ["AI", "金额", "number"],
    ["AJ", "税金（关税/VAT）", "number"],
    ["AK", "总金额", "number"],
  ],
} as const;

const destinationTaxDetails = [
  ["BM", "目的港关税", "number"],
  ["BN", "目的港VAT", "number"],
] as const;

export const destinationTaxDetailColumns = ["BM", "BN"] as const;

type RegisterField = readonly [ShipmentColumn, string, Field[2]?];

export function shipmentRegisterSections(register: ShipmentRegisterKind): {
  label: MessageKey;
  fields: readonly RegisterField[];
}[] {
  if (register === "international") {
    return shipmentSections.map((section) => ({
      label: `shipment.section.${section}`,
      fields: section === "arrival" ? [...shipmentFieldGroups[section], ...destinationTaxDetails] : shipmentFieldGroups[section],
    }));
  }
  return [
    { label: "shipment.section.identity", fields: shipmentFieldGroups.identity },
    { label: "shipment.section.route", fields: shipmentFieldGroups.route.filter(([column]) => column !== "R") },
    { label: "shipment.section.forwarder", fields: shipmentFieldGroups.forwarder },
    { label: "shipment.section.cargo", fields: shipmentFieldGroups.cargo },
    {
      label: register === "domestic-courier" ? "shipment.courier.domesticFees" : "shipment.courier.internationalFees",
      fields: courierCharges[register],
    },
  ];
}

export function shipmentRegisterFields(register: ShipmentRegisterKind) {
  return shipmentRegisterSections(register).flatMap(({ fields }) => fields);
}

export function shipmentRegisterFieldLabel(register: ShipmentRegisterKind, column: ShipmentColumn): MessageKey {
  if (register !== "international") {
    switch (column) {
      case "F": return "shipment.courier.invoiceAmount";
      case "L": return "shipment.courier.originCity";
      case "M": return "shipment.courier.destinationCity";
      case "AH": return "shipment.courier.feeInvoice";
      case "AI": return "shipment.courierAmount";
      case "AJ": return register === "domestic-courier" ? "shipment.courier.vatRate" : "shipment.courier.customsVat";
      case "AK": return register === "domestic-courier" ? "shipment.courierTax" : "shipment.courierTotal";
      case "AL": return "shipment.courierTotal";
    }
  }
  return `shipment.field.${column}`;
}

export type ShipmentValues = Partial<Record<ShipmentColumn, string>>;

export type ShipmentRecord = {
  registration?: LogisticsRegistration;
  register?: Exclude<ShipmentRegisterKind, "international">;
  id: string;
  entityId: string;
  originCountry?: string;
  values: ShipmentValues;
  ways: ShipmentWay[];
  version: number;
  updatedAt: string;
  source?: {
    file: string;
    sheet: string;
    row: number;
    sha256: string;
    fingerprint: string;
    evidence: Record<string, string>;
  };
};

export type ShipmentFilters = {
  entity: string;
  search: string;
  from: string;
  to: string;
  way: string;
};
export const emptyShipmentFilters: ShipmentFilters = {
  entity: "",
  search: "",
  from: "",
  to: "",
  way: "",
};

export function filterShipments(
  records: readonly ShipmentRecord[],
  filters: ShipmentFilters,
) {
  const search = filters.search.trim().toLocaleLowerCase();
  return records.filter(
    ({ entityId, originCountry, values, ways, registration }) =>
      (!filters.entity || entityId === filters.entity) &&
      (!filters.from || (values.A || "") >= filters.from) &&
      (!filters.to || (values.A || "") <= filters.to) &&
      (!filters.way || ways.some((way) => way === filters.way)) &&
      (!search ||
        [
          values.E,
          values.H,
          values.I,
          values.Q,
          originCountry,
          values.L,
          values.M,
          values.N,
          values.V,
          registration?.ownerName,
          registration?.ownerEmail,
        ].some((value) => value?.toLocaleLowerCase().includes(search))),
  );
}

const freightCostColumns = {
  localFreight: shipmentFieldGroups.local
    .slice(1, -1)
    .map(([column]) => column),
  internationalFreight: shipmentFieldGroups.mainFreight
    .slice(1)
    .map(([column]) => column),
  destinationFreight: shipmentFieldGroups.arrival
    .slice(0, -1)
    .map(([column]) => column),
  localTax: ["AU"],
  destinationTax: ["BJ"],
} as const satisfies Record<string, readonly ShipmentColumn[]>;

export const shipmentExportFeeColumns = {
  domesticRmb: [...freightCostColumns.localFreight, ...freightCostColumns.localTax],
  mainUsd: freightCostColumns.internationalFreight,
  destinationUsd: freightCostColumns.destinationFreight,
  taxUsd: freightCostColumns.destinationTax,
  totalRmb: [...freightCostColumns.localFreight, ...freightCostColumns.localTax],
  totalUsd: [...freightCostColumns.internationalFreight, ...freightCostColumns.destinationFreight, ...freightCostColumns.destinationTax],
} as const;

export const shipmentExportFeeKeys = Object.keys(shipmentExportFeeColumns) as (keyof typeof shipmentExportFeeColumns)[];

const courierCostKeys = ["courierAmount", "courierTax", "courierTotal"] as const;
const exportCostKeys = Object.keys(freightCostColumns) as (keyof typeof freightCostColumns)[];

export function shipmentCostKeys(register: ShipmentRegisterKind) {
  return register === "international" ? exportCostKeys : courierCostKeys;
}

export const shipmentDecimal = /^-?\d{1,15}(?:\.\d{1,9})?$/;
export function shipmentNumberFormatter(locale: string) {
  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (value: string | null | undefined) => {
    if (!value) return "—";
    if (!/^-?\d+(?:\.\d+)?$/.test(value)) return value;
    // Give Intl the original decimal string, including for large amounts.
    const label = formatter.format(value as `${number}`);
    return label === "-0.00" ? "0.00" : label;
  };
}

export function sumShipmentValues(
  records: readonly Pick<ShipmentRecord, "values">[],
  fields: readonly ShipmentColumn[],
) {
  let total = BigInt(0);
  let filled = false;
  for (const { values } of records) {
    for (const field of fields) {
      const value = values[field];
      if (!value || !shipmentDecimal.test(value)) continue;
      filled = true;
      const [integer, fraction = ""] = value.replace("-", "").split(".");
      const scaled = BigInt(integer + fraction.padEnd(9, "0"));
      total += value.startsWith("-") ? -scaled : scaled;
    }
  }
  if (!filled) return null;
  const absolute = (total < BigInt(0) ? -total : total)
    .toString()
    .padStart(10, "0");
  const decimal = absolute.slice(-9).replace(/0+$/, "");
  return (
    (total < BigInt(0) ? "-" : "") +
    absolute.slice(0, -9) +
    (decimal ? "." + decimal : "")
  );
}

export function shipmentDimensions(register: ShipmentRegisterKind) {
  return [
    ["ways", "shipment.field.K"],
    ["destinations", shipmentRegisterFieldLabel(register, "M")],
    ["terms", "shipment.tradeTerms"],
  ] as const;
}

const groupMetrics = [
  ["volume", "shipment.groupVolume"],
  ["chargeableWeight", "shipment.field.AE"],
  ["totalRmb", "shipment.groupRmb"],
  ["totalUsd", "shipment.groupUsd"],
] as const;

export function exportAmounts(records: readonly ShipmentRecord[]) {
  return {
    totalRmb: sumShipmentValues(records, shipmentExportFeeColumns.totalRmb),
    totalUsd: sumShipmentValues(records, shipmentExportFeeColumns.totalUsd),
  };
}

export function shipmentGroupMetrics(register: ShipmentRegisterKind) {
  return register === "international" ? groupMetrics : groupMetrics.filter(([key]) => key !== "totalUsd");
}

export function courierTotal(records: readonly ShipmentRecord[], register: ShipmentRegisterKind) {
  return sumShipmentValues(records, [register === "domestic-courier" ? "AL" : "AK"]);
}

function shipmentGroups(
  records: readonly ShipmentRecord[],
  by: ReturnType<typeof shipmentDimensions>[number][0],
  register: ShipmentRegisterKind,
) {
  const groups = new Map<string, ShipmentRecord[]>();
  if (by === "ways") for (const way of shipmentWays) groups.set(way, []);
  for (const record of records) {
    const keys = by === "ways" ? record.ways
      : [by === "terms" ? normalizeShipmentTerm(record.values.J ?? "") : record.values.M?.trim() ?? ""];
    // A multimodal shipment contributes once in full to every selected mode.
    for (const key of keys.length ? keys : [""]) {
      const group = groups.get(key);
      if (group) group.push(record);
      else groups.set(key, [record]);
    }
  }
  const rows = Array.from(groups, ([name, items]) => ({
    name,
    count: items.length,
    volume: sumShipmentValues(items, ["AA"]),
    chargeableWeight: sumShipmentValues(items, ["AE"]),
    ...(register === "international" ? exportAmounts(items) : {
      totalRmb: courierTotal(items, register),
      totalUsd: null,
    }),
  }));
  if (by === "ways") return register === "international" ? rows : rows.filter(({ count }) => count > 0);
  rows.sort((a, b) =>
    Number(!a.name) - Number(!b.name) || b.count - a.count || a.name.localeCompare(b.name, "en"));
  return rows;
}

export function shipmentStatistics(
  entries: readonly ShipmentRecord[],
  register: ShipmentRegisterKind = "international",
) {
  const records = entries.filter(isReported);
  const exportRegister = register === "international";
  const domesticCourier = register === "domestic-courier";
  const exportGroups = {
    ways: shipmentGroups(records, "ways", register),
    destinations: shipmentGroups(records, "destinations", register),
    terms: shipmentGroups(records, "terms", register),
  };
  return {
    count: records.length,
    exportTotals: exportRegister ? exportAmounts(records) : null,
    exportGroups,
    volume: sumShipmentValues(records, ["AA"]),
    pieces: sumShipmentValues(records, ["X"]),
    chargeableWeight: sumShipmentValues(records, ["AE"]),
    // Retain the original count-only API fields for existing clients.
    destinations: exportGroups.destinations.filter(({ name }) => name).map(({ name, count }): [string, number] => [name, count]),
    ways: shipmentWays.map((way): [ShipmentWay, number] =>
      [way, exportGroups.ways.find(({ name }) => name === way)?.count ?? 0]),
    localFreight: exportRegister ? sumShipmentValues(records, freightCostColumns.localFreight) : null,
    internationalFreight: exportRegister ? sumShipmentValues(
      records,
      freightCostColumns.internationalFreight,
    ) : null,
    destinationFreight: exportRegister ? sumShipmentValues(
      records,
      freightCostColumns.destinationFreight,
    ) : null,
    localTax: exportRegister ? sumShipmentValues(records, freightCostColumns.localTax) : null,
    destinationTax: exportRegister ? sumShipmentValues(
      records,
      freightCostColumns.destinationTax,
    ) : null,
    courierAmount: exportRegister ? null : sumShipmentValues(records, ["AI"]),
    courierTax: exportRegister ? null : sumShipmentValues(records, [domesticCourier ? "AK" : "AJ"]),
    courierTotal: exportRegister ? null : courierTotal(records, register),
  };
}

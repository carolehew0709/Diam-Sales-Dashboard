import type { LogisticsRegistration } from './logistics-registration';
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
  (typeof shipmentFieldGroups)[ShipmentSection][number][0];
export const shipmentSections = sections;
export const shipmentFields = sections.flatMap<
  (typeof shipmentFieldGroups)[ShipmentSection][number]
>((section) => shipmentFieldGroups[section]);
export type ShipmentValues = Partial<Record<ShipmentColumn, string>>;

export type ShipmentRecord = {
  registration?: LogisticsRegistration;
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

export const shipmentDecimal = /^-?\d{1,15}(?:\.\d{1,9})?$/;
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

export function shipmentStatistics(records: readonly ShipmentRecord[]) {
  const destinationCounts = new Map<string, number>();
  const wayCounts = new Map<ShipmentWay, number>(
    shipmentWays.map((way) => [way, 0]),
  );
  for (const { values, ways } of records) {
    if (values.M)
      destinationCounts.set(
        values.M,
        (destinationCounts.get(values.M) ?? 0) + 1,
      );
    for (const way of ways) wayCounts.set(way, (wayCounts.get(way) ?? 0) + 1);
  }
  return {
    count: records.length,
    volume: sumShipmentValues(records, ["AA"]),
    pieces: sumShipmentValues(records, ["X"]),
    destinations: [...destinationCounts].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"),
    ),
    ways: [...wayCounts],
    localFreight: sumShipmentValues(records, freightCostColumns.localFreight),
    internationalFreight: sumShipmentValues(
      records,
      freightCostColumns.internationalFreight,
    ),
    destinationFreight: sumShipmentValues(
      records,
      freightCostColumns.destinationFreight,
    ),
    localTax: sumShipmentValues(records, freightCostColumns.localTax),
    destinationTax: sumShipmentValues(
      records,
      freightCostColumns.destinationTax,
    ),
  };
}

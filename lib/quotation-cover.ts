import type { WorkBook, WorkSheet } from "xlsx";
import type { CostSheet, QuoteLine } from "./quotation-workbook";

export type CoverItem = {
  item: string; description: string; size: string; tiers: number[];
  cover: { sheet: string; row: number }; end: number; pictureColumn?: string;
  link?: { sheet: string; source: string };
};

const text = (sheet: WorkSheet, column: string | undefined, row: number) => {
  const cell = column && sheet[column + row];
  return cell && cell.t !== "e" ? String(cell.v ?? "").trim() : "";
};

function findHeader(sheet: WorkSheet) {
  const rows = new Map<number, Map<string, string>>();
  for (const [address, cell] of Object.entries(sheet)) {
    const match = /^([A-Z]{1,3})([1-9]\d?)$/.exec(address);
    if (!match || typeof cell.v !== "string") continue;
    const row = Number(match[2]);
    const fields = rows.get(row) ?? new Map<string, string>();
    fields.set(match[1], cell.v.toLowerCase().replace(/[\s.()（）_-]/g, ""));
    rows.set(row, fields);
  }
  for (const [row, fields] of rows) {
    const find = (pattern: RegExp) => [...fields].find(([, label]) => pattern.test(label))?.[0];
    const name = find(/^(?:name|itemname|productname|产品名称|品名|名称)$/) ?? find(/^(?:item|品项)$/);
    const description = find(/^(?:description|itemdescription|描述|产品描述)$/);
    const qty = find(/^(?:qty|quantity|数量)(?:pcs|sets|件|套)?$/);
    if (name && description && qty) return {
      row, name, description, qty,
      size: find(/^(?:overallsize|size|dimensions?|尺寸|整体尺寸)(?:mm|cm)?$/),
      picture: find(/^(?:pic|photo|picture|image|图片|照片)$/),
      price: find(/^(?:unitprice|报价单价|单价)/),
    };
  }
}

// Only suggest a cost when the price formula has one unambiguous basis.
// Do not carry the cover price, option columns or selling multiplier into cost.
function simpleLink(formula: string, costs: Map<string, CostSheet>) {
  const match = /^\s*(?:'((?:[^']|'')+)'|([^'!+*/()\[\]]+))!\$?([A-Z]+)\$?(\d+)(?:\s*\*\s*\d+(?:\.\d+)?)?\s*$/i.exec(formula);
  if (!match) return;
  const cost = costs.get((match[1] ?? match[2]).replace(/''/g, "'").toUpperCase());
  if (!cost) return;
  const cell = match[3].toUpperCase() + match[4];
  if (match[4] === "60" || cell === "D69") return { sheet: cost.name, source: cell };
  const value = cost.cells[cell]?.value;
  const total = cost.cells.D69?.value;
  if (match[4] === "4" && typeof value === "number" && value > 0 && typeof total === "number" && Math.abs(value - total) < 1e-7)
    return { sheet: cost.name, source: "D69" };
}

export function readCoverItems(book: WorkBook, sheets: CostSheet[]): CoverItem[] {
  const costs = new Map(sheets.map(sheet => [sheet.name.toUpperCase(), sheet]));
  const items: CoverItem[] = [];
  for (const [index, name] of book.SheetNames.entries()) {
    if (costs.has(name.toUpperCase()) || book.Workbook?.Sheets?.[index]?.Hidden) continue;
    const sheet = book.Sheets[name];
    if (!sheet) continue;
    const header = findHeader(sheet);
    if (!header) continue;
    const { name: column, qty, description, price } = header;
    const col = [...column].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
    const ends = new Map(sheet["!merges"]?.filter(range => range.s.c === col && range.e.c === col)
      .map(range => [range.s.r + 1, range.e.r + 1]));
    const itemCell = new RegExp("^" + column + "[1-9]\\d*$");
    const rows = Object.keys(sheet).filter(key => itemCell.test(key))
      .map(key => Number(key.slice(column.length))).sort((a,b) => a - b);
    for (const row of rows) {
      if (row <= header.row || sheet["!rows"]?.[row - 1]?.hidden) continue;
      const item = text(sheet, column, row);
      if (/^(?:tooling costs?|模具费|工装费)\s*[:：]?$/i.test(item) ||
          (/^(?:name|item|品项|名称)$/i.test(item) && /^(?:unit\s*price|单价)/i.test(text(sheet, qty, row)))) break;
      const detail = text(sheet, description, row);
      const size = text(sheet, header.size, row);
      if (!item || /^(?:sub\s*total|grand total|total|合计|小计|总计)\s*[:：]?$/i.test(item)) continue;
      const end = ends.get(row) ?? row;
      if (end - row > 1000) continue;
      const tiers: number[] = [];
      const links: NonNullable<CoverItem["link"]>[] = [];
      let ambiguous = false;
      for (let r = row; r <= end; r++) {
        const quantity = Number(text(sheet, qty, r));
        if (!Number.isSafeInteger(quantity) || quantity <= 0 || sheet["!rows"]?.[r - 1]?.hidden) continue;
        if (!tiers.includes(quantity)) tiers.push(quantity);
        const formula = price && sheet[price + r]?.f;
        const link = formula && simpleLink(formula, costs);
        if (link) links.push(link);
        else {
          const ref = formula && /^\$?([A-Z]+)\$?(\d+)(?:\s*\*\s*\d+(?:\.\d+)?)?$/i.exec(formula);
          if (!ref || ref[1] !== price || +ref[2] < row || +ref[2] > end) ambiguous = true;
        }
      }
      if (!tiers.length && (!detail || !size)) continue;
      const link = !ambiguous && links.length > 0 && links.every(other => other.sheet === links[0].sheet && other.source === links[0].source)
        ? links[0] : undefined;
      items.push({ item, description: detail, size, tiers, cover: { sheet: name, row }, end, pictureColumn: header.picture, link });
    }
  }
  return items;
}

export function coverLine(entry: CoverItem, id: number): QuoteLine {
  return {
    id, item: entry.item, description: entry.description, size: entry.size, picture: null,
    cover: entry.cover, tiers: entry.tiers, quantity: entry.tiers.length === 1 ? String(entry.tiers[0]) : "",
    sheet: entry.link?.sheet ?? "", source: entry.link?.source ?? "D69", inputs: {}, costUnits: "1",
  };
}

export function selectTier(lines: QuoteLine[], tier: number) {
  return lines.map(line => line.tiers && line.tiers.length > 1
    ? { ...line, quantity: String(line.tiers[tier] ?? "") } : line);
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  freightCargoFields,
  freightLineLabel,
  freightModeLabel,
  freightMinorUnits,
  freightMoney,
  type FreightInquiry,
  type FreightRevision,
} from "./freight-quote";
import { translate, type Locale } from "./i18n";

export function freightDocument(
  inquiry: FreightInquiry,
  revision: FreightRevision,
  id: string,
  locale: Locale,
) {
  const title = translate(locale, "freight.exportTitle");
  const reference =
    id.slice(0, 12).toUpperCase() + " / " + String(revision.number);
  const rows = revision.lines.flatMap((line) => {
    const cents = freightMinorUnits(line.amount);
    return cents === null
      ? []
      : [
          {
            label: freightLineLabel(translate(locale, `freight.fee.${line.feeId}`), line.name),
            cents,
            note: line.note,
          },
        ];
  });
  const facts = [
    [translate(locale, "freight.exportNumber"), reference],
    [translate(locale, "freight.exportDate"), revision.review!.at.slice(0, 10)],
    [translate(locale, "freight.project"), inquiry.project],
    [translate(locale, "common.customer"), inquiry.customer],
    [translate(locale, "freight.origin"), inquiry.origin],
    [translate(locale, "freight.destination"), inquiry.destination],
    [
      translate(locale, "freight.mode"),
      freightModeLabel(translate(locale, `freight.mode.${inquiry.mode}`), inquiry),
    ],
    [translate(locale, "freight.incoterm"), inquiry.incoterm],
    [translate(locale, "freight.validUntil"), revision.validUntil],
    [translate(locale, "freight.currency"), inquiry.currency],
    ...freightCargoFields.flatMap((key) => {
      const value = inquiry[key];
      return value ? [[translate(locale, `freight.${key}`), value]] : [];
    }),
    ...(inquiry.deliveryAddress
      ? [
          [
            translate(locale, "freight.deliveryAddress"),
            inquiry.deliveryAddress,
          ],
        ]
      : []),
  ];
  return {
    title,
    reference,
    facts,
    rows,
    total: rows.reduce((sum, line) => sum + line.cents, 0),
    currency: inquiry.currency,
    headers: [
      translate(locale, "freight.columnItem"),
      translate(locale, "freight.columnAmount"),
      translate(locale, "freight.columnNote"),
    ],
    totalLabel: translate(locale, "freight.total"),
  };
}
type FreightDocument = ReturnType<typeof freightDocument>;

export async function freightQuoteExcel(data: FreightDocument) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "DIAM";
  workbook.title = data.title;
  const sheet = workbook.addWorksheet(data.title, {
    views: [{ showGridLines: false }],
  });
  sheet.columns = [{ width: 44 }, { width: 18 }, { width: 44 }];
  const title = sheet.addRow([data.title]);
  title.height = 34;
  title.getCell(1).font = { size: 17, bold: true, color: { argb: "FF173D55" } };
  for (const [label, value] of data.facts) {
    const row = sheet.addRow([label, value]);
    sheet.mergeCells(row.number, 2, row.number, 3);
    row.getCell(2).alignment = { vertical: "middle", wrapText: true };
    row.height = Math.max(18, Math.ceil(value.length / 34) * 16);
  }
  sheet.addRow([]);
  const table = sheet.addRow(data.headers);
  table.height = 24;
  table.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF173D55" },
    };
    cell.font = { color: { argb: "FFFFFFFF" }, bold: true };
    cell.alignment = { vertical: "middle" };
  });
  const numberFormat = '"' + data.currency + '" #,##0.00';
  for (const [index, item] of data.rows.entries()) {
    const row = sheet.addRow([item.label, item.cents / 100, item.note]);
    row.getCell(2).numFmt = numberFormat;
    row.getCell(1).alignment = { vertical: "middle", wrapText: true };
    row.getCell(2).alignment = { vertical: "middle" };
    row.getCell(3).alignment = { vertical: "middle", wrapText: true };
    row.height = Math.max(
      20,
      Math.ceil(Math.max(item.label.length, item.note.length) / 22) * 16,
    );
    if (index % 2 === 0)
      row.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF0F5F8" },
        };
      });
  }
  const total = sheet.addRow([data.totalLabel, data.total / 100]);
  total.font = { bold: true };
  total.getCell(2).numFmt = numberFormat;
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

type FontRange = { file: string; ranges: [number, number][] };
const fontRoot = path.join(
  process.cwd(),
  "node_modules",
  "@fontsource",
  "noto-sans-sc",
);
let manifest: Promise<FontRange[]> | undefined;

function getFontRanges() {
  return (manifest ??= readFile(path.join(fontRoot, "400.css"), "utf8").then(
    (css) =>
      [
        ...css.matchAll(
          /url\(\.\/files\/([^)]*\.woff)\)[^;]*;\s*unicode-range:\s*([^;]+);/g,
        ),
      ].map(([, file, ranges]) => ({
        file,
        ranges: ranges.split(",").map((entry) => {
          const [first, last] = entry
            .trim()
            .slice(2)
            .split("-")
            .map((number) => Number.parseInt(number, 16));
          return [first, last ?? first];
        }),
      })),
  ));
}

async function pdfText(pdf: PDFDocument, data: FreightDocument) {
  const ranges = await getFontRanges();
  const latin =
    ranges.find(({ file }) => file.includes("-latin-")) ?? ranges.at(-1);
  if (!latin) throw new Error("Freight PDF font manifest is empty");
  const characters = new Map<string, FontRange>();
  const allText = [
    data.title,
    data.reference,
    ...data.headers,
    data.totalLabel,
    ...data.facts.flat(),
    ...data.rows.flatMap((row) => [row.label, row.note]),
    freightMoney(data.total, data.currency),
    "0123456789 / [] U+?ABCDEF",
  ].join("");
  const needed = new Map<string, FontRange>([[latin.file, latin]]);
  for (const char of new Set(allText)) {
    const point = char.codePointAt(0)!;
    const face = ranges.find(({ ranges: intervals }) =>
      intervals.some(([first, last]) => point >= first && point <= last),
    );
    if (face) {
      characters.set(char, face);
      needed.set(face.file, face);
    }
  }
  pdf.registerFontkit(fontkit);
  const embedded = new Map(
    await Promise.all(
      [...needed.keys()].map(
        async (file) =>
          [
            file,
            await pdf.embedFont(
              await readFile(path.join(fontRoot, "files", file)),
              { subset: true },
            ),
          ] as const,
      ),
    ),
  );
  const base = embedded.get(latin.file)!;

  function glyph(character: string): { text: string; font: PDFFont } {
    const face = characters.get(character);
    if (face) return { text: character, font: embedded.get(face.file)! };
    return {
      text: "[U+" + character.codePointAt(0)!.toString(16).toUpperCase() + "]",
      font: base,
    };
  }
  function width(text: string, size: number) {
    return [...text].reduce((sum, char) => {
      const code = glyph(char);
      return sum + code.font.widthOfTextAtSize(code.text, size);
    }, 0);
  }
  function wrap(text: string, size: number, limit: number) {
    const lines: string[] = [];
    let line = "",
      used = 0;
    for (const char of text) {
      const next = width(char, size);
      if (line && used + next > limit) {
        lines.push(line);
        line = "";
        used = 0;
      }
      line += char;
      used += next;
    }
    lines.push(line);
    return lines;
  }
  function draw(
    page: PDFPage,
    text: string,
    x: number,
    y: number,
    size: number,
    color = ink,
  ) {
    const runs: { text: string; font: PDFFont }[] = [];
    for (const char of text) {
      const next = glyph(char);
      const run = runs.at(-1);
      if (run?.font === next.font) run.text += next.text;
      else runs.push(next);
    }
    for (const run of runs) {
      page.drawText(run.text, { x, y, size, font: run.font, color });
      x += run.font.widthOfTextAtSize(run.text, size);
    }
  }
  return { draw, wrap, width };
}

const ink = rgb(0.09, 0.2, 0.28);
const muted = rgb(0.28, 0.37, 0.43);
const navy = rgb(0.09, 0.24, 0.33);
const pale = rgb(0.93, 0.96, 0.98);
const white = rgb(1, 1, 1);

export async function freightQuotePdf(data: FreightDocument) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(data.title);
  pdf.setAuthor("DIAM");
  const text = await pdfText(pdf, data);
  const logo = await pdf.embedPng(
    await readFile(path.join(process.cwd(), "public", "diam-logo-black.png")),
  );
  let page!: PDFPage;
  let y = 0;

  function pageHeading(continuation = false) {
    page = pdf.addPage([595.28, 841.89]);
    const mark = logo.scaleToFit(80, 26);
    page.drawImage(logo, {
      x: 38,
      y: 795,
      width: mark.width,
      height: mark.height,
    });
    text.draw(
      page,
      data.reference,
      557 - text.width(data.reference, 10),
      802,
      10,
      muted,
    );
    text.draw(page, data.title, 38, 753, 24);
    y = 720;
    if (continuation) tableHead();
  }
  function tableHead() {
    page.drawRectangle({
      x: 38,
      y: y - 20,
      width: 519,
      height: 25,
      color: navy,
    });
    text.draw(page, data.headers[0], 48, y - 11, 10, white);
    text.draw(page, data.headers[1], 269, y - 11, 10, white);
    text.draw(page, data.headers[2], 375, y - 11, 10, white);
    y -= 25;
  }

  pageHeading();
  for (let i = 0; i < data.facts.length; i += 2) {
    const pair = data.facts
      .slice(i, i + 2)
      .map(([label, value]) => ({ label, lines: text.wrap(value, 11, 245) }));
    pair.forEach(({ label, lines }, index) => {
      const x = 38 + index * 265;
      text.draw(page, label, x, y, 9, muted);
      lines.forEach((line, row) =>
        text.draw(page, line, x, y - 15 - row * 13, 11),
      );
    });
    y -= 24 + Math.max(...pair.map(({ lines }) => lines.length)) * 13;
  }
  tableHead();
  for (const [index, row] of data.rows.entries()) {
    const label = text.wrap(row.label, 10, 188);
    const note = text.wrap(row.note, 9, 170);
    const height = Math.max(label.length, note.length) * 13 + 12;
    if (y - height < 55) pageHeading(true);
    if (index % 2 === 0)
      page.drawRectangle({
        x: 38,
        y: y - height,
        width: 519,
        height,
        color: pale,
      });
    label.forEach((line, i) => text.draw(page, line, 48, y - 15 - i * 13, 10));
    note.forEach((line, i) =>
      text.draw(page, line, 375, y - 15 - i * 13, 9, muted),
    );
    const amount = freightMoney(row.cents, data.currency);
    text.draw(page, amount, 360 - text.width(amount, 9), y - 15, 9);
    y -= height;
  }
  if (y - 42 < 38) pageHeading();
  page.drawRectangle({ x: 38, y: y - 42, width: 519, height: 35, color: navy });
  text.draw(page, data.totalLabel, 48, y - 30, 13, white);
  const total = freightMoney(data.total, data.currency);
  text.draw(page, total, 545 - text.width(total, 14), y - 30, 14, white);
  return pdf.save();
}

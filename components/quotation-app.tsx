"use client";

import { useContext, useMemo, useRef, useState } from "react";
import { ExportAccess } from "./export-access";
import { Download, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";
import { quotationParts, type PartClassification, type PartClassifications } from "@/lib/quotation-parts";
import { quoteAmounts, quotePriceFactor, readCostSheets, type CostInputs, type CostSheet, type CostSheetEdits, type QuoteLine } from "@/lib/quotation-workbook";
import { createEmptyCostSheet } from "@/lib/quotation-template";
import { QuotationCostEditor } from "./quotation-cost-editor";
import styles from "./quotation.module.css";
import commercial from "./commercial.module.css";

const columns = ["item", "description", "picture", "size", "quantity", "cost", "unit", "amount"] as const;
const quoteColumns = [...columns.slice(0, 6), "priceFactor", "unit", "amount"] as const;
const currencies = ["EUR", "SGD", "USD", "CNY", "HKD"] as const;
type Currency = (typeof currencies)[number];
type QuoteResult = { line: QuoteLine; cost?: number; unit?: number | null; cents?: number | null; error?: string };
const emptyStandards: CostInputs = {};
const emptyClassifications: PartClassifications = {};
const blank = (id: number, sheet: string): QuoteLine => ({
  id, sheet, source: "D69", costUnits: "1", item: "", description: "", picture: null, size: "", quantity: "", inputs: {},
});

async function readPicture(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL("image/jpeg", 0.86), width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

export default function QuotationApp() {
  const { tr, locale } = useI18n();
  const canExport = useContext(ExportAccess);
  const nextId = useRef(2);
  const [sheets, setSheets] = useState<CostSheet[]>(() => [createEmptyCostSheet()]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<"quote" | "parts" | null>(null);
  const [notice, setNotice] = useState<MessageKey>();
  const [lines, setLines] = useState<QuoteLine[]>(() => [blank(1, "Cost")]);
  const [activeId, setActiveId] = useState<number>(1);
  const [edits, setEdits] = useState<CostSheetEdits>(() => new Map());
  const [classifications, setClassifications] = useState<ReadonlyMap<string | number, PartClassifications>>(() => new Map());
  const [markup, setMarkup] = useState("");
  const [currency, setCurrency] = useState<Currency>("EUR");
  const [exchange, setExchange] = useState("");
  const editor = useRef<HTMLDivElement>(null);

  const sheetByName = useMemo(() => new Map(sheets.map((sheet) => [sheet.name, sheet])), [sheets]);
  const active = lines.find((line) => line.id === activeId);
  const activeSheet = active ? sheetByName.get(active.sheet) : undefined;
  const activeEdit = active ? edits.get(active.sheet) : undefined;
  const activeClassificationKey = activeSheet?.template ? activeId : active?.sheet;
  const fx = currency === "EUR" ? "1" : exchange;
  const results = useMemo<QuoteResult[]>(() => lines.map((line) => {
    const sheet = sheetByName.get(line.sheet);
    if (!sheet) return { line, error: "costSheet" };
    const edit = edits.get(line.sheet);
    try {
      return { line, ...quoteAmounts(sheet, { ...line, inputs: edit?.inputs ?? line.inputs }, markup, fx, edit?.standards, edits) };
    } catch (error) {
      return { line, error: (error as Error).message };
    }
  }), [lines, sheetByName, markup, fx, edits]);
  const complete = results.flatMap((row) =>
    row.line.item.trim() && row.cost !== undefined && row.unit != null && row.cents != null
      ? [{ line: row.line, cost: row.cost, unit: row.unit, cents: row.cents }]
      : [],
  );
  const sum = complete.reduce((total, row) => total + row.cents, 0);
  const total = complete.length > 0 && complete.length === lines.length && Number.isSafeInteger(sum) ? sum / 100 : null;
  const money = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" });
  const price = (value: number | null | undefined) => value == null ? "—" : money.format(value);
  const defaultFactor = quotePriceFactor({}, markup);

  function updateLine(id: number, patch: Partial<QuoteLine>) {
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  }

  function updateSheet(name: string, patch: { inputs?: CostInputs; standards?: CostInputs }) {
    setEdits((previous) => new Map(previous).set(name, { ...previous.get(name), ...patch }));
  }

  function updateClassification(column: string, value: PartClassification | undefined) {
    if (activeClassificationKey === undefined) return;
    setClassifications((previous) => {
      const forSheet = { ...previous.get(activeClassificationKey) };
      if (value) forSheet[column] = value;
      else delete forSheet[column];
      return new Map(previous).set(activeClassificationKey, forSheet);
    });
  }

  async function loadWorkbook(file: File) {
    setBusy(true);
    setNotice(undefined);
    try {
      const [{ read }, bytes] = await Promise.all([import("xlsx"), file.arrayBuffer()]);
      const found = readCostSheets(read(bytes, { cellFormula: true, cellHTML: false, cellText: false }));
      if (!found.length) {
        setNotice("quote.noSheets");
        return;
      }
      setSheets(found);
      setFileName(file.name);
      setEdits(new Map());
      setClassifications(new Map());
      const first = blank(nextId.current++, found[0].name);
      setLines([first]);
      setActiveId(first.id);
    } catch {
      setNotice("quote.badWorkbook");
    } finally {
      setBusy(false);
    }
  }

  function addLine() {
    const line = blank(nextId.current++, active?.sheet ?? sheets[0].name);
    setLines((current) => [...current, line]);
    setActiveId(line.id);
  }

  async function attachPicture(id: number, file: File) {
    try {
      const picture = await readPicture(file);
      updateLine(id, { picture });
      setNotice(undefined);
    } catch {
      setNotice("quote.badPicture");
    }
  }

  async function download(kind: "quote" | "parts") {
    if (!canExport || (kind === "quote" && total === null)) return;
    setExporting(kind);
    setNotice(undefined);
    try {
      const { buildQuotationPartsWorkbook, buildQuotationWorkbook } = await import("@/lib/quotation-export");
      let bytes;
      if (kind === "parts") {
        const rows = lines.map((line) => {
          const sheet = sheetByName.get(line.sheet);
          const edit = edits.get(line.sheet);
          const labels = classifications.get(sheet?.template ? line.id : line.sheet) ?? emptyClassifications;
          const parts = sheet ? quotationParts(sheet, edit?.inputs ?? line.inputs, edit?.standards, edits, labels) : [];
          return { line, parts };
        });
        if (!rows.some(({ parts }) => parts.length)) {
          setNotice("quote.noPartsToExport");
          return;
        }
        bytes = await buildQuotationPartsWorkbook(rows, {
          title: tr("quote.partsReport"),
          headers: [
            tr("quote.lineNumber"), tr("quote.item"), tr("quote.sheet"), tr("quote.partColumn"),
            tr("quote.field.partName"), tr("quote.categoryCode"), tr("quote.partCategory"),
            tr("quote.partDetailCode"), tr("quote.partDetailLabel"), tr("quote.field.partQuantity"),
            tr("quote.partSourceSubtotal"),
          ],
          unclassified: tr("quote.partUnclassified"),
          categoryLabel: (category) => tr(`quote.category.${category}`),
          detailLabel: (detail) => tr(`quote.partDetail.${detail}`),
        });
      } else {
        bytes = await buildQuotationWorkbook(complete, {
          title: tr("quote.title"),
          headers: columns.map((key) => tr(`quote.${key}`)),
          markup: defaultFactor === null ? null : Number(markup),
          markupLabel: tr("quote.markup"),
          currency,
          totalLabel: tr("quote.total"),
          additionalChargeLabel: tr("quote.additionalCharge"),
          remarkLabel: tr("quote.remark"),
          priceFactorLabel: tr("quote.priceFactor"),
        });
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = kind === "parts" ? "DIAM-quotation-parts.xlsx" : "DIAM-quotation.xlsx";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice("quote.exportError");
    } finally {
      setExporting(null);
    }
  }

  const errors: Record<string, MessageKey> = {
    costSheet: "quote.badCostSheet",
    costSource: "quote.badCostSource",
    costUnits: "quote.badCostUnits",
    exchange: "quote.badExchange",
    additionalCharge: "quote.badAdditionalCharge",
    costParts: "quote.missingParts",
  };

  return (
    <div className={styles.workspace}>
      <header className={commercial.header}>
        <div>
          <h1>{tr("quote.title")}</h1>
          <p>{tr("quote.intro")}</p>
        </div>
        <input id="quotation-workbook-file" className={styles.hiddenImport} type="file" accept=".xlsx,.xlsm" disabled={busy} aria-label={tr("quote.importExcel")} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void loadWorkbook(file);
          }} />
        {busy && <span role="status">{tr("quote.reading")}</span>}
      </header>
      {notice && <p className={styles.error} role="alert">{tr(notice)}</p>}
        <>
          <section className={styles.panel} aria-labelledby="quote-lines">
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="quote-lines">{tr("quote.lines")}</h2>
                <p className={styles.fileName} title={fileName}>{fileName ? `${fileName} · ${tr("quote.sheetCount", { count: sheets.length })}` : tr("quote.blankTemplate")}</p>
              </div>
              <div className={styles.costControls}>
                <label>{tr("quote.markup")}
                  <input type="number" step="any" min="0" value={markup} onChange={(event) => setMarkup(event.target.value)} />
                </label>
                <label>{tr("quote.currency")}
                  <select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
                    {currencies.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                {currency !== "EUR" && <label>{tr("quote.exchange", { currency })}
                  <input type="number" step="any" min="0" value={exchange} onChange={(event) => setExchange(event.target.value)} />
                </label>}
              </div>
            </div>
            <p className={styles.note} id="quote-price-factor-hint">{tr("quote.priceFactorHint")}</p>
            <div className={styles.scroll} role="region" tabIndex={0} aria-label={tr("quote.lines")}>
              <table className={styles.quoteTable}>
                <thead><tr>{quoteColumns.map((key) => <th scope="col" key={key}>{key === "cost" ? tr("quote.convertedCost", { currency }) : tr(`quote.${key}`)}</th>)}<th scope="col">{tr("quote.sheet")}</th><th scope="col">{tr("quote.actions")}</th></tr></thead>
                <tbody>
                  {results.map((row, index) => {
                    const { line } = row;
                    const label = (key: MessageKey) => `${index + 1} · ${tr(key)}`;
                    const invalidFactor = Boolean(line.priceFactor?.trim()) && quotePriceFactor(line, markup) === null;
                    return (
                      <tr key={line.id} data-active={line.id === activeId}>
                        <td><input value={line.item} aria-label={label("quote.item")} onChange={(event) => updateLine(line.id, { item: event.target.value })} /></td>
                        <td><textarea value={line.description} aria-label={label("quote.description")} onChange={(event) => updateLine(line.id, { description: event.target.value })} /></td>
                        <td>
                          <label className={styles.picture}>
                            {line.picture ? <img src={line.picture.data} alt={line.item || tr("quote.picture")} /> : <span>{tr("quote.attach")}</span>}
                            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={label("quote.picture")} onChange={(event) => {
                              const file = event.currentTarget.files?.[0];
                              event.currentTarget.value = "";
                              if (file) void attachPicture(line.id, file);
                            }} />
                          </label>
                          {line.picture && <button type="button" className={styles.textButton} onClick={() => updateLine(line.id, { picture: null })}>{tr("quote.removePic")}</button>}
                        </td>
                        <td><input value={line.size} aria-label={label("quote.size")} onChange={(event) => updateLine(line.id, { size: event.target.value })} /></td>
                        <td><input className={styles.quantity} type="number" min="1" step="1" value={line.quantity} aria-label={label("quote.quantity")} onChange={(event) => updateLine(line.id, { quantity: event.target.value })} /></td>
                        <td className={styles.money}>
                          {price(row.cost)}
                          {row.error && (row.line.item || row.error !== "costParts") && <span className={styles.cellError}>{errors[row.error] ? tr(errors[row.error]) : row.error.endsWith(" standardRequired") ? tr("quote.missingStandard", { address: row.error.split(" ")[0] }) : row.error}</span>}
                        </td>
                        <td>
                          <input
                            className={styles.priceFactor} type="number" step="any"
                            value={line.priceFactor ?? ""}
                            placeholder={defaultFactor === null ? undefined : String(defaultFactor)}
                            aria-label={label("quote.priceFactor")}
                            aria-describedby="quote-price-factor-hint"
                            aria-invalid={invalidFactor || undefined}
                            onChange={(event) => updateLine(line.id, { priceFactor: event.target.value })}
                          />
                          {invalidFactor && <span className={styles.cellError}>{tr("quote.badPriceFactor")}</span>}
                        </td>
                        <td className={styles.money}>{price(row.unit)}</td>
                        <td className={styles.money}>{price(row.cents == null ? null : row.cents / 100)}</td>
                        <td><select value={line.sheet} aria-label={label("quote.sheet")} onChange={(event) => updateLine(line.id, { sheet: event.target.value, inputs: {}, source: "D69", costUnits: "1" })}>
                          {sheets.map((sheet) => <option key={sheet.name} value={sheet.name}>{sheet.name}</option>)}
                        </select></td>
                        <td>
                          <div className={styles.rowActions}>
                            <button type="button" className={styles.textButton} aria-pressed={activeId === line.id} onClick={() => {
                              setActiveId(line.id);
                              editor.current?.scrollIntoView({ block: "start" });
                            }}>{tr("quote.editCost")}</button>
                            <button type="button" className={styles.textButton} aria-label={label("quote.removeLine")} onClick={() => {
                              const remaining = lines.filter((other) => other.id !== line.id);
                              setLines(remaining);
                              if (activeId === line.id) setActiveId(remaining[0]?.id ?? 0);
                            }}><Trash2 size={15} aria-hidden="true" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className={styles.footer}>
              <button type="button" className="apac-button" onClick={addLine}><Plus size={15} />{tr("quote.addLine")}</button>
              <div className={styles.totals}>
                <div aria-live="polite" className={styles.total}>
                  <span>{tr("quote.total")}</span><strong>{price(total)}</strong>
                  {total === null && <small>{tr("quote.pending")}</small>}
                </div>
                {canExport && (
                  <>
                    <button type="button" className="apac-button" disabled={exporting !== null} onClick={() => void download("parts")}>
                      <Download size={15} />{tr(exporting === "parts" ? "quote.exporting" : "quote.exportParts")}
                    </button>
                    <button type="button" className="apac-button primary" disabled={total === null || exporting !== null} onClick={() => void download("quote")}>
                      <Download size={15} />{tr(exporting === "quote" ? "quote.exporting" : "quote.export")}
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
          <div ref={editor} className={styles.editor}>
            {active && activeSheet && <QuotationCostEditor
              key={active.id + ":" + active.sheet}
              sheet={activeSheet}
              line={activeEdit?.inputs ? { ...active, inputs: activeEdit.inputs } : active}
              update={({ inputs, ...patch }) => {
                if (inputs && !activeSheet.template) updateSheet(active.sheet, { inputs });
                else updateLine(active.id, inputs ? { ...patch, inputs } : patch);
              }}
              standards={activeEdit?.standards ?? emptyStandards}
              updateStandards={(values) => updateSheet(active.sheet, { standards: values })}
              edits={edits}
              classifications={activeClassificationKey === undefined ? emptyClassifications : classifications.get(activeClassificationKey) ?? emptyClassifications}
              updateClassification={updateClassification}
              currency={currency}
              exchange={fx}
              markup={markup}
            />}
          </div>
        </>
    </div>
  );
}

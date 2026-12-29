"use client";

import { useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Plus, RotateCcw } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";
import {
  quotationPartCategories,
  quotationPartDetails,
  resolvePartClassification,
  type PartClassification,
  type PartClassifications,
  categoryLabel, isBuiltinCategory,
  type CategoryRule, type PartCategoryCode,
  type QuotationPartDetail,
} from "@/lib/quotation-parts";
import {
  calculateCosts, normalizeCostReference,
  costSheetLayout,
  processStandardAddresses,
  quoteAmounts,
  quoteCostBasis,
  type CostInputs,
  type CostSheet,
  type CostSheetEdits,
  type QuoteLine,
} from "@/lib/quotation-workbook";
import styles from "./quotation.module.css";

const partInputRows = new Set([
  7, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 23, 26, 29, 32, 33, 34, 38, 39,
  40, 41, 45, 46, 47, 48, 49, 50, 51, 53, 54, 58,
]);
const summaryInputs = new Set([
  "C2",
  "I2",
  "S4",
  "T4",
  "S6",
  "T7",
  "C63",
  "C64",
  "C65",
  "C66",
  "C67",
  "C68",
  "Q66",
  "R66",
  "S66",
  "Q67",
  "R67",
  "S67",
  "S69",
  "S70",
]);
const textInputs = new Set(["C2", "I2", "S6", "T7"]);
const fieldLabels: Record<number, MessageKey> = {
  7: "quote.field.partName",
  10: "quote.field.partQuantity",
  11: "quote.field.material",
  12: "quote.field.materialRate",
  13: "quote.field.weight",
  14: "quote.field.power",
  15: "quote.field.injectionRate",
  16: "quote.field.cavities",
  17: "quote.field.output",
  19: "quote.field.materialCost",
  20: "quote.field.injectionLabor",
  21: "quote.field.injectionCost",
  23: "quote.field.purchaseUnit",
  24: "quote.field.purchaseCost",
  26: "quote.field.subcontractUnit",
  27: "quote.field.subcontractCost",
  29: "quote.field.internalUnit",
  30: "quote.field.internalCost",
  32: "quote.field.cnc",
  33: "quote.field.polishing",
  34: "quote.field.manual",
  36: "quote.field.machiningCost",
  38: "quote.field.specialDecoration",
  39: "quote.field.passes",
  40: "quote.field.normalDecoration",
  41: "quote.field.passes",
  43: "quote.field.decorationCost",
  45: "quote.field.painting",
  46: "quote.field.folding",
  47: "quote.field.drilling",
  48: "quote.field.riveting",
  49: "quote.field.assembly",
  50: "quote.field.machineAssembly",
  51: "quote.field.visual",
  52: "quote.field.otherProcess",
  53: "quote.field.cleaning",
  54: "quote.field.packaging",
  56: "quote.field.laborCost",
  58: "quote.field.tooling",
  60: "quote.field.partTotal",
};
const fieldGroups: { label: MessageKey; rows: number[] }[] = [
  { label: "quote.group.material", rows: [12, 13, 14, 15, 16, 17, 19, 20, 21] },
  {
    label: "quote.group.machining",
    rows: [32, 33, 34, 36, 38, 39, 40, 41, 43],
  },
  {
    label: "quote.group.assembly",
    rows: [45, 46, 47, 48, 49, 50, 51, 53, 54, 56],
  },
  { label: "quote.group.subcontract", rows: [26, 27, 29, 30, 58] },
];
const overheadFields: [string, MessageKey][] = [
  ["T4", "quote.field.materialExchange"],
  ["S6", "quote.field.priceType"],
  ["C2", "quote.field.customer"],
  ["I2", "quote.field.project"],
  ["S4", "quote.field.productionQuantity"],
  ["Q66", "quote.field.cartonLength"],
  ["R66", "quote.field.cartonWidth"],
  ["S66", "quote.field.cartonHeight"],
  ["Q67", "quote.field.palletLength"],
  ["R67", "quote.field.palletWidth"],
  ["S67", "quote.field.palletHeight"],
  ["S69", "quote.field.truckCost"],
  ["S70", "quote.field.palletsPerTruck"],
];
const costCategories: MessageKey[] = [
  "quote.field.laborCost",
  "quote.field.materialCost",
  "quote.field.purchaseCost",
  "quote.field.subcontractCost",
  "quote.field.internalCost",
  "quote.field.transport",
];
const minutesRows = new Set([32, 33, 34, 45, 46, 47, 48, 49, 50, 51, 53, 54]);

export function QuotationCostEditor({
  sheet,
  line,
  update,
  standards,
  updateStandards,
  edits,
  classifications, rules, manageCategories,
  updateClassification,
  currency,
  exchange,
  markup,
  combined,
}: {
  sheet: CostSheet;
  line: QuoteLine;
  update: (patch: Partial<QuoteLine>) => void;
  standards: CostInputs;
  updateStandards: (standards: CostInputs) => void;
  edits: CostSheetEdits;
  classifications: PartClassifications;
  rules: CategoryRule[];
  manageCategories?: () => void;
  updateClassification: (column: string, value: PartClassification | null | undefined) => void;
  currency: string;
  exchange: string;
  markup: string;
  combined?: { cost?: number; unit?: number | null };
}) {
  const { tr, locale } = useI18n();
  const [view, setView] = useState<"form" | "sheet">("form");
  const [picking, setPicking] = useState(false);
  const [selectedColumn, setSelectedColumn] = useState<string>();
  const { columns, partColumns, summaryColumn } = useMemo(() => costSheetLayout(sheet), [sheet]);
  const partColumnSet = new Set(partColumns);
  function summaryAddress(address: string) {
    return address.replace(/^[Q-T](?=\d)/, summaryColumn);
  }
  const summaryCells = new Set([...summaryInputs].map(summaryAddress));
  const textCells = new Set([...textInputs].map(summaryAddress));
  const calc = useMemo(
    () => calculateCosts(sheet, line.inputs, standards, Date.now(), edits),
    [sheet, line.inputs, standards, edits],
  );
  const formatter = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }),
    [locale],
  );
  const money = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        currencyDisplay: "code",
      }),
    [currency, locale],
  );
  const euro = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "EUR",
        currencyDisplay: "code",
      }),
    [locale],
  );
  const rates = processStandardAddresses(sheet);
  const rows = Array.from({ length: 70 }, (_, index) => index + 1).filter(
    (row) =>
      columns.some(
        (column) =>
          sheet.cells[column + row] || summaryCells.has(column + row),
      ),
  );
  const usedColumns = partColumns.filter((column) =>
    classifications[column] || [...partInputRows].some((row) => {
      const current =
        line.inputs[column + row] ?? sheet.cells[column + row]?.value;
      return (
        current !== undefined &&
        current !== null &&
        String(current) !== "" &&
        String(current) !== "0"
      );
    }),
  );
  const activeColumn = selectedColumn ?? usedColumns[0] ?? "C";
  const classificationFor = (column: string) =>
    resolvePartClassification(classifications[column], readValue(column + "7"), readValue(column + "11"), rules);
  const classification = classificationFor(activeColumn);
  const categories = new Set<PartCategoryCode>(quotationPartCategories);
  for (const rule of rules) if (!isBuiltinCategory(rule.category)) categories.add(rule.category);
  if (classification) categories.add(classification.category);
  const detailOptions = classification && quotationPartDetails[classification.category];
  const missingCategories = usedColumns.filter((column) => !classificationFor(column));
  const nextUnclassified = missingCategories.find((column) =>
    partColumns.indexOf(column) > partColumns.indexOf(activeColumn),
  ) ?? missingCategories[0];
  const firstEmptyColumn = partColumns.find(
    (column) => !usedColumns.includes(column),
  );
  let basis: ReturnType<typeof quoteCostBasis> | undefined;
  let price: number | null = null;
  let calculationError = "";
  try {
    basis = quoteCostBasis(sheet, line, exchange, standards, edits);
    if (!combined) price = quoteAmounts(sheet, line, markup, exchange, standards, edits).unit;
  } catch (error) {
    const key = (error as Error).message;
    const errors: Record<string, MessageKey> = {
      costSource: "quote.badCostSource",
      costUnits: "quote.badCostUnits",
      usage: "quote.badUsage",
      coefficient: "quote.badCoefficient",
      exchange: "quote.badExchange",
      additionalCharge: "quote.badAdditionalCharge",
      costParts: "quote.missingParts",
    };
    calculationError = errors[key]
      ? tr(errors[key])
      : key.endsWith(" standardRequired")
        ? tr("quote.missingStandard", { address: key.split(" ")[0] })
        : key;
  }
  const shownCost = combined ? combined.cost : basis?.cost;
  const shownPrice = combined ? combined.unit : price;
  function readValue(address: string) {
    try {
      return calc.value(address);
    } catch {
      return null;
    }
  }
  function numberText(address: string) {
    const value = readValue(address);
    return typeof value === "number" ? euro.format(value) : "—";
  }
  function selectCost(address: string) {
    update({ source: address });
    setPicking(false);
  }
  function renderPicker(column: string, row: number) {
    const address = column + row;
    const value = readValue(address);
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
      return <span>{value == null ? "" : String(value)}</span>;
    return (
      <button type="button" className={styles.pickCell}
        aria-label={tr("quote.linkCell", { address })} aria-pressed={line.source === address}
        onClick={() => selectCost(address)}>
        {formatter.format(value)}
      </button>
    );
  }
  function renderCell(column: string, row: number) {
    const address = column + row;
    const cell = sheet.cells[address];
    const label = `${sheet.name}!${address} · ${sheet.cells["A" + row]?.value ?? ""}`;
    if (cell?.formula || rates.includes(address)) {
      try {
        const result = calc.value(address);
        const text =
          address === "A4" && typeof result === "number"
            ? new Date((result - 25569) * 86400000).toLocaleString(locale)
            : typeof result === "number"
              ? formatter.format(result)
              : result == null
                ? ""
                : String(result);
        return (
          <output
            aria-label={label}
            title={cell?.formula ? `${address} =${cell.formula}` : address}
          >
            {text}
          </output>
        );
      } catch (error) {
        return (
          <output
            className={styles.cellError}
            aria-label={label}
            title={cell?.formula}
          >
            {(error as Error).message.endsWith(" standardRequired")
              ? tr("quote.missingStandard", { address: (error as Error).message.split(" ")[0] })
              : (error as Error).message}
          </output>
        );
      }
    }
    const partInput = partColumnSet.has(column) && partInputRows.has(row);
    const freeInput = (typeof cell?.value === "number" || cell?.error) && row !== 8;
    if (partInput || freeInput || summaryCells.has(address)) {
      const type =
        textCells.has(address) ||
        row === 7 ||
        row === 11 ||
        (typeof cell?.value === "string" &&
          !Number.isFinite(Number(cell.value)))
          ? "text"
          : "number";
      return (
        <input
          aria-label={label}
          title={address}
          data-cell={address}
          type={type}
          step={type === "number" ? "any" : undefined}
          value={line.inputs[address] ?? (cell?.error ? "" : cell?.value?.toString() ?? "")}
          onChange={(event) =>
            update({
              inputs: { ...line.inputs, [address]: event.target.value },
            })
          }
        />
      );
    }
    return cell?.value == null ? null : (
      <span title={String(cell.value)}>{String(cell.value)}</span>
    );
  }
  function field(address: string, label: MessageKey, time = false) {
    const [, column, row] = /^([A-Z]+)(\d+)$/.exec(address)!;
    const formula = sheet.cells[address]?.formula;
    return (
      <div
        className={styles.costField}
        key={address}
      >
        <div className={styles.fieldHeading}>
          <span>
            {tr(label)}
            {time && <small>{tr("quote.minutesPerPart")}</small>}
          </span>
          <code title={formula ? `=${formula}` : address}>
            {formula ? "ƒx " : ""}
            {address}
          </code>
        </div>
        {renderCell(column, Number(row))}
      </div>
    );
  }

  return (
    <section
      className={`${styles.panel} ${styles.costPanel}`}
      aria-labelledby="quote-cost-editor"
    >
      <div className={styles.sectionHeading}>
        <div>
          <p className={styles.costEyebrow}>
            {tr("quote.sheet")} {sheet.name}
          </p>
          <h2 id="quote-cost-editor">
            {tr("quote.costEditor", { item: line.item || sheet.name })}
          </h2>
        </div>
        <div
          className={styles.viewSwitch}
          role="group"
          aria-label={tr("quote.editorView")}
        >
          <button
            type="button"
            aria-pressed={view === "form"}
            onClick={() => { setPicking(false); setView("form"); }}
          >
            {tr("quote.formView")}
          </button>
          <button
            type="button"
            aria-pressed={view === "sheet"}
            onClick={() => setView("sheet")}
          >
            {tr("quote.sheetView")}
          </button>
        </div>
      </div>
      <div className={styles.priceBridge} aria-live="polite">
        <div>
          <span>{tr("quote.sourceCost")}</span>
          <strong data-cost-source>
            {basis ? euro.format(basis.sourceCost) : "—"}
          </strong>
          <small>
            {sheet.name}!{line.source}
          </small>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
        <div>
          <span>{tr(combined ? "quote.combinedCost" : "quote.convertedCost", { currency })}</span>
          <strong data-cost-converted>
            {shownCost === undefined ? "—" : money.format(shownCost)}
          </strong>
          <small>
            {combined ? tr("quote.combinedCostHint") : basis
              ? tr("quote.conversionStep", {
                  units: basis.costUnits,
                  usage: formatter.format(basis.usage),
                  factor: formatter.format(basis.coefficient),
                  rate: formatter.format(basis.exchange),
                })
              : tr("quote.completeCostSettings")}
          </small>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
        <div className={styles.quotedPrice}>
          <span>{tr("quote.unit")}</span>
          <strong data-cost-quoted>
            {shownPrice == null ? "—" : money.format(shownPrice)}
          </strong>
          <small>
            {line.priceFactor?.trim()
              ? tr("quote.priceFactorStep", { factor: line.priceFactor, extra: money.format(Number(line.additionalCharge) || 0) })
              : tr("quote.markupStep", { markup: markup || "—", extra: money.format(Number(line.additionalCharge) || 0) })}
          </small>
        </div>
      </div>
      {basis && (
        <p className={styles.conversionFormula}>
          EUR {formatter.format(basis.sourceCost)} ÷ {basis.costUnits} ×{" "}
          {formatter.format(basis.usage)} × {formatter.format(basis.coefficient)} ×{" "}
          {formatter.format(basis.exchange)} = {money.format(basis.cost)}
        </p>
      )}
      {calculationError && (
        <p className={styles.costValidation} role="status">
          {calculationError}
        </p>
      )}
      <div className={styles.costLayout}>
        <div className={styles.costEntry}>
          {view === "form" ? (
            <>
              <div className={styles.partsHeading}>
                <h3>{tr("quote.parts")}</h3>
                <label className={styles.partSelect}>
                  <span>{tr("quote.selectPart")}</span>
                  <select
                    value={activeColumn}
                    onChange={(event) => setSelectedColumn(event.target.value)}
                  >
                    {partColumns.map((column) => (
                      <option key={column} value={column}>
                        {column} ·{" "}
                        {String(
                          readValue(column + "7") || tr("quote.emptyPart"),
                        )}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div
                className={styles.partTabs}
                data-wide={usedColumns.length > 12}
                role="group"
                aria-label={tr("quote.selectPart")}
              >
                {usedColumns.map((column) => (
                  <button
                    type="button"
                    key={column}
                    aria-pressed={activeColumn === column}
                    onClick={() => setSelectedColumn(column)}
                  >
                    <code>{column}</code>
                    <span>
                      {String(readValue(column + "7") || tr("quote.emptyPart"))}
                    </span>
                  </button>
                ))}
                {firstEmptyColumn && (
                  <button
                    type="button"
                    onClick={() => setSelectedColumn(firstEmptyColumn)}
                  >
                    <Plus size={14} aria-hidden="true" />
                    {tr("quote.addPart")}
                  </button>
                )}
              </div>
              <div className={styles.linkPart}>
                <button className="apac-button" type="button" onClick={() => selectCost(activeColumn + "60")}>
                  {tr("quote.linkPart", { address: activeColumn + "60" })} · {numberText(activeColumn + "60")}
                </button>
                <button type="button" className={styles.textButton} onClick={() => { setView("sheet"); setPicking(true); }}>
                  {tr("quote.pickCost")}
                </button>
              </div>
              <div className={styles.primaryFields}>
                {[7, 10].map((row) =>
                  field(activeColumn + row, fieldLabels[row]),
                )}
                <label className={styles.costField}>
                  <span className={styles.fieldHeading}>{tr("quote.partCategory")}</span>
                  <select
                    aria-label={tr("quote.partCategory")}
                    value={classification?.category ?? ""}
                    onChange={(event) => {
                      const category = event.target.value as PartCategoryCode | "";
                      updateClassification(activeColumn, category ? { category } : null);
                    }}
                  >
                    <option value="">{tr("quote.partUnclassified")}</option>
                    {[...categories].map((category) => (
                      <option key={category} value={category}>{categoryLabel(category, tr)}</option>
                    ))}
                  </select>
                  {classification && classifications[activeColumn] === undefined && (
                    <small>{tr("quote.autoClassified")}</small>
                  )}
                </label>
                {manageCategories && <button type="button" className={styles.textButton} onClick={manageCategories}>{tr("quote.manageCategories")}</button>}
                {classifications[activeColumn] !== undefined && (
                  <button type="button" className={styles.textButton} onClick={() => updateClassification(activeColumn, undefined)}>
                    {tr("quote.restoreAutoCategory")}
                  </button>
                )}
                {classification && detailOptions && (
                  <label className={styles.costField}>
                    <span className={styles.fieldHeading}>
                      {tr(classification.category === "3d-printing" ? "quote.field.material" : "quote.partOrigin")}
                    </span>
                    <select
                      value={classification.detail ?? ""}
                      onChange={(event) => {
                        const detail = event.target.value as QuotationPartDetail | "";
                        updateClassification(activeColumn, { category: classification.category, detail: detail || undefined });
                      }}
                    >
                      <option value="">{tr("quote.partDetailEmpty")}</option>
                      {detailOptions.map((detail) => (
                        <option key={detail} value={detail}>{tr(`quote.partDetail.${detail}`)}</option>
                      ))}
                    </select>
                  </label>
                )}
                {nextUnclassified && nextUnclassified !== activeColumn && (
                  <button
                    type="button"
                    className={`${styles.textButton} ${styles.nextUnclassified}`}
                    onClick={() => setSelectedColumn(nextUnclassified)}
                  >
                    {tr("quote.nextUnclassified")}
                  </button>
                )}
                {[11, 23, 24, 60].map((row) =>
                  field(activeColumn + row, fieldLabels[row]),
                )}
              </div>
              <div className={styles.processGroups}>
                {fieldGroups.map((group) => (
                  <details key={group.label} className={styles.processGroup}>
                    <summary>
                      <span>{tr(group.label)}</span>
                      <ChevronDown size={16} aria-hidden="true" />
                    </summary>
                    <div className={styles.fieldGrid}>
                      {group.rows.map((row) =>
                        field(
                          activeColumn + row,
                          fieldLabels[row],
                          minutesRows.has(row),
                        ),
                      )}
                    </div>
                  </details>
                ))}
                <details className={styles.processGroup}>
                  <summary>
                    <span>{tr("quote.overhead")}</span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <div className={styles.fieldGrid}>
                    {overheadFields.map(([address, label]) =>
                      field(summaryAddress(address), label),
                    )}
                    {(
                      [
                        "quote.field.laborMarkup",
                        "quote.field.materialMarkup",
                        "quote.field.purchaseMarkup",
                        "quote.field.subcontractMarkup",
                        "quote.field.internalMarkup",
                        "quote.field.transportMarkup",
                      ] as MessageKey[]
                    ).map((label, index) => field("C" + (63 + index), label))}
                  </div>
                </details>
              </div>
            </>
          ) : (
            <>
              <div className={styles.linkPart}>
                <button type="button" className="apac-button" onClick={() => setPicking(!picking)} aria-pressed={picking}>
                  {tr(picking ? "quote.cancel" : "quote.pickCost")}
                </button>
                <p className={styles.note}>{tr(picking ? "quote.pickHint" : "quote.costEditorHint", { sheet: sheet.name })}</p>
              </div>
              <div
                className={styles.scroll}
                role="region"
                tabIndex={0}
                aria-label={tr("quote.grid")}
              >
                <table className={styles.grid} style={{ minWidth: 218 + (columns.length - 1) * 88 }}>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      {columns.map((column) => (
                        <th scope="col" key={column}>
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row}>
                        <th scope="row">{row}</th>
                        {columns.map((column) => (
                          <td
                            key={column}
                            data-linked={line.source.toUpperCase().replace(/\$/g, "") === column + row}
                            className={
                              sheet.cells[column + row]?.formula
                                ? styles.formula
                                : undefined
                            }
                          >
                            {picking ? renderPicker(column, row) : renderCell(column, row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <aside
          className={styles.costSidebar}
          aria-label={tr("quote.costSettings")}
        >
          <div className={styles.settingsCard}>
            <h3>{tr("quote.costSettings")}</h3>
            <div className={styles.settingFields}>
              <label>
                {tr("quote.costSource")}
                <input
                  value={line.source}
                  onBlur={() => update({ source: normalizeCostReference(line.source) })}
                  onChange={(event) => update({ source: event.target.value })}
                  placeholder="D69"
                />
              </label>
              <label>
                {tr("quote.costUnits")}
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={line.costUnits}
                  onChange={(event) =>
                    update({ costUnits: event.target.value })
                  }
                />
              </label>
              <label>
                {tr("quote.additionalCharge")}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={line.additionalCharge ?? ""}
                  onChange={(event) =>
                    update({ additionalCharge: event.target.value })
                  }
                />
                <small>{currency}</small>
              </label>
              <label>
                {tr("quote.quantityUnit")}
                <input
                  value={line.quantityUnit ?? ""}
                  onChange={(event) =>
                    update({ quantityUnit: event.target.value })
                  }
                />
              </label>
              <label className={styles.remarkField}>
                {tr("quote.remark")}
                <textarea
                  value={line.remark ?? ""}
                  onChange={(event) => update({ remark: event.target.value })}
                />
              </label>
            </div>
            <p className={styles.note}>{tr("quote.costSourceHint")}</p>
          </div>
          <div className={styles.settingsCard}>
            <h3>{tr("quote.costComposition")}</h3>
            <dl className={styles.costComposition}>
              {costCategories.map((label, index) => (
                <div key={label}>
                  <dt>
                    {tr(label)}
                    <code>E{63 + index}</code>
                  </dt>
                  <dd>{numberText("E" + (63 + index))}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.timeNote}>
              {tr("quote.totalWorkTime")}
              <strong>
                {formatter.format(Number(readValue("J67")) || 0)} min
              </strong>
            </p>
          </div>
        </aside>
      </div>
      {rates.length > 0 && (
        <section
          className={styles.standardSection}
          aria-labelledby="quote-standards"
        >
          <div className={styles.sectionHeading}>
            <div>
              <h3 id="quote-standards">{tr("quote.rates")}</h3>
              <p className={styles.note}>{tr(sheet.template ? "quote.blankRateHint" : "quote.rateHint")}</p>
            </div>
            <button
              type="button"
              className="apac-button"
              disabled={!Object.keys(standards).length}
              onClick={() => updateStandards({})}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {tr(sheet.template ? "quote.clearStandards" : "quote.resetRates")}
            </button>
          </div>
          <div className={styles.standardGrid}>
            {rates.map((address) => {
              const row = Number(address.slice(1));
              const value =
                standards[address] ?? readValue(address)?.toString() ?? "";
              return (
                <div className={styles.standardField} key={address}>
                  <label>
                    <span>
                      {fieldLabels[row]
                        ? tr(fieldLabels[row])
                        : tr("quote.rate")}
                      <code>{address}</code>
                    </span>
                    <input
                      data-standard={address}
                      type="number"
                      step="any"
                      min="0"
                      value={value}
                      title={sheet.cells[address].formula}
                      onChange={(event) =>
                        updateStandards({
                          ...standards,
                          [address]: event.target.value,
                        })
                      }
                    />
                  </label>
                  {standards[address] !== undefined && (
                    <button
                      type="button"
                      className={styles.restoreStandard}
                      aria-label={tr("quote.restoreStandard", { address })}
                      onClick={() => {
                        const restored = { ...standards };
                        delete restored[address];
                        updateStandards(restored);
                      }}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </section>
  );
}

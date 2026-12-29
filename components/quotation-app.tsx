"use client";
import { requestSignal } from "@/lib/request-signal";
import {useDraftGuard} from "./ux-controls";

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ExportAccess } from "./export-access";
import { Copy, Download, FolderOpen, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n";
import { quotationCurrencies, quotationIdentity, quotationWorkbookLimit, type QuotationCurrency, type QuotationDraft, type QuotationDraftState, type QuotationDraftSummary } from "@/lib/quotation-drafts";
import { priceFee, quotationTotal, type QuotationFee } from "@/lib/quotation-fees";
import { QuotationLibrary, VersionDialog } from "./quotation-library";
import { CoverPreview } from "./quotation-import";
import { coverLine, readCoverItems, selectTier, type CoverItem } from "@/lib/quotation-cover";
import { coverPictures } from "@/lib/quotation-pictures";
import { CategoryDialog, useCategoryRules } from "./quotation-categories";
import { QuotationFees } from "./quotation-fees";
import { categoryLabel, quotationLineParts, type PartClassification, type PartClassifications } from "@/lib/quotation-parts";
import {
  normalizeCostReference, quoteAmountsFromCost, quoteCostSources, quotePriceFactor, quoteSourceCosts, readCostSheets,
  type CostInputs, type CostSheet, type CostSheetEdits, type QuoteCostSource, type QuoteLine,
} from "@/lib/quotation-workbook";
import { createEmptyCostSheet } from "@/lib/quotation-template";
import { QuotationCostEditor } from "./quotation-cost-editor";
import styles from "./quotation.module.css";
import commercial from "./commercial.module.css";

const columns = ["item", "description", "picture", "size", "quantity", "cost", "unit", "amount"] as const;
const quoteColumns = [...columns.slice(0, 6), "priceFactor", "unit", "amount"] as const;
type QuoteResult = {
  line: QuoteLine; sources: ReturnType<typeof quoteSourceCosts>;
  cost?: number; unit?: number | null; cents?: number | null; error?: string;
};
const emptyStandards: CostInputs = {};
const emptyClassifications: PartClassifications = {};
const blank = (id: number, sheet: string): QuoteLine => ({
  id, sheet, source: "D69", costUnits: "1", item: "", description: "", picture: null, size: "", quantity: "", inputs: {},
});

const draftEndpoint = "/api/quotation/drafts";
function serializeDraft({ fileName, lines, edits, classifications, markup, currency, exchange, project, version, fees = [] }: QuotationDraftState) {
  return JSON.stringify({ fileName, lines, edits, classifications, markup, currency, exchange, project, version, fees });
}

async function workbookSheets(bytes: ArrayBuffer | Uint8Array) {
  const { read } = await import("xlsx");
  return readCostSheets(read(bytes, { cellFormula: true, cellHTML: false, cellText: false }));
}

type ImportPreview = { file: File; found: CostSheet[]; items: CoverItem[]; pictures: Map<CoverItem, Blob> };

async function readPicture(file: Blob) {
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
  const [preview, setPreview] = useState<ImportPreview>();
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<"quote" | "parts" | null>(null);
  const [notice, setNotice] = useState<MessageKey>();
  const [lines, setLines] = useState<QuoteLine[]>(() => [blank(1, "Cost")]);
  const [activeId, setActiveId] = useState<number>(1);
  const [activeSourceIndex, setActiveSourceIndex] = useState(0);
  const [edits, setEdits] = useState<CostSheetEdits>(() => new Map());
  const [classifications, setClassifications] = useState<ReadonlyMap<string | number, PartClassifications>>(() => new Map());
  const [markup, setMarkup] = useState("");
  const [currency, setCurrency] = useState<QuotationCurrency>("EUR");
  const [exchange, setExchange] = useState("");
  const [drafts, setDrafts] = useState<QuotationDraftSummary[]>([]);
  const [draft, setDraft] = useState<QuotationDraftSummary | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [project, setProject] = useState("");
  const [version, setVersion] = useState("A");
  const [fees, setFees] = useState<QuotationFee[]>([]);
  const { config, setConfig, failed, retry } = useCategoryRules();
  const rules = config?.rules ?? [];
  const [managing, setManaging] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const [draftAction, setDraftAction] = useState<"opening" | "saving" | null>("opening");
  const [draftWritable, setDraftWritable] = useState(true);
  const [saved, setSaved] = useState<{ title: string; state: string } | null>(null);
  const pendingWorkbook = useRef<File | null>(null);
  const draftId = useRef<string | null>(null);
  const editor = useRef<HTMLDivElement>(null);

  const state = useMemo<QuotationDraftState>(() => ({
    fileName, lines, edits: [...edits], classifications: [...classifications], markup, currency, exchange, project, version, fees,
  }), [fileName, lines, edits, classifications, markup, currency, exchange, project, version, fees]);
  const serialized = useMemo(() => serializeDraft(state), [state]);
  const pristine = useRef(serialized);
  const dirty = saved
    ? saved.title !== draftTitle.trim() || saved.state !== serialized
    : Boolean(draftTitle.trim() || serialized !== pristine.current);

  useDraftGuard(dirty);
  const restoreDraft = useCallback(async (id: string, signal?: AbortSignal) => {
    const response = await fetch(`${draftEndpoint}?id=${encodeURIComponent(id)}`, {
      cache: "no-store", signal: requestSignal(20000, signal),
    });
    if (!response.ok) throw new Error("Draft unavailable");
    const { draft: record } = await response.json() as { draft: QuotationDraft };
    const state = record.state;
    if (state.fileName && !record.workbook) throw new Error("Missing workbook");
    const found = record.workbook
      ? await workbookSheets(Uint8Array.from(atob(record.workbook), (character) => character.charCodeAt(0)))
      : [createEmptyCostSheet()];
    if (!found.length) throw new Error("Missing workbook");
    if (signal?.aborted) return;
    const { id: storedId, title, revision, updatedAt } = record;
    const identity = quotationIdentity(title, state);
    setDraft({ id: storedId, title, revision, updatedAt, ...identity, seriesId: state.seriesId ?? storedId });
    setDraftTitle(title);
    setProject(identity.project);
    setVersion(identity.version);
    setFees(state.fees ?? []);
    setSaved({ title, state: serializeDraft({ ...state, ...identity }) });
    draftId.current = storedId;
    pendingWorkbook.current = null;
    setSheets(found);
    setFileName(state.fileName);
    setLines(state.lines);
    setEdits(new Map(state.edits));
    setClassifications(new Map(state.classifications));
    setMarkup(state.markup);
    setCurrency(state.currency);
    setExchange(state.exchange);
    setActiveId(state.lines[0]?.id ?? 0);
    setActiveSourceIndex(0);
    nextId.current = Math.max(nextId.current, ...state.lines.map((line) => line.id + 1));
  }, []);

  const refreshLibrary = useCallback(async (signal: AbortSignal) => {
    const response = await fetch(draftEndpoint, { cache: "no-store", signal: requestSignal(12000, signal) });
    if (!response.ok) throw new Error("Draft list unavailable");
    const { drafts: available, writable } = await response.json() as { drafts: QuotationDraftSummary[]; writable: boolean };
    if (signal.aborted) return;
    setDrafts(available);
    setDraftWritable(writable);
    return available[0];
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const latest = await refreshLibrary(signal);
        if (latest && !signal.aborted) await restoreDraft(latest.id, signal);
      } catch {
        if (!signal.aborted) setNotice("quote.draftOpenError");
      } finally {
        if (!signal.aborted) setDraftAction(null);
      }
    })();
    return () => controller.abort();
  }, [refreshLibrary, restoreDraft]);

  useEffect(() => {
    if (!libraryOpen) return;
    const controller = new AbortController();
    const { signal } = controller;
    void refreshLibrary(signal).catch(() => { if (!signal.aborted) setNotice("quote.draftOpenError"); });
    return () => controller.abort();
  }, [libraryOpen, refreshLibrary]);

  const sheetByName = useMemo(() => new Map(sheets.map((sheet) => [sheet.name, sheet])), [sheets]);
  const tierCount = lines.reduce((max, line) => Math.max(max, line.tiers?.length ?? 0), 0);
  const pendingTiers = lines.filter(line => (line.tiers?.length ?? 0) > 1 && !line.quantity).length;
  const active = lines.find((line) => line.id === activeId);
  const activeSource = active ? quoteCostSources(active)[activeSourceIndex] : undefined;
  const activeSheet = activeSource ? sheetByName.get(activeSource.sheet) : undefined;
  const activeEdit = activeSource ? edits.get(activeSource.sheet) : undefined;
  const activeClassificationKey = activeSheet?.template ? activeId : activeSource?.sheet;
  const fx = currency === "EUR" ? "1" : exchange;
  const results = useMemo<QuoteResult[]>(() => lines.map((line) => {
    const sources = quoteSourceCosts(line, sheetByName, fx, edits);
    const failed = sources.find(({ error }) => error !== undefined);
    if (failed) return { line, sources, error: failed.source.sheet ? failed.error : "chooseCostSheet" };
    const cost = sources.reduce((sum, entry) => sum + entry.cost!, 0);
    if (!Number.isFinite(cost)) return { line, sources, error: "costSource" };
    try {
      return { line, sources, ...quoteAmountsFromCost(cost, line, markup) };
    } catch (error) {
      return { line, sources, cost, error: (error as Error).message };
    }
  }), [lines, sheetByName, markup, fx, edits]);
  const activeResult = results.find(({ line }) => line.id === activeId);
  const complete = results.flatMap((row) =>
    row.line.item.trim() && row.cost !== undefined && row.unit != null && row.cents != null
      ? [{ line: row.line, cost: row.cost, unit: row.unit, cents: row.cents }]
      : [],
  );
  const pricedFees = fees.flatMap((fee) => {
    const priced = priceFee(fee);
    return priced && fee.name.trim() ? [priced] : [];
  });
  const total = (complete.length || pricedFees.some(({ fee }) => fee.included)) &&
    complete.length === lines.length && pricedFees.length === fees.length
    ? quotationTotal(complete, pricedFees) : null;
  const money = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" });
  const price = (value: number | null | undefined) => value == null ? "—" : money.format(value);
  const defaultFactor = quotePriceFactor({}, markup);

  function updateLine(id: number, patch: Partial<QuoteLine>) {
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  }

  function updateSource(line: QuoteLine, index: number, patch: Partial<QuoteCostSource>) {
    if (index === 0) {
      updateLine(line.id, patch);
      return;
    }
    updateLine(line.id, {
      additionalSources: line.additionalSources?.map((source, i) => i === index - 1 ? { ...source, ...patch } : source),
    });
  }

  function addSource(line: QuoteLine) {
    const additionalSources = [...(line.additionalSources ?? []), { sheet: "", source: "D69", costUnits: "1" }];
    updateLine(line.id, { additionalSources });
    setActiveSourceIndex(additionalSources.length);
  }

  function removeSource(line: QuoteLine, index: number) {
    const remaining = quoteCostSources(line).filter((_, i) => i !== index);
    const [first, ...additionalSources] = remaining;
    if (!first) return;
    updateLine(line.id, { ...first, usage: first.usage, coefficient: first.coefficient, additionalSources });
    setActiveSourceIndex((current) => current > index ? current - 1 : Math.min(current, remaining.length - 1));
  }

  function updateSheet(name: string, patch: { inputs?: CostInputs; standards?: CostInputs }) {
    setEdits((previous) => new Map(previous).set(name, { ...previous.get(name), ...patch }));
  }

  function updateClassification(column: string, value: PartClassification | null | undefined) {
    if (activeClassificationKey === undefined) return;
    setClassifications((previous) => {
      const forSheet = { ...previous.get(activeClassificationKey) };
      if (value !== undefined) forSheet[column] = value;
      else delete forSheet[column];
      return new Map(previous).set(activeClassificationKey, forSheet);
    });
  }

  function guardUnsaved() {
    return !dirty || window.confirm(tr("quote.draftDiscard"));
  }

  function beginNewDraft() {
    if (!guardUnsaved()) return;
    const initialSheet = createEmptyCostSheet();
    const first = blank(nextId.current++, initialSheet.name);
    setDraft(null);
    setDraftTitle("");
    setProject("");
    setVersion("A");
    setFees([]);
    setLibraryOpen(false);
    setSaved(null);
    draftId.current = null;
    pendingWorkbook.current = null;
    setFileName("");
    setSheets([initialSheet]);
    setLines([first]);
    setEdits(new Map());
    setClassifications(new Map());
    setMarkup("");
    setCurrency("EUR");
    setExchange("");
    setActiveId(first.id);
    setActiveSourceIndex(0);
    setNotice(undefined);
    pristine.current = serializeDraft({ fileName: "", lines: [first], edits: [], classifications: [], markup: "", currency: "EUR", exchange: "", project: "", version: "A" });
  }

  async function openDraft(id: string) {
    if (draft && id === draft.id && drafts.find((record) => record.id === id)?.revision === draft.revision) {
      setLibraryOpen(false);
      return;
    }
    if (!guardUnsaved()) return;
    setDraftAction("opening");
    setNotice(undefined);
    try {
      await restoreDraft(id);
      setLibraryOpen(false);
    } catch {
      setNotice("quote.draftOpenError");
    } finally {
      setDraftAction(null);
    }
  }

  async function saveDraft(copy?: { version: string; title: string }) {
    if (draftAction || busy || !draftWritable) return;
    if (!/^[A-Z]{1,12}$/.test(version)) {
      setNotice("quote.badVersion");
      return;
    }
    if (pendingWorkbook.current && pendingWorkbook.current.size > quotationWorkbookLimit) {
      setNotice("quote.draftTooLarge");
      return;
    }
    setDraftAction("saving");
    setNotice(undefined);
    try {
      const title = (copy?.title || draftTitle.trim() || lines.find((line) => line.item.trim())?.item.trim() || fees[0]?.name || fileName || tr("quote.untitledDraft")).slice(0, 200);
      const id = copy ? crypto.randomUUID() : (draftId.current ??= crypto.randomUUID());
      const nextState = { ...state, version: copy?.version ?? version, seriesId: draft?.seriesId ?? id };
      const form = new FormData();
      form.set("id", id);
      form.set("title", title);
      form.set("revision", String(copy ? 0 : draft?.revision ?? 0));
      form.set("state", JSON.stringify(nextState));
      if (copy && draft) {
        form.set("copyFrom", draft.id);
        form.set("copyRevision", String(draft.revision));
      } else if (pendingWorkbook.current) form.set("workbook", pendingWorkbook.current);
      const response = await fetch(draftEndpoint, { method: "POST", body: form, signal: requestSignal(45000) });
      if (response.status === 409) {
        setNotice(copy ? "quote.copyConflict" : "quote.draftConflict");
        return;
      }
      if (response.status === 413) {
        setNotice("quote.draftTooLarge");
        return;
      }
      if (!response.ok) throw new Error("Save failed");
      const result = await response.json() as { draft: QuotationDraftSummary };
      draftId.current = result.draft.id;
      setDraft(result.draft);
      setDraftTitle(title);
      setVersion(nextState.version);
      setSaved({ title, state: serializeDraft(nextState) });
      pendingWorkbook.current = null;
      setDrafts((previous) => [result.draft, ...previous.filter(({ id }) => id !== result.draft.id)]);
    } catch {
      setNotice("quote.draftSaveError");
    } finally {
      setDraftAction(null);
    }
  }

  async function loadWorkbook(file: File) {
    if (draftAction || busy || !guardUnsaved()) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const { read } = await import("xlsx");
      const book = read(await file.arrayBuffer(), {
        cellFormula: true, cellHTML: false, cellText: false, bookFiles: true,
      });
      const found = readCostSheets(book);
      if (!found.length) return setNotice("quote.noSheets");
      const items = readCoverItems(book, found);
      let pictures = new Map<CoverItem, Blob>();
      if (items.length) {
        try { pictures = coverPictures(book, items); } catch { /* Attach missing pictures by hand. */ }
        setPreview({ found, file, items, pictures });
      } else {
        await applyWorkbook({ found, file, pictures, items }, []);
      }
    } catch {
      setNotice("quote.badWorkbook");
    } finally {
      setBusy(false);
    }
  }

  async function applyWorkbook({ found, file, pictures }: ImportPreview, chosen: CoverItem[]) {
    setPreview(undefined);
    setBusy(true);
    try {
      const imported: QuoteLine[] = [];
      for (const entry of chosen) {
        const line = coverLine(entry, nextId.current++);
        const picture = pictures.get(entry);
        if (picture) line.picture = await readPicture(picture).catch(() => null);
        imported.push(line);
      }
      if (!imported.length) imported.push(blank(nextId.current++, found[0].name));
      if (chosen.length) {
        setMarkup("");
        setCurrency("EUR");
        setExchange("");
      }
      if (chosen.some((entry, index) => entry.pictureColumn && !imported[index].picture)) setNotice("quote.missingPictures");
      setSheets(found);
      setFileName(file.name);
      setDraft(null);
      const title = file.name.replace(/\.xls[mx]$/i, "");
      const identity = quotationIdentity(title, { fileName: file.name });
      setDraftTitle(title);
      setProject(identity.project);
      setVersion(identity.version);
      setFees([]);
      setLibraryOpen(false);
      setSaved(null);
      draftId.current = null;
      pendingWorkbook.current = file;
      setEdits(new Map());
      setClassifications(new Map());
      setLines(imported);
      setActiveId(imported[0].id);
      setActiveSourceIndex(0);
    } finally {
      setBusy(false);
    }
  }

  function addLine() {
    const line = blank(nextId.current++, active?.sheet ?? sheets[0].name);
    setLines((current) => [...current, line]);
    setActiveId(line.id);
    setActiveSourceIndex(0);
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
          return { line, parts: quotationLineParts(line, sheetByName, edits, classifications, rules) };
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
            tr("quote.partDetailCode"), tr("quote.partDetailLabel"), tr("quote.partScaledQty"),
            tr("quote.partSourceSubtotal"), tr("quote.partOriginalQty"), tr("quote.sourceAddress"),
            tr("quote.coveredUnits"), tr("quote.usage"), tr("quote.coefficient"), tr("quote.partUsedSubtotal"), tr("quote.partAdjustedSubtotal"),
          ],
          unclassified: tr("quote.partUnclassified"),
          categoryLabel: (category) => categoryLabel(category, tr),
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
          project, version, projectLabel: tr("quote.project"), versionLabel: tr("quote.version"),
          fees: pricedFees, optionalLabel: tr("quote.optionalFee"), splitLabel: tr("quote.splitTotal"),
        });
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = kind === "parts" ? "DIAM-quotation-parts.xlsx" : "DIAM-quotation.xlsx";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setNotice(errors[(error as Error).message] ?? "quote.exportError");
    } finally {
      setExporting(null);
    }
  }

  const errors: Record<string, MessageKey> = {
    chooseCostSheet: "quote.chooseCostSheet",
    costSheet: "quote.badCostSheet",
    costSource: "quote.badCostSource",
    costUnits: "quote.badCostUnits",
    usage: "quote.badUsage",
    coefficient: "quote.badCoefficient",
    exchange: "quote.badExchange",
    additionalCharge: "quote.badAdditionalCharge",
    costParts: "quote.missingParts",
  };
  function costError(error: string) {
    if (errors[error]) return tr(errors[error]);
    return error.endsWith(" standardRequired")
      ? tr("quote.missingStandard", { address: error.split(" ")[0] })
      : error;
  }

  return (
    <div className={styles.workspace}>
      <header className={commercial.header}>
        <div>
          <h1>{tr("quote.title")}</h1>
          <p>{tr("quote.intro")}</p>
        </div>
        <div className={styles.draftActions}>
          <button className="apac-button" type="button" disabled={!config || !draftWritable || busy || !!draftAction} onClick={() => setManaging(true)}>
            {tr("quote.manageCategories")}
          </button>
          <button className="apac-button" type="button" disabled={busy || !!draftAction} onClick={() => setLibraryOpen(!libraryOpen)}>
            <FolderOpen size={16} />{tr(libraryOpen ? "quote.backToQuote" : "quote.savedDrafts")}
          </button>
          <button type="button" className="apac-button" onClick={beginNewDraft} disabled={busy || !!draftAction}>
            <Plus size={16} />{tr("quote.newDraft")}
          </button>
        </div>
        <input id="quotation-workbook-file" className={styles.hiddenImport} type="file" accept=".xlsx,.xlsm" disabled={busy || !!draftAction} aria-label={tr("quote.importExcel")} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void loadWorkbook(file);
          }} />
        {busy && <span role="status">{tr("quote.reading")}</span>}
      </header>
      {preview && <CoverPreview filename={preview.file.name} items={preview.items} cancel={() => setPreview(undefined)}
        apply={chosen => void applyWorkbook(preview, chosen)} />}
      {managing && config && <CategoryDialog config={config} onSave={setConfig} close={() => setManaging(false)} />}
      {failed && <p className={styles.error} role="alert">{tr("quote.rulesError")}
        <button type="button" className={styles.textButton} onClick={retry}>{tr("quote.retryRules")}</button></p>}
      {notice && <p className={styles.error} role="alert">{tr(notice)}</p>}
      {copying && draft && <VersionDialog drafts={drafts} original={draft} title={draftTitle || draft.title}
        currentVersion={version} close={() => setCopying(false)}
        save={(version, title) => {
          setCopying(false);
          void saveDraft({ version, title });
        }} />}
      {draftAction === "opening" ? <p role="status">{tr("quote.draftsOpening")}</p> : libraryOpen ? (
        <QuotationLibrary drafts={drafts} currentId={draft?.id} open={openDraft} />
      ) : (
        <>
          <section className={`${styles.panel} ${styles.draftPanel}`} aria-label={tr("quote.draftTitle")}>
            <label>
              {tr("quote.project")}
              <input maxLength={100} value={project} onChange={(event) => setProject(event.target.value)} disabled={!!draftAction} />
            </label>
            <label>
              {tr("quote.draftTitle")}
              <input maxLength={200} value={draftTitle} onChange={(event) => setDraftTitle(event.target.value)} disabled={!!draftAction} />
            </label>
            <label>
              {tr("quote.version")}
              <input value={version} maxLength={12} readOnly={!!draft} disabled={!!draftAction}
                onChange={(event) => setVersion(event.target.value.toUpperCase())} />
            </label>
            <div className={styles.draftActions}>
              {draft && <button type="button" className="apac-button" onClick={() => setCopying(true)}
                disabled={busy || !!draftAction || !draftWritable}><Copy size={15} />{tr("quote.copyVersion")}</button>}
              <button type="button" className="apac-button primary" onClick={() => void saveDraft()}
                disabled={busy || !!draftAction || !draftWritable}>{tr(draftAction === "saving" ? "quote.draftSaving" : "quote.saveDraft")}</button>
            </div>
            <p className={styles.note} role="status">
              {tr(!draftWritable ? "quote.draftsUnavailable" : dirty ? "quote.draftUnsaved" : draft ? "quote.draftSaved" : "quote.draftSaveHint")}
            </p>
          </section>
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
                  <select value={currency} onChange={(event) => setCurrency(event.target.value as QuotationCurrency)}>
                    {quotationCurrencies.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                {currency !== "EUR" && <label>{tr("quote.exchange", { currency })}
                  <input type="number" step="any" min="0" value={exchange} onChange={(event) => setExchange(event.target.value)} />
                </label>}
              </div>
            </div>
            {tierCount > 1 && <div className={styles.tierBar}>
              <strong>{tr("quote.batchTiers")}</strong>
              {Array.from({ length: tierCount }, (_, index) => (
                <button key={index} type="button" className="apac-button" onClick={() => setLines(current => selectTier(current, index))}>
                  {tr("quote.tierNumber", { count: index + 1 })}
                </button>
              ))}
              <span className={styles.note}>{tr("quote.tierHelp")}</span>
              {pendingTiers > 0 && <strong className={styles.pendingLink} role="status">{tr("quote.tiersPending", { count: pendingTiers })}</strong>}
            </div>}
            <p className={styles.note} id="quote-price-factor-hint">{tr("quote.priceFactorHint")}</p>
            <div className={styles.scroll} role="region" tabIndex={0} aria-label={tr("quote.lines")}>
              {dirty&&<div className="ux-mobile ux-draft">{tr("quote.draftUnsaved")} <button type="button" className="apac-button" onClick={()=>void saveDraft()} disabled={busy||!!draftAction||!draftWritable}>{tr("quote.saveDraft")}</button></div>}
              <table data-ux-quote="" className={styles.quoteTable}>
                <thead><tr>{quoteColumns.map((key) => <th scope="col" key={key}>{key === "cost" ? tr("quote.convertedCost", { currency }) : tr(`quote.${key}`)}</th>)}<th scope="col">{tr("quote.sheet")}</th><th scope="col">{tr("quote.actions")}</th></tr></thead>
                <tbody>
                  {results.map((row, index) => {
                    const { line } = row;
                    const label = (key: MessageKey) => `${index + 1} · ${tr(key)}`;
                    const invalidFactor = Boolean(line.priceFactor?.trim()) && quotePriceFactor(line, markup) === null;
                    return (
                      <tr key={line.id} data-active={line.id === activeId}>
                        <td data-caption={tr(`quote.${quoteColumns[0]}`)}><input value={line.item} aria-label={label("quote.item")} onChange={(event) => updateLine(line.id, { item: event.target.value })} />
                          {line.cover && <small className={styles.coverSource}>{line.cover.sheet} · {line.cover.row}</small>}
                        </td>
                        <td data-caption={tr(`quote.${quoteColumns[1]}`)}><textarea value={line.description} aria-label={label("quote.description")} onChange={(event) => updateLine(line.id, { description: event.target.value })} /></td>
                        <td data-caption={tr(`quote.${quoteColumns[2]}`)}>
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
                        <td data-caption={tr(`quote.${quoteColumns[3]}`)}><input value={line.size} aria-label={label("quote.size")} onChange={(event) => updateLine(line.id, { size: event.target.value })} /></td>
                        <td data-caption={tr(`quote.${quoteColumns[4]}`)}>
                          <div className={line.tiers?.length ? styles.tierField : undefined} data-pending={!line.quantity}>
                            {!!line.tiers?.length && <select value={line.tiers.map(String).includes(line.quantity) ? line.quantity : ""}
                              aria-label={label("quote.quantityTier")} onChange={e => updateLine(line.id, { quantity: e.target.value })}>
                              <option value="">{tr(line.quantity ? "quote.manualQty" : "quote.chooseTier")}</option>
                              {line.tiers.map(qty => <option key={qty} value={qty}>{qty}</option>)}
                            </select>}
                            <input className={styles.quantity} type="number" min="1" step="1" value={line.quantity} aria-label={label("quote.quantity")} onChange={(event) => updateLine(line.id, { quantity: event.target.value })} />
                          </div>
                        </td>
                        <td data-caption={tr("quote.convertedCost",{currency})} className={styles.money}>
                          {price(row.cost)}
                          {row.error && (row.line.item || row.error !== "costParts") && <span className={styles.cellError}>{costError(row.error)}</span>}
                        </td>
                        <td data-caption={tr(`quote.${quoteColumns[6]}`)}>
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
                        <td data-caption={tr(`quote.${quoteColumns[7]}`)} className={styles.money}>{price(row.unit)}</td>
                        <td data-caption={tr(`quote.${quoteColumns[8]}`)} className={styles.money}>{price(row.cents == null ? null : row.cents / 100)}</td>
                        <td data-caption={tr("quote.sheet")}><select value={line.sheet} aria-label={label("quote.sheet")} onChange={(event) => updateLine(line.id, { sheet: event.target.value, inputs: {}, source: "D69", costUnits: "1" })}>
                          {!line.sheet && <option value="" disabled>{tr("quote.pendingLink")}</option>}
                          {sheets.map((sheet) => <option key={sheet.name} value={sheet.name}>{sheet.name}</option>)}
                        </select>
                          {row.sources.length > 1 && <small className={styles.sourceCount}>{tr("quote.sourceCount", { count: row.sources.length })}</small>}
                        </td>
                        <td data-caption={tr("quote.actions")}>
                          <div className={styles.rowActions}>
                            <button type="button" className={styles.textButton} aria-pressed={activeId === line.id} onClick={() => {
                              setActiveId(line.id);
                              if (activeId !== line.id) setActiveSourceIndex(0);
                              editor.current?.scrollIntoView({ block: "start" });
                            }}>{tr("quote.editCost")}</button>
                            <button type="button" className={styles.textButton} aria-label={label("quote.removeLine")} onClick={() => {
                              const remaining = lines.filter((other) => other.id !== line.id);
                              setLines(remaining);
                              if (activeId === line.id) {
                                setActiveId(remaining[0]?.id ?? 0);
                                setActiveSourceIndex(0);
                              }
                            }}><Trash2 size={15} aria-hidden="true" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {fees.length > 0 && <QuotationFees fees={fees} currency={currency} onChange={setFees} />}
            <div className={styles.footer}>
              <div className={styles.draftActions}>
                <button type="button" className="apac-button" onClick={addLine}><Plus size={15} />{tr("quote.addLine")}</button>
                <button type="button" className="apac-button" onClick={() =>
                  setFees([...fees, { name: "", basis: "unit", amount: "", quantity: "1", included: true }])}>
                  <Plus size={15} />{tr("quote.addFee")}
                </button>
              </div>
              <div className={styles.totals}>
                <div aria-live="polite" className={styles.total}>
                  <span>{tr("quote.total")}</span><strong>{price(total)}</strong>
                  {total === null && <small>{tr("quote.pending")}</small>}
                </div>
                {canExport && (
                  <>
                    <button type="button" className="apac-button" disabled={!config || exporting !== null} onClick={() => void download("parts")}>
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
            {active && activeResult && (
              <section className={`${styles.panel} ${styles.sourcePanel}`} aria-labelledby="quotation-cost-sources">
                <div className={styles.sectionHeading}>
                  <h2 id="quotation-cost-sources">{tr("quote.costSources")}{active.item && ` · ${active.item}`}</h2>
                  <button type="button" className="apac-button" onClick={() => addSource(active)}>
                    <Plus size={15} aria-hidden="true" />{tr("quote.addCostSource")}
                  </button>
                </div>
                {activeResult.sources.map(({ source, cost, error }, index) => (
                  <div className={styles.sourceRow} key={index} data-active={activeSourceIndex === index}>
                    <label>
                      <span>{tr("quote.costSourceNumber", { count: index + 1 })}</span>
                      <select aria-label={tr("quote.costSourceNumber", { count: index + 1 })} value={source.sheet} onChange={(event) => {
                        updateSource(active, index, { sheet: event.target.value, source: "D69", costUnits: "1" });
                        setActiveSourceIndex(index);
                      }}>
                        {!source.sheet && <option value="" disabled>{tr("quote.chooseCostSheet")}</option>}
                        {sheets.map((sheet) => <option key={sheet.name} value={sheet.name}>{sheet.name}</option>)}
                      </select>
                    </label>
                    <label>
                      {tr("quote.sourceAddress")}
                      <input value={source.source} placeholder="E60:H60" onBlur={() =>
                        updateSource(active, index, { source: normalizeCostReference(source.source) })} onChange={(event) =>
                        updateSource(active, index, { source: event.target.value.toUpperCase() })} />
                    </label>
                    <label>
                      {tr("quote.usage")}
                      <input type="number" step="any" min="0" value={source.usage ?? "1"}
                        onChange={(event) => updateSource(active, index, { usage: event.target.value })} />
                    </label>
                    <label>
                      {tr("quote.coefficient")}
                      <input type="number" step="any" min="0" value={source.coefficient ?? "1"}
                        onChange={(event) => updateSource(active, index, { coefficient: event.target.value })} />
                    </label>
                    <div className={styles.sourceValue}>
                      <strong>{price(cost)}</strong>
                      {source.sheet && error && error !== "costParts" && <span className={styles.cellError}>{costError(error)}</span>}
                    </div>
                    <div className={styles.rowActions}>
                      <button type="button" className={styles.textButton} aria-pressed={activeSourceIndex === index}
                        onClick={() => setActiveSourceIndex(index)}>{tr("quote.editSource")}</button>
                      {activeResult.sources.length > 1 && <button type="button" className={styles.textButton} aria-label={tr("quote.removeCostSource", { count: index + 1 })}
                        onClick={() => removeSource(active, index)}><Trash2 size={15} aria-hidden="true" /></button>}
                    </div>
                  </div>
                ))}
                <p className={styles.note}>{tr("quote.sourceHint")}</p>
              </section>
            )}
            {active && activeSource && activeSheet && <QuotationCostEditor
              key={`${active.id}:${activeSourceIndex}:${activeSheet.name}`}
              sheet={activeSheet}
              line={{ ...active, ...activeSource, usage: activeSource.usage, coefficient: activeSource.coefficient,
                inputs: activeEdit?.inputs ?? active.inputs }}
              update={({ inputs, source, costUnits, ...patch }) => {
                if (inputs && !activeSheet.template) updateSheet(activeSheet.name, { inputs });
                else if (source !== undefined || costUnits !== undefined) {
                  updateSource(active, activeSourceIndex, { source: source ?? activeSource.source, costUnits: costUnits ?? activeSource.costUnits });
                } else updateLine(active.id, inputs ? { ...patch, inputs } : patch);
              }}
              standards={activeEdit?.standards ?? emptyStandards}
              updateStandards={(values) => updateSheet(activeSheet.name, { standards: values })}
              edits={edits}
              classifications={activeClassificationKey === undefined ? emptyClassifications : classifications.get(activeClassificationKey) ?? emptyClassifications}
              rules={rules}
              manageCategories={config && draftWritable ? () => setManaging(true) : undefined}
              updateClassification={updateClassification}
              currency={currency}
              exchange={fx}
              markup={markup}
              combined={activeResult && activeResult.sources.length > 1 ? activeResult : undefined}
            />}
          </div>
        </>
      )}
    </div>
  );
}

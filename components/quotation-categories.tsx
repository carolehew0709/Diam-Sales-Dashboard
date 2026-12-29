"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "./i18n-provider";
import { categoryLabel, isBuiltinCategory, quotationPartCategories, appendCategoryRule, type CategoryRule, type PartCategoryCode } from "@/lib/quotation-parts";
import { requestSignal } from "@/lib/request-signal";
import type { MessageKey } from "@/lib/i18n";
import styles from "./quotation.module.css";

const endpoint = "/api/quotation/categories";
type Config = { revision: number; rules: CategoryRule[] };

export function useCategoryRules() {
  const [config, setConfig] = useState<Config>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    void fetch(endpoint, { cache: "no-store", signal: requestSignal(12000, signal) })
      .then(async response => {
        if (!response.ok) throw new Error();
        const value = await response.json();
        if (!signal.aborted) setConfig(value);
      }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  return { config, setConfig, failed, retry: () => setAttempt(value => value + 1) };
}

export function CategoryDialog({ config, onSave, close }: {
  config: Config; onSave: (value: Config) => void; close: () => void;
}) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<PartCategoryCode | "">("");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<MessageKey>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const options = [...quotationPartCategories, ...config.rules.map(rule => rule.category).filter(code => !isBuiltinCategory(code))];
  async function save() {
    const category: PartCategoryCode = selected || `custom:${name.trim()}`;
    const keywords = text.split(/[,，、;；/\n]+/).map(term => term.trim()).filter(Boolean);
    const addition = { category, keywords };
    const duplicate = !selected && options.some(code =>
      categoryLabel(code, tr).toLowerCase() === name.trim().toLowerCase());
    if (duplicate || !appendCategoryRule(config.rules, addition)) {
      setError("quote.invalidRules");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: config.revision, addition }), signal: requestSignal(15000),
      });
      if (response.status === 409) {
        const latest = await fetch(endpoint, { cache: "no-store", signal: requestSignal(12000) });
        if (latest.ok) onSave(await latest.json());
        return setError("quote.rulesConflict");
      }
      if (!response.ok) throw new Error();
      onSave(await response.json());
      close();
    } catch {
      setError("quote.rulesError");
    } finally {
      setSaving(false);
    }
  }

  return <dialog ref={ref} className={styles.versionDialog} onCancel={event => saving ? event.preventDefault() : close()} aria-labelledby="category-title">
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className={styles.sectionHeading}>
        <h2 id="category-title">{tr("quote.manageCategories")}</h2>
        <button className={styles.textButton} type="button" disabled={saving} onClick={close} aria-label={tr("quote.cancel")}><X size={18} /></button>
      </div>
      <p className={styles.note}>{tr("quote.rulesHint")}</p>
      <label>{tr("quote.partCategory")}
        <select value={selected} disabled={saving} onChange={event => {
          select(event.target.value as PartCategoryCode | "");
          setText("");
          setError(undefined);
        }}>
          <option value="">{tr("quote.newCategory")}</option>
          {options.map(code => <option value={code} key={code}>{categoryLabel(code, tr)}</option>)}
        </select>
      </label>
      {!selected && <label>{tr("quote.categoryName")}<input required maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>}
      {selected && <small className={styles.note}>{config.rules.find(rule => rule.category === selected)?.keywords.join(" · ")}</small>}
      <label>{tr("quote.keywords")}
        <textarea rows={4} value={text} placeholder={tr("quote.keywordsHint")} onChange={e => setText(e.target.value)} />
      </label>
      {error && <span role="alert" className={styles.error}>{tr(error)}</span>}
      <div className={styles.draftActions}>
        <button type="button" className="apac-button" disabled={saving} onClick={close}>{tr("quote.cancel")}</button>
        <button type="submit" className="apac-button primary" disabled={saving}>{tr("quote.saveRules")}</button>
      </div>
    </form>
  </dialog>;
}

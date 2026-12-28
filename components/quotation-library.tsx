"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useI18n } from "./i18n-provider";
import { filterQuotations, nextQuotationVersion, type QuotationDraftSummary } from "@/lib/quotation-drafts";
import styles from "./quotation.module.css";

export function QuotationLibrary({ drafts, currentId, open }: {
  drafts: QuotationDraftSummary[];
  currentId?: string;
  open: (id: string) => void;
}) {
  const { tr, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState("");
  const versions = [...new Set(drafts.map((draft) => draft.version).filter(Boolean) as string[])]
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  const matches = filterQuotations(drafts, query, version);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className={styles.panel} aria-labelledby="quote-library">
      <div className={styles.sectionHeading}>
        <h2 id="quote-library">{tr("quote.savedDrafts")} · {matches.length}</h2>
        <div className={styles.libraryFilters}>
          <label className={styles.search}>
            <Search size={16} aria-hidden="true" />
            <input type="search" autoFocus placeholder={tr("quote.searchDrafts")} aria-label={tr("quote.searchDrafts")}
              value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <select aria-label={tr("quote.version")} value={version} onChange={(event) => setVersion(event.target.value)}>
            <option value="">{tr("quote.allVersions")}</option>
            {versions.map((entry) => <option key={entry}>{entry}</option>)}
          </select>
        </div>
      </div>
      {matches.length ? (
        <div className={styles.scroll}>
          <table data-ux-quote="" className={`${styles.quoteTable} ${styles.libraryTable}`}>
            <thead>
              <tr>
                <th>{tr("quote.project")}</th><th>{tr("quote.draftTitle")}</th><th>{tr("quote.version")}</th>
                <th>{tr("quote.updatedAt")}</th><th>{tr("quote.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((draft) => (
                <tr key={draft.id} data-active={draft.id === currentId}>
                  <td data-caption={tr("quote.project")}>{draft.project || "—"}</td>
                  <td data-caption={tr("quote.draftTitle")}>{draft.title}</td>
                  <td data-caption={tr("quote.version")}><strong>{draft.version}</strong></td>
                  <td data-caption={tr("quote.updatedAt")}>{dates.format(new Date(draft.updatedAt))}</td>
                  <td data-caption={tr("quote.actions")}>
                    <button type="button" className={styles.textButton} onClick={() => open(draft.id)}>
                      {tr(draft.id === currentId ? "quote.continueDraft" : "quote.openDraft")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className={styles.note}>{tr(drafts.length ? "quote.noMatches" : "quote.noDrafts")}</p>}
    </section>
  );
}

export function VersionDialog({ drafts, original, title, currentVersion, close, save }: {
  drafts: QuotationDraftSummary[];
  original: QuotationDraftSummary;
  title: string;
  currentVersion: string;
  close: () => void;
  save: (version: string, title: string) => void;
}) {
  const { tr } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const taken = drafts.filter((draft) => draft.seriesId === original.seriesId).map((draft) => draft.version ?? "A");
  const [version, setVersion] = useState(() => nextQuotationVersion(currentVersion, taken));
  const [customTitle, setCustomTitle] = useState<string>();
  const name = customTitle ?? title.replace(/^(\d{8})[A-Za-z]+(?=[\s_.-]|$)/, (_, date) => date + version);
  const conflict = taken.includes(version) || version === currentVersion;
  const valid = /^[A-Z]{1,12}$/.test(version) && !conflict && !!name.trim() && name.length <= 200;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog className={styles.versionDialog} ref={dialog} onCancel={close} aria-labelledby="version-title">
      <form onSubmit={(event) => {
        event.preventDefault();
        if (valid) save(version, name.trim());
      }}>
        <div className={styles.sectionHeading}>
          <h2 id="version-title">{tr("quote.copyVersion")}</h2>
          <button className={styles.textButton} type="button" onClick={close} aria-label={tr("quote.cancel")}><X size={18} /></button>
        </div>
        <p className={styles.note}>{tr("quote.versionHint", { version: currentVersion })}</p>
        <label>{tr("quote.version")}
          <input autoFocus value={version} maxLength={12} onChange={(event) => setVersion(event.target.value.toUpperCase())} />
        </label>
        <label>{tr("quote.draftTitle")}
          <input value={name} maxLength={200} onChange={(event) => setCustomTitle(event.target.value)} />
        </label>
        {conflict && <span role="alert" className={styles.error}>{tr("quote.versionTaken")}</span>}
        {!/^[A-Z]{1,12}$/.test(version) && <span role="alert" className={styles.error}>{tr("quote.badVersion")}</span>}
        <div className={styles.draftActions}>
          <button type="button" className="apac-button" onClick={close}>{tr("quote.cancel")}</button>
          <button type="submit" className="apac-button primary" disabled={!valid}>{tr("quote.copyVersion")}</button>
        </div>
      </form>
    </dialog>
  );
}

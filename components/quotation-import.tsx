"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "./i18n-provider";
import type { CoverItem } from "@/lib/quotation-cover";
import styles from "./quotation.module.css";

export function CoverPreview({ items, filename, cancel, apply }: {
  items: CoverItem[]; filename: string; cancel: () => void; apply: (chosen: CoverItem[]) => void;
}) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState(() => new Set(items));
  const sheets = [...new Set(items.map(item => item.cover.sheet))];
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function toggle(group: CoverItem[], checked: boolean) {
    const next = new Set(chosen);
    for (const item of group) {
      if (checked) next.add(item);
      else next.delete(item);
    }
    setChosen(next);
  }
  return <dialog className={styles.coverDialog} ref={ref} aria-labelledby="cover-items" onCancel={cancel}>
    <div className={styles.sectionHeading}>
      <h2 id="cover-items">{tr("quote.coverTitle", { count: items.length })}</h2>
      <span className={styles.note}>{filename}</span>
    </div>
    <p className={styles.note}>{tr("quote.coverHelp")}</p>
    <div className={styles.coverList}>
      {sheets.map(name => {
        const group = items.filter(item => item.cover.sheet === name);
        return <section key={name}>
          <label className={styles.coverGroup}>
            <input type="checkbox" checked={group.every(item => chosen.has(item))}
              onChange={event => toggle(group, event.target.checked)} />
            {name} · {group.filter(item => chosen.has(item)).length} / {group.length}
          </label>
          {group.map(item => <label className={styles.coverItem} key={item.cover.row}>
            <input type="checkbox" checked={chosen.has(item)} onChange={event => toggle([item], event.target.checked)} />
            <span>{item.item}<small>{item.size}</small></span>
            <span>{item.tiers.join(" / ") || "—"}</span>
            <span className={!item.link ? styles.pendingLink : ""}>{item.link ? item.link.sheet + " · " + item.link.source : tr("quote.pendingLink")}</span>
          </label>)}
        </section>;
      })}
    </div>
    <div className={styles.draftActions}>
      <button type="button" className={styles.textButton} onClick={cancel}>{tr("quote.cancel")}</button>
      <button type="button" className="apac-button" onClick={() => apply([])}>{tr("quote.costsOnly")}</button>
      <button type="button" className="apac-button primary" disabled={!chosen.size}
        onClick={() => apply(items.filter(item => chosen.has(item)))}>{tr("quote.importChosen", { count: chosen.size })}</button>
    </div>
  </dialog>;
}

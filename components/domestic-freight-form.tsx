"use client";

import { useState, type FormEvent } from "react";
import { formIntent, RegistrationButtons } from "./logistics-registration-actions";
import type { SaveIntent } from "@/lib/logistics-registration";
import { X } from "lucide-react";
import { useI18n } from "./i18n-provider";
import {
  domesticFreightCategories,
  type DomesticFreightCategory,
  type DomesticFreightEntry,
  type DomesticFreightInput,
} from "@/lib/domestic-freight";
import styles from "./shipment-register.module.css";

export function DomesticFreightForm({
  initial,
  year,
  busy,
  onClose,
  onSave,
}: {
  initial?: DomesticFreightEntry;
  year: number;
  busy: boolean;
  onClose: () => void;
  onSave: (values: DomesticFreightInput & SaveIntent) => void;
}) {
  const { tr } = useI18n();
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [category, setCategory] = useState<DomesticFreightCategory | "">(initial?.category ?? "");
  const field = category === "installation" ? "cubic" : category === "kye" ? "chargeableWeight" : undefined;
  const [measure, setMeasure] = useState(String(initial?.cubic ?? initial?.chargeableWeight ?? ""));
  const [values, setValues] = useState(() => ({
    year: String(initial?.year ?? year),
    date: initial?.date ?? "",
    job: initial?.job ?? "",
    origin: initial?.origin ?? "",
    destination: initial?.destination ?? "",
    amount: initial ? (initial.cents / 100).toFixed(2) : "",
  }));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !category) return;
    onSave({ ...formIntent(event), ...values, ...(field && measure ? { [field]: Number(measure) } : {}), id, version: initial?.version ?? 0, year: Number(values.year), category });
  }

  return (
    <form className={styles.entry} onSubmit={submit}>
      <div className={styles.bar}>
        <h2>{tr(initial ? "domesticFreight.edit" : "domesticFreight.new")}</h2>
        <button type="button" className={styles.secondary} onClick={onClose} disabled={busy}>
          <X size={16} aria-hidden />
          {tr("common.cancel")}
        </button>
      </div>
      {initial?.registration?.returnNote && <p className={styles.muted}>{tr("logistics.returnNote")} · {initial.registration.returnNote}</p>}
      <fieldset disabled={busy} className={styles.entrySections}>
        <details className={styles.group} open>
          <summary>{tr("shipment.section.identity")}</summary>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              {tr("domesticFreight.category")}
              <select required value={category} onChange={(event) => { setCategory(event.target.value as typeof category); setMeasure(""); }}>
                <option value="">{tr("domesticFreight.selectCategory")}</option>
                {domesticFreightCategories.map((category) => (
                  <option value={category} key={category}>{tr(`domesticFreight.${category}`)}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              {tr("domesticFreight.year")}
              <input type="number" min={2000} max={2099} required value={values.year}
                onChange={(event) => setValues({ ...values, year: event.target.value })} />
            </label>
            <label className={styles.field}>
              {tr("domesticFreight.date")}
              <input type="date" value={values.date} onChange={(event) => setValues({ ...values, date: event.target.value })} />
            </label>
            {(["job", "origin", "destination"] as const).map((field) => (
              <label className={styles.field} key={field}>
                {tr(`domesticFreight.${field}`)}
                <input maxLength={250} value={values[field]}
                  onChange={(event) => setValues({ ...values, [field]: event.target.value })} />
              </label>
            ))}
          </div>
        </details>
        <details className={styles.group} open>
          <summary>{tr("shipment.section.local")}</summary>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              {tr("domesticFreight.amount")}
              <input required inputMode="decimal" maxLength={16} value={values.amount}
                onChange={(event) => setValues({ ...values, amount: event.target.value })} />
            </label>
            {field && <label className={styles.field}>
              {tr(`domesticFreight.${field}`)}
              <input type="number" inputMode="decimal" min="0" step="any" value={measure}
                onChange={(event) => setMeasure(event.target.value)} />
            </label>}
          </div>
        </details>
      </fieldset>
      <div className={styles.entryFooter}>
        <RegistrationButtons initial={initial} busy={busy} />
      </div>
    </form>
  );
}

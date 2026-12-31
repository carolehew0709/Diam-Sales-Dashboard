"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, X } from "lucide-react";
import {
  defaultFreightFees,
  freightCurrencies,
  freightContainerTypes,
  freightFeeIds,
  nonFclFees,
  freightGroups,
  freightIncoterms,
  freightModes,
  freightCargoFields,
  type FreightInquiry,
  type FreightFee,
} from "@/lib/freight-quote";
import { useI18n } from "./i18n-provider";
import styles from "./freight-quote.module.css";

export function FreightFeePicker({
  allowed,
  selected,
  onChange,
}: {
  allowed: readonly FreightFee[];
  selected: FreightFee[];
  onChange: (fees: FreightFee[]) => void;
}) {
  const { tr } = useI18n();
  return (
    <div className={styles.feePicker}>
      {Object.entries(freightGroups).map(([name, items]) => {
        const available = items.filter((id) => allowed.includes(id));
        if (!available.length) return null;
        return (
          <fieldset key={name}>
            <legend>
              {tr(`freight.group.${name as keyof typeof freightGroups}`)}
            </legend>
            {available.map((id) => (
              <label className={styles.check} key={id}>
                <input
                  type="checkbox"
                  checked={selected.includes(id)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, id]
                        : selected.filter((fee) => fee !== id),
                    )
                  }
                />
                {tr(`freight.fee.${id}`)}
              </label>
            ))}
          </fieldset>
        );
      })}
    </div>
  );
}

export function FreightInquiryForm({
  initial,
  entities,
  busy,
  onSave,
  onClose,
}: {
  initial?: FreightInquiry;
  entities: { id: string; code: string }[];
  busy: boolean;
  onSave: (input: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const [isFcl, setIsFcl] = useState(initial?.mode === "sea-fcl");
  // Keep FCL choices when switching modes, but never submit hidden charges.
  const [chosen, setChosen] = useState<FreightFee[]>(() =>
    initial?.mode === "sea-fcl" ? initial.feeIds : [...(initial?.feeIds ?? defaultFreightFees), ...freightGroups.seaFcl],
  );
  const allowed = isFcl ? freightFeeIds : nonFclFees;
  const fees = chosen.filter((fee) => allowed.includes(fee));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (!initial && !data.containerType && !freightCargoFields.some((key) => data[key]) &&
        !window.confirm(tr("freight.checkEmptyCargo"))) return;
    onSave({
      ...data,
      feeIds: fees,
      ddcServiceFee: data.ddcServiceFee === "yes",
      riskSurcharge: data.riskSurcharge === "yes",
    });
  }

  return (
    <form className={styles.stack} onSubmit={submit} onKeyDown={(event) => {
      if (event.key === "Enter" && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing)
        event.preventDefault();
    }}>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr(initial ? "freight.editInquiry" : "freight.newInquiry")}</h2>
            <p>{tr("freight.newHint")}</p>
          </div>
          <button
            type="button"
            className={styles.iconButton}
            disabled={busy}
            onClick={onClose}
            aria-label={tr("common.cancel")}
          >
            <X size={19} />
          </button>
        </div>
        <div className={styles.formGrid}>
          <label className={styles.field}>
            {tr("freight.project")}
            <input name="project" defaultValue={initial?.project} required maxLength={100} />
          </label>
          <label className={styles.field}>
            {tr("common.customer")}
            <input name="customer" defaultValue={initial?.customer} required maxLength={120} />
          </label>
          <label className={styles.field}>
            {tr("freight.origin")}
            <input name="origin" defaultValue={initial?.origin} required maxLength={100} />
          </label>
          <label className={styles.field}>
            {tr("freight.destination")}
            <input name="destination" defaultValue={initial?.destination} required maxLength={100} />
          </label>
          <label className={styles.field}>
            {tr("freight.mode")}
            <select name="mode" defaultValue={initial?.mode} onChange={(event) => setIsFcl(event.target.value === "sea-fcl")}>
              {freightModes.map((id) => (
                <option key={id} value={id}>
                  {tr(`freight.mode.${id}`)}
                </option>
              ))}
            </select>
          </label>
          {isFcl && <>
            <label className={styles.field}>
              {tr("freight.containerType")}
              <select name="containerType" required defaultValue={initial?.container?.type ?? ""}>
                <option value="" disabled>{tr("freight.chooseContainer")}</option>
                {freightContainerTypes.map((type) => <option key={type}>{type}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              {tr("freight.containerCount")}
              <input name="containerCount" required type="number" min="1" step="1"
                max="9999999999" inputMode="numeric" defaultValue={initial?.container?.count ?? 1} />
            </label>
          </>}
          <label className={styles.field}>
            {tr("freight.incoterm")}
            <select name="incoterm" defaultValue={initial?.incoterm ?? "DAP"}>
              {freightIncoterms.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {tr("common.entity")}
            <select
              name="entityId"
              defaultValue={
                initial?.entityId ?? (entities.some((v) => v.id === "ddc") ? "ddc" : entities[0]?.id)
              }
            >
              {entities.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.code}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {tr("freight.currency")}
            <select name="currency" defaultValue={initial?.currency ?? "USD"}>
              {freightCurrencies.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {tr("freight.grossKg")}
            <input name="grossKg" defaultValue={initial?.grossKg} type="number" min="0" step="any" />
          </label>
          <label className={styles.field}>
            {tr("freight.volumeM3")}
            <input name="volumeM3" defaultValue={initial?.volumeM3} type="number" min="0" step="any" />
          </label>
          <label className={styles.field}>
            {tr("freight.pieces")}
            <input name="pieces" defaultValue={initial?.pieces} type="number" inputMode="numeric" min="1" max="9999999999" step="1" />
          </label>
          <label className={styles.field}>
            {tr("freight.chargeableKg")}
            <input name="chargeableKg" defaultValue={initial?.chargeableKg} type="number" inputMode="decimal" min="0" max="9999999999.999999" step="0.000001" />
          </label>
          <label className={styles.field} data-wide="true">
            {tr("freight.dimensions")}
            <input name="dimensions" defaultValue={initial?.dimensions} maxLength={200} placeholder={tr("freight.dimensionsHint")} />
          </label>
          <label className={styles.field} data-wide="true">
            {tr("freight.deliveryAddress")}
            <input name="deliveryAddress" defaultValue={initial?.deliveryAddress} maxLength={200} />
          </label>
          <label className={styles.field}>
            {tr("freight.ddc")}
            <select name="ddcServiceFee" defaultValue={initial?.ddcServiceFee ? "yes" : "no"}>
              <option value="no">{tr("freight.waived")}</option>
              <option value="yes">{tr("freight.ddcIncluded")}</option>
            </select>
          </label>
          <label className={styles.field}>
            {tr("freight.risk")}
            <select name="riskSurcharge" defaultValue={initial?.riskSurcharge ? "yes" : "no"}>
              <option value="no">{tr("freight.waived")}</option>
              <option value="yes">{tr("freight.riskIncluded")}</option>
            </select>
          </label>
        </div>
      </section>
      <section className={styles.panel}>
        <h2>{tr("freight.feeItems")}</h2>
        <FreightFeePicker
          allowed={allowed}
          selected={fees}
          onChange={(next) => setChosen(isFcl ? next : [...next, ...chosen.filter((id) => !allowed.includes(id))])}
        />
        <div className={styles.endActions}>
          <button className={styles.primary} disabled={busy || !fees.length}>
            {tr(initial ? "freight.saveInquiry" : "freight.create")}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </form>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, X } from "lucide-react";
import {
  defaultFreightFees,
  freightCurrencies,
  freightContainerTypes,
  freightFeeIds,
  freightGroups,
  freightIncoterms,
  freightModes,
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
  entities,
  busy,
  onSave,
  onClose,
}: {
  entities: { id: string; code: string }[];
  busy: boolean;
  onSave: (input: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const [isFcl, setIsFcl] = useState(false);
  const [fees, setFees] = useState(defaultFreightFees);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    onSave({
      ...data,
      feeIds: fees,
      ddcServiceFee: data.ddcServiceFee === "yes",
      riskSurcharge: data.riskSurcharge === "yes",
    });
  }

  return (
    <form className={styles.stack} onSubmit={submit}>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("freight.newInquiry")}</h2>
            <p>{tr("freight.newHint")}</p>
          </div>
          <button
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            aria-label={tr("common.cancel")}
          >
            <X size={19} />
          </button>
        </div>
        <div className={styles.formGrid}>
          <label className={styles.field}>
            {tr("freight.project")}
            <input name="project" required maxLength={100} />
          </label>
          <label className={styles.field}>
            {tr("common.customer")}
            <input name="customer" required maxLength={120} />
          </label>
          <label className={styles.field}>
            {tr("freight.origin")}
            <input name="origin" required maxLength={100} />
          </label>
          <label className={styles.field}>
            {tr("freight.destination")}
            <input name="destination" required maxLength={100} />
          </label>
          <label className={styles.field}>
            {tr("freight.mode")}
            <select name="mode" onChange={(event) => setIsFcl(event.target.value === "sea-fcl")}>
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
              <select name="containerType" required defaultValue="">
                <option value="" disabled>{tr("freight.chooseContainer")}</option>
                {freightContainerTypes.map((type) => <option key={type}>{type}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              {tr("freight.containerCount")}
              <input name="containerCount" required type="number" min="1" step="1"
                max="9999999999" inputMode="numeric" defaultValue="1" />
            </label>
          </>}
          <label className={styles.field}>
            {tr("freight.incoterm")}
            <select name="incoterm" defaultValue="DAP">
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
                entities.some((v) => v.id === "ddc") ? "ddc" : entities[0]?.id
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
            <select name="currency" defaultValue="USD">
              {freightCurrencies.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {tr("freight.grossKg")}
            <input name="grossKg" type="number" min="0" step="any" />
          </label>
          <label className={styles.field}>
            {tr("freight.volumeM3")}
            <input name="volumeM3" type="number" min="0" step="any" />
          </label>
          <label className={styles.field}>
            {tr("freight.pieces")}
            <input name="pieces" type="number" inputMode="numeric" min="1" max="9999999999" step="1" />
          </label>
          <label className={styles.field}>
            {tr("freight.chargeableKg")}
            <input name="chargeableKg" type="number" inputMode="decimal" min="0" max="9999999999.999999" step="0.000001" />
          </label>
          <label className={styles.field} data-wide="true">
            {tr("freight.dimensions")}
            <input name="dimensions" maxLength={200} placeholder={tr("freight.dimensionsHint")} />
          </label>
          <label className={styles.field} data-wide="true">
            {tr("freight.deliveryAddress")}
            <input name="deliveryAddress" maxLength={200} />
          </label>
          <label className={styles.field}>
            {tr("freight.ddc")}
            <select name="ddcServiceFee">
              <option value="no">{tr("freight.waived")}</option>
              <option value="yes">{tr("freight.ddcIncluded")}</option>
            </select>
          </label>
          <label className={styles.field}>
            {tr("freight.risk")}
            <select name="riskSurcharge">
              <option value="no">{tr("freight.waived")}</option>
              <option value="yes">{tr("freight.riskIncluded")}</option>
            </select>
          </label>
        </div>
      </section>
      <section className={styles.panel}>
        <h2>{tr("freight.feeItems")}</h2>
        <FreightFeePicker
          allowed={freightFeeIds}
          selected={fees}
          onChange={setFees}
        />
        <div className={styles.endActions}>
          <button className={styles.primary} disabled={busy || !fees.length}>
            {tr("freight.create")}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </form>
  );
}

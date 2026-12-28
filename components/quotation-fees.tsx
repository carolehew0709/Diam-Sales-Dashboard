"use client";

import { Trash2 } from "lucide-react";
import { priceFee, type QuotationFee } from "@/lib/quotation-fees";
import { useI18n } from "./i18n-provider";
import styles from "./quotation.module.css";

export function QuotationFees({ fees, currency, onChange }: {
  fees: QuotationFee[];
  currency: string;
  onChange: (fees: QuotationFee[]) => void;
}) {
  const { tr, locale } = useI18n();
  const money = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const split = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  function update(index: number, patch: Partial<QuotationFee>) {
    onChange(fees.map((fee, i) => i === index ? { ...fee, ...patch } : fee));
  }
  return (
    <section className={styles.fees} aria-labelledby="quote-fees">
      <h3 id="quote-fees">{tr("quote.fees")} · {currency}</h3>
      <p className={styles.note}>{tr("quote.feeHint")}</p>
      {fees.map((fee, index) => {
        const result = priceFee(fee);
        return (
          <div className={styles.feeRow} key={index}>
            <label>{tr("quote.feeName")}
              <input value={fee.name} placeholder={tr("quote.feeExample")}
                onChange={(event) => update(index, { name: event.target.value })} />
            </label>
            <label>{tr("quote.feeBasis")}
              <select value={fee.basis} onChange={(event) => update(index, { basis: event.target.value as QuotationFee["basis"] })}>
                <option value="unit">{tr("quote.perUnit")}</option>
                <option value="total">{tr("quote.splitTotal")}</option>
              </select>
            </label>
            <label>{tr(fee.basis === "unit" ? "quote.unit" : "quote.feeTotal")}
              <input type="number" min="0" step="0.01" value={fee.amount}
                onChange={(event) => update(index, { amount: event.target.value })} />
            </label>
            <label>{tr(fee.basis === "unit" ? "quote.quantity" : "quote.splitQuantity")}
              <input type="number" min="1" step="1" value={fee.quantity}
                onChange={(event) => update(index, { quantity: event.target.value })} />
            </label>
            <div className={styles.feeResult}>
              <span>{tr("quote.amount")}</span>
              <strong>{result ? money.format(result.cents / 100) : "—"}</strong>
              {result && fee.basis === "total" && <small>{tr("quote.splitUnit", { unit: split.format(result.unit) })}</small>}
            </div>
            <label className={styles.includeFee}>
              <input type="checkbox" checked={fee.included} onChange={(event) => update(index, { included: event.target.checked })} />
              {tr(fee.included ? "quote.included" : "quote.optionalFee")}
            </label>
            <button type="button" className={styles.textButton} aria-label={tr("quote.removeFee", { count: index + 1 })}
              onClick={() => onChange(fees.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
          </div>
        );
      })}
      {fees.some((fee) => !fee.name.trim() || !priceFee(fee)) && <p className={styles.cellError}>{tr("quote.badFee")}</p>}
    </section>
  );
}

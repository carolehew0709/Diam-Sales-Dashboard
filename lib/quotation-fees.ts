export type QuotationFee = {
  name: string;
  basis: "unit" | "total";
  amount: string;
  quantity: string;
  included: boolean;
};

export type PricedFee = { fee: QuotationFee; unit: number; cents: number };

export function priceFee(fee: QuotationFee): PricedFee | null {
  const quantity = Number(fee.quantity);
  const amount = Number(fee.amount);
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || !fee.amount.trim() || !Number.isFinite(amount) || amount < 0)
    return null;
  const inputCents = Math.round((amount + Number.EPSILON * amount) * 100);
  // Total-based fees keep the original cents even when the split is uneven.
  const cents = fee.basis === "total" ? inputCents : inputCents * quantity;
  const unit = fee.basis === "total" ? inputCents / 100 / quantity : inputCents / 100;
  return Number.isSafeInteger(cents) ? { fee, unit, cents } : null;
}

export function quotationTotal(
  items: { cents: number }[],
  fees: PricedFee[],
) {
  const itemCents = items.reduce((sum, item) => sum + item.cents, 0);
  const total = fees.reduce((sum, { fee, cents }) => fee.included ? sum + cents : sum, itemCents);
  return Number.isSafeInteger(total) ? total / 100 : null;
}

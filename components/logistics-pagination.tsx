"use client";

import { ChevronLeft, ChevronRight, MoveRight } from "lucide-react";
import { useI18n } from "./i18n-provider";
import styles from "./shipment-register.module.css";

export function LogisticsPagination({
  page, pageCount, pageSize, count, disabled, onPageChange,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  count: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}) {
  const { locale, tr } = useI18n();
  if (!count) return null;
  const number = new Intl.NumberFormat(locale);
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, count);
  return (
    <footer className={styles.pagination}>
      <p className={styles.range} aria-live="polite">
        {tr("logistics.resultRange", { first: number.format(first), last: number.format(last), total: number.format(count) })}
      </p>
      {pageCount > 1 && (
        <div className={styles.pageControls}>
          <button type="button" className={styles.secondary} disabled={disabled || page <= 1}
            aria-label={tr("shipment.previous")} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft size={16} aria-hidden />
          </button>
          <form key={page} className={styles.pageJump} onSubmit={(event) => {
            event.preventDefault();
            const value = Number(new FormData(event.currentTarget).get("page"));
            if (!disabled && Number.isInteger(value) && value >= 1 && value <= pageCount && value !== page)
              onPageChange(value);
          }}>
            <input type="number" name="page" min={1} max={pageCount} defaultValue={page}
              required disabled={disabled} aria-label={tr("logistics.pageNumber")} />
            <span>/ {number.format(pageCount)}</span>
            <button type="submit" className={styles.secondary} disabled={disabled} aria-label={tr("logistics.goToPage")}>
              <MoveRight size={15} aria-hidden />
            </button>
          </form>
          <button type="button" className={styles.secondary} disabled={disabled || page >= pageCount}
            aria-label={tr("shipment.next")} onClick={() => onPageChange(page + 1)}>
            <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      )}
    </footer>
  );
}

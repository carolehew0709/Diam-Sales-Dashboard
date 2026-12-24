import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { customerGrowth } from "@/lib/customer-metrics";
import { salesNumber } from "@/lib/chart-tooltip";
import { useI18n } from "./i18n-provider";
import css from "./customer-mix-dialog.module.css";

type Amount = number | null;
type Props = {
  title: string;
  period: string;
  priorYear: number;
  year: number;
  totals?: readonly Amount[];
  customers: { name: string; prior: Amount; current: Amount }[];
  onClose: () => void;
};

export function CustomerMixDialog({
  title,
  period,
  priorYear,
  year,
  totals,
  customers,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { locale, tr } = useI18n();
  const [search, setSearch] = useState("");
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  const rows = customers
    .filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (b.current ?? -Infinity) - (a.current ?? -Infinity));
  const amount = (n: Amount) => salesNumber(n, locale, 2);
  const prior = tr("graphics.ytdYear", { year: priorYear });
  const current = tr("graphics.ytdYear", { year });
  const labels = [
    prior,
    current,
    tr("graphics.forecastYear", { year: priorYear }),
    tr("graphics.forecastYear", { year }),
  ];
  const values = [totals?.[1], totals?.[3], null, totals?.[2]];
  return (
    <dialog
      ref={dialog}
      className={css.modal}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
    >
      <div className={css.panel}>
        <header className={css.header}>
          <div>
            <small>{tr("graphics.customerBreakdown")}</small>
            <h2>{title}</h2>
            <span>{period} · kEUR</span>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label={tr("mix.close")}
          >
            <X size={20} />
          </button>
        </header>
        <div className={css.summary}>
          {labels.map((label, i) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{amount(values[i] ?? null)}</strong>
            </div>
          ))}
        </div>
        {customers.length > 0 && (
          <div className={css.toolbar}>
            <strong>
              {tr("mix.customers")} <span>{rows.length}</span>
            </strong>
            <label>
              <Search size={15} />
              <input
                type="search"
                aria-label={tr("mix.search")}
                placeholder={tr("mix.search")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
        )}
        {rows.length ? (
          <div className={css.scroll}>
            <table>
              <thead>
                <tr>
                  <th>{tr("common.customer")}</th>
                  <th>{prior}</th>
                  <th>{current}</th>
                  <th>{tr("graphics.yoy")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const rate =
                    c.prior === null || c.current === null
                      ? null
                      : customerGrowth(c.prior, c.current);
                  return (
                    <tr key={c.name}>
                      <th scope="row">{c.name}</th>
                      <td>{amount(c.prior)}</td>
                      <td>{amount(c.current)}</td>
                      <td>
                        <span
                          className={
                            rate ? (rate > 0 ? css.up : css.down) : undefined
                          }
                        >
                          {rate === null
                            ? "—"
                            : (rate > 0 ? "+" : "") +
                              salesNumber(rate, locale, 1, "percent")}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p role="status" className={css.empty}>
            {tr(customers.length ? "mix.noMatch" : "mix.empty")}
          </p>
        )}
        <footer>{tr("mix.note")}</footer>
      </div>
    </dialog>
  );
}

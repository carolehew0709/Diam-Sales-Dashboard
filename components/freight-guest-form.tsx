"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, ClipboardCheck, LogOut, Truck } from "lucide-react";
import {
  freightGroups,
  freightMinorUnits,
  freightMoney,
  freightTotal,
  type FreightDraft,
  type FreightGuestQuote,
} from "@/lib/freight-quote";
import { LanguageSwitcher } from "./language-switcher";
import { useI18n } from "./i18n-provider";
import { isMessageKey } from "@/lib/i18n";
import { freightError, freightRequest } from "./freight-http";
import styles from "./freight-quote.module.css";

const endpoint = "/api/freight/guest/quote";

export function FreightGuestForm() {
  const { tr, display } = useI18n();
  const messageText = (value: string) =>
    isMessageKey(value) ? tr(value) : display(value);
  const [quote, setQuote] = useState<FreightGuestQuote>();
  const [draft, setDraft] = useState<FreightDraft>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function accept(next: FreightGuestQuote) {
    setQuote(next);
    setDraft(next.assignment.draft);
  }

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1)).get(
      "access",
    );
    if (fragment) {
      setCode(fragment);
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    freightRequest<{ quote: FreightGuestQuote }>(
      endpoint,
      undefined,
      controller.signal,
    )
      .then(({ quote: next }) => accept(next))
      .catch((reason) => {
        const failure = freightError(reason);
        if (!controller.signal.aborted && failure !== "freight.guestSignIn")
          setError(failure);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function run(
    action: "sign-in" | "sign-out" | "save" | "submit" | "reload",
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "sign-out") {
        await freightRequest(endpoint, { action });
        setQuote(undefined);
        setDraft(undefined);
        setCode("");
        return;
      }
      const input =
        action === "reload"
          ? undefined
          : action === "sign-in"
            ? { action, code: code.trim() }
            : { action, ...draft, version: quote?.assignment.version };
      const result = await freightRequest<{ quote: FreightGuestQuote }>(
        endpoint,
        input,
      );
      accept(result.quote);
      if (action === "sign-in") setCode("");
      if (action === "save" || action === "submit")
        setMessage(
          action === "save" ? "freight.saveNotice" : "freight.submitNotice",
        );
    } catch (reason) {
      setError(freightError(reason));
    } finally {
      setBusy(false);
    }
  }

  const inquiry = quote?.inquiry;
  const status = quote?.assignment.status;
  const editable = status === "draft" || status === "returned";
  const priced =
    draft?.lines.filter((line) => freightMinorUnits(line.amount) !== null)
      .length ?? 0;
  const invalid = draft?.lines.some(
    (line) => line.amount !== "" && freightMinorUnits(line.amount) === null,
  );

  return (
    <div className={styles.guestPage}>
      <header className={styles.guestHeader}>
        <Image
          src="/diam-logo-black.png"
          width={95}
          height={29}
          alt="DIAM"
          priority
        />
        <div className={styles.actions}>
          <LanguageSwitcher />
          {quote && (
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => void run("sign-out")}
            >
              <LogOut size={16} />
              {tr("freight.signOut")}
            </button>
          )}
        </div>
      </header>
      <main className={styles.guestMain}>
        {loading ? (
          <p className={styles.panel} role="status">
            {tr("freight.loading")}
          </p>
        ) : !inquiry || !draft || !status ? (
          <form
            className={styles.signIn}
            onSubmit={(event) => {
              event.preventDefault();
              void run("sign-in");
            }}
          >
            <div className={styles.leadIcon}>
              <Truck size={26} />
            </div>
            <h1>{tr("freight.guestTitle")}</h1>
            <p>{tr("freight.guestIntro")}</p>
            <label className={styles.field}>
              {tr("freight.inviteCode")}
              <input
                type="password"
                autoComplete="off"
                required
                maxLength={80}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            {error && (
              <p className={styles.error} role="alert">
                {messageText(error)}
              </p>
            )}
            <button className={styles.primary} disabled={busy}>
              {tr("freight.openQuote")}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : (
          <>
            <section className={styles.hero}>
              <div>
                <p className={styles.kicker}>{tr("freight.title")}</p>
                <h1>{inquiry.project}</h1>
                <p className={styles.routeLine}>
                  <span>{inquiry.origin}</span>
                  <ArrowRight size={18} aria-hidden="true" />
                  <span>{inquiry.destination}</span>
                </p>
              </div>
              <span className={styles.status} data-status={status}>
                {tr(`freight.${status}`)}
              </span>
            </section>
            <form
              className={styles.guestGrid}
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void run("submit");
              }}
            >
              <div className={styles.stack}>
                {quote.returnNote && (
                  <section className={styles.notice}>
                    <strong>{tr("freight.guestNote")}</strong>
                    <p>{quote.returnNote}</p>
                  </section>
                )}
                <section className={styles.panel}>
                  <h2>{tr("freight.quoteConditions")}</h2>
                  <dl className={styles.facts}>
                    <div>
                      <dt>{tr("common.customer")}</dt>
                      <dd>{inquiry.customer}</dd>
                    </div>
                    <div>
                      <dt>{tr("freight.mode")}</dt>
                      <dd>{tr(`freight.mode.${inquiry.mode}`)}</dd>
                    </div>
                    <div>
                      <dt>{tr("freight.incoterm")}</dt>
                      <dd>{inquiry.incoterm}</dd>
                    </div>
                    {inquiry.grossKg && (
                      <div>
                        <dt>{tr("freight.grossKg")}</dt>
                        <dd>{inquiry.grossKg}</dd>
                      </div>
                    )}
                    {inquiry.volumeM3 && (
                      <div>
                        <dt>{tr("freight.volumeM3")}</dt>
                        <dd>{inquiry.volumeM3}</dd>
                      </div>
                    )}
                    {inquiry.deliveryAddress && (
                      <div>
                        <dt>{tr("freight.deliveryAddress")}</dt>
                        <dd>{inquiry.deliveryAddress}</dd>
                      </div>
                    )}
                  </dl>
                  <label className={styles.field}>
                    {tr("freight.validUntil")}
                    <input
                      type="date"
                      value={draft.validUntil}
                      disabled={!editable || busy}
                      onChange={(event) =>
                        setDraft({ ...draft, validUntil: event.target.value })
                      }
                    />
                  </label>
                </section>
                <section className={styles.panel}>
                  <h2>{tr("freight.feeItems")}</h2>
                  {editable && (
                    <p className={styles.muted}>{tr("freight.blankHint")}</p>
                  )}
                  {Object.entries(freightGroups).map(([id, feeIds]) => {
                    const lines = draft.lines
                      .map((line, index) => ({ line, index }))
                      .filter(({ line }) =>
                        (feeIds as readonly string[]).includes(line.feeId),
                      );
                    if (!lines.length) return null;
                    return (
                      <fieldset className={styles.feeGroup} key={id}>
                        <legend>
                          {tr(
                            `freight.group.${id as keyof typeof freightGroups}`,
                          )}
                        </legend>
                        {lines.map(({ line, index }) => {
                          const label = tr(`freight.fee.${line.feeId}`);
                          function update(
                            key: "name" | "amount" | "note",
                            value: string,
                          ) {
                            setDraft(
                              (old) =>
                                old && {
                                  ...old,
                                  lines: old.lines.map((item, i) =>
                                    i === index
                                      ? { ...item, [key]: value }
                                      : item,
                                  ),
                                },
                            );
                          }
                          return (
                            <div className={styles.guestLine} key={line.feeId}>
                              <label className={styles.field}>
                                {label}
                                <input
                                  aria-label={
                                    label + " · " + tr("freight.columnName")
                                  }
                                  placeholder={label}
                                  maxLength={100}
                                  value={line.name}
                                  disabled={!editable || busy}
                                  onChange={(event) =>
                                    update("name", event.target.value)
                                  }
                                />
                              </label>
                              <label className={styles.field}>
                                {inquiry.currency}
                                <input
                                  aria-label={
                                    label + " · " + tr("freight.columnAmount")
                                  }
                                  inputMode="decimal"
                                  maxLength={16}
                                  placeholder="0.00"
                                  value={line.amount}
                                  disabled={!editable || busy}
                                  aria-invalid={
                                    line.amount !== "" &&
                                    freightMinorUnits(line.amount) === null
                                  }
                                  onChange={(event) =>
                                    update("amount", event.target.value)
                                  }
                                />
                              </label>
                              <label className={styles.field}>
                                {tr("freight.columnNote")}
                                <input
                                  aria-label={
                                    label + " · " + tr("freight.columnNote")
                                  }
                                  value={line.note}
                                  maxLength={240}
                                  disabled={!editable || busy}
                                  onChange={(event) =>
                                    update("note", event.target.value)
                                  }
                                />
                              </label>
                            </div>
                          );
                        })}
                      </fieldset>
                    );
                  })}
                </section>
              </div>
              <aside className={styles.quoteSummary}>
                <ClipboardCheck size={22} aria-hidden="true" />
                <h2>{tr("freight.total")}</h2>
                <output className={styles.amount}>
                  {priced && !invalid
                    ? freightMoney(freightTotal(draft.lines), inquiry.currency)
                    : "—"}
                </output>
                <p className={styles.muted}>
                  {tr("freight.priceHint", {
                    count: priced,
                    total: draft.lines.length,
                  })}
                </p>
                {editable && (
                  <p className={styles.muted}>{tr("freight.feeHint")}</p>
                )}
                {error && (
                  <p className={styles.error} role="alert">
                    {messageText(error)}
                  </p>
                )}
                {message && (
                  <p className={styles.success} role="status">
                    {messageText(message)}
                  </p>
                )}
                {error === "freight.versionConflict" && (
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => void run("reload")}
                  >
                    {tr("freight.reload")}
                  </button>
                )}
                {editable ? (
                  <div className={styles.summaryActions}>
                    <button
                      className={styles.primary}
                      disabled={busy || !priced || invalid || !draft.validUntil}
                    >
                      {tr("freight.submit")}
                      <ArrowRight size={16} />
                    </button>
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={busy || invalid}
                      onClick={() => void run("save")}
                    >
                      {tr("freight.saveDraft")}
                    </button>
                    {invalid && (
                      <p role="status" className={styles.muted}>
                        {tr("freight.validAmount")}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className={styles.actions}>
                    <span className={styles.status} data-status={status}>
                      <Check size={15} />
                      {tr(`freight.${status}`)}
                    </span>
                    {status === "submitted" && (
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void run("reload")}
                      >
                        {tr("freight.refresh")}
                      </button>
                    )}
                  </div>
                )}
              </aside>
            </form>
          </>
        )}
      </main>
    </div>
  );
}

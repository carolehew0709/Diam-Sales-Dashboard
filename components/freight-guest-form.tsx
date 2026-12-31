"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, ClipboardCheck, LogOut, Truck } from "lucide-react";
import {
  freightCargoFields,
  freightModeLabel,
  freightGroups,
  invitationCode,
  freightMinorUnits,
  freightMoney,
  freightTotal,
  type FreightDraft,
  type FreightGuestQuote,
} from "@/lib/freight-quote";
import { requestSignal } from "@/lib/request-signal";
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
  const [connection, setConnection] = useState(0);
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState("");

  function accept(next: FreightGuestQuote) {
    setAttempted(false);
    setQuote(next);
    setDraft(next.assignment.draft);
  }

  useEffect(() => {
    window.dispatchEvent(new Event("diam:mounted"));
    setError("");
    setOffline(false);
    // Keep the fragment until sign-in succeeds so a refresh cannot lose it.
    if (window.location.hash) {
      const fragment = invitationCode(window.location.hash);
      setCode(fragment);
      if (!fragment) setError("freight.inviteInvalid");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function restore() {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await freightRequest<{ quote: FreightGuestQuote }>(
            endpoint, undefined, requestSignal(7000, signal),
          );
          if (!signal.aborted) accept(result.quote);
          return;
        } catch (reason) {
          if (signal.aborted) return;
          const failure = freightError(reason);
          if (failure === "freight.guestSignIn") return;
          if (failure.startsWith("freight.") && failure !== "freight.requestFailed") {
            setError(failure);
            return;
          }
          if (attempt === 1 || navigator.onLine === false) {
            setOffline(true);
            setError("freight.connectionLost");
            return;
          }
        }
      }
    }
    void restore().finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [connection]);

  async function run(
    action: "sign-in" | "sign-out" | "save" | "submit" | "reload",
  ) {
    if (busy) return;
    if (action === "sign-in" && !invitationCode(code)) {
      setError("freight.inviteInvalid");
      return;
    }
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
            ? { action, code: invitationCode(code) }
            : { action, ...draft, version: quote?.assignment.version };
      const result = await freightRequest<{ quote: FreightGuestQuote }>(
        endpoint,
        input,
        action === "reload" ? requestSignal(12000) : undefined,
        quote?.assignment.id,
      );
      accept(result.quote);
      if (action === "sign-in") {
        setCode("");
        setOffline(false);
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }
      if (action === "save" || action === "submit")
        setMessage(
          action === "save" ? "freight.saveNotice" : "freight.submitNotice",
        );
    } catch (reason) {
      const failure = freightError(reason);
      setError(failure === "write.signInCheck" || failure === "freight.requestFailed" ||
        (reason instanceof DOMException && reason.name === "TimeoutError")
        ? "freight.connectionLost" : failure);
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
  const invalidLine = draft?.lines.find(
    (line) => line.amount !== "" && freightMinorUnits(line.amount) === null,
  );

  const invalid = !!invalidLine;
  const missingDate = !draft?.validUntil;
  const issue = invalidLine ? tr("freight.fixAmount", { fee: tr(`freight.fee.${invalidLine.feeId}`) })
    : !priced && missingDate ? tr("freight.submitRequirements")
    : !priced ? tr("freight.needAmount")
    : missingDate ? tr("freight.needDate") : "";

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
            <p>{tr("freight.guestIntro")} {tr("ux.invite")}</p>
            <label className={styles.field}>
              {tr("freight.pasteInvite")}
              <input
                type="password"
                autoComplete="off"
                required
                maxLength={512}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            {error && (
              <p className={styles.error} role="alert">
                {messageText(error)}
              </p>
            )}
            {offline && <button type="button" className={styles.secondary} disabled={busy}
              onClick={() => { setLoading(true); setConnection((value) => value + 1); }}>
              {tr("freight.retryConnection")}
            </button>}
            <button className={styles.primary} disabled={busy}>
              {tr(busy ? "freight.connecting" : "freight.openQuote")}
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
              noValidate
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                if (busy || !editable) return;
                if (issue) {
                  setAttempted(true);
                  setMessage("");
                  const selector = invalid ? 'input[inputmode="decimal"][aria-invalid="true"]'
                    : !priced ? 'input[inputmode="decimal"]' : 'input[type="date"]';
                  const target = event.currentTarget.querySelector<HTMLInputElement>(selector);
                  target?.focus({ preventScroll: true });
                  target?.scrollIntoView({ block: "center" });
                  return;
                }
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
                      <dd>{freightModeLabel(tr(`freight.mode.${inquiry.mode}`), inquiry)}</dd>
                    </div>
                    <div>
                      <dt>{tr("freight.incoterm")}</dt>
                      <dd>{inquiry.incoterm}</dd>
                    </div>
                    {freightCargoFields.map((key) => inquiry[key] && (
                      <div key={key}>
                        <dt>{tr(`freight.${key}`)}</dt>
                        <dd>{inquiry[key]}</dd>
                      </div>
                    ))}
                    {inquiry.deliveryAddress && (
                      <div>
                        <dt>{tr("freight.deliveryAddress")}</dt>
                        <dd>{inquiry.deliveryAddress}</dd>
                      </div>
                    )}
                  </dl>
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
                            setMessage("");
                            setDraft(
                              (old) =>
                                old && {
                                  ...old,
                                  lines: old.lines.map((item, i) =>
                                    i === index
                                      ? { ...item, [key]: value.replace(/[\u0000-\u001f\u007f]/g, " ") }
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
                                  aria-describedby={editable && issue ? "quote-issue" : undefined}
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
                <label className={`${styles.field} ${styles.validity}`}>
                  {tr(editable ? "freight.validUntilRequired" : "freight.validUntil")}
                  <input
                    type="date"
                    required
                    aria-invalid={attempted && missingDate}
                    aria-describedby={editable && issue ? "quote-issue" : undefined}
                    value={draft.validUntil}
                    disabled={!editable || busy}
                    onChange={(event) => {
                      setMessage("");
                      setDraft({ ...draft, validUntil: event.target.value });
                    }}
                  />
                </label>
                {editable && issue && (
                  <p id="quote-issue" className={attempted || invalid ? styles.error : styles.requirement} role="status">
                    {issue}
                  </p>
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
                      type="submit"
                      disabled={busy}
                      aria-describedby={issue ? "quote-issue" : undefined}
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

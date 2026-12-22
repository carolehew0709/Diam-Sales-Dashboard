"use client";

import { useEffect, useRef, useState } from "react";
import { feedbackEvent, type Prompt } from "@/lib/write-request";
import { useI18n } from "./i18n-provider";
import styles from "./write-feedback.module.css";

export function WriteFeedback() {
  const { tr } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [prompt, setPrompt] = useState<Prompt>();
  useEffect(() => {
    const update = (e: Event) => setPrompt((e as CustomEvent<Prompt>).detail);
    window.addEventListener(feedbackEvent, update);
    return () => window.removeEventListener(feedbackEvent, update);
  }, []);
  useEffect(() => {
    if (prompt) dialog.current?.showModal();
    else dialog.current?.close();
  }, [prompt]);
  const checking = prompt?.state === "checking";
  const unknown = prompt?.state === "unknown";
  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="write-title"
      onCancel={(e) => {
        e.preventDefault();
        if (unknown) prompt.answer?.(false);
      }}
    >
      {prompt && (
        <div role="status" aria-live="polite">
          <h2 id="write-title">
            {tr(
              checking
                ? "write.checking"
                : unknown
                  ? "write.unknown"
                  : "write.saved",
            )}
          </h2>
          <p>
            {tr(
              checking
                ? "write.checkDetail"
                : unknown
                  ? "write.unknownDetail"
                  : prompt.state === "invite"
                    ? "write.invite"
                    : "write.refresh",
            )}
          </p>
          {unknown ? (
            <div className={styles.actions}>
              <button
                type="button"
                className="apac-button"
                onClick={() => prompt.answer?.(false)}
              >
                {tr("write.return")}
              </button>
              <button
                type="button"
                className="apac-button primary"
                onClick={() => prompt.answer?.(true)}
              >
                {tr("write.checkAgain")}
              </button>
            </div>
          ) : (
            !checking && (
              <div className={styles.actions}>
                <button
                  type="button"
                  className="apac-button primary"
                  onClick={() => prompt.answer?.(true)}
                >
                  {tr("write.details")}
                </button>
                <button
                  type="button"
                  className="apac-button"
                  onClick={() => window.location.reload()}
                >
                  {tr("write.reload")}
                </button>
              </div>
            )
          )}
        </div>
      )}
    </dialog>
  );
}

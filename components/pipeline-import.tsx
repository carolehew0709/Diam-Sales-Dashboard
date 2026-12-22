"use client";

import { writeRequest, WriteInterrupted } from "@/lib/write-request";
import { useState } from "react";
import {
  pipelineFx,
  pipelineIncomeKEUR,
  weekLabel,
  type pipelineTotals,
  type PipelineSourceExceptions,
} from "@/lib/pipeline";
import { isMessageKey } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import styles from "./commercial.module.css";

type Review = {
  review: string;
  week: string;
  asOf: string;
  sheet: string;
  currencyConflicts: number;
  unchanged: boolean;
  scopes: {
    entity: string;
    previous: string | null;
    next: ReturnType<typeof pipelineTotals>;
    sourceExceptions?: PipelineSourceExceptions;
  }[];
};

export function PipelineImport({
  onPublish,
}: {
  onPublish: (week: string) => void;
}) {
  const { tr, locale } = useI18n();
  const [file, setFile] = useState<File | null>(null);
  const [date, setDate] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const upload = async (publish: boolean) => {
    if (!file || !date || pending || (publish && !review)) return;
    const form = new FormData();
    form.append("file", file);
    form.append("asOf", date);
    if (publish && review) form.append("review", review.review);
    setPending(true);
    setError("");
    setPublished(false);
    try {
      const init = { method: "POST", body: form };
      const response = publish && review
        ? await writeRequest("/api/pipeline", init, {
            valid: body => body.ok === true && typeof body.week === "string",
            recover: () => Response.json({ ok: true, week: review.week }),
          })
        : await fetch("/api/pipeline", init);
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) setReview(null);
        throw new Error(result.error);
      }
      if (publish) {
        setReview(null);
        setPublished(true);
        onPublish(result.week);
      } else {
        setReview(result);
      }
    } catch (err) {
      if (err instanceof WriteInterrupted) return;
      setError(err instanceof Error && err.message ? err.message : "pipeline.requestFailed");
    } finally {
      setPending(false);
    }
  };
  const [errorKey, row] = error.split(":");
  return (
    <details className={styles.panel}>
      <summary className={styles.summary}>{tr("pipeline.import")}</summary>
      <form
        className={styles.importForm}
        onSubmit={(event) => {
          event.preventDefault();
          void upload(false);
        }}
      >
        <label>
          {tr("pipeline.workbook")}
          <input
            type="file"
            accept=".xlsx"
            required
            disabled={pending}
            onChange={(event) => {
              setReview(null);
              setPublished(false);
              setFile(event.target.files?.[0] ?? null);
            }}
          />
        </label>
        <label>
          {tr("pipeline.asOf")}
          <input
            type="date"
            required
            value={date}
            disabled={pending}
            onChange={(event) => {
              setDate(event.target.value);
              setReview(null);
              setPublished(false);
            }}
          />
        </label>
        <button
          type="submit"
          className="apac-button"
          disabled={pending || !file || !date}
        >
          {tr(pending ? "auth.updating" : "pipeline.review")}
        </button>
      </form>
      {error && (
        <p role="alert">
          {tr(isMessageKey(errorKey) ? errorKey : "pipeline.requestFailed", {
            row: row ?? "",
          })}
        </p>
      )}
      {published && <p role="status">{tr("pipeline.published")}</p>}
      {review && (
        <div className={styles.review}>
          <strong>
            {file?.name} · {review.sheet} · {review.asOf} ·{" "}
            {weekLabel(review.week)}
          </strong>
          {review.scopes.map(({ entity, previous, next, sourceExceptions }) => {
            const kEUR = pipelineIncomeKEUR(next.amounts);
            return (
              <p key={entity}>
                <strong>{entity}</strong> ·{" "}
                {tr(
                  previous ? "pipeline.reviewExisting" : "pipeline.reviewNew",
                  {
                    date: previous ?? "",
                  },
                )}{" "}
                ·{" "}
                {tr("pipeline.reviewCount", {
                  count: next.opportunities,
                  missing: next.withoutAmount,
                })}{" "}
                · {kEUR === null ? "—" : number.format(kEUR)} kEUR
                {sourceExceptions && (
                  <span>
                    {" "}
                    ·{" "}
                    {tr("pipeline.sourceExceptions", {
                      expired: sourceExceptions["失效"] ?? 0,
                      approved: sourceExceptions["已审核"] ?? 0,
                    })}
                  </span>
                )}
              </p>
            );
          })}
          <p>
            {tr("pipeline.incomeBasis", {
              rmb: number.format(pipelineFx.RMB),
              usd: number.format(pipelineFx.USD),
              hkd: number.format(pipelineFx.HKD),
            })}
          </p>
          {review.currencyConflicts > 0 && (
            <p>
              {tr("pipeline.currencyConflict", {
                count: review.currencyConflicts,
              })}
            </p>
          )}
          {review.unchanged ? (
            <p>{tr("pipeline.unchanged")}</p>
          ) : (
            <button
              type="button"
              className="apac-button primary"
              disabled={pending}
              onClick={() => void upload(true)}
            >
              {tr(pending ? "import.publishing" : "import.publish")}
            </button>
          )}
        </div>
      )}
    </details>
  );
}

"use client";
import { writeRequest, WriteInterrupted, recoverBatch } from "@/lib/write-request";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useI18n } from "./i18n-provider";
import { ImportReviewControls } from "./import-review-controls";
import { ManualAdjustmentPanel } from "./manual-adjustment-panel";
import { entities } from "@/lib/entities";
import { canEdit } from "@/lib/permissions";
import { canEditEngineeringTeam, engineeringTeamIds } from "@/lib/engineering-access";
import { engineeringTeams } from "@/lib/engineering";
import { engineeringWorkbookContentType, engineeringUploadHeaders, engineeringWorkbookMaxBytes } from "@/lib/engineering-upload";
import { readImportResponse } from "@/lib/import-response";
import { isMessageKey } from "@/lib/i18n";
import { pagePath } from "@/lib/routes";
import type { ImportBatch, User } from "@/lib/types";
import commercial from "./commercial.module.css";

type BatchSummary = Pick<ImportBatch, "id" | "fileName" | "status" | "revision" | "entityIds" | "submittedAt"> & {
  engineeringSnapshot?: Pick<NonNullable<ImportBatch["engineeringSnapshot"]>, "teamId" | "reportDate">;
};
type SalesPeriod = { entityId: string; year: number; week: number };
type ImportStatus = {
  storage: { writable: boolean; message?: string };
  salesPeriods: SalesPeriod[];
  engineeringWorkbookMaxBytes?: number;
};

export function ImportPortal({
  currentUser,
  onClose,
  onPublished,
  engineering = false,
}: {
  currentUser: User;
  onClose: () => void;
  onPublished: () => void;
  writable: boolean;
  engineering?: boolean;
}) {
  const { tr, display, locale } = useI18n();
  const [mode, setMode] = useState<"upload" | "manual" | "history" | "review">(
    "upload",
  );
  const [batches, setBatches] = useState<BatchSummary[]>([]),
    [review, setReview] = useState<ImportBatch | null>(null);
  const [pending, setPending] = useState(false),
    [historyLoading, setHistoryLoading] = useState(true),
    [error, setError] = useState("");
  const [canWrite, setCanWrite] = useState<boolean | null>(null);
  const [storageMessage, setStorageMessage] = useState("import.storage");
  const [storageError, setStorageError] = useState("");
  const [storageCheck, setStorageCheck] = useState(0);
  const [maxEngineeringBytes, setMaxEngineeringBytes] = useState(engineeringWorkbookMaxBytes);
  const [publicationRevision, setPublicationRevision] = useState(0);
  const [sourceKind, setSourceKind] = useState("");
  const editableTeams = engineeringTeamIds.filter((id) => canEditEngineeringTeam(currentUser, id));
  const [team, setTeam] = useState<string>(editableTeams.length === 1 ? editableTeams[0] : "");
  const [reportDate, setReportDate] = useState("");
  const [salesPeriods, setSalesPeriods] = useState<SalesPeriod[]>([]);
  const running = useRef(false),
    panel = useRef<HTMLElement>(null);
  const editable = engineering ? editableTeams.length > 0 : entities.some((e) => canEdit(currentUser, e));
  const kind = engineering ? "?kind=engineering" : "";
  const batchUrl = (query: string) => `/api/import/batches?${query}${engineering ? "&kind=engineering" : ""}`;
  const sizeParams = { maxMiB: maxEngineeringBytes / (1024 * 1024) };
  const errorText = (message: string) => isMessageKey(message) ? tr(message, sizeParams) : display(message);
  const [historyError, setHistoryError] = useState(false);
  const historyRequest = useRef(0);
  async function load() {
    const request = ++historyRequest.current;
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      const result = await readImportResponse<{ batches: BatchSummary[] }>(await fetch(batchUrl("summary=1")), { fallback: "import.loadError" });
      if (request === historyRequest.current) setBatches(result.batches);
    } catch {
      if (request === historyRequest.current) setHistoryError(true);
    } finally {
      if (request === historyRequest.current) setHistoryLoading(false);
    }
  }
  useEffect(() => {
    if(mode==="history") void load();
  }, [publicationRevision, engineering, mode]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/import/status${kind}`, { signal: controller.signal })
      .then((response) => readImportResponse<ImportStatus>(response))
      .then((result) => {
        if (!controller.signal.aborted) {
          setStorageError("");
          setCanWrite(result.storage.writable);
          setStorageMessage(result.storage.message ?? "import.storage");
          setSalesPeriods(result.salesPeriods);
          if (result.engineeringWorkbookMaxBytes !== undefined)
            setMaxEngineeringBytes(result.engineeringWorkbookMaxBytes);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setStorageError(e instanceof TypeError ? "import.requestError" : e.message);
      });
    return () => controller.abort();
  }, [publicationRevision, kind, storageCheck]);
  useEffect(() => {
    if (mode === "review") panel.current?.focus({ preventScroll: true });
  }, [review?.id, mode]);
  function show(batch: ImportBatch) {
    setReview(batch);
    setMode("review");
    setError("");
  }
  async function openBatch(id: string) {
    setPending(true);
    setError("");
    try {
      const result = await readImportResponse<{ batch: ImportBatch }>(
        await fetch(batchUrl("id=" + encodeURIComponent(id))),
      );
      show(result.batch);
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "import.requestError"
          : (e as Error).message,
      );
    } finally {
      setPending(false);
    }
  }
  async function upload(file: File) {
    if (running.current) return;
    if (!engineering && editableTeams.length > 0 && /项目组?周报管理看板/.test(file.name)) {
      setError("engineering.useImport");
      return;
    }
    running.current = true;
    setPending(true);
    setError("");
    try {
      const request: RequestInit = { method: "POST" };
      if (engineering) {
        const contentType = engineeringWorkbookContentType(file.name);
        if (file.size === 0 || !contentType) throw new Error("engineering.importFile");
        const oversized = file.size > maxEngineeringBytes;
        if (oversized) {
          const { repackEngineeringUpload } = await import("@/lib/engineering-repack");
          request.body = await repackEngineeringUpload(file, maxEngineeringBytes);
        } else request.body = file;
        request.headers = {
          "Content-Type": contentType,
          [engineeringUploadHeaders.fileName]: encodeURIComponent(file.name),
          [engineeringUploadHeaders.team]: team,
          [engineeringUploadHeaders.reportDate]: reportDate,
          ...(oversized && { [engineeringUploadHeaders.originalBytes]: String(file.size) }),
        };
      } else {
        const form = new FormData();
        form.set("file", file);
        if (sourceKind) form.set("sourceKind", sourceKind);
        request.body = form;
      }
      const result = await readImportResponse<{ batch: ImportBatch }>(
        await writeRequest(`/api/import/analyze${kind}`, request, {
          valid: body => body.ok === true && !!body.batch,
          recover: receipt => recoverBatch(receipt.batchId, engineering),
        }),
        { engineeringUpload: engineering },
      );
      show(result.batch);
      void load();
    } catch (e) {
      if (e instanceof WriteInterrupted) return;
      setError(
        e instanceof TypeError
          ? "import.requestError"
          : (e as Error).message,
      );
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return (
    <section className="apac-workspace import-workspace">
      <header className={commercial.header}>
        <div>
          <p className="panel-kicker">{tr("import.center")}</p>
          <h1>{tr("import.title")}</h1>
          <p>{tr(mode==="manual"?"ux.manual":mode==="history"?"ux.history":"review.steps")}</p>
        </div>
        <button className="apac-button" onClick={onClose}>
          {tr("common.backDashboard")}
        </button>
      </header>
      <div
        className="import-mode-tabs"
        role="group"
        aria-label={tr("import.center")}
      >
        {(["upload", "manual", "history"] as const).filter((item) => !engineering || item !== "manual").map((m) => (
          <button
            className="apac-button"
            key={m}
            disabled={pending}
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m);
              setError("");
            }}
          >
            {tr(
              m === "upload"
                ? "import.upload"
                : m === "manual"
                  ? "adjust.title"
                  : "import.revisions",
            )}
          </button>
        ))}
      </div>
      {canWrite === null && !storageError && <p role="status">{tr("intake.checkStorage")}</p>}
      {storageError && (
        <div className="apac-notice">
          <p role="alert">{errorText(storageError)}</p>
          <button type="button" className="apac-button" onClick={() => {
            setStorageError("");
            setCanWrite(null);
            setStorageCheck((attempt) => attempt + 1);
          }}>
            {tr("import.retryStorage")}
          </button>
        </div>
      )}
      {canWrite === false && (
        <p className="apac-notice">{errorText(storageMessage)}</p>
      )}
      {error && (
        <p className="ui-feedback error" role="alert">
          {errorText(error)}
        </p>
      )}
      {pending && (
        <p className="ui-feedback" role="status">
          <LoaderCircle size={16} className="ui-spinner" />
          {tr("import.analyzing")}
        </p>
      )}
      {mode === "upload" && (
        <section className="panel">
          <h2>{tr("import.upload")}</h2>
          {engineering ? (
            <>
              <p>{tr("engineering.importHelp", sizeParams)}</p>
              <p className="muted">{tr("engineering.importRepackHelp")}</p>
              <label className="filter-field">
                {tr("engineering.team")}
                <select value={team} disabled={pending} onChange={(event) => setTeam(event.target.value)}>
                  <option value="">—</option>
                  {editableTeams.map((id) => <option key={id} value={id}>{engineeringTeams[id]}</option>)}
                </select>
              </label>
              <label className="filter-field">
                {tr("engineering.reportDate")}
                <input type="date" value={reportDate} disabled={pending} onChange={(event) => setReportDate(event.target.value)} />
              </label>
            </>
          ) : (
            <>
              <p>{tr("intake.supported")}</p>
              {editableTeams.length > 0 && (
                <p>
                  <a href={`${pagePath(locale, "imports")}?from=engineering-dashboard`}>
                    {tr("engineering.openImport")}
                  </a>
                </p>
              )}
              <p className="muted">{tr("intake.independent")}</p>
              <label className="filter-field">
                {tr("target.importKind")}
                <select value={sourceKind} disabled={pending} onChange={(event) => setSourceKind(event.target.value)}>
                  <option value="">{tr("target.autoDetect")}</option>
                  <option value="monthly-target">{tr("target.monthly")}</option>
                </select>
              </label>
            </>
          )}
          <label className="upload-zone">
            {tr(engineering ? "engineering.importChoose" : "import.choose")}
            <input
              type="file"
              accept={engineering ? ".xlsx,.xlsm" : ".xlsx"}
              disabled={canWrite !== true || pending || !editable || (engineering && (!team || !reportDate))}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
                e.target.value = "";
              }}
            />
          </label>
        </section>
      )}
      {!engineering && mode === "manual" && (
        <ManualAdjustmentPanel
          user={currentUser}
          writable={canWrite === true}
          salesPeriods={salesPeriods}
          onCreated={(b) => {
            show(b);
            void load();
          }}
        />
      )}
      {mode === "review" && review && (
        <section
          className="panel review-panel"
          ref={panel}
          tabIndex={-1}
          aria-label={tr("import.reviewStep")}
        >
          <h2>{review.fileName}</h2>
          {review.status === "review" && <p role="status" className="apac-notice">{tr("write.draft")}</p>}
          <p>
            {review.engineeringSnapshot
              ? `${engineeringTeams[review.engineeringSnapshot.teamId]} · ${review.engineeringSnapshot.reportDate}`
              : review.entityIds
              .map((id) => entities.find((e) => e.id === id)?.code ?? id)
              .join(" / ")}{" "}
            · {display(review.sourceType)} ·{" "}
            {new Date(review.submittedAt).toLocaleString(locale)}
          </p>
          {review.teamActualData && (
            <p>
              {tr("teamActual.importSummary", {
                year: review.teamActualData.year,
                month: review.teamActualData.month,
                count: review.teamActualData.rows.length,
              })}
            </p>
          )}
          <ImportReviewControls
            key={review.id + review.status}
            batch={review}
            user={currentUser}
            writable={canWrite === true}
            onComplete={(b) => {
              setReview(b);
              setPublicationRevision((v) => v + 1);
              onPublished();
            }}
          />
        </section>
      )}
      {mode === "history" && (
        <section className="panel">
          <h2>{tr("import.revisions")}</h2>
          <p>{tr("intake.restoreHelp")}</p>
          {historyError && <p role="alert">{tr("write.history")}</p>}
          {historyLoading ? (
            <p role="status">{tr("import.historyLoading")}</p>
          ) : !batches.length && !historyError ? (
            <p>{tr("import.empty")}</p>
          ) : (
            batches.map((b) => (
              <button
                key={b.id}
                className="batch-row"
                disabled={pending}
                onClick={() => void openBatch(b.id)}
              >
                <strong>{b.fileName}</strong>
                <span>
                  {b.engineeringSnapshot
                    ? `${engineeringTeams[b.engineeringSnapshot.teamId]} · ${b.engineeringSnapshot.reportDate}`
                    : b.entityIds
                    .map((id) => entities.find((e) => e.id === id)?.code ?? id)
                    .join(" / ")}
                </span>
                <span>
                  {display(b.status)}
                  {b.revision
                    ? ` · ${tr("notes.revision", { revision: b.revision })}`
                    : ""}
                </span>
                <small>{new Date(b.submittedAt).toLocaleString(locale)}</small>
              </button>
            ))
          )}
          <button
            className="apac-button"
            disabled={historyLoading}
            onClick={() => void load()}
          >
            {tr("common.retry")}
          </button>
        </section>
      )}
    </section>
  );
}

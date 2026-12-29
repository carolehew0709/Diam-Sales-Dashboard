"use client";

import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  FilePlus2,
  Pencil,
  Link2,
  RefreshCw,
  Search,
  Send,
  Truck,
  X,
} from "lucide-react";
import {
  freightCargoFields,
  freightLineLabel,
  freightModeLabel,
  freightFeeCheck,
  freightMinorUnits,
  freightMoney,
  freightTotal,
  type FreightInquiry,
  type FreightReviewFees,
  type FreightStaffAssignment,
} from "@/lib/freight-quote";
import { isMessageKey } from "@/lib/i18n";
import { ExportAccess } from "./export-access";
import { FreightFeePicker, FreightInquiryForm } from "./freight-inquiry-form";
import { freightError, freightRequest } from "./freight-http";
import { useI18n } from "./i18n-provider";
import styles from "./freight-quote.module.css";

type StaffData = {
  inquiries: FreightInquiry[];
  assignments: FreightStaffAssignment[];
  editableEntities: { id: string; code: string }[];
  guestEnabled: boolean;
  writable: boolean;
};
type StaffResponse = {
  inquiry?: FreightInquiry;
  reused?: boolean;
  assignment?: FreightStaffAssignment;
  code?: string;
};

export default function FreightQuoteWorkspace() {
  const { tr, display, locale } = useI18n();
  const canExport = useContext(ExportAccess);
  const [data, setData] = useState<StaffData>();
  const [selectedId, setSelectedId] = useState("");
  const [assignmentId, setAssignmentId] = useState("");
  const [form, setForm] = useState<"create" | FreightInquiry>();
  const editing = form === "create" ? undefined : form;
  const [inviting, setInviting] = useState(false);
  const [invitation, setInvitation] = useState<{
    link: string;
    code: string;
    id: string;
  }>();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selected =
    data?.inquiries.find((item) => item.id === selectedId) ??
    data?.inquiries[0];
  const assignments = useMemo(
    () =>
      data?.assignments.filter((item) => item.inquiryId === selected?.id) ?? [],
    [data, selected?.id],
  );
  const inviteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { inquiryId } of data?.assignments ?? [])
      counts.set(inquiryId, (counts.get(inquiryId) ?? 0) + 1);
    return counts;
  }, [data]);
  const viewed =
    assignments.find((item) => item.id === assignmentId) ??
    assignments.find((item) => item.status === "submitted") ??
    assignments[0];
  const latest = viewed?.revisions.at(-1);
  const editable =
    !!data?.writable &&
    data.editableEntities.some((item) => item.id === selected?.entityId);
  const filtered =
    data?.inquiries.filter((item) =>
      [item.project, item.origin, item.destination, item.customer].some((v) =>
        v.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    ) ?? [];
  const submitted = assignments.flatMap((assignment) => {
    const revision = assignment.revisions.at(-1);
    return revision
      ? [
          {
            id: assignment.id,
            contact: assignment.contact,
            lines: revision.lines.filter((line) => line.amount !== ""),
          },
        ]
      : [];
  });
  const comparisonDiffers =
    new Set(
      submitted.map(({ lines }) => lines.map(({ feeId }) => feeId).join(",")),
    ).size > 1;

  useEffect(() => {
    const controller = new AbortController();
    freightRequest<StaffData>("/api/freight", undefined, controller.signal)
      .then(setData)
      .catch((reason) => {
        if (!controller.signal.aborted) setError(freightError(reason));
      });
    return () => controller.abort();
  }, []);

  function message(key: string) {
    return isMessageKey(key) ? tr(key) : display(key);
  }

  async function run(input: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    setInvitation(undefined);
    try {
      const result = await freightRequest<StaffResponse>("/api/freight", input);
      if (result.inquiry) {
        const created = result.inquiry;
        setData(
          (previous) =>
            previous && {
              ...previous,
              inquiries: [created, ...previous.inquiries.filter((item) => item.id !== created.id)],
            },
        );
        setSelectedId(created.id);
        setSearch("");
        setForm(undefined);
        setNotice(input.action === "updateInquiry" ? "freight.inquiryUpdated" : result.reused ? "freight.inquiryReused" : "freight.inquiryCreated");
      }
      if (result.assignment) {
        const next = result.assignment;
        setData(
          (previous) =>
            previous && {
              ...previous,
              assignments: previous.assignments.some(
                (item) => item.id === next.id,
              )
                ? previous.assignments.map((item) =>
                    item.id === next.id ? next : item,
                  )
                : [...previous.assignments, next],
            },
        );
        setAssignmentId(next.id);
        if (result.code) {
          const link =
            window.location.origin +
            "/" +
            locale +
            "/freight-offer#access=" +
            result.code;
          setInvitation({ id: next.id, link, code: result.code });
          setInviting(false);
        } else if (input.action === "revoke") {
          setInvitation(undefined);
          setNotice("freight.revoked");
        } else if (input.action === "confirm" || input.action === "return") {
          setNotice(
            input.action === "confirm"
              ? "freight.confirmedNotice"
              : "freight.returnedNotice",
          );
        }
      }
    } catch (reason) {
      setError(freightError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      setInvitation(undefined);
      setData(await freightRequest<StaffData>("/api/freight"));
      if (editing) setForm(undefined);
      setInviting(false);
    } catch (reason) {
      setError(freightError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function download(id: string, format: "pdf" | "xlsx") {
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({ id, format, locale });
      const response = await fetch("/api/freight/export?" + query);
      if (!response.ok) throw new Error("Download failed");
      const file = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = file;
      link.download =
        response.headers
          .get("content-disposition")
          ?.match(/filename="([^"]+)"/)?.[1] ?? "Freight-Quotation." + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(file), 1000);
    } catch {
      setError("freight.downloadError");
    } finally {
      setBusy(false);
    }
  }

  function replaceLink(assignment: FreightStaffAssignment) {
    if (Date.parse(assignment.inviteExpiresAt) > Date.now() &&
        !window.confirm(tr("freight.replaceWarning", { contact: assignment.contact }))) return;
    void run({ action: "rotate", id: assignment.id });
  }

  function selectInquiry(id: string) {
    if(matchMedia("(max-width:900px)").matches)requestAnimationFrame(()=>document.getElementById("ux-inquiry")?.scrollIntoView());
    setSelectedId(id);
    setAssignmentId("");
    setForm(undefined);
    setInviting(false);
    setInvitation(undefined);
    setNotice("");
    setError("");
  }

  return (
    <main className={styles.workspace}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.kicker}>{tr("departments.logistics")}</p>
          <h1>{tr("freight.title")}</h1>
          <p>{tr("freight.staffIntro")}</p>
        </div>
        <div className={styles.heroIcon} aria-hidden="true">
          <Truck size={36} strokeWidth={1.4} />
        </div>
      </section>
      <div className={styles.workspaceGrid}>
        <aside id="ux-inquiries" className={styles.inquiryList}>
          <div className={styles.listHeader}>
            <h2>{tr("freight.inquiries")}</h2>
            <button
              className={styles.iconButton}
              title={tr("freight.refresh")}
              aria-label={tr("freight.refresh")}
              type="button"
              disabled={busy}
              onClick={() => void refresh()}
            >
              <RefreshCw size={16} />
            </button>
          </div>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("freight.search")}
              aria-label={tr("freight.search")}
            />
          </label>
          {!!data?.editableEntities.length && data.writable && (
            <button
              className={styles.primary}
              disabled={busy}
              onClick={() => {
                setForm("create");
                setNotice("");
                setError("");
                setInviting(false);
                setInvitation(undefined);
              }}
            >
              <FilePlus2 size={17} />
              {tr("freight.newInquiry")}
            </button>
          )}
          {!data ? (
            <p className={styles.muted} role="status">
              {tr("freight.loading")}
            </p>
          ) : filtered.length ? (
            <div className={styles.listItems}>
              {filtered.map((item) => (
                <button
                  type="button"
                  className={styles.listItem}
                  key={item.id}
                  aria-pressed={form !== "create" && item.id === selected?.id}
                  disabled={busy}
                  onClick={() => selectInquiry(item.id)}
                >
                  <span className={styles.jobHeading}>
                    <strong>{item.project}</strong>
                    <span>{inviteCounts.has(item.id)
                      ? tr("freight.inviteCount", { count: inviteCounts.get(item.id)! })
                      : tr("freight.noInvite")}</span>
                  </span>
                  <small>
                    {item.origin} <ArrowRight size={12} aria-hidden="true" />{" "}
                    {item.destination}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <p className={styles.muted}>
              {tr(search ? "freight.noMatch" : "freight.noInquiry")}
            </p>
          )}
        </aside>
        <div className={styles.stack} id="ux-inquiry">
          <button type="button" className="apac-button ux-mobile" onClick={()=>{const row=document.querySelector<HTMLElement>('#ux-inquiries [aria-pressed="true"]');(row??document.getElementById('ux-inquiries'))?.scrollIntoView({block:"center"});row?.focus({preventScroll:true})}}>↑ {tr("freight.inquiries")}</button>
          {error && (
            <p className={styles.error} role="alert">
              {message(error)}{" "}
              {(error === "freight.versionConflict" || error === "freight.inquiryLocked") && (
                <button
                  className={styles.secondary}
                  type="button"
                  onClick={() => void refresh()}
                >
                  {tr("freight.reload")}
                </button>
              )}
            </p>
          )}
          {notice && (
            <p className={styles.success} role="status">
              {message(notice)}
            </p>
          )}
          {form && data ? (
            <FreightInquiryForm
              key={editing?.id ?? "create"}
              initial={editing}
              entities={data.editableEntities}
              busy={busy}
              onSave={(input) => void run(editing
                ? { ...input, action: "updateInquiry", id: editing.id, version: editing.version ?? 1 }
                : { ...input, action: "create" })}
              onClose={() => { setForm(undefined); setError(""); }}
            />
          ) : selected && data ? (
            <>
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <p className={styles.kicker}>
                      {tr("freight.inquiryDetails")}
                    </p>
                    <h2>{selected.project}</h2>
                    <p className={styles.routeLine}>
                      {selected.origin}
                      <ArrowRight size={16} aria-hidden="true" />
                      {selected.destination}
                    </p>
                  </div>
                  <div className={styles.actions}>
                    {editable && !assignments.length && (
                      <button type="button" className={styles.secondary} disabled={busy}
                        onClick={() => {
                          setForm(selected);
                          setInviting(false);
                          setError("");
                          setNotice("");
                        }}>
                        <Pencil size={16} />
                        {tr("freight.editInquiry")}
                      </button>
                    )}
                    {editable && data.guestEnabled && (
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => setInviting(!inviting)}
                      >
                        <Send size={16} />
                        {tr("freight.invite")}
                      </button>
                    )}
                  </div>
                </div>
                <dl className={styles.facts}>
                  <div>
                    <dt>{tr("common.customer")}</dt>
                    <dd>{selected.customer}</dd>
                  </div>
                  <div>
                    <dt>{tr("freight.mode")}</dt>
                    <dd>{freightModeLabel(tr(`freight.mode.${selected.mode}`), selected)}</dd>
                  </div>
                  <div>
                    <dt>{tr("freight.incoterm")}</dt>
                    <dd>{selected.incoterm}</dd>
                  </div>
                  <div>
                    <dt>{tr("freight.currency")}</dt>
                    <dd>{selected.currency}</dd>
                  </div>
                  <div>
                    <dt>{tr("freight.ddc")}</dt>
                    <dd>
                      {tr(
                        selected.ddcServiceFee
                          ? "freight.ddcIncluded"
                          : "freight.waived",
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{tr("freight.risk")}</dt>
                    <dd>
                      {tr(
                        selected.riskSurcharge
                          ? "freight.riskIncluded"
                          : "freight.waived",
                      )}
                    </dd>
                  </div>
                  {freightCargoFields.map((key) => selected[key] && (
                    <div key={key}>
                      <dt>{tr(`freight.${key}`)}</dt>
                      <dd>{selected[key]}</dd>
                    </div>
                  ))}
                </dl>
                {!data.guestEnabled && (
                  <p className={styles.muted}>{tr("freight.guestDisabled")}</p>
                )}
              </section>
              {inviting && (
                <InvitationForm
                  key={selected.id}
                  inquiry={selected}
                  busy={busy}
                  onClose={() => setInviting(false)}
                  onSubmit={(contact, feeIds) =>
                    void run({
                      action: "invite",
                      inquiryId: selected.id,
                      inquiryVersion: selected.version ?? 1,
                      contact,
                      feeIds,
                    })
                  }
                />
              )}
              {invitation && viewed && invitation.id === viewed.id && editable && data.guestEnabled && (
                <InvitationDialog
                  assignment={viewed}
                  link={invitation.link}
                  code={invitation.code}
                  onClose={() => setInvitation(undefined)}
                />
              )}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h2>{tr("freight.responses")}</h2>
                  <span className={styles.count}>{assignments.length}</span>
                </div>
                {comparisonDiffers && (
                  <p className={styles.muted}>{tr("freight.difference")}</p>
                )}
                {assignments.length ? (
                  <div className={styles.responseList}>
                    {assignments.map((assignment) => {
                      const revision = assignment.revisions.at(-1);
                      const active = Date.parse(assignment.inviteExpiresAt) > Date.now();
                      return (
                        <div className={styles.participant} key={assignment.id}>
                          <button
                            className={styles.response}
                            type="button"
                            disabled={busy}
                            aria-pressed={viewed?.id === assignment.id}
                            onClick={() => setAssignmentId(assignment.id)}
                          >
                            <strong>{assignment.contact}</strong>
                            <span className={styles.status} data-status={assignment.status}>
                              {tr(`freight.${assignment.status}`)}
                            </span>
                            <b>
                              {revision
                                ? freightMoney(freightTotal(revision.lines), selected.currency)
                                : "—"}
                            </b>
                          </button>
                          {editable && data.guestEnabled && (
                            <button
                              className={styles.shareLink}
                              type="button"
                              disabled={busy}
                              aria-label={`${tr(active ? "freight.shareLink" : "freight.renew")} · ${assignment.contact}`}
                              onClick={() => active
                                ? void run({ action: "link", id: assignment.id })
                                : replaceLink(assignment)}
                            >
                              <Link2 size={16} aria-hidden />
                              {tr(active ? "freight.shareLink" : "freight.renew")}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className={styles.muted}>{tr("freight.responseEmpty")}</p>
                )}
                {submitted.length > 1 && (
                  <details className={styles.history}>
                    <summary>{tr("freight.compare")}</summary>
                    <div className={styles.comparison} tabIndex={0}>
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">{tr("freight.columnItem")}</th>
                            {submitted.map(({ id, contact }) => (
                              <th scope="col" key={id}>
                                {contact}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {selected.feeIds
                            .filter((feeId) =>
                              submitted.some(({ lines }) =>
                                lines.some((line) => line.feeId === feeId),
                              ),
                            )
                            .map((feeId) => (
                              <tr key={feeId}>
                                <th scope="row">
                                  {tr(`freight.fee.${feeId}`)}
                                </th>
                                {submitted.map(({ id, lines }) => {
                                  const line = lines.find(
                                    (item) => item.feeId === feeId,
                                  );
                                  return (
                                    <td
                                      key={id}
                                      title={line?.name || undefined}
                                    >
                                      {line
                                        ? freightMoney(
                                            freightTotal([line]),
                                            selected.currency,
                                          )
                                        : "—"}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )}
              </section>
              {viewed && (
                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <div>
                      <h2>{viewed.contact}</h2>
                      {latest && (
                        <p>
                          {tr("freight.revision", { version: latest.number })} ·{" "}
                          {tr("freight.validUntil")} {latest.validUntil}
                        </p>
                      )}
                    </div>
                    {editable && data.guestEnabled && (
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={styles.secondary}
                          disabled={busy}
                          onClick={() => replaceLink(viewed)}
                        >
                          {tr("freight.rotate")}
                        </button>
                        {Date.parse(viewed.inviteExpiresAt) > Date.now() && (
                          <button
                            type="button"
                            className={styles.secondary}
                            disabled={busy}
                            onClick={() =>
                              void run({ action: "revoke", id: viewed.id })
                            }
                          >
                            {tr("freight.revoke")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {latest && (
                    <ul className={styles.reviewLines}>
                      {latest.lines.map((line) => (
                        <li key={line.feeId}>
                          <span>
                            <strong>
                              {freightLineLabel(tr(`freight.fee.${line.feeId}`), line.name)}
                            </strong>
                            {line.note && <small>{line.note}</small>}
                          </span>
                          <b>
                            {line.amount === ""
                              ? "—"
                              : freightMoney(
                                  freightTotal([line]),
                                  selected.currency,
                                )}
                          </b>
                        </li>
                      ))}
                    </ul>
                  )}
                  {latest && (
                    <div className={styles.reviewTotal}>
                      <span>{tr("freight.total")}</span>
                      <strong>
                        {freightMoney(
                          freightTotal(latest.lines),
                          selected.currency,
                        )}
                      </strong>
                    </div>
                  )}
                  {viewed.revisions.length > 1 && (
                    <details className={styles.history}>
                      <summary>{tr("freight.history")}</summary>
                      {viewed.revisions.map((revision) => (
                        <div key={revision.number}>
                          <p>
                            <strong>
                              {tr("freight.revision", {
                                version: revision.number,
                              })}
                            </strong>{" "}
                            ·{" "}
                            {freightMoney(
                              freightTotal(revision.lines),
                              selected.currency,
                            )}
                            {revision.review?.note &&
                              " · " + revision.review.note}
                          </p>
                          <ul className={styles.reviewLines}>
                            {revision.lines
                              .filter((line) => line.amount !== "")
                              .map((line) => (
                                <li key={line.feeId}>
                                  <span>
                                    {freightLineLabel(tr(`freight.fee.${line.feeId}`), line.name)}
                                  </span>
                                  <b>
                                    {freightMoney(
                                      freightTotal([line]),
                                      selected.currency,
                                    )}
                                  </b>
                                </li>
                              ))}
                          </ul>
                        </div>
                      ))}
                    </details>
                  )}
                  {latest && viewed.status === "submitted" && editable && (
                    <ReviewForm
                      key={viewed.id + "-" + viewed.version}
                      inquiry={selected}
                      total={freightTotal(latest.lines)}
                      busy={busy}
                      onReview={(action, note, fees) =>
                        void run({
                          action,
                          note,
                          fees,
                          id: viewed.id,
                          version: viewed.version,
                        })
                      }
                    />
                  )}
                  {latest?.review?.fees && (
                    <FeeCheck
                      fees={latest.review.fees}
                      total={freightTotal(latest.lines)}
                      currency={selected.currency}
                    />
                  )}
                  {viewed.status === "confirmed" && canExport && (
                    <div className={styles.endActions}>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void download(viewed.id, "xlsx")}
                      >
                        <Download size={16} />
                        {tr("freight.downloadExcel")}
                      </button>
                      <button
                        type="button"
                        className={styles.primary}
                        disabled={busy}
                        onClick={() => void download(viewed.id, "pdf")}
                      >
                        <Download size={16} />
                        {tr("freight.downloadPdf")}
                      </button>
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            data && (
              <section className={styles.empty}>
                <Truck size={34} />
                <h2>{tr("freight.noInquiry")}</h2>
              </section>
            )
          )}
        </div>
      </div>
    </main>
  );
}

function InvitationDialog({
  assignment, link, code, onClose,
}: {
  assignment: FreightStaffAssignment;
  link: string;
  code: string;
  onClose: () => void;
}) {
  const { tr, locale } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [manualCode, setManualCode] = useState(false);
  const [feedback, setFeedback] = useState<"freight.copied" | "freight.manualCopy">();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (feedback === "freight.manualCopy") field.current?.select();
  }, [feedback, manualCode]);

  async function copy(asCode: boolean) {
    setManualCode(asCode);
    try {
      await navigator.clipboard.writeText(asCode ? code : link);
      setFeedback("freight.copied");
    } catch {
      setFeedback("freight.manualCopy");
      field.current?.focus();
      field.current?.select();
    }
  }

  return (
    <dialog ref={dialog} className={styles.notice} onClose={onClose} aria-labelledby="invite-title">
      <div className={styles.panelHeader}>
        <div>
          <h2 id="invite-title">{tr("freight.inviteReady", { contact: assignment.contact })}</h2>
          <p>{tr("freight.expires", { date: new Date(assignment.inviteExpiresAt).toLocaleString(locale) })}</p>
        </div>
        <button type="button" className={styles.iconButton}
          onClick={() => dialog.current?.close()} aria-label={tr("freight.close")}>
          <X size={18} />
        </button>
      </div>
      <input ref={field} className={styles.inviteLink} readOnly
        value={manualCode && feedback === "freight.manualCopy" ? code : link}
        aria-label={tr(manualCode && feedback === "freight.manualCopy" ? "freight.inviteCode" : "freight.shareLink")}
        onFocus={(event) => event.currentTarget.select()} />
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => void copy(false)}>
          <Copy size={15} /> {tr("freight.copyInvite")}
        </button>
        <button type="button" className={styles.secondary} onClick={() => void copy(true)}>
          {tr("freight.copyCode")}
        </button>
      </div>
      <p className={styles.muted} role="status">{tr(feedback ?? "freight.inviteHint")}</p>
    </dialog>
  );
}

function InvitationForm({
  inquiry,
  busy,
  onClose,
  onSubmit,
}: {
  inquiry: FreightInquiry;
  busy: boolean;
  onClose: () => void;
  onSubmit: (contact: string, fees: FreightInquiry["feeIds"]) => void;
}) {
  const { tr } = useI18n();
  const [contact, setContact] = useState("");
  const [fees, setFees] = useState(inquiry.feeIds);
  return (
    <form
      className={styles.panel}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(contact, fees);
      }}
    >
      <div className={styles.panelHeader}>
        <h2>{tr("freight.inviteHeading")}</h2>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={tr("common.cancel")}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      <label className={styles.field}>
        {tr("freight.contact")}
        <input
          required
          maxLength={100}
          value={contact}
          onChange={(event) => setContact(event.target.value)}
        />
      </label>
      <FreightFeePicker
        allowed={inquiry.feeIds}
        selected={fees}
        onChange={setFees}
      />
      <div className={styles.endActions}>
        <button className={styles.primary} disabled={busy || !fees.length}>
          {tr("freight.createInvite")}
          <ArrowRight size={16} />
        </button>
      </div>
    </form>
  );
}

function FeeCheck({
  fees,
  total,
  currency,
}: {
  fees: FreightReviewFees;
  total: number;
  currency: FreightInquiry["currency"];
}) {
  const { tr } = useI18n();
  const check = freightFeeCheck(total, fees);
  return (
    <dl className={styles.facts}>
      <div>
        <dt>{tr("freight.ddc")}</dt>
        <dd>
          {fees.ddc ? freightMoney(check.ddc, currency) : tr("freight.waived")}
        </dd>
      </div>
      <div>
        <dt>{tr("freight.risk")}</dt>
        <dd>
          {fees.risk
            ? check.risk === null
              ? tr("freight.noRiskBase")
              : freightMoney(check.risk, currency)
            : tr("freight.waived")}
        </dd>
      </div>
    </dl>
  );
}

function ReviewForm({
  inquiry,
  total,
  busy,
  onReview,
}: {
  inquiry: FreightInquiry;
  total: number;
  busy: boolean;
  onReview: (
    action: "confirm" | "return",
    note: string,
    fees?: FreightReviewFees,
  ) => void;
}) {
  const { tr } = useI18n();
  const [note, setNote] = useState("");
  const [returning, setReturning] = useState(false);
  const [fees, setFees] = useState<FreightReviewFees>({
    ddc: inquiry.ddcServiceFee,
    risk: inquiry.riskSurcharge,
    riskBase: "",
  });
  const invalidBase =
    fees.risk &&
    fees.riskBase !== "" &&
    freightMinorUnits(fees.riskBase) === null;
  function submit(event: FormEvent) {
    event.preventDefault();
    onReview(
      returning ? "return" : "confirm",
      note.trim(),
      returning ? undefined : fees,
    );
  }
  return (
    <form className={styles.reviewForm} onSubmit={submit}>
      {!returning && (
        <details className={styles.history}>
          <summary>{tr("freight.reviewFees")}</summary>
          <p className={styles.muted}>{tr("freight.reviewFeesHint")}</p>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              {tr("freight.ddc")}
              <select
                value={fees.ddc ? "yes" : "no"}
                onChange={(event) =>
                  setFees({ ...fees, ddc: event.target.value === "yes" })
                }
              >
                <option value="no">{tr("freight.waived")}</option>
                <option value="yes">{tr("freight.ddcIncluded")}</option>
              </select>
            </label>
            <label className={styles.field}>
              {tr("freight.risk")}
              <select
                value={fees.risk ? "yes" : "no"}
                onChange={(event) =>
                  setFees({ ...fees, risk: event.target.value === "yes" })
                }
              >
                <option value="no">{tr("freight.waived")}</option>
                <option value="yes">{tr("freight.riskIncluded")}</option>
              </select>
            </label>
            {fees.risk && (
              <label className={styles.field} data-wide="true">
                {tr("freight.riskBase")} · {inquiry.currency}
                <input
                  inputMode="decimal"
                  maxLength={16}
                  aria-invalid={invalidBase}
                  value={fees.riskBase}
                  onChange={(event) =>
                    setFees({ ...fees, riskBase: event.target.value })
                  }
                />
                <span className={styles.muted}>
                  {tr(
                    invalidBase
                      ? "freight.validAmount"
                      : "freight.riskBaseHint",
                  )}
                </span>
              </label>
            )}
          </div>
          <FeeCheck fees={fees} total={total} currency={inquiry.currency} />
        </details>
      )}
      {returning && (
        <label className={styles.field}>
          {tr("freight.reviewNote")}
          <input
            required
            maxLength={240}
            placeholder={tr("freight.specifyChanges")}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      )}
      <div className={styles.endActions}>
        {returning ? (
          <button
            className={styles.secondary}
            type="button"
            onClick={() => setReturning(false)}
          >
            {tr("common.cancel")}
          </button>
        ) : (
          <button
            className={styles.secondary}
            type="button"
            onClick={() => setReturning(true)}
          >
            {tr("freight.returnAction")}
          </button>
        )}
        <button
          className={styles.primary}
          disabled={busy || (returning ? !note.trim() : invalidBase)}
        >
          <Check size={16} />
          {tr(returning ? "freight.returnAction" : "freight.confirm")}
        </button>
      </div>
    </form>
  );
}

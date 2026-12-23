"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Save, X } from "lucide-react";
import { useI18n } from "./i18n-provider";
import {
  registrationPermissions, registrationStage, registrationStages, type RegistrationRecord,
  type LogisticsActor, type ReviewInput, type SaveIntent,
} from "@/lib/logistics-registration";
import styles from "./shipment-register.module.css";

export function LogisticsRegistrationActions({ record, actor, disabled, onEdit, onChange }: {
  record: RegistrationRecord;
  actor: LogisticsActor;
  disabled?: boolean;
  onEdit?: () => void;
  onChange: (input: ReviewInput) => void;
}) {
  const { tr } = useI18n();
  const permissions = registrationPermissions(record.registration, actor);
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");
  const showEdit = permissions.edit && onEdit;
  if (!showEdit && !permissions.submit && !permissions.approve) return <>—</>;
  const identity = { id: record.id, version: record.version };
  return (
    <div className={styles.rowActions}>
      {returning && permissions.return ? <>
        <input maxLength={500} value={note} aria-label={tr("logistics.returnNote")}
          placeholder={tr("logistics.returnNote")} onChange={(event) => setNote(event.target.value)} />
        <button type="button" className={styles.recordLink} disabled={disabled}
          onClick={() => onChange({ ...identity, action: "return", note })}>{tr("logistics.sendBack")}</button>
        <button type="button" className={styles.recordLink} disabled={disabled}
          onClick={() => setReturning(false)}>{tr("common.cancel")}</button>
      </> : <>
        {showEdit && <button type="button" className={styles.recordLink} disabled={disabled}
          onClick={onEdit}>{tr("common.edit")}</button>}
        {(["submit", "approve", "return"] as const).filter((action) => permissions[action]).map((action) => (
          <button type="button" key={action} className={styles.recordLink} disabled={disabled}
            onClick={() => action === "return" ? setReturning(true) : onChange({ ...identity, action })}>
            {tr(`logistics.action.${action}`)}
          </button>
        ))}
      </>}
    </div>
  );
}

export function formIntent(event: FormEvent<HTMLFormElement>): SaveIntent {
  const value = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
  return value === "submit" || value === "approve" ? { intent: value } : {};
}

export function RegistrationButtons({ initial, busy }: { initial?: RegistrationRecord; busy: boolean }) {
  const { tr } = useI18n();
  const stage = initial && registrationStage(initial);
  const reviewing = initial && stage !== "draft" && stage !== "returned";
  return (
    <div className={styles.actions}>
      <button className={styles.secondary} disabled={busy} type="submit">
        <Save size={16} aria-hidden />{tr(reviewing ? "logistics.savePending" : "logistics.saveDraft")}
      </button>
      <button className={styles.primary} disabled={busy} type="submit" value={reviewing ? "approve" : "submit"}>
        {tr(reviewing ? "logistics.saveApprove" : "logistics.action.submit")}
      </button>
    </div>
  );
}

export function RegistrationStatus({ record }: { record: Pick<RegistrationRecord, "registration" | "source"> }) {
  const { tr } = useI18n();
  const stage = registrationStage(record);
  const registration = record.registration;
  return <>
    <span className={styles.status} data-status={stage}>{tr(`logistics.status.${stage}`)}</span>
    {registration && <small className={styles.owner}>{registration.ownerName}</small>}
    {registration?.returnNote && <small className={styles.returnNote}>{registration.returnNote}</small>}
  </>;
}

export function LogisticsDetails({ title, stage, onStage, onClose, children }: {
  title: string; stage: string; onStage: (value: string) => void; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { tr } = useI18n();
  useEffect(() => {
    const element = dialog.current!;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => { element.close(); document.body.style.overflow = overflow; };
  }, []);
  return (
    <dialog className={styles.detailsDialog} ref={dialog} aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className={styles.dialogBar}>
        <strong>{title}</strong>
        <label className={styles.actions}>
          {tr("logistics.registrationStatus")}
          <select value={stage} onChange={(event) => onStage(event.target.value)}>
            <option value="">{tr("logistics.allStages")}</option>
            {registrationStages.map((item) => <option key={item} value={item}>{tr(`logistics.status.${item}`)}</option>)}
          </select>
        </label>
        <button type="button" className={styles.secondary} onClick={onClose}><X size={16} />{tr("logistics.close")}</button>
      </div>
      {children}
    </dialog>
  );
}

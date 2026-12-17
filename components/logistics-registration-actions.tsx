"use client";

import { useI18n } from "./i18n-provider";
import { registrationPermissions, type LogisticsActor, type LogisticsRegistration } from "@/lib/logistics-registration";
import styles from "./shipment-register.module.css";

export function LogisticsRegistrationActions({
  record, actor, disabled, onEdit, onChange,
}: {
  record: { id: string; version: number; registration?: LogisticsRegistration };
  actor: LogisticsActor;
  disabled?: boolean;
  onEdit?: () => void;
  onChange: (input: { id: string; version: number; action: "confirm" | "return" }) => void;
}) {
  const { tr } = useI18n();
  const permissions = registrationPermissions(record.registration, actor);
  const showEdit = permissions.edit && onEdit;
  if (!showEdit && !permissions.confirm && !permissions.return) return <>—</>;
  return (
    <div className={styles.rowActions}>
      {showEdit && (
        <button type="button" className={styles.recordLink} disabled={disabled} onClick={onEdit}>
          {tr("common.edit")}
        </button>
      )}
      {(["confirm", "return"] as const).filter((action) => permissions[action]).map((action) => (
        <button
          type="button"
          key={action}
          className={styles.recordLink}
          disabled={disabled}
          onClick={() => onChange({ action, id: record.id, version: record.version })}
        >
          {tr(`logistics.action.${action}`)}
        </button>
      ))}
    </div>
  );
}

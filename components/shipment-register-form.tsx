"use client";

import { useState, type FormEvent } from "react";
import { Save, X } from "lucide-react";
import {
  portsForDestination,
  shipmentDestinations,
  shipmentFieldGroups,
  shipmentSections,
  shipmentTerms,
  shipmentWays,
  type ShipmentColumn,
  type ShipmentRecord,
  type ShipmentValues,
  type ShipmentWay,
} from "@/lib/shipment-register";
import { useI18n } from "./i18n-provider";
import styles from "./shipment-register.module.css";

export type ShipmentEntity = { id: string; code: string; edit: boolean };
export type ShipmentEntry = Pick<
  ShipmentRecord,
  "entityId" | "values" | "ways"
> &
  Partial<Pick<ShipmentRecord, "id" | "version">>;
const customPortValue = "__other__";

export function ShipmentRegisterForm({
  initial,
  entities,
  busy,
  writable,
  onClose,
  onSave,
}: {
  initial?: ShipmentRecord;
  entities: ShipmentEntity[];
  busy: boolean;
  writable: boolean;
  onClose: () => void;
  onSave: (input: ShipmentEntry) => void;
}) {
  const { tr } = useI18n();
  const [values, setValues] = useState<ShipmentValues>(initial?.values ?? {});
  const [ways, setWays] = useState<ShipmentWay[]>(initial?.ways ?? []);
  const [entityId, setEntityId] = useState(
    initial?.entityId ??
      entities.find((entity) => entity.id === "ddc" && entity.edit)?.id ??
      entities.find(({ edit }) => edit)?.id ??
      "",
  );
  const [customPort, setCustomPort] = useState(
    !!initial?.values.N &&
      !portsForDestination(initial.values.M ?? "").includes(initial.values.N),
  );
  const readOnly =
    !writable || !entities.some(({ id, edit }) => id === entityId && edit);
  const ports = portsForDestination(values.M ?? "");

  function set(column: ShipmentColumn, value: string) {
    setValues((before) => ({ ...before, [column]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    onSave({
      id: initial?.id,
      version: initial?.version,
      entityId,
      values,
      ways,
    });
  }

  return (
    <form className={styles.entry} onSubmit={submit}>
      <div className={styles.bar}>
        <div>
          <h2>
            {tr(
              initial
                ? readOnly
                  ? "shipment.details"
                  : "shipment.edit"
                : "shipment.new",
            )}
          </h2>
          {initial?.values.E && <p>{initial.values.E}</p>}
        </div>
        <button type="button" className={styles.secondary} onClick={onClose}>
          <X size={16} />
          {tr("common.cancel")}
        </button>
      </div>
      <label className={styles.field}>
        {tr("common.entity")}
        <select
          value={entityId}
          required
          disabled={busy || !!initial || readOnly}
          onChange={(event) => setEntityId(event.target.value)}
        >
          {entities
            .filter(({ id, edit }) => edit || id === entityId)
            .map(({ id, code }) => (
              <option key={id} value={id}>
                {code}
              </option>
            ))}
        </select>
      </label>
      <fieldset disabled={busy || readOnly} className={styles.entrySections}>
        {shipmentSections.map((section, index) => (
          <details
            className={styles.group}
            open={index < 2 || undefined}
            key={section}
          >
            <summary>{tr(`shipment.section.${section}`)}</summary>
            <div className={styles.formGrid}>
              {shipmentFieldGroups[section].map(([column, , kind]) => {
                const label = tr(`shipment.field.${column}`);
                if (column === "K")
                  return (
                    <fieldset className={styles.wayField} key={column}>
                      <legend>{label}</legend>
                      <div className={styles.wayChecks}>
                        {shipmentWays.map((way) => (
                          <label key={way}>
                            <input
                              type="checkbox"
                              checked={ways.includes(way)}
                              onChange={(event) =>
                                setWays((previous) =>
                                  event.target.checked
                                    ? [...previous, way]
                                    : previous.filter((item) => item !== way),
                                )
                              }
                            />
                            {way}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  );
                if (column === "J")
                  return (
                    <label className={styles.field} key={column}>
                      {label}
                      <select
                        aria-label={label}
                        name={column}
                        value={values.J ?? ""}
                        onChange={(event) => set("J", event.target.value)}
                      >
                        <option value="">—</option>
                        {shipmentTerms.map((term) => (
                          <option key={term} value={term}>
                            {term}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                if (column === "M")
                  return (
                    <label className={styles.field} key={column}>
                      {label}
                      <select
                        aria-label={label}
                        name={column}
                        value={values.M ?? ""}
                        onChange={(event) => {
                          setValues((before) => ({
                            ...before,
                            M: event.target.value,
                            N: "",
                          }));
                          setCustomPort(false);
                        }}
                      >
                        <option value="">—</option>
                        {shipmentDestinations.map((country) => (
                          <option value={country} key={country}>
                            {country}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                if (column === "N")
                  return (
                    <div className={styles.field} key={column}>
                      <label>
                        {label}
                        <select
                          aria-label={label}
                          name={column}
                          value={
                            customPort ? customPortValue : (values.N ?? "")
                          }
                          disabled={!values.M}
                          onChange={(event) => {
                            setCustomPort(
                              event.target.value === customPortValue,
                            );
                            set(
                              "N",
                              event.target.value === customPortValue
                                ? ""
                                : event.target.value,
                            );
                          }}
                        >
                          <option value="">—</option>
                          {ports.map((port) => (
                            <option key={port} value={port}>
                              {port}
                            </option>
                          ))}
                          <option value={customPortValue}>
                            {tr("shipment.customPort")}
                          </option>
                        </select>
                      </label>
                      {customPort && (
                        <label>
                          {tr("shipment.customPort")}
                          <input
                            maxLength={250}
                            value={values.N ?? ""}
                            onChange={(event) => set("N", event.target.value)}
                          />
                        </label>
                      )}
                    </div>
                  );
                if (kind === "derived")
                  return (
                    <label className={styles.field} key={column}>
                      {label}
                      <input
                        readOnly
                        value={values[column] ?? ""}
                        placeholder="—"
                      />
                      <small>{tr("shipment.carrierRule")}</small>
                    </label>
                  );
                return (
                  <label className={styles.field} key={column}>
                    {label}
                    <input
                      type={kind === "date" ? "date" : "text"}
                      inputMode={kind === "number" ? "decimal" : undefined}
                      maxLength={kind === "number" ? 26 : 250}
                      required={column === "A" || column === "E"}
                      value={values[column] ?? ""}
                      onChange={(event) => set(column, event.target.value)}
                    />
                  </label>
                );
              })}
            </div>
          </details>
        ))}
      </fieldset>
      {!readOnly && (
        <div className={styles.entryFooter}>
          <small>{tr("shipment.required")}</small>
          <button className={styles.primary} disabled={busy}>
            <Save size={16} />
            {tr("shipment.save")}
          </button>
        </div>
      )}
    </form>
  );
}

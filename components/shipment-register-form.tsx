"use client";

import { useState, type FormEvent } from "react";
import { formIntent, RegistrationButtons } from "./logistics-registration-actions";
import type { SaveIntent } from "@/lib/logistics-registration";
import { X } from "lucide-react";
import {
  portsForCountry,
  shipmentCountries,
  destinationTaxDetailColumns,
  shipmentRegisterFieldLabel,
  shipmentRegisterSections,
  shipmentExportFeeColumns,
  shipmentExportFeeKeys,
  sumShipmentValues,
  shipmentNumberFormatter,
  shipmentTerms,
  shipmentWays,
  type ShipmentColumn,
  type ShipmentRecord,
  type ShipmentRegisterKind,
  type ShipmentValues,
  type ShipmentWay,
} from "@/lib/shipment-register";
import { useI18n } from "./i18n-provider";
import styles from "./shipment-register.module.css";

export type ShipmentEntity = { id: string; code: string; edit: boolean };
export type ShipmentEntry = Pick<
  ShipmentRecord,
  "entityId" | "originCountry" | "values" | "ways"
> &
  Partial<Pick<ShipmentRecord, "id" | "version">> & SaveIntent;
const customPortValue = "__other__";

function ShipmentPortFields({
  side,
  country,
  port,
  onCountryChange,
  onPortChange,
}: {
  side: "origin" | "destination";
  country: string;
  port: string;
  onCountryChange: (country: string) => void;
  onPortChange: (port: string) => void;
}) {
  const { tr } = useI18n();
  const origin = side === "origin";
  const countryLabel = tr(
    origin ? "shipment.originCountry" : "shipment.field.M",
  );
  const portLabel = tr(origin ? "shipment.field.L" : "shipment.field.N");
  const manualLabel = tr(
    origin ? "shipment.customOriginPort" : "shipment.customPort",
  );
  const ports = portsForCountry(country);
  const [manual, setManual] = useState(() => !!port && !ports.includes(port));

  return (
    <div className={styles.routeLocation}>
      <label className={styles.field}>
        {countryLabel}
        <select
          aria-label={countryLabel}
          name={origin ? "originCountry" : "M"}
          value={country}
          onChange={(event) => {
            setManual(false);
            onCountryChange(event.target.value);
          }}
        >
          <option value="">—</option>
          {country && !shipmentCountries.includes(country) && <option value={country}>{country}</option>}
          {shipmentCountries.map((name) => (
            <option value={name} key={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        {portLabel}
        <select
          aria-label={portLabel}
          name={origin ? "L" : "N"}
          value={manual ? customPortValue : port}
          disabled={!origin && !country}
          onChange={(event) => {
            const next = event.target.value;
            setManual(next === customPortValue);
            onPortChange(next === customPortValue ? "" : next);
          }}
        >
          <option value="">—</option>
          {ports.map((name) => (
            <option value={name} key={name}>
              {name}
            </option>
          ))}
          <option value={customPortValue}>{manualLabel}</option>
        </select>
      </label>
      {manual && (
        <label className={styles.field}>
          {manualLabel}
          <input
            maxLength={250}
            value={port}
            onChange={(event) => onPortChange(event.target.value)}
          />
        </label>
      )}
    </div>
  );
}

export function ShipmentRegisterForm({
  register = "international",
  initial,
  entities,
  busy,
  writable,
  onClose,
  onSave,
}: {
  register?: ShipmentRegisterKind;
  initial?: ShipmentRecord;
  entities: ShipmentEntity[];
  busy: boolean;
  writable: boolean;
  onClose: () => void;
  onSave: (input: ShipmentEntry) => void;
}) {
  const { tr, locale } = useI18n();
  const decimalLabel = shipmentNumberFormatter(locale);
  const [editingNumber, setEditingNumber] = useState<ShipmentColumn>();
  const exportRegister = register === "international";
  const labels = exportRegister
    ? { create: "shipment.new", edit: "shipment.edit", detail: "shipment.details" } as const
    : { create: "shipment.courier.new", edit: "shipment.courier.edit", detail: "shipment.courier.details" } as const;
  const [values, setValues] = useState<ShipmentValues>(() => {
    const saved = initial?.values ?? {};
    return exportRegister && destinationTaxDetailColumns.some((column) => saved[column] !== undefined)
      ? { ...saved, BJ: undefined }
      : saved;
  });
  const computedTax = exportRegister ? sumShipmentValues([{ values }], destinationTaxDetailColumns) : null;
  const computedValues = computedTax === null ? values : { ...values, BJ: computedTax };
  const [ways, setWays] = useState<ShipmentWay[]>(initial?.ways ?? []);
  const [originCountry, setOriginCountry] = useState(
    initial?.originCountry ?? "",
  );
  const [entityId, setEntityId] = useState(
    initial?.entityId ??
      entities.find((entity) => entity.id === "ddc" && entity.edit)?.id ??
      entities.find(({ edit }) => edit)?.id ??
      "",
  );
  const readOnly =
    !writable || !entities.some(({ id, edit }) => id === entityId && edit);

  function set(column: ShipmentColumn, value: string) {
    setValues((before) => ({ ...before, [column]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    onSave({ ...formIntent(event),
      id: initial?.id,
      version: initial?.version,
      entityId,
      originCountry,
      values,
      ways,
    });
  }

  return (
    <form className={styles.entry} onSubmit={submit}>
      <div className={styles.bar}>
        <div>
          <h2>{tr(initial ? readOnly ? labels.detail : labels.edit : labels.create)}</h2>
          {initial && <p>{initial.values.E || (!exportRegister && initial.values.Q)}</p>}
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
      {initial?.source && (
        <details className={styles.group}>
          <summary>{tr("shipment.importSource")}</summary>
          <div className={styles.formGrid}>
            <p>{initial.source.file} / {initial.source.sheet} · {tr("shipment.importRow", { row: initial.source.row })}</p>
            {Object.entries(initial.source.evidence).map(([column, original]) => (
              <label key={column} className={styles.field}>{column}<span>{original}</span></label>
            ))}
          </div>
        </details>
      )}
      {initial?.registration?.returnNote && <p className={styles.muted}>{tr("logistics.returnNote")} · {initial.registration.returnNote}</p>}
      <fieldset disabled={busy || readOnly} className={styles.entrySections}>
        {shipmentRegisterSections(register).map(({ label: sectionLabel, fields }, index) => (
          <details
            className={styles.group}
            open={index < 2 || undefined}
            key={sectionLabel}
          >
            <summary>{tr(sectionLabel)}</summary>
            <div className={styles.formGrid}>
              {fields.map(([column, , kind]) => {
                const label = tr(shipmentRegisterFieldLabel(register, column));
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
                if (exportRegister && column === "L")
                  return (
                    <div className={styles.routeLocations} key={column}>
                      <ShipmentPortFields
                        side="origin"
                        country={originCountry}
                        port={values.L ?? ""}
                        onCountryChange={(country) => {
                          setOriginCountry(country);
                          set("L", "");
                        }}
                        onPortChange={(port) => set("L", port)}
                      />
                      <ShipmentPortFields
                        side="destination"
                        country={values.M ?? ""}
                        port={values.N ?? ""}
                        onCountryChange={(country) =>
                          setValues((before) => ({
                            ...before,
                            M: country,
                            N: "",
                          }))
                        }
                        onPortChange={(port) => set("N", port)}
                      />
                    </div>
                  );
                if (exportRegister && (column === "M" || column === "N")) return null;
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
                const value = computedValues[column] ?? "";
                const numeric = kind === "number";
                const calculated = exportRegister && column === "BJ" && computedTax !== null;
                return (
                  <label className={styles.field} key={column}>
                    {label}
                    <input
                      type={kind === "date" ? "date" : "text"}
                      inputMode={kind === "number" ? "decimal" : undefined}
                      maxLength={kind === "number" ? 26 : 250}
                      required={(column === "A" || (exportRegister && column === "E")) && (!initial?.source || !!initial.values[column])}
                      value={numeric && value && editingNumber !== column ? decimalLabel(value) : value}
                      readOnly={calculated}
                      onFocus={numeric && !calculated ? () => setEditingNumber(column) : undefined}
                      onBlur={numeric ? () => setEditingNumber(undefined) : undefined}
                      onChange={(event) => set(column, event.target.value)}
                    />
                  </label>
                );
              })}
            </div>
          </details>
        ))}
      </fieldset>
      {exportRegister && (
        <section className={styles.calculatedPanel} aria-label={tr("shipment.calculated.title")}>
          <h3>{tr("shipment.calculated.title")}</h3>
          <div className={styles.formGrid}>
            {shipmentExportFeeKeys.map((key) => (
              <label className={styles.field} data-total={key.startsWith("total") || undefined} key={key}>
                {tr(`shipment.calculated.${key}`)}
                <output>{decimalLabel(sumShipmentValues([{ values: computedValues }], shipmentExportFeeColumns[key]))}</output>
              </label>
            ))}
          </div>
        </section>
      )}
      {!readOnly && (
        <div className={styles.entryFooter}>
          <small>{tr(exportRegister ? "shipment.required" : "shipment.courier.required")}</small>
          <RegistrationButtons initial={initial} busy={busy} />
        </div>
      )}
    </form>
  );
}

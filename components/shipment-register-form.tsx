"use client";

import { useState, type FormEvent } from "react";
import { Save, X } from "lucide-react";
import {
  portsForCountry,
  shipmentCountries,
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
  "entityId" | "originCountry" | "values" | "ways"
> &
  Partial<Pick<ShipmentRecord, "id" | "version">>;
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
    onSave({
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
                if (column === "L")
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
                if (column === "M" || column === "N") return null;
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
                      required={(column === "A" || column === "E") && (!initial?.source || !!initial.values[column])}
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

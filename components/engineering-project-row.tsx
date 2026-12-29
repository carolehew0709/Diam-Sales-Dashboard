"use client";

import { ChevronDown, ImageOff } from "lucide-react";
import type { ReactNode } from "react";
import {
  engineeringTeams,
  type EngineeringItem,
  type EngineeringPhoto,
} from "@/lib/engineering";
import { isMessageKey } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import styles from "./engineering-list.module.css";

export type EngineeringOpenPhoto = {
  item: EngineeringItem;
  photo: EngineeringPhoto;
  previewSrc?: string;
};

export function engineeringPhotoUrl(
  { item, photo }: EngineeringOpenPhoto,
  thumb = false,
) {
  const query = new URLSearchParams({
    team: item.snapshot.teamId,
    row: item.row.id,
  });
  if (thumb) query.set("size", "thumb");
  return `/api/engineering/photos/${encodeURIComponent(photo.id)}?${query}`;
}

function loadedThumbnail(image: HTMLImageElement | null) {
  if (!image?.complete || !image.naturalWidth) return undefined;
  try {
    const preview = document.createElement("canvas");
    preview.width = image.naturalWidth;
    preview.height = image.naturalHeight;
    const context = preview.getContext("2d");
    if (!context) return undefined;
    // A photo URL is no-store. Copy the already decoded pixels without another request.
    context.drawImage(image, 0, 0);
    return preview.toDataURL("image/webp");
  } catch {
    return undefined;
  }
}

function ProjectCell({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <td
      className={`${styles.cell} ${className}`}
      role="cell"
      data-label={label}
    >
      <span className={styles.mobileLabel} aria-hidden="true">
        {label}
      </span>
      {children}
    </td>
  );
}

export function ProjectRow({
  item,
  onPhoto,
  completed,
  continuationCount = 0,
  expanded,
  onExpand,
}: {
  item: EngineeringItem;
  onPhoto: (photo: EngineeringOpenPhoto) => void;
  completed: boolean;
  continuationCount?: number;
  expanded?: boolean;
  onExpand?: () => void;
}) {
  const { tr, locale } = useI18n();
  const { row, snapshot, countdown } = item;
  const review =
    row.review.length > 0 ||
    (!row.completedDate && countdown.timing === "completed");
  const reviewReasons = row.review.map((reason) => {
    const key = `engineering.reviewReason.${reason}`;
    return isMessageKey(key) ? tr(key) : tr("engineering.review");
  });

  return (
    <tr
      className={`${styles.row}${row.projectNumber ? "" : ` ${styles.continuation}`}`}
      role="row"
    >
      <th
        className={styles.project}
        scope="row"
        role="rowheader"
        data-label={tr("engineering.projectNumber")}
      >
        <span className={styles.projectNumber}>
          {row.projectNumber ?? row.parentProjectNumber}
        </span>
        <small>{engineeringTeams[snapshot.teamId]}</small>
        {row.brand && (
          <small>{locale === "zh-CN" ? row.brand.zh : row.brand.en}</small>
        )}
        {!!row.keyProjectRows?.length && (
          <small className={styles.keyProject}>
            {tr("engineering.keyProject")}
          </small>
        )}
        {!row.projectNumber && <small>{tr("engineering.continuation")}</small>}
        {continuationCount > 0 && (
          <button
            type="button"
            className={styles.continuationButton}
            onClick={onExpand}
            aria-expanded={expanded}
          >
            <ChevronDown size={14} aria-hidden="true" />
            {tr("engineering.related")} ({continuationCount})
          </button>
        )}
      </th>
      <ProjectCell className={styles.media} label={tr("engineering.photo")}>
        <div className={styles.photos}>
          {row.photos.map((photo) => (
            <button
              key={`${photo.id}:${photo.cell}`}
              type="button"
              className={styles.photo}
              onClick={(event) =>
                onPhoto({
                  item,
                  photo,
                  previewSrc: loadedThumbnail(
                    event.currentTarget.querySelector("img"),
                  ),
                })
              }
              aria-haspopup="dialog"
              aria-label={`${tr("engineering.openPhoto")} · ${photo.cell}`}
            >
              <img
                loading="lazy"
                decoding="async"
                fetchPriority="low"
                src={engineeringPhotoUrl({ item, photo }, true)}
                alt=""
              />
            </button>
          ))}
          {row.photos.length === 0 && (
            <span
              className={styles.noPhoto}
              role="img"
              aria-label={tr("engineering.noPhoto")}
            >
              <ImageOff size={17} aria-hidden="true" />
            </span>
          )}
        </div>
      </ProjectCell>
      <ProjectCell
        className={styles.market}
        label={tr("engineering.marketType")}
      >
        {row.market ?? "—"}
        {row.projectType && <small>{row.projectType}</small>}
        {row.typeDescription && <small>{row.typeDescription}</small>}
      </ProjectCell>
      <ProjectCell
        className={styles.engineer}
        label={tr("engineering.engineer")}
      >
        {row.engineer ?? tr("engineering.unassigned")}
      </ProjectCell>
      <ProjectCell
        className={styles.update}
        label={tr("engineering.weeklyUpdate")}
      >
        <div className={styles.copy}>{row.weeklyUpdate ?? "—"}</div>
      </ProjectCell>
      <ProjectCell className={styles.stage} label={tr("engineering.stage")}>
        {row.archiveUnconfirmed
          ? tr("engineering.sourceReview")
          : (row.stage ?? tr("engineering.stageMissing"))}
      </ProjectCell>
      <ProjectCell
        className={styles.milestone}
        label={tr("engineering.milestone")}
      >
        {row.milestoneDate ? (
          <time dateTime={row.milestoneDate}>{row.milestoneDate}</time>
        ) : countdown.timing === "pending" ? (
          tr("engineering.pending")
        ) : (
          "—"
        )}
        {(row.bomDate || row.bomSource) && (
          <small>
            {tr("engineering.bom")} {row.bomDate ?? row.bomSource}
          </small>
        )}
      </ProjectCell>
      <ProjectCell
        className={styles.remaining}
        label={tr("engineering.remainingDays")}
      >
        <div className={styles.timing}>
          <span className={styles.timingBadge} data-timing={countdown.timing}>
            {tr(`engineering.${countdown.timing}`)}
          </span>
          {countdown.days !== null && <strong>{countdown.days}</strong>}
        </div>
      </ProjectCell>
      {completed && (
        <ProjectCell
          className={styles.completed}
          label={tr("engineering.completedDate")}
        >
          {row.completedDate ? (
            <time dateTime={row.completedDate}>{row.completedDate}</time>
          ) : (
            <small>{tr("engineering.dateMissing")}</small>
          )}
        </ProjectCell>
      )}
      <ProjectCell className={styles.notes} label={tr("engineering.notes")}>
        <div className={styles.copy}>{row.notes ?? "—"}</div>
      </ProjectCell>
      <ProjectCell className={styles.source} label={tr("engineering.source")}>
        {tr("engineering.reportDate")}{" "}
        <time dateTime={snapshot.reportDate}>{snapshot.reportDate}</time>
        <small>{row.sourceFile ?? snapshot.fileName}</small>
        {!!row.keyProjectRows?.length && (
          <small>
            {snapshot.references?.keyProjects.fileName} ·{" "}
            {row.keyProjectRows.join(", ")}
          </small>
        )}
        <small>
          {row.sourceSheet ?? snapshot.sheet} · {row.sourceRow}
        </small>
        {reviewReasons.length > 0 ? (
          <details className={styles.review}>
            <summary>{tr("engineering.review")}</summary>
            <ul>
              {reviewReasons.map((reason, index) => (
                <li key={index}>{reason}</li>
              ))}
            </ul>
          </details>
        ) : (
          <small className={review ? styles.review : undefined}>
            {tr(review ? "engineering.review" : "engineering.ready")}
          </small>
        )}
      </ProjectCell>
    </tr>
  );
}

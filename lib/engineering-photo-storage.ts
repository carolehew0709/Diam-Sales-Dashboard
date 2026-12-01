import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { ApiError } from "./auth";
import { workbookArchiveDirectory } from "./workbook-intake";
import type { EngineeringSnapshot, EngineeringTeamId } from "./engineering";
import { canViewEngineeringTeam } from "./engineering-access";
import type { User } from "./types";

const photoIdPattern = /^[a-f0-9]{64}$/;
type PhotoVariant = "full" | "thumb";

function photoDirectory() {
  return path.join(workbookArchiveDirectory(), "engineering-photos");
}

function photoPath(id: string, variant: PhotoVariant) {
  if (!photoIdPattern.test(id))
    throw new ApiError(404, "engineering.photoUnavailable");
  return path.join(photoDirectory(), `${id}-${variant}.webp`);
}

export async function saveEngineeringPhotos(
  assets: ReadonlyArray<{ id: string; bytes: Buffer; thumbnail: Buffer }>,
) {
  if (!assets.length) return;
  if (process.env.VERCEL) throw new ApiError(503, "import.storage");
  await fs.mkdir(photoDirectory(), { recursive: true, mode: 0o700 });
  const saved = new Set<string>();
  for (const { id, bytes, thumbnail } of assets) {
    if (saved.has(id)) continue;
    if (createHash("sha256").update(bytes).digest("hex") !== id)
      throw new Error(
        "Engineering photo content does not match its identifier",
      );
    for (const [variant, data] of [
      ["full", bytes],
      ["thumb", thumbnail],
    ] as const) {
      const target = photoPath(id, variant);
      const staging = `${target}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(staging, data, { flag: "wx", mode: 0o600 });
        await fs.rename(staging, target);
      } finally {
        await fs.rm(staging, { force: true });
      }
    }
    saved.add(id);
  }
}

export function canReadEngineeringPhoto(
  snapshots: readonly EngineeringSnapshot[],
  user: User,
  teamId: EngineeringTeamId,
  rowId: string,
  photoId: string,
) {
  return (
    photoIdPattern.test(photoId) &&
    canViewEngineeringTeam(user, teamId) &&
    snapshots.some(
      (snapshot) =>
        snapshot.teamId === teamId &&
        snapshot.rows.some(
          (row) =>
            row.id === rowId &&
            row.photos.some((photo) => photo.id === photoId),
        ),
    )
  );
}

export async function loadEngineeringPhoto(id: string, variant: PhotoVariant) {
  try {
    return await fs.readFile(photoPath(id, variant));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new ApiError(404, "engineering.photoUnavailable");
    throw error;
  }
}

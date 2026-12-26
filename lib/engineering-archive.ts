import { inflateRawSync } from "node:zlib";
import { engineeringWorkbookMaxBytes } from "./engineering-upload";
import {
  engineeringDirectory,
  invalidArchive,
  type ArchiveEntry,
} from "./engineering-zip";

function inflateEntry(bytes: Buffer, entry: ArchiveEntry) {
  const input = bytes.subarray(entry.start, entry.start + entry.compressedSize);
  const output =
    entry.method === 0
      ? input
      : inflateRawSync(input, { maxOutputLength: Math.max(1, entry.size) });
  if (output.length !== entry.size) return invalidArchive();
  return output;
}

const validated = new WeakMap<Buffer, Map<string, ArchiveEntry>>();

/** Bound actual inflation before the general Excel reader opens an upload. */
export function validateEngineeringWorkbookArchive(bytes: Buffer) {
  if (validated.has(bytes)) return;
  try {
    const { entries } = engineeringDirectory(
      bytes,
      engineeringWorkbookMaxBytes,
    );
    for (const entry of entries.values()) inflateEntry(bytes, entry);
    validated.set(bytes, entries);
  } catch {
    invalidArchive();
  }
}

export function engineeringArchivePart(bytes: Buffer, part: string) {
  validateEngineeringWorkbookArchive(bytes);
  const entry = validated.get(bytes)?.get(part);
  return entry ? inflateEntry(bytes, entry) : null;
}

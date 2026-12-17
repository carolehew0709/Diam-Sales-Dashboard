import { inflateRawSync } from "node:zlib";
import { engineeringWorkbookMaxBytes } from "./engineering-upload";

const maxInflatedBytes = 64 * 1024 * 1024;
const maxEntries = 8192;

type ArchiveEntry = {
  method: number;
  start: number;
  compressedSize: number;
  size: number;
};

function invalidArchive(): never {
  throw new Error("Invalid or unsupported engineering workbook archive");
}

function directoryEnd(bytes: Buffer) {
  const minOffset = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 4; offset >= minOffset; offset--) {
    if (bytes.readUInt32LE(offset) !== 0x06054b50) continue;
    if (
      offset + 22 > bytes.length ||
      offset + 22 + bytes.readUInt16LE(offset + 20) !== bytes.length
    )
      return invalidArchive();
    return offset;
  }
  return invalidArchive();
}

function checkExtraFields(bytes: Buffer, start: number, end: number) {
  for (let offset = start; offset < end;) {
    if (offset + 4 > end || bytes.readUInt16LE(offset) === 1)
      return invalidArchive();
    offset += 4 + bytes.readUInt16LE(offset + 2);
    if (offset > end) return invalidArchive();
  }
}

function archiveEntries(bytes: Buffer) {
  if (bytes.length < 22 || bytes.length > engineeringWorkbookMaxBytes)
    return invalidArchive();
  const end = directoryEnd(bytes);
  const count = bytes.readUInt16LE(end + 10);
  const directorySize = bytes.readUInt32LE(end + 12);
  const directoryStart = bytes.readUInt32LE(end + 16);
  if (
    bytes.readUInt32LE(end + 4) !== 0 ||
    bytes.readUInt16LE(end + 8) !== count ||
    count > maxEntries ||
    directoryStart + directorySize !== end
  )
    return invalidArchive();

  const entries = new Map<string, ArchiveEntry>();
  let offset = directoryStart;
  let total = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50)
      return invalidArchive();
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const size = bytes.readUInt32LE(offset + 24);
    const nameSize = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameSize;
    const extraSize = bytes.readUInt16LE(offset + 30);
    const commentSize = bytes.readUInt16LE(offset + 32);
    const fileStart = bytes.readUInt32LE(offset + 42);
    offset = nameEnd + extraSize + commentSize;
    total += size;
    if (
      offset > end ||
      !nameSize ||
      fileStart + 30 > directoryStart ||
      bytes.readUInt32LE(fileStart) !== 0x04034b50 ||
      (flags & 0x2041) !== 0 ||
      bytes.readUInt16LE(fileStart + 6) !== flags ||
      bytes.readUInt16LE(fileStart + 8) !== method ||
      (method !== 0 && method !== 8) ||
      (method === 0 && compressedSize !== size) ||
      total > maxInflatedBytes
    )
      return invalidArchive();

    const name = bytes.toString("utf8", nameStart, nameEnd);
    const localNameSize = bytes.readUInt16LE(fileStart + 26);
    const localNameEnd = fileStart + 30 + localNameSize;
    const start = localNameEnd + bytes.readUInt16LE(fileStart + 28);
    if (
      name.startsWith("/") ||
      /[\\:\0]/.test(name) ||
      name.split("/").some((part) => part === "." || part === "..") ||
      entries.has(name) ||
      !bytes
        .subarray(nameStart, nameEnd)
        .equals(bytes.subarray(fileStart + 30, localNameEnd)) ||
      start + compressedSize > directoryStart ||
      ((flags & 8) === 0 &&
        (bytes.readUInt32LE(fileStart + 18) !== compressedSize ||
          bytes.readUInt32LE(fileStart + 22) !== size))
    )
      return invalidArchive();
    checkExtraFields(bytes, nameEnd, nameEnd + extraSize);
    checkExtraFields(bytes, localNameEnd, start);
    entries.set(name, { method, start, compressedSize, size });
  }
  if (offset !== end || !entries.has("xl/workbook.xml"))
    return invalidArchive();
  return entries;
}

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
    const entries = archiveEntries(bytes);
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

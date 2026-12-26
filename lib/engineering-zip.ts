export const maxInflatedBytes = 64 * 1024 * 1024;
const maxEntries = 8192;

export type ArchiveEntry = {
  local: number;
  central: number;
  flags: number;
  method: number;
  start: number;
  compressedSize: number;
  size: number;
};

export function invalidArchive(): never {
  throw new Error("Invalid or unsupported engineering workbook archive");
}

function directoryEnd(view: DataView) {
  const minOffset = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let offset = view.byteLength - 4; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue;
    if (
      offset + 22 > view.byteLength ||
      offset + 22 + view.getUint16(offset + 20, true) !== view.byteLength
    )
      return invalidArchive();
    return offset;
  }
  return invalidArchive();
}

function checkExtraFields(view: DataView, start: number, end: number) {
  for (let offset = start; offset < end;) {
    if (offset + 4 > end || view.getUint16(offset, true) === 1)
      return invalidArchive();
    offset += 4 + view.getUint16(offset + 2, true);
    if (offset > end) return invalidArchive();
  }
}

export function engineeringDirectory(bytes: Uint8Array, byteLimit: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.byteLength < 22 || view.byteLength > byteLimit)
    return invalidArchive();
  const end = directoryEnd(view);
  const count = view.getUint16(end + 10, true);
  const directorySize = view.getUint32(end + 12, true);
  const directoryStart = view.getUint32(end + 16, true);
  if (
    view.getUint32(end + 4, true) !== 0 ||
    view.getUint16(end + 8, true) !== count ||
    count > maxEntries ||
    directoryStart + directorySize !== end
  )
    return invalidArchive();

  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const entries = new Map<string, ArchiveEntry>();
  let offset = directoryStart;
  let total = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50)
      return invalidArchive();
    const central = offset;
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameSize = view.getUint16(offset + 28, true);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameSize;
    const extraSize = view.getUint16(offset + 30, true);
    const commentSize = view.getUint16(offset + 32, true);
    const fileStart = view.getUint32(offset + 42, true);
    offset = nameEnd + extraSize + commentSize;
    total += size;
    if (
      offset > end ||
      !nameSize ||
      fileStart + 30 > directoryStart ||
      view.getUint32(fileStart, true) !== 0x04034b50 ||
      (flags & 0x2041) !== 0 ||
      view.getUint16(fileStart + 6, true) !== flags ||
      view.getUint16(fileStart + 8, true) !== method ||
      (method !== 0 && method !== 8) ||
      (method === 0 && compressedSize !== size) ||
      total > maxInflatedBytes
    )
      return invalidArchive();

    const nameBytes = bytes.subarray(nameStart, nameEnd);
    const name = decoder.decode(nameBytes);
    const localNameSize = view.getUint16(fileStart + 26, true);
    const localNameEnd = fileStart + 30 + localNameSize;
    const start = localNameEnd + view.getUint16(fileStart + 28, true);
    if (
      name.startsWith("/") ||
      /[\\:\0]/.test(name) ||
      name.split("/").some((part) => part === "." || part === "..") ||
      entries.has(name) ||
      localNameSize !== nameSize ||
      nameBytes.some((byte, i) => byte !== bytes[fileStart + 30 + i]) ||
      start + compressedSize > directoryStart ||
      ((flags & 8) === 0 &&
        (view.getUint32(fileStart + 18, true) !== compressedSize ||
          view.getUint32(fileStart + 22, true) !== size))
    )
      return invalidArchive();
    checkExtraFields(view, nameEnd, nameEnd + extraSize);
    checkExtraFields(view, localNameEnd, start);
    entries.set(name, {
      local: fileStart,
      central,
      flags,
      method,
      start,
      compressedSize,
      size,
    });
  }
  if (offset !== end || !entries.has("xl/workbook.xml"))
    return invalidArchive();
  return { entries, directoryStart, end };
}

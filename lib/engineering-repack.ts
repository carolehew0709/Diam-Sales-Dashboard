import {
  engineeringDirectory,
  invalidArchive,
  maxInflatedBytes,
} from "./engineering-zip";

type Bytes = Uint8Array<ArrayBuffer>;

// ZIP stores the CRC of the expanded member. Do not repair damaged input.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++)
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes: Bytes) {
  let crc = 0xffffffff;
  for (const value of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ value) & 255];
  return ~crc >>> 0;
}

async function inflate(data: Bytes, size: number) {
  const reader = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      return invalidArchive();
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== size) return invalidArchive();
  return bytes;
}

// Only for oversize Engineering uploads. Work on a private copy and retain the
// workbook parts, their CRCs, names and relationships, including vbaProject.bin.
export async function repackEngineeringUpload(file: File, limit: number) {
  if (file.size <= limit) return file;
  if (file.size > maxInflatedBytes)
    throw new Error("engineering.importTooLarge");
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const { entries, directoryStart, end } = engineeringDirectory(
      bytes,
      maxInflatedBytes,
    );
    let read = 0;
    let write = 0;
    for (const entry of [...entries.values()].sort(
      (a, b) => a.local - b.local,
    )) {
      const { local, central, start, size, method, flags, compressedSize } =
        entry;
      if (local < read) return invalidArchive();
      let data = bytes.subarray(start, start + compressedSize);
      const original = method === 8 ? await inflate(data, size) : data;
      const crc = view.getUint32(central + 16, true);
      if (
        crc32(original) !== crc ||
        (!(flags & 8) && view.getUint32(local + 14, true) !== crc)
      )
        return invalidArchive();
      // The directory order need not match the order of the local records.
      const newLocal = write + local - read;
      view.setUint32(central + 42, newLocal, true);
      bytes.copyWithin(write, read, start);
      write += start - read;
      // Keep parts with a trailing data descriptor unchanged.
      if (!(flags & 8) && compressedSize > 1024) {
        const stream = new Blob([original])
          .stream()
          .pipeThrough(new CompressionStream("deflate-raw"));
        const packed = new Uint8Array(await new Response(stream).arrayBuffer());
        if (packed.length < compressedSize) {
          const restored = await inflate(packed, size);
          if (!restored.every((value, index) => value === original[index]))
            return invalidArchive();
          data = packed;
          if (method === 0) {
            for (const version of [central + 6, newLocal + 4])
              view.setUint16(
                version,
                Math.max(20, view.getUint16(version, true)),
                true,
              );
            view.setUint16(central + 10, 8, true);
            view.setUint16(newLocal + 8, 8, true);
          }
          view.setUint32(central + 20, data.length, true);
          view.setUint32(newLocal + 18, data.length, true);
        }
      }
      bytes.set(data, write);
      write += data.length;
      read = start + compressedSize;
    }
    view.setUint32(end + 16, write + directoryStart - read, true);
    bytes.copyWithin(write, read);
    const output = bytes.subarray(0, write + bytes.length - read);
    engineeringDirectory(output, limit);
    return new File([output], file.name, {
      type: file.type,
      lastModified: file.lastModified,
    });
  } catch {
    throw new Error("engineering.importTooLarge");
  }
}

import { createHash } from "node:crypto";
import { posix } from "node:path";
import { SaxesParser, type SaxesTagNS } from "saxes";
import sharp from "sharp";
import { engineeringArchivePart } from "./engineering-archive";

const originalMaxBytes = 12 * 1024 * 1024;
const originalMaxPixels = 30_000_000;
const drawingUnitsPerPoint = 12_700;
const relationshipsNamespaces = new Set([
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  "http://purl.oclc.org/ooxml/officeDocument/relationships",
]);

export type EngineeringExtractedPhoto = {
  id: string;
  row: number;
  cell: string;
  kind: "inline" | "floating";
  mimeType: "image/webp";
  bytes: Buffer;
  thumbnail: Buffer;
};

export type EngineeringPhotoReview = {
  cell: string | null;
  reason: "unassigned" | "ambiguous" | "unreadable";
};

type XmlNode = {
  tag: SaxesTagNS;
  children: XmlNode[];
  text: string;
};

function partXml(bytes: Buffer, part: string) {
  const body = engineeringArchivePart(bytes, part);
  if (!body) return null;
  const parser = new SaxesParser({ xmlns: true });
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  parser.on("doctype", () => {
    throw new Error("Unsupported workbook XML document type");
  });
  parser.on("opentag", (tag) => {
    if (stack.length >= 96)
      throw new Error("Workbook XML is too deeply nested");
    const node = { tag, children: [], text: "" };
    const parent = stack.at(-1);
    if (parent) parent.children.push(node);
    else root = node;
    stack.push(node);
  });
  function appendText(value: string) {
    const node = stack.at(-1);
    if (node) node.text += value;
  }
  parser.on("text", appendText);
  parser.on("cdata", appendText);
  parser.on("closetag", () => stack.pop());
  parser.write(body.toString("utf8")).close();
  return root as XmlNode | null;
}

function child(node: XmlNode | undefined | null, name: string) {
  return node?.children.find((value) => value.tag.local === name);
}

function attribute(node: XmlNode | undefined | null, name: string) {
  return node?.tag.attributes[name]?.value;
}

function relationshipAttribute(node: XmlNode | undefined, name: string) {
  if (!node) return undefined;
  return Object.values(node.tag.attributes).find(
    (value) => value.local === name && relationshipsNamespaces.has(value.uri),
  )?.value;
}

function relationshipTarget(part: string, target: string | undefined) {
  if (!target || /[\\:%?#\0]/.test(target) || target.startsWith("//"))
    return null;
  const resolved = target.startsWith("/")
    ? posix.normalize(target.slice(1))
    : posix.normalize(posix.join(posix.dirname(part), target));
  return resolved.startsWith("xl/") ? resolved : null;
}

function relationships(bytes: Buffer, part: string) {
  const path = posix.join(
    posix.dirname(part),
    "_rels",
    `${posix.basename(part)}.rels`,
  );
  const root = partXml(bytes, path);
  const mapped = new Map<string, { type: string; target: string | null }>();
  for (const relation of root?.children ?? []) {
    if (relation.tag.local !== "Relationship") continue;
    const id = attribute(relation, "Id");
    const type = attribute(relation, "Type")?.split("/").at(-1);
    if (!id || !type) continue;
    const target =
      attribute(relation, "TargetMode")?.toLowerCase() === "external"
        ? null
        : relationshipTarget(part, attribute(relation, "Target"));
    mapped.set(id, { type, target: mapped.has(id) ? null : target });
  }
  return mapped;
}

function localImagePart(
  rels: ReturnType<typeof relationships>,
  id: string | undefined,
) {
  const media = rels.get(id ?? "");
  return media?.type === "image" &&
    /^xl\/media\/.+\.(png|jpe?g)$/i.test(media.target ?? "")
    ? media.target
    : null;
}

function mediaPart(node: XmlNode, rels: ReturnType<typeof relationships>) {
  const blip = child(child(node, "blipFill"), "blip");
  return localImagePart(rels, relationshipAttribute(blip, "embed"));
}

function workbookSheet(bytes: Buffer, name: string) {
  const part = "xl/workbook.xml";
  const root = partXml(bytes, part);
  const rels = relationships(bytes, part);
  const node = child(root, "sheets")?.children.find(
    (value) => attribute(value, "name") === name,
  );
  const sheet = rels.get(relationshipAttribute(node, "id") ?? "");
  const cellImages = Array.from(rels.values()).find(
    (relation) => relation.type === "cellImage",
  );
  if (sheet?.type !== "worksheet" || !sheet.target)
    throw new Error(
      "Engineering detail sheet could not be located in workbook",
    );
  return { sheet: sheet.target, cellImages: cellImages?.target ?? null, rels };
}

function inlineMedia(bytes: Buffer, part: string | null) {
  const media = new Map<string, string | null>();
  if (!part) return media;
  const root = partXml(bytes, part);
  const rels = relationships(bytes, part);
  for (const container of root?.children ?? []) {
    const image = child(container, "pic");
    const name = attribute(child(child(image, "nvPicPr"), "cNvPr"), "name");
    if (image && name)
      media.set(name, media.has(name) ? null : mediaPart(image, rels));
  }
  return media;
}

function cellAddress(col: number, row: number) {
  let letters = "";
  for (
    let remaining = col;
    remaining > 0;
    remaining = Math.floor((remaining - 1) / 26)
  )
    letters = String.fromCharCode(65 + ((remaining - 1) % 26)) + letters;
  return `${letters}${row}`;
}

function coordinates(cell: string) {
  const match = /^([A-Z]{1,3})(\d{1,7})$/.exec(cell);
  if (!match) return null;
  const col = Array.from(match[1]).reduce(
    (n, letter) => n * 26 + letter.charCodeAt(0) - 64,
    0,
  );
  return { col, row: Number(match[2]) };
}

function nonnegativeInteger(value: string | undefined) {
  if (!value || !/^\d+$/.test(value.trim())) return null;
  const integer = Number(value);
  return Number.isSafeInteger(integer) ? integer : null;
}

function children(node: XmlNode | undefined | null, name: string) {
  return node?.children.filter((entry) => entry.tag.local === name) ?? [];
}

function only<T>(items: T[]) {
  return items.length === 1 ? items[0] : undefined;
}

// Excel's in-cell pictures are rich values. The cell's vm and the record's t
// are one-based. All the subsequent indexes are zero-based and can be reordered.
function richImageMedia(bytes: Buffer, rels: ReturnType<typeof relationships>) {
  const parts = Array.from(rels.values());
  const target = (type: string) =>
    only(parts.filter((part) => part.type === type))?.target;
  const metadataPart = target("sheetMetadata");
  const valuesPart = target("rdRichValue");
  const structuresPart = target("rdRichValueStructure");
  const linksPart = target("richValueRel");
  const media = new Map<number, string>();
  if (!metadataPart || !valuesPart || !structuresPart || !linksPart)
    return media;

  const metadata = partXml(bytes, metadataPart);
  const types = children(child(metadata, "metadataTypes"), "metadataType");
  const rich = only(
    children(metadata, "futureMetadata").filter(
      (entry) => attribute(entry, "name") === "XLRICHVALUE",
    ),
  );
  if (!rich) return media;
  const links = children(partXml(bytes, linksPart), "rel");
  const images = relationships(bytes, linksPart);
  const imageFields = children(partXml(bytes, structuresPart), "s").map(
    (structure) => {
      if (attribute(structure, "t") !== "_localImage") return undefined;
      const keys = children(structure, "k");
      const key = only(
        keys.filter(
          (field) => attribute(field, "n") === "_rvRel:LocalImageIdentifier",
        ),
      );
      return key && attribute(key, "t") === "i" ? keys.indexOf(key) : undefined;
    },
  );
  const values = children(partXml(bytes, valuesPart), "rv").map((value) => {
    const structure = nonnegativeInteger(attribute(value, "s"));
    const field = structure !== null ? imageFields[structure] : undefined;
    if (field === undefined) return null;
    const index = nonnegativeInteger(children(value, "v")[field]?.text);
    if (index === null) return null;
    return localImagePart(images, relationshipAttribute(links[index], "id"));
  });
  const bindings = children(rich, "bk").map((block) => {
    const binding = only(
      children(child(block, "extLst"), "ext").flatMap((ext) =>
        children(ext, "rvb"),
      ),
    );
    const index = nonnegativeInteger(attribute(binding, "i"));
    return index === null ? null : values[index];
  });
  children(child(metadata, "valueMetadata"), "bk").forEach((block, i) => {
    const record = only(
      children(block, "rc").filter((entry) => {
        const type = nonnegativeInteger(attribute(entry, "t"));
        return (
          type !== null && attribute(types[type - 1], "name") === "XLRICHVALUE"
        );
      }),
    );
    const index = nonnegativeInteger(attribute(record, "v"));
    const part = index === null ? null : bindings[index];
    if (part) media.set(i + 1, part);
  });
  return media;
}

function marker(node: XmlNode | undefined) {
  const row = nonnegativeInteger(child(node, "row")?.text);
  const col = nonnegativeInteger(child(node, "col")?.text);
  const offset = nonnegativeInteger(child(node, "rowOff")?.text);
  if (
    row === null ||
    col === null ||
    offset === null ||
    row >= 1_048_576 ||
    col >= 16_384
  )
    return null;
  return { row: row + 1, col: col + 1, offset };
}

function singleRowAnchor(
  anchor: XmlNode,
  from: NonNullable<ReturnType<typeof marker>>,
  height: number,
) {
  if (anchor.tag.local === "twoCellAnchor") {
    const end = marker(child(anchor, "to"));
    return (
      end !== null &&
      ((end.row === from.row && end.offset > from.offset) ||
        (end.row === from.row + 1 && end.offset === 0))
    );
  }
  if (anchor.tag.local !== "oneCellAnchor") return false;
  const extent = nonnegativeInteger(attribute(child(anchor, "ext"), "cy"));
  return (
    extent !== null &&
    extent > 0 &&
    from.offset + extent <= height * drawingUnitsPerPoint
  );
}

type PhotoCandidate = {
  row: number;
  cell: string;
  kind: EngineeringExtractedPhoto["kind"];
  part: string;
};

async function buildPhoto(bytes: Buffer, part: string) {
  const original = engineeringArchivePart(bytes, part);
  if (!original || original.length > originalMaxBytes) return null;
  const isPng = original
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg =
    original[0] === 255 && original[1] === 216 && original[2] === 255;
  if (!isPng && !isJpeg) return null;
  try {
    const image = sharp(original, {
      limitInputPixels: originalMaxPixels,
    }).autoOrient();
    const metadata = await image.metadata();
    if (
      (metadata.format !== "png" && metadata.format !== "jpeg") ||
      (metadata.pages ?? 1) !== 1
    )
      return null;
    const preview = await image
      .clone()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer();
    const thumbnail = await image
      .resize(256, 256, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer();
    return {
      id: createHash("sha256").update(preview).digest("hex"),
      mimeType: "image/webp" as const,
      bytes: preview,
      thumbnail,
    };
  } catch {
    return null;
  }
}

/** Read source-row image references without calculating formulas or dereferencing external links. */
export async function extractEngineeringPhotos(
  bytes: Buffer,
  sheetName: string,
  photoColumns: readonly number[],
  rows: ReadonlySet<number>,
) {
  const {
    sheet,
    cellImages,
    rels: workbookRels,
  } = workbookSheet(bytes, sheetName);
  const root = partXml(bytes, sheet);
  if (!root) throw new Error("Engineering detail sheet could not be read");
  const inline = inlineMedia(bytes, cellImages);
  const richImages = richImageMedia(bytes, workbookRels);
  const rels = relationships(bytes, sheet);
  const columns = new Set(photoColumns);
  const candidates: PhotoCandidate[] = [];
  const reviews: EngineeringPhotoReview[] = [];
  const hiddenRows = new Set<number>();
  const heights = new Map<number, number>();
  const wholeSheetHeight = Number(
    attribute(child(root, "sheetFormatPr"), "defaultRowHeight") ?? 15,
  );

  for (const sourceRow of child(root, "sheetData")?.children ?? []) {
    const row = Number(attribute(sourceRow, "r"));
    const hidden = attribute(sourceRow, "hidden");
    const height = attribute(sourceRow, "ht");
    if (hidden === "1" || hidden === "true") hiddenRows.add(row);
    if (height) heights.set(row, Number(height));
    for (const source of sourceRow.children) {
      const formula = child(source, "f")?.text ?? "";
      const cell = attribute(source, "r") ?? null;
      const position = cell ? coordinates(cell) : null;
      const isInline = /(?:^|[._])DISPIMG\s*\(/i.test(formula);
      const vm = attribute(source, "vm");
      if (
        !isInline &&
        !(vm !== undefined && position && columns.has(position.col))
      )
        continue;
      if (
        !cell ||
        !position ||
        position.row !== row ||
        !columns.has(position.col) ||
        !rows.has(position.row)
      ) {
        reviews.push({ cell, reason: "unassigned" });
        continue;
      }
      const imageName =
        /(?:^|[._])DISPIMG\s*\(\s*"([^"\r\n]+)"\s*(?:,|\))/i.exec(formula)?.[1];
      const richPart = richImages.get(nonnegativeInteger(vm) ?? 0);
      const part = isInline ? imageName && inline.get(imageName) : richPart;
      if (isInline && richPart && part !== richPart) {
        reviews.push({ cell, reason: "ambiguous" });
        continue;
      }
      if (part)
        candidates.push({ row: position.row, cell, kind: "inline", part });
      else reviews.push({ cell, reason: "unreadable" });
    }
  }

  for (const drawing of root.children.filter(
    (node) => node.tag.local === "drawing",
  )) {
    const relation = rels.get(relationshipAttribute(drawing, "id") ?? "");
    const drawingPart = relation?.type === "drawing" ? relation.target : null;
    const drawingRoot = drawingPart && partXml(bytes, drawingPart);
    if (!drawingPart || !drawingRoot) {
      reviews.push({ cell: null, reason: "unreadable" });
      continue;
    }
    const drawingRels = relationships(bytes, drawingPart);
    for (const anchor of drawingRoot.children) {
      const image = child(anchor, "pic");
      if (!image) continue;
      const from = marker(child(anchor, "from"));
      const cell = from ? cellAddress(from.col, from.row) : null;
      if (
        !from ||
        !cell ||
        hiddenRows.has(from.row) ||
        !singleRowAnchor(
          anchor,
          from,
          heights.get(from.row) ?? wholeSheetHeight,
        )
      ) {
        reviews.push({ cell, reason: "ambiguous" });
        continue;
      }
      if (!columns.has(from.col) || !rows.has(from.row)) {
        reviews.push({ cell, reason: "unassigned" });
        continue;
      }
      const part = mediaPart(image, drawingRels);
      if (part)
        candidates.push({ row: from.row, cell, kind: "floating", part });
      else reviews.push({ cell, reason: "unreadable" });
    }
  }

  const cache = new Map<string, Awaited<ReturnType<typeof buildPhoto>>>();
  const photos: EngineeringExtractedPhoto[] = [];
  for (const { part, ...source } of candidates) {
    if (!cache.has(part)) cache.set(part, await buildPhoto(bytes, part));
    const image = cache.get(part);
    if (image) photos.push({ ...source, ...image });
    else reviews.push({ cell: source.cell, reason: "unreadable" });
  }
  return { photos, reviews };
}

import type { WorkBook } from "xlsx";
import type { CoverItem } from "./quotation-cover";

// SheetJS keeps the OOXML parts locally with bookFiles. Resolve only internal
// worksheet, drawing and raster relationships. Do not request linked images.
type Package = WorkBook & { files?: Record<string, { content?: Uint8Array }> };
export function coverPictures(book: Package, entries: CoverItem[]) {
  const images = new Map<CoverItem, Blob>();
  const files = book.files;
  if (!files) return images;
  const parser = new DOMParser();
  const read = (path: string) => {
    const bytes = files[path]?.content;
    if (!bytes) return;
    return parser.parseFromString(new TextDecoder().decode(bytes), "application/xml");
  };
  const relationships = (path: string, kind: string) => {
    const targets = new Map<string, string>();
    const xml = read(path.replace(/([^/]+)$/, "_rels/$1.rels"));
    if (!xml) return targets;
    for (const rel of Array.from(xml.getElementsByTagNameNS("*", "Relationship"))) {
      const target = rel.getAttribute("Target");
      const id = rel.getAttribute("Id");
      if (!target || !id || rel.getAttribute("TargetMode") === "External" ||
          !rel.getAttribute("Type")?.endsWith("/" + kind) || !/^[a-z0-9_./ -]+$/i.test(target)) continue;
      const resolved = new URL(target, "https://workbook.invalid/" + path);
      if (resolved.hostname === "workbook.invalid") targets.set(id, resolved.pathname.slice(1));
    }
    return targets;
  };
  const sheetPaths = relationships("xl/workbook.xml", "worksheet");
  const workbook = read("xl/workbook.xml");
  for (const node of Array.from(workbook?.getElementsByTagNameNS("*", "sheet") ?? [])) {
    const items = entries.filter(entry => entry.cover.sheet === node.getAttribute("name") && entry.pictureColumn);
    if (!items.length) continue;
    const path = sheetPaths.get(node.getAttribute("r:id") ?? "");
    if (!path) continue;
    for (const drawing of relationships(path, "drawing").values()) {
      const data = read(drawing);
      if (!data) continue;
      const targets = relationships(drawing, "image");
      for (const anchor of Array.from(data.documentElement.children)) {
        const from = anchor.getElementsByTagNameNS("*", "from")[0];
        const pic = anchor.getElementsByTagNameNS("*", "pic")[0];
        if (!from || !pic) continue;
        const row = Number(from.getElementsByTagNameNS("*", "row")[0]?.textContent) + 1;
        const col = Number(from.getElementsByTagNameNS("*", "col")[0]?.textContent);
        const item = items.find(entry => entry.cover.row <= row && row <= entry.end &&
          entry.pictureColumn === String.fromCharCode(65 + col));
        if (!item || images.has(item)) continue;
        const target = targets.get(pic.getElementsByTagNameNS("*", "blip")[0]?.getAttribute("r:embed") ?? "");
        if (!target || !/^xl\/media\/[^/]+\.(?:png|jpe?g)$/i.test(target)) continue;
        const bytes = files[target]?.content;
        if (bytes && bytes.byteLength < 10 * 1024 * 1024)
          images.set(item, new Blob([new Uint8Array(bytes)], { type: /png$/i.test(target) ? "image/png" : "image/jpeg" }));
      }
    }
  }
  return images;
}

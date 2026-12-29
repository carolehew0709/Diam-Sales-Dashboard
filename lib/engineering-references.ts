import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  projectCode,
  type EngineeringSnapshot,
  type EngineeringSource,
} from "./engineering";
import {
  readEngineeringSource,
  sourceInfo,
  type WorkbookInput,
} from "./engineering-legacy";
import { cellText } from "./engineering-workbook";

export function readProjectReferences(
  brands: WorkbookInput,
  keyProjects: WorkbookInput,
) {
  const directory = readEngineeringSource(brands).Sheets["品牌"];
  const sales = readEngineeringSource(keyProjects).Sheets["重点项目"];
  if (
    cellText(directory?.A2) !== "前三码" ||
    cellText(directory?.C2) !== "名称-中文" ||
    cellText(directory?.D2) !== "名称-英文" ||
    cellText(sales?.E2) !== "Job Number" ||
    cellText(sales?.K2) !== "Project Name"
  )
    throw new Error("Unrecognized brand or key project headers");
  const names = new Map<string, { en: string; zh: string }>();
  const keys = new Map<string, number[]>();
  for (const address of Object.keys(directory)) {
    if (!/^A\d+$/.test(address)) continue;
    const n = Number(address.slice(1));
    const code = projectCode(cellText(directory[address]));
    if (n <= 2 || !code) continue;
    const en = cellText(directory["D" + n]);
    if (!en || names.has(code))
      throw new Error("Missing or duplicate brand assignment");
    names.set(code, { en, zh: cellText(directory["C" + n]) ?? en });
  }
  let missing = 0;
  const rows = new Set(
    Object.keys(sales)
      .filter((a) => /^[EKL]\d+$/.test(a))
      .map((a) => Number(a.slice(1))),
  );
  for (const n of rows) {
    if (n <= 2) continue;
    const code = projectCode(cellText(sales["E" + n]));
    if (!code) {
      if (cellText(sales["K" + n])) missing++;
      continue;
    }
    keys.set(code, [...(keys.get(code) ?? []), n]);
  }
  if (!names.size || !keys.size)
    throw new Error("Empty Engineering reference workbook");
  return {
    names,
    keys,
    missing,
    sources: {
      brands: sourceInfo(brands),
      keyProjects: sourceInfo(keyProjects),
    },
  };
}

// Store only the labels and source row references for this Team. Sales amounts,
// contacts and unmatched sales records must never reach the Engineering API.
export function applyProjectReferences(
  snapshot: EngineeringSnapshot,
  refs: ReturnType<typeof readProjectReferences>,
) {
  snapshot.references = refs.sources;
  snapshot.sources ??= [
    { fileName: snapshot.fileName, fingerprint: snapshot.fingerprint },
  ];
  snapshot.fingerprint = createHash("sha256")
    .update(JSON.stringify([snapshot.sources, refs.sources]))
    .digest("hex");
  for (const row of snapshot.rows) {
    const code = projectCode(row.projectNumber ?? row.parentProjectNumber);
    const name = refs.names.get(code.slice(0, 3));
    const keyRows = refs.keys.get(code);
    if (name) row.brand = name;
    if (keyRows) row.keyProjectRows = keyRows;
    if (row.projectNumber && !code) row.review.push("placeholder");
  }
}

export async function reuseProjectReferences(
  snapshot: EngineeringSnapshot,
  refs: EngineeringSnapshot["references"],
) {
  if (!refs) return;
  const { workbookArchiveDirectory } = await import("./workbook-intake");
  const load = async (src: EngineeringSource) => {
    if (!/^[a-f0-9]{64}$/.test(src.fingerprint))
      throw new Error("Invalid Engineering reference");
    const bytes = await readFile(
      path.join(workbookArchiveDirectory(), src.fingerprint + ".xlsx"),
    );
    if (createHash("sha256").update(bytes).digest("hex") !== src.fingerprint)
      throw new Error("Engineering reference mismatch");
    return { fileName: src.fileName, bytes };
  };
  const [brands, keys] = await Promise.all([
    load(refs.brands),
    load(refs.keyProjects),
  ]);
  applyProjectReferences(snapshot, readProjectReferences(brands, keys));
}

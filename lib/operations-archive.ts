import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { workbookArchiveDirectory } from "./workbook-intake";
export async function loadReport<T>(hash: string): Promise<T> {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error();
  const bytes = await readFile(
    path.join(workbookArchiveDirectory(), hash + ".json"),
  );
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw new Error();
  return JSON.parse(bytes.toString());
}

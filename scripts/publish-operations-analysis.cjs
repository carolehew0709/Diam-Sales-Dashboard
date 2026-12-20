// Trusted server CLI. Only run on privately prepared, reviewed workbook extracts.
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const load = require("node:module").createRequire(path.resolve("package.json"));
load("@next/env").loadEnvConfig(process.cwd());
load("tsx/cjs");
const { storage } = load(path.resolve("lib/storage.ts"));
const { archiveWorkbook, workbookArchiveDirectory } = load(
  path.resolve("lib/workbook-intake.ts"),
);
const digest = (b) => createHash("sha256").update(b).digest("hex");
async function main() {
  const [, , mode, dir, token] = process.argv;
  assert(["review", "publish"].includes(mode));
  const previous = (await storage.read()).operationsAnalysis;
  const hashes = {},
    files = new Map();
  for (const key of ["transitDDC", "transitDEHK", "stock", "freight"]) {
    const bytes = await fs.readFile(path.join(dir, key + ".json"));
    const { source, rows, year, sheet, file } = JSON.parse(bytes);
    assert(/^[0-9a-f]{64}$/.test(source) && rows.length && year === 2026);
    const workbook = await fs.readFile(path.join(dir, source + ".xlsx"));
    assert.equal(digest(workbook), source);
    const months = [...new Set(rows.map((r) => r.month))].sort((a, b) => a - b);
    assert(
      rows.every(
        (r) =>
          r.team &&
          Number.isInteger(r.month) &&
          r.month >= 1 &&
          r.month <= 12 &&
          (r.value === null || Number.isFinite(r.value)),
      ),
    );
    const latest = rows.filter((r) => r.month === months.at(-1));
    console.log(
      key,
      file,
      sheet,
      rows.length,
      months.join(","),
      latest.reduce((s, r) => s + (r.value ?? 0), 0),
      latest.reduce((s, r) => s + (r.billed ?? 0), 0),
    );
    hashes[key] = digest(bytes);
    files.set(hashes[key], { bytes, workbook });
  }
  const review = digest(JSON.stringify([previous?.at, hashes]));
  if (mode === "review") return console.log(review);
  assert.equal(token, review);
  for (const [hash, { bytes, workbook }] of files) {
    await archiveWorkbook(workbook);
    const target = path.join(workbookArchiveDirectory(), hash + ".json");
    try {
      await fs.writeFile(target, bytes, { mode: 0o600, flag: "wx" });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    assert.equal(digest(await fs.readFile(target)), hash);
  }
  await storage.transaction((state) => {
    assert.deepEqual(state.operationsAnalysis, previous);
    const admin = state.users.find(
      (u) =>
        u.email.toLowerCase() === process.env.DIAM_ADMIN_EMAIL.toLowerCase() &&
        u.role === "superadmin" &&
        !u.disabled,
    );
    assert(admin);
    const at = new Date().toISOString();
    state.operationsAnalysis = { hashes, at };
    state.audit.push({
      id: randomUUID(),
      actor: admin.id,
      at,
      action: "publish-operations-analysis",
      subject: JSON.stringify({ previous, hashes }),
    });
  });
  assert.deepEqual((await storage.read()).operationsAnalysis.hashes, hashes);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

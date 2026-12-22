import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { domesticFreightCategories, domesticFreightTotal, domesticSum } from "../lib/domestic-freight";
import { analyzeDomesticFreight } from "../lib/domestic-freight-import";

async function main() {
  const [operation, yearText, ...args] = process.argv.slice(2);
  const year = Number(yearText);
  if (!["review", "publish"].includes(operation) || !/^20\d{2}$/.test(yearText ?? "") ||
      args.length !== (operation === "publish" ? 6 : 3))
    throw new Error("Usage: domestic-freight.ts review|publish YEAR INSTALLATION LALAMOVE KYE [INSTALLATION_SHA LALAMOVE_SHA KYE_SHA]");
  const sources = await Promise.all(domesticFreightCategories.map(async (category, index) => {
    const file = args[index];
    return analyzeDomesticFreight(basename(file), await readFile(file), year, category);
  }));
  const controls = sources.map((source) => ({
    category: source.category, sheet: source.sheet, rows: source.rows.length,
    cents: domesticFreightTotal(source), summaryCents: source.summary.totalCents,
    parkingCents: source.summary.parkingCents, months: source.summary.months.map(({ month }) => month),
    assignedMonths: source.rows.filter((row) => row.statementMonth).length,
    cubic: domesticSum(source.rows.map((row) => row.cubic)),
    chargeableWeight: domesticSum(source.rows.map((row) => row.chargeableWeight)),
    sha256: source.sha256,
  }));
  if (operation === "review") {
    console.log(JSON.stringify(controls, null, 2));
    return;
  }
  if (sources.some((source, index) => args[3 + index] !== source.sha256))
    throw new Error("The workbooks do not match the reviewed checksums");
  const { storage, storageStatus } = await import("../lib/storage");
  const { publishDomesticFreight } = await import("../lib/domestic-freight-service");
  if (storageStatus().kind !== "postgres")
    throw new Error("Use the configured PostgreSQL environment to publish");
  const email = process.env.DIAM_ADMIN_EMAIL;
  const result = await storage.transaction((state) => {
    const actor = state.users.find((user) => user.email === email && user.role === "superadmin");
    if (!actor) throw new Error("The configured superadmin account was not found");
    return publishDomesticFreight(state, actor, sources);
  });
  console.log(JSON.stringify(result));
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});

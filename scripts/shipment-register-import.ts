import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { analyzeShipmentRegister } from "../lib/shipment-register-import";
import { shipmentStatistics } from "../lib/shipment-register";

async function main() {
  const [operation, file, reviewed, previous] = process.argv.slice(2);
  if (!file || !["review", "publish"].includes(operation) || (operation === "publish" && !reviewed))
    throw new Error("Usage: shipment-register-import.ts review|publish WORKBOOK [REVIEWED_SHA] [REPLACED_SHA]");
  const analyzed = analyzeShipmentRegister(basename(file), await readFile(file));
  if (operation === "review") {
    const rows = analyzed.rows.map((row) => ({ ...row, id: "", entityId: "ddc", version: 1, updatedAt: "" }));
    const stats = shipmentStatistics(rows);
    console.log(JSON.stringify({
      sheet: analyzed.sheet, sha256: analyzed.sha256, rows: rows.length, duplicates: analyzed.duplicates,
      missingDate: rows.filter(({ values }) => !values.A).length,
      missingInvoice: rows.filter(({ values }) => !values.E).length,
      evidence: rows.filter(({ source }) => Object.keys(source.evidence).length).length,
      localFreight: stats.localFreight, internationalFreight: stats.internationalFreight,
      destinationFreight: stats.destinationFreight, localTax: stats.localTax, destinationTax: stats.destinationTax,
      totals: stats.exportTotals, refreshed: analyzed.refreshed,
    }, null, 2));
    return;
  }

  if (analyzed.sha256 !== reviewed) throw new Error("The workbook does not match the reviewed checksum");
  const { storage, storageStatus } = await import("../lib/storage");
  const { publishShipmentRegister, refreshShipmentRegister } = await import("../lib/shipment-register-service");
  if (storageStatus().kind !== "postgres") throw new Error("Use the configured PostgreSQL environment to publish");
  const email = process.env.DIAM_ADMIN_EMAIL;
  const result = await storage.transaction((state) => {
    const actor = state.users.find((user) => user.email === email && user.role === "superadmin");
    if (!actor) throw new Error("The configured superadmin account was not found");
    return previous ? refreshShipmentRegister(state, actor, analyzed, previous) : publishShipmentRegister(state, actor, analyzed);
  });
  console.log(JSON.stringify(result));
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});

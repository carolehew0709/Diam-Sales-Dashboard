// Analyze a private set of Engineering workbooks. Publication stays in the normal review portal.
import { loadEnvConfig } from "@next/env";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  isEngineeringTeamId,
  engineeringItems,
  engineeringProjects,
  engineeringProjectTotals,
  businessDate,
  type EngineeringTeamId,
} from "../../lib/engineering";
import { parseLegacyTeam, sourceInfo } from "../../lib/engineering-legacy";
import { parseEngineeringWorkbook } from "../../lib/engineering-workbook";
import {
  applyProjectReferences,
  readProjectReferences,
} from "../../lib/engineering-references";
import { canEditEngineeringTeam } from "../../lib/engineering-access";

type Manifest = {
  brands: string;
  keyProjects: string;
  checksums: Record<string, string>;
  teams: { team: EngineeringTeamId; reportDate: string; files: string[] }[];
};

async function main() {
  const [config, folder, mode] = process.argv.slice(2);
  if (!config || !folder || !["check", "analyze"].includes(mode))
    throw new Error(
      "Expected manifest path, workbook directory and check or analyze",
    );
  const manifest: Manifest = JSON.parse(await readFile(config, "utf8"));
  const read = async (fileName: string) => {
    if (!fileName || fileName !== path.basename(fileName))
      throw new Error("Expected source filename");
    const input = {
      fileName,
      bytes: await readFile(path.join(folder, fileName)),
    };
    if (sourceInfo(input).fingerprint !== manifest.checksums[fileName])
      throw new Error("Source fingerprint mismatch");
    return input;
  };
  const refs = await Promise.all([
    read(manifest.brands),
    read(manifest.keyProjects),
  ]);
  const lookup = readProjectReferences(...refs);
  const matched = new Set<number>();
  const submit = mode === "analyze" ? await authorizedSubmission() : undefined;
  const seen = new Set<string>();
  for (const { team, reportDate, files } of manifest.teams) {
    if (
      !isEngineeringTeamId(team) ||
      seen.has(team) ||
      !files.length ||
      (files.length !== 1 && team !== "elc")
    )
      throw new Error("Unexpected Team scope");
    seen.add(team);
    const inputs = await Promise.all(files.map(read));
    const source =
      team === "store" || team === "elc"
        ? await parseLegacyTeam(inputs, team, reportDate)
        : await parseEngineeringWorkbook(
            inputs[0].bytes,
            inputs[0].fileName,
            team,
            reportDate,
          );
    const { snapshot, findings, photos } = source;
    if (findings.some((f) => f.severity === "error"))
      throw new Error(team + " failed template validation");
    applyProjectReferences(snapshot, lookup);
    const items = engineeringItems([snapshot], businessDate());
    const projects = engineeringProjects(items);
    const keys = projects.filter((p) => p.lead.row.keyProjectRows?.length);
    for (const p of keys)
      for (const n of p.lead.row.keyProjectRows!) matched.add(n);
    const unconfirmed = items.filter((i) => i.row.archiveUnconfirmed).length;
    const unknown = projects.filter(
      (p) => p.lifecycle === "ongoing" && !p.brand,
    ).length;
    const placeholders = snapshot.rows.filter((r) =>
      r.review.includes("placeholder"),
    ).length;
    const summary = {
      team,
      reportDate,
      cache: snapshot.calculatedDate,
      rows: snapshot.rows.length,
      photos: photos.length,
      ...engineeringProjectTotals(projects),
      keys: keys.length,
      unknown,
      unconfirmed,
      placeholders,
      late: items.filter((i) => i.row.review.includes("completionAfterCutoff"))
        .length,
      findings: findings.map((f) => [f.code, f.params?.count]),
    };
    findings.push({
      severity: unconfirmed || unknown || placeholders ? "review" : "info",
      code: "engineeringReferenceSummary",
      params: {
        projects: projects.length,
        keys: keys.length,
        unknown,
        unconfirmed,
        placeholders,
      },
      message: "Project number and reference reconciliation.",
    });
    const batch = await submit?.(source, [...inputs, ...refs]);
    console.log(
      JSON.stringify({
        ...summary,
        id: batch?.id,
        fingerprint: snapshot.fingerprint,
      }),
    );
  }
  console.log(
    JSON.stringify({
      brandCodes: lookup.names.size,
      keyNumbers: lookup.keys.size,
      missing: lookup.missing,
      matchedRows: matched.size,
    }),
  );
}

async function authorizedSubmission() {
  const { repository } = await import("../../lib/repository");
  const { storage, postgresAdapter } = await import("../../lib/storage");
  if (process.env.NODE_ENV === "production" && storage !== postgresAdapter)
    throw new Error(
      "Production analysis requires configured PostgreSQL storage",
    );
  const { verifyLoginPassword } = await import("../../lib/auth");
  const { archiveWorkbook } = await import("../../lib/workbook-intake");
  const { saveEngineeringPhotos } =
    await import("../../lib/engineering-photo-storage");
  const user = (await storage.readUsers()).find(
    (u) =>
      u.email.toLowerCase() === process.env.DIAM_ADMIN_EMAIL?.toLowerCase(),
  );
  if (
    !user ||
    user.disabled ||
    user.systemIdentity ||
    !process.env.DIAM_ADMIN_PASSWORD ||
    !(await verifyLoginPassword(
      process.env.DIAM_ADMIN_PASSWORD,
      user.passwordHash,
    ))
  )
    throw new Error("Engineering import authentication required");
  return async (
    source: Awaited<ReturnType<typeof parseEngineeringWorkbook>>,
    inputs: { bytes: Buffer; fileName: string }[],
  ) => {
    const { snapshot, findings, photos, sheets } = source;
    if (!canEditEngineeringTeam(user, snapshot.teamId))
      throw new Error("Engineering Team access required");
    const state = await repository.read();
    const active = state.engineeringSnapshots?.find(
      (s) => s.teamId === snapshot.teamId,
    );
    if (active && active.reportDate > snapshot.reportDate)
      throw new Error("A later Team report has already been published");
    const previous = state.batches.find(
      (b) =>
        b.status === "review" &&
        b.submittedBy === user.id &&
        b.engineeringSnapshot?.teamId === snapshot.teamId &&
        b.fingerprint === snapshot.fingerprint &&
        b.engineeringSnapshot.reportDate === snapshot.reportDate,
    );
    if (previous) return previous;
    return repository.createImportBatch(
      {
        id: randomUUID(),
        fileName: snapshot.fileName,
        fingerprint: snapshot.fingerprint,
        templateVersion: "engineering-v1",
        sourceType: "Excel",
        entityIds: [],
        snapshots: [],
        lines: [],
        status: "review",
        submittedBy: user.id,
        submittedAt: new Date().toISOString(),
        engineeringSnapshot: snapshot,
        sheets,
        findings,
      },
      user,
      async () => {
        for (const input of inputs)
          await archiveWorkbook(
            input.bytes,
            /\.xlsm$/i.test(input.fileName) ? "xlsm" : "xlsx",
          );
        await saveEngineeringPhotos(photos);
      },
    );
  };
}
loadEnvConfig(process.cwd());
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

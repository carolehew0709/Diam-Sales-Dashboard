import assert from "node:assert/strict";
import test from "node:test";
import { canAccessModule } from "../lib/permissions";
import { securityChanged } from "../lib/account-management";
import {
  canEditEngineeringTeam,
  canPublishEngineeringTeam,
  canViewEngineeringTeam,
  engineeringTeamIds,
  validEngineeringTeamPermissions,
} from "../lib/engineering-access";
import { canReadEngineeringPhoto } from "../lib/engineering-photo-storage";
import { hasPublishedEngineeringPhoto } from "../lib/engineering";
import {
  canReviewImport,
  previewImport,
  previewRestore,
  publishReviewed,
  restoreReviewed,
} from "../lib/import-review";
import type {
  EngineeringRow,
  EngineeringSnapshot,
  EngineeringTeamId,
} from "../lib/engineering";
import type { ImportBatch, Store, User } from "../lib/types";

const admin: User = {
  id: "admin",
  name: "QA Admin",
  email: "admin@example.test",
  role: "superadmin",
  region: "APAC",
  crossRegionView: false,
  permissions: {},
};
const editor: User = {
  ...admin,
  id: "engineer-editor",
  role: "editor",
  access: { modules: ["engineering-dashboard"], export: true },
  engineeringTeamPermissions: { d3: ["view", "edit"] },
};
const supervisor: User = { ...editor, id: "supervisor", role: "region_admin" };
const photoId = "a".repeat(64);

function engineeringSource(
  teamId: EngineeringTeamId,
  reportDate = "2026-11-30",
  fingerprint = `${teamId}-latest`,
): EngineeringSnapshot {
  const row: EngineeringRow = {
    id: `${teamId}-row-3`,
    sourceRow: 3,
    projectNumber: "QA-1",
    parentProjectNumber: null,
    parentSourceRow: null,
    market: null,
    projectType: null,
    typeDescription: null,
    engineer: null,
    weeklyUpdate: null,
    td: null,
    vm: null,
    bomDate: null,
    bomSource: null,
    stage: null,
    milestoneDate: null,
    milestoneSource: null,
    completedDate: null,
    notes: null,
    sourceCountdown: null,
    sourceStatus: null,
    review: [],
    photos: [{ id: photoId, cell: "D3" }],
  };
  return {
    id: `${teamId}-${reportDate}`,
    teamId,
    reportDate,
    calculatedDate: null,
    fileName: `${teamId}-qa.xlsx`,
    sheet: "项目明细",
    fingerprint,
    rows: [row],
  };
}
function batch(source: EngineeringSnapshot, id = source.id): ImportBatch {
  return {
    id,
    fileName: source.fileName,
    sourceType: "Excel",
    status: "review",
    entityIds: [],
    submittedBy: editor.id,
    submittedAt: "2026-12-01T00:00:00Z",
    snapshots: [],
    lines: [],
    sheets: [],
    findings: [],
    engineeringSnapshot: source,
  };
}
function state(): Store {
  return {
    version: 2,
    revision: 1,
    users: [admin, editor, supervisor],
    snapshots: [],
    lines: [],
    batches: [],
    audit: [],
    engineeringSnapshots: [engineeringSource("fr")],
  };
}

test("engineering scope is separate from module, Sales scope and global administrator access", () => {
  const pending = { ...editor, engineeringTeamPermissions: undefined };
  assert.equal(canAccessModule(pending, "engineering-dashboard"), true);
  assert.equal(canViewEngineeringTeam(pending, "d3"), false);
  const salesOnly = {
    ...editor,
    access: undefined,
    permissions: { ddi: ["view" as const] },
  };
  assert.equal(canViewEngineeringTeam(salesOnly, "d3"), false);
  assert.equal(canAccessModule(salesOnly, "overview"), true);
  assert.equal(canViewEngineeringTeam(editor, "d3"), true);
  assert.equal(canViewEngineeringTeam(editor, "fr"), false);
  assert.equal(canEditEngineeringTeam(editor, "d3"), true);
  assert.equal(canPublishEngineeringTeam(editor, "d3"), false);
  assert.equal(canPublishEngineeringTeam(supervisor, "d3"), true);
  assert.equal(canPublishEngineeringTeam(supervisor, "fr"), false);
  assert.equal(engineeringTeamIds.length, 7);
  assert.ok(
    engineeringTeamIds.every((id) => canPublishEngineeringTeam(admin, id)),
  );
  assert.equal(
    canViewEngineeringTeam({ ...editor, disabled: true }, "d3"),
    false,
  );
  assert.equal(validEngineeringTeamPermissions({ unknown: ["view"] }), false);
  assert.equal(validEngineeringTeamPermissions({ d3: ["edit"] }), false);
  assert.equal(validEngineeringTeamPermissions({ d3: ["view", "edit"] }), true);
  assert.equal(securityChanged(editor, pending), true);
});

test("protected photos require an active row and permitted Team even when content is shared", async () => {
  let sources = [engineeringSource("d3"), engineeringSource("fr")];
  let reads = 0;
  const lookup = async (
    team: EngineeringTeamId,
    row: string,
    photo: string,
  ) => {
    reads++;
    return hasPublishedEngineeringPhoto(sources, team, row, photo);
  };
  assert.equal(
    await canReadEngineeringPhoto(lookup, editor, "d3", "d3-row-3", photoId),
    true,
  );
  assert.equal(
    await canReadEngineeringPhoto(lookup, editor, "fr", "fr-row-3", photoId),
    false,
  );
  assert.equal(
    await canReadEngineeringPhoto(lookup, editor, "d3", "fr-row-3", photoId),
    false,
  );
  assert.equal(
    await canReadEngineeringPhoto(
      lookup,
      admin,
      "d3",
      "d3-row-3",
      "../outside",
    ),
    false,
  );
  assert.equal(reads, 2);
  sources = sources.slice(1);
  assert.equal(
    await canReadEngineeringPhoto(lookup, admin, "d3", "d3-row-3", photoId),
    false,
  );
});

test("engineering review publishes a Team atomically with stale checks and preserves other Teams", () => {
  const store = state();
  const fr = structuredClone(store.engineeringSnapshots![0]);
  const draft = batch(engineeringSource("d3"));
  const changed = batch(engineeringSource("d3", "2026-12-01", "alternative"));
  store.batches.push(draft, changed);
  assert.equal(canReviewImport(editor, draft), true);
  assert.equal(canReviewImport(editor, batch(fr)), false);
  assert.equal(canReviewImport({ ...editor, access: undefined }, draft), false);
  const review = previewImport(store, draft);
  const stale = previewImport(store, changed);
  assert.deepEqual(review.selectedScopes, ["engineering:d3"]);
  assert.equal(review.options[0].engineeringAfter, "2026-11-30");
  assert.equal(review.options[0].after.engineeringRows, 1);
  assert.deepEqual(store.engineeringSnapshots, [fr]);
  assert.throws(
    () => publishReviewed(store, draft, editor, review),
    /not permitted/,
  );
  publishReviewed(store, draft, supervisor, review);
  assert.equal(store.revision, 2);
  assert.deepEqual(
    store.engineeringSnapshots?.find((item) => item.teamId === "fr"),
    fr,
  );
  assert.throws(
    () => publishReviewed(store, changed, supervisor, stale),
    /Review has changed/,
  );
  assert.deepEqual(
    previewImport(store, batch(engineeringSource("d3"), "duplicate"))
      .selectedScopes,
    [],
  );
  assert.ok(
    previewImport(
      store,
      batch(engineeringSource("d3", "2026-11-28", "old")),
    ).findings.some((finding) => finding.code === "engineering.olderPeriod"),
  );
  publishReviewed(store, draft, supervisor, review);
  assert.equal(store.revision, 2);
  restoreReviewed(
    store,
    draft,
    admin,
    previewRestore(store, draft).reviewVersion,
    "Restore QA source",
  );
  assert.deepEqual(store.engineeringSnapshots, [fr]);
});

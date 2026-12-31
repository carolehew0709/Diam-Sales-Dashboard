import { strict as assert } from "node:assert";
import { test } from "node:test";
import { read } from "xlsx";
import { PDFDocument } from "pdf-lib";
import {
  activeFreightInvite,
  changeFreightInvitation,
  confirmedFreightQuote,
  createFreightInquiry,
  updateFreightInquiry,
  freightGuestView,
  freightInvitationLink,
  freightSignIn,
  hashInvite,
  inviteFreightContact,
  listFreightQuotes,
  reviewFreightQuote,
  saveFreightGuest,
} from "../lib/freight-quote-service";
import {
  freightDocument,
  freightQuoteExcel,
  freightQuotePdf,
} from "../lib/freight-quote-export";
import {
  freightFeeCheck,
  freightGroups,
  invitationCode,
  freightMinorUnits,
  freightTotal,
  type FreightLine,
} from "../lib/freight-quote";
import type { Store, User } from "../lib/types";

const staff: User = {
  id: "staff",
  name: "Demo Staff",
  email: "internal@example.test",
  region: "APAC",
  role: "editor",
  crossRegionView: false,
  permissions: { ddc: ["view", "edit"] },
  access: { modules: ["freight-quotation"], export: true },
};

function fixture() {
  const state: Store = {
    version: 2,
    revision: 1,
    users: [],
    snapshots: [],
    lines: [],
    batches: [],
    audit: [],
  };
  const input = {
    entityId: "ddc",
    project: "DDC · 法国测试",
    pieces: "7",
    dimensions: "60 × 40 × 30 cm × 5 件，80 × 50 × 40 cm × 2 件",
    chargeableKg: "45.125",
    customer: "Demo Customer",
    origin: "深圳",
    destination: "Paris",
    mode: "sea-lcl",
    incoterm: "DAP",
    currency: "USD",
    ddcServiceFee: true,
    riskSurcharge: true,
    feeIds: ["main-freight", "delivery", "other"],
  };
  const inquiry = createFreightInquiry(state, staff, input);
  const createInvite = (contact: string, feeIds: string[]) =>
    inviteFreightContact(state, staff, {
      inquiryId: inquiry.id,
      contact,
      feeIds,
    });
  const a = createInvite("Demo A", input.feeIds);
  const b = createInvite("Demo B", ["delivery"]);
  const credential = (invite: typeof a) => ({
    id: invite.assignment.id,
    hash: hashInvite(invite.code),
  });
  const lines: FreightLine[] = [
    {
      feeId: "main-freight",
      name: "=EVIDENCE",
      amount: "2000.15",
      note: "含通关配送",
    },
    { feeId: "delivery", name: "", amount: "0", note: "" },
    { feeId: "other", name: "", amount: "", note: "" },
  ];
  return { state, inquiry, a, b, credential, lines };
}

test("cargo measurements are optional and invalid values cannot create inquiries", () => {
  const { state, inquiry } = fixture();
  for (const invalid of [{ pieces: "0" }, { pieces: "2.2" }, { chargeableKg: "-3" },
    { chargeableKg: "1e4" }, { dimensions: "x".repeat(201) }]) {
    assert.throws(() => createFreightInquiry(state, staff, { ...inquiry, ...invalid }), { status: 400 });
  }
  const legacy = createFreightInquiry(state, staff, {
    ...inquiry, pieces: undefined, dimensions: undefined, chargeableKg: undefined,
  });
  assert.equal(legacy.pieces, "");
  assert.equal(legacy.dimensions, "");
  assert.equal(legacy.chargeableKg, "");
});

test("freight login scope, draft visibility and revocation use the specific invitation", () => {
  const { state, a, b, credential, lines } = fixture();
  const id = a.assignment.id;
  const token = credential(a);
  assert.throws(() => activeFreightInvite(state, token.hash, b.assignment.id), {
    status: 401,
  });
  const view = freightGuestView(
    state,
    activeFreightInvite(state, token.hash, id),
  );
  assert.equal(view.assignment.contact, "Demo A");
  assert.equal(view.inquiry.pieces, "7");
  assert.equal(view.inquiry.dimensions, "60 × 40 × 30 cm × 5 件，80 × 50 × 40 cm × 2 件");
  assert.equal(view.inquiry.chargeableKg, "45.125");
  assert.equal("ddcServiceFee" in view.inquiry, false);
  assert.equal("inviteHash" in view.assignment, false);
  assert.throws(
    () =>
      saveFreightGuest(
        state,
        credential(b),
        { version: 1, validUntil: "", lines },
        false,
      ),
    { status: 400 },
  );
  assert.throws(
    () =>
      saveFreightGuest(
        state,
        token,
        { version: 1, validUntil: "", lines, id: b.assignment.id },
        false,
      ),
    { status: 400 },
  );
  assert.throws(
    () =>
      saveFreightGuest(
        state,
        token,
        {
          version: 1,
          validUntil: "",
          lines: [{ ...lines[0], amount: "NaN" }, ...lines.slice(1)],
        },
        false,
      ),
    { status: 400 },
  );
  const saved = saveFreightGuest(
    state,
    token,
    { version: 1, validUntil: "", lines },
    false,
  );
  assert.equal(saved.assignment.version, 2);
  assert.equal(
    "draft" in listFreightQuotes(state, staff).assignments[0],
    false,
  );
  const outsideScope: User = {
    ...staff,
    permissions: { ddi: ["view", "edit"] },
  };
  assert.deepEqual(listFreightQuotes(state, outsideScope).inquiries, []);
  assert.throws(
    () => listFreightQuotes(state, { ...staff, access: undefined }),
    { status: 403 },
  );
  const rotated = changeFreightInvitation(state, staff, { id }, false);
  assert.throws(() => activeFreightInvite(state, token.hash, id), {
    status: 401,
  });
  assert.equal(
    activeFreightInvite(state, hashInvite(rotated.code), id).draft.lines[0]
      .amount,
    "2000.15",
  );
  changeFreightInvitation(state, staff, { id }, true);
  assert.throws(
    () => activeFreightInvite(state, hashInvite(rotated.code), id),
    { status: 401 },
  );
});

test("staff can retrieve a scoped link after reload without invalidating a preexisting invitation", (t) => {
  const original = process.env.DIAM_SESSION_SECRET;
  process.env.DIAM_SESSION_SECRET = "local-only-freight-link-test-secret";
  t.after(() => {
    if (original === undefined) delete process.env.DIAM_SESSION_SECRET;
    else process.env.DIAM_SESSION_SECRET = original;
  });
  const { state, a, b } = fixture();
  const id = a.assignment.id;
  const snapshot = structuredClone(state);
  const link = freightInvitationLink(state, staff, id);
  assert.equal(freightInvitationLink(snapshot, staff, id).code, link.code);
  assert.deepEqual(state, snapshot);
  assert.equal(freightSignIn(state, link.code).id, id);
  assert.equal(freightSignIn(state, a.code).id, id);
  assert.equal(freightSignIn(state, b.code).id, b.assignment.id);
  assert.equal(JSON.stringify(listFreightQuotes(state, staff)).includes(link.code), false);
  assert.equal("draft" in link.assignment, false);
  assert.equal("inviteHash" in link.assignment, false);
  const restrictedUsers: User[] = [
    { ...staff, access: undefined },
    { ...staff, permissions: { ddc: ["view"] } },
    { ...staff, permissions: { ddi: ["view", "edit"] } },
  ];
  for (const user of restrictedUsers) {
    assert.throws(() => freightInvitationLink(state, user, id), { status: 403 });
  }
  changeFreightInvitation(state, staff, { id }, false);
  assert.throws(() => freightSignIn(state, link.code), { status: 401 });
  assert.throws(() => freightSignIn(state, a.code), { status: 401 });
  const replacement = freightInvitationLink(state, staff, id);
  assert.equal(freightSignIn(state, replacement.code).id, id);
  changeFreightInvitation(state, staff, { id }, true);
  assert.throws(() => freightSignIn(state, replacement.code), { status: 401 });
  assert.throws(() => freightInvitationLink(state, staff, id), { status: 401 });
  assert.equal(freightSignIn(state, b.code).id, b.assignment.id);
  state.freightQuotes!.assignments[1].inviteExpiresAt = new Date(0).toISOString();
  assert.throws(() => freightInvitationLink(state, staff, b.assignment.id), { status: 401 });
});

test("review versions and both formal downloads use the final sum including zero and excluding blanks", async () => {
  const { state, a, credential, lines } = fixture();
  const id = a.assignment.id;
  const draft = { validUntil: "2030-01-01", lines };
  assert.equal(freightMinorUnits("0.29"), 29);
  assert.equal(freightMinorUnits("12.345"), null);
  assert.equal(freightTotal(lines), 200015);
  assert.throws(() => confirmedFreightQuote(state, staff, id), { status: 409 });
  saveFreightGuest(state, credential(a), { ...draft, version: 1 }, true);
  assert.throws(
    () => reviewFreightQuote(state, staff, { id, version: 1 }, "confirmed"),
    { status: 409 },
  );
  reviewFreightQuote(
    state,
    staff,
    { id, version: 2, note: "Please confirm terms" },
    "returned",
  );
  const revised = [{ ...lines[0], amount: "3000.25" }, ...lines.slice(1)];
  saveFreightGuest(
    state,
    credential(a),
    { ...draft, lines: revised, version: 3 },
    true,
  );
  const fees = { ddc: true, risk: true, riskBase: "2400.35" };
  assert.deepEqual(freightFeeCheck(freightTotal(revised), fees), {
    ddc: 45004,
    risk: 2400,
  });
  assert.deepEqual(
    freightFeeCheck(200015, { ddc: false, risk: true, riskBase: "" }),
    { ddc: 0, risk: null },
  );
  const confirmed = reviewFreightQuote(
    state,
    staff,
    { id, version: 4, fees },
    "confirmed",
  );
  assert.equal(confirmed.revisions[0].lines[0].amount, "2000.15");
  assert.equal(confirmed.revisions[1].review?.fees?.riskBase, fees.riskBase);
  assert.throws(
    () =>
      saveFreightGuest(state, credential(a), { ...draft, version: 5 }, false),
    { status: 409 },
  );
  assert.throws(
    () =>
      confirmedFreightQuote(
        state,
        { ...staff, access: { modules: ["freight-quotation"], export: false } },
        id,
      ),
    { status: 403 },
  );
  const { inquiry, revision } = confirmedFreightQuote(state, staff, id);
  const document = freightDocument(inquiry, revision, id, "zh-CN");
  assert.equal(document.total, 300025);
  for (const value of [inquiry.pieces, inquiry.dimensions, inquiry.chargeableKg])
    assert.ok(document.facts.some(([, text]) => text === value));
  assert.deepEqual(
    document.rows.map(({ cents }) => cents),
    [300025, 0],
  );
  assert.equal(JSON.stringify(document).includes("2400.35"), false);
  const [excel, pdf] = await Promise.all([
    freightQuoteExcel(document),
    freightQuotePdf(document),
  ]);
  const workbook = read(excel);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const cells = Object.keys(sheet).filter((key) => /^A\d+$/.test(key));
  const expense = cells.find((key) => sheet[key].v === "运费 · =EVIDENCE");
  assert.ok(expense);
  for (const label of ["件数", "尺寸（长 × 宽 × 高）", "计费重（kg）"])
    assert.ok(cells.some((key) => sheet[key].v === label));
  assert.equal(sheet[expense].f, undefined);
  assert.equal(sheet["B" + expense.slice(1)].v, 3000.25);
  assert.equal(sheet["B" + cells.at(-1)?.slice(1)].v, 3000.25);
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
});

test("FCL sizes, draft without expiry and submission with one zero amount", async () => {
  const { state, inquiry } = fixture();
  const input = { ...inquiry, mode: "sea-fcl", containerType: "20GP", containerCount: "1" };
  for (const invalid of [{ containerType: "40HC" }, { containerType: "" }, { containerCount: "" },
    { containerCount: "0" }, { containerCount: "1.5" }, { mode: "air" }]) {
    assert.throws(() => createFreightInquiry(state, staff, { ...input, ...invalid }), { status: 400 });
  }
  for (const containerType of ["20GP", "40GP", "40HQ"]) {
    const created = createFreightInquiry(state, staff, { ...input, containerType });
    assert.deepEqual(created.container, { type: containerType, count: 1 });
    const { assignment, code } = inviteFreightContact(state, staff, {
      inquiryId: created.id, contact: "Test", feeIds: created.feeIds,
    });
    const guest = freightGuestView(state, activeFreightInvite(state, hashInvite(code), assignment.id));
    assert.deepEqual(guest.inquiry.container, created.container);
    const draft = structuredClone(guest.assignment.draft);
    draft.lines[0].amount = "0";
    const token = { id: assignment.id, hash: hashInvite(code) };
    saveFreightGuest(state, token, { ...draft, version: 1 }, false);
    assert.throws(() => saveFreightGuest(state, token, { ...draft, version: 2 }, true),
      { status: 400, message: "freight.submitRequirements" });
    saveFreightGuest(state, token, { ...draft, version: 2, validUntil: "2030-02-01" }, true);
    const confirmed = reviewFreightQuote(state, staff, { id: assignment.id, version: 3 }, "confirmed");
    const doc = freightDocument(created, confirmed.revisions[0], assignment.id, "zh-CN");
    assert.equal(doc.rows.length, 1);
    assert.equal(doc.total, 0);
    assert.ok(doc.facts.some(([, text]) => text.includes("1 × " + containerType)));
    if (containerType === "20GP") {
      const book = read(await freightQuoteExcel(doc));
      assert.match(JSON.stringify(book.Sheets[book.SheetNames[0]]), /1 × 20GP/);
      assert.equal((await PDFDocument.load(await freightQuotePdf(doc))).getPageCount(), 1);
    }
  }
});

test("quick retries reuse an inquiry and only empty identical copies collapse", () => {
  const { state, inquiry } = fixture();
  const data = state.freightQuotes!;
  const audit = state.audit.length;
  assert.equal(createFreightInquiry(state, staff, { ...inquiry }).id, inquiry.id);
  assert.equal(state.audit.length, audit);
  const copy = { ...inquiry, id: "empty-copy" };
  data.inquiries.unshift(copy);
  assert.equal(listFreightQuotes(state, staff).inquiries[0].id, inquiry.id);
  assert.equal(listFreightQuotes(state, staff).inquiries.length, 1);
  assert.equal(data.inquiries.length, 2);
  inviteFreightContact(state, staff, { inquiryId: copy.id, contact: "Test", feeIds: copy.feeIds });
  assert.equal(listFreightQuotes(state, staff).inquiries.length, 2);
  createFreightInquiry(state, staff, { ...inquiry, currency: "EUR" });
  data.inquiries.push({ ...inquiry, id: "older", createdAt: "2020-01-01T00:00:00Z" });
  assert.equal(listFreightQuotes(state, staff).inquiries.length, 4);
});

test("inquiry corrections preserve identity, require edit scope and stop at the first invitation", () => {
  const { state, inquiry } = fixture();
  const original = createFreightInquiry(state, staff, { ...inquiry, project: "Incomplete", dimensions: "" });
  delete original.version; // legacy uninvited inquiry
  const edit = { ...original, version: 1, pieces: "9", dimensions: "60 x 40 x 35 cm",
    mode: "sea-fcl", containerType: "40HQ", containerCount: "2", feeIds: ["delivery"] };
  const invite = { inquiryId: original.id, contact: "Example", feeIds: ["delivery"] };
  assert.throws(() => updateFreightInquiry(state, { ...staff, permissions: { ddc: ["view"] } }, edit), { status: 403 });
  assert.throws(() => updateFreightInquiry(state, staff, { ...edit, entityId: "ddi" }), { status: 403 });
  assert.throws(() => updateFreightInquiry(state, staff, { ...edit, pieces: "-7" }), { status: 400 });
  assert.throws(() => updateFreightInquiry(state, staff, { ...inquiry, id: original.id }), { status: 409 });
  const saved = updateFreightInquiry(state, staff, edit);
  assert.equal(saved.id, original.id);
  assert.equal(saved.createdAt, original.createdAt);
  assert.equal(saved.version, 2);
  assert.equal(saved.pieces, "9");
  assert.deepEqual(saved.container, { type: "40HQ", count: 2 });
  assert.equal(state.freightQuotes!.inquiries.length, 2);
  assert.equal(state.audit.at(-1)?.action, "freight.inquiryUpdated");
  assert.throws(() => updateFreightInquiry(state, staff, edit), { status: 409 });
  assert.throws(() => inviteFreightContact(state, staff, invite), { status: 409 });
  const link = inviteFreightContact(state, staff, { ...invite, inquiryVersion: saved.version });
  assert.throws(() => updateFreightInquiry(state, staff, { ...edit, version: 2, currency: "EUR" }),
    { status: 409, message: "freight.inquiryLocked" });
  const guest = freightGuestView(state, activeFreightInvite(state, hashInvite(link.code)));
  assert.equal(guest.inquiry.currency, "USD");
  assert.equal(guest.inquiry.pieces, "9");
  assert.deepEqual(guest.assignment.feeIds, ["delivery"]);
});

test("localized fees remain visible beside supplier text in current and historical quotes", () => {
  const { inquiry, a, lines } = fixture();
  const revision = { number: 1, submittedAt: "2026-01-01", validUntil: "2026-02-01",
    lines: [{ ...lines[0], name: "USD2000" }, { ...lines[1], name: "派送费" }],
    review: { outcome: "confirmed" as const, at: "2026-01-01", actor: staff.id, note: "" } };
  const zh = freightDocument(inquiry, revision, a.assignment.id, "zh-CN");
  assert.deepEqual(zh.rows.map((row) => row.label), ["运费 · USD2000", "派送费"]);
  assert.equal(zh.total, 200015);
  const en = freightDocument(inquiry, revision, a.assignment.id, "en");
  assert.match(en.rows[0].label, /[A-Za-z]+ · USD2000$/);
  assert.equal(revision.lines[0].name, "USD2000");
});

test("supplier link paste and raw invitation codes resolve locally without accepting partial codes", () => {
  const code = "AB_-" + "z".repeat(39);
  assert.equal(invitationCode(" " + code + " "), code);
  assert.equal(invitationCode("#access=" + code), code);
  assert.equal(invitationCode("https://example.test/en/freight-offer#access=" + code), code);
  assert.equal(invitationCode(code.slice(1)), "");
  assert.equal(invitationCode("https://example.test/?access=" + code), "");
});

test("FCL optional charges stay scoped from inquiry to supplier to formal totals", () => {
  const { state, inquiry } = fixture();
  const fees = [...freightGroups.seaFcl];
  assert.deepEqual(fees, ["booking", "thc", "manifest", "documentation"]);
  assert.throws(() => createFreightInquiry(state, staff, { ...inquiry, feeIds: fees }), { status: 400 });
  const sea = createFreightInquiry(state, staff, { ...inquiry, mode: "sea-fcl",
    containerType: "20GP", containerCount: "1", feeIds: [...fees, "other"] });
  const invite = inviteFreightContact(state, staff, { inquiryId: sea.id, contact: "Demo", feeIds: fees });
  const credential = { id: invite.assignment.id, hash: hashInvite(invite.code) };
  const draft = freightGuestView(state, activeFreightInvite(state, credential.hash)).assignment.draft;
  assert.deepEqual(draft.lines.map((line) => line.feeId), fees);
  const lines = draft.lines.map((line, i) => ({ ...line, amount: ["10.25", "20", "0", "4.05"][i] }));
  const body = { lines, validUntil: "2030-02-01", version: 1 };
  assert.throws(() => saveFreightGuest(state, credential, { ...body,
    lines: [...lines, { ...lines[0], feeId: "other" }] }, true), { status: 400 });
  saveFreightGuest(state, credential, body, true);
  const reviewed = reviewFreightQuote(state, staff, { id: credential.id, version: 2 }, "confirmed");
  const doc = freightDocument(sea, reviewed.revisions[0], credential.id, "zh-CN");
  assert.equal(doc.total, 3430);
  assert.deepEqual(doc.rows.map((row) => row.label), ["订舱费", "码头操作费（THC）", "舱单费", "文件费"]);
  assert.deepEqual(freightDocument(sea, reviewed.revisions[0], credential.id, "en").rows.map(row => row.label),
    ["Booking fee", "Terminal handling charge (THC)", "Manifest fee", "Documentation fee"]);
});

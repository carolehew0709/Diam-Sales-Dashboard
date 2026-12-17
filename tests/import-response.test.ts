import assert from "node:assert/strict";
import { test } from "node:test";
import { readImportResponse } from "../lib/import-response";

test("import responses preserve API errors and distinguish an HTML gateway response", async () => {
  await assert.rejects(
    readImportResponse(Response.json({ ok: false, error: "import.storage" }, { status: 503 })),
    { message: "import.storage" },
  );
  await assert.rejects(
    readImportResponse(new Response("<html>Request Entity Too Large</html>", { status: 413 }), { engineeringUpload: true }),
    { message: "engineering.importProxyTooLarge" },
  );
  await assert.rejects(
    readImportResponse(new Response("<html>Gateway Timeout</html>", { status: 504 })),
    { message: "import.gatewayError" },
  );
  await assert.rejects(
    readImportResponse(new Response("<html>Unexpected sign-in page</html>"), { fallback: "import.loadError" }),
    { message: "import.loadError" },
  );
  const result = { ok: true, batch: { status: "review" } };
  assert.deepEqual(await readImportResponse(Response.json(result)), result);
});

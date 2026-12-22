import { messages, type MessageKey } from "./i18n";

// The private v1.5.1 client is served through the authenticated same-origin
// proxy. Keep its package unchanged and adapt only its three known scripts.
export function supplierFeedback(route: string, source: string) {
  if (!["/admin.js", "/detail.js", "/form.js"].includes(route)) return source;
  const label = (key: MessageKey) =>
    "(document.documentElement.lang.startsWith('en') ? " +
    JSON.stringify(messages.en[key]) +
    " : " +
    JSON.stringify(messages["zh-CN"][key]) +
    ")";
  const unknown = label("write.supplierUnknown");
  const refresh = label("write.supplierRefresh");
  const partial = label("write.supplierPartial");
  const draft = label("write.supplierDraft");
  let client = source.replaceAll("await fetch(", "await diamPortalRequest(");
  if (route === "/admin.js") {
    client = client
      .replace(
        /await loadApps\(\);\s*showQr\(d\.app\.id\);/,
        "try { await loadApps(); showQr(d.app.id); } catch { toast(" +
          refresh +
          "); }",
      )
      .replace(
        /await loadApps\(\);\s*toast\('已删除'\);/,
        "try { await loadApps(); toast('已删除'); } catch { toast(" +
          refresh +
          "); }",
      );
  }
  if (route === "/form.js") {
    client = client
      .replace(
        "el.textContent = '保存失败，请检查网络'",
        "el.textContent = e.message || " + unknown,
      )
      .replace("'签名保存失败：' + e.message", "e.message || " + unknown);
  }
  if (route === "/detail.js") {
    // Scoring can consist of separate writes per department.
    client = client.replace(
      /try \{\s*let last = null;([\s\S]*?last = j;[\s\S]*?)toast\(e\.message, true\);/,
      (_, body: string) =>
        "let last = null; try {" +
        body +
        "toast(last ? " +
        partial +
        " : e.message, true);",
    );
  }
  // The client saves the form before its separate final submission.
  // Keep a lost submission response distinct from an unsaved draft.
  const interrupted =
    route === "/form.js"
      ? "(String(url).endsWith('/submit') ? " + draft + " : " + unknown + ")"
      : unknown;
  // Preserve validation / authorization responses. Never replay a mutation.
  // The supplier service has a separate database and no Dashboard receipts.
  return (
    client +
    `
async function diamPortalRequest(url, options) {
  if (!options?.method || /^(GET|HEAD)$/i.test(options.method)) return fetch(url, options);
  try {
    const res = await fetch(url, options);
    if (res.status >= 500 || res.status === 408) throw Error();
    if (res.ok && res.status !== 204) {
      const result = await res.clone().json();
      if (!result || typeof result !== "object" || Array.isArray(result)) throw Error();
      if (url === "/api/apps" && options.method === "POST" && !result.app?.id) throw Error();
    }
    return res;
  } catch {
    throw new Error(${interrupted});
  }
}
`
  );
}

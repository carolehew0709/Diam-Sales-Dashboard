import { translate, type Locale } from "./i18n";

// This must run even when the application bundle itself is unavailable.
// Do not include route parameters or exception text in the recovery record.
function copy(locale: Locale) {
  return [
    translate(locale, "startup.title"),
    translate(locale, "startup.detail"),
    translate(locale, "startup.reload"),
  ];
}

const strings = JSON.stringify([copy("en"), copy("zh-CN")]).replace(
  /</g,
  "\\u003c",
);

export const startupRecoveryScript = String.raw`(function () {
  if (window.__diamStartup) return;
  window.__diamStartup = true;
  var labels = ${strings}[location.pathname.split("/")[1] === "zh-CN" ? 1 : 0];
  var key = "diam.startup.retry.v1";
  var mounted = false, leaving = false, failed = false, panel, timer, observer, retryButton;
  var sent = Object.create(null);
  var prior = false;
  try { prior = sessionStorage.getItem(key) === "1"; } catch (_) {}

  function report(code, asset) {
    if (sent[code] || typeof fetch !== "function") return;
    sent[code] = true;
    try {
      fetch("/api/client-events", {
        method: "POST", credentials: "omit", keepalive: true,
        cache: "no-store", referrerPolicy: "no-referrer",
        headers: {
          "X-Diam-Event": code,
          "X-Diam-Phase": mounted ? "app" : prior ? "repeat" : "start",
          "X-Diam-Asset": asset || "-"
        }
      }).catch(function () {});
    } catch (_) {}
  }

  function clearLock() {
    try { sessionStorage.removeItem(key); } catch (_) {}
  }

  // Do not depend on React, downloaded fonts or CSS for the offline prompt.
  function showRetry() {
    if (mounted || leaving || !document.body || (panel && panel.isConnected)) return;
    panel = document.createElement("div");
    panel.id = "diam-startup-retry";
    panel.setAttribute("role", "alert");
    panel.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#f5f3ec;color:#191915;font:16px/1.6 system-ui,sans-serif;display:grid;place-content:center;text-align:center;padding:22px";
    var title = document.createElement("strong"), message = document.createElement("p");
    var button = document.createElement("button");
    title.textContent = labels[0];
    title.style.fontSize = "22px";
    message.textContent = labels[1];
    button.textContent = labels[2];
    button.style.cssText = "cursor:pointer;font:inherit;background:#191915;border:0;color:white;padding:12px 26px;border-radius:10px;margin:10px auto";
    retryButton = button;
    panel.append(title, message, button);
    document.body.appendChild(panel);
  }

  // A partially hydrated React root can intercept a click before it reaches
  // the button. Capture only the independent control, including keyboard clicks.
  function manualRetry(event) {
    if (mounted || leaving || !retryButton || event.target !== retryButton) return;
    event.stopPropagation();
    clearLock();
    location.reload();
  }

  function interrupted(code, asset) {
    if (leaving) return;
    report(code, asset);
    if (mounted || failed) return;
    failed = true;
    clearTimeout(timer);
    // A single fresh document requests the failed chunks again without
    // executing duplicate webpack runtimes. An unavailable lock fails closed.
    if (!prior && navigator.onLine !== false) {
      try {
        sessionStorage.setItem(key, "1");
        if (sessionStorage.getItem(key) === "1") {
          leaving = true;
          location.reload();
          return;
        }
      } catch (_) { leaving = false; }
    }
    // Next can replace the entire body with its built-in error page after a
    // rejected chunk. Keep the independent retry control across that swap.
    observer = new MutationObserver(showRetry);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener("click", manualRetry, true);
    showRetry();
  }

  function localChunk(source) {
    try {
      var u = new URL(source, location.href);
      if (u.origin !== location.origin || !u.pathname.startsWith("/_next/static/chunks/")) return "";
      var name = u.pathname.split("/").pop();
      return /^(?:[a-zA-Z0-9_-]+[.-])?[a-f0-9]{8,32}\.js$/.test(name) ? name : "";
    } catch (_) { return ""; }
  }

  window.addEventListener("error", function (event) {
    var target = event.target;
    if (target && target.tagName === "SCRIPT") {
      var chunk = localChunk(target.src);
      if (chunk) interrupted("script", chunk);
      return;
    }
    var file = localChunk(event.filename);
    if (!file && !(event.error && event.error.name === "ChunkLoadError")) return;
    if (event.error && event.error.name === "ChunkLoadError") interrupted("chunk", localChunk(event.error.request));
    else if (!mounted && event.error && event.error.name === "SyntaxError") interrupted("parse", file);
    else report("exception", file);
  }, true);
  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    if (reason && reason.name === "ChunkLoadError") interrupted("chunk", localChunk(reason.request));
    else report("rejection");
  });
  window.addEventListener("diam:fatal", function () {
    report("render");
    clearTimeout(timer);
  });
  window.addEventListener("diam:mounted", function () {
    if (mounted) return;
    mounted = true;
    clearTimeout(timer);
    if (observer) {
      observer.disconnect();
      window.removeEventListener("click", manualRetry, true);
    }
    if (panel) panel.remove();
    if (prior) report("recovered");
    clearLock();
  });
  window.addEventListener("pagehide", function () { leaving = true; clearTimeout(timer); });
  function watch() {
    timer = setTimeout(function () {
      if (!mounted) interrupted("timeout");
    }, 25000);
  }
  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    leaving = false;
    if (!mounted && !failed) watch();
  });
  watch();
})();`;

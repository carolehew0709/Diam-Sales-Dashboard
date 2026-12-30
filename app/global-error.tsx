"use client";

import { useEffect, useState } from "react";
import { translate, type Locale } from "@/lib/i18n";

// The root boundary has no I18nProvider. Do not display the exception or
// automatically reload an already interactive form.
export default function GlobalError() {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    if (location.pathname.startsWith("/zh-CN/")) setLocale("zh-CN");
    window.dispatchEvent(new Event("diam:fatal"));
  }, []);

  return (
    <html lang={locale}>
      <body style={{ margin: 0 }}>
        <main
          role="alert"
          style={{
            display: "grid",
            placeContent: "center",
            minHeight: "100vh",
            background: "#f5f3ec",
            color: "#191915",
            textAlign: "center",
            font: "16px/1.6 system-ui, sans-serif",
          }}
        >
          <h1 style={{ fontSize: 22 }}>{translate(locale, "startup.title")}</h1>
          <p style={{ maxWidth: 460, padding: "0 24px" }}>
            {translate(locale, "startup.interrupted")}
          </p>
          <button
            style={{
              margin: "10px auto",
              background: "#191915",
              color: "white",
              border: 0,
              borderRadius: 10,
              padding: "12px 26px",
              cursor: "pointer",
              font: "inherit",
            }}
            onClick={() => location.reload()}
          >
            {translate(locale, "startup.reload")}
          </button>
        </main>
      </body>
    </html>
  );
}

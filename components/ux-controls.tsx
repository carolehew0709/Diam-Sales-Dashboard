import { useEffect, useState, useRef } from "react";
import {
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  ArrowUp,
} from "lucide-react";
import { useI18n } from "./i18n-provider";
export function FilterTools({
  summary,
  reset,
}: {
  summary: string;
  reset: () => void;
}) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        ref.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  return (
    <div className="ux-tools">
      <button
        type="button"
        ref={ref}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <SlidersHorizontal size={16} />
        <strong>{tr("ux.filters")}</strong>
        <span>{summary}</span>
        <ChevronDown size={16} />
      </button>
      <button
        type="button"
        className="ux-reset"
        title={tr("ux.reset")}
        aria-label={tr("ux.reset")}
        onClick={reset}
      >
        <RotateCcw size={16} />
      </button>
    </div>
  );
}
export function ToTop() {
  const { tr } = useI18n();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const scroll = () => setVisible(window.scrollY > window.innerHeight * 1.3);
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  return visible ? (
    <button
      type="button"
      className="ux-top"
      title={tr("ux.back")}
      aria-label={tr("ux.back")}
      onClick={() =>
        window.scrollTo({
          top: 0,
          behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
            ? "instant"
            : "smooth",
        })
      }
    >
      <ArrowUp size={18} />
    </button>
  ) : null;
}

export function useDraftGuard(dirty: boolean) {
  const { tr } = useI18n();
  useEffect(() => {
    if (!dirty) return;
    function unload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    function follow(e: MouseEvent) {
      const link = (e.target as Element)?.closest?.("a[href]");
      if (
        !link ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        link.hasAttribute("download") ||
        link.getAttribute("target") === "_blank"
      )
        return;
      const url = new URL((link as HTMLAnchorElement).href, location.href);
      if (
        url.pathname !== location.pathname &&
        !window.confirm(tr("ux.unsaved"))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", follow, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", follow, true);
    };
  }, [dirty, tr]);
}

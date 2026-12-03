"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isDashboardSection, sectionPath, type Page } from "@/lib/routes";
import type { Locale } from "@/lib/i18n";

export function useDashboardNavigation(page: Page, locale: Locale) {
  const header = useRef<HTMLElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const destination = useRef<string | null>(null);
  const prepareNavigation = useCallback(
    (href: string) => {
      const target = new URL(href, window.location.href);
      destination.current =
        target.hash || target.pathname === pathname ? null : target.pathname;
    },
    [pathname],
  );
  const measure = useCallback(() => {
    const element = header.current;
    if (!element) return;
    document.documentElement.style.setProperty(
      "--dashboard-header-height",
      `${element.getBoundingClientRect().height}px`,
    );
  }, []);

  useLayoutEffect(() => {
    const element = header.current;
    if (!element) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  useLayoutEffect(() => {
    measure();
    if (destination.current === pathname) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    destination.current = null;
  }, [measure, pathname, locale]);

  useEffect(() => {
    if (page !== "overview") return;
    let pending: MutationObserver | undefined;
    const followLegacyLink = () => {
      pending?.disconnect();
      const section = window.location.hash.slice(1);
      if (!isDashboardSection(section)) return;
      if (
        section !== "overview" &&
        section !== "analysis" &&
        section !== "business-units"
      ) {
        const href = sectionPath(locale, section);
        prepareNavigation(href);
        router.replace(href, { scroll: false });
        return;
      }
      const locate = () => {
        const element = document.getElementById(section);
        if (!element) return false;
        element.scrollIntoView({ block: "start" });
        return true;
      };
      if (!locate()) {
        pending = new MutationObserver(() => {
          if (locate()) pending?.disconnect();
        });
        pending.observe(document.body, { subtree: true, childList: true });
      }
    };
    followLegacyLink();
    window.addEventListener("hashchange", followLegacyLink);
    return () => {
      pending?.disconnect();
      window.removeEventListener("hashchange", followLegacyLink);
    };
  }, [page, locale, prepareNavigation, router]);

  return { header, prepareNavigation };
}

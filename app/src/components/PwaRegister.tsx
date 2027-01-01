"use client";

import { useEffect } from "react";

function collectLoadedShellUrls(): string[] {
  const urls = new Set<string>(["/", "/manifest.webmanifest"]);
  try {
    document
      .querySelectorAll<HTMLScriptElement>("script[src]")
      .forEach((el) => {
        if (el.src) urls.add(el.src);
      });
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')
      .forEach((el) => {
        if (el.href) urls.add(el.href);
      });
    if (typeof performance !== "undefined" && performance.getEntriesByType) {
      for (const entry of performance.getEntriesByType("resource")) {
        if (entry.name && entry.name.includes("/_next/static/")) {
          urls.add(entry.name);
        }
      }
    }
  } catch {
    // Ignore DOM / ResourceTiming inspection errors
  }
  return Array.from(urls);
}

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    const isSecure =
      window.isSecureContext ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecure) return;

    // During `next dev`, unregister any stale service worker so HMR chunks are never served from cache
    if (process.env.NODE_ENV === "development") {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
      return;
    }

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        const urls = collectLoadedShellUrls();
        reg.active?.postMessage({ type: "WARM_URLS", urls });
      })
      .catch(() => {
        // Non-fatal in restricted contexts
      });
  }, []);

  return null;
}

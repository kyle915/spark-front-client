import { useEffect, useState } from "react";

const ENTRY_SCRIPT_RE = /<script[^>]+type=["']module["'][^>]+src=["']([^"']*\/assets\/index-[^"']+\.js)["']/i;
const DEFAULT_THROTTLE_MS = 120_000;

/**
 * Extracts the running entry bundle URL from the current document so we can
 * detect when a newer deploy landed while an ambassador kept a tab open
 * (including Safari Private Mode tabs that never auto-reload).
 */
export function currentEntryBundleSrc(doc: Document | null | undefined = typeof document !== "undefined" ? document : null): string | null {
  if (!doc) return null;
  const scripts = doc.querySelectorAll('script[type="module"][src]');
  for (const el of scripts) {
    const src = el.getAttribute("src") ?? "";
    if (/\/assets\/index-[^"']+\.js/.test(src)) {
      return src.split("?")[0] ?? src;
    }
  }
  return null;
}

/** Extracts the entry bundle URL from a freshly fetched HTML shell. */
export function extractEntryBundleFromHtml(html: string): string | null {
  const match = ENTRY_SCRIPT_RE.exec(html);
  if (!match?.[1]) return null;
  return match[1].split("?")[0] ?? match[1];
}

/**
 * Pure check comparing the currently running bundle against the live HTML.
 * Returns true only when both URLs are known and differ.
 */
export function isNewerBundleAvailable(currentSrc: string | null, liveHtml: string): boolean {
  if (!currentSrc) return false;
  const liveSrc = extractEntryBundleFromHtml(liveHtml);
  if (!liveSrc) return false;
  return liveSrc !== currentSrc;
}

/**
 * PII-safe detail formatter for `queued recap refused (400)` beacons so ops
 * can see which field failed validation without exposing personal contact info.
 */
export function formatQueuedRecapRefusalDetail(
  status: number | string | undefined,
  message?: string | null,
): string {
  const code = status ?? "?";
  const base = `queued recap refused (${code})`;
  const cleaned = String(message ?? "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, "[phone]")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return base;
  return `${base}: ${cleaned}`.slice(0, 200);
}

/**
 * Checks on tab focus / visibilitychange (throttled) whether a newer deploy
 * is live for `/checkin/*`. Never reloads automatically — only surfaces a
 * calm tap-to-refresh banner so drafts stay untouched until the BA taps it.
 */
export function useCheckinBuildUpdate(throttleMs = DEFAULT_THROTTLE_MS): boolean {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof fetch !== "function") return;
    const runningSrc = currentEntryBundleSrc();
    if (!runningSrc) return;

    let lastChecked = Date.now();
    let cancelled = false;

    const check = async () => {
      if (cancelled || updateAvailable) return;
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastChecked < throttleMs) return;
      lastChecked = now;
      try {
        const res = await fetch(window.location.href, {
          cache: "no-store",
          headers: { Accept: "text/html" },
        });
        if (!res.ok || cancelled) return;
        const html = await res.text();
        if (!cancelled && isNewerBundleAvailable(runningSrc, html)) {
          setUpdateAvailable(true);
        }
      } catch {
        /* offline / weak signal — never interrupt the BA */
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onFocus = () => void check();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [throttleMs, updateAvailable]);

  return updateAvailable;
}

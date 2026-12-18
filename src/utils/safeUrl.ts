/**
 * Protocol-safe URL normalizers for dynamic links, embeds, and popups.
 *
 * Blocks dangerous schemes (`javascript:`, `vbscript:`, `data:`, `file:`,
 * `blob:`) and protocol-relative open redirects (`//evil.example`) before any
 * server- or user-supplied URL reaches `href`, `iframe[src]`, or `window.open`.
 */

const SINGLE_SLASH_RELATIVE_RE = /^\/(?!\/|\\)/;

function cleanRawUrl(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  // Strip ASCII control chars & trim whitespace (mirrors WHATWG URL parsing)
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001F\u007F]+/g, "").trim();
}

/**
 * External links only: allows `https:` and `http:` URLs.
 * Rejects relative paths, protocol-relative URLs, and all non-HTTP(S) schemes.
 */
export function toSafeExternalHref(
  raw: string | null | undefined,
): string | null {
  const cleaned = cleanRawUrl(raw);
  if (!cleaned || cleaned.startsWith("//")) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * General anchor links: allows single-slash same-origin relative paths plus
 * `https:`, `http:`, `mailto:`, and `tel:`.
 */
export function toSafeHref(raw: string | null | undefined): string | null {
  const cleaned = cleanRawUrl(raw);
  if (!cleaned || cleaned.startsWith("//")) return null;
  if (SINGLE_SLASH_RELATIVE_RE.test(cleaned)) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:" ||
      parsed.protocol === "tel:"
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Embedded media/iframe/document sources: allows single-slash same-origin
 * relative paths and `https:` only (blocks `http:`, `javascript:`, `data:`, etc.).
 */
export function toSafeEmbedSrc(raw: string | null | undefined): string | null {
  const cleaned = cleanRawUrl(raw);
  if (!cleaned || cleaned.startsWith("//")) return null;
  if (SINGLE_SLASH_RELATIVE_RE.test(cleaned)) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

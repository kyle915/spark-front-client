import type { CSSProperties } from "react";

// Shared check-in chrome styles, extracted from SparkCheckin.tsx in the step split.

const DARK_INK = "#171a1c";

function parseHexRgb(raw: string | null | undefined): [number, number, number] | null {
  const cleaned = (raw ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0]! + cleaned[0]!, 16);
    const g = parseInt(cleaned[1]! + cleaned[1]!, 16);
    const b = parseInt(cleaned[2]! + cleaned[2]!, 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

/** WCAG 2.1 relative luminance in [0, 1], or null if not a 3/6-digit hex color. */
export function hexRelativeLuminance(hex: string | null | undefined): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Filled button / pill background that never disappears into Check-In's white
 * (`#f2f4f4`) or white (`#ffffff`) cards when a dark-theme brand stores
 * `#ffffff` / `#f2f4f4` as `brand.primaryColor`.
 */
export function safeButtonAccent(accent: string | null | undefined): string {
  const lum = hexRelativeLuminance(accent);
  if (lum === null || lum > 0.84) {
    return DARK_INK;
  }
  return accent!.trim();
}

/** Readable label color (`#ffffff` vs `#0a0d09`) on top of a filled accent background. */
export function inkOnAccent(bgHex: string | null | undefined): string {
  const lum = hexRelativeLuminance(bgHex);
  if (lum !== null && lum < 0.36) {
    return "#ffffff";
  }
  return "#0a0d09";
}

/**
 * High-contrast stroke / text color on Check-In's `#f2f4f4` / `#ffffff` surfaces.
 * White (`#ffffff`), white (`#f8f9f9`), and bright lime (`#c5f546`) fail WCAG
 * contrast as text or outlines on white — fall back to `#171a1c` dark ink so
 * buttons like `+ Swag (Library)` never turn invisible on light-accent brands.
 */
export function inkAccentOnLight(accent: string | null | undefined): string {
  const lum = hexRelativeLuminance(accent);
  if (lum === null || lum > 0.22) {
    return DARK_INK;
  }
  return accent!.trim();
}

/** Shared chrome, so an opens-a-tab button and an opens-a-viewer button match. */
export const resourceCard = (accent: string) => {
  const lum = hexRelativeLuminance(accent);
  const tooLight = lum === null || lum > 0.84;
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    width: "100%",
    padding: "13px 16px",
    borderRadius: "var(--spark-radius-control)",
    border: tooLight ? "1px solid rgba(23, 26, 28, 0.18)" : `1px solid ${accent}55`,
    background: tooLight ? "#ffffff" : `${accent}14`,
    color: "inherit",
    textDecoration: "none",
    textAlign: "left",
    font: "inherit",
    cursor: "pointer",
    minHeight: 44,
  } as const;
};


export const wrap: CSSProperties = {
  minHeight: "100dvh",
  background: "#ffffff",
  color: "#171a1c",
  display: "flex",
  justifyContent: "center",
  alignItems: "flex-start",
  padding: "max(16px, env(safe-area-inset-top)) 16px 48px",
  fontFamily: "var(--font-body, 'Geist', system-ui, -apple-system, sans-serif)",
};
export const card: CSSProperties = {
  background: "#fff",
  border: "1px solid #d5d9da",
  borderRadius: "var(--spark-radius-card)",
  padding: 18,
};
export const h2: CSSProperties = { fontSize: 16, fontWeight: 700, margin: 0 };
export const label: CSSProperties = {
  display: "block",
  fontSize: 14,
  fontWeight: 700,
  marginBottom: 4,
  color: "#171a1c",
  opacity: 1,
};
/** Helper copy on white. Solid stone — washed 12–13px at 0.5–0.7 failed contrast. */
export const helperText: CSSProperties = {
  color: "#434a4e",
  fontSize: 13,
  lineHeight: 1.45,
  opacity: 1,
};
export const input: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "13px 12px",
  minHeight: 48,
  fontSize: 16,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(0,0,0,0.15)",
  background: "#fff",
  color: "#14181a",
  marginTop: 8,
  outline: "none",
};
export const errText: CSSProperties = { color: "#ab3a0c", fontSize: 13, marginTop: 10, marginBottom: 0 };
export const photoBadge: CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 20,
  color: "#fff",
};
export const photoRemove: CSSProperties = {
  position: "absolute",
  top: 6,
  right: 6,
  width: 26,
  height: 26,
  borderRadius: 999,
  border: "1px solid rgba(255, 255, 255, 0.32)",
  background: "rgba(23, 26, 28, 0.82)",
  color: "#fff",
  fontSize: 15,
  fontWeight: 700,
  lineHeight: 1,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  padding: 0,
  zIndex: 2,
  boxShadow: "0 1px 3px rgba(0, 0, 0, 0.3)",
};
export function primaryBtn(accent: string): CSSProperties {
  const bg = safeButtonAccent(accent);
  return {
    flex: 1,
    padding: "14px 16px",
    minHeight: 52,
    borderRadius: "var(--spark-radius-control)",
    border: "none",
    background: bg,
    color: inkOnAccent(bg),
    fontSize: 15,
    fontWeight: 700,
    cursor: "pointer",
  };
}
export const secondaryBtn: CSSProperties = {
  flex: 1,
  padding: "14px 16px",
  minHeight: 52,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(0,0,0,0.18)",
  background: "transparent",
  color: "#14181a",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
};

export const CHECKIN_CLASSES = {
  shell: "spark-checkin spark-checkin-shell",
  card: "spark-checkin-card",
  h2: "spark-checkin-h2",
  label: "spark-checkin-label",
  helper: "spark-checkin-helper",
  input: "spark-checkin-input",
  err: "spark-checkin-err",
  primaryBtn: "spark-checkin-btn-primary",
  secondaryBtn: "spark-checkin-btn-secondary",
  pillBtn: "spark-checkin-pill-btn",
} as const;

type CheckinAccentVars = CSSProperties & {
  "--checkin-btn-bg": string;
  "--checkin-btn-ink": string;
};

export function checkinAccentVars(
  accent: string | null | undefined,
): CSSProperties {
  const bg = safeButtonAccent(accent);
  const vars: CheckinAccentVars = {
    "--checkin-btn-bg": bg,
    "--checkin-btn-ink": inkOnAccent(bg),
  };
  return vars;
}

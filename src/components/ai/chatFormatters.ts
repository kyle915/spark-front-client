import { repairMojibakeText } from "./brandChatStream";

export interface TranscriptTurn {
  readonly question: string;
  readonly answer?: string | null;
  readonly ok?: boolean;
  readonly reason?: string | null;
}

/**
 * Normalize entity chip labels for Ask Spark source/link pills.
 */
export function formatEntityChipLabel(label: string, url: string): string {
  const clean = label.trim();
  if (url.startsWith("/store/") || url.startsWith("/stores/")) {
    return /^store:/i.test(clean) ? clean : `Store: ${clean}`;
  }
  if (url.startsWith("/recap/") || url.startsWith("/recaps/")) {
    return /^recap:/i.test(clean) ? clean : `Recap: ${clean}`;
  }
  if (url.startsWith("/reports/sku-scorecard")) {
    return /^sku:/i.test(clean) ? clean : `SKU: ${clean}`;
  }
  return clean;
}

/**
 * Format a saved Ask Spark conversation timestamp as a compact relative label.
 */
export function formatSessionTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/**
 * Serialize a multi-turn Ask Spark thread into a clean plain-text transcript.
 */
export function formatThreadTranscript(
  turns: readonly TranscriptTurn[],
  headerLabel?: string | null,
): string {
  const header = headerLabel ? `Ask Spark — ${headerLabel}` : "Ask Spark";
  const blocks = turns.map((t, index) => {
    const q = repairMojibakeText(t.question).trim();
    const rawBody =
      t.ok === false ? t.reason || t.answer || "" : t.answer || "";
    const body = repairMojibakeText(rawBody).trim();
    const num = index + 1;
    return [
      `Q${num}: ${q}`,
      body ? `A${num}: ${body}` : `A${num}: (No response)`,
    ].join("\n");
  });
  return [header, ...blocks].join("\n\n");
}

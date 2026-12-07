export interface InternalEntityLink {
  readonly label: string;
  readonly url: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isSafeInternalPath(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.startsWith("/") && !trimmed.startsWith("//");
}

/**
 * Splits markdown into protected tokens (fenced code blocks, inline code,
 * existing markdown links) and plain prose segments so entity auto-linking
 * never mutates code spans or nests `[...](...)` links.
 */
const PROTECTED_SEGMENT_RE = /(```[\s\S]*?```|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\))/g;

/**
 * Link the first unlinked mention of each server-grounded internal entity
 * (`/stores/...`, `/recaps/view/...`, `/reports/sku-scorecard...`) inside an
 * Ask Spark markdown answer.
 */
export function autolinkEntitiesInMarkdown(
  markdown: string,
  entityLinks: ReadonlyArray<InternalEntityLink> | null | undefined,
): string {
  if (!markdown || !entityLinks || entityLinks.length === 0) {
    return markdown;
  }

  // Deduplicate by lowercase label and sort longest first so specific labels
  // (e.g. "Whole Foods Market Austin") win before shorter substrings.
  const seen = new Set<string>();
  const normalized: Array<{ label: string; url: string; pattern: RegExp }> = [];

  for (const item of entityLinks) {
    const label = (item.label ?? "").trim();
    const url = (item.url ?? "").trim();
    if (label.length < 2 || !isSafeInternalPath(url)) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const escaped = escapeRegExp(label);
    const startsWithWord = /^[A-Za-z0-9_]/.test(label);
    const endsWithWord = /[A-Za-z0-9_]$/.test(label);
    const prefix = startsWithWord ? "(?<![A-Za-z0-9_])" : "";
    const suffix = endsWithWord ? "(?![A-Za-z0-9_])" : "";
    normalized.push({
      label,
      url: url.replace(/\)/g, "%29"),
      pattern: new RegExp(`${prefix}${escaped}${suffix}`, "i"),
    });
  }

  if (normalized.length === 0) return markdown;
  normalized.sort((a, b) => b.label.length - a.label.length);

  let result = markdown;

  for (const entity of normalized) {
    // Re-split on every entity so links inserted by earlier entities become
    // protected tokens for subsequent shorter entities.
    const parts = result.split(PROTECTED_SEGMENT_RE);
    let replaced = false;
    for (let i = 0; i < parts.length; i += 2) {
      const seg = parts[i];
      if (!seg) continue;
      const match = entity.pattern.exec(seg);
      if (!match) continue;
      const matchedText = match[0];
      const start = match.index;
      const end = start + matchedText.length;
      parts[i] = `${seg.slice(0, start)}[${matchedText}](${entity.url})${seg.slice(end)}`;
      replaced = true;
      break;
    }
    if (replaced) {
      result = parts.join("");
    }
  }

  return result;
}

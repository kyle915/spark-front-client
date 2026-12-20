/**
 * Plain-language formatting helpers for the "What's new in Spark" modal.
 *
 * Ensures both recent notes and older archived history render cleanly for
 * Ignite staff and brand users without raw markdown backticks, long source
 * file dumps overflowing the dialog, or internal engineering wave prefixes.
 */

export interface ParsedWhatsNewBullet {
  lead: string | null;
  body: string;
}

export interface WhatsNewEntryLike {
  id: string;
  date: string;
  title: string;
  items: readonly string[];
  staffOnly?: boolean;
}

export interface WhatsNewEntryGroup<
  T extends WhatsNewEntryLike = WhatsNewEntryLike,
> {
  key: string;
  date: string;
  staffOnly: boolean;
  entries: T[];
}

/**
 * Merges consecutive release-note entries that share the same date and
 * audience badge under a single group header so identical date/audience pills
 * do not repeat back-to-back down the modal.
 */
export function groupConsecutiveWhatsNewEntries<T extends WhatsNewEntryLike>(
  entries: readonly T[],
  opts: { groupByAudience?: boolean } = {},
): WhatsNewEntryGroup<T>[] {
  const groupByAudience = opts.groupByAudience !== false;
  const groups: WhatsNewEntryGroup<T>[] = [];
  for (const entry of entries) {
    const staffOnly = Boolean(entry.staffOnly);
    const prev = groups[groups.length - 1];
    const sameGroup =
      prev &&
      prev.date === entry.date &&
      (!groupByAudience || prev.staffOnly === staffOnly);
    if (sameGroup) {
      prev.entries.push(entry);
    } else {
      groups.push({
        key: entry.id,
        date: entry.date,
        staffOnly,
        entries: [entry],
      });
    }
  }
  return groups;
}

const FILE_OR_GLOB_RE =
  /(?:\.[a-z0-9]{1,8}\b|\{[^}]+\}|\/api\/|\/internal\/|\bsrc\/|\b[a-z_]+\/[a-z_]+\.py\b)/i;

/**
 * Removes engineering batch prefixes ("Wave 29 ...:", "Track D:") and raw
 * backticks from release note headings (primarily older archived entries).
 */
export function humanizeWhatsNewTitle(rawTitle: string): string {
  let title = rawTitle.replace(/`/g, "").trim();
  title = title.replace(/^Wave\s+\d+[^:]{0,60}:\s*/i, "");
  title = title.replace(/^Track\s+[A-Z][^:]{0,40}:\s*/i, "");
  title = title.replace(
    /\s*\((?:All\s+)?\d+\s+(?:P0\/P1\/P2\s+)?(?:Audit\s+)?Upgrades?\)/gi,
    "",
  );
  title = title.replace(/\s{2,}/g, " ").trim();
  return title || rawTitle.replace(/`/g, "").trim();
}

/**
 * Strips parenthetical source-file lists from legacy notes, removes raw
 * backticks, and extracts an optional short topic lead-in ("Topic — Details"
 * or "Topic: Details") so the modal can highlight it cleanly.
 */
export function parseWhatsNewBullet(rawItem: string): ParsedWhatsNewBullet {
  let cleaned = rawItem;

  // Strip parenthetical blocks that list source filenames, glob paths, or API routes
  // (e.g. "(`SparkCheckin.tsx`, `RecapForm.tsx`)" or "(recaps/{a,b}.py)") while keeping
  // normal human parentheticals like "(last 30 days)" or "(J/K, Space, A, D)".
  cleaned = cleaned.replace(/\s*\(([^()]*)\)/g, (full, inner: string) => {
    if (FILE_OR_GLOB_RE.test(inner)) {
      return "";
    }
    return full;
  });

  // Remove raw markdown backticks so nothing renders with literal `...`.
  cleaned = cleaned.replace(/`/g, "");
  // Clean up spacing artifacts left behind by stripped parentheticals.
  cleaned = cleaned.replace(/\s+([,.;:])/g, "$1").replace(/\s{2,}/g, " ").trim();

  // Extract a crisp topic lead-in when present ("Topic — Body" or "Topic: Body").
  const emDashIdx = cleaned.indexOf(" — ");
  if (emDashIdx >= 3 && emDashIdx <= 56) {
    const candidate = cleaned.slice(0, emDashIdx).trim();
    const rest = cleaned.slice(emDashIdx + 3).trim();
    if (candidate && rest && !candidate.includes(".")) {
      return { lead: candidate, body: rest };
    }
  }

  const colonIdx = cleaned.indexOf(": ");
  if (colonIdx >= 3 && colonIdx <= 56) {
    const candidate = cleaned.slice(0, colonIdx).trim();
    const rest = cleaned.slice(colonIdx + 2).trim();
    if (
      candidate &&
      rest &&
      !candidate.includes(".") &&
      !/^https?$/i.test(candidate)
    ) {
      return { lead: candidate, body: rest };
    }
  }

  return { lead: null, body: cleaned };
}

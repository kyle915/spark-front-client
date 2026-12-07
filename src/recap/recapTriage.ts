/**
 * Clean vs Needs Eyes triage helpers for the admin Needs-review list.
 * Labels come from staff-only `recapReviewTriage`; never expose to clients.
 *
 * Missing / pending / failed triage must NOT default to Clean for approve
 * or for Clean/Needs Eyes filters — only an explicit server label counts.
 */

export type RecapTriageLabel = "clean" | "needs_eyes";

export type RecapTriageFilter = "all" | RecapTriageLabel;

export type RecapTriageReason = {
  code: string;
  label: string;
  source: string;
};

export type RecapTriageSummary = {
  label: RecapTriageLabel;
  reasons: RecapTriageReason[];
  /** Short sentence for Needs Eyes. Empty for Clean. */
  why?: string | null;
  whySource?: string | null;
};

/** Prose for a Needs Eyes row. Clean and unresolved rows return null. */
export function needsEyesWhyText(
  row: RecapTriageSummary | null | undefined,
): string | null {
  if (!row || row.label !== "needs_eyes") return null;
  const text = (row.why ?? "").replace(/\s+/g, " ").trim();
  return text || null;
}

export function parseRecapTriageLabel(
  raw: string | null | undefined,
): RecapTriageLabel {
  return raw === "needs_eyes" ? "needs_eyes" : "clean";
}

/** Explicit server label, or null when triage has not resolved this id. */
export function resolvedRecapTriageLabel(
  byId: Map<string, RecapTriageSummary> | null | undefined,
  id: string,
): RecapTriageLabel | null {
  const row = byId?.get(id);
  return row ? row.label : null;
}

/** @deprecated Prefer resolvedRecapTriageLabel — missing is not Clean. */
export function recapTriageLabelForId(
  byId: Map<string, RecapTriageSummary> | null | undefined,
  id: string,
): RecapTriageLabel {
  return resolvedRecapTriageLabel(byId, id) ?? "clean";
}

export function isRecapExplicitlyClean(
  byId: Map<string, RecapTriageSummary> | null | undefined,
  id: string,
): boolean {
  return resolvedRecapTriageLabel(byId, id) === "clean";
}

export function recapMatchesTriageFilter(
  filter: RecapTriageFilter,
  label: RecapTriageLabel | null,
): boolean {
  if (filter === "all") return true;
  // Unresolved rows stay hidden on Clean / Needs Eyes until the map lands.
  if (label == null) return false;
  return filter === label;
}

export function countRecapTriage(
  ids: readonly string[],
  byId: Map<string, RecapTriageSummary> | null | undefined,
): { clean: number; needsEyes: number; pending: number; complete: boolean } {
  let clean = 0;
  let needsEyes = 0;
  let pending = 0;
  for (const id of ids) {
    const label = resolvedRecapTriageLabel(byId, id);
    if (label === "needs_eyes") needsEyes += 1;
    else if (label === "clean") clean += 1;
    else pending += 1;
  }
  return {
    clean,
    needsEyes,
    pending,
    complete: ids.length === 0 || pending === 0,
  };
}

/**
 * Sort Needs Eyes ahead of Clean. Unresolved stay after Needs Eyes so
 * humans still see exceptions first while triage finishes.
 */
export function compareRecapTriage(
  aId: string,
  bId: string,
  byId: Map<string, RecapTriageSummary> | null | undefined,
): number {
  const rank = (id: string) => {
    const label = resolvedRecapTriageLabel(byId, id);
    if (label === "needs_eyes") return 0;
    if (label == null) return 1;
    return 2;
  };
  return rank(aId) - rank(bId);
}

export type RecapSortKey =
  | "date-desc"
  | "date-asc"
  | "needs-eyes"
  | "eng-desc"
  | "sold-desc";

export interface SortableRecapItem {
  id: string;
  date: string;
  eventDate?: string | null;
  engagements?: number | null;
  productsSold?: number | null;
}

const ISO_DAY_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})/;

function recapCalendarDayKey(item: SortableRecapItem): string {
  const raw = (item.eventDate || item.date || "").trim();
  const match = ISO_DAY_PREFIX_RE.exec(raw);
  return match ? match[1] : raw;
}

/** Descending event-date comparison (newest first), with deterministic tie-breakers. */
export function compareRecapDateDesc(
  a: SortableRecapItem,
  b: SortableRecapItem,
): number {
  const dayCmp = recapCalendarDayKey(b).localeCompare(recapCalendarDayKey(a));
  if (dayCmp !== 0) return dayCmp;
  const fullCmp = (b.date || "").localeCompare(a.date || "");
  if (fullCmp !== 0) return fullCmp;
  return b.id.localeCompare(a.id);
}

/**
 * Sort recaps strictly by the user's chosen `sortKey`.
 *
 * Importantly, async triage results (`triageById`) NEVER override date/metric
 * sorts — cards stay in stable event-date order as triage loads, and triage
 * ordering only runs when staff explicitly selects `"needs-eyes"`.
 */
export function sortRecapItems<T extends SortableRecapItem>(
  items: readonly T[],
  opts: {
    sortKey: RecapSortKey;
    triageById?: Map<string, RecapTriageSummary> | null;
    allowTriageSort?: boolean;
  },
): T[] {
  const { sortKey, triageById, allowTriageSort = false } = opts;
  return [...items].sort((a, b) => {
    switch (sortKey) {
      case "needs-eyes":
        if (allowTriageSort) {
          const triageCmp = compareRecapTriage(a.id, b.id, triageById);
          if (triageCmp !== 0) return triageCmp;
        }
        return compareRecapDateDesc(a, b);
      case "date-asc":
        return compareRecapDateDesc(b, a);
      case "eng-desc":
        return (
          (b.engagements ?? 0) - (a.engagements ?? 0) ||
          compareRecapDateDesc(a, b)
        );
      case "sold-desc":
        return (
          (b.productsSold ?? 0) - (a.productsSold ?? 0) ||
          compareRecapDateDesc(a, b)
        );
      case "date-desc":
      default:
        return compareRecapDateDesc(a, b);
    }
  });
}

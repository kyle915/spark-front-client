/** Inbox page size — server search + cursor Load more (People pattern). */
export const INBOX_PAGE_SIZE = 100;

export type InboxHubStream = "needs_you" | "activity" | "feedback";
export type InboxKind = "sla" | "pending" | "declined";
export type InboxFilterTab = "all" | InboxKind;
export type InboxQuickFilter = "all" | "unread" | "needs_action";
export type ClientFeedbackFilter = "all" | "open" | "resolved" | "looks_good";

export const INBOX_KIND_META: Record<
  InboxKind,
  {
    shortLabel: string;
    label: string;
    badgeBg: string;
    tone: string;
    cta: string;
  }
> = {
  sla: {
    shortLabel: "Waiting 3d+",
    label: "Waiting 3d+ · Needs decision",
    badgeBg: "var(--spark-danger-bg)",
    tone: "var(--spark-flag-ink)",
    cta: "Review",
  },
  pending: {
    shortLabel: "Awaiting approval",
    label: "Awaiting approval",
    badgeBg: "var(--spark-warn-badge-bg)",
    tone: "var(--spark-warn-badge-ink)",
    cta: "Review",
  },
  declined: {
    shortLabel: "Declined",
    label: "Recently declined · Follow up",
    badgeBg: "var(--spark-info-bg)",
    tone: "var(--spark-info-ink)",
    cta: "Open request",
  },
};

export function parseInboxHubStream(raw: string | null | undefined): InboxHubStream {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "activity" || v === "alerts") return "activity";
  if (v === "feedback" || v === "client_feedback") return "feedback";
  return "needs_you";
}

export type InboxPageInfo = {
  hasNextPage?: boolean | null;
  endCursor?: string | null;
} | null | undefined;

export function inboxEndCursor(pageInfo: InboxPageInfo): string | null {
  const cursor = pageInfo?.endCursor;
  return typeof cursor === "string" && cursor.length > 0 ? cursor : null;
}

export function inboxHasMore(pageInfo: InboxPageInfo): boolean {
  return Boolean(pageInfo?.hasNextPage) && inboxEndCursor(pageInfo) !== null;
}

export function mergeInboxByUuid<T extends { uuid: string }>(
  base: T[],
  extra: T[],
): T[] {
  if (extra.length === 0) return base;
  const seen = new Set(base.map((row) => row.uuid));
  const appended = extra.filter((row) => !seen.has(row.uuid));
  return appended.length === 0 ? base : [...base, ...appended];
}

export function filterInboxItems<T extends { kind: InboxKind }>(
  items: readonly T[],
  tab: InboxFilterTab,
): T[] {
  if (tab === "all") return [...items];
  return items.filter((item) => item.kind === tab);
}

export function filterClientFeedbackItems<
  T extends { status: string; resolutionNote: string },
>(items: readonly T[], filter: ClientFeedbackFilter): T[] {
  if (filter === "all") return [...items];
  if (filter === "looks_good") {
    return items.filter((item) => item.status === "looks_good");
  }
  if (filter === "resolved") {
    return items.filter((item) => item.resolutionNote.trim().length > 0);
  }
  return items.filter(
    (item) =>
      (item.status === "has_feedback" || item.status === "need_more_photos") &&
      item.resolutionNote.trim().length === 0,
  );
}

export function stepInboxFocusIndex(
  current: number,
  total: number,
  delta: -1 | 1,
): number {
  if (total <= 0) return 0;
  if (current < 0) return delta > 0 ? 0 : total - 1;
  return Math.max(0, Math.min(total - 1, current + delta));
}

export function approvableSelectedUuids<
  T extends { uuid: string; kind: InboxKind },
>(items: readonly T[], selected: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const it of items) {
    if (selected.has(it.uuid) && (it.kind === "sla" || it.kind === "pending")) {
      out.push(it.uuid);
    }
  }
  return out;
}

/** Items awaiting an explicit ops/client approval or decision. */
export function isInboxItemActionable(item: { kind: InboxKind }): boolean {
  return item.kind === "sla" || item.kind === "pending";
}

/** Quo-style quick-filter pills: All, Unread, and Needs Action. */
export function filterInboxByQuickFilter<
  T extends { kind: InboxKind; unread?: boolean },
>(items: readonly T[], quickFilter: InboxQuickFilter): T[] {
  if (quickFilter === "all") return [...items];
  if (quickFilter === "unread") {
    return items.filter((item) => Boolean(item.unread));
  }
  return items.filter((item) => isInboxItemActionable(item));
}

export function countInboxQuickFilters<
  T extends { kind: InboxKind; unread?: boolean },
>(items: readonly T[]): { all: number; unread: number; needsAction: number } {
  let unread = 0;
  let needsAction = 0;
  for (const item of items) {
    if (item.unread) unread += 1;
    if (isInboxItemActionable(item)) needsAction += 1;
  }
  return { all: items.length, unread, needsAction };
}

/**
 * Resolve the next active item UUID after one or more items leave the queue
 * (approve, decline, or dismiss) so desktop split-pane triage auto-advances.
 */
export function resolveNextInboxActiveUuid<T extends { uuid: string }>(
  currentItems: readonly T[],
  removedUuids: ReadonlySet<string>,
  currentActiveUuid: string | null,
): string | null {
  const remaining = currentItems.filter((it) => !removedUuids.has(it.uuid));
  if (remaining.length === 0) return null;
  if (
    currentActiveUuid &&
    !removedUuids.has(currentActiveUuid) &&
    remaining.some((it) => it.uuid === currentActiveUuid)
  ) {
    return currentActiveUuid;
  }
  const prevIdx = currentActiveUuid
    ? currentItems.findIndex((it) => it.uuid === currentActiveUuid)
    : 0;
  if (prevIdx >= 0) {
    for (let i = prevIdx + 1; i < currentItems.length; i += 1) {
      if (!removedUuids.has(currentItems[i].uuid)) {
        return currentItems[i].uuid;
      }
    }
    for (let i = prevIdx - 1; i >= 0; i -= 1) {
      if (!removedUuids.has(currentItems[i].uuid)) {
        return currentItems[i].uuid;
      }
    }
  }
  return remaining[0]?.uuid ?? null;
}

/** Format HH:MM or naive ISO start/end timestamps into compact `"12p–4p"` ranges. */
export function formatInboxTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const formatSingle = (raw: string): string => {
    const m = raw.match(/(?:^|T|\s)(\d{1,2}):(\d{2})/);
    if (!m) return raw;
    const hh = Number.parseInt(m[1], 10);
    const mm = m[2];
    if (!Number.isFinite(hh) || hh < 0 || hh > 23) return raw;
    const ampm = hh >= 12 ? "p" : "a";
    const h12 = ((hh + 11) % 12) + 1;
    return mm && mm !== "00" ? `${h12}:${mm}${ampm}` : `${h12}${ampm}`;
  };
  const s = start?.trim() ?? "";
  const e = end?.trim() ?? "";
  if (!s && !e) return "";
  if (s && e) return `${formatSingle(s)}–${formatSingle(e)}`;
  return formatSingle(s || e);
}

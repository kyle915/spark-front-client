import { CLIENT_WHATS_NEW, type WhatsNewEntry } from "./whatsNewClient";
import {
  RECENT_STAFF_WHATS_NEW,
  RECENT_WHATS_NEW_ORDER,
} from "./whatsNewRecent";
import {
  ARCHIVED_STAFF_WHATS_NEW,
  ARCHIVED_WHATS_NEW_ORDER,
} from "./whatsNewStaffArchive";

export type { WhatsNewEntry } from "./whatsNewClient";
export { CLIENT_WHATS_NEW } from "./whatsNewClient";

const STAFF_WHATS_NEW: WhatsNewEntry[] = [
  ...RECENT_STAFF_WHATS_NEW,
  ...ARCHIVED_STAFF_WHATS_NEW,
];

const WHATS_NEW_ORDER: readonly string[] = [
  ...RECENT_WHATS_NEW_ORDER,
  ...ARCHIVED_WHATS_NEW_ORDER,
];

const BY_ID = new Map<string, WhatsNewEntry>(
  [...STAFF_WHATS_NEW, ...CLIENT_WHATS_NEW].map((entry) => [entry.id, entry]),
);

export const WHATS_NEW: WhatsNewEntry[] = WHATS_NEW_ORDER.map((id) => BY_ID.get(id)).filter(
  (entry): entry is WhatsNewEntry => entry !== undefined,
);

/** Legacy shared key — migrated once per audience when the tip id still matches. */
const LEGACY_KEY = "@spark.whatsNew.seen";

export function whatsNewSeenKey(isClient: boolean): string {
  return isClient ? "@spark.whatsNew.seen.client" : "@spark.whatsNew.seen.staff";
}

/** The entries this viewer may see: staff-only notes stay out of client view. */
export function whatsNewFor(isClient: boolean): WhatsNewEntry[] {
  return isClient ? WHATS_NEW.filter((e) => !e.staffOnly) : WHATS_NEW;
}

function readSeenId(isClient: boolean): string | null {
  const keyed = window.localStorage.getItem(whatsNewSeenKey(isClient));
  if (keyed != null) return keyed;
  // Pre-split key: only honor it for this feed when it matches this feed's tip,
  // so a client-mode mark does not clear a newer staff-only tip (and vice versa).
  const legacy = window.localStorage.getItem(LEGACY_KEY);
  const tip = whatsNewFor(isClient)[0]?.id;
  return legacy != null && tip != null && legacy === tip ? legacy : null;
}

export function hasUnseenWhatsNew(isClient = false): boolean {
  try {
    return readSeenId(isClient) !== whatsNewFor(isClient)[0]?.id;
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(isClient = false): void {
  try {
    const latest = whatsNewFor(isClient)[0];
    if (!latest) return;
    window.localStorage.setItem(whatsNewSeenKey(isClient), latest.id);
  } catch {
    /* storage unavailable */
  }
}

/** Shortcuts that work today, grouped by where they apply. */
export const SHORTCUTS: { scope: string; keys: [string, string][] }[] = [
  {
    scope: "Anywhere",
    keys: [
      ["⌘K / Ctrl K", "Jump to recent workspace items, pages, stores, requests, or recaps"],
      ["⌘J / Ctrl J", "Open or close Ask Spark"],
      ["/", "Focus search on Requests or Recaps"],
      ["Esc", "Close a menu, drawer, or dialog"],
    ],
  },
  {
    scope: "Quick-Peek & Recaps",
    keys: [
      ["j / k or ↓ / ↑", "Step to next / previous item in Quick-Peek"],
      ["n", "Review next recap"],
      ["Enter", "Open the full request or recap"],
      ["?", "Recaps key help"],
    ],
  },
];

/** Shared inbox for the account-menu "Send feedback" mailto. */
export const FEEDBACK_RECIPIENTS = ["events@igniteproductions.co"];

/**
 * mailto: link for product feedback, pre-filled with the page the person was
 * on so a report is actionable without a back-and-forth.
 */
export function feedbackMailto(opts: {
  pageTitle: string;
  pageUrl: string;
  clientName?: string;
}): string {
  const subject = `Spark feedback — ${opts.pageTitle || "Spark"}`;
  const body = [
    "What happened, or what would make this better?",
    "",
    "",
    "—",
    `Page: ${opts.pageTitle}`,
    `Link: ${opts.pageUrl}`,
    opts.clientName ? `Client: ${opts.clientName}` : "",
  ]
    .filter((line, i) => i < 4 || line)
    .join("\n");
  return `mailto:${FEEDBACK_RECIPIENTS.join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

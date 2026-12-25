/**
 * Tiny (<1.5 kB) badge + feedback helpers for `SparkTopbar` so the ~78 kB
 * `whatsNew.ts` changelog prose and `SparkOverlay` (`framer-motion`) stay out
 * of the cold-boot shell until the user actually opens "What's new" or
 * "Keyboard shortcuts".
 *
 * Kept strictly in sync with `WHATS_NEW` via `whatsNew.test.ts`.
 */

export const LATEST_STAFF_WHATS_NEW_ID = "2026-12-24s139o";
export const LATEST_CLIENT_WHATS_NEW_ID = "2026-12-24s136";

const LEGACY_KEY = "@spark.whatsNew.seen";

export function whatsNewSeenKey(isClient: boolean): string {
  return isClient ? "@spark.whatsNew.seen.client" : "@spark.whatsNew.seen.staff";
}

function tipIdFor(isClient: boolean): string {
  return isClient ? LATEST_CLIENT_WHATS_NEW_ID : LATEST_STAFF_WHATS_NEW_ID;
}

export function hasUnseenWhatsNewBadge(isClient = false): boolean {
  try {
    const tip = tipIdFor(isClient);
    const keyed = window.localStorage.getItem(whatsNewSeenKey(isClient));
    if (keyed != null) return keyed !== tip;
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    const seen = legacy != null && legacy === tip ? legacy : null;
    return seen !== tip;
  } catch {
    return false;
  }
}

export function markWhatsNewBadgeSeen(isClient = false): void {
  try {
    const tip = tipIdFor(isClient);
    if (!tip) return;
    window.localStorage.setItem(whatsNewSeenKey(isClient), tip);
  } catch {
    /* storage unavailable */
  }
}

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

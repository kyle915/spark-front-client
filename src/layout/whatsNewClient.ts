import { RECENT_CLIENT_WHATS_NEW, type WhatsNewEntry } from "./whatsNewClientRecent";
import { ARCHIVED_CLIENT_WHATS_NEW } from "./whatsNewClientArchive";

export type { WhatsNewEntry } from "./whatsNewClientRecent";
export { RECENT_CLIENT_WHATS_NEW } from "./whatsNewClientRecent";
export { ARCHIVED_CLIENT_WHATS_NEW } from "./whatsNewClientArchive";

/**
 * Complete client-visible "What's new" release notes (recent + archive).
 * Kept separate from staff-only ops notes in `whatsNew.ts` so brand browsers
 * never download internal ops/BA/OCR release notes.
 */
export const CLIENT_WHATS_NEW: WhatsNewEntry[] = [
  ...RECENT_CLIENT_WHATS_NEW,
  ...ARCHIVED_CLIENT_WHATS_NEW,
];

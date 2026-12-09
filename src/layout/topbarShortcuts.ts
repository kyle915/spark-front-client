/** Shortcuts that work today, grouped by where they apply.
 *  Kept separate from `whatsNew.ts` so opening the avatar menu or the
 *  Keyboard shortcuts modal never evaluates the changelog prose bundle.
 */
export const TOPBAR_SHORTCUTS: { scope: string; keys: [string, string][] }[] = [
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

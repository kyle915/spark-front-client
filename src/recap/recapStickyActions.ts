/**
 * A secondary action (Edit recap, Share, Approve without advancing, Archive,
 * Delete). Always placed inside the "More" menu at every breakpoint so the
 * sticky bar stays focused on navigation, Send back, and the primary Approve
 * action.
 */
export type RecapStickyAction = {
  key: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  /** `danger` = destructive (Delete); `active` = a toggle that is on. */
  tone?: "default" | "danger" | "active";
  /**
   * Only offered in the "More" menu on narrow screens when a caller still
   * renders a duplicate bar button wrapped in `recap-sticky-ops-from-sm`.
   */
  phoneOnly?: boolean;
};

/** More menu: non-danger actions keep their declared order; destructive goes strictly last under a divider. */
export const orderMenuActions = (
  actions: RecapStickyAction[],
): RecapStickyAction[] => [
  ...actions.filter((a) => a.tone !== "danger"),
  ...actions.filter((a) => a.tone === "danger"),
];

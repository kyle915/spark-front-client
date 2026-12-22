/**
 * Pages a view-only (distributor) login has no use for. One list, read by the
 * page area, the sidebar and Jump, so they cannot disagree.
 */

/** These only create or change something. */
const WRITE_PAGES = [
  "/requests/create",
  "/requests/create-detailed",
  "/requests/bulk-upload",
  "/request/create",
  "/request/edit",
  "/request/edit-legacy",
  "/event/create",
  "/event/edit",
  "/recap/create",
  "/goals/create",
  "/setup-guide",
] as const;

/** These add up the whole brand, so the server has no answer for one
 *  distributor's stores. */
const WHOLE_BRAND_PAGES = [
  "/billing",
  "/buyer-report",
  "/demo-costs",
  "/finance-queue",
  "/imports",
  "/photo-wall",
  "/reports/client-recap",
  "/retailer-pos",
  "/roi-pacing",
  "/sample-stock",
  "/workspace",
] as const;

export type ViewOnlyPageKind = "write" | "brand";

const under = (pages: readonly string[], path: string) =>
  pages.some((page) => path === page || path.startsWith(`${page}/`));

/** Why a view-only login cannot use this page, or null when it can. */
export function viewOnlyPageKind(to: string | undefined): ViewOnlyPageKind | null {
  const path = (to ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
  if (under(WRITE_PAGES, path)) return "write";
  if (under(WHOLE_BRAND_PAGES, path)) return "brand";
  return null;
}

/** Photos picked for a buyer deck, which a view-only login does not build. */
const DECK_LINKS = ['a[href="/photo-wall?pinned=1"]'];

/** Hides every link to those pages, wherever a screen offers one. */
export const VIEW_ONLY_LINK_CSS = `${[...WRITE_PAGES, ...WHOLE_BRAND_PAGES]
  .flatMap((page) => [
    `a[href="${page}"]`,
    `a[href^="${page}/"]`,
    `a[href^="${page}?"]`,
    `a[href^="${page}#"]`,
  ])
  .concat(DECK_LINKS)
  .join(",")}{display:none!important}`;

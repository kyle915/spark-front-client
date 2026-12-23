/** The most recaps of each kind that Approvals lists at once. */
export const APPROVALS_FIRST = 200;

export interface RecapsToReview {
  /** What the Recaps tab on Approvals lists. */
  count: number;
  /** More are waiting than that tab lists. */
  more: boolean;
}

type Totals = {
  readonly recaps?: { readonly totalCount?: number | null } | null;
  readonly customRecaps?: { readonly totalCount?: number | null } | null;
};

/** Null when either total is missing, so a gap never reads as "none waiting". */
export function recapsToReviewCount(data: Totals | null | undefined): RecapsToReview | null {
  const totals = [data?.recaps?.totalCount, data?.customRecaps?.totalCount];
  let count = 0;
  let more = false;
  for (const total of totals) {
    if (typeof total !== "number") return null;
    count += Math.min(total, APPROVALS_FIRST);
    if (total > APPROVALS_FIRST) more = true;
  }
  return { count, more };
}

/** "2 recaps to review", or "200+ recaps to review". Null when none are waiting. */
export function recapsToReviewText(recaps: RecapsToReview | null | undefined): string | null {
  if (!recaps || recaps.count <= 0) return null;
  const { count, more } = recaps;
  return `${count.toLocaleString("en-US")}${more ? "+" : ""} ${count === 1 ? "recap" : "recaps"} to review`;
}

import { describe, expect, it } from "vitest";
import {
  APPROVALS_FIRST,
  recapsToReviewCount,
  recapsToReviewText,
} from "./recapsToReview";

const totals = (recaps?: number | null, custom?: number | null) => ({
  recaps: { totalCount: recaps },
  customRecaps: { totalCount: custom },
});

describe("recaps to review", () => {
  it("adds the two kinds of recap", () => {
    expect(recapsToReviewCount(totals(1, 2))).toEqual({ count: 3, more: false });
    expect(recapsToReviewText({ count: 3, more: false })).toBe("3 recaps to review");
    expect(recapsToReviewText({ count: 1, more: false })).toBe("1 recap to review");
  });

  it("does not turn a missing total into a number", () => {
    expect(recapsToReviewCount(totals(1, null))).toBeNull();
    expect(recapsToReviewCount(null)).toBeNull();
    expect(recapsToReviewText(null)).toBeNull();
  });

  it("says there are more than Approvals lists at once", () => {
    expect(recapsToReviewText(recapsToReviewCount(totals(APPROVALS_FIRST + 40, 0)))).toBe(
      "200+ recaps to review",
    );
  });

  it("says nothing when none are waiting", () => {
    expect(recapsToReviewText(recapsToReviewCount(totals(0, 0)))).toBeNull();
  });
});

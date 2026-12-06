import { describe, expect, it } from "vitest";
import {
  filterPendingByPrecheck,
  normalizePrecheckStatus,
  pickAutoOcrCandidateIds,
  precheckBadgeMeta,
  summarizePendingPrechecks,
  type ReceiptPrecheckLike,
} from "./receiptPrecheck";

const makeItem = (
  id: string,
  overrides: Partial<ReceiptPrecheckLike> = {},
): ReceiptPrecheckLike => ({
  id,
  status: "pending",
  isFlagged: false,
  ocrRanAt: "2026-12-06T00:00:00Z",
  publicUrl: `https://storage.googleapis.com/bucket/${id}.jpg`,
  precheckStatus: "matched",
  ...overrides,
});

describe("receiptPrecheck", () => {
  it("normalizes precheck status with duplicate flag precedence", () => {
    expect(normalizePrecheckStatus("matched", true, "2026-12-06T00:00:00Z")).toBe(
      "duplicate",
    );
    expect(normalizePrecheckStatus("matched", false, "2026-12-06T00:00:00Z")).toBe(
      "matched",
    );
    expect(normalizePrecheckStatus("wrong_item", false, "2026-12-06T00:00:00Z")).toBe(
      "wrong_item",
    );
    expect(normalizePrecheckStatus(null, false, null)).toBe("pending_ocr");
    expect(normalizePrecheckStatus(null, false, "2026-12-06T00:00:00Z")).toBe(
      "needs_review",
    );
  });

  it("summarizes and filters pending queue by precheck buckets", () => {
    const rows = [
      makeItem("1", { precheckStatus: "matched" }),
      makeItem("2", { precheckStatus: "matched" }),
      makeItem("3", { precheckStatus: "duplicate", isFlagged: true }),
      makeItem("4", { precheckStatus: "wrong_item" }),
      makeItem("5", { precheckStatus: "needs_review" }),
      makeItem("6", { precheckStatus: "pending_ocr", ocrRanAt: null }),
    ];

    expect(summarizePendingPrechecks(rows)).toEqual({
      all: 6,
      matched: 2,
      flagged: 2,
      needsReview: 2,
    });

    expect(filterPendingByPrecheck(rows, "matched").map((r) => r.id)).toEqual([
      "1",
      "2",
    ]);
    expect(filterPendingByPrecheck(rows, "flagged").map((r) => r.id)).toEqual([
      "3",
      "4",
    ]);
    expect(
      filterPendingByPrecheck(rows, "needs_review").map((r) => r.id),
    ).toEqual(["5", "6"]);
  });

  it("picks only unscanned pending receipts with images that were not yet attempted", () => {
    const rows = [
      makeItem("a", { ocrRanAt: null }),
      makeItem("b", { ocrRanAt: "2026-12-06T00:00:00Z" }),
      makeItem("c", { ocrRanAt: null, status: "validated" }),
      makeItem("d", { ocrRanAt: null, publicUrl: null }),
      makeItem("e", { ocrRanAt: null }),
    ];
    expect(pickAutoOcrCandidateIds(rows, new Set(["a"]))).toEqual(["e"]);
  });

  it("returns distinct labels for all five precheck statuses", () => {
    const statuses = [
      "matched",
      "duplicate",
      "wrong_item",
      "needs_review",
      "pending_ocr",
    ] as const;
    const labels = new Set(statuses.map((s) => precheckBadgeMeta(s).label));
    expect(labels.size).toBe(5);
    expect(precheckBadgeMeta("matched").label).toContain("Matched");
    expect(precheckBadgeMeta("duplicate").label).toContain("Duplicate");
    expect(precheckBadgeMeta("wrong_item").label).toContain("Wrong");
  });
});

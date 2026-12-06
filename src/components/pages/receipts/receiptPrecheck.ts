export type PrecheckStatus =
  | "matched"
  | "duplicate"
  | "wrong_item"
  | "needs_review"
  | "pending_ocr";

export type PendingTriageFilter =
  | "all"
  | "matched"
  | "flagged"
  | "needs_review";

export type ReceiptPrecheckLike = {
  id: string;
  status: string;
  isFlagged: boolean;
  ocrRanAt: string | null;
  publicUrl: string | null;
  precheckStatus: PrecheckStatus;
};

const VALID_PRECHECK_STATUSES = new Set<PrecheckStatus>([
  "matched",
  "duplicate",
  "wrong_item",
  "needs_review",
  "pending_ocr",
]);

export function normalizePrecheckStatus(
  raw: string | null | undefined,
  isFlagged: boolean,
  ocrRanAt: string | null,
): PrecheckStatus {
  if (isFlagged) return "duplicate";
  const candidate = (raw ?? "").trim().toLowerCase() as PrecheckStatus;
  if (VALID_PRECHECK_STATUSES.has(candidate)) return candidate;
  return ocrRanAt ? "needs_review" : "pending_ocr";
}

export function summarizePendingPrechecks(
  receipts: readonly Pick<ReceiptPrecheckLike, "precheckStatus">[],
): {
  all: number;
  matched: number;
  flagged: number;
  needsReview: number;
} {
  let matched = 0;
  let flagged = 0;
  let needsReview = 0;
  for (const r of receipts) {
    if (r.precheckStatus === "matched") {
      matched += 1;
    } else if (
      r.precheckStatus === "duplicate" ||
      r.precheckStatus === "wrong_item"
    ) {
      flagged += 1;
    } else {
      needsReview += 1;
    }
  }
  return {
    all: receipts.length,
    matched,
    flagged,
    needsReview,
  };
}

export function filterPendingByPrecheck<
  T extends Pick<ReceiptPrecheckLike, "precheckStatus">,
>(receipts: readonly T[], filter: PendingTriageFilter): T[] {
  switch (filter) {
    case "all":
      return [...receipts];
    case "matched":
      return receipts.filter((r) => r.precheckStatus === "matched");
    case "flagged":
      return receipts.filter(
        (r) =>
          r.precheckStatus === "duplicate" || r.precheckStatus === "wrong_item",
      );
    case "needs_review":
      return receipts.filter(
        (r) =>
          r.precheckStatus === "needs_review" ||
          r.precheckStatus === "pending_ocr",
      );
  }
}

/**
 * Pick pending receipts that arrived without OCR (e.g. legacy uploads before
 * auto-OCR deployed or a transient Vision hiccup) and haven't been tried in
 * this session yet.
 */
export function pickAutoOcrCandidateIds(
  receipts: readonly Pick<
    ReceiptPrecheckLike,
    "id" | "status" | "ocrRanAt" | "publicUrl"
  >[],
  attemptedIds: ReadonlySet<string>,
): string[] {
  return receipts
    .filter(
      (r) =>
        r.status === "pending" &&
        !r.ocrRanAt &&
        Boolean(r.publicUrl) &&
        !attemptedIds.has(r.id),
    )
    .map((r) => r.id);
}

export type PrecheckBadgeMeta = {
  label: string;
  bg: string;
  border: string;
  color: string;
};

export function precheckBadgeMeta(status: PrecheckStatus): PrecheckBadgeMeta {
  switch (status) {
    case "matched":
      return {
        label: "✓ Matched SKU · Date · Total",
        bg: "rgba(182, 232, 66, 0.14)",
        border: "rgba(182, 232, 66, 0.45)",
        color: "var(--spark-ok-ink, #1f5132)",
      };
    case "duplicate":
      return {
        label: "⚠ Duplicate receipt",
        bg: "var(--spark-warn-badge-bg)",
        border: "rgba(239, 90, 42, 0.45)",
        color: "var(--spark-warn-badge-ink)",
      };
    case "wrong_item":
      return {
        label: "⚠ Wrong / unmatched item",
        bg: "rgba(239, 90, 42, 0.12)",
        border: "rgba(239, 90, 42, 0.45)",
        color: "var(--spark-orange)",
      };
    case "needs_review":
      return {
        label: "Needs manual check",
        bg: "rgba(255, 193, 7, 0.12)",
        border: "rgba(255, 193, 7, 0.35)",
        color: "var(--spark-text-secondary)",
      };
    case "pending_ocr":
      return {
        label: "Auto-checking receipt…",
        bg: "rgba(95, 184, 239, 0.10)",
        border: "rgba(95, 184, 239, 0.30)",
        color: "var(--spark-sky)",
      };
  }
}

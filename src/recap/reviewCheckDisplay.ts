/**
 * Plain rule-based review checks (roadmap #3) — presentation helpers.
 *
 * The rules themselves run on the server (`recapReviewChecks` GraphQL);
 * this module only decides what ops sees: `na` checks are hidden, flags
 * sort ahead of passes, and each status gets a fixed tint. Advisory only
 * — there is no score here and nothing auto-approves or rejects.
 */

export type ReviewCheckStatus = "pass" | "flag" | "na";

export type ReviewCheck = {
  code: string;
  label: string;
  status: string;
  detail?: string | null;
};

export type VisibleReviewCheck = {
  code: string;
  label: string;
  detail: string;
  flagged: boolean;
};

/** Checks ops should see: applicable ones only, flags first (stable). */
export function visibleReviewChecks(
  checks: readonly ReviewCheck[] | null | undefined,
): VisibleReviewCheck[] {
  const visible = (checks ?? []).filter(
    (c) => c.status === "pass" || c.status === "flag",
  );
  return visible
    .map((c, i) => ({
      code: c.code,
      label: c.label,
      detail: c.detail ?? "",
      flagged: c.status === "flag",
      order: i,
    }))
    .sort((a, b) => Number(b.flagged) - Number(a.flagged) || a.order - b.order)
    .map(({ code, label, detail, flagged }) => ({ code, label, detail, flagged }));
}

export function reviewCheckCounts(
  checks: readonly ReviewCheck[] | null | undefined,
): { flagged: number; passed: number } {
  const visible = visibleReviewChecks(checks);
  return {
    flagged: visible.filter((c) => c.flagged).length,
    passed: visible.filter((c) => !c.flagged).length,
  };
}

/** Exhaustive status → chip tint. Dark ops chrome: off-white pass, orange flag. */
export function reviewCheckTint(status: ReviewCheckStatus): {
  color: string;
  background: string;
  border: string;
  mark: string;
} {
  switch (status) {
    case "flag":
      return {
        color: "var(--spark-flag-ink, #ffb59d)",
        background: "rgba(239,90,42,0.14)",
        border: "rgba(239,90,42,0.5)",
        mark: "⚠",
      };
    case "pass":
      return {
        color: "var(--spark-lime, #f2f3ee)",
        background: "rgba(var(--spark-accent-rgb, 242,243,238),0.08)",
        border: "rgba(var(--spark-accent-rgb, 242,243,238),0.28)",
        mark: "✓",
      };
    case "na":
      return {
        color: "rgba(var(--spark-ink-rgb, 255,255,255),0.6)",
        background: "rgba(var(--spark-ink-rgb, 255,255,255),0.04)",
        border: "var(--spark-border)",
        mark: "–",
      };
    default: {
      const _never: never = status;
      throw new Error(`Unknown review check status: ${String(_never)}`);
    }
  }
}

/**
 * Short Needs-review list badge labels. Detail keeps the full check label;
 * the list only needs a glanceable code (GPS / Photos / Hours / …).
 */
const REVIEW_FLAG_BADGE_LABEL: Record<string, string> = {
  out_of_template_skus: "Unlisted SKU",
  sales_exceed_sampled: "Sold > Sampled",
  engagements_rate: "Hours",
  gps_distance: "GPS",
  clock_out_distance: "Check-out GPS",
  clock_punches: "Check-in times",
  photo_buckets: "Photos",
  duplicate_photos: "Dupes",
  spend_without_receipt: "Receipt",
  receipt_total_mismatch: "Receipt total mismatch",
  spend_mismatch: "Spend mismatch",
  duplicate_receipt: "Duplicate receipt",
  data_quality: "Data quality",
  unmapped_store: "Unmapped store",
  no_photos: "No photos",
  photo_low_quality: "Low-quality photo",
  photo_unreadable: "Unreadable photo",
  photo_screenshot: "Screenshot photo",
  photo_low_resolution: "Low-res photo",
  photo_not_an_image: "Non-image file",
  photo_missing_file: "Missing photo file",
  shelf_product_missing: "Product missing on shelf",
  shelf_oos_gap: "Out-of-stock gap",
  shelf_missing_price_tag: "Missing price tag",
};

/**
 * Convert a raw snake_case / kebab-case key (e.g. `clock_punches`,
 * `receipt_total_mismatch`) into sentence-case staff-facing text.
 */
export function humanizeFlagCode(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/^(?:submit_check:|staff_flag:)/i, "");
  if (!cleaned) return "Flag";
  if (REVIEW_FLAG_BADGE_LABEL[cleaned]) return REVIEW_FLAG_BADGE_LABEL[cleaned];
  if (!cleaned.includes("_") && !cleaned.includes("-")) return cleaned;
  const words = cleaned.split(/[_-]+/).filter(Boolean);
  if (words.length === 0) return "Flag";
  const sentence = words.join(" ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1).toLowerCase();
}

const SNAKE_KEY_RE =
  /(?<![/@\w.-])([a-z]{2,}(?:_[a-z0-9]+)+)(?![/@\w=-])/g;

/**
 * Humanize any raw snake_case review/flag tokens embedded in staff-facing prose
 * while leaving URLs, emails, paths, and ordinary prose untouched.
 */
export function humanizeSnakeKeys(text: string | null | undefined): string {
  const raw = text ?? "";
  if (!raw || !raw.includes("_")) return raw;
  return raw.replace(SNAKE_KEY_RE, (match) => {
    if (REVIEW_FLAG_BADGE_LABEL[match]) return REVIEW_FLAG_BADGE_LABEL[match];
    if (match.startsWith("ba_check_")) return "BA check";
    return humanizeFlagCode(match);
  });
}

function normalizePhotoBucketToken(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w))
    .join(" ");
}

/**
 * True when a missing-photo-bucket warning explicitly names bucket(s) that
 * actually have photos loaded in the viewer. Leaves count-shortage warnings
 * (e.g. "need 4, have 3") alone so real shortages still surface.
 */
export function reconcileMissingPhotoWarning(
  label: string,
  presentCategories: readonly string[] | null | undefined,
): string | null {
  if (!label || !presentCategories || presentCategories.length === 0) {
    return label;
  }
  const present = new Set(
    presentCategories.map(normalizePhotoBucketToken).filter(Boolean),
  );
  if (present.size === 0) return label;
  if (/\b(?:need|needed|only|at least)\s+\d+|\d+\s*\/\s*\d+/i.test(label)) {
    return label;
  }

  const matchesPresent = (bucketName: string): boolean => {
    const norm = normalizePhotoBucketToken(bucketName);
    if (!norm) return false;
    if (present.has(norm)) return true;
    for (const cat of present) {
      if (cat && (cat.includes(norm) || norm.includes(cat))) return true;
    }
    return false;
  };

  const prefixMatch = /^missing photo buckets?:\s*(.+)$/i.exec(label.trim());
  if (prefixMatch) {
    const items = prefixMatch[1]
      .split(/,\s*|\s+and\s+/i)
      .map((s) => s.replace(/[.]+$/, "").trim())
      .filter(Boolean);
    const remaining = items.filter((item) => !matchesPresent(item));
    if (remaining.length === 0) return null;
    if (remaining.length < items.length) {
      return `Missing photo bucket${remaining.length > 1 ? "s" : ""}: ${remaining.join(", ")}`;
    }
    return label;
  }

  const suffixMatch = /^(.+?)\s+(?:are|is)\s+missing\.?$/i.exec(label.trim());
  if (suffixMatch) {
    const items = suffixMatch[1]
      .split(/,\s*|\s+and\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const remaining = items.filter((item) => !matchesPresent(item));
    if (remaining.length === 0) return null;
    if (remaining.length < items.length) {
      return `${remaining.join(", ")} ${remaining.length > 1 ? "are" : "is"} missing`;
    }
  }
  return label;
}

/**
 * Filter a `needsEyesWhy` sentence list to drop clauses that falsely claim a
 * photo bucket is missing when matching photos are already present, and
 * humanize any embedded snake_case keys.
 */
export function cleanNeedsEyesWhy(
  text: string | null | undefined,
  presentCategories?: readonly string[] | null,
): string | null {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const humanized = humanizeSnakeKeys(clean);
  if (!presentCategories || presentCategories.length === 0) return humanized;
  const parts = humanized.split(/(?<=[.!?;])\s+|\s*·\s*/).filter(Boolean);
  const kept = parts.filter((part) => {
    const stripped = part.replace(/[.!?;]+$/, "").trim();
    if (!/\bmissing\b/i.test(stripped)) return true;
    return reconcileMissingPhotoWarning(stripped, presentCategories) !== null;
  });
  return kept.length > 0 ? kept.join(" · ") : null;
}

export type ReviewFlagBadge = {
  code: string;
  /** Short chip text for the list row. */
  badge: string;
  /** Full server label — used as the chip title/tooltip. */
  label: string;
  /** Number of duplicate badges collapsed into this single chip. */
  count?: number;
};

/**
 * Prefix of the checks the web check-in ran when the ambassador submitted
 * (contradictions within the recap, and whether the BA confirmed them).
 * Mirrors `SUBMIT_CHECK_PREFIX` in spark-api `recaps/recap_review_checks.py`.
 */
export const BA_SUBMIT_CHECK_PREFIX = "ba_check_";

export function isBaSubmitCheck(code: string | null | undefined): boolean {
  return typeof code === "string" && code.startsWith(BA_SUBMIT_CHECK_PREFIX);
}

/**
 * Drop the BA submit checks unless the viewer is Ignite staff in admin
 * chrome. The server already leaves them out for brand users; this keeps a
 * staff member previewing Client mode from seeing them either.
 */
export function withoutStaffOnlyChecks<T extends { code: string }>(
  checks: readonly T[] | null | undefined,
  isStaff: boolean,
): T[] {
  const list = [...(checks ?? [])];
  return isStaff ? list : list.filter((c) => !isBaSubmitCheck(c.code));
}

/** Short badge copy for a BA submit check: confirmed vs not. */
function baSubmitBadge(label: string): string {
  return label.startsWith("BA confirmed") ? "BA confirmed" : "BA check";
}

/** Map batched flagged summaries onto short, deduplicated list badges (stable code order). */
export function reviewFlagBadges(
  flags: readonly { code: string; label: string }[] | null | undefined,
): ReviewFlagBadge[] {
  const order = Object.keys(REVIEW_FLAG_BADGE_LABEL);
  const byCode = new Map<string, string>();
  for (const flag of flags ?? []) {
    if (!flag?.code) continue;
    byCode.set(flag.code, humanizeSnakeKeys(flag.label || humanizeFlagCode(flag.code)));
  }
  const rawBadges: ReviewFlagBadge[] = [];
  for (const code of order) {
    const label = byCode.get(code);
    if (!label) continue;
    rawBadges.push({
      code,
      badge: REVIEW_FLAG_BADGE_LABEL[code] ?? humanizeFlagCode(code),
      label,
    });
    byCode.delete(code);
  }
  for (const [code, label] of byCode) {
    rawBadges.push({
      code,
      badge: isBaSubmitCheck(code) ? baSubmitBadge(label) : humanizeFlagCode(code),
      label,
    });
  }
  // Collapse repeated identical badge text (e.g. 3× "BA confirmed" -> "BA confirmed ×3").
  const grouped = new Map<string, { first: ReviewFlagBadge; labels: string[] }>();
  for (const item of rawBadges) {
    const key = item.badge.trim().toLowerCase();
    const existing = grouped.get(key);
    if (existing) {
      if (!existing.labels.includes(item.label)) {
        existing.labels.push(item.label);
      }
    } else {
      grouped.set(key, { first: item, labels: [item.label] });
    }
  }
  return Array.from(grouped.values()).map(({ first, labels }) =>
    labels.length > 1
      ? {
          code: first.code,
          badge: `${first.badge} ×${labels.length}`,
          label: labels.join(" · "),
          count: labels.length,
        }
      : first,
  );
}

/** Short list-badge copy for a flagged check code (GPS / Photos / …). */
export function reviewFlagShortLabel(code: string): string {
  if (isBaSubmitCheck(code)) return "BA check";
  return REVIEW_FLAG_BADGE_LABEL[code] ?? humanizeFlagCode(code);
}

export type ReviewFlagSummary = {
  code: string;
  label: string;
};


/**
 * The reviewer's one-line "why was this flagged", or null when there is
 * none to show (nothing flagged, no line available, or not staff). With
 * null the checks below are the whole story, as they always were.
 */
export function flagExplanationLine(
  explanation: { summary?: string | null } | null | undefined,
): string | null {
  const line = (explanation?.summary ?? "").trim();
  return line ? line : null;
}

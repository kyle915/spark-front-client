/**
 * Pure helpers for cross-tenant BA double-booking & drive-time conflict display
 * and `forceOverlap` override prompts.
 */

export type CandidateConflictInput = {
  hasTimeConflict?: boolean | null;
  hasTravelWarning?: boolean | null;
  travelBufferMinutes?: number | null;
  conflictSummary?: string | null;
  /** Has another shift that day, which may not overlap this one. */
  otherShiftThatDay?: boolean;
};

export type CandidateConflictDisplay =
  | {
      kind: "none";
      badgeLabel: null;
      summary: null;
    }
  | {
      kind: "double_booked";
      badgeLabel: string;
      summary: string | null;
    }
  | {
      kind: "tight_travel";
      badgeLabel: string;
      summary: string | null;
    }
  | {
      kind: "same_day";
      badgeLabel: string;
      summary: null;
    };

export function formatTightTravelBadge(
  minutes: number | null | undefined,
): string {
  if (typeof minutes === "number" && Number.isFinite(minutes)) {
    const rounded = Math.max(0, Math.round(minutes));
    return `Tight travel (${rounded}m)`;
  }
  return "Tight travel";
}

export function resolveCandidateConflict(
  candidate: CandidateConflictInput | null | undefined,
): CandidateConflictDisplay {
  if (!candidate) {
    return { kind: "none", badgeLabel: null, summary: null };
  }
  const summary = (candidate.conflictSummary ?? "").trim() || null;
  if (candidate.hasTimeConflict) {
    return {
      kind: "double_booked",
      badgeLabel: "Double-booked",
      summary,
    };
  }
  if (candidate.hasTravelWarning) {
    return {
      kind: "tight_travel",
      badgeLabel: formatTightTravelBadge(candidate.travelBufferMinutes),
      summary,
    };
  }
  if (candidate.otherShiftThatDay) {
    return { kind: "same_day", badgeLabel: "Other shift that day", summary: null };
  }
  return { kind: "none", badgeLabel: null, summary: null };
}

/**
 * Detect whether a backend `inviteAmbassadorToShift` failure message represents
 * a double-booking conflict that can be retried with `forceOverlap: true`.
 */
export function isDoubleBookingConflictMessage(
  message: string | null | undefined,
): boolean {
  const raw = (message ?? "").trim().toLowerCase();
  if (!raw) return false;
  return (
    raw.includes("double-booking") ||
    raw.includes("double booking") ||
    raw.includes("double-booked") ||
    raw.includes("forceoverlap") ||
    raw.includes("overlapping shift")
  );
}

/**
 * Strip backend developer hints like "Pass forceOverlap to assign anyway." so
 * the ops confirmation modal displays clean plain-language conflict details.
 */
export function stripForceOverlapHint(
  message: string | null | undefined,
): string {
  const raw = (message ?? "").trim();
  if (!raw) return "";
  return raw
    .replace(/\s*Pass\s+forceOverlap\s+to\s+assign\s+anyway\.?/gi, "")
    .replace(/^Double-booking conflict:\s*/i, "")
    .trim();
}

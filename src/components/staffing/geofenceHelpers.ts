/**
 * Pure helpers for GPS geofence clock-in verification prompts (public check-in
 * 409 / `geofence_mismatch`) and ops out-of-range distance flags.
 */

export type GeofenceSeverity = "none" | "warn" | "danger";

export type GeofenceBadgeDescriptor = {
  show: boolean;
  severity: GeofenceSeverity;
  label: string;
  miles: number | null;
};

/**
 * Distance threshold (miles) separating warning (`0.5–2 mi`) vs high-severity
 * danger (`>= 2 mi`) styling on ops boards, timesheets, and recap quick peek.
 */
export const GEOFENCE_DANGER_THRESHOLD_MILES = 2;

export function classifyGeofenceMismatch(
  miles: number | null | undefined,
): GeofenceBadgeDescriptor {
  if (typeof miles !== "number" || !Number.isFinite(miles) || miles <= 0) {
    return { show: false, severity: "none", label: "", miles: null };
  }
  const severity: GeofenceSeverity =
    miles >= GEOFENCE_DANGER_THRESHOLD_MILES ? "danger" : "warn";
  return {
    show: true,
    severity,
    label: `Out of range (${miles.toFixed(1)} mi)`,
    miles,
  };
}

export function maxGeofenceMismatch(
  values: ReadonlyArray<number | null | undefined>,
): number | null {
  let best: number | null = null;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      if (best === null || v > best) best = v;
    }
  }
  return best;
}

export type ClockInGeofencePrompt = {
  mismatchMiles: number | null;
  message: string;
};

/**
 * Detect a public web check-in HTTP 409 geofence mismatch response so the BA
 * receives a friendly confirmation prompt instead of a dead-end error banner.
 */
export function parseClockInGeofencePrompt(
  status: number,
  payload: unknown,
  fallbackVenue?: string | null,
): ClockInGeofencePrompt | null {
  if (status !== 409) return null;
  const obj =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : null;
  if (!obj) return null;

  const rawCode =
    typeof obj.code === "string"
      ? obj.code.trim().toLowerCase()
      : typeof obj.error === "string"
        ? obj.error.trim().toLowerCase()
        : "";
  const rawMiles =
    typeof obj.geofenceMismatchMiles === "number" &&
    Number.isFinite(obj.geofenceMismatchMiles) &&
    obj.geofenceMismatchMiles > 0
      ? obj.geofenceMismatchMiles
      : null;

  if (rawCode !== "geofence_mismatch" && rawMiles === null) {
    return null;
  }

  const rawMessage = typeof obj.message === "string" ? obj.message.trim() : "";
  const venue = (fallbackVenue ?? "").trim() || "the venue";
  const fallbackMessage =
    rawMiles !== null
      ? `You appear to be ${rawMiles.toFixed(1)} mi from ${venue}. At the right store? Tap Confirm & check in anyway below.`
      : `Your GPS appears to be away from ${venue}. At the right store? Tap Confirm & check in anyway below.`;

  return {
    mismatchMiles: rawMiles,
    message: rawMessage || fallbackMessage,
  };
}

export type ClientLiveStatus = "on_floor" | "starting_soon" | "wrapped";

export const CLIENT_LIVE_STATUS_META: Record<
  ClientLiveStatus,
  { label: string; color: string; bg: string; rank: number }
> = {
  on_floor: {
    label: "Live on floor",
    color: "var(--spark-ok-ink, #2b4c08)",
    bg: "var(--spark-ok-bg)",
    rank: 3,
  },
  starting_soon: {
    label: "Starting soon",
    color: "var(--spark-warn-ink, #b3261e)",
    bg: "var(--spark-warn-bg)",
    rank: 2,
  },
  wrapped: {
    label: "Wrapped",
    color: "var(--spark-sky, #0e5c94)",
    bg: "var(--spark-surface-2)",
    rank: 1,
  },
};

export function normalizeLiveStatus(raw: string | null | undefined): ClientLiveStatus {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "on_floor" || v === "wrapped" || v === "starting_soon") {
    return v;
  }
  return "starting_soon";
}

export interface ClientLiveActivationItem {
  eventUuid: string;
  store: string;
  retailerName?: string | null;
  city?: string | null;
  state?: string | null;
  startLocal?: string | null;
  endLocal?: string | null;
  clockInLocal?: string | null;
  status: string;
}

export interface SanitizedClientLiveItem {
  eventUuid: string;
  store: string;
  retailerName: string | null;
  city: string | null;
  state: string | null;
  startLocal: string | null;
  endLocal: string | null;
  clockInLocal: string | null;
  status: ClientLiveStatus;
}

/**
 * Format local ISO datetime or HH:MM(:SS) string into e.g. "11:58 AM" without
 * browser timezone conversion drift.
 */
export function formatLocalTimeLabel(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const timeMatch = /(?:T|\s|^)(\d{1,2}):(\d{2})(?::\d{2})?/.exec(text);
  if (!timeMatch) return "";
  const hour24 = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (
    !Number.isInteger(hour24) ||
    !Number.isInteger(minute) ||
    hour24 < 0 ||
    hour24 > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return "";
  }
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatScheduledWindow(
  startLocal: string | null | undefined,
  endLocal: string | null | undefined,
): string {
  const start = formatLocalTimeLabel(startLocal);
  const end = formatLocalTimeLabel(endLocal);
  if (start && end) return `${start} – ${end}`;
  return start || end || "";
}

export function formatLiveFloorLine(item: {
  status: string;
  clockInLocal?: string | null;
  startLocal?: string | null;
}): string {
  const status = normalizeLiveStatus(item.status);
  if (status === "on_floor") {
    const clocked = formatLocalTimeLabel(item.clockInLocal);
    return clocked ? `On floor since ${clocked}` : "Live on floor";
  }
  if (status === "wrapped") {
    return "Wrapped · Recap ready";
  }
  const start = formatLocalTimeLabel(item.startLocal);
  return start ? `Starting at ${start}` : "Starting soon";
}

export function formatBannerBreakdown(summary: {
  totalToday: number;
  onFloorCount: number;
  startingSoonCount: number;
  wrappedCount: number;
  states: ReadonlyArray<string>;
}): { headline: string; detail: string } {
  const total = Math.max(0, Math.round(summary.totalToday || 0));
  const stateCount = summary.states.filter((s) => Boolean(s && s.trim())).length;
  const actWord = total === 1 ? "activation" : "activations";
  const headline =
    stateCount > 0
      ? `${total} ${actWord} today across ${stateCount} ${stateCount === 1 ? "state" : "states"}`
      : `${total} ${actWord} today`;

  const parts: string[] = [];
  if (summary.onFloorCount > 0) {
    parts.push(`${summary.onFloorCount} live on floor`);
  }
  if (summary.startingSoonCount > 0) {
    parts.push(`${summary.startingSoonCount} starting soon`);
  }
  if (summary.wrappedCount > 0) {
    parts.push(`${summary.wrappedCount} wrapped`);
  }
  return { headline, detail: parts.join(" · ") };
}

/**
 * Strip any unexpected fields so only privacy-safe store operational attributes
 * reach UI components (zero BA PII, zero street addresses).
 */
export function sanitizeLiveFeedItem(
  raw: ClientLiveActivationItem,
): SanitizedClientLiveItem {
  return {
    eventUuid: String(raw.eventUuid),
    store: String(raw.store || raw.retailerName || "Retail activation"),
    retailerName: raw.retailerName ?? null,
    city: raw.city ?? null,
    state: raw.state ?? null,
    startLocal: raw.startLocal ?? null,
    endLocal: raw.endLocal ?? null,
    clockInLocal: raw.clockInLocal ?? null,
    status: normalizeLiveStatus(raw.status),
  };
}

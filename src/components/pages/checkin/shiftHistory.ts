/**
 * "My shifts" on the public check-in page — the BA's own upcoming & recent
 * shifts with worked hours and where each stands. Mirrors the payload of
 * POST /api/public/checkin/<code>/my-shifts (spark-api
 * ambassadors/checkin_history.py). No dollar amounts or pay rates by design.
 */
import type { BookedShiftCalendarData } from "@/public/jobs/shiftCalendar";

export type ShiftStatus =
  | "pending_review"
  | "confirmed"
  | "hours_approved"
  | "paid";

export type UpcomingShiftStatus = "confirmed" | "assigned";

export type HistoryShift = {
  eventDate: string | null;
  name: string;
  address: string;
  clockInAt: string | null;
  clockOutAt: string | null;
  onTheClock: boolean;
  hours: number | null;
  status: ShiftStatus;
  paidAt: string | null;
  recapFiled: boolean;
  /** Staff dismissed the missing recap: none is owed for this shift. */
  recapDismissed?: boolean;
  /** Recap filed with no recorded clock-in punch on this shift. */
  noClock?: boolean;
};

export type UpcomingShift = {
  eventUuid: string;
  eventCode: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  venueName: string;
  address: string;
  city: string;
  state: string;
  status: UpcomingShiftStatus;
  icsDownloadUrl: string | null;
};

export type BaCalendarFeed = {
  icsUrl: string;
  webcalUrl: string;
  googleCalendarUrl: string;
};

export type ShiftHistory = {
  shifts: HistoryShift[];
  totalHours: number;
  windowDays: number;
  upcomingShifts?: UpcomingShift[];
  calendarFeed?: BaCalendarFeed | null;
};

export type ParsedShiftHistory = ShiftHistory & {
  upcomingShifts: UpcomingShift[];
  calendarFeed: BaCalendarFeed | null;
};

/** "3 hr 30 min" / "45 min" / "2 hr". Empty string when unknown. */
export function formatHours(hours: number | null | undefined): string {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) return "";
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} hr`;
  return `${h} hr ${m} min`;
}

export type StatusView = { label: string; detail: string; tone: "wait" | "ok" | "done" };

export function shiftStatusView(shift: HistoryShift): StatusView {
  if (shift.onTheClock) {
    return { label: "On the clock", detail: "Clock out when you finish.", tone: "wait" };
  }
  if (!shift.recapFiled && !shift.recapDismissed) {
    return {
      label: "Recap needed",
      detail: "File the recap so your hours can be reviewed.",
      tone: "wait",
    };
  }
  if (shift.recapFiled && !shift.clockInAt && shift.hours == null && !shift.onTheClock) {
    return {
      label: "Hours needed",
      detail: "Recap received — waiting on lead to log your hours",
      tone: "wait",
    };
  }
  switch (shift.status) {
    case "paid": {
      const when = shift.paidAt ? new Date(shift.paidAt) : null;
      const on =
        when && !Number.isNaN(when.getTime())
          ? ` on ${when.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
          : "";
      return { label: "Paid", detail: `Payment sent${on}.`, tone: "done" };
    }
    case "hours_approved":
      return {
        label: "Hours approved",
        detail: "Approved for payroll. Payment comes through Wingspan.",
        tone: "ok",
      };
    case "confirmed":
      return {
        label: "Confirmed",
        detail: "Ignite confirmed this shift. Hours are approved each pay period.",
        tone: "ok",
      };
    case "pending_review":
    default:
      return {
        label: "Waiting for review",
        detail: "Ignite reviews new shifts before they count toward pay.",
        tone: "wait",
      };
  }
}

function safeHttpOrPathUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }
  return null;
}

function safeWebcalOrHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("webcal://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  return null;
}

function parseCalendarFeed(raw: unknown): BaCalendarFeed | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const icsUrl = safeHttpOrPathUrl(obj.icsUrl);
  const webcalUrl = safeWebcalOrHttpUrl(obj.webcalUrl);
  const googleCalendarUrl = safeHttpOrPathUrl(obj.googleCalendarUrl);
  if (!icsUrl || !webcalUrl || !googleCalendarUrl) return null;
  return { icsUrl, webcalUrl, googleCalendarUrl };
}

/** Combine street address with city/state without duplicating parts. */
export function formatUpcomingShiftLocation(
  shift: Pick<UpcomingShift, "address" | "city" | "state">,
): string {
  const address = (shift.address ?? "").trim();
  const city = (shift.city ?? "").trim();
  const state = (shift.state ?? "").trim();
  const cityState = [city, state].filter(Boolean).join(", ");
  if (address && cityState) {
    const lowerAddr = address.toLowerCase();
    const hasCity = city ? lowerAddr.includes(city.toLowerCase()) : true;
    const hasState = state
      ? new RegExp(`\\b${state.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(address)
      : true;
    if (hasCity && hasState) return address;
    return `${address}, ${cityState}`;
  }
  return address || cityState;
}

/** Google Maps directions search URL for an upcoming shift, or null when empty. */
export function buildUpcomingShiftDirectionsUrl(
  shift: Pick<UpcomingShift, "venueName" | "address" | "city" | "state">,
): string | null {
  const venue = (shift.venueName ?? "").trim();
  const location = formatUpcomingShiftLocation(shift);
  let query = "";
  if (venue && location) {
    query = location.toLowerCase().includes(venue.toLowerCase())
      ? location
      : `${venue}, ${location}`;
  } else {
    query = location || venue;
  }
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function formatSingleShiftClock(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  // Bare "HH:MM" or "HH:MM:SS" clock string
  const hmMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (hmMatch) {
    const h24 = Number(hmMatch[1]);
    const min = Number(hmMatch[2]);
    if (Number.isFinite(h24) && h24 >= 0 && h24 <= 23 && Number.isFinite(min) && min >= 0 && min <= 59) {
      const suffix = h24 >= 12 ? "PM" : "AM";
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return min === 0 ? `${h12} ${suffix}` : `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
    }
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(":00", "");
}

/** Format an upcoming shift's local time window (e.g. "2 PM – 6 PM"). */
export function formatUpcomingShiftTimeRange(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
): string {
  const start = formatSingleShiftClock(startTime);
  const end = formatSingleShiftClock(endTime);
  if (start && end) return `${start} – ${end}`;
  return start || end || "";
}

function resolveIsoDateTime(dateIso: string, clock: string | null, fallbackClock: string): string {
  const trimmed = (clock ?? "").trim();
  if (trimmed) {
    if (trimmed.includes("T")) return trimmed;
    if (/^\d{1,2}:\d{2}/.test(trimmed) && dateIso) {
      const parts = trimmed.split(":");
      const hh = parts[0]!.padStart(2, "0");
      const mm = (parts[1] ?? "00").padStart(2, "0");
      return `${dateIso.slice(0, 10)}T${hh}:${mm}:00`;
    }
  }
  const day = dateIso ? dateIso.slice(0, 10) : new Date().toISOString().slice(0, 10);
  return `${day}T${fallbackClock}`;
}

/**
 * Convert a rate-free UpcomingShift into `BookedShiftCalendarData` so
 * `shiftCalendar.ts` can generate a fallback `.ics` blob when the server
 * omits `icsDownloadUrl`.
 */
export function upcomingShiftToCalendarData(shift: UpcomingShift): BookedShiftCalendarData {
  const venue = shift.venueName.trim() || "Shift";
  const location = formatUpcomingShiftLocation(shift);
  return {
    id: shift.eventUuid || shift.eventCode || `${shift.date}-${venue}`,
    title: `Ignite Shift — ${venue}`,
    venue,
    address: location || undefined,
    startsAt: resolveIsoDateTime(shift.date, shift.startTime, "12:00:00"),
    endsAt: shift.endTime ? resolveIsoDateTime(shift.date, shift.endTime, "16:00:00") : undefined,
    checkinCode: shift.eventCode || undefined,
    icsDownloadUrl: shift.icsDownloadUrl,
  };
}

/** Defensive parse — a bad payload yields an empty history, never a throw. */
export function parseShiftHistory(raw: unknown): ParsedShiftHistory {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const list = Array.isArray(obj.shifts) ? obj.shifts : [];
  const statuses: ShiftStatus[] = ["pending_review", "confirmed", "hours_approved", "paid"];
  const shifts: HistoryShift[] = list
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s) => ({
      eventDate: typeof s.eventDate === "string" ? s.eventDate : null,
      name: typeof s.name === "string" ? s.name : "",
      address: typeof s.address === "string" ? s.address : "",
      clockInAt: typeof s.clockInAt === "string" ? s.clockInAt : null,
      clockOutAt: typeof s.clockOutAt === "string" ? s.clockOutAt : null,
      onTheClock: s.onTheClock === true,
      hours: typeof s.hours === "number" ? s.hours : null,
      status: statuses.includes(s.status as ShiftStatus)
        ? (s.status as ShiftStatus)
        : "pending_review",
      paidAt: typeof s.paidAt === "string" ? s.paidAt : null,
      recapFiled: s.recapFiled === true,
      recapDismissed: s.recapDismissed === true,
      noClock: Boolean(s.noClock),
    }));

  const rawUpcoming = Array.isArray(obj.upcomingShifts) ? obj.upcomingShifts : [];
  const upcomingShifts: UpcomingShift[] = rawUpcoming
    .filter((u): u is Record<string, unknown> => !!u && typeof u === "object")
    .map((u) => {
      const rawCode = typeof u.eventCode === "string" ? u.eventCode.trim() : "";
      const rawStart = typeof u.startTime === "string" ? u.startTime.trim() : "";
      const rawEnd = typeof u.endTime === "string" ? u.endTime.trim() : "";
      const status: UpcomingShiftStatus =
        u.status === "confirmed" ? "confirmed" : "assigned";
      return {
        eventUuid: typeof u.eventUuid === "string" ? u.eventUuid.trim() : "",
        eventCode: rawCode || null,
        date: typeof u.date === "string" ? u.date.trim() : "",
        startTime: rawStart || null,
        endTime: rawEnd || null,
        venueName: typeof u.venueName === "string" ? u.venueName.trim() : "",
        address: typeof u.address === "string" ? u.address.trim() : "",
        city: typeof u.city === "string" ? u.city.trim() : "",
        state: typeof u.state === "string" ? u.state.trim() : "",
        status,
        icsDownloadUrl: safeHttpOrPathUrl(u.icsDownloadUrl),
      };
    });

  return {
    shifts,
    totalHours: typeof obj.totalHours === "number" ? obj.totalHours : 0,
    windowDays: typeof obj.windowDays === "number" ? obj.windowDays : 60,
    upcomingShifts,
    calendarFeed: parseCalendarFeed(obj.calendarFeed),
  };
}

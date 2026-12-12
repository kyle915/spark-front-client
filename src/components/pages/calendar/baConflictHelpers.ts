import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import {
  fetchCalendarStaffingWeek,
  type CalendarBaWeekRow,
  type CalendarCoverRequest,
  type CalendarDayLaborTotal,
  type CalendarStaffingShift,
  type CalendarStaffingWeekData,
} from "./calendarStaffingClient";

export const TIGHT_TURNAROUND_MINUTES = 30;
export const OVERTIME_WEEKLY_HOURS = 40;

/* ───────────────── GraphQL types & conflict-aware week fetcher ───────────────── */

export interface CalendarStaffingShiftWithConflicts extends CalendarStaffingShift {
  crossBrandConflictCount?: number;
  crossBrandConflictSummary?: string | null;
}

export interface CalendarBaWeekRowWithConflicts
  extends Omit<CalendarBaWeekRow, "shifts"> {
  shifts: CalendarStaffingShiftWithConflicts[];
  crossBrandConflictCount?: number;
  crossBrandConflictSummary?: string | null;
  crossBrandWeeklyHours?: number;
}

export interface CalendarStaffingWeekWithConflicts
  extends Omit<
    CalendarStaffingWeekData,
    "openShifts" | "baRows" | "activeShiftsNow"
  > {
  openShifts: CalendarStaffingShiftWithConflicts[];
  baRows: CalendarBaWeekRowWithConflicts[];
  activeShiftsNow: CalendarStaffingShiftWithConflicts[];
}

type RawShiftWithConflicts = Partial<CalendarStaffingShiftWithConflicts> | null | undefined;
type RawBaRowWithConflicts =
  | (Omit<
      Partial<CalendarBaWeekRowWithConflicts>,
      "shifts" | "readinessMissing"
    > & {
      readinessMissing?: ReadonlyArray<string | null> | null;
      shifts?: ReadonlyArray<RawShiftWithConflicts> | null;
    })
  | null
  | undefined;
type RawDayTotal = Partial<CalendarDayLaborTotal> | null | undefined;
type RawCoverRequest = Partial<CalendarCoverRequest> | null | undefined;

type CalendarStaffingWeekWithConflictsPayload = {
  calendarStaffingWeek?: {
    startDate?: string | null;
    endDate?: string | null;
    openShifts?: ReadonlyArray<RawShiftWithConflicts> | null;
    baRows?: ReadonlyArray<RawBaRowWithConflicts> | null;
    dailyTotals?: ReadonlyArray<RawDayTotal> | null;
    activeShiftsNow?: ReadonlyArray<RawShiftWithConflicts> | null;
    openCoverRequests?: ReadonlyArray<RawCoverRequest> | null;
  } | null;
};

export const CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY = `
  query CalendarStaffingWeekQuery($startDate: String!, $endDate: String!, $tenantId: ID) {
    calendarStaffingWeek(startDate: $startDate, endDate: $endDate, tenantId: $tenantId) {
      startDate
      endDate
      openShifts {
        eventId
        eventUuid
        eventName
        brandName
        store
        date
        startTime
        endTime
        startLocal
        endLocal
        hours
        estimatedPay
        status
        neededCount
        assignedCount
        isLiveNow
        crossBrandConflictCount
        crossBrandConflictSummary
      }
      baRows {
        ambassadorId
        ambassadorUuid
        name
        phone
        hourlyRate
        totalHours
        estimatedPay
        isComplianceReady
        readinessMissing
        crossBrandConflictCount
        crossBrandConflictSummary
        crossBrandWeeklyHours
        shifts {
          eventId
          eventUuid
          eventName
          brandName
          store
          date
          startTime
          endTime
          startLocal
          endLocal
          hours
          estimatedPay
          status
          neededCount
          assignedCount
          isLiveNow
          crossBrandConflictCount
          crossBrandConflictSummary
        }
      }
      dailyTotals {
        date
        shiftCount
        openCount
        totalHours
        estimatedPay
      }
      activeShiftsNow {
        eventId
        eventUuid
        eventName
        brandName
        store
        date
        startTime
        endTime
        startLocal
        endLocal
        hours
        estimatedPay
        status
        neededCount
        assignedCount
        isLiveNow
        crossBrandConflictCount
        crossBrandConflictSummary
      }
      openCoverRequests {
        eventId
        eventUuid
        eventName
        brandName
        date
        startTime
        reason
        hourlyRate
        isUrgent
      }
    }
  }
`;

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeShiftWithConflicts(
  raw: RawShiftWithConflicts,
): CalendarStaffingShiftWithConflicts | null {
  if (!raw?.eventId || !raw?.eventUuid) return null;
  return {
    eventId: String(raw.eventId),
    eventUuid: String(raw.eventUuid),
    eventName: String(raw.eventName ?? ""),
    brandName: String(raw.brandName ?? ""),
    store: raw.store ? String(raw.store) : null,
    date: String(raw.date ?? ""),
    startTime: raw.startTime ? String(raw.startTime) : null,
    endTime: raw.endTime ? String(raw.endTime) : null,
    startLocal: raw.startLocal ? String(raw.startLocal) : null,
    endLocal: raw.endLocal ? String(raw.endLocal) : null,
    hours: toNum(raw.hours, 0),
    estimatedPay: toNum(raw.estimatedPay, 0),
    status: String(raw.status ?? "scheduled"),
    neededCount: Math.max(1, Math.round(toNum(raw.neededCount, 1))),
    assignedCount: Math.max(0, Math.round(toNum(raw.assignedCount, 0))),
    isLiveNow: Boolean(raw.isLiveNow),
    crossBrandConflictCount: Math.max(
      0,
      Math.round(toNum(raw.crossBrandConflictCount, 0)),
    ),
    crossBrandConflictSummary: raw.crossBrandConflictSummary
      ? String(raw.crossBrandConflictSummary)
      : null,
  };
}

function normalizeBaRowWithConflicts(
  raw: RawBaRowWithConflicts,
): CalendarBaWeekRowWithConflicts | null {
  if (!raw?.ambassadorId || !raw?.ambassadorUuid) return null;
  return {
    ambassadorId: String(raw.ambassadorId),
    ambassadorUuid: String(raw.ambassadorUuid),
    name: String(raw.name ?? "Ambassador"),
    phone: raw.phone ? String(raw.phone) : null,
    hourlyRate: toNum(raw.hourlyRate, 0),
    totalHours: toNum(raw.totalHours, 0),
    estimatedPay: toNum(raw.estimatedPay, 0),
    isComplianceReady: raw.isComplianceReady ?? true,
    readinessMissing: (raw.readinessMissing ?? [])
      .filter((item): item is string => Boolean(item))
      .map((item) => String(item)),
    shifts: (raw.shifts ?? [])
      .map(normalizeShiftWithConflicts)
      .filter((s): s is CalendarStaffingShiftWithConflicts => s !== null),
    crossBrandConflictCount: Math.max(
      0,
      Math.round(toNum(raw.crossBrandConflictCount, 0)),
    ),
    crossBrandConflictSummary: raw.crossBrandConflictSummary
      ? String(raw.crossBrandConflictSummary)
      : null,
    crossBrandWeeklyHours: Math.max(0, toNum(raw.crossBrandWeeklyHours, 0)),
  };
}

function normalizeDayTotal(raw: RawDayTotal): CalendarDayLaborTotal | null {
  if (!raw?.date) return null;
  return {
    date: String(raw.date),
    shiftCount: Math.max(0, Math.round(toNum(raw.shiftCount, 0))),
    openCount: Math.max(0, Math.round(toNum(raw.openCount, 0))),
    totalHours: toNum(raw.totalHours, 0),
    estimatedPay: toNum(raw.estimatedPay, 0),
  };
}

function normalizeCoverRequest(
  raw: RawCoverRequest,
): CalendarCoverRequest | null {
  if (!raw?.eventId || !raw?.eventUuid) return null;
  return {
    eventId: String(raw.eventId),
    eventUuid: String(raw.eventUuid),
    eventName: String(raw.eventName ?? ""),
    brandName: String(raw.brandName ?? ""),
    date: String(raw.date ?? ""),
    startTime: raw.startTime ? String(raw.startTime) : null,
    reason: String(raw.reason ?? ""),
    hourlyRate: toNum(raw.hourlyRate, 0),
    isUrgent: Boolean(raw.isUrgent),
  };
}

/**
 * Fetch the weekly BA staffing matrix including cross-brand conflict counts,
 * summaries, and cross-brand weekly hours. Falls back cleanly to the baseline
 * query if a rolling backend deployment does not expose the new fields yet.
 */
export async function fetchCalendarStaffingWeekWithConflicts(opts: {
  startDate: string;
  endDate: string;
  tenantId: string | null;
  bypassCache?: boolean;
}): Promise<CalendarStaffingWeekWithConflicts | null> {
  try {
    const res =
      await executeAuthenticatedGraphQL<CalendarStaffingWeekWithConflictsPayload>(
        CALENDAR_STAFFING_WEEK_WITH_CONFLICTS_QUERY,
        {
          startDate: opts.startDate,
          endDate: opts.endDate,
          tenantId: opts.tenantId || null,
        },
        {
          operationKind: "query",
          operationName: "CalendarStaffingWeekQuery",
          bypassCache: opts.bypassCache ?? true,
        },
      );
    if (res.errors?.length || !res.data?.calendarStaffingWeek) {
      return await fetchCalendarStaffingWeek(opts);
    }
    const payload = res.data.calendarStaffingWeek;
    return {
      startDate: String(payload.startDate ?? opts.startDate),
      endDate: String(payload.endDate ?? opts.endDate),
      openShifts: (payload.openShifts ?? [])
        .map(normalizeShiftWithConflicts)
        .filter((s): s is CalendarStaffingShiftWithConflicts => s !== null),
      baRows: (payload.baRows ?? [])
        .map(normalizeBaRowWithConflicts)
        .filter((r): r is CalendarBaWeekRowWithConflicts => r !== null),
      dailyTotals: (payload.dailyTotals ?? [])
        .map(normalizeDayTotal)
        .filter((t): t is CalendarDayLaborTotal => t !== null),
      activeShiftsNow: (payload.activeShiftsNow ?? [])
        .map(normalizeShiftWithConflicts)
        .filter((s): s is CalendarStaffingShiftWithConflicts => s !== null),
      openCoverRequests: (payload.openCoverRequests ?? [])
        .map(normalizeCoverRequest)
        .filter((c): c is CalendarCoverRequest => c !== null),
    };
  } catch {
    return await fetchCalendarStaffingWeek(opts);
  }
}

/* ───────────────── Pure conflict, turnaround & overtime detection ───────────────── */

export interface ConflictShiftInput {
  id: string;
  date?: string | null;
  startIso?: string | null;
  endIso?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  startLocal?: string | null;
  endLocal?: string | null;
  hours?: number | null;
  venueName?: string | null;
  store?: string | null;
  address?: string | null;
  eventName?: string | null;
  brandName?: string | null;
  crossBrandConflictCount?: number | null;
  crossBrandConflictSummary?: string | null;
}

export type ShiftConflictKind = "overlap" | "tight_turnaround";

export interface ShiftConflictDetail {
  kind: ShiftConflictKind;
  shiftId: string;
  otherShiftId?: string;
  otherLabel?: string;
  gapMinutes?: number;
  isCrossBrand?: boolean;
  summary: string;
}

export interface DetectBaConflictsOptions {
  /** Override for visible weekly hours (e.g. CalendarBaWeekRow.totalHours). */
  visibleWeeklyHours?: number | null;
  /** Additional weekly hours worked across other brands (CalendarBaWeekRow.crossBrandWeeklyHours). */
  crossBrandWeeklyHours?: number | null;
  /** Row-level cross-brand conflict count (CalendarBaWeekRow.crossBrandConflictCount). */
  crossBrandConflictCount?: number | null;
  /** Row-level cross-brand conflict summary (CalendarBaWeekRow.crossBrandConflictSummary). */
  crossBrandConflictSummary?: string | null;
}

export interface BaScheduleConflictResult {
  byShiftId: Map<string, ShiftConflictDetail[]>;
  overlapShiftIds: Set<string>;
  tightTurnaroundShiftIds: Set<string>;
  conflicts: ShiftConflictDetail[];
  overlapCount: number;
  tightTurnaroundCount: number;
  totalConflictCount: number;
  hasConflict: boolean;
  hasOverlap: boolean;
  hasTightTurnaround: boolean;
  visibleWeeklyHours: number;
  crossBrandWeeklyHours: number;
  totalCombinedWeeklyHours: number;
  isOvertime: boolean;
  summaryTooltip: string;
}

const ISO_WITH_TZ_RE =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const NAIVE_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const CLOCK_12_RE = /^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(am|pm)$/i;
const CLOCK_24_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

function parseClockMinutes(
  raw: string | null | undefined,
): { hh: number; mm: number; ss: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const m12 = trimmed.match(CLOCK_12_RE);
  if (m12) {
    let hh = Number(m12[1]);
    const mm = Number(m12[2] ?? "0");
    const ss = Number(m12[3] ?? "0");
    const ap = m12[4].toLowerCase();
    if (!Number.isFinite(hh) || hh < 1 || hh > 12 || mm >= 60 || ss >= 60) {
      return null;
    }
    if (ap === "am") hh = hh === 12 ? 0 : hh;
    else hh = hh === 12 ? 12 : hh + 12;
    return { hh, mm, ss };
  }
  const m24 = trimmed.match(CLOCK_24_RE);
  if (m24) {
    const hh = Number(m24[1]);
    const mm = Number(m24[2]);
    const ss = Number(m24[3] ?? "0");
    if (!Number.isFinite(hh) || hh < 0 || hh > 23 || mm >= 60 || ss >= 60) {
      return null;
    }
    return { hh, mm, ss };
  }
  return null;
}

function parseTimestampMs(
  raw: string | null | undefined,
  dateYmd: string | null | undefined,
): { ms: number; isBareClock: boolean } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (ISO_WITH_TZ_RE.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return { ms: parsed, isBareClock: false };
    }
  }

  const naive = trimmed.match(NAIVE_ISO_RE);
  if (naive) {
    const ms = Date.UTC(
      Number(naive[1]),
      Number(naive[2]) - 1,
      Number(naive[3]),
      Number(naive[4]),
      Number(naive[5]),
      Number(naive[6] ?? "0"),
    );
    if (Number.isFinite(ms)) {
      return { ms, isBareClock: false };
    }
  }

  const ymd = dateYmd?.trim().match(YMD_RE);
  const clock = parseClockMinutes(trimmed);
  if (ymd && clock) {
    const ms = Date.UTC(
      Number(ymd[1]),
      Number(ymd[2]) - 1,
      Number(ymd[3]),
      clock.hh,
      clock.mm,
      clock.ss,
    );
    if (Number.isFinite(ms)) {
      return { ms, isBareClock: true };
    }
  }

  return null;
}

export function parseShiftIntervalMs(
  shift: Pick<
    ConflictShiftInput,
    "date" | "startIso" | "endIso" | "startTime" | "endTime" | "startLocal" | "endLocal" | "hours"
  >,
): { startMs: number; endMs: number } | null {
  const startRaw = shift.startIso ?? shift.startTime ?? shift.startLocal ?? null;
  const endRaw = shift.endIso ?? shift.endTime ?? shift.endLocal ?? null;

  const startParsed =
    parseTimestampMs(startRaw, shift.date) ??
    parseTimestampMs(shift.startLocal, shift.date);
  if (!startParsed) return null;

  let endParsed =
    parseTimestampMs(endRaw, shift.date) ??
    parseTimestampMs(shift.endLocal, shift.date);

  if (endParsed && endParsed.ms <= startParsed.ms && endParsed.isBareClock) {
    // Overnight bare clock range (e.g., 10:00 PM -> 1:00 AM)
    endParsed = { ms: endParsed.ms + 24 * 60 * 60 * 1000, isBareClock: true };
  }

  let endMs = endParsed?.ms ?? null;
  if (endMs == null || endMs <= startParsed.ms) {
    const hrs =
      typeof shift.hours === "number" && Number.isFinite(shift.hours) && shift.hours > 0
        ? shift.hours
        : null;
    if (hrs != null) {
      endMs = startParsed.ms + hrs * 60 * 60 * 1000;
    } else {
      return null;
    }
  }

  return { startMs: startParsed.ms, endMs };
}

function normalizeVenueToken(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^\d{4}-\d{2}-\d{2}\s*[-–—]\s*/, "")
    .replace(/^\d{1,2}\/\d{1,2}\/\d{2,4}\s*[-–—]\s*/, "")
    .replace(/\s+·\s+[^·]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isSameShiftVenue(
  a: Pick<ConflictShiftInput, "venueName" | "store" | "address" | "eventName">,
  b: Pick<ConflictShiftInput, "venueName" | "store" | "address" | "eventName">,
): boolean {
  const addrA = normalizeVenueToken(a.address);
  const addrB = normalizeVenueToken(b.address);
  if (addrA && addrB) return addrA === addrB;

  const venueA = normalizeVenueToken(a.venueName ?? a.store);
  const venueB = normalizeVenueToken(b.venueName ?? b.store);
  if (venueA && venueB) return venueA === venueB;

  const fallbackA = normalizeVenueToken(
    a.address ?? a.venueName ?? a.store ?? a.eventName,
  );
  const fallbackB = normalizeVenueToken(
    b.address ?? b.venueName ?? b.store ?? b.eventName,
  );
  if (fallbackA && fallbackB) return fallbackA === fallbackB;

  // If neither shift has venue info, avoid false travel warnings.
  return !fallbackA && !fallbackB;
}

function labelForShift(
  shift: Pick<
    ConflictShiftInput,
    "venueName" | "store" | "eventName" | "brandName" | "address"
  >,
): string {
  const primary =
    shift.venueName?.trim() ||
    shift.store?.trim() ||
    shift.eventName?.trim() ||
    shift.address?.trim() ||
    "another shift";
  const brand = shift.brandName?.trim();
  if (brand && !primary.toLowerCase().includes(brand.toLowerCase())) {
    return `${primary} (${brand})`;
  }
  return primary;
}

function classifyCrossBrandKind(summary: string | null | undefined): ShiftConflictKind {
  if (!summary) return "overlap";
  if (
    /(?:tight|turnaround|<30m|gap)/i.test(summary) &&
    !/(?:overlap|double[- ]?book|conflict)/i.test(summary)
  ) {
    return "tight_turnaround";
  }
  return "overlap";
}

function roundHours(h: number): number {
  return Math.round(Math.max(0, h) * 100) / 100;
}

function pushShiftConflict(
  map: Map<string, ShiftConflictDetail[]>,
  detail: ShiftConflictDetail,
): void {
  const list = map.get(detail.shiftId);
  if (list) list.push(detail);
  else map.set(detail.shiftId, [detail]);
}

/**
 * Detect same-BA schedule overlaps, tight turnarounds (<30m across different
 * stores/addresses), cross-brand conflict signals, and weekly overtime (>=40h).
 */
export function detectBaScheduleConflicts(
  shifts: ReadonlyArray<ConflictShiftInput>,
  options?: DetectBaConflictsOptions,
): BaScheduleConflictResult {
  const byShiftId = new Map<string, ShiftConflictDetail[]>();
  const overlapShiftIds = new Set<string>();
  const tightTurnaroundShiftIds = new Set<string>();
  const conflicts: ShiftConflictDetail[] = [];

  type ParsedEntry = {
    shift: ConflictShiftInput;
    startMs: number;
    endMs: number;
  };
  const parsed: ParsedEntry[] = [];
  let computedHours = 0;

  for (const shift of shifts) {
    const interval = parseShiftIntervalMs(shift);
    if (
      typeof shift.hours === "number" &&
      Number.isFinite(shift.hours) &&
      shift.hours > 0
    ) {
      computedHours += shift.hours;
    } else if (interval) {
      computedHours += (interval.endMs - interval.startMs) / 3_600_000;
    }
    if (interval) {
      parsed.push({ shift, startMs: interval.startMs, endMs: interval.endMs });
    }
  }

  parsed.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  let localOverlapPairs = 0;
  let localTightPairs = 0;

  for (let i = 0; i < parsed.length; i += 1) {
    const a = parsed[i];
    for (let j = i + 1; j < parsed.length; j += 1) {
      const b = parsed[j];
      if (a.shift.id === b.shift.id) continue;

      // Strict time overlap: aStart < bEnd && bStart < aEnd
      if (a.startMs < b.endMs && b.startMs < a.endMs) {
        localOverlapPairs += 1;
        overlapShiftIds.add(a.shift.id);
        overlapShiftIds.add(b.shift.id);

        const labelA = labelForShift(a.shift);
        const labelB = labelForShift(b.shift);

        const detailA: ShiftConflictDetail = {
          kind: "overlap",
          shiftId: a.shift.id,
          otherShiftId: b.shift.id,
          otherLabel: labelB,
          summary: `Overlaps with ${labelB}`,
        };
        const detailB: ShiftConflictDetail = {
          kind: "overlap",
          shiftId: b.shift.id,
          otherShiftId: a.shift.id,
          otherLabel: labelA,
          summary: `Overlaps with ${labelA}`,
        };
        pushShiftConflict(byShiftId, detailA);
        pushShiftConflict(byShiftId, detailB);
        conflicts.push(detailA);
        continue;
      }

      // Tight turnaround: 0 <= gapMinutes < 30 across different stores/addresses
      const gapMinutes = (b.startMs - a.endMs) / 60_000;
      if (gapMinutes >= TIGHT_TURNAROUND_MINUTES) {
        // Because parsed is sorted by startMs, later shifts will only start >= b.startMs
        break;
      }
      if (gapMinutes >= 0 && !isSameShiftVenue(a.shift, b.shift)) {
        localTightPairs += 1;
        tightTurnaroundShiftIds.add(a.shift.id);
        tightTurnaroundShiftIds.add(b.shift.id);

        const roundedGap = Math.round(gapMinutes);
        const labelA = labelForShift(a.shift);
        const labelB = labelForShift(b.shift);

        const detailA: ShiftConflictDetail = {
          kind: "tight_turnaround",
          shiftId: a.shift.id,
          otherShiftId: b.shift.id,
          otherLabel: labelB,
          gapMinutes: roundedGap,
          summary: `${roundedGap}m turnaround before ${labelB}`,
        };
        const detailB: ShiftConflictDetail = {
          kind: "tight_turnaround",
          shiftId: b.shift.id,
          otherShiftId: a.shift.id,
          otherLabel: labelA,
          gapMinutes: roundedGap,
          summary: `${roundedGap}m turnaround after ${labelA}`,
        };
        pushShiftConflict(byShiftId, detailA);
        pushShiftConflict(byShiftId, detailB);
        conflicts.push(detailA);
      }
    }
  }

  // Merge cross-brand conflict metadata from GraphQL (single-tenant views)
  let shiftCrossBrandCount = 0;
  let crossBrandOverlaps = 0;
  let crossBrandTight = 0;

  for (const shift of shifts) {
    const count = Math.max(0, Math.round(Number(shift.crossBrandConflictCount ?? 0) || 0));
    if (count <= 0) continue;
    shiftCrossBrandCount += count;
    const summary =
      shift.crossBrandConflictSummary?.trim() ||
      options?.crossBrandConflictSummary?.trim() ||
      `Conflicts with ${count} shift${count === 1 ? "" : "s"} on another brand`;
    const kind = classifyCrossBrandKind(summary);
    if (kind === "tight_turnaround") {
      tightTurnaroundShiftIds.add(shift.id);
      crossBrandTight += count;
    } else {
      overlapShiftIds.add(shift.id);
      crossBrandOverlaps += count;
    }
    const detail: ShiftConflictDetail = {
      kind,
      shiftId: shift.id,
      isCrossBrand: true,
      summary,
    };
    pushShiftConflict(byShiftId, detail);
    conflicts.push(detail);
  }

  const rowCrossBrandCount = Math.max(
    0,
    Math.round(Number(options?.crossBrandConflictCount ?? 0) || 0),
  );
  const effectiveCrossBrandCount =
    rowCrossBrandCount > 0 ? rowCrossBrandCount : shiftCrossBrandCount;

  if (rowCrossBrandCount > 0 && shiftCrossBrandCount === 0) {
    const summary =
      options?.crossBrandConflictSummary?.trim() ||
      `${rowCrossBrandCount} cross-brand schedule conflict${rowCrossBrandCount === 1 ? "" : "s"}`;
    const kind = classifyCrossBrandKind(summary);
    if (kind === "tight_turnaround") crossBrandTight += rowCrossBrandCount;
    else crossBrandOverlaps += rowCrossBrandCount;
    conflicts.push({
      kind,
      shiftId: "",
      isCrossBrand: true,
      summary,
    });
  } else if (rowCrossBrandCount > 0 && shiftCrossBrandCount > 0) {
    // Respect row-level deduplicated cross-brand count when backend provides both.
    const ratio = rowCrossBrandCount / shiftCrossBrandCount;
    if (ratio < 1) {
      crossBrandOverlaps = Math.round(crossBrandOverlaps * ratio);
      crossBrandTight = Math.max(0, rowCrossBrandCount - crossBrandOverlaps);
    } else if (rowCrossBrandCount > shiftCrossBrandCount) {
      crossBrandOverlaps += rowCrossBrandCount - shiftCrossBrandCount;
    }
  }

  const overlapCount = localOverlapPairs + crossBrandOverlaps;
  const tightTurnaroundCount = localTightPairs + crossBrandTight;
  const totalConflictCount = Math.max(
    overlapCount + tightTurnaroundCount,
    effectiveCrossBrandCount,
  );

  const visibleWeeklyHours = roundHours(
    options?.visibleWeeklyHours != null && Number.isFinite(options.visibleWeeklyHours)
      ? options.visibleWeeklyHours
      : computedHours,
  );
  const crossBrandWeeklyHours = roundHours(
    Number(options?.crossBrandWeeklyHours ?? 0) || 0,
  );
  const totalCombinedWeeklyHours = roundHours(
    visibleWeeklyHours + crossBrandWeeklyHours,
  );
  const isOvertime = totalCombinedWeeklyHours >= OVERTIME_WEEKLY_HOURS;

  const summaryParts: string[] = [];
  if (overlapCount > 0) {
    summaryParts.push(
      `${overlapCount} double-booked conflict${overlapCount === 1 ? "" : "s"}`,
    );
  }
  if (tightTurnaroundCount > 0) {
    summaryParts.push(
      `${tightTurnaroundCount} tight turnaround${tightTurnaroundCount === 1 ? "" : "s"} (<${TIGHT_TURNAROUND_MINUTES}m)`,
    );
  }
  if (options?.crossBrandConflictSummary?.trim()) {
    summaryParts.push(options.crossBrandConflictSummary.trim());
  } else if (conflicts.length > 0 && summaryParts.length === 0) {
    summaryParts.push(conflicts[0].summary);
  }

  return {
    byShiftId,
    overlapShiftIds,
    tightTurnaroundShiftIds,
    conflicts,
    overlapCount,
    tightTurnaroundCount,
    totalConflictCount,
    hasConflict: totalConflictCount > 0,
    hasOverlap: overlapCount > 0 || overlapShiftIds.size > 0,
    hasTightTurnaround:
      tightTurnaroundCount > 0 || tightTurnaroundShiftIds.size > 0,
    visibleWeeklyHours,
    crossBrandWeeklyHours,
    totalCombinedWeeklyHours,
    isOvertime,
    summaryTooltip: summaryParts.join(" · "),
  };
}

/* ───────────────── Drag-reschedule conflict detector ───────────────── */

export interface DragRescheduleBaEntry {
  ambassadorUuid: string;
  ambassadorName: string;
  shifts: ReadonlyArray<ConflictShiftInput>;
}

export interface DragRescheduleConflictWarning {
  ambassadorUuid: string;
  ambassadorName: string;
  kind: ShiftConflictKind;
  otherShiftId: string;
  otherLabel: string;
  gapMinutes?: number;
  message: string;
}

/**
 * Convert a calendar grid drop target (`YYYY-MM-DD` + fractional local hours)
 * into a deterministic UTC-anchored wall-clock `[startMs, endMs]` window for
 * comparison against venue wall-clock shift times.
 */
export function wallClockSlotToMs(
  dayYmd: string,
  startHour: number,
  endHour: number,
): { startMs: number; endMs: number } | null {
  const m = dayYmd.trim().match(YMD_RE);
  if (!m || !Number.isFinite(startHour) || !Number.isFinite(endHour)) {
    return null;
  }
  const baseDayMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
  const startMs = baseDayMs + Math.round(startHour * 60) * 60_000;
  const endMs = baseDayMs + Math.round(Math.max(startHour + 0.25, endHour) * 60) * 60_000;
  return { startMs, endMs };
}

/**
 * Checks whether dropping an event onto [targetStartMs, targetEndMs] at
 * `targetVenue` overlaps or creates a <30m cross-venue turnaround against any
 * assigned BA's other shifts.
 */
export function detectDragRescheduleConflicts(
  targetStartMs: number,
  targetEndMs: number,
  targetVenue: string | null | undefined,
  assignedBasWithShifts: ReadonlyArray<DragRescheduleBaEntry>,
  excludeShiftId?: string | null,
): DragRescheduleConflictWarning[] {
  if (
    !Number.isFinite(targetStartMs) ||
    !Number.isFinite(targetEndMs) ||
    targetEndMs <= targetStartMs
  ) {
    return [];
  }

  const warnings: DragRescheduleConflictWarning[] = [];
  const seen = new Set<string>();
  const targetVenueInput = { venueName: targetVenue ?? null };

  for (const ba of assignedBasWithShifts) {
    const baName = ba.ambassadorName.trim() || "Assigned BA";
    for (const other of ba.shifts) {
      if (excludeShiftId && other.id === excludeShiftId) continue;
      const interval = parseShiftIntervalMs(other);
      if (!interval) continue;

      const dedupeKey = `${ba.ambassadorUuid}::${other.id}`;
      if (seen.has(dedupeKey)) continue;

      const otherLabel = labelForShift(other);

      if (targetStartMs < interval.endMs && interval.startMs < targetEndMs) {
        seen.add(dedupeKey);
        warnings.push({
          ambassadorUuid: ba.ambassadorUuid,
          ambassadorName: baName,
          kind: "overlap",
          otherShiftId: other.id,
          otherLabel,
          message: `${baName} overlaps with ${otherLabel}`,
        });
        continue;
      }

      const gapMinutes =
        targetEndMs <= interval.startMs
          ? (interval.startMs - targetEndMs) / 60_000
          : (targetStartMs - interval.endMs) / 60_000;

      if (
        gapMinutes >= 0 &&
        gapMinutes < TIGHT_TURNAROUND_MINUTES &&
        !isSameShiftVenue(targetVenueInput, other)
      ) {
        seen.add(dedupeKey);
        const roundedGap = Math.round(gapMinutes);
        warnings.push({
          ambassadorUuid: ba.ambassadorUuid,
          ambassadorName: baName,
          kind: "tight_turnaround",
          otherShiftId: other.id,
          otherLabel,
          gapMinutes: roundedGap,
          message: `${baName} has only ${roundedGap}m turnaround with ${otherLabel}`,
        });
      }
    }
  }

  warnings.sort(
    (a, b) =>
      (a.kind === "overlap" ? 0 : 1) - (b.kind === "overlap" ? 0 : 1) ||
      a.ambassadorName.localeCompare(b.ambassadorName),
  );
  return warnings;
}

/* ───────────────── Staffing board multi-BA helper ───────────────── */

export interface StaffingBoardConflictShiftLike {
  readonly eventUuid: string;
  readonly eventName?: string | null;
  readonly brandName?: string | null;
  readonly store?: string | null;
  readonly address?: string | null;
  readonly date?: string | null;
  readonly startTime?: string | null;
  readonly endTime?: string | null;
  readonly startLocal?: string | null;
  readonly endLocal?: string | null;
  readonly assigned: ReadonlyArray<{
    readonly ambassadorUuid: string;
    readonly name: string;
  }>;
}

export interface StaffingBoardConflictSummary {
  byAmbassadorUuid: Map<string, BaScheduleConflictResult>;
  conflictedAmbassadorUuids: Set<string>;
  conflictedEventUuids: Set<string>;
  overlapEventUuids: Set<string>;
  tightTurnaroundEventUuids: Set<string>;
  overtimeAmbassadorUuids: Set<string>;
  totalConflictCount: number;
}

export function detectBoardConflictsByAmbassador(
  shifts: ReadonlyArray<StaffingBoardConflictShiftLike>,
): StaffingBoardConflictSummary {
  const shiftsByBa = new Map<string, ConflictShiftInput[]>();

  for (const s of shifts) {
    const input: ConflictShiftInput = {
      id: s.eventUuid,
      date: s.date,
      startIso: s.startTime,
      endIso: s.endTime,
      startLocal: s.startLocal,
      endLocal: s.endLocal,
      store: s.store,
      address: s.address,
      eventName: s.eventName,
      brandName: s.brandName,
    };
    for (const person of s.assigned) {
      const list = shiftsByBa.get(person.ambassadorUuid);
      if (list) list.push(input);
      else shiftsByBa.set(person.ambassadorUuid, [input]);
    }
  }

  const byAmbassadorUuid = new Map<string, BaScheduleConflictResult>();
  const conflictedAmbassadorUuids = new Set<string>();
  const conflictedEventUuids = new Set<string>();
  const overlapEventUuids = new Set<string>();
  const tightTurnaroundEventUuids = new Set<string>();
  const overtimeAmbassadorUuids = new Set<string>();
  let totalConflictCount = 0;

  for (const [ambassadorUuid, baShifts] of shiftsByBa.entries()) {
    const res = detectBaScheduleConflicts(baShifts);
    byAmbassadorUuid.set(ambassadorUuid, res);
    if (res.hasConflict) {
      conflictedAmbassadorUuids.add(ambassadorUuid);
      totalConflictCount += res.totalConflictCount;
      for (const id of res.overlapShiftIds) {
        overlapEventUuids.add(id);
        conflictedEventUuids.add(id);
      }
      for (const id of res.tightTurnaroundShiftIds) {
        tightTurnaroundEventUuids.add(id);
        conflictedEventUuids.add(id);
      }
    }
    if (res.isOvertime) {
      overtimeAmbassadorUuids.add(ambassadorUuid);
    }
  }

  return {
    byAmbassadorUuid,
    conflictedAmbassadorUuids,
    conflictedEventUuids,
    overlapEventUuids,
    tightTurnaroundEventUuids,
    overtimeAmbassadorUuids,
    totalConflictCount,
  };
}

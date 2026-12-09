import { executeAuthenticatedGraphQL } from "@/api/relay/environment";

export interface CalendarStaffingShift {
  eventId: string;
  eventUuid: string;
  eventName: string;
  brandName: string;
  store: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  startLocal: string | null;
  endLocal: string | null;
  hours: number;
  estimatedPay: number;
  status: string;
  neededCount: number;
  assignedCount: number;
  isLiveNow: boolean;
}

export interface CalendarBaWeekRow {
  ambassadorId: string;
  ambassadorUuid: string;
  name: string;
  phone: string | null;
  hourlyRate: number;
  totalHours: number;
  estimatedPay: number;
  isComplianceReady: boolean;
  readinessMissing: string[];
  shifts: CalendarStaffingShift[];
}

export interface CalendarDayLaborTotal {
  date: string;
  shiftCount: number;
  openCount: number;
  totalHours: number;
  estimatedPay: number;
}

export interface CalendarCoverRequest {
  eventId: string;
  eventUuid: string;
  eventName: string;
  brandName: string;
  date: string;
  startTime: string | null;
  reason: string;
  hourlyRate: number;
  isUrgent: boolean;
}

export interface CalendarStaffingWeekData {
  startDate: string;
  endDate: string;
  openShifts: CalendarStaffingShift[];
  baRows: CalendarBaWeekRow[];
  dailyTotals: CalendarDayLaborTotal[];
  activeShiftsNow: CalendarStaffingShift[];
  openCoverRequests: CalendarCoverRequest[];
}

type RawShift = Partial<CalendarStaffingShift> | null | undefined;
type RawBaRow = (Omit<Partial<CalendarBaWeekRow>, "shifts" | "readinessMissing"> & {
  readinessMissing?: ReadonlyArray<string | null> | null;
  shifts?: ReadonlyArray<RawShift> | null;
}) | null | undefined;
type RawDayTotal = Partial<CalendarDayLaborTotal> | null | undefined;
type RawCoverRequest = Partial<CalendarCoverRequest> | null | undefined;

type CalendarStaffingWeekQueryPayload = {
  calendarStaffingWeek?: {
    startDate?: string | null;
    endDate?: string | null;
    openShifts?: ReadonlyArray<RawShift> | null;
    baRows?: ReadonlyArray<RawBaRow> | null;
    dailyTotals?: ReadonlyArray<RawDayTotal> | null;
    activeShiftsNow?: ReadonlyArray<RawShift> | null;
    openCoverRequests?: ReadonlyArray<RawCoverRequest> | null;
  } | null;
};

export const CALENDAR_STAFFING_WEEK_QUERY = `
  query CalendarStaffingWeek($startDate: String!, $endDate: String!, $tenantId: ID) {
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

function normalizeShift(raw: RawShift): CalendarStaffingShift | null {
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
  };
}

function normalizeBaRow(raw: RawBaRow): CalendarBaWeekRow | null {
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
      .map(normalizeShift)
      .filter((s): s is CalendarStaffingShift => s !== null),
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

function normalizeCoverRequest(raw: RawCoverRequest): CalendarCoverRequest | null {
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
 * Fetch the admin-only weekly staffing grid + coverage rail payload.
 * Fails silently to `null` for non-admin sessions or older backends so
 * `/calendar` never crashes.
 */
export async function fetchCalendarStaffingWeek(opts: {
  startDate: string;
  endDate: string;
  tenantId: string | null;
  bypassCache?: boolean;
}): Promise<CalendarStaffingWeekData | null> {
  try {
    const res = await executeAuthenticatedGraphQL<CalendarStaffingWeekQueryPayload>(
      CALENDAR_STAFFING_WEEK_QUERY,
      {
        startDate: opts.startDate,
        endDate: opts.endDate,
        tenantId: opts.tenantId || null,
      },
      {
        operationKind: "query",
        operationName: "CalendarStaffingWeek",
        bypassCache: opts.bypassCache ?? true,
      },
    );
    if (res.errors?.length || !res.data?.calendarStaffingWeek) {
      return null;
    }
    const payload = res.data.calendarStaffingWeek;
    return {
      startDate: String(payload.startDate ?? opts.startDate),
      endDate: String(payload.endDate ?? opts.endDate),
      openShifts: (payload.openShifts ?? [])
        .map(normalizeShift)
        .filter((s): s is CalendarStaffingShift => s !== null),
      baRows: (payload.baRows ?? [])
        .map(normalizeBaRow)
        .filter((r): r is CalendarBaWeekRow => r !== null),
      dailyTotals: (payload.dailyTotals ?? [])
        .map(normalizeDayTotal)
        .filter((t): t is CalendarDayLaborTotal => t !== null),
      activeShiftsNow: (payload.activeShiftsNow ?? [])
        .map(normalizeShift)
        .filter((s): s is CalendarStaffingShift => s !== null),
      openCoverRequests: (payload.openCoverRequests ?? [])
        .map(normalizeCoverRequest)
        .filter((c): c is CalendarCoverRequest => c !== null),
    };
  } catch {
    return null;
  }
}

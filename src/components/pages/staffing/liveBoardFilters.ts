export type LiveBoardFilterKey =
  | "all"
  | "late"
  | "awaiting"
  | "clocked_in"
  | "done"
  | "upcoming";

export interface FilterableLiveBa {
  name: string;
  status: string;
  phone?: string | null;
  lat?: number | null;
  lng?: number | null;
  locationAt?: string | null;
}

export interface FilterableLiveShift<TBa extends FilterableLiveBa = FilterableLiveBa> {
  eventUuid?: string | null;
  requestUuid?: string | null;
  venue?: string | null;
  store?: string | null;
  eventName?: string | null;
  brandName?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  assigned: ReadonlyArray<TBa>;
}

export function matchesLiveBoardStatus(
  baStatuses: ReadonlyArray<string>,
  filter: LiveBoardFilterKey,
): boolean {
  if (filter === "all") return true;
  if (filter === "late") {
    return baStatuses.some((s) => s === "no_show" || s === "missed");
  }
  if (filter === "awaiting") {
    return baStatuses.some((s) => s === "awaiting");
  }
  if (filter === "clocked_in") {
    return baStatuses.some((s) => s === "clocked_in");
  }
  if (filter === "done") {
    return baStatuses.some((s) => s === "clocked_out");
  }
  if (filter === "upcoming") {
    return baStatuses.some((s) => s === "upcoming");
  }
  return true;
}

export function countLiveBoardFilterBuckets<T extends FilterableLiveShift>(
  shifts: ReadonlyArray<T>,
): Record<LiveBoardFilterKey, number> {
  const counts: Record<LiveBoardFilterKey, number> = {
    all: shifts.length,
    late: 0,
    awaiting: 0,
    clocked_in: 0,
    done: 0,
    upcoming: 0,
  };
  for (const s of shifts) {
    const statuses = s.assigned.map((ba) => ba.status);
    if (matchesLiveBoardStatus(statuses, "late")) counts.late += 1;
    if (matchesLiveBoardStatus(statuses, "awaiting")) counts.awaiting += 1;
    if (matchesLiveBoardStatus(statuses, "clocked_in")) counts.clocked_in += 1;
    if (matchesLiveBoardStatus(statuses, "done")) counts.done += 1;
    if (matchesLiveBoardStatus(statuses, "upcoming")) counts.upcoming += 1;
  }
  return counts;
}

export function filterLiveBoardShifts<T extends FilterableLiveShift>(
  shifts: ReadonlyArray<T>,
  opts: { filter: LiveBoardFilterKey; query: string },
): T[] {
  const q = opts.query.trim().toLowerCase();
  return shifts.filter((s) => {
    const statuses = s.assigned.map((ba) => ba.status);
    if (!matchesLiveBoardStatus(statuses, opts.filter)) return false;
    if (!q) return true;
    const shiftHay = [s.venue, s.store, s.eventName, s.brandName, s.address]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (shiftHay.includes(q)) return true;
    return s.assigned.some(
      (ba) =>
        ba.name.toLowerCase().includes(q) ||
        (ba.phone ?? "").toLowerCase().includes(q),
    );
  });
}

export function cleanDialablePhone(
  raw: string | null | undefined,
): { display: string; telHref: string; smsHref: string } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("@")) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  const e164 =
    digits.length === 10
      ? `+1${digits}`
      : digits.length === 11 && digits.startsWith("1")
        ? `+${digits}`
        : `+${digits}`;
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  const display =
    ten.length === 10
      ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`
      : e164;
  return {
    display,
    telHref: `tel:${e164}`,
    smsHref: `sms:${e164}`,
  };
}

export interface LiveShiftMapPoint {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  tone: "on_clock" | "late" | "awaiting" | "done" | "upcoming";
  kind: "ba_gps" | "venue";
  eventUuid?: string | null;
  requestUuid?: string | null;
  storeName?: string | null;
  address?: string | null;
}

function isValidCoord(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function statusToTone(status: string): LiveShiftMapPoint["tone"] {
  if (status === "clocked_in") return "on_clock";
  if (status === "no_show" || status === "missed") return "late";
  if (status === "awaiting") return "awaiting";
  if (status === "clocked_out") return "done";
  return "upcoming";
}

function dominantShiftTone(statuses: ReadonlyArray<string>): LiveShiftMapPoint["tone"] {
  if (statuses.some((s) => s === "no_show" || s === "missed")) return "late";
  if (statuses.some((s) => s === "clocked_in")) return "on_clock";
  if (statuses.some((s) => s === "awaiting")) return "awaiting";
  if (statuses.some((s) => s === "clocked_out")) return "done";
  return "upcoming";
}

export function buildLiveShiftMapPoints<T extends FilterableLiveShift>(
  shifts: ReadonlyArray<T>,
  opts: { includeBaFixes: boolean },
): LiveShiftMapPoint[] {
  const out: LiveShiftMapPoint[] = [];

  shifts.forEach((s, idx) => {
    const venueTitle = s.store || s.venue || s.eventName || `Shift ${idx + 1}`;
    let plottedBaFix = false;

    if (opts.includeBaFixes) {
      s.assigned.forEach((ba, baIdx) => {
        if (!isValidCoord(ba.lat, ba.lng)) return;
        plottedBaFix = true;
        out.push({
          id: `ba-${idx}-${baIdx}-${ba.name}`,
          lat: ba.lat!,
          lng: ba.lng!,
          title: `${ba.name} · ${venueTitle}`,
          subtitle: `BA GPS · ${ba.status.replace("_", " ")}`,
          tone: statusToTone(ba.status),
          kind: "ba_gps",
          eventUuid: s.eventUuid ?? null,
          requestUuid: s.requestUuid ?? null,
          storeName: s.store ?? s.venue ?? null,
          address: s.address ?? null,
        });
      });
    }

    if (!plottedBaFix && isValidCoord(s.lat, s.lng)) {
      const statuses = s.assigned.map((ba) => ba.status);
      const onCount = statuses.filter((st) => st === "clocked_in").length;
      const summary =
        onCount > 0
          ? `${onCount} on the clock`
          : `${s.assigned.length} assigned`;
      out.push({
        id: `venue-${idx}-${venueTitle}`,
        lat: s.lat!,
        lng: s.lng!,
        title: venueTitle,
        subtitle: summary,
        tone: dominantShiftTone(statuses),
        kind: "venue",
        eventUuid: s.eventUuid ?? null,
        requestUuid: s.requestUuid ?? null,
        storeName: s.store ?? s.venue ?? null,
        address: s.address ?? null,
      });
    }
  });

  return out;
}

export type DateWindowFilter = "all" | "today" | "7d" | "30d";

export function walkupRecapHref(row: {
  hasRecap?: boolean | null;
  recapUuid?: string | null;
  recapKind?: string | null;
}): string | null {
  if (!row.hasRecap || !row.recapUuid) return null;
  return row.recapKind === "legacy"
    ? `/recap/view/${row.recapUuid}`
    : `/recap/view-custom/${row.recapUuid}`;
}

export function walkupGeofenceDisplay(row: {
  readonly clockInAt?: string | null;
  readonly distanceFromVenueMi?: number | null;
  readonly hasClockInGps?: boolean | null;
  readonly hasVenuePin?: boolean | null;
}): { label: string; title?: string } {
  if (row.distanceFromVenueMi != null) {
    return { label: `${row.distanceFromVenueMi.toFixed(2)} mi` };
  }
  if (!row.clockInAt) {
    return { label: "Not clocked in" };
  }
  if (row.hasClockInGps && !row.hasVenuePin) {
    return {
      label: "No venue pin",
      title:
        "Clock-in GPS was captured, but this event has no venue coordinates to compare against.",
    };
  }
  if (row.hasClockInGps && row.hasVenuePin) {
    return { label: "Unavailable" };
  }
  return {
    label: "No GPS",
    title: "No GPS coordinates were captured on clock-in.",
  };
}

export function matchesDateWindow(
  iso: string | null | undefined,
  window: DateWindowFilter,
  nowMs = Date.now(),
): boolean {
  if (window === "all") return true;
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return false;
  if (window === "today") {
    const now = new Date(nowMs);
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    ).getTime();
    return ms >= startOfToday;
  }
  const days = window === "7d" ? 7 : 30;
  return ms >= nowMs - days * 86_400_000;
}

export function filterWalkupRows<
  T extends {
    ambassadorName?: string | null;
    ambassadorEmail?: string | null;
    ambassadorPhone?: string | null;
    eventName?: string | null;
    brandName?: string | null;
    clockInAt?: string | null;
    createdAt?: string | null;
  },
>(
  rows: readonly T[],
  opts: {
    search: string;
    brand: string;
    dateWindow: DateWindowFilter;
    nowMs?: number;
  },
): T[] {
  const q = opts.search.trim().toLowerCase();
  const brand = opts.brand.trim();
  return rows.filter((r) => {
    if (brand && (r.brandName ?? "").trim() !== brand) {
      return false;
    }
    if (!matchesDateWindow(r.clockInAt || r.createdAt, opts.dateWindow, opts.nowMs)) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      r.ambassadorName,
      r.ambassadorEmail,
      r.ambassadorPhone,
      r.eventName,
      r.brandName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function filterPendingAmbassadorRows<
  T extends {
    uuid?: unknown;
    phone?: string | null;
    createdAt?: string | null;
    user?: {
      firstName?: string | null;
      lastName?: string | null;
      email?: string | null;
    } | null;
  },
>(
  rows: readonly T[],
  opts: {
    search: string;
    dateWindow: DateWindowFilter;
    nowMs?: number;
  },
): T[] {
  const q = opts.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (!matchesDateWindow(r.createdAt, opts.dateWindow, opts.nowMs)) {
      return false;
    }
    if (!q) return true;
    const shortCode = r.uuid ? `a-${String(r.uuid).slice(-4).toLowerCase()}` : "";
    const haystack = [
      r.user?.firstName,
      r.user?.lastName,
      r.user?.email,
      r.phone,
      shortCode,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

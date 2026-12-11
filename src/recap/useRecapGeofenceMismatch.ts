import { useEffect, useState } from "react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { maxGeofenceMismatch } from "@/components/staffing/geofenceHelpers";

type CustomEventIdPayload = {
  customRecap?: {
    eventId?: string | null;
  } | null;
};

type LegacyEventIdPayload = {
  recap?: {
    eventId?: string | null;
  } | null;
};

type EventAttendancesPayload = {
  attendances?: {
    edges?: ReadonlyArray<{
      node?: {
        geofenceMismatchMiles?: number | null;
      } | null;
    } | null> | null;
  } | null;
};

const CUSTOM_EVENT_ID_QUERY = `
  query QuickPeekCustomRecapEventId($uuid: ID) {
    customRecap(uuid: $uuid) {
      eventId
    }
  }
`;

const LEGACY_EVENT_ID_QUERY = `
  query QuickPeekLegacyRecapEventId($uuid: ID!) {
    recap(uuid: $uuid) {
      eventId
    }
  }
`;

const EVENT_ATTENDANCE_GEOFENCE_QUERY = `
  query QuickPeekEventAttendanceGeofence($eventId: ID!) {
    attendances(first: 25, filters: { eventId: $eventId }) {
      edges {
        node {
          geofenceMismatchMiles
        }
      }
    }
  }
`;

const mismatchCache = new Map<string, number | null>();
const mismatchInFlight = new Map<string, Promise<number | null>>();

function rememberMismatch(key: string, value: number | null): void {
  if (mismatchCache.size >= 120) {
    const oldest = mismatchCache.keys().next().value;
    if (oldest) mismatchCache.delete(oldest);
  }
  mismatchCache.set(key, value);
}

/**
 * Seed the geofence mismatch cache from a batched Quick-Peek response so
 * `useRecapGeofenceMismatch` resolves synchronously without extra network POSTs.
 */
export function seedRecapGeofenceCache(
  uuid: string,
  maxMiles: number | null,
  kind?: "legacy" | "custom",
): void {
  if (!uuid) return;
  if (kind) {
    rememberMismatch(`${kind}:${uuid}`, maxMiles);
    return;
  }
  rememberMismatch(`custom:${uuid}`, maxMiles);
  rememberMismatch(`legacy:${uuid}`, maxMiles);
}

async function fetchRecapGeofenceMismatch(
  kind: "legacy" | "custom",
  uuid: string,
  knownEventId?: string | null,
): Promise<number | null> {
  const key = `${kind}:${uuid}`;
  if (mismatchCache.has(key)) return mismatchCache.get(key) ?? null;
  const inflight = mismatchInFlight.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      let eventId: string | null = knownEventId ?? null;
      if (!eventId) {
        if (kind === "custom") {
          const res = await executeAuthenticatedGraphQL<CustomEventIdPayload>(
            CUSTOM_EVENT_ID_QUERY,
            { uuid },
            { operationKind: "query" },
          );
          eventId = res.data?.customRecap?.eventId ?? null;
        } else {
          const res = await executeAuthenticatedGraphQL<LegacyEventIdPayload>(
            LEGACY_EVENT_ID_QUERY,
            { uuid },
            { operationKind: "query" },
          );
          eventId = res.data?.recap?.eventId ?? null;
        }
      }

      if (!eventId) {
        rememberMismatch(key, null);
        return null;
      }

      const attRes = await executeAuthenticatedGraphQL<EventAttendancesPayload>(
        EVENT_ATTENDANCE_GEOFENCE_QUERY,
        { eventId },
        { operationKind: "query" },
      );
      const miles = (attRes.data?.attendances?.edges ?? []).map(
        (e) => e?.node?.geofenceMismatchMiles ?? null,
      );
      const maxMiles = maxGeofenceMismatch(miles);
      rememberMismatch(key, maxMiles);
      return maxMiles;
    } catch {
      return null;
    } finally {
      mismatchInFlight.delete(key);
    }
  })();

  mismatchInFlight.set(key, task);
  return task;
}

/**
 * Ops-only lookup of the maximum `Attendance.geofenceMismatchMiles` recorded on
 * the recap's linked event. Skips network entirely for client users or closed sheets.
 */
export function useRecapGeofenceMismatch(
  recap: { kind: "legacy" | "custom"; uuid: string; eventId?: string | null } | null,
  open: boolean,
  isClient: boolean,
  options?: { skipFetch?: boolean; knownEventId?: string | null },
): number | null {
  const kind = recap?.kind ?? "custom";
  const uuid = recap?.uuid ?? "";
  const knownEventId = options?.knownEventId ?? recap?.eventId ?? null;
  const skipFetch = Boolean(options?.skipFetch);
  const cacheKey = recap ? `${kind}:${uuid}` : "";
  const [resolved, setResolved] = useState<{
    key: string;
    miles: number | null;
  } | null>(null);

  useEffect(() => {
    if (!open || isClient || !uuid) return;
    const key = `${kind}:${uuid}`;
    if (mismatchCache.has(key)) {
      setResolved({ key, miles: mismatchCache.get(key) ?? null });
      return;
    }
    if (skipFetch) return;
    let cancelled = false;
    void fetchRecapGeofenceMismatch(kind, uuid, knownEventId).then((miles) => {
      if (!cancelled) setResolved({ key, miles });
    });
    return () => {
      cancelled = true;
    };
  }, [open, isClient, kind, uuid, skipFetch, knownEventId]);

  if (!open || isClient || !recap) return null;
  if (mismatchCache.has(cacheKey)) return mismatchCache.get(cacheKey) ?? null;
  if (resolved && resolved.key === cacheKey) return resolved.miles;
  return null;
}

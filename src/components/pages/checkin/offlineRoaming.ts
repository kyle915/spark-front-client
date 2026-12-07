/**
 * Offline FIFO queue for roaming check-in drive legs (`mileage/start`,
 * `mileage/stop`) and field `sampling-stop` check-ins.
 *
 * Stored in localStorage under `@spark.checkin.pendingRoaming/<code>` so a BA
 * driving through dead zones or sampling indoors with zero bars can start/stop
 * drives and log stops without losing data; items replay in exact FIFO order
 * when connectivity returns (and wake via Background Sync on Android Chrome).
 */

import {
  isOfflineClockFailure,
  newIdempotencyKey,
  type StorageLike,
} from "./offlineClock";

export type RoamingActionKind = "mileage_start" | "mileage_stop" | "sampling_stop";

export type PendingRoamingAction = {
  v: 1;
  id: string;
  code: string;
  token: string;
  kind: RoamingActionKind;
  queuedAt: number;
  latitude?: number;
  longitude?: number;
  name?: string;
};

const MAX_QUEUED_ROAMING = 50;

const memoryStore = new Map<string, string>();
const memoryStorage: StorageLike = {
  getItem: (key) => memoryStore.get(key) ?? null,
  setItem: (key, value) => {
    memoryStore.set(key, value);
  },
  removeItem: (key) => {
    memoryStore.delete(key);
  },
};

function liveStorage(): StorageLike {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    /* Safari private mode */
  }
  return memoryStorage;
}

export const pendingRoamingKey = (code: string) =>
  `@spark.checkin.pendingRoaming/${code}`;

export function offlineRoamingBanner(kind: RoamingActionKind): string {
  if (kind === "sampling_stop") {
    return "No service — stop saved on this phone and will sync automatically when you're back online.";
  }
  return kind === "mileage_start"
    ? "No service — drive start saved on this phone and will sync automatically when you're back online."
    : "No service — drive stop saved on this phone and will sync automatically when you're back online.";
}

export function roamingEndpointPath(kind: RoamingActionKind): string {
  if (kind === "mileage_start") return "mileage/start";
  if (kind === "mileage_stop") return "mileage/stop";
  return "sampling-stop";
}

export function readPendingRoaming(
  code: string,
  storage: StorageLike = liveStorage(),
): PendingRoamingAction[] {
  if (!code) return [];
  try {
    const raw = storage.getItem(pendingRoamingKey(code));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingRoamingAction =>
        Boolean(item) &&
        item.v === 1 &&
        item.code === code &&
        typeof item.id === "string" &&
        typeof item.token === "string" &&
        (item.kind === "mileage_start" ||
          item.kind === "mileage_stop" ||
          item.kind === "sampling_stop"),
    );
  } catch {
    return [];
  }
}

export function writePendingRoaming(
  code: string,
  items: readonly PendingRoamingAction[],
  storage: StorageLike = liveStorage(),
): void {
  try {
    if (items.length === 0) {
      storage.removeItem(pendingRoamingKey(code));
    } else {
      storage.setItem(
        pendingRoamingKey(code),
        JSON.stringify(items.slice(-MAX_QUEUED_ROAMING)),
      );
    }
  } catch {
    /* storage unavailable */
  }
}

export function clearPendingRoaming(
  code: string,
  storage: StorageLike = liveStorage(),
): void {
  try {
    storage.removeItem(pendingRoamingKey(code));
  } catch {
    /* disposable */
  }
}

export function enqueueRoamingAction(
  args: {
    code: string;
    token: string;
    kind: RoamingActionKind;
    latitude?: number;
    longitude?: number;
    name?: string;
    nowMs?: number;
  },
  storage: StorageLike = liveStorage(),
): PendingRoamingAction[] {
  const existing = readPendingRoaming(args.code, storage);
  const item: PendingRoamingAction = {
    v: 1,
    id: newIdempotencyKey(),
    code: args.code,
    token: args.token,
    kind: args.kind,
    queuedAt: args.nowMs ?? Date.now(),
    ...(typeof args.latitude === "number" ? { latitude: args.latitude } : {}),
    ...(typeof args.longitude === "number" ? { longitude: args.longitude } : {}),
    ...(args.name ? { name: args.name } : {}),
  };
  const next = [...existing, item].slice(-MAX_QUEUED_ROAMING);
  writePendingRoaming(args.code, next, storage);
  return next;
}

/**
 * Compute optimistic roaming drive status & pending sampling stops by
 * replaying locally queued actions on top of server state.
 */
export function deriveEffectiveRoamingState(
  serverDriveActive: boolean,
  queued: readonly PendingRoamingAction[],
): {
  driveActive: boolean;
  pendingDriveCount: number;
  pendingStops: PendingRoamingAction[];
} {
  let driveActive = serverDriveActive;
  let pendingDriveCount = 0;
  const pendingStops: PendingRoamingAction[] = [];

  for (const item of queued) {
    if (item.kind === "mileage_start") {
      driveActive = true;
      pendingDriveCount += 1;
    } else if (item.kind === "mileage_stop") {
      driveActive = false;
      pendingDriveCount += 1;
    } else if (item.kind === "sampling_stop") {
      pendingStops.push(item);
    }
  }

  return { driveActive, pendingDriveCount, pendingStops };
}

export type RoamingFlushResult = "none" | "flushed" | "partial" | "retry";

export async function flushPendingRoaming(
  args: {
    code: string;
    postAction: (
      path: string,
      body: Record<string, unknown>,
    ) => Promise<{ ok: boolean; status: number }>;
  },
  storage: StorageLike = liveStorage(),
): Promise<RoamingFlushResult> {
  const queue = readPendingRoaming(args.code, storage);
  if (queue.length === 0) return "none";

  let drained = 0;
  let remaining = [...queue];

  for (const item of queue) {
    const path = roamingEndpointPath(item.kind);
    const body: Record<string, unknown> = {
      session: item.token,
      idempotencyKey: item.id,
      ...(typeof item.latitude === "number" ? { latitude: item.latitude } : {}),
      ...(typeof item.longitude === "number" ? { longitude: item.longitude } : {}),
      ...(item.kind === "sampling_stop" ? { name: item.name ?? "" } : {}),
    };
    try {
      const res = await args.postAction(path, body);
      if (res.ok || res.status === 409) {
        drained += 1;
        remaining = remaining.slice(1);
        writePendingRoaming(args.code, remaining, storage);
        continue;
      }
      if (isOfflineClockFailure({ status: res.status })) {
        return drained > 0 ? "partial" : "retry";
      }
      // Permanent 4xx (e.g. session expired or duplicate stop) — drop so later
      // items in FIFO order are not permanently blocked.
      if (res.status >= 400 && res.status < 500) {
        drained += 1;
        remaining = remaining.slice(1);
        writePendingRoaming(args.code, remaining, storage);
        continue;
      }
      return drained > 0 ? "partial" : "retry";
    } catch {
      return drained > 0 ? "partial" : "retry";
    }
  }

  return drained > 0 ? "flushed" : "none";
}

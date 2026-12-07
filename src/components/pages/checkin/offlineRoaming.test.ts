import { describe, expect, it } from "vitest";
import {
  clearPendingRoaming,
  deriveEffectiveRoamingState,
  enqueueRoamingAction,
  flushPendingRoaming,
  readPendingRoaming,
} from "./offlineRoaming";
import { readUnsentWork, hasUnsentWork } from "./unsentWork";
import type { StorageLike } from "./offlineClock";

function memStorage(): StorageLike {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
    removeItem: (k) => {
      m.delete(k);
    },
  };
}

describe("offlineRoaming", () => {
  it("queues mileage start, sampling stops, and mileage stop in FIFO order and computes optimistic UI state", () => {
    const store = memStorage();
    enqueueRoamingAction(
      { code: "ROAM-1", token: "tok", kind: "mileage_start", latitude: 30.2, longitude: -97.7 },
      store,
    );
    enqueueRoamingAction(
      { code: "ROAM-1", token: "tok", kind: "sampling_stop", name: "Patio East", latitude: 30.25, longitude: -97.72 },
      store,
    );

    const mid = deriveEffectiveRoamingState(false, readPendingRoaming("ROAM-1", store));
    expect(mid.driveActive).toBe(true);
    expect(mid.pendingDriveCount).toBe(1);
    expect(mid.pendingStops).toHaveLength(1);
    expect(mid.pendingStops[0].name).toBe("Patio East");

    const work = readUnsentWork("ROAM-1", store);
    expect(work.roaming).toBe(true);
    expect(hasUnsentWork(work)).toBe(true);

    enqueueRoamingAction(
      { code: "ROAM-1", token: "tok", kind: "mileage_stop", latitude: 30.3, longitude: -97.75 },
      store,
    );
    const afterStop = deriveEffectiveRoamingState(false, readPendingRoaming("ROAM-1", store));
    expect(afterStop.driveActive).toBe(false);
    expect(afterStop.pendingDriveCount).toBe(2);
  });

  it("drains FIFO on flush and pauses on 5xx while keeping remaining items intact", async () => {
    const store = memStorage();
    enqueueRoamingAction(
      { code: "ROAM-2", token: "tok", kind: "mileage_start", latitude: 30.2, longitude: -97.7 },
      store,
    );
    enqueueRoamingAction(
      { code: "ROAM-2", token: "tok", kind: "sampling_stop", name: "Corner Pop-Up" },
      store,
    );
    enqueueRoamingAction(
      { code: "ROAM-2", token: "tok", kind: "mileage_stop", latitude: 30.3, longitude: -97.75 },
      store,
    );

    const sent: string[] = [];
    const firstPass = await flushPendingRoaming(
      {
        code: "ROAM-2",
        postAction: async (path) => {
          sent.push(path);
          if (path === "sampling-stop") return { ok: false, status: 503 };
          return { ok: true, status: 200 };
        },
      },
      store,
    );
    expect(firstPass).toBe("partial");
    expect(sent).toEqual(["mileage/start", "sampling-stop"]);
    expect(readPendingRoaming("ROAM-2", store).map((i) => i.kind)).toEqual([
      "sampling_stop",
      "mileage_stop",
    ]);

    const secondPass = await flushPendingRoaming(
      {
        code: "ROAM-2",
        postAction: async (path) => {
          sent.push(path);
          return { ok: true, status: 200 };
        },
      },
      store,
    );
    expect(secondPass).toBe("flushed");
    expect(sent).toEqual([
      "mileage/start",
      "sampling-stop",
      "sampling-stop",
      "mileage/stop",
    ]);
    expect(readPendingRoaming("ROAM-2", store)).toEqual([]);

    clearPendingRoaming("ROAM-2", store);
  });
});

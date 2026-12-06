import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALERTS_CLEARED_AT_KEY,
  ALERTS_READ_KEY,
  buildAlertReadKey,
  isAlertUnread,
  loadAlertReadState,
  markAlertKeysRead,
  markAllAlertsReadForTenant,
  normalizeStoredAlertKey,
  parseAlertUtcMs,
  subscribeAlertsReadChanged,
} from "./alertsReadSync";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe("alertsReadSync", () => {
  const origWindow = globalThis.window;
  const origLocalStorage = globalThis.localStorage;
  let listeners: Map<string, Set<EventListener>>;

  beforeEach(() => {
    listeners = new Map();
    const storage = createMemoryStorage();
    Object.defineProperty(globalThis, "localStorage", {
      value: storage,
      configurable: true,
    });
    const fakeWindow = {
      addEventListener: (type: string, fn: EventListener) => {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent: (ev: Event) => {
        for (const fn of listeners.get(ev.type) ?? []) {
          fn(ev);
        }
        return true;
      },
    };
    Object.defineProperty(globalThis, "window", {
      value: fakeWindow,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: origLocalStorage,
      configurable: true,
    });
    Object.defineProperty(globalThis, "window", {
      value: origWindow,
      configurable: true,
    });
  });

  it("produces identical canonical keys for RequestsQuery and sidebarAlertCandidates timestamp formats", () => {
    const reqTs = "2026-12-05 01:23:45.123456+00:00";
    const sidebarTs = "2026-12-05T01:23:45.123456";

    expect(parseAlertUtcMs(reqTs)).toBe(parseAlertUtcMs(sidebarTs));
    expect(buildAlertReadKey("approval", "UmVxdWVzdDoxMjM=", reqTs)).toBe(
      buildAlertReadKey("approval", "UmVxdWVzdDoxMjM=", sidebarTs),
    );
    expect(buildAlertReadKey("request", "UmVxdWVzdDoxMjM=", reqTs)).toBe(
      "req:UmVxdWVzdDoxMjM=:2026-12-05T01:23:45.123Z",
    );
  });

  it("backwards-compatibly normalizes legacy localStorage keys so previously cleared alerts match sidebar candidates", () => {
    const legacyKey =
      "approval:UmVxdWVzdDo3Nzg5:2026-12-05 01:23:45.123456+00:00";
    localStorage.setItem(ALERTS_READ_KEY, JSON.stringify([legacyKey]));

    expect(normalizeStoredAlertKey(legacyKey)).toBe(
      "approval:UmVxdWVzdDo3Nzg5:2026-12-05T01:23:45.123Z",
    );

    const { readKeys, clearedAtMs } = loadAlertReadState("tenant-1");
    expect(
      isAlertUnread({
        kind: "approval",
        id: "UmVxdWVzdDo3Nzg5",
        timestamp: "2026-12-05T01:23:45.123456",
        readKeys,
        clearedAtMs,
      }),
    ).toBe(false);
  });

  it("notifies same-tab subscribers immediately on markAlertKeysRead and markAllAlertsReadForTenant", () => {
    const onChange = vi.fn();
    const unsub = subscribeAlertsReadChanged(onChange);

    markAlertKeysRead([
      buildAlertReadKey(
        "approval",
        "UmVxdWVzdDox",
        "2026-12-05 01:00:00.000000+00:00",
      ),
    ]);
    expect(onChange).toHaveBeenCalledTimes(1);

    const afterOne = loadAlertReadState("tenant-ld");
    expect(
      isAlertUnread({
        kind: "approval",
        id: "UmVxdWVzdDox",
        timestamp: "2026-12-05T01:00:00.000000",
        ...afterOne,
      }),
    ).toBe(false);
    expect(
      isAlertUnread({
        kind: "approval",
        id: "UmVxdWVzdDoy",
        timestamp: "2026-12-05T02:00:00.000000",
        ...afterOne,
      }),
    ).toBe(true);

    const clearMs = Date.parse("2026-12-05T03:00:00.000Z");
    markAllAlertsReadForTenant("tenant-ld", [], clearMs);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(ALERTS_CLEARED_AT_KEY)).toContain("tenant-ld");

    const afterAll = loadAlertReadState("tenant-ld");
    // Any pre-clear candidate (even if outside the 60-row Alerts list) is read
    expect(
      isAlertUnread({
        kind: "approval",
        id: "UmVxdWVzdDoy",
        timestamp: "2026-12-05T02:00:00.000000",
        ...afterAll,
      }),
    ).toBe(false);
    // Brand-new alert arriving AFTER clearing stays unread
    expect(
      isAlertUnread({
        kind: "approval",
        id: "UmVxdWVzdDoz",
        timestamp: "2026-12-05T03:05:00.000000",
        ...afterAll,
      }),
    ).toBe(true);

    // Other tenants are unaffected by tenant-ld's watermark
    const otherTenant = loadAlertReadState("tenant-other");
    expect(
      isAlertUnread({
        kind: "approval",
        id: "UmVxdWVzdDoy",
        timestamp: "2026-12-05T02:00:00.000000",
        ...otherTenant,
      }),
    ).toBe(true);

    unsub();
  });
});

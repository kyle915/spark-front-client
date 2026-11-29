import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  notifyRequestApprovalChanged,
  subscribeRequestApprovalChanged,
} from "@/requests/requestApprovalSync";

const here = dirname(fileURLToPath(import.meta.url));

function installWindowStub() {
  const listeners = new Map<string, Set<(ev: Event) => void>>();
  const storage = new Map<string, string>();
  const fakeWindow = {
    addEventListener(type: string, fn: (ev: Event) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: (ev: Event) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: { type: string; [key: string]: unknown }) {
      const set = listeners.get(ev.type);
      if (set) {
        for (const fn of [...set]) fn(ev as unknown as Event);
      }
      return true;
    },
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, String(v));
      },
    },
  };
  vi.stubGlobal("window", fakeWindow);
  vi.stubGlobal(
    "CustomEvent",
    class MockCustomEvent<T> {
      type: string;
      detail: T;
      constructor(type: string, init?: { detail: T }) {
        this.type = type;
        this.detail = init?.detail as T;
      }
    },
  );
}

describe("useSidebarCounts territory approval refresh wiring", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("wires subscribeRequestApprovalChanged, approvalEpoch, and baseApprovals into ApprovalsTerritoryCountQuery effect deps", () => {
    const src = readFileSync(join(here, "useSidebarCounts.ts"), "utf8");
    expect(src).toContain("subscribeRequestApprovalChanged");
    expect(src).toContain("approvalEpoch");
    expect(src).toContain(
      "[isClient, scopeKey, tenantId, baseApprovals, approvalEpoch]",
    );
  });

  it("notifies subscribed listeners immediately when request approval changes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T19:00:00Z"));
    installWindowStub();
    let epoch = 0;
    const unsub = subscribeRequestApprovalChanged(() => {
      epoch += 1;
    });
    vi.advanceTimersByTime(10);
    notifyRequestApprovalChanged({
      ids: ["req-1"],
      uuids: ["uuid-1"],
      decision: "approved",
    });
    expect(epoch).toBe(1);
    unsub();
  });
});

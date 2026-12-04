import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay", () => ({
  fetchQuery: vi.fn(),
  useLazyLoadQuery: vi.fn(),
  useRelayEnvironment: vi.fn(),
}));
vi.mock("@/api/queries/EventsQuery", () => ({ EventsQuery: {} }));

import {
  EVENTS_BOUNDED_PAGE_SIZE,
  EVENTS_PAGE_SIZE,
  eventPageSizeForFilters,
  mergeEventPages,
  nodesOf,
  type EventNode,
} from "./useAllEventPages";
import {
  readCachedRecapListKinds,
  writeCachedRecapListKinds,
} from "@/recap/recapListKindsCache";

const ev = (uuid: string) => ({ id: `id-${uuid}`, uuid }) as unknown as EventNode;

describe("event pages", () => {
  it("keeps every page, not just the first 100", () => {
    const page = (from: number) =>
      Array.from({ length: 100 }, (_, i) => ev(String(from + i)));
    const all = mergeEventPages([page(0), page(100), page(200).slice(0, 37)]);
    expect(all).toHaveLength(237);
  });

  it("lists an event once when pages overlap", () => {
    expect(mergeEventPages([[ev("a"), ev("b")], [ev("b"), ev("c")]]).map((n) => n.uuid)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("reads nodes off a connection and skips empty edges", () => {
    const connection = {
      edges: [{ node: ev("a") }, null, { node: null }, { node: ev("b") }],
    } as unknown as Parameters<typeof nodesOf>[0];
    expect(nodesOf(connection).map((n) => n.uuid)).toEqual(["a", "b"]);
    expect(nodesOf(null)).toEqual([]);
  });

  it("uses 500-row pages for single-day or <=62-day bounded windows and 100 for unbounded", () => {
    expect(eventPageSizeForFilters(null)).toBe(EVENTS_PAGE_SIZE);
    expect(eventPageSizeForFilters({ tenantId: "1" })).toBe(EVENTS_PAGE_SIZE);
    expect(eventPageSizeForFilters({ eventDate: "2026-12-04" })).toBe(
      EVENTS_BOUNDED_PAGE_SIZE,
    );
    expect(
      eventPageSizeForFilters({
        startDate: "2026-12-01",
        endDate: "2027-01-11",
      }),
    ).toBe(EVENTS_BOUNDED_PAGE_SIZE);
    expect(
      eventPageSizeForFilters({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      }),
    ).toBe(EVENTS_PAGE_SIZE);
  });

  it("persists and reads per-tenant recapListKinds cache safely", () => {
    const mem = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    });
    expect(readCachedRecapListKinds("Tenant:9")).toBeNull();
    writeCachedRecapListKinds("Tenant:9", { hasLegacy: false, hasCustom: true });
    expect(readCachedRecapListKinds("Tenant:9")).toEqual({
      hasLegacy: false,
      hasCustom: true,
    });
    expect(readCachedRecapListKinds("Tenant:10")).toBeNull();
    vi.unstubAllGlobals();
  });
});

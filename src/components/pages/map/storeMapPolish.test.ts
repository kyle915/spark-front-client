import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hoveredCoveragePinSvg } from "@/shared/map/markerIcons";
import {
  areMapViewportBoundsEqual,
  computeAccountCoverageSummary,
  computeMapPopoverPlacement,
  daysSinceIsoDate,
  formatAccountMapCoverageBrief,
  shouldDismissSwipeDown,
  sortAccountMapListStores,
  stepStorePinKey,
  summarizeStoreSignalText,
  summarizeWaveIsland,
} from "./storeMapPolish";
import type { Store } from "./accountStores";
import type { StoreSignalRow } from "./storeSignals";

describe("stepStorePinKey ([ and ] keyboard pin stepping)", () => {
  const pins = [{ key: "e10" }, { key: "s20" }, { key: "list:abc" }];

  it("handles empty lists and selects edge pins when nothing is selected", () => {
    expect(stepStorePinKey([], null, 1)).toBeNull();
    expect(stepStorePinKey(pins, null, 1)).toBe("e10");
    expect(stepStorePinKey(pins, null, -1)).toBe("list:abc");
    expect(stepStorePinKey(pins, "missing", 1)).toBe("e10");
  });

  it("steps forward and backward with seamless wraparound", () => {
    expect(stepStorePinKey(pins, "e10", 1)).toBe("s20");
    expect(stepStorePinKey(pins, "s20", 1)).toBe("list:abc");
    expect(stepStorePinKey(pins, "list:abc", 1)).toBe("e10");
    expect(stepStorePinKey(pins, "e10", -1)).toBe("list:abc");
  });
});

describe("computeMapPopoverPlacement", () => {
  it("places card above pin when there is headroom and flips below near top edge", () => {
    const above = computeMapPopoverPlacement({
      pinX: 400,
      pinY: 360,
      containerWidth: 800,
      containerHeight: 600,
      cardWidth: 320,
      cardHeight: 240,
    });
    expect(above.placement).toBe("above");
    expect(above.visible).toBe(true);
    expect(above.left).toBe(240);

    const below = computeMapPopoverPlacement({
      pinX: 60,
      pinY: 50,
      containerWidth: 800,
      containerHeight: 600,
      cardWidth: 320,
      cardHeight: 240,
    });
    expect(below.placement).toBe("below");
    expect(below.left).toBe(12);
    expect(below.arrowOffsetX).toBe(48);
  });

  it("hides popover when pin is panned well outside viewport", () => {
    const offscreen = computeMapPopoverPlacement({
      pinX: -200,
      pinY: 200,
      containerWidth: 800,
      containerHeight: 600,
    });
    expect(offscreen.visible).toBe(false);
  });
});

describe("mobile sheet swipe and hover halo pin SVG", () => {
  it("dismisses mobile store sheet on deliberate downward swipe or flick", () => {
    expect(shouldDismissSwipeDown(56, 0.2)).toBe(true);
    expect(shouldDismissSwipeDown(28, 0.6)).toBe(true);
    expect(shouldDismissSwipeDown(18, 0.1)).toBe(false);
    expect(shouldDismissSwipeDown(-30, 0.9)).toBe(false);
  });

  it("renders halo ring SVG for hovered coverage marks and replaces InfoWindow in AccountMapView", () => {
    for (const cls of ["never_visited", "sampled", "repeat"] as const) {
      const svg = hoveredCoveragePinSvg(cls, 30);
      expect(svg).toContain('width="30"');
      expect(svg).toContain('fill-opacity="0.2"');
    }

    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const mapViewSrc = readFileSync(
      path.join(repoRoot, "src/components/pages/map/AccountMapView.tsx"),
      "utf8",
    );
    expect(mapViewSrc).not.toContain("<InfoWindow");
    expect(mapViewSrc).toContain('data-testid="spark-map-pin-card"');

    expect(
      computeAccountCoverageSummary({
        all: 10,
        sampled: 3,
        repeat: 2,
        planned: 1,
        neverVisited: 5,
      }).visitedPct,
    ).toBe(50);
    expect(summarizeWaveIsland([{ market: "Portland, OR", state: "OR" }]).storeCount).toBe(1);
  });

  it("sorts store rail by most overdue, attention, recent demo, and A-Z and formats territory coverage brief", () => {
    const nowMs = Date.parse("2026-12-10T12:00:00Z");
    const mkStore = (over: Partial<Store>): Store => ({
      key: over.key ?? "k1",
      name: over.name ?? "Store A",
      market: over.market ?? "Austin, TX",
      state: over.state ?? "TX",
      address: over.address ?? "100 Main St",
      coverage: over.coverage ?? "sampled",
      visitCount: over.visitCount ?? 1,
      planned: over.planned ?? false,
      position: { lat: 30.2, lng: -97.7 },
      lastRequestDate: over.lastVisitDate ?? null,
      lastVisitDate: over.lastVisitDate ?? null,
      city: "Austin",
      source: "requests",
      onList: true,
      positionStatus: "ok",
    });

    const recent = mkStore({
      key: "s-recent",
      name: "Whole Foods #1",
      lastVisitDate: "2026-12-01",
      coverage: "repeat",
      visitCount: 3,
    });
    const overdue = mkStore({
      key: "s-overdue",
      name: "Total Wine #42",
      lastVisitDate: "2026-09-15",
      coverage: "sampled",
      visitCount: 1,
    });
    const dark = mkStore({
      key: "s-dark",
      name: "Binny's #12",
      lastVisitDate: null,
      coverage: "never_visited",
      visitCount: 0,
      planned: true,
    });

    const signals: StoreSignalRow[] = [
      {
        recapUuid: "r1",
        storeKey: "s-recent",
        storeName: "Whole Foods #1",
        address: "100 Main St",
        city: "Austin",
        stateCode: "TX",
        eventDate: "2026-12-01",
        stockoutRisk: "Endcap empty",
        reorderOpportunity: "Buyer wants 10 cases",
        managerContact: "",
        managerNote: "",
        competitorBrand: "",
        competitorPromo: "",
        rmmEmail: "",
        distributorName: "",
      },
    ];

    expect(daysSinceIsoDate("2026-09-15", nowMs)).toBe(86);
    expect(summarizeStoreSignalText(recent, signals)).toContain("OOS: Endcap empty");

    const byOverdue = sortAccountMapListStores([recent, dark, overdue], "most_overdue", {
      signalKeys: new Set(["s-recent"]),
      overdueKeys: new Set(["s-overdue"]),
      nowMs,
    });
    expect(byOverdue.map((s) => s.key)).toEqual(["s-overdue", "s-dark", "s-recent"]);

    const byAttention = sortAccountMapListStores([dark, overdue, recent], "attention", {
      signalKeys: new Set(["s-recent"]),
      overdueKeys: new Set(["s-overdue"]),
      nowMs,
    });
    expect(byAttention.map((s) => s.key)).toEqual(["s-recent", "s-overdue", "s-dark"]);

    const byRecent = sortAccountMapListStores([dark, overdue, recent], "recent_demo", {
      signalKeys: new Set(),
      overdueKeys: new Set(),
      nowMs,
    });
    expect(byRecent.map((s) => s.key)).toEqual(["s-recent", "s-overdue", "s-dark"]);

    const byAlpha = sortAccountMapListStores([recent, overdue, dark], "name_asc", {
      signalKeys: new Set(),
      overdueKeys: new Set(),
      nowMs,
    });
    expect(byAlpha.map((s) => s.name)).toEqual([
      "Binny's #12",
      "Total Wine #42",
      "Whole Foods #1",
    ]);

    const brief = formatAccountMapCoverageBrief({
      brandName: "Meadowlark",
      filterLabel: "TX",
      stores: [recent, overdue, dark],
      overdueKeys: new Set(["s-overdue"]),
      signalKeys: new Set(["s-recent"]),
      signals,
      nowMs,
    });
    expect(brief).toContain("Meadowlark — Territory Coverage Brief (TX)");
    expect(brief).toContain("3 doors · 2 activated (67%");
    expect(brief).toContain("1 unvisited dark doors · 1 overdue (>45d");
    expect(brief).toContain("Whole Foods #1");

    const mapSrc = readFileSync(
      path.join(path.resolve(import.meta.dirname, "../../../.."), "src/components/pages/map/SparkAccountMap.tsx"),
      "utf8",
    );
    expect(mapSrc).toContain("account-map-rail-sort-pills");
    expect(mapSrc).toContain("account-map-copy-brief-btn");
    expect(mapSrc).toContain("account-map-rail-buyer-deck-btn");
  });

  it("deduplicates map viewport bounds and guards against MutationObserver freeze and hover-halo pointer capture", () => {
    const a = { south: 39.6, west: -105.1, north: 39.9, east: -104.8 };
    const almostSame = {
      south: 39.6 + 1e-7,
      west: -105.1 - 2e-7,
      north: 39.9 + 5e-7,
      east: -104.8 - 1e-7,
    };
    const moved = { south: 39.65, west: -105.1, north: 39.95, east: -104.8 };

    expect(areMapViewportBoundsEqual(null, null)).toBe(true);
    expect(areMapViewportBoundsEqual(a, null)).toBe(false);
    expect(areMapViewportBoundsEqual(null, a)).toBe(false);
    expect(areMapViewportBoundsEqual(a, a)).toBe(true);
    expect(areMapViewportBoundsEqual(a, almostSame)).toBe(true);
    expect(areMapViewportBoundsEqual(a, moved)).toBe(false);

    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const accountMapSrc = readFileSync(
      path.join(repoRoot, "src/components/pages/map/SparkAccountMap.tsx"),
      "utf8",
    );
    const mapViewSrc = readFileSync(
      path.join(repoRoot, "src/components/pages/map/AccountMapView.tsx"),
      "utf8",
    );
    const svgMarkerSrc = readFileSync(
      path.join(repoRoot, "src/shared/map/SvgMarker.tsx"),
      "utf8",
    );

    expect(accountMapSrc).not.toContain("new MutationObserver");
    expect(accountMapSrc).not.toContain("prospects={showProspects ? prospects : []}");
    expect(accountMapSrc).toContain("EMPTY_PROSPECTS");
    expect(accountMapSrc).toContain("memo(function StoreRow");
    expect(mapViewSrc).toContain("clickable={false}");
    expect(mapViewSrc).toContain("MapViewportIdleTracker");
    expect(svgMarkerSrc).toContain("memo(");
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hoveredCoveragePinSvg } from "@/shared/map/markerIcons";
import {
  computeAccountCoverageSummary,
  computeMapPopoverPlacement,
  shouldDismissSwipeDown,
  stepStorePinKey,
  summarizeWaveIsland,
} from "./storeMapPolish";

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
});

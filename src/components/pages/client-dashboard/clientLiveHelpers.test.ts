import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  formatBannerBreakdown,
  formatLiveFloorLine,
  formatLocalTimeLabel,
  formatScheduledWindow,
  sanitizeLiveFeedItem,
} from "./clientLiveHelpers";
import { ClientLiveMapView } from "./ClientLiveMapView";

const here = dirname(fileURLToPath(import.meta.url));

describe("clientLiveHelpers & ClientLiveMapView (R9 privacy & fallback)", () => {
  it("formats local time labels and scheduled windows without timezone drift", () => {
    expect(formatLocalTimeLabel("2026-11-29T11:58:00")).toBe("11:58 AM");
    expect(formatLocalTimeLabel("2026-11-29T14:05:00")).toBe("2:05 PM");
    expect(formatLocalTimeLabel("00:30:00")).toBe("12:30 AM");
    expect(formatLocalTimeLabel("invalid")).toBe("");
    expect(
      formatScheduledWindow("2026-11-29T11:00:00", "2026-11-29T15:00:00"),
    ).toBe("11:00 AM – 3:00 PM");
  });

  it("formats floor status lines and omits zero-count buckets in banner breakdown", () => {
    expect(
      formatLiveFloorLine({
        status: "on_floor",
        clockInLocal: "2026-11-29T11:58:00",
      }),
    ).toBe("On floor since 11:58 AM");
    expect(
      formatLiveFloorLine({
        status: "starting_soon",
        startLocal: "2026-11-29T14:00:00",
      }),
    ).toBe("Starting at 2:00 PM");
    expect(formatLiveFloorLine({ status: "wrapped" })).toBe(
      "Wrapped · Recap ready",
    );

    expect(
      formatBannerBreakdown({
        totalToday: 14,
        onFloorCount: 9,
        startingSoonCount: 5,
        wrappedCount: 0,
        states: ["TX", "FL", "CO", "CA", "NY"],
      }),
    ).toEqual({
      headline: "14 activations today across 5 states",
      detail: "9 live on floor · 5 starting soon",
    });

    expect(
      formatBannerBreakdown({
        totalToday: 1,
        onFloorCount: 1,
        startingSoonCount: 0,
        wrappedCount: 0,
        states: ["TX"],
      }),
    ).toEqual({
      headline: "1 activation today across 1 state",
      detail: "1 live on floor",
    });
  });

  it("strips any unexpected BA PII or street address keys when sanitizing feed items", () => {
    const raw = {
      eventUuid: "ev-1",
      store: "Whole Foods #104",
      retailerName: "Whole Foods",
      city: "Austin",
      state: "TX",
      startLocal: "2026-11-29T11:00:00",
      endLocal: "2026-11-29T15:00:00",
      clockInLocal: "2026-11-29T10:58:00",
      status: "on_floor",
      baName: "Jane Ambassador",
      phone: "555-0199",
      address: "525 N Lamar Blvd",
    };
    const sanitized = sanitizeLiveFeedItem(raw);
    expect(Object.keys(sanitized).sort()).toEqual([
      "city",
      "clockInLocal",
      "endLocal",
      "eventUuid",
      "retailerName",
      "startLocal",
      "state",
      "status",
      "store",
    ]);
    expect(JSON.stringify(sanitized)).not.toContain("Jane Ambassador");
    expect(JSON.stringify(sanitized)).not.toContain("525 N Lamar");
  });

  it("renders SparkMapFallback cleanly when Maps API key is absent and enforces zero-PII queries", () => {
    const html = renderToStaticMarkup(
      createElement(ClientLiveMapView, {
        apiKey: undefined,
        pins: [],
        fitKey: "t|0",
        scope: "t",
        selectedUuid: null,
        focus: null,
        onSelectPin: () => {},
        onCloseCard: () => {},
      }),
    );
    expect(html).toContain("Today&#x27;s live field map");
    expect(html).toContain("no Google Maps key is configured");

    const coordsQuery = readFileSync(
      join(here, "../../../api/queries/ClientLiveEventCoordsQuery.ts"),
      "utf8",
    );
    const gqlBody = coordsQuery.split("graphql`")[1] ?? "";
    expect(gqlBody).not.toContain("address");
    expect(gqlBody).not.toContain("ambassadors");
    expect(gqlBody).not.toContain("liveShiftBoard");

    const mapSrc = readFileSync(join(here, "./ClientLiveMapView.tsx"), "utf8");
    expect(mapSrc).toContain("SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS");
  });
});

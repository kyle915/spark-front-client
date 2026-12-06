import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  classifyRequestChannelClient,
  computePlanRunRateCallout,
  extractLatLng,
  parseCasesCount,
  targetInputLabelForChannels,
  targetUnitLabelForChannels,
} from "./planChannels";
import { PlanCalendarView, type PlanScheduleRow } from "./PlanCalendarAndMap";

describe("planChannels helpers", () => {
  it("defines all four activation channels in canonical order", () => {
    expect(PLAN_CHANNEL_ORDER).toEqual([
      "retail",
      "event_activation",
      "field_sampling",
      "product_seeding",
    ]);
    for (const ch of PLAN_CHANNEL_ORDER) {
      expect(PLAN_CHANNELS[ch].label.length).toBeGreaterThan(0);
    }
  });

  it("classifies all four channels including product seeding / case drops", () => {
    expect(classifyRequestChannelClient("Retail Sampling")).toBe("retail");
    expect(classifyRequestChannelClient("In-Store Demo")).toBe("retail");
    expect(classifyRequestChannelClient("Event Activation")).toBe(
      "event_activation",
    );
    expect(classifyRequestChannelClient("Festival Sponsorship")).toBe(
      "event_activation",
    );
    expect(classifyRequestChannelClient("Field Sampling")).toBe(
      "field_sampling",
    );
    expect(classifyRequestChannelClient("Guerilla Street Team")).toBe(
      "field_sampling",
    );
    expect(classifyRequestChannelClient("Product Seeding / Case Drop")).toBe(
      "product_seeding",
    );
    expect(classifyRequestChannelClient("Office Case Drop")).toBe(
      "product_seeding",
    );
    // Fallback to product_seeding when casesToBeShipped > 0 on unknown type
    expect(classifyRequestChannelClient("Custom", "6 cases")).toBe(
      "product_seeding",
    );
    expect(classifyRequestChannelClient(null, null)).toBe("retail");
  });

  it("parses case counts and derives dynamic unit labels", () => {
    expect(parseCasesCount("12 cases")).toBe(12);
    expect(parseCasesCount(5)).toBe(5);
    expect(parseCasesCount("none")).toBe(0);
    expect(targetUnitLabelForChannels(["product_seeding"])).toBe("case drops");
    expect(targetUnitLabelForChannels(["retail"])).toBe("demos");
    expect(targetUnitLabelForChannels(["retail", "product_seeding"])).toBe(
      "activations",
    );
    expect(targetInputLabelForChannels(["product_seeding"])).toBe(
      "Target case drops",
    );
  });

  it("computes plain-math weekly run-rate pacing callouts", () => {
    const behind = computePlanRunRateCallout({
      planned: 5,
      verified: 2,
      targetCount: 25,
      startDate: "2026-07-01",
      endDate: "2026-08-31",
      todayIso: "2026-08-01",
      unitLabel: "activations",
    });
    expect(behind).not.toBeNull();
    expect(behind?.tone).toBe("warn");
    expect(behind?.headline).toContain("/wk");
    expect(behind?.headline).toContain("25 activations");

    const hit = computePlanRunRateCallout({
      planned: 12,
      verified: 12,
      targetCount: 10,
      unitLabel: "case drops",
    });
    expect(hit?.tone).toBe("ok");
    expect(hit?.headline).toContain("Goal hit");

    const booked = computePlanRunRateCallout({
      planned: 10,
      verified: 3,
      targetCount: 10,
      unitLabel: "demos",
    });
    expect(booked?.tone).toBe("ok");
    expect(booked?.headline).toContain("Fully scheduled");
  });
});

describe("PlanCalendarView & coordinate parser", () => {
  it("flags dark weeks inside the plan window with zero scheduled stops", () => {
    const rows: PlanScheduleRow[] = [
      {
        id: "req-1",
        uuid: "u-1",
        name: "Product Seeding · Equinox Venice",
        date: "2026-07-08T18:00:00Z",
        address: "1600 Abbot Kinney Blvd",
        casesToBeShipped: "8",
        retailer: { name: "Equinox Venice" },
        requestType: { name: "Product Seeding / Case Drop" },
        status: { name: "Approved", slug: "approved" },
      },
    ];
    const html = renderToStaticMarkup(
      <PlanCalendarView
        rows={rows}
        startDate="2026-07-06"
        endDate="2026-07-26"
        canEdit
      />,
    );
    expect(html).toContain("Equinox Venice");
    expect(html).toContain("Case Drops");
    expect(html).toContain("8 cs");
    expect(html).toContain("2 dark weeks");
    expect(html).toContain("Dark week · 0 scheduled");
  });

  it("extracts valid lat/lng pairs and guards against swapped tuples", () => {
    expect(extractLatLng([30.2672, -97.7431])).toEqual({
      lat: 30.2672,
      lng: -97.7431,
    });
    expect(extractLatLng([-97.7431, 30.2672])).toEqual({
      lat: 30.2672,
      lng: -97.7431,
    });
    expect(extractLatLng([])).toBeNull();
    expect(extractLatLng([0, 0])).toBeNull();
  });
});

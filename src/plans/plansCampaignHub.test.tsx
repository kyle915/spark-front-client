import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  classifyRequestChannelClient,
  computePlanRunRateCallout,
  extractLatLng,
  extractTrackingNote,
  parseBulkStopsInput,
  parseCasesCount,
  stripTrackingNote,
  targetInputLabelForChannels,
  targetUnitLabelForChannels,
} from "./planChannels";
import {
  pipelineLabelsForChannels,
  planHealthForChannels,
} from "./planHealth";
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

describe("Case Drop health, tracking notes, bulk parser & Plans Studio polish", () => {
  it("gives pure Case Drop plans fulfillment health & pipeline labels (never Needs staffing)", () => {
    const draftEmpty = planHealthForChannels(
      { planned: 0, approved: 0, staffed: 0, executed: 0, verified: 0 },
      ["product_seeding"],
      "draft",
    );
    expect(draftEmpty.label).toBe("Draft · 0 drops");

    const pending = planHealthForChannels(
      { planned: 4, approved: 1, staffed: 1, executed: 0, verified: 0 },
      ["product_seeding"],
      "proposed",
    );
    expect(pending.label).toBe("Pending approval");

    const fulfilling = planHealthForChannels(
      { planned: 4, approved: 4, staffed: 4, executed: 1, verified: 1 },
      ["product_seeding"],
      "active",
    );
    expect(fulfilling.label).toBe("In fulfillment");
    expect(fulfilling.label).not.toContain("staffing");

    const done = planHealthForChannels(
      { planned: 4, approved: 4, staffed: 4, executed: 4, verified: 4 },
      ["product_seeding"],
      "active",
    );
    expect(done.kind).toBe("done");
    expect(done.label).toBe("Completed");

    const dropLabels = pipelineLabelsForChannels(["product_seeding"]).map(
      (s) => s.label,
    );
    expect(dropLabels).toEqual([
      "Planned",
      "Approved",
      "Shipped / Ready",
      "Delivered",
      "Verified",
    ]);
  });

  it("extracts and strips [Tracking: ...] lines cleanly", () => {
    expect(extractTrackingNote("Leave at dock\n[Tracking: 1Z999AA1]")).toBe(
      "1Z999AA1",
    );
    expect(extractTrackingNote("No tracking yet")).toBeNull();
    expect(stripTrackingNote("Leave at dock\n[Tracking: 1Z999AA1]")).toBe(
      "Leave at dock",
    );
  });

  it("parses CSV (quoted commas), TSV, pipe lines, headers, and shorthand dates", () => {
    const raw = [
      "Venue, Address, City, State, Date, Cases, POC",
      `"Whole Foods, Lamar", 525 N Lamar Blvd, Austin, TX, 2026-07-15, 4, Jordan`,
      "Equinox Venice\t1600 Abbot Kinney Blvd\tVenice\tCA\t7/20/2026\t6\tFront Desk",
      "Buyer Office | 200 Main St, Dallas, TX 75201 | 2026-07-22 | 3 | Alex",
      "Missing address only line",
    ].join("\n");

    const { rows, skippedLines } = parseBulkStopsInput(raw, {
      fallbackDate: "2026-07-10",
      defaultChannel: "product_seeding",
      defaultCases: 2,
      defaultBaCount: 0,
    });

    expect(skippedLines).toBe(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      venueName: "Whole Foods, Lamar",
      address: "525 N Lamar Blvd",
      city: "Austin",
      stateCode: "TX",
      date: "2026-07-15",
      casesToDrop: 4,
      onsitePoc: "Jordan",
      baCount: 0,
    });
    expect(rows[1]).toMatchObject({
      venueName: "Equinox Venice",
      stateCode: "CA",
      date: "2026-07-20",
      casesToDrop: 6,
    });
    expect(rows[2]).toMatchObject({
      venueName: "Buyer Office",
      stateCode: "TX",
      date: "2026-07-22",
      casesToDrop: 3,
      onsitePoc: "Alex",
    });
  });

  it("keeps Plans Studio CSS free of dark hardcoded inputs and narrow shell caps, and wires upgraded components", () => {
    const dir = path.resolve(process.cwd(), "src/plans");
    const css = readFileSync(path.join(dir, "plans.css"), "utf8");
    expect(css).not.toContain("rgba(0, 0, 0, 0.25)");
    expect(css).not.toContain("max-width: 68rem");

    const listSrc = readFileSync(path.join(dir, "PlansList.tsx"), "utf8");
    const detailSrc = readFileSync(path.join(dir, "PlanDetail.tsx"), "utf8");
    const addSrc = readFileSync(
      path.join(dir, "AddPlanActivationSheet.tsx"),
      "utf8",
    );

    expect(listSrc).toContain("PlanFormSheet");
    expect(listSrc).toContain("FusedKpiHeaderBand");
    expect(detailSrc).toContain("PlanFormSheet");
    expect(detailSrc).toContain("FusedKpiHeaderBand");
    expect(detailSrc).toContain("UpdatePlanStopMutation");
    expect(addSrc).toContain("BulkAddPlanActivationsMutation");
    expect(addSrc).toContain("usePlanAccountStores");
  });
});

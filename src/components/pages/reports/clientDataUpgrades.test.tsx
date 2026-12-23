import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { matchesTerritoryScope, type ActiveTerritoryScope } from "@/store/territoryStore";
import { buildPitchSlidePlan, type PitchPayload } from "@/public/pitch/pitchDeckTypes";
import { REPORTS_HUB_TABS } from "@/shared/sparkHubNav";

describe("Client Data, Views & Self-Serve Pillars", () => {
  it("matchesTerritoryScope filters states and chains consistently", () => {
    const scope: ActiveTerritoryScope = {
      active: true,
      states: ["TX", "CA"],
      chains: ["Whole Foods"],
      mode: "territory",
      summaryLabel: "TX, CA · Whole Foods",
    };

    expect(
      matchesTerritoryScope(scope, {
        stateCode: "TX",
        retailer: "Whole Foods Market #12",
      }),
    ).toBe(true);

    expect(
      matchesTerritoryScope(scope, {
        market: "Austin, TX",
        storeLabel: "Whole Foods - Lamar",
      }),
    ).toBe(true);

    // The store's own name decides, not a word somewhere in the row.
    expect(
      matchesTerritoryScope(scope, {
        stateCode: "TX",
        storeLabel: "Whole Foods Cafe",
        text: "Next to Whole Foods",
      }),
    ).toBe(false);

    expect(
      matchesTerritoryScope(scope, {
        stateCode: "NY",
        retailer: "Whole Foods Market",
      }),
    ).toBe(false);

    expect(
      matchesTerritoryScope(scope, {
        stateCode: "TX",
        retailer: "Sprouts Farmers Market",
      }),
    ).toBe(false);

    expect(
      matchesTerritoryScope(
        { active: false, states: [], chains: [], mode: "national", summaryLabel: "" },
        { stateCode: "NY", retailer: "Any" },
      ),
    ).toBe(true);
  });

  it("buildPitchSlidePlan honors slideConfig enabledSlides and slideOrder", () => {
    const payload: PitchPayload = {
      title: "Q4 Buyer Deck",
      kpis: { totalVisits: 10 },
      topStoreWins: [{ storeLabel: "Whole Foods Austin" }],
      winningSkus: [{ skuName: "Lime", demosCount: 5, samplesCount: 100, unitsSold: 40 }],
      shelfCompliance: {
        available: true,
        auditedVisits: 5,
        unreadVisits: 0,
        onShelfCount: 5,
        notFoundCount: 0,
        unclearCount: 0,
        priceTagVisibleCount: 5,
        oosGapsFlagged: 0,
      },
      slideConfig: {
        enabledSlides: ["skus", "kpis"],
        slideOrder: ["skus", "kpis"],
      },
    };
    const plan = buildPitchSlidePlan(payload);
    expect(plan.map((s) => s.id)).toEqual(["cover", "skus", "kpis"]);
  });

  it("includes Rebates & Trial in REPORTS_HUB_TABS", () => {
    expect(REPORTS_HUB_TABS.some((t) => t.to === "/reports/rebates")).toBe(true);
  });

  it("fixes the broken /reports/pitch-deck link in SharedDeckEngagementStrip", () => {
    const src = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "src/components/pages/client-dashboard/SharedDeckEngagementStrip.tsx",
      ),
      "utf8",
    );
    expect(src).not.toContain("/reports/pitch-deck");
    expect(src).toContain("/buyer-report?deck=1");
  });

  it("wires public store dossier, photo album, rebates, and sample stock routes while keeping portfolio hidden", () => {
    const routesSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/AppRoutes.tsx"),
      "utf8",
    );
    expect(routesSrc).toContain('path: "/store-dossier/:token"');
    expect(routesSrc).toContain('path: "/photo-album/:token"');
    expect(routesSrc).toContain('path: "/reports/rebates"');
    expect(routesSrc).toContain('path: "/sample-stock"');
    expect(routesSrc).toContain('<Navigate to="/" replace />');

    const sidebarSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/layout/SparkSidebar.tsx"),
      "utf8",
    );
    expect(sidebarSrc).toContain('to: "/sample-stock"');
    expect(sidebarSrc).not.toContain('to: "/portfolio"');
  });
});

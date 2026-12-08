import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildBuyerInquiryExpansionWaveUrl,
  parseInquiryExpansionCount,
} from "@/components/pages/client-dashboard/buyerInquiryHelpers";
import {
  parsePlanWaveParams,
  stripPlanWaveSearchParams,
} from "@/components/pages/map/planWavePrefill";
import {
  buildSmartShiftRecommendation,
  buildWaveRestockBrokerNote,
  findWaveLowStockWarnings,
} from "@/components/pages/map/waveSmartPreset";
import {
  buildBatchLowStockBrokerNote,
  buildSingleShiftBrokerNote,
  formatShiftCountdown,
} from "@/components/pages/today/lowStockGuardrail";
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import { StoreFieldSignalsStrip } from "@/components/reports/StoreFieldSignalsStrip";
import { buildBuyerDeckPptxZip } from "@/public/pitch/buyerDeckPptx";
import {
  buildPitchSlidePlan,
  normalizePitchSlideKey,
  type PitchPayload,
} from "@/public/pitch/pitchDeckTypes";
import { buildRebookOneVisitWinnersUrl } from "./repeatWinnersUrl";

describe("Tier 1: Buyer inquiries & expansion wave deep links", () => {
  it("parses door count strings and builds pre-scoped expansion wave URLs", () => {
    expect(parseInquiryExpansionCount("")).toBe(10);
    expect(parseInquiryExpansionCount("15-25 doors")).toBe(25);
    expect(parseInquiryExpansionCount("140")).toBe(100);

    const url = buildBuyerInquiryExpansionWaveUrl({
      retailer: "Sprouts Farmers Market",
      storesCount: "18 doors",
      market: "CA",
    });
    expect(url).toBe(
      "/account-map?retailer=Sprouts+Farmers+Market&state=CA&planWave=1&count=18&openSheet=1",
    );

    const parsed = parsePlanWaveParams(new URLSearchParams(url.split("?")[1]));
    expect(parsed).toEqual({ count: 18, openSheet: true });

    const stripped = stripPlanWaveSearchParams(
      new URLSearchParams(url.split("?")[1]),
    );
    expect(stripped.get("openSheet")).toBeNull();
    expect(stripped.get("planWave")).toBeNull();
    expect(stripped.get("retailer")).toBe("Sprouts Farmers Market");
  });
});

describe("Tier 1: Smart wave preset & OOS restock guardrail", () => {
  it("picks top-converting weekday/daypart window and matches winning catalog SKUs", () => {
    const rec = buildSmartShiftRecommendation(
      [
        {
          weekday: "Sat",
          daypart: "Midday",
          recaps: 8,
          sampled: 420,
          sold: 185,
          hours: 16,
          conversionPct: 44.0,
          unitsPerHour: 11.6,
        },
        {
          weekday: "Sun",
          daypart: "Midday",
          recaps: 6,
          sampled: 310,
          sold: 124,
          hours: 12,
          conversionPct: 40.0,
          unitsPerHour: 10.3,
        },
        {
          weekday: "Wed",
          daypart: "Evening",
          recaps: 4,
          sampled: 120,
          sold: 22,
          hours: 8,
          conversionPct: 18.3,
          unitsPerHour: 2.75,
        },
      ],
      [
        {
          productId: "42",
          productName: "Cactus Rose",
          quadrant: "workhorse_winner",
          conversionPct: 46.2,
        },
        {
          productId: "99",
          productName: "Lavender Cucumber",
          quadrant: "slow_mover",
          conversionPct: 14.0,
        },
      ],
      [
        { id: btoa("ProductType:42"), name: "Cactus Rose" },
        { id: btoa("ProductType:99"), name: "Lavender Cucumber" },
      ],
    );

    expect(rec).not.toBeNull();
    expect(rec?.weekdays).toEqual([6, 0]);
    expect(rec?.weekdaySummary).toBe("Sat/Sun");
    expect(rec?.startTime).toBe("11:00");
    expect(rec?.endTime).toBe("15:00");
    expect(rec?.topSkuNames).toEqual(["Cactus Rose"]);
    expect(rec?.summaryText).toContain("Sat/Sun 11:00 AM–3:00 PM");
    expect(rec?.summaryText).toContain("44% conversion");
  });

  it("flags low-stock selected doors and formats copyable distributor restock notes", () => {
    const warnings = findWaveLowStockWarnings(
      [
        {
          key: "s101",
          name: "Whole Foods Lamar",
          address: "525 N Lamar Blvd",
          market: "Austin, TX",
          state: "TX",
          position: { lat: 30.27, lng: -97.75 },
        },
      ],
      [
        {
          storeKey: "s101",
          storeName: "Whole Foods Lamar",
          stockoutRisk: "Only 4 cans left on shelf at demo close.",
          distributorName: "UNFI",
        },
      ],
      [],
    );
    expect(warnings).toHaveLength(1);
    const note = buildWaveRestockBrokerNote(warnings, "2026-12-12");
    expect(note).toContain("Whole Foods Lamar");
    expect(note).toContain("[UNFI]");
    expect(note).toContain("2026-12-12");
  });
});

describe("Tier 1: Merchandising & Promo Lift slide in /pitch/:token and .pptx export", () => {
  it("normalizes backend/frontend slideConfig keys and builds native OOXML slide", async () => {
    expect(normalizePitchSlideKey("merchandising_lift")).toBe("merchandising");
    expect(normalizePitchSlideKey("pos_halo")).toBe("halo");

    const payload: PitchPayload = {
      ok: true,
      title: "Aura Bora × Sprouts QBR",
      brandName: "Aura Bora",
      periodStart: "2026-10-01",
      periodEnd: "2026-12-01",
      kpis: {
        totalVisits: 24,
        storesActivated: 14,
        totalSamplesDistributed: 1320,
        repObservedUnits: 490,
      },
      slideConfig: {
        enabledSlides: [
          "kpis",
          "shelf_compliance",
          "merchandising_lift",
          "photos",
        ],
        slideOrder: [
          "kpis",
          "shelf_compliance",
          "merchandising_lift",
          "photos",
        ],
      },
      merchandisingLift: {
        available: true,
        auditedVisits: 18,
        aisleAvgUnits: 14.0,
        secondaryDisplayMultiplier: 1.68,
        placements: [
          {
            level: "cooler",
            label: "Cold Cooler",
            visits: 8,
            unitsSold: 188,
            avgUnitsPerDemo: 23.5,
            conversionPct: 48.2,
            liftVsAislePct: 67.9,
          },
        ],
        promoTag: {
          promoVisits: 9,
          regularVisits: 9,
          unitsMultiplier: 1.54,
          conversionDeltaPts: 14.2,
        },
        priceElasticity: {
          optimalTierLabel: "2/$5 Promo",
          promoVsPremiumMultiplier: 1.75,
          tiers: [],
        },
        beforeAfterPairs: [
          {
            storeName: "Sprouts #104",
            visitCount: 3,
            firstFacings: 2,
            latestFacings: 5,
            facingsDelta: 3,
            beforePhotoUrl: "https://cdn.example.com/before.jpg",
            afterPhotoUrl: "https://cdn.example.com/after.jpg",
            beforePhotoDate: "2026-10-04",
            afterPhotoDate: "2026-11-28",
          },
        ],
      },
    };

    const plan = buildPitchSlidePlan(payload);
    expect(plan.map((s) => s.id)).toEqual(["cover", "kpis", "merchandising"]);

    const { zip, slideCount } = await buildBuyerDeckPptxZip(payload, {
      fetchPhotos: false,
    });
    expect(slideCount).toBe(3);
    const merchXml = await zip.file("ppt/slides/slide3.xml")!.async("string");
    expect(merchXml).toContain("1.68x");
    expect(merchXml).toContain("Cold Cooler");
    expect(merchXml).toContain("Sprouts #104");
  });
});

describe("Tier 2 & Tier 3: 72h low-stock banner, store slider/signals & 1-visit winners URL", () => {
  it("renders 72h pre-shift low-stock guardrail and formats broker restock copy", () => {
    expect(formatShiftCountdown(14)).toBe("In 14h");
    const alert = {
      eventUuid: "ev-1",
      brandName: "Aura Bora",
      storeKey: "s88",
      store: "HEB Mueller",
      city: "Austin",
      state: "TX",
      localDate: "2026-12-10",
      hoursUntilStart: 36,
      riskSource: "oos_shelf",
      riskDetail: "Latest shelf photo (2026-12-06) showed product off shelf.",
      distributorName: "KeHE",
    };
    expect(buildSingleShiftBrokerNote(alert)).toContain("HEB Mueller");
    expect(buildBatchLowStockBrokerNote([alert, { ...alert, eventUuid: "ev-2", store: "HEB SoCo" }])).toContain(
      "HEB SoCo",
    );

    const html = renderToStaticMarkup(
      <LowStockGuardrailBanner alerts={[alert]} />,
    );
    expect(html).toContain("Confirm distributor drop before shift");
    expect(html).toContain("HEB Mueller");
    expect(html).toContain("Copy broker note");
  });

  it("renders BeforeAfterPhotoSlider, StoreFieldSignalsStrip, and 1-visit winners URL", () => {
    const sliderHtml = renderToStaticMarkup(
      <BeforeAfterPhotoSlider
        beforeUrl="https://cdn.example.com/v1.jpg"
        afterUrl="https://cdn.example.com/v2.jpg"
        beforeDate="2026-10-01"
        afterDate="2026-11-20"
        storeName="Sprouts Venice"
        firstFacings={2}
        latestFacings={5}
        facingsDelta={3}
        visitCount={3}
      />,
    );
    expect(sliderHtml).toContain("Facings 2 → 5 (+3)");

    const sigHtml = renderToStaticMarkup(
      <StoreFieldSignalsStrip
        signals={{
          hasSignals: true,
          managerContact: "Grocery Manager Mike",
          managerNote: "Offered endcap for January reset.",
          reorderDetail: "Requested 6 cases via UNFI.",
          stockoutDetail: "Low on Mango Chili.",
        }}
      />,
    );
    expect(sigHtml).toContain("Grocery Manager Mike");
    expect(sigHtml).toContain("Requested 6 cases via UNFI.");

    const rebookUrl = buildRebookOneVisitWinnersUrl([
      { storeKey: "s501", storeName: "Whole Foods Domain" },
      { storeKey: "s502", storeName: "Sprouts South Lamar" },
    ]);
    expect(rebookUrl).toBe(
      "/account-map?wave=1&waveStores=s501%2Cs502&waveNames=Whole+Foods+Domain%7CSprouts+South+Lamar",
    );
  });
});

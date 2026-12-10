import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { buildPitchSlidePlan, type PitchPayload } from "@/public/pitch/pitchDeckTypes";
import { buildBuyerDeckPptxZip } from "@/public/pitch/buyerDeckPptx";
import { normalizePhotoAlbumPayload } from "@/public/photos/publicPhotoAlbumHelpers";
import { AiInsightCard } from "@/components/ai-insights/AiInsightCard";
import QuarterSummaryCards from "@/components/pages/dashboard-retail/QuarterSummaryCards";
import VerticalPerformanceInsights from "@/components/pages/dashboard-retail/VerticalPerformanceInsights";
import {
  buildDistributorShelfFixCsv,
  buildDistributorShelfFixRows,
  formatDistributorShelfFixDigest,
} from "@/components/pages/reports/shelfFixPackHelpers";
import {
  computeRunwayBarMeta,
  format3plRestockBrief,
} from "@/components/pages/inventory/sampleStockRunwayHelpers";
import type { ShelfStoreLike } from "@/components/pages/reports/shelfVoiceHelpers";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 2 all 7 Spark upgrades", () => {
  it("1. surfaces shelf-concept slide conditionally in Pitch decks and native PPTX", async () => {
    const basePayload: PitchPayload = {
      ok: true,
      title: "Meadowlark Q4 Buyer Review",
      brand: {
        name: "Meadowlark",
        primary: "#2B4C08",
      },
      kpis: {
        visits: 24,
        stores: 12,
        samplesDistributed: 1420,
        repObservedUnits: 412,
        conversionRatePct: 29,
      },
    };

    const planWithout = buildPitchSlidePlan(basePayload);
    expect(planWithout.some((s) => s.id === "shelf-concept")).toBe(false);

    const withConcept: PitchPayload = {
      ...basePayload,
      brand: {
        ...basePayload.brand,
        shelfConceptImageUrl: "https://cdn.example/meadowlark-shelf-concept.jpg",
        shelfConceptFormat: "Natural grocer chilled cold box",
        shelfConceptNote: "4 eye-level facings across top cooler shelf",
      },
    };
    const planWith = buildPitchSlidePlan(withConcept);
    expect(planWith.some((s) => s.id === "shelf-concept")).toBe(true);

    const { zip, slideCount } = await buildBuyerDeckPptxZip(withConcept, {
      fetchPhotos: false,
    });
    expect(slideCount).toBe(planWith.length);
    const shelfSlideIdx = planWith.findIndex((s) => s.id === "shelf-concept");
    const slideXml = await zip
      .file(`ppt/slides/slide${shelfSlideIdx + 1}.xml`)
      ?.async("string");
    expect(slideXml).toContain("FIXTURE CONCEPT");
    expect(slideXml).toContain("Natural grocer chilled cold box");

    const publicPitchSrc = readSrc("src/public/pitch/PublicPitch.tsx");
    expect(publicPitchSrc).toContain("public-pitch-shelf-concept-plate");
    expect(publicPitchSrc).toContain("public-pitch-readout-shelf-concept");
    expect(publicPitchSrc).not.toContain("borderLeft");

    const pptxSrc = readSrc("src/public/pitch/buyerDeckPptx.ts");
    expect(pptxSrc).toContain('descriptor.id === "shelf-concept"');
    expect(pptxSrc).toContain("PROPOSED SHELF & COLD-BOX PLACEMENT");
  });

  it("2. upgrades PublicPhotoAlbum payload parsing + editorial parity + PhotoWall Share Album", () => {
    const liveShape = normalizePhotoAlbumPayload({
      ok: true,
      brand: {
        name: "Meadowlark Botanicals",
        logoUrl: "https://cdn.example/logo.png",
      },
      title: "Whole Foods Austin Proof",
      note: "Endcap and chilled cold-box placements from Q4.",
      photos: [
        {
          id: "p1",
          url: "https://cdn.example/p1.jpg",
          store: "Whole Foods Lamar",
          market: "Austin",
          category: "Shelf",
          eventDate: "2026-11-18",
        },
      ],
    });
    expect(liveShape.brandName).toBe("Meadowlark Botanicals");
    expect(liveShape.brandLogoUrl).toBe("https://cdn.example/logo.png");
    expect(liveShape.subtitle).toContain("Endcap");
    expect(liveShape.photoCount).toBe(1);

    const legacyShape = normalizePhotoAlbumPayload({
      brandName: "Legacy Brand",
      title: "Legacy Album",
      subtitle: "Legacy note",
      photoCount: 2,
      photos: [
        { id: "a", url: "https://cdn.example/a.jpg" },
        { id: "b", url: "https://cdn.example/b.jpg" },
      ],
    });
    expect(legacyShape.brandName).toBe("Legacy Brand");
    expect(legacyShape.subtitle).toBe("Legacy note");
    expect(legacyShape.photoCount).toBe(2);

    const albumSrc = readSrc("src/public/photos/PublicPhotoAlbum.tsx");
    expect(albumSrc).toContain("<RecapDocument");
    expect(albumSrc).toContain("editorial-serif");
    expect(albumSrc).toContain("editorial-photo-frame");
    expect(albumSrc).toContain("PublicDeadLink");
    expect(albumSrc).toContain("Photos .zip");

    const programSrc = readSrc("src/public/program/PublicProgram.tsx");
    expect(programSrc).toContain("editorial-serif");
    expect(programSrc).toContain("editorial-photo-frame");
    expect(programSrc).toContain("skeleton-block");

    const invoiceSrc = readSrc("src/public/billing/PublicInvoice.tsx");
    expect(invoiceSrc).toContain("editorial-serif");
    expect(invoiceSrc).toContain("RecapDocument");
    expect(invoiceSrc).not.toContain("#0a0d09");
    expect(invoiceSrc).not.toContain("rgba(255,255,255");

    const photoWallSrc = readSrc("src/pilot/PhotoWallPage.tsx");
    expect(photoWallSrc).toContain("photo-wall-share-album-btn");
    expect(photoWallSrc).toContain("CreatePhotoAlbumShareLinkMutation");
  });

  it("3. replaces Wave 2 candy cards and colored left-stripes with hairline ledgers", () => {
    const cardHtml = renderToStaticMarkup(
      <AiInsightCard
        insight={{
          id: "i-1",
          title: "Strong cold-box velocity in Austin",
          description: "Shoppers preferred chilled 12oz single cans over ambient display.",
          priority: "High",
          category: "Customer Feedback",
          iconLucide: "MessageSquare",
        }}
      />,
    );
    expect(cardHtml).toContain("Strong cold-box velocity in Austin");
    expect(cardHtml).not.toContain("AI generated insight");
    expect(cardHtml).not.toContain("border-l-8");

    const quarterHtml = renderToStaticMarkup(
      <QuarterSummaryCards
        data={[
          {
            quarter: "Q4",
            months: "Oct–Dec",
            consumers: 2400,
            purchases: 768,
            conversion: 32,
            color: "bg-orange-50",
            border: "border-orange-300",
          },
        ]}
      />,
    );
    expect(quarterHtml).toContain("32%");
    expect(quarterHtml).toContain("2,400");
    expect(quarterHtml).not.toContain("bg-orange-50");

    const verticalHtml = renderToStaticMarkup(
      <VerticalPerformanceInsights
        insightsData={{
          topConvertingMarket: { marketName: "Austin", conversionRate: 34 },
          highestWillingnessToBuy: { marketName: "Denver", willingCount: 410 },
        }}
      />,
    );
    expect(verticalHtml).toContain("Austin");
    expect(verticalHtml).toContain("34% conversion rate");
    expect(verticalHtml).not.toContain("from-orange-400");

    expect(readSrc("src/components/ai-insights/AiInsightCard.tsx")).not.toContain("border-l-8");
    expect(readSrc("src/components/ai-insights/AiInsightsSection.tsx")).not.toContain("AI-powered");
    expect(readSrc("src/components/pages/dashboard-retail/VerticalPerformanceInsights.tsx")).not.toContain("from-purple-400");
    expect(readSrc("src/components/insights/ExecutiveInsightsStrip.tsx")).not.toContain(
      "2px solid var(--spark-orange)",
    );
  });

  it("4. supports docked split-pane Quick Inspect on /recaps/list", () => {
    const sheetSrc = readSrc("src/recap/RecapQuickPeekSheet.tsx");
    expect(sheetSrc).toContain('mode?: "sheet" | "docked"');
    expect(sheetSrc).toContain('data-testid="recap-docked-inspector"');

    const listSrc = readSrc("src/recap/SparkRecapsList.tsx");
    expect(listSrc).toContain('data-testid="recaps-split-inspect-toggle"');
    expect(listSrc).toContain('mode="docked"');
  });

  it("5. generates Distributor / Broker Shelf Fix digests and flagged CSV rows", () => {
    const stores: ShelfStoreLike[] = [
      {
        storeKey: "s1",
        storeName: "Whole Foods Lamar",
        market: "Austin",
        stateCode: "TX",
        visitCount: 3,
        latestDate: "2026-12-01",
        latestRecapUuid: "r1",
        latestStatus: "not_found",
        onShelfVisits: 1,
        notFoundVisits: 2,
        osaRatePct: 33,
        missingTagVisits: 1,
        oosGapVisits: 1,
        latestFacings: 1,
        avgFacings: 2,
        latestPrice: "4.99",
        priceDriftPct: 25,
        stockoutSignal: "Empty middle shelf",
        competitorPromo: "",
        hasBeforeAfter: false,
      },
      {
        storeKey: "s2",
        storeName: "Central Market North",
        market: "Austin",
        stateCode: "TX",
        visitCount: 2,
        latestDate: "2026-12-02",
        latestRecapUuid: "r2",
        latestStatus: "on_shelf",
        onShelfVisits: 2,
        notFoundVisits: 0,
        osaRatePct: 100,
        missingTagVisits: 0,
        oosGapVisits: 0,
        latestFacings: 5,
        avgFacings: 5,
        latestPrice: "3.99",
        priceDriftPct: 0,
        stockoutSignal: "",
        competitorPromo: "",
        hasBeforeAfter: false,
      },
    ];

    const flagged = buildDistributorShelfFixRows(stores, 3.99);
    expect(flagged).toHaveLength(1);
    expect(flagged[0].store.storeName).toBe("Whole Foods Lamar");
    expect(flagged[0].issues).toContain("OOS / not found");
    expect(flagged[0].issues).toContain("Missing price tag");
    expect(flagged[0].issues).toContain("Low facings (1)");

    const digest = formatDistributorShelfFixDigest({
      brandName: "Meadowlark",
      startDate: "2026-11-01",
      endDate: "2026-12-01",
      targetMsrp: 3.99,
      rows: flagged,
    });
    expect(digest).toContain("Distributor / Broker Shelf Fix Pack");
    expect(digest).toContain("Whole Foods Lamar");
    expect(digest).toContain("Austin (1 door)");

    const csv = buildDistributorShelfFixCsv(flagged, 3.99);
    expect(csv.rows).toHaveLength(1);
    expect(csv.headers).toContain("Target MSRP ($)");

    const shelfVoiceSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfVoiceSrc).toContain('data-testid="shelf-copy-fix-digest-btn"');
    expect(shelfVoiceSrc).toContain('data-testid="shelf-export-flagged-csv-btn"');
  });

  it("6. computes visual supply runway bars and 3PL restock briefs on /sample-stock", () => {
    const urgent = computeRunwayBarMeta(1.5, true);
    expect(urgent.tone).toBe("urgent");
    expect(urgent.pct).toBeGreaterThan(0);

    const watch = computeRunwayBarMeta(3, false);
    expect(watch.tone).toBe("watch");

    const healthy = computeRunwayBarMeta(6, false);
    expect(healthy.tone).toBe("healthy");
    expect(healthy.pct).toBe(75);

    const brief = format3plRestockBrief({
      brandName: "Meadowlark",
      items: [
        {
          market: "Austin",
          skuLabel: "Yuzu Ginger 12oz",
          quantityOnHand: 4,
          unitType: "cases",
          lowStockThreshold: 10,
          isLowStock: true,
          upcomingDemosInMarket: 12,
          estimatedCasesNeeded: 14,
          estimatedWeeksOfSupply: 1.5,
          projectedRunoutDate: "2026-12-20",
        },
        {
          market: "Denver",
          skuLabel: "Blood Orange 12oz",
          quantityOnHand: 30,
          unitType: "cases",
          lowStockThreshold: 8,
          isLowStock: false,
          upcomingDemosInMarket: 4,
          estimatedCasesNeeded: 6,
          estimatedWeeksOfSupply: 9,
          projectedRunoutDate: null,
        },
      ],
    });
    expect(brief).toContain("3PL Sample Stock Restock Brief");
    expect(brief).toContain("Austin — Yuzu Ginger 12oz");
    expect(brief).toContain("Ship +10 cases");
    expect(brief).not.toContain("Denver");

    const sampleStockSrc = readSrc(
      "src/components/pages/inventory/ClientSampleStockPage.tsx",
    );
    expect(sampleStockSrc).toContain('data-testid="supply-runway-bar"');
    expect(sampleStockSrc).toContain('data-testid="copy-3pl-restock-brief-btn"');
    expect(sampleStockSrc).toContain("Request Restock");
  });

  it("7. lazy-loads secondary modals & sheets on hot routes", () => {
    expect(readSrc("src/plans/PlanDetail.tsx")).toContain(
      'lazy(() => import("@/shared/SparkConfirm"))',
    );
    expect(readSrc("src/components/pages/inbox/SparkInbox.tsx")).toContain(
      'import("@/requests/RequestQuickPeekSheet")',
    );
    const approvalsSrc = readSrc(
      "src/components/pages/approvals/SparkApprovals.tsx",
    );
    expect(approvalsSrc).toContain('lazy(() => import("@/shared/SparkConfirm"))');
    expect(approvalsSrc).toContain('lazy(() => import("@/shared/SparkOverlay"))');
    expect(approvalsSrc).toContain('import("@/requests/RequestQuickPeekSheet")');
    expect(approvalsSrc).toContain('lazy(() => import("./ApprovalStoreTriagePane"))');

    const recapCustomSrc = readSrc("src/recap/RecapCustomView.tsx");
    expect(recapCustomSrc).toContain('lazy(() => import("@/shared/SparkConfirm"))');
    expect(recapCustomSrc).toContain('lazy(() => import("@/shared/SparkOverlay"))');
  });
});

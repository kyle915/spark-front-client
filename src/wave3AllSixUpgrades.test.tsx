import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { formatSkuLineReviewBrief } from "@/components/pages/reports/skuScorecardHelpers";
import {
  derivePrimaryPosRetailer,
  formatPosVelocityBrief,
} from "@/pilot/retailerPosBriefHelpers";
import WalkupQuickInspectPane, {
  type WalkupInspectRow,
} from "@/components/pages/walkups/WalkupQuickInspectPane";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 3 All-Six Spark Upgrades", () => {
  it("Upgrade #1: wires shelf-concept into BuyerProofPackSheet customizer + SKU-focused deck handoff and line-review brief", () => {
    const packSheet = read("src/components/pages/reports/BuyerProofPackSheet.tsx");
    const storeSrc = read("src/store/buyerPackStore.ts");
    const layoutSrc = read("src/layout/Layout.tsx");
    const skuPageSrc = read("src/components/pages/reports/SkuScorecardPage.tsx");

    expect(storeSrc).toContain("skuFocus?: string[]");
    expect(layoutSrc).toContain("initialSkuFocus={target?.skuFocus}");

    expect(packSheet).toContain(
      '{ id: "shelf-concept", label: "Proposed Shelf & Cold-Box Concept" }',
    );
    expect(packSheet).toContain("initialSkuFocus?: readonly string[]");
    expect(packSheet).toContain("fetchBrandKitStudioStatus");
    expect(packSheet).toContain('data-testid="buyer-pack-shelf-concept-status"');
    expect(packSheet).toContain('data-testid="buyer-pack-shelf-concept-empty"');
    expect(packSheet).toContain("Studio concept ready");

    expect(skuPageSrc).toContain('data-testid="sku-copy-line-review-brief-btn"');
    expect(skuPageSrc).toContain('data-testid="sku-build-focused-deck-btn"');

    expect(
      formatSkuLineReviewBrief([], {
        brandName: "Meadowlark",
        rangeLabel: "Last 90 days",
        startDate: "2026-09-10",
        endDate: "2026-12-10",
      }),
    ).toBe("");

    const brief = formatSkuLineReviewBrief(
      [
        {
          productId: "p1",
          productName: "Yuzu Ginger Tonic",
          category: "Sparkling",
          demosCount: 18,
          samplesCount: 1420,
          unitsSold: 414,
          unitsPerDemo: 23,
          conversionPct: 29.2,
          firstTimePct: 76,
          themesSource: "ai",
          topRetailers: [
            {
              retailerName: "Whole Foods Market",
              demosCount: 8,
              samplesCount: 640,
              unitsSold: 210,
              unitsPerDemo: 26.3,
            },
          ],
          feedbackThemes: [
            {
              category: "flavor",
              label: "Bright citrus finish",
              sentiment: "positive",
              mentionCount: 44,
            },
          ],
          sampleQuotes: [],
        },
      ],
      {
        brandName: "Meadowlark",
        rangeLabel: "Last 90 days",
        startDate: "2026-09-10",
        endDate: "2026-12-10",
        territoryLabel: "TX",
      },
    );

    expect(brief).toContain("Meadowlark — SKU Line-Review Brief");
    expect(brief).toContain("TX");
    expect(brief).toContain("Yuzu Ginger Tonic (Sparkling)");
    expect(brief).toContain("23.0 u/demo");
    expect(brief).toContain("29.2% conv");
    expect(brief).toContain("Whole Foods Market");
    expect(brief).toContain("Bright citrus finish");
  });

  it("Upgrade #2: adds Copy Dossier & Book Repeat Demo quick actions to StoreSheet while preserving full-page link and zero Sparkles", () => {
    const storeSheet = read("src/components/store/StoreSheet.tsx");
    const storeProfile = read("src/components/pages/store/SparkStoreProfile.tsx");

    expect(storeProfile).toContain("onResolvedStoreMeta?: (meta: ResolvedStoreMeta) => void");
    expect(storeSheet).toContain("onResolvedStoreMeta={setResolvedMeta}");
    expect(storeSheet).toContain('data-testid="store-sheet-copy-dossier-btn"');
    expect(storeSheet).toContain('data-testid="store-sheet-book-repeat-btn"');
    expect(storeSheet).toContain("storeDossierPublicUrl");
    expect(storeSheet).toContain("buildRepeatDemoHref");
    expect(storeSheet).toContain("Open full page");
    expect(storeSheet).toContain("ArrowUpRight");
    expect(storeSheet).not.toContain("Sparkles");
  });

  it("Upgrade #3: upgrades WorkspaceSharePublicPage, FormWizard, ProductSelector, and IndependentContractorAgreement to editorial hairline parity", () => {
    const sharePage = read("src/pilot/WorkspaceSharePublicPage.tsx");
    const wizard = read("src/public/form/components/FormWizard.tsx");
    const selector = read("src/public/form/components/ProductSelector.tsx");
    const agreement = read("src/utils/IndependentContractorAgreement.tsx");

    expect(sharePage).toContain("RecapDocument");
    expect(sharePage).toContain("PublicDeadLink");
    expect(sharePage).toContain("skeleton-block");
    expect(sharePage).toContain("editorial-serif");
    expect(sharePage).toContain("formatEventDate");
    expect(sharePage).toContain("PublicShareHeader");
    expect(read("src/public/shared/PublicShareHeader.tsx")).toContain("Print / Save PDF");
    expect(read("src/public/shared/PublicShareHeader.tsx")).toContain("Copy link");
    expect(sharePage).not.toContain("#faf7f1");
    expect(sharePage).not.toContain("#ecfdf5");

    expect(wizard).toContain("spark-card");
    expect(wizard).not.toContain("shadow-xl");
    expect(wizard).not.toContain("scale-110");

    expect(selector).toContain("products.length > 8");
    expect(selector).toContain("line-clamp-2");
    expect(selector).not.toContain("hover:shadow-xl");
    expect(selector).not.toContain("hover:scale-110");
    expect(selector).not.toContain("backdrop-blur");

    expect(agreement).toContain("editorial-serif");
    expect(agreement).not.toContain("bg-linear-to-br from-primary/10");
    expect(agreement).not.toContain("badge-primary");
    expect(agreement).not.toContain("bg-info/10");
    expect(agreement).not.toContain("backdrop-blur");
  });

  it("Upgrade #4: renders WalkupQuickInspectPane for pending & approved rows and wires split toggle + lazy SparkConfirm in SparkWalkups", () => {
    const baseRow: WalkupInspectRow = {
      ambassadorEventUuid: "ae-1",
      eventUuid: "ev-1",
      eventName: "Whole Foods South Congress Demo",
      brandName: "Meadowlark",
      ambassadorName: "Jordan Rivera",
      ambassadorEmail: "jordan@example.com",
      ambassadorPhone: "512-555-0199",
      isNewAccount: true,
      isApproved: false,
      clockInAt: "2026-12-10T17:00:00Z",
      clockOutAt: "2026-12-10T21:00:00Z",
      distanceFromVenueMi: 0.14,
      hasRecap: true,
      recapUuid: "rec-1",
      recapKind: "CUSTOM",
    };

    const pendingHtml = renderToStaticMarkup(
      <MemoryRouter>
        <WalkupQuickInspectPane
          row={baseRow}
          index={0}
          total={4}
          busy={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
          onConfirmAndNext={vi.fn()}
          onReject={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(pendingHtml).toContain('data-testid="walkup-docked-inspector"');
    expect(pendingHtml).toContain("Jordan Rivera");
    expect(pendingHtml).toContain("Confirm &amp; Next");
    expect(pendingHtml).toContain("Reject");
    expect(pendingHtml).toContain("0.14 mi");
    expect(pendingHtml).toContain("j / k step");

    const approvedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <WalkupQuickInspectPane
          row={{ ...baseRow, isApproved: true }}
          index={1}
          total={4}
          busy={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
          onConfirmAndNext={vi.fn()}
          onReject={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(approvedHtml).toContain("Auto-approved");
    expect(approvedHtml).not.toContain("Confirm &amp; Next");
    expect(approvedHtml).toContain("Reject");

    const walkupsSrc = read("src/components/pages/walkups/SparkWalkups.tsx");
    expect(walkupsSrc).toContain('lazy(() => import("@/shared/SparkConfirm"))');
    expect(walkupsSrc).not.toContain('import SparkConfirm from "@/shared/SparkConfirm"');
    expect(walkupsSrc).toContain('data-testid="walkups-split-inspect-toggle"');
    expect(walkupsSrc).toContain("<WalkupQuickInspectPane");
  });

  it("Upgrade #5: formats POS velocity & halo brief, derives primary retailer banner, and wires Buyer Deck handoff on RetailerPosPage", () => {
    const posInput = {
      matchedStoreSkuWeeks: 42,
      eligibleStoreSkuWeeks: 50,
      coverageRatio: 0.84,
      repObservedUnits: 610,
      registerUnits: 920,
      crewPurchasedUnits: 32,
      adjustedRegisterUnits: 888,
      incrementalLiftUnits: 245,
      incrementalContribution: 1180.5,
      roi: 2.8,
      halo: {
        available: true,
        matchedStores: 14,
        baselineAvgUnits: 18,
        demoWeekLiftPct: 64,
        postDemoHaloPct: 29,
      },
      imports: [{ retailerBanner: "H-E-B", isActiveVersion: true }],
      storeWeeks: [
        {
          storeLabel: "H-E-B #412 — South Congress",
          weekStart: "2026-12-01",
          demoCount: 2,
          adjustedRegisterUnits: 144,
          incrementalLiftUnits: 48,
          roi: 3.1,
        },
      ],
    };

    expect(derivePrimaryPosRetailer(posInput, [])).toBe("H-E-B");
    expect(derivePrimaryPosRetailer(posInput, ["Whole Foods"])).toBe("Whole Foods");

    const brief = formatPosVelocityBrief(posInput, {
      brandName: "Meadowlark",
      periodStart: "2026-10-01",
      periodEnd: "2026-12-10",
      territoryLabel: "Texas",
    });

    expect(brief).toContain("Meadowlark — Retailer POS Velocity & Halo Brief");
    expect(brief).toContain("42/50");
    expect(brief).toContain("Adjusted POS: 888 units");
    expect(brief).toContain("Verified ROI: 2.8x");
    expect(brief).toContain("Demo week: +64%");
    expect(brief).toContain("Weeks +1–+4 halo: +29%");
    expect(brief).toContain("H-E-B #412 — South Congress");

    const posSrc = read("src/pilot/RetailerPosPage.tsx");
    expect(posSrc).toContain('data-testid="pos-copy-velocity-brief-btn"');
    expect(posSrc).toContain('data-testid="pos-open-buyer-deck-btn"');
    expect(posSrc).toContain("openStoreSheet");
  });

  it("Upgrade #6: defers react-chartjs-2 and sparkChartRegister via LazyBarCanvas / LazyLineCanvas across all 5 chart routes", () => {
    const routes = [
      "src/components/pages/store/SparkStoreProfile.tsx",
      "src/components/pages/reports/ClientRebatesPage.tsx",
      "src/components/pages/reports/ShelfVoicePage.tsx",
      "src/pilot/RetailerPosPage.tsx",
      "src/pilot/RoiPacingPage.tsx",
    ];

    for (const rel of routes) {
      const src = read(rel);
      expect(src, `${rel} must not eagerly import react-chartjs-2`).not.toContain(
        'from "react-chartjs-2"',
      );
      expect(src, `${rel} must not eagerly import sparkChartRegister`).not.toContain(
        'import "@/lib/sparkChartRegister"',
      );
      expect(src, `${rel} should use LazyBarCanvas`).toContain("LazyBarCanvas");
    }

    expect(read("src/components/pages/reports/ShelfVoicePage.tsx")).toContain(
      "LazyLineCanvas",
    );
    expect(read("src/components/charts/LazyBarCanvas.tsx")).toContain(
      'import "@/lib/sparkChartRegister"',
    );
    expect(read("src/components/charts/LazyLineCanvas.tsx")).toContain(
      'import "@/lib/sparkChartRegister"',
    );
  });
});

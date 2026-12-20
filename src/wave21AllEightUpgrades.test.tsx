import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import AiMarkdown from "./components/ai/AiMarkdown";
import IdentifyStep from "./components/pages/checkin/IdentifyStep";
import { checkinSteps } from "./components/pages/checkin/checkinSteps";
import {
  clearPastRecapIntent,
  writePastRecapIntent,
} from "./components/pages/checkin/leftoverCheckin";
import {
  buildHeadToHeadBriefText,
  computeCohortHeadToHead,
} from "./components/pages/reports/CohortAndRepeatSection";
import {
  buildPlanWaveHref,
  extractPlanMarketStateCodes,
} from "./plans/PlanDetail";
import { buildRepeatDemoHref } from "./recap/repeatDemoUrl";

const readSrc = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("Wave 21 — All 8 Platform & Workflow Upgrades", () => {
  it("1. fixes walk-up wrong-store hijacks and past-day recap Step-1 date-first UX", () => {
    const code = "W21-TEST";
    writePastRecapIntent(code);
    try {
      const html = renderToStaticMarkup(
        <IdentifyStep
          code={code}
          accent="#C4D82E"
          storeKey={`spark.checkin.${code}`}
          onDone={() => {}}
          needsEventDetails
          storeNameRequiredByDefault
        />,
      );
      const datePos = html.indexOf("Date of this recap");
      const firstNamePos = html.indexOf("checkin-first-name");
      expect(datePos).toBeGreaterThan(-1);
      expect(firstNamePos).toBeGreaterThan(-1);
      expect(datePos).toBeLessThan(firstNamePos);
      expect(html).toContain("Yesterday");
      expect(html).toContain("Last Saturday");
    } finally {
      clearPastRecapIntent(code);
    }

    const identifySrc = readSrc("components/pages/checkin/IdentifyStep.tsx");
    expect(identifySrc).toContain('data-testid="checkin-open-shift-different-store"');
    expect(identifySrc).toContain("forceNewStore: true");
    expect(identifySrc).toContain('data-testid="checkin-nearby-gps-chip"');
    expect(identifySrc).toContain("isPastOrNoClock");

    const sparkCheckinSrc = readSrc("components/pages/checkin/SparkCheckin.tsx");
    expect(sparkCheckinSrc).toContain("onPastRecapModeChange");
    expect(sparkCheckinSrc).toContain("storeFixInitialOpen");

    const steps = checkinSteps({
      identified: false,
      clockState: null,
      hasRecap: false,
      recapOnly: true,
    });
    expect(steps.map((s) => s.label)).toEqual(["Your info", "Recap"]);
  });

  it("2. closes the booking intelligence loop on /requests/create (?skus= prefill, door/stock rail, skeleton)", () => {
    const authHref = buildRepeatDemoHref({
      isAuthenticated: true,
      storeName: "Circle K Chandler",
      address: "3033 N Dobson Rd, Chandler, AZ 85224",
      state: "AZ",
      skuNames: ["Arctic Berry", "Mango Frost"],
      productIds: ["prod-1"],
      sourceLabel: "recap",
    });
    expect(authHref).toContain("/requests/create?");
    expect(authHref).toContain("skus=Arctic+Berry%2CMango+Frost");
    expect(authHref).toContain("productIds=prod-1");

    const reqSrc = readSrc("requests/SparkRequestCreate.tsx");
    expect(reqSrc).toContain('searchParams.get("skus")');
    expect(reqSrc).toContain('data-testid="request-create-door-stock-context"');
    expect(reqSrc).toContain("AccountMapStoreSignalsQuery");
    expect(reqSrc).toContain("InventoryWorkspaceQuery");
    expect(reqSrc).toContain('aria-busy="true"');
    expect(reqSrc).toContain("spark-skeleton skeleton-block");
  });

  it("3. upgrades Activation Plans with grounded AI readout, CSV/Brief exports & 1-click scoped Wave URLs", () => {
    expect(extractPlanMarketStateCodes(["Phoenix, AZ", "Austin, TX", "AZ"])).toEqual([
      "AZ",
      "TX",
    ]);
    const href = buildPlanWaveHref({
      planUuid: "plan-uuid-21",
      remainingCount: 6,
      focusRetailers: ["Whole Foods", "Sprouts"],
      markets: ["Phoenix, AZ", "Denver, CO"],
    });
    expect(href).toContain("/account-map?");
    expect(href).toContain("planId=plan-uuid-21");
    expect(href).toContain("waveCount=6");
    expect(href).toContain("openSheet=1");
    expect(href).toContain("retailers=Whole%20Foods%2CSprouts");
    expect(href).toContain("states=AZ%2CCO");

    const detailSrc = readSrc("plans/PlanDetail.tsx");
    expect(detailSrc).toContain('data-testid="plan-pacing-schedule-wave-btn"');
    const resultsSrc = readSrc("plans/PlanResultsTab.tsx");
    expect(resultsSrc).toContain("ActivationPlanAiBriefQuery");
    expect(resultsSrc).toContain('data-testid="plan-ai-readout-card"');
    expect(resultsSrc).toContain("computeMicroBarPct");
    expect(resultsSrc).not.toContain("Sparkles");
  });

  it("4. upgrades Field Sampling, P&L & Campaign Cost to synced periods, territory filters, sorting & CSV", () => {
    const fieldSrc = readSrc(
      "components/pages/field-sampling-report/SparkFieldSamplingReport.tsx",
    );
    expect(fieldSrc).toContain("useReportingPeriodStore");
    expect(fieldSrc).toContain("territoryFilterArgs");
    expect(fieldSrc).toContain("FusedKpiHeaderBand");
    expect(fieldSrc).toContain("aria-pressed");
    expect(fieldSrc).toContain("computeMicroBarPct");

    const pnlSrc = readSrc("components/pages/pnl/SparkPnl.tsx");
    expect(pnlSrc).toContain("useReportingPeriodStore");
    expect(pnlSrc).toContain("computeMicroBarPct");
    expect(pnlSrc).toContain("spark-sticky-thead");

    const costSrc = readSrc("components/pages/staffing/SparkCampaignCost.tsx");
    expect(costSrc).toContain("useReportingPeriodStore");
    expect(costSrc).toContain("campaign-cost-export-csv-btn");
    expect(costSrc).toContain("Low sample");
    expect(costSrc).toContain("aria-sort");
  });

  it("5. adds Head-to-Head Banner/Market Compare mode & role-safe Pre-Share readiness guardrails", () => {
    const rowA = {
      cohortKey: "whole-foods",
      label: "Whole Foods",
      visits: 18,
      uniqueStores: 10,
      consumers: 1800,
      consumersSampled: 1800,
      unitsSold: 630,
      conversionPct: 35.0,
      osaRatePct: 94.0,
      avgShelfPrice: 4.99,
      posLiftPct: 24.5,
      costPerUnit: 2.15,
    };
    const rowB = {
      cohortKey: "sprouts",
      label: "Sprouts",
      visits: 12,
      uniqueStores: 8,
      consumers: 1080,
      consumersSampled: 1080,
      unitsSold: 324,
      conversionPct: 30.0,
      osaRatePct: 88.0,
      avgShelfPrice: 4.79,
      posLiftPct: 16.0,
      costPerUnit: 2.65,
    };
    const comparison = computeCohortHeadToHead(rowA, rowB);
    expect(comparison.metrics.length).toBeGreaterThanOrEqual(7);
    const brief = buildHeadToHeadBriefText(rowA, rowB, "retailer", "Last 30d");
    expect(brief).toContain("Whole Foods");
    expect(brief).toContain("Sprouts");
    expect(brief).toContain("35%");
    expect(brief).toContain("+5.0 pts");

    const reportsSrc = readSrc("components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain('data-testid="pre-share-readiness-guardrail"');
    const proofSrc = readSrc("components/pages/reports/BuyerProofPackSheet.tsx");
    expect(proofSrc).toContain('data-testid="pre-share-readiness-guardrail"');
    expect(proofSrc).toMatch(/import\(\s*["']@\/public\/pitch\/buyerDeckPptx["']\s*\)/);
    expect(proofSrc).not.toMatch(/^import\s+.*buyerDeckPptx/m);
  });

  it("6. makes Public Pitch Decks interactive and removes CampaignReportView false cross-market fallbacks", () => {
    const pitchSrc = readSrc("public/pitch/PublicPitch.tsx");
    expect(pitchSrc).toContain('data-testid="public-pitch-buyer-qa"');
    expect(pitchSrc).toContain('data-testid="public-pitch-mobile-slide-bar"');
    expect(pitchSrc).toContain("computeMicroBarPct");

    const campaignSrc = readSrc("reports/CampaignReportView.tsx");
    expect(campaignSrc).toContain('data-testid="campaign-report-empty-market-filter"');
    expect(campaignSrc).toContain("Show all markets");

    const publicReportSrc = readSrc("public/reports/PublicCampaignReport.tsx");
    const exportMenuSrc = readSrc("public/shared/PublicExportMenu.tsx");
    expect(publicReportSrc).toContain("IntersectionObserver");
    expect(publicReportSrc).toContain('menuTestId="public-report-mobile-export-menu"');
    expect(exportMenuSrc).toContain("data-testid={menuTestId}");

    const publicRecapSrc = readSrc("public/recaps/PublicRecap.tsx");
    expect(publicRecapSrc).toContain("extractTopRecapSkuNames");
    expect(publicRecapSrc).toContain('data-testid="public-recap-repeat-hint"');
  });

  it("7. polishes Master Tracker, Sample Stock & Billing navigation, skeletons, and bars", () => {
    const trackerSrc = readSrc("requests/MasterTracker.tsx");
    expect(trackerSrc).toContain('data-testid="tracker-table-skeleton"');
    expect(trackerSrc).toContain("aria-sort");
    expect(trackerSrc).not.toContain('key={refetchTick}');

    const clientStockSrc = readSrc(
      "components/pages/inventory/ClientSampleStockPage.tsx",
    );
    expect(clientStockSrc).not.toContain('to="/today"');
    expect(clientStockSrc).toContain("/upcoming?days=30");
    expect(clientStockSrc).toContain("computeMicroBarPct");

    const invSrc = readSrc("components/pages/inventory/SparkInventory.tsx");
    expect(invSrc).toContain("FusedKpiHeaderBand");
    expect(invSrc).toContain("LeafTabs");
    expect(invSrc).toContain("computeMicroBarPct");

    const billingSrc = readSrc("components/pages/billing/SparkBilling.tsx");
    expect(billingSrc).toContain("BILLING_HUB_TABS");
    expect(billingSrc).toContain("SparkHubTabs");
    expect(billingSrc).toContain("FusedKpiHeaderBand");
    expect(billingSrc).toContain("computeMicroBarPct");
  });

  it("8. replaces react-markdown in AiMarkdown securely and lazy-loads dashboard/buyer modals", () => {
    const mdSrc = readSrc("components/ai/AiMarkdown.tsx");
    expect(mdSrc).not.toContain("react-markdown");
    expect(mdSrc).not.toContain("dangerouslySetInnerHTML");

    const md = [
      "## Summary",
      "Strong **34.2% conversion** with `Arctic Berry` and *repeat* shoppers.",
      "",
      "- [Open store](/stores/123)",
      "- [Safe docs](https://igniteproductions.co)",
      "- [Blocked xss](javascript:alert(1))",
      "- [Blocked data](data:text/html,<script>alert(1)</script>)",
      "",
      "| Store | Units |",
      "| --- | ---: |",
      "| Whole Foods | 120 |",
    ].join("\n");

    const externalHtml = renderToStaticMarkup(
      <MemoryRouter>
        <AiMarkdown links>{md}</AiMarkdown>
      </MemoryRouter>,
    );
    expect(externalHtml).toContain("Summary");
    expect(externalHtml).toContain("<strong");
    expect(externalHtml).toContain("34.2% conversion");
    expect(externalHtml).toContain("Arctic Berry");
    expect(externalHtml).toContain('href="/stores/123"');
    expect(externalHtml).toContain('href="https://igniteproductions.co"');
    expect(externalHtml).not.toContain("javascript:");
    expect(externalHtml).not.toContain("data:text/html");
    expect(externalHtml).toContain('data-testid="ai-markdown-table"');

    const internalOnlyHtml = renderToStaticMarkup(
      <MemoryRouter>
        <AiMarkdown links={false} allowInternalLinks>
          {md}
        </AiMarkdown>
      </MemoryRouter>,
    );
    expect(internalOnlyHtml).toContain('href="/stores/123"');
    expect(internalOnlyHtml).not.toContain('href="https://igniteproductions.co"');

    const attentionSrc = readSrc("components/dashboard/TodayAttentionPanels.tsx");
    expect(attentionSrc).toContain("lazy(() =>");
    expect(attentionSrc).toContain("BAProfileModal");
    expect(attentionSrc).toContain("EventQuickPeekSheet");

    const buyerReportSrc = readSrc("pilot/BuyerReportPage.tsx");
    expect(buyerReportSrc).toContain("lazy(() =>");
  });
});

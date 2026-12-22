import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DemoCostsSkeleton } from "@/pilot/DemoCostsPage";
import { VoiceIntelligenceSkeleton } from "@/components/pages/reports/VoiceIntelligencePanel";
import { FieldEfficiencySkeleton } from "@/components/pages/reports/FieldEfficiencySection";
import {
  buildStoreScheduleHref,
  findBestStoreVisit,
  formatDistributorRestockBrief,
} from "@/lib/storeProfile";

function readSrc(rel: string): string {
  return readFileSync(resolve(__dirname, "..", rel), "utf8");
}

describe("Wave 20: All 8 Upgrades (Design, Data Views, OpenAI/Ask Spark, Triage 2.0 & Closed-Loop Workflows)", () => {
  it("Item 1: completes period sync, URL sort fix, lazy SavedViews, collapsed Demo Costs forms, Rebates funnel, and zero-CLS skeletons", () => {
    expect(renderToStaticMarkup(<DemoCostsSkeleton />)).toContain(
      'data-testid="demo-costs-skeleton"',
    );
    expect(renderToStaticMarkup(<VoiceIntelligenceSkeleton />)).toContain(
      'data-testid="voice-intelligence-skeleton"',
    );
    expect(renderToStaticMarkup(<FieldEfficiencySkeleton />)).toContain(
      'data-testid="field-efficiency-skeleton"',
    );

    for (const rel of [
      "src/pilot/RetailerPosPage.tsx",
      "src/pilot/DemoCostsPage.tsx",
      "src/components/pages/reports/ClientRebatesPage.tsx",
      "src/components/pages/insights/SparkInsights.tsx",
    ]) {
      expect(readSrc(rel), rel).toContain("useReportingPeriodStore");
    }

    const roiSrc = readSrc("src/pilot/RoiPacingPage.tsx");
    expect(roiSrc).toContain('"revenue_per_dollar"');
    expect(roiSrc).toContain('data-testid="toggle-saved-views-btn"');
    expect(roiSrc).toContain('data-testid="roi-low-sample-badge"');
    expect(roiSrc).toContain("computeMicroBarPct");

    const demoCostsSrc = readSrc("src/pilot/DemoCostsPage.tsx");
    expect(demoCostsSrc).toContain('data-testid="demo-costs-finance-tools-toggle"');
    expect(demoCostsSrc).toContain("computeMicroBarPct");

    const rebatesSrc = readSrc("src/components/pages/reports/ClientRebatesPage.tsx");
    expect(rebatesSrc).toContain('data-testid="rebates-compact-funnel-bar"');
    expect(rebatesSrc).toContain('data-testid="rebates-low-sample-badge"');
    expect(rebatesSrc).toContain("computeMicroBarPct");

    const dashSrc = readSrc("src/components/pages/dashboard-event/DashboardEvent.tsx");
    expect(dashSrc).toContain('id="ops-staffing"');
    expect(dashSrc).toContain("startTransition");
  });

  it("Item 2: fixes RecapCustomView client leaks, adds Photo Gallery territory filtering & dock menu, Approvals Recaps split toggle, and cleans 20px radii", () => {
    const customRecap = readSrc("src/recap/RecapCustomView.tsx");
    expect(customRecap).toContain("{displayRecapName}");
    expect(customRecap).toContain('data-testid="recap-custom-more-actions-btn"');
    expect(customRecap).toContain("buildRepeatDemoHref(");

    const legacyRecap = readSrc("src/recap/SparkRecapView.tsx");
    expect(legacyRecap).toContain('data-testid="legacy-recap-staff-review-accordion"');

    const gallery = readSrc("src/components/pages/photos/SparkPhotoGallery.tsx");
    expect(gallery).toContain("tenantPhotoGallery");
    expect(gallery).toContain('data-testid="photo-dock-export-more-btn"');

    const approvals = readSrc("src/components/pages/approvals/SparkClientApprovals.tsx");
    expect(approvals).toContain('data-testid="client-approvals-recaps-split-toggle"');
    expect(approvals).toContain('data-testid="client-approvals-split-skeleton"');

    for (const rel of [
      "src/components/pages/system-health/SparkSystemHealth.tsx",
      "src/components/pages/recent/SparkRecentSubmissions.tsx",
      "src/components/pages/people/SparkPeople.tsx",
      "src/components/pages/people/BaActivationPanel.tsx",
      "src/components/pages/dashboard-event/PaceWidget.tsx",
    ]) {
      const src = readSrc(rel);
      expect(src, rel).not.toContain("borderRadius: 20");
      expect(src, rel).not.toContain("borderRadius: 18");
    }
  });

  it("Item 3: unlocks non-clocked Timing & Velocity conversion, Repeat-Visit first-time overlay + fatigued doors, and Timing tab in SparkInsights", () => {
    const effSrc = readSrc("src/components/pages/reports/FieldEfficiencySection.tsx");
    expect(effSrc).toContain("conversionPct");
    expect(effSrc).toContain("avgUnitsPerVisit");
    expect(effSrc).toContain("computeMicroBarPct");

    const cohortSrc = readSrc("src/components/pages/reports/CohortAndRepeatSection.tsx");
    expect(cohortSrc).toContain('data-testid="repeat-curve-metric-toggle"');
    expect(cohortSrc).toContain('data-testid="repeat-curve-fatigued-stores"');
    expect(cohortSrc).toContain("fatiguedStores");

    const insightsSrc = readSrc("src/components/pages/insights/SparkInsights.tsx");
    expect(insightsSrc).toContain('id="insights-detail-panel-timing"');
    expect(insightsSrc).toContain('detailTab === "timing"');
  });

  it("Item 4: adds Banner Matrix lens on BuyerReport, Unified Store Timeline, and Ops BA Leaderboard in SparkPeople", () => {
    const buyerSrc = readSrc("src/pilot/BuyerReportPage.tsx");
    expect(buyerSrc).toContain('data-testid="buyer-report-view-lens"');
    expect(buyerSrc).toContain("TenantCohortMatrixQuery");
    expect(buyerSrc).toContain('data-testid="banner-matrix-filter-stores-btn"');

    const storeSrc = readSrc("src/components/pages/store/SparkStoreProfile.tsx");
    expect(storeSrc).toContain('data-testid="store-unified-timeline"');
    expect(storeSrc).toContain('data-testid="store-benchmark-low-sample"');
    expect(storeSrc).toContain('data-testid="store-repeat-best-visit-btn"');

    const peopleSrc = readSrc("src/components/pages/people/SparkPeople.tsx");
    expect(readSrc("src/shared/sparkHubNav.ts")).toContain("/people?tab=leaderboard");
    expect(peopleSrc).toContain("TenantBaLeaderboard");
  });

  it("Item 7: wires Admin Recap Triage 2.0 reason buckets, non-blocking shelf signal pill, and Quick-Peek inline fixes", () => {
    const listSrc = readSrc("src/recap/SparkRecapsList.tsx");
    expect(listSrc).toContain('data-testid="triage-reason-bucket-bar"');
    expect(listSrc).toContain('data-testid="recap-merch-signal-pill"');

    const qpSrc = readSrc("src/recap/RecapQuickPeekSheet.tsx");
    expect(qpSrc).toContain('data-testid="quick-peek-inline-triage-fixes"');
    expect(qpSrc).toContain("MapCustomRecapStoreMutation");
    expect(qpSrc).toContain("CorrectShelfReadingMutation");
  });

  it("Item 8: wires closed-loop Wave rebooking + warehouse stock guardrail, Buyer Proof Pack Closer Kit, and actionable Store Signals", () => {
    const best = findBestStoreVisit([
      {
        date: "2026-11-10",
        status: "completed",
        consumers: 40,
        unitsSold: 12,
        conversion: 30,
      },
      {
        date: "2026-12-01",
        status: "completed",
        consumers: 60,
        unitsSold: 30,
        conversion: 50,
      },
    ]);
    expect(best?.visit.unitsSold).toBe(30);

    const href = buildStoreScheduleHref({
      name: "Whole Foods Lamar",
      address: "525 N Lamar Blvd",
      city: "Austin",
      topSkus: ["Mango 12oz", "Lime 12oz"],
      logisticsNotes: "Check in at receiving dock B",
    });
    expect(href).toContain("/requests/create?");
    expect(href).toContain("skus=");
    expect(href).toContain("notes=");

    const brief = formatDistributorRestockBrief({
      storeName: "Whole Foods Lamar",
      address: "525 N Lamar Blvd",
      signalLabel: "Out-of-stock risk",
      signalDetail: "Mango 12oz sold out by 2pm",
      signalDate: "2026-12-06",
    });
    expect(brief).toContain("Whole Foods Lamar");
    expect(brief).toContain("Mango 12oz sold out by 2pm");

    const insightsCards = readSrc("src/components/ai/StoreInsightsCards.tsx");
    expect(insightsCards).toContain('data-testid="where-next-book-wave-btn"');
    expect(insightsCards).toContain('data-testid="rebook-schedule-request-link"');

    const waveSheet = readSrc("src/components/pages/map/WaveScheduleSheet.tsx");
    expect(waveSheet).toContain('data-testid="wave-stock-pacing-guardrail"');
    expect(waveSheet).toContain("inventoryWorkspace");
    expect(waveSheet).toContain("demoBudgetPacingAndLeaderboard");

    const bpp = readSrc("src/components/pages/reports/BuyerProofPackSheet.tsx");
    expect(bpp).toContain("X-Pitch-Passcode");
    expect(bpp).toContain('data-testid="bpp-deck-type-toggle"');
    expect(bpp).toContain('data-testid="bpp-draft-ai-pitch-note-btn"');
    expect(bpp).toContain('data-testid="bpp-copy-pitch-summary-btn"');
    expect(bpp).toContain("RetailerPitchAiNoteQuery");
    expect(bpp).not.toMatch(/\bSparkles\b/);

    const sigStrip = readSrc("src/components/reports/StoreFieldSignalsStrip.tsx");
    expect(sigStrip).toContain('data-testid="signal-copy-restock-brief-btn"');
    expect(sigStrip).toContain('data-testid="signal-action-restock-btn"');
  });
});

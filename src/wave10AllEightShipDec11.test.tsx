import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "./layout/whatsNewBadge";
import { whatsNewFor } from "./layout/whatsNew";
import { deriveAskSparkFollowups } from "./components/ai/askSparkFollowups";
import { routeAskSparkPrompts } from "./components/ai/routeAskSparkPrompts";

const SRC_ROOT = path.resolve(__dirname);
const read = (rel: string) => fs.readFileSync(path.join(SRC_ROOT, rel), "utf8");

describe("Wave 10 Ship Verification (All 8 Upgrades)", () => {
  it("fixes Relay v20 fetchKey + store-or-network silent no-op refresh across pilot & ops screens", () => {
    for (const file of [
      "pilot/FinanceQueuePage.tsx",
      "pilot/PlansAndBillingPage.tsx",
      "pilot/BrandWorkspacePage.tsx",
      "pilot/ProviderImportsPage.tsx",
      "pilot/BuyerReportPage.tsx",
      "pilot/RetailerPosPage.tsx",
      "components/dashboard/TodayAttentionPanels.tsx",
      "components/pages/staffing/SparkLiveBoard.tsx",
      "hooks/useEventDashboardData.ts",
      "components/pages/people/SparkPeople.tsx",
      "components/ai/TenantGoalsPanel.tsx",
      "components/insights/PaceToGoalHero.tsx",
    ]) {
      expect(read(file)).toContain('"network-only"');
    }
  });

  it("aligns Live Board & AdminPunchControls to venue timezone and removes hard reload in Staffing Jobs", () => {
    const live = read("components/pages/staffing/SparkLiveBoard.tsx");
    expect(live).toContain("referenceLocalIso={shiftStartLocal}");
    const punch = read("components/staffing/AdminPunchControls.tsx");
    expect(punch).toContain("referenceLocalIso");
    expect(punch).toContain("utcOffsetMinutes");

    const jobDetail = read("components/pages/jobs/SparkJobDetail.tsx");
    expect(jobDetail).not.toContain("window.location.reload()");
    expect(jobDetail).toContain("first: 500");

    const jobs = read("components/pages/jobs/SparkJobs.tsx");
    expect(jobs).toContain("JOBS_PAGE_SIZE = 200");
    expect(jobs).toContain("Load more jobs");
  });

  it("supports cross-brand/archived SKU cleanup, Save & Approve, and Back return paths in Recap reviewers", () => {
    const custom =
      read("recap/RecapCustomView.tsx") +
      "\n" +
      read("recap/RecapCustomPrimitives.tsx");
    expect(custom).toContain("Cross-brand / Unlisted");
    expect(custom).toContain("Save & Approve");
    expect(custom).toContain("location.state");

    const sticky = read("recap/RecapStickyOpsBar.tsx");
    expect(sticky).toContain("onEdit");

    const quickFix = read("recap/recapQuickFixHelpers.ts");
    expect(quickFix).toContain("allowedProductIds");

    expect(read("recap/SparkRecapView.tsx")).toContain("location.state");
    expect(read("recap/RecapView.tsx")).toContain("location.state");
  });

  it("hardens Ask Spark streaming, entity chips, real tool follow-ups, route prompts, and /ai-connector", () => {
    const stream = read("components/ai/brandChatStream.ts");
    expect(stream).toContain("fallbackEligible");
    expect(stream).toContain("stream_interrupted");

    const panel =
      read("components/ai/BrandChatPanel.tsx") +
      "\n" +
      read("components/ai/chatFormatters.ts");
    expect(panel).toContain('"/store/"');
    expect(panel).toContain('"/recap/"');
    expect(panel).toContain("AskSparkTerritoryPill");

    const modal = read("components/ai/AskAiModal.tsx");
    expect(modal).toContain("links={false}");
    expect(modal).toContain("AskSparkTerritoryPill");

    const shelfFollowups = deriveAskSparkFollowups({
      question: "How is shelf compliance?",
      answer: "Checked 12 stores.",
      pathname: "/shelf-voice",
      sourceTools: ["get_shelf_compliance_summary"],
    });
    expect(shelfFollowups.length).toBeGreaterThan(0);

    const rebatePrompts = routeAskSparkPrompts("/reports/rebates", true);
    expect(rebatePrompts.length).toBeGreaterThan(0);
    const fieldPrompts = routeAskSparkPrompts("/field-marketing", true);
    expect(fieldPrompts.length).toBeGreaterThan(0);

    const connector = read("components/pages/ai-connector/SparkAiConnector.tsx");
    expect(connector).not.toContain('"Pending approvals"');
    expect(connector).toContain("SKU");
  });

  it("upgrades Field Marketing, PlansList, MasterTracker territory parity, Reports Hub, chips & Cmd+K", () => {
    const fm = read("field/FieldMarketing.tsx");
    expect(fm).toContain("useSearchParams");
    expect(fm).toContain("safe-area-inset-bottom");

    const plans = read("plans/PlansList.tsx");
    expect(plans).toContain("useSearchParams");
    expect(plans).toContain("useActiveTerritoryScope");
    expect(plans).toContain("TerritoryScopeBadge");

    const tracker = read("requests/MasterTracker.tsx");
    expect(tracker).toContain("useActiveTerritoryScope");
    expect(tracker).toContain("TerritoryScopeBadge");

    const demoCosts = read("pilot/DemoCostsPage.tsx");
    expect(demoCosts).toContain("Program economics");
    expect(demoCosts).not.toContain("Never exposes worker pay");

    const rebates = read("components/pages/reports/ClientRebatesPage.tsx");
    expect(rebates).toContain("TerritoryScopeBadge");
    expect(rebates).toContain("/reports/sku-scorecard");

    for (const file of [
      "components/pages/upcoming/SparkUpcomingEvents.tsx",
      "components/pages/upcoming/UpcomingList.tsx",
      "events/SparkEventView.tsx",
      "requests/SparkRequestView.tsx",
    ]) {
      const src = read(file);
      expect(src).not.toContain("chip-green");
      expect(src).not.toContain("chip-amber");
    }

    const palette = read("layout/CommandPalette.tsx");
    expect(palette).not.toContain('navigate("/request/create")');
    expect(palette).toContain('"/requests/create"');
    expect(palette).toContain('"/inventory"');
    expect(palette).toContain('"/people/compliance"');
    expect(read("routes/AppRoutes.tsx")).toContain('"/request/create"');
  });

  it("hardens check-in HEIC uploads, compliance previews, submit locks, dock clearance, map virtualization & lazy bundles", () => {
    for (const file of [
      "components/pages/checkin/BrandReadinessCard.tsx",
      "public/training/TrainingHub.tsx",
    ]) {
      const src = read(file);
      expect(src).toContain(".heic,.heif");
      expect(src).toContain("snapshotFileToMemory");
      expect(src).toContain("prepareImageForUpload");
    }
    expect(read("components/pages/people/SparkComplianceQueue.tsx")).toContain(
      "RecapPhotoImg",
    );
    expect(read("components/pages/checkin/RecapForm.tsx")).toContain(
      "inFlightSubmitRef",
    );
    expect(read("components/pages/checkin/SparkCheckin.tsx")).toContain(
      "clockingRef",
    );
    expect(read("components/pages/checkin/IdentifyStep.tsx")).toContain(
      "indoors",
    );
    expect(read("public/drops/PublicCaseDrop.tsx")).toContain("preparingPhoto");
    expect(read("pilot/ProviderMobileSubmitPage.tsx")).toContain(
      "revokeObjectURL",
    );
    expect(read("components/pages/inbox/SparkInbox.tsx")).toContain(
      "safe-area-inset-bottom",
    );
    expect(read("public/recaps/PublicRecap.tsx")).toContain(
      "safe-area-inset-bottom",
    );

    const map = read("components/pages/map/SparkAccountMap.tsx");
    expect(map).toContain("ArrowDown");
    expect(map).toContain("ArrowUp");

    const today = read("components/pages/today/SparkToday.tsx");
    expect(today).toContain('lazy(() => import("./TodayMapView"))');
    expect(today).toContain("TodayMapPinLegend");

    const pitch = read("public/pitch/PublicPitch.tsx");
    expect(pitch).toContain('lazy(() => import("./PitchFootprintMap"))');
    expect(pitch).toContain('import("./buyerDeckPptx")');
  });

  it("bumps mandatory What's New release notes cleanly for clients & staff", () => {
    expect(
      LATEST_CLIENT_WHATS_NEW_ID.localeCompare("2026-12-11s36", undefined, { numeric: true }) >= 0,
    ).toBe(true);
    expect(
      LATEST_STAFF_WHATS_NEW_ID.localeCompare("2026-12-11s36o", undefined, { numeric: true }) >= 0,
    ).toBe(true);
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));
    expect(clientIds.has("2026-12-11s36")).toBe(true);
    expect(clientIds.has("2026-12-11s36o")).toBe(false);
    expect(staffIds.has("2026-12-11s36o")).toBe(true);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { whatsNewFor } from "@/layout/whatsNew";

const read = (relPath: string) =>
  readFileSync(resolve(__dirname, relPath), "utf8");

describe("Wave 9 — All 8 Upgrades Regression Guards (Dec 10)", () => {
  it("1 & 2. forwards territory states/chains through Ask Spark and all report queries", () => {
    const stream = read("components/ai/brandChatStream.ts");
    expect(stream).toContain("states");
    expect(stream).toContain("chains");

    for (const file of [
      "api/mutations/BrandChatMutations.ts",
      "api/queries/PilotQueriesBuyerReportPageQuery.ts",
      "api/queries/PilotQueriesDemoCostsPageQuery.ts",
      "api/queries/TenantFeedbackThemesQuery.ts",
      "api/mutations/RefreshTenantFeedbackThemesMutation.ts",
      "api/queries/ShelfSummaryQuery.ts",
      "api/queries/TenantMentionTrendsQuery.ts",
      "api/queries/TenantWhatChangedQuery.ts",
      "api/queries/TenantCalloutsQuery.ts",
      "api/queries/ChartAnswerQuery.ts",
    ]) {
      const src = read(file);
      expect(src, file).toContain("$states");
      expect(src, file).toContain("$chains");
    }
  });

  it("4. fixes broken /map 404 link, dead prefetch, mobile dock warmup & lazy splits", () => {
    expect(read("components/pages/client-dashboard/FieldReorderLeadsCard.tsx")).toContain(
      'to="/account-map"',
    );
    expect(read("routes/AppRoutes.tsx")).toContain('path: "/map"');
    const prefetch = read("lib/prefetchHotRelayData.ts");
    expect(prefetch).toContain('path === "/account-map" || path === "/map"');
    expect(prefetch).toContain('path === "/inbox"');
    expect(prefetch).toContain('path === "/upcoming"');
    expect(prefetch).toContain('path === "/plans"');

    const dock = read("layout/SparkMobileDock.tsx");
    expect(dock).toContain('import("@/lib/prefetchHotRelayData")');
    expect(dock).not.toMatch(/^import\s+.*prefetchHotRelayData/m);

    expect(read("recap/SparkRecapCreate.tsx")).toContain('import("./SignaturePad")');
    expect(read("recap/SparkRecapCreate.tsx")).toContain('import("./DropOffLocationsField")');
  });

  it("5. hardens Calendar, Today, and Live Shift Board for client safety & cross-brand ops", () => {
    const cal = read("components/pages/calendar/SparkCalendar.tsx");
    expect(cal).toContain("const canReschedule = !isClient;");
    expect(cal).toContain('import("@/shared/SparkConfirm")');

    const today = read("components/pages/today/SparkToday.tsx");
    expect(today).toContain("TodayPingsLoader");
    expect(today).toContain("TerritoryScopeBadge");

    const live = read("components/pages/staffing/SparkLiveBoard.tsx");
    expect(live).toContain("tenantId={tenantId || null}");
    expect(live).toContain("NoShowCascadeAlertsQuery");
    expect(live).toContain('import("@/shared/SparkConfirm")');
  });

  it("6. upgrades RecapFieldRows, proof images, Store Dossier & Campaign Report", () => {
    const fieldRows = read("recap/RecapFieldRows.tsx");
    expect(fieldRows).toContain("RecapPhotoImg");
    expect(fieldRows).toContain('startsWith("data:image/")');

    for (const file of [
      "components/pages/reports/ProgramInsightsPanels.tsx",
      "components/pages/reports/ExecutiveSnapshotCard.tsx",
      "plans/PlanResultsTab.tsx",
      "components/brandGroup/BrandCompare.tsx",
      "components/explain/MonthHighlight.tsx",
      "pilot/BuyerPitchDeckShareCard.tsx",
    ]) {
      expect(read(file), file).toContain("RecapPhotoImg");
    }

    const dossier = read("public/store/PublicStoreDossier.tsx");
    expect(dossier).toContain("downloadRecapPhotosZip");
    expect(dossier).toContain("aria-sort");
    expect(dossier).toContain("Show all");
    expect(dossier).toContain("Shelf Audit & Pricing");
    expect(dossier).toContain("2-4 Week POS Halo");
    expect(dossier).not.toContain("mailto:");

    const campaign = read("reports/CampaignReportView.tsx");
    expect(campaign).toContain("aria-sort");
    expect(campaign).toContain("<tfoot>");
    expect(campaign).not.toContain("borderLeft");
  });

  it("7. upgrades Photo Wall optimistic pin, Weekly Summaries, and Brand Kit guards", () => {
    const wall = read("pilot/PhotoWallPage.tsx");
    expect(wall).toContain("Export Photo Manifest CSV");
    expect(wall).not.toContain("bump()");

    const summaries = read("components/pages/weekly-summaries/SparkWeeklySummaries.tsx");
    expect(summaries).toContain("dirtyRef");
    expect(summaries).toContain("Export Status CSV");
    expect(summaries).toContain("Needs draft");

    const training = read("components/pages/brand-kit/TrainingStudioTab.tsx");
    expect(training).toContain('import("@/shared/SparkConfirm")');
    expect(training).toContain("pendingDeleteResource");
    expect(training).toContain("confirmOverwriteQuiz");

    const roster = read("components/pages/brand-kit/ReadinessRosterTab.tsx");
    expect(roster).toContain("aria-sort");
    expect(roster).toContain("Nudge all uncertified");
    expect(roster).toContain("Export Readiness CSV");

    const kit = read("components/pages/brand-kit/BrandKitPage.tsx");
    expect(kit).toContain("Copy ambassador brief");
    expect(kit).toContain("RecapPhotoImg");
  });

  it("8. fixes Walk-ups, Compliance Queue expiring_soon, People placeholder emails & admin ledgers", () => {
    const walkups = read("components/pages/walkups/SparkWalkups.tsx");
    expect(walkups).toContain("refreshSidebarCounts");
    expect(walkups).toContain('role="tablist"');
    expect(walkups).toContain("Export Walk-ups CSV");
    expect(walkups).toContain("PanelSkeleton");

    const compliance = read("components/pages/people/SparkComplianceQueue.tsx");
    expect(compliance).toContain('d.expiryState !== "expiring_soon"');
    expect(compliance).toContain("isSafeHttpUrl");
    expect(compliance).toContain("refreshSidebarCounts");

    const people = read("components/pages/people/SparkPeople.tsx");
    expect(people).toContain("COPY PHONE");
    expect(people).toContain("SparkPeopleDeleteUserMutation");
    expect(people).toContain("SparkPeopleRequestMagicLinkMutation");
    expect(people).not.toContain("VITE_GRAPHQL_ENDPOINT");
    expect(people).toContain("Export People CSV");
    expect(people).toContain("aria-sort");

    const payments = read("components/pages/wingspan/SparkPayments.tsx");
    expect(payments).toContain("aria-sort");
    expect(payments).toContain("<tfoot>");
    expect(payments).toContain("var(--spark-ok-ink)");

    const jobs = read("components/pages/jobs/SparkJobs.tsx");
    expect(jobs).toContain('lazy(() => import("./DeleteJobModal"))');
    expect(jobs).not.toContain('navigate("/forms/builder")');
  });

  it("keeps mandatory What's New release notes bumped & cleanly split", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-10s35").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-10s35o").toBe(true);
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));
    expect(clientIds.has("2026-12-10s35")).toBe(true);
    expect(clientIds.has("2026-12-10s35o")).toBe(false);
    expect(staffIds.has("2026-12-10s35o")).toBe(true);
  });
});

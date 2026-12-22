import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { MiniSparkline } from "@/motion/StudioKpiCard";
import { AppShellSkeleton, DashboardSkeleton } from "@/layout/PageSkeletons";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { computeChartDistributionStats } from "@/lib/sparkChart";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";

const ROOT = path.resolve(__dirname, "..");
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Wave 28 — All 22 P0 + P1 + P2 Clean-Tech Design, UX, Visual Integrity, Mobile Safety & Polish Upgrades", () => {
  it("P0-1: keeps quiet ivory --spark-lime chrome separate from chromatic --spark-accent-lime, scopes dark focus rings, portals SparkInfoTip & upgrades ui/ primitives", () => {
    const css = readRepo("src/index.css");
    expect(css).toContain("--spark-lime: #f2f3ee;");
    expect(css).toContain("--spark-accent-lime: #c5f546;");
    expect(css).not.toContain("#C2DF4D");
    expect(css).toContain("--spark-ok-ink: #6ee7b7");
    expect(css).toContain(".spark-dark-surface");

    const infoTip = readRepo("src/shared/SparkInfoTip.tsx");
    expect(infoTip).toContain("createPortal");

    const btnVariants = readRepo("src/components/ui/button-variants.ts");
    expect(btnVariants).not.toContain("bg-primary");
    expect(btnVariants).not.toContain("ring-ring");

    const picker = readRepo("src/components/ui/daterange-picker.tsx");
    expect(picker).toContain("<button");
    expect(picker).not.toContain("min-w-[580px]");

    const uiSelect = readRepo("src/components/ui/select.tsx");
    expect(uiSelect).not.toContain("select-bordered");

    const reorderCard = readRepo(
      "src/components/pages/client-dashboard/FieldReorderLeadsCard.tsx",
    );
    expect(reorderCard).not.toContain("--spark-good");
    expect(reorderCard).not.toContain("--spark-warn)");

    const readiness = readRepo(
      "src/components/pages/checkin/BrandReadinessCard.tsx",
    );
    expect(readiness).not.toContain("#c5f546");

    const publicBoard = readRepo("src/public/jobs/PublicJobBoard.tsx");
    expect(publicBoard).not.toContain("#c5f546");
  });

  it("P0-2 & P1-12: locks data-spark-mode='light' across all 4 public RecapDocument routes & keeps BuyerNextStepCard off client recaps", () => {
    const guardHtml = renderToStaticMarkup(
      <PublicPaperAppearanceGuard>
        <div>Public content</div>
      </PublicPaperAppearanceGuard>,
    );
    expect(guardHtml).toContain('data-spark-mode="light"');
    expect(guardHtml).toContain('data-testid="public-paper-guard"');

    for (const rel of [
      "src/public/reports/PublicCampaignReport.tsx",
      "src/public/recaps/PublicRecap.tsx",
      "src/public/store/PublicStoreDossier.tsx",
      "src/public/program/PublicProgram.tsx",
    ]) {
      expect(readRepo(rel), rel).toContain("PublicPaperAppearanceGuard");
    }

    const reportSrc = readRepo("src/public/reports/PublicCampaignReport.tsx");
    expect(reportSrc).toContain("BuyerNextStepCard");
    expect(reportSrc).not.toContain("Download JSON");

    const recapSrc = readRepo("src/public/recaps/PublicRecap.tsx");
    expect(recapSrc).not.toContain("BuyerNextStepCard");
    expect(recapSrc).toContain("clientSafeBaName(recap.ambassadorName)");

    const progSrc = readRepo("src/public/program/PublicProgram.tsx");
    expect(progSrc).toContain("Export / Share");
  });

  it("P0-3: defines --spark-topbar-h and matches AppShellSkeleton / DashboardSkeleton to live shell geometry", () => {
    const css = readRepo("src/index.css");
    expect(css).toContain("--spark-topbar-h:");

    const shellHtml = renderToStaticMarkup(<AppShellSkeleton />);
    expect(shellHtml).toContain("spark-app-shell");
    expect(shellHtml).toContain("spark-studio-frame");
    expect(shellHtml).toContain("#0A0B0D");

    const dashHtml = renderToStaticMarkup(<DashboardSkeleton />);
    expect(dashHtml).toContain("lg:grid-cols-5");
  });

  it("P0-4: strips KpiTrendSparkline SVGs from FusedKpiHeaderBand and retires MiniSparkline output", () => {
    expect(typeof MiniSparkline).toBe("function");
    expect(renderToStaticMarkup(<MiniSparkline points={[10, 20, 30]} />)).toBe("");

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <FusedKpiHeaderBand
          activeKey="sampled"
          onSelect={() => {}}
          items={[
            {
              key: "sampled",
              label: "Consumers sampled",
              figure: "1,290",
              sparkline: [100, 150, 220],
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(html).not.toContain("fused-kpi-sparkline");
    expect(html).not.toContain("<polyline");
  });

  it("P0-5 & P1-6: wires TerritoryScopeOverrideProvider on SparkInsights, ChannelComparisonStrip on SparkReports & honest % stats / tooltip flip", () => {
    const insightsSrc = readRepo(
      "src/components/pages/insights/SparkInsights.tsx",
    );
    expect(insightsSrc).toContain("TerritoryScopeOverrideProvider");

    const reportsSrc = readRepo("src/components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("ChannelComparisonStrip");
    const reportsQuerySrc = readRepo(
      "src/api/queries/ProgramReportOverviewQuery.ts",
    );
    expect(reportsQuerySrc).toContain("tenantChannelSplit");

    const sparkChartSrc = readRepo("src/lib/sparkChart.ts");
    expect(sparkChartSrc).toContain("flipBelow");

    const pctStats = computeChartDistributionStats(
      [
        { label: "A", value: 25 },
        { label: "B", value: 40 },
        { label: "C", value: 55 },
      ],
      "Conversion %",
    );
    expect(pctStats?.mean).toBeNull();
    const countStats = computeChartDistributionStats(
      [
        { label: "A", value: 100 },
        { label: "B", value: 200 },
        { label: "C", value: 300 },
      ],
      "Consumers",
    );
    expect(countStats?.mean).toBe(200);
  });

  it("P0-6: hydrates grounded TenantAiAnswer sources, fixes AskAiModal conversationId cache split-brain & adds Retry/Edit/Copy Thread", () => {
    const querySrc = readRepo("src/api/queries/TenantAiAnswerQuery.ts");
    expect(querySrc).toContain("sources {");

    const modalSrc = readRepo("src/components/ai/AskAiModal.tsx");
    expect(modalSrc).toContain('data-testid="ask-ai-retry-turn-btn"');
    expect(modalSrc).toContain('data-testid="ask-ai-edit-prompt-btn"');
    expect(modalSrc).toContain("<AskSparkMenu");

    const panelSrc = readRepo("src/components/ai/BrandChatPanel.tsx");
    expect(panelSrc).toContain("<AskSparkMenu");
    const menuSrc = readRepo("src/components/ai/AskSparkMenu.tsx");
    expect(menuSrc).toContain('data-testid="ask-spark-copy-thread-btn"');
    expect(menuSrc).toContain("-delete-thread-");
  });

  it("P0-7 & P1-8 (Recaps): short-circuits offline BA photo uploads, adds queue recovery, upgrades SparkRecapCreate & adds mobile Approve Clean / Send back", () => {
    const offlineSrc = readRepo("src/components/pages/checkin/offlineRecap.ts");
    expect(offlineSrc).toContain("isNavigatorOffline");
    expect(offlineSrc).toContain("stageOfflinePhotoFile");
    expect(offlineSrc).toContain("discardPendingRecap");

    const photoStepSrc = readRepo(
      "src/components/pages/checkin/RecapPhotoStep.tsx",
    );
    expect(photoStepSrc).toContain('data-testid="photo-tile-retry-btn"');

    const queueSrc = readRepo(
      "src/components/pages/checkin/OfflineQueueDrawer.tsx",
    );
    expect(queueSrc).toContain("Edit &amp; fix");
    expect(queueSrc).toContain("Discard");

    const createSrc = readRepo("src/recap/SparkRecapCreate.tsx");
    expect(createSrc).toContain('data-testid="recap-create-draft-indicator"');
    expect(createSrc).toContain("beforeunload");
    expect(createSrc).toContain("bottom-14");

    const listSrc = readRepo("src/recap/SparkRecapsList.tsx");
    expect(listSrc).toContain('data-testid="recaps-approve-clean-btn"');

    const viewSrc = readRepo("src/recap/SparkRecapView.tsx");
    expect(viewSrc).toContain("Send back");
  });

  it("P0-8, P1-4 & P1-10: offsets RequestCreate dock, rebuilds SparkEventView/EditEvent/EventsList/CalendarConnection & guards Payroll/Billing/JobDetail mutations", () => {
    const reqCreateSrc = readRepo("src/requests/SparkRequestCreate.tsx");
    expect(reqCreateSrc).toContain("bottom-14");
    expect(reqCreateSrc).toContain("request-create-validation-summary");

    const eventViewSrc = readRepo("src/events/SparkEventView.tsx");
    expect(eventViewSrc).toContain("spark-scale");
    expect(eventViewSrc).toContain("SparkPageHeader");

    const calSrc = readRepo("src/calendar/CalendarConnection.tsx");
    expect(calSrc).not.toContain("alert-info");

    const payrollSrc = readRepo(
      "src/components/pages/staffing/SparkPayroll.tsx",
    );
    expect(payrollSrc).toContain("showUndoable");
    expect(payrollSrc).toContain("LazySparkConfirm");

    const paymentsSrc = readRepo(
      "src/components/pages/wingspan/SparkPayments.tsx",
    );
    expect(paymentsSrc).toContain("spark-kpi-band");
    expect(paymentsSrc).toContain("<LeafTabs");

    const billingSrc = readRepo(
      "src/components/pages/billing/SparkBilling.tsx",
    );
    expect(billingSrc).toContain("showUndoable");

    const jobDetailSrc = readRepo(
      "src/components/pages/jobs/SparkJobDetail.tsx",
    );
    expect(jobDetailSrc).toContain("SparkConfirm");
    expect(jobDetailSrc).not.toContain(">VIEW PROFILE<");
  });

  it("P1-1, P1-2, P1-3, P1-5, P1-7, P1-8, P1-9, P1-11 & P2-1/P2-2: verifies Client Home, Shell, Account Map, StoreSheet, Ops, ClientDetail, Chat & P2 polish", () => {
    const wbSrc = readRepo(
      "src/components/pages/client-dashboard/ClientRecommendedActionsWorkbench.tsx",
    );
    expect(wbSrc).toContain('data-testid="workbench-loading-skeleton"');
    expect(wbSrc).toContain('data-testid="action-row-overflow-menu"');

    const proofSrc = readRepo(
      "src/components/pages/client-dashboard/ClientFieldProofStrip.tsx",
    );
    expect(proofSrc).toContain("grid-cols-2");

    const layoutSrc = readRepo("src/layout/Layout.tsx");
    expect(layoutSrc).toContain('href="#main-content"');
    expect(layoutSrc).toContain('id="main-content"');

    const topbarSrc = readRepo("src/layout/SparkTopbar.tsx");
    expect(topbarSrc).not.toContain("hover:text-error");
    expect(topbarSrc).toContain("spark:open-info-panel");

    const sidebarSrc = readRepo("src/layout/SparkSidebar.tsx");
    expect(sidebarSrc).toContain('data-testid="sidebar-account-menu"');
    expect(sidebarSrc).toContain("What's new");
    expect(sidebarSrc).toContain("spark:open-info-panel");

    const mapSrc = readRepo("src/components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).not.toContain("readGoogleMapViewportBounds");
    expect(mapSrc).toContain('data-testid="account-map-rail-wave-bar"');

    const liveSrc = readRepo(
      "src/components/pages/staffing/SparkLiveBoard.tsx",
    );
    expect(liveSrc).not.toContain('querySelectorAll("button")');

    const clientDetailSrc = readRepo(
      "src/components/pages/clients/SparkClientDetail.tsx",
    );
    expect(clientDetailSrc).toContain("<LeafTabs");

    const chatSrc = readRepo("src/chat/SparkChatPage.tsx");
    expect(chatSrc).toContain('data-testid="chat-mobile-back-bar"');
    expect(chatSrc).not.toContain("✏️");

    const pnlSrc = readRepo("src/components/pages/pnl/SparkPnl.tsx");
    expect(pnlSrc).toContain("/timesheet");

    const gallerySrc = readRepo(
      "src/components/pages/photos/SparkPhotoGallery.tsx",
    );
    expect(gallerySrc).toContain('data-testid="photo-dock-deck-options-btn"');

    const draftSrc = readRepo(
      "src/components/pages/client-recap/SparkClientRecapDraft.tsx",
    );
    expect(draftSrc).toContain("beforeunload");
    expect(draftSrc).toContain('data-testid="recap-draft-skeleton"');
  });

  it("Dual E2E mocks & Mandatory What's New 2026-12-13s66 / 2026-12-13s66o hygiene", () => {
    const mockGql = readRepo("e2e/fixtures/mockGraphql.ts");
    const r2Mocks = readRepo("e2e/fixtures/sprintR2Mocks.ts");
    expect(mockGql).toContain("TenantAiAnswerQuery");
    expect(mockGql).toContain("tenantChannelSplit");
    expect(r2Mocks).toContain("TenantAiAnswerQuery");
    expect(r2Mocks).toContain("tenantChannelSplit");

    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-13s66").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-13s66o").toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s66")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s66o" && e.staffOnly)).toBe(
      true,
    );

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-13s66");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});

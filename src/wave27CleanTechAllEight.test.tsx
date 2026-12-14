import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PilotPeriodBar from "@/pilot/PilotPeriodBar";
import {
  deriveAskSparkActionChips,
  isSafeAskSparkActionHref,
} from "@/components/ai/askSparkActionChips";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";
import {
  actionTriageStorageKey,
  isActionTriaged,
  markActionDone,
  readActionTriageState,
  restoreAction,
  snoozeAction,
} from "@/components/pages/client-dashboard/recommendedActionsTriage";

const ROOT = path.resolve(__dirname, "..");
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Wave 27 — All 8 Clean-Tech Design, Speed, AI & Workflow Upgrades", () => {
  it("Item 1: consolidates SparkReports behind ProgramReportOverviewQuery + LeafTabs + layout skeleton", () => {
    const querySrc = readRepo("src/api/queries/ProgramReportOverviewQuery.ts");
    expect(querySrc).toContain("query ProgramReportOverviewQuery");
    expect(querySrc).toContain("eventDashboard(filters: $filters)");
    expect(querySrc).toContain("priorDashboard: eventDashboard(filters: $priorFilters)");
    expect(querySrc).toContain("currentBreakdown: tenantConsumerBreakdown");
    expect(querySrc).toContain("priorBreakdown: tenantConsumerBreakdown");
    expect(querySrc).toContain("tenantConversionKpis");
    expect(querySrc).toContain("tenantSkuPulse");
    expect(querySrc).toContain("tenantRequestsRollup");
    expect(querySrc).toContain("tenantPhotoGallery");

    const reportsSrc = readRepo("src/components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("ProgramReportOverviewQuery");
    expect(reportsSrc).toContain("ProgramReportOverviewHydrator");
    expect(reportsSrc).toContain('data-testid="program-report-skeleton"');
    expect(reportsSrc).toContain("<LeafTabs");
    expect(reportsSrc).not.toContain('className="pill-group');
  });

  it("Item 2: unifies PilotPeriodBar, ShelfVoicePage, SkuScorecardPage & SparkLiveBoard onto LeafTabs and TableHairlineMeter", () => {
    const html = renderToStaticMarkup(
      <PilotPeriodBar
        range="30d"
        onRangeChange={() => {}}
        customStart=""
        onCustomStartChange={() => {}}
        customEnd=""
        onCustomEndChange={() => {}}
      />,
    );
    expect(html).toContain("spark-leaf-tabs");
    expect(html).toContain("spark-leaf-tab-btn");
    expect(html).toMatch(/aria-selected="true"[^>]*><span>30 days<\/span>/);

    const shelfSrc = readRepo("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfSrc).toContain("<LeafTabs");
    expect(shelfSrc).toContain('data-testid="shelf-before-after-mode-toggle"');
    expect(shelfSrc).toContain("<TableHairlineMeter");
    expect(shelfSrc).not.toContain('className="pill-group');

    const skuSrc = readRepo("src/components/pages/reports/SkuScorecardPage.tsx");
    expect(skuSrc).toContain("<LeafTabs");
    expect(skuSrc).toContain("<TableHairlineMeter");
    expect(skuSrc).not.toContain('className="pill-group');

    const liveSrc = readRepo("src/components/pages/staffing/SparkLiveBoard.tsx");
    expect(liveSrc).toContain("<LeafTabs");
    expect(liveSrc).not.toContain('className="pill-group');
  });

  it("Item 3b: derives safe deduplicated 1-click Ask Spark action chips and wires them into BrandChatPanel & AskAiModal", () => {
    expect(isSafeAskSparkActionHref("/stores/wfm-104")).toBe(true);
    expect(isSafeAskSparkActionHref("mailto:?subject=Restock&body=Check")).toBe(true);
    expect(isSafeAskSparkActionHref("//evil.example/phish")).toBe(false);
    expect(isSafeAskSparkActionHref("javascript:alert(1)")).toBe(false);
    expect(isSafeAskSparkActionHref("https://evil.example")).toBe(false);

    // Non-store general answer returns zero chips
    expect(
      deriveAskSparkActionChips(
        [{ tool: "get_program_kpis", label: "Program KPIs", link: "/client-dashboard" }],
        "Total consumers sampled rose 18% this quarter.",
        "Spark Demo Beverage",
      ),
    ).toEqual([]);

    // Actionable OOS store recommendation emits up to 4 safe deduplicated chips
    const chips = deriveAskSparkActionChips(
      [
        {
          tool: "get_recommended_next_actions",
          label: "Recommended next actions",
          link: "/client-dashboard#recommended-actions",
        },
      ],
      "Restock [Whole Foods #104](/stores/wfm-104) before weekend demos — sold out of Citrus Spark 12oz. [Schedule](/requests/create?venue=Whole+Foods+%23104) or [Evil](javascript:alert(1)).",
      "Spark Demo Beverage",
    );
    expect(chips.length).toBeGreaterThanOrEqual(3);
    expect(chips.length).toBeLessThanOrEqual(4);
    expect(chips.every((c) => isSafeAskSparkActionHref(c.href))).toBe(true);
    expect(chips.map((c) => c.kind)).toContain("wave");
    expect(chips.map((c) => c.kind)).toContain("store_profile");
    expect(chips.map((c) => c.kind)).toContain("buyer_pack");
    expect(chips.map((c) => c.kind)).toContain("rmm_email");

    const chatSrc = readRepo("src/components/ai/BrandChatPanel.tsx");
    const modalSrc = readRepo("src/components/ai/AskAiModal.tsx");
    for (const src of [chatSrc, modalSrc]) {
      expect(src).toContain("deriveAskSparkActionChips");
      expect(src).toContain('data-testid="ask-spark-action-chips"');
    }
  });

  it("Item 4: strips DaisyUI classes from Field Marketing & Job Board surfaces and upgrades ProgramSwitch to LeafTabs", () => {
    const planFormSrc = readRepo("src/field/FieldMarketingPlanForm.tsx");
    const fieldSrc = readRepo("src/field/FieldMarketing.tsx");
    const boardSrc = readRepo("src/field/JobBoardPanel.tsx");
    const switchSrc = readRepo("src/field/ProgramSwitch.tsx");

    for (const src of [planFormSrc, boardSrc]) {
      expect(src).not.toContain("input-bordered");
      expect(src).not.toContain("textarea-bordered");
      expect(src).not.toContain("btn-primary");
      expect(src).not.toContain("badge-ghost");
    }
    expect(fieldSrc).toContain("<LeafTabs");
    expect(fieldSrc).not.toContain('className="pill-group');
    expect(switchSrc).toContain("<LeafTabs");
    expect(switchSrc).not.toContain('className="pill-group');
  });

  it("Item 5: hydrates Client & Admin Approvals in 1 POST with admin-gated opsCleanRecapQueue, LeafTabs & keyboard footer", () => {
    const clientQ = readRepo("src/api/queries/ClientApprovalsOverviewQuery.ts");
    expect(clientQ).toContain("query ClientApprovalsOverviewQuery");
    expect(clientQ).toContain("recapListKinds");
    expect(clientQ).toContain("recaps(");
    expect(clientQ).toContain("customRecaps(");

    const adminQ = readRepo("src/api/queries/AdminApprovalsOverviewQuery.ts");
    expect(adminQ).toContain("query AdminApprovalsOverviewQuery");
    expect(adminQ).toContain("queueRequests: requests(");
    expect(adminQ).toContain("decidedRequests: requests(");
    expect(adminQ).toContain("@include(if: $includeOpsCleanQueue)");

    const clientSrc = readRepo("src/components/pages/approvals/SparkClientApprovals.tsx");
    const adminSrc = readRepo("src/components/pages/approvals/SparkApprovals.tsx");
    expect(clientSrc).toContain("ClientApprovalsOverviewHydrator");
    expect(clientSrc).toContain('data-testid="approvals-keyboard-triage-footer"');
    expect(clientSrc).toContain("<LeafTabs");
    expect(clientSrc).not.toContain('className="pill-group');

    expect(adminSrc).toContain("AdminApprovalsOverviewHydrator");
    expect(adminSrc).toContain('data-testid="approvals-keyboard-triage-footer"');
    expect(adminSrc).toContain("<LeafTabs");
    expect(adminSrc).not.toContain('className="pill-group');
  });

  it("Item 6: batches JobDetail & MasterTracker cold mounts behind composite hydrators and defers modal/catalog queries", () => {
    const jobQ = readRepo("src/api/queries/JobDetailOverviewQuery.ts");
    expect(jobQ).toContain("query JobDetailOverviewQuery");
    expect(jobQ).toContain("jobApplications(jobId: $jobId)");
    expect(jobQ).toContain("invitedGroupsByJob");

    const trackerQ = readRepo("src/api/queries/MasterTrackerOverviewQuery.ts");
    expect(trackerQ).toContain("query MasterTrackerOverviewQuery");
    expect(trackerQ).toContain("requests(first: $first");
    expect(trackerQ).toContain("trackerStatusCounts(filters: $countsFilters");

    const jobSrc = readRepo("src/components/pages/jobs/SparkJobDetail.tsx");
    expect(jobSrc).toContain("JobDetailOverviewHydrator");
    expect(jobSrc).toContain("<LeafTabs");

    const trackerSrc = readRepo("src/requests/MasterTracker.tsx");
    expect(trackerSrc).toContain("MasterTrackerOverviewHydrator");
    expect(trackerSrc).toContain("buildTrackerCountsFilters");
    expect(trackerSrc).toContain("buildTrackerListFilters");
  });

  it("Item 7: syncs store triage state across SparkStoreProfile & StoreSheet and upgrades profile charts/meters", () => {
    const mem = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    });
    vi.stubGlobal("window", {
      localStorage: globalThis.localStorage,
      dispatchEvent: () => true,
    });

    const tenantId = "tenant-w27";
    const key = "store:wfm-104";
    expect(actionTriageStorageKey(tenantId)).toContain(tenantId);
    expect(isActionTriaged(readActionTriageState(tenantId), key)).toBe(false);

    markActionDone(tenantId, key);
    expect(isActionTriaged(readActionTriageState(tenantId), key)).toBe(true);

    restoreAction(tenantId, key);
    expect(isActionTriaged(readActionTriageState(tenantId), key)).toBe(false);

    snoozeAction(tenantId, key, 7);
    expect(isActionTriaged(readActionTriageState(tenantId), key)).toBe(true);

    const profileSrc = readRepo("src/components/pages/store/SparkStoreProfile.tsx");
    expect(profileSrc).toContain('data-testid="store-profile-triage-bar"');
    expect(profileSrc).toContain("<LeafTabs");
    expect(profileSrc).toContain("<TableHairlineMeter");
    expect(profileSrc).not.toContain('className="pill-group');

    const sheetSrc = readRepo("src/components/store/StoreSheet.tsx");
    expect(sheetSrc).toContain('data-testid="store-sheet-triage-bar"');
    expect(sheetSrc).toContain("recommendedActionsTriage");
  });

  it("Item 8, Dual E2E Mocks & What's New: ships SparkReceipts split-pane cockpit, syncs both E2E fixtures, and keeps 2026-12-13s65 client-safe", () => {
    const receiptsSrc = readRepo("src/components/pages/receipts/SparkReceipts.tsx");
    expect(receiptsSrc).toContain('data-testid="receipts-precheck-kpi-band"');
    expect(receiptsSrc).toContain('data-testid="receipts-split-pane-cockpit"');
    expect(receiptsSrc).toContain('data-testid="receipts-view-toggle"');
    expect(receiptsSrc).toContain("<LeafTabs");
    expect(receiptsSrc).not.toContain('className="pill-group');

    const mockGql = readRepo("e2e/fixtures/mockGraphql.ts");
    const r2Mocks = readRepo("e2e/fixtures/sprintR2Mocks.ts");
    for (const opName of [
      "ProgramReportOverviewQuery",
      "ClientApprovalsOverviewQuery",
      "AdminApprovalsOverviewQuery",
      "JobDetailOverviewQuery",
      "MasterTrackerOverviewQuery",
    ] as const) {
      expect(mockGql, `mockGraphql.ts missing ${opName}`).toContain(opName);
      expect(r2Mocks, `sprintR2Mocks.ts missing ${opName}`).toContain(opName);
    }

    expect(LATEST_CLIENT_WHATS_NEW_ID).toBe("2026-12-13s65");
    expect(LATEST_STAFF_WHATS_NEW_ID).toBe("2026-12-13s65o");
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s65")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s65o" && e.staffOnly)).toBe(true);

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-13s65");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});

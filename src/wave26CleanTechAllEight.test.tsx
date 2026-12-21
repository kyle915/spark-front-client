import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildRmmActionMailto,
  buildSingleDoorWaveHref,
  countActiveTriaged,
  isActionTriaged,
  markActionDone,
  readActionTriageState,
  restoreAction,
  snoozeAction,
} from "@/components/pages/client-dashboard/recommendedActionsTriage";
import { TableHairlineMeter } from "@/components/pages/reports/TableHairlineMeter";
import { Card, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CHECKIN_CLASSES,
  checkinAccentVars,
  card as legacyCardStyle,
  wrap as legacyWrapStyle,
} from "@/components/pages/checkin/checkinStyles";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { WHATS_NEW } from "@/layout/whatsNew";

const REPO_ROOT = resolve(__dirname, "..");
const readRepo = (relPath: string): string =>
  readFileSync(resolve(REPO_ROOT, relPath), "utf8");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Wave 26 — All 8 Clean-Tech Upgrades", () => {
  it("Item 1: compiles & wires composite ClientHomeOverviewQuery and AdminInsightsOverviewQuery with top-of-chain E2E dual mocks", () => {
    const clientQuery = readRepo("src/api/queries/ClientHomeOverviewQuery.ts");
    expect(clientQuery).toContain("query ClientHomeOverviewQuery");
    expect(clientQuery).toContain("tenantChannelSplit(");
    expect(clientQuery).toContain("tenantConversionKpis(");
    expect(clientQuery).not.toContain("tenantWeeklySummary(");
    expect(clientQuery).not.toContain("clientSignalCounts(");
    expect(clientQuery).not.toContain("programPacing(");
    expect(clientQuery).not.toContain("activationPlans(");

    const adminQuery = readRepo("src/api/queries/AdminInsightsOverviewQuery.ts");
    expect(adminQuery).toContain("query AdminInsightsOverviewQuery");
    expect(adminQuery).toContain("tenantActivationBreakdown(");
    expect(adminQuery).toContain("tenantFieldCadence(");
    expect(adminQuery).toContain("tenantKpiComparison(");
    expect(adminQuery).toContain("tenantSkuPulse(");
    expect(adminQuery).toContain("tenantWhatChanged(");
    expect(adminQuery).toContain("tenantCallouts(");
    expect(adminQuery).toContain("monthHighlight(");

    const clientDash = readRepo(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(clientDash).toContain("ClientHomeOverviewQuery");
    expect(clientDash).toContain("ClientOverviewHydrator");

    const insights = readRepo(
      "src/components/pages/insights/SparkInsights.tsx",
    );
    expect(insights).toContain("AdminInsightsOverviewQuery");
    expect(insights).toContain("AdminInsightsHydrator");

    // Both Playwright E2E fixtures must handle both composite queries BEFORE substring fallbacks
    const mockGraphql = readRepo("e2e/fixtures/mockGraphql.ts");
    const idxClientMock = mockGraphql.indexOf('op === "ClientHomeOverviewQuery"');
    const idxAdminMock = mockGraphql.indexOf('op === "AdminInsightsOverviewQuery"');
    const idxStoreInsightsFallback = mockGraphql.indexOf(
      'op === "TenantStoreInsightsQuery"',
    );
    expect(idxClientMock).toBeGreaterThan(0);
    expect(idxAdminMock).toBeGreaterThan(idxClientMock);
    expect(idxAdminMock).toBeLessThan(idxStoreInsightsFallback);

    const sprintMocks = readRepo("e2e/fixtures/sprintR2Mocks.ts");
    const idxSprintClient = sprintMocks.indexOf(
      'operationName === "ClientHomeOverviewQuery"',
    );
    const idxSprintAdmin = sprintMocks.indexOf(
      'operationName === "AdminInsightsOverviewQuery"',
    );
    const idxSprintSnapshot = sprintMocks.indexOf(
      'operationName === "ClientProgramSnapshotQuery"',
    );
    expect(idxSprintClient).toBeGreaterThan(0);
    expect(idxSprintAdmin).toBeGreaterThan(idxSprintClient);
    expect(idxSprintAdmin).toBeLessThan(idxSprintSnapshot);
  });

  it("Item 2: supports localStorage Done/Snooze triage, +Wave links, RMM mailto drafts, and unified 5-tab Recommended Actions Workbench", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    const tenantId = "tenant-w26";
    const now = 1_797_000_000_000;

    expect(readActionTriageState(tenantId)).toEqual({});
    const afterDone = markActionDone(tenantId, "rec-1", now);
    expect(isActionTriaged(afterDone, "rec-1", now)).toBe(true);
    expect(countActiveTriaged(afterDone, now)).toBe(1);

    const afterSnooze = snoozeAction(tenantId, "rec-2", 7, now);
    expect(isActionTriaged(afterSnooze, "rec-2", now + 1000)).toBe(true);
    expect(
      isActionTriaged(afterSnooze, "rec-2", now + 8 * 24 * 60 * 60 * 1000),
    ).toBe(false);
    expect(countActiveTriaged(afterSnooze, now + 1000)).toBe(2);

    const afterRestore = restoreAction(tenantId, "rec-1");
    expect(isActionTriaged(afterRestore, "rec-1", now + 1000)).toBe(false);
    expect(countActiveTriaged(afterRestore, now + 1000)).toBe(1);

    expect(buildSingleDoorWaveHref("s104", "Whole Foods #104")).toContain(
      "/account-map?wave=1&waveStores=s104",
    );
    expect(buildSingleDoorWaveHref(null, "Whole Foods #104")).toBe(
      "/requests/create?venue=Whole%20Foods%20%23104",
    );

    const mailto = buildRmmActionMailto({
      brandName: "Liquid Death",
      storeLabel: "Whole Foods #104",
      categoryLabel: "Restock",
      summary: "Zero facings reported during Saturday sampling.",
    });
    expect(mailto.startsWith("mailto:?subject=")).toBe(true);
    expect(decodeURIComponent(mailto)).toContain("Liquid Death");
    expect(decodeURIComponent(mailto)).toContain("Whole Foods #104");

    const wb = readRepo(
      "src/components/pages/client-dashboard/ClientRecommendedActionsWorkbench.tsx",
    );
    expect(wb).toContain('data-testid="client-recommended-actions-workbench"');
    expect(wb).toContain('data-testid="client-field-signals-ledger"');
    expect(wb).toContain("Recommended next actions");
    expect(wb).toContain("OOS Fix");
    expect(wb).toContain("Buyer Activity");
    expect(wb).toContain("Draft RMM email");
    expect(wb).toContain("+ Wave");
  });

  it("Item 3: brings Admin /today and /insights cockpits onto hairline KPI bands, status pills, and LeafTabs", () => {
    const today = readRepo("src/components/pages/today/SparkToday.tsx");
    expect(today).toContain('data-testid="today-ops-queue-pills"');
    expect(today).toContain('data-testid="today-kpi-band"');
    expect(today).toContain("<LeafTabs");
    expect(today).not.toContain("spark-bento");
    expect(today).not.toContain("pill-group");
    expect(today).toContain("space-y-5 w-full");
    expect(today).toContain("Today, on the ground");
    expect(today).toContain("lg:h-[calc(100dvh-290px)]");

    const insights = readRepo(
      "src/components/pages/insights/SparkInsights.tsx",
    );
    expect(insights).toContain("<LeafTabs");
    expect(insights).not.toContain("pill-group");
    expect(insights).toContain("space-y-4 lg:space-y-5 w-full");

    const execStrip = readRepo(
      "src/components/insights/ExecutiveInsightsStrip.tsx",
    );
    expect(execStrip).toContain("divide-spark-hairline");
  });

  it("Item 4: replaces behind-text table fill boxes with 2px GPU scaleX TableHairlineMeter across all 6 financial/inventory pages", () => {
    const html = renderToStaticMarkup(
      <TableHairlineMeter pct={64} name="total-cost" tone="ok" align="right" />,
    );
    expect(html).toContain('data-magnitude-bar="total-cost"');
    expect(html).toContain("h-[2px]");
    expect(html).toContain("scaleX(0.64)");
    expect(html).toContain("origin-right");

    const sixPages = [
      "src/pilot/BuyerReportPage.tsx",
      "src/pilot/DemoCostsPage.tsx",
      "src/pilot/RetailerPosPage.tsx",
      "src/pilot/RoiPacingPage.tsx",
      "src/components/pages/reports/ClientRebatesPage.tsx",
      "src/components/pages/inventory/SparkInventory.tsx",
    ];
    for (const file of sixPages) {
      const src = readRepo(file);
      expect(src, `${file} should use TableHairlineMeter`).toContain(
        "<TableHairlineMeter",
      );
      expect(
        src,
        `${file} should have zero behind-text inset-y magnitude fills`,
      ).not.toMatch(/data-magnitude-bar=[\s\S]{0,120}inset-y-(?:0\.5|1)/);
    }
  });

  it("Item 5: repairs ui/card & ui/dialog close button, re-tokens ui primitives, and modularizes src/styles/* partials", () => {
    const cardHtml = renderToStaticMarkup(
      <Card>
        <CardDescription>Summary</CardDescription>
      </Card>,
    );
    expect(cardHtml).toContain("bg-spark-surface");
    expect(cardHtml).toContain("border-spark-hairline");
    expect(cardHtml).not.toContain("bg-card");
    expect(cardHtml).not.toContain("outline-border");

    const dialogHtml = renderToStaticMarkup(
      <Dialog open={true} onOpenChange={() => {}}>
        <DialogContent>
          <DialogTitle>Confirm</DialogTitle>
          <DialogDescription>Details</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(dialogHtml).toContain('role="dialog"');
    expect(dialogHtml).toContain('aria-modal="true"');
    expect(dialogHtml).toContain('aria-label="Close dialog"');
    expect(dialogHtml).toContain('type="button"');
    expect(dialogHtml).toContain("bg-spark-surface");

    const dialogSrc = readRepo("src/components/ui/dialog.tsx");
    expect(dialogSrc).toContain("DialogContext");
    expect(dialogSrc).toContain("ctx?.onOpenChange(false)");

    const badgeSrc = readRepo("src/components/ui/badge.tsx");
    expect(badgeSrc).not.toContain("bg-gray-100");
    expect(badgeSrc).toContain("bg-spark-surface-2");

    const inputSrc = readRepo("src/components/ui/input.tsx");
    expect(inputSrc).not.toContain("border-input");
    expect(inputSrc).toContain("border-spark-border");

    const tableSrc = readRepo("src/components/ui/table.tsx");
    expect(tableSrc).not.toContain("bg-muted/50");
    expect(tableSrc).toContain("bg-spark-surface-2/60");

    const indexCss = readRepo("src/index.css");
    expect(indexCss).toContain('@import "./styles/tokens.css";');
    expect(indexCss).toContain('@import "./styles/shell.css";');
    expect(indexCss).toContain('@import "./styles/recap-doc.css";');
    expect(indexCss).toContain('@import "./styles/print.css";');
  });

  it("Item 6 & Item 7: adds archival leave-behind @media print, 60s HappeningTodayBanner pulse, and Tailwind v4 paper/Spark token sweep", () => {
    const printCss = readRepo("src/styles/print.css");
    expect(printCss).toContain("@media print");
    expect(printCss).toContain("break-inside: avoid");
    expect(printCss).toContain("[data-public-leavebehind");
    expect(printCss).toContain("[data-no-print");

    const tokensCss = readRepo("src/styles/tokens.css");
    expect(tokensCss).toContain("--color-recap-text");
    expect(tokensCss).toContain("--color-recap-muted");
    expect(tokensCss).toContain("--color-recap-border");

    const leaveBehinds = [
      ["src/public/reports/PublicCampaignReport.tsx", "campaign-report"],
      ["src/public/pitch/PublicPitch.tsx", "pitch-deck"],
      ["src/public/store/PublicStoreDossier.tsx", "store-dossier"],
      ["src/public/billing/PublicInvoice.tsx", "invoice"],
    ] as const;
    for (const [file, kind] of leaveBehinds) {
      const src = readRepo(file);
      expect(src).toContain(`data-public-leavebehind="${kind}"`);
      expect(src).toContain("data-no-print");
    }

    const pitchSrc = readRepo("src/public/pitch/PublicPitch.tsx");
    expect(pitchSrc).toContain("text-recap-muted");
    expect(pitchSrc).toContain("text-recap-text");
    expect(pitchSrc).toContain("border-recap-border");

    const happeningSrc = readRepo(
      "src/components/pages/client-dashboard/HappeningTodayBanner.tsx",
    );
    expect(happeningSrc).toContain("useVisibilityInterval");
    expect(happeningSrc).toContain("60_000");
    expect(happeningSrc).toContain('data-testid="happening-today-live-pulse"');
  });

  it("Item 8 & What's New: migrates BA check-in chrome onto .spark-checkin-* CSS classes and publishes 2026-12-13s64 release notes", () => {
    expect(CHECKIN_CLASSES.shell).toContain("spark-checkin-shell");
    expect(CHECKIN_CLASSES.card).toBe("spark-checkin-card");
    expect(CHECKIN_CLASSES.primaryBtn).toBe("spark-checkin-btn-primary");
    expect(CHECKIN_CLASSES.secondaryBtn).toBe("spark-checkin-btn-secondary");
    expect(legacyCardStyle.background).toBe("#fff");
    expect(legacyWrapStyle.minHeight).toBe("100dvh");

    const vars = checkinAccentVars("#ffffff") as Record<string, string>;
    expect(vars["--checkin-btn-bg"]).toBe("#1c1917");
    expect(vars["--checkin-btn-ink"]).toBe("#ffffff");

    const checkinCss = readRepo(
      "src/components/pages/checkin/checkinPolish.css",
    );
    expect(checkinCss).toContain(".spark-checkin-shell");
    expect(checkinCss).toContain(".spark-checkin-card");
    expect(checkinCss).toContain(".spark-checkin-btn-primary");
    expect(checkinCss).toContain(".spark-checkin-btn-secondary");
    expect(checkinCss).toContain(".spark-checkin-pill-btn");

    const checkinSrc = readRepo(
      "src/components/pages/checkin/SparkCheckin.tsx",
    );
    expect(checkinSrc).toContain("CHECKIN_CLASSES");
    expect(checkinSrc).toContain("checkinAccentVars");

    expect(Boolean(LATEST_CLIENT_WHATS_NEW_ID)).toBe(true);
    expect(Boolean(LATEST_STAFF_WHATS_NEW_ID)).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s64")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s64o")).toBe(true);
  });
});

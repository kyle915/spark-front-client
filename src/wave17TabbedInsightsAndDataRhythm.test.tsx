import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseLazyLoadQuery, mockAuthState } = vi.hoisted(() => ({
  mockUseLazyLoadQuery: vi.fn(),
  mockAuthState: {
    tenantId: "tenant-1",
    tenantSlug: "brew-dr-kombucha",
    tenantMeta: {
      logo: null,
      requestUrlName: "Brew Dr. Kombucha",
      checkinCode: null,
    },
  },
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: (selector?: (s: typeof mockAuthState) => unknown) =>
    selector ? selector(mockAuthState) : mockAuthState,
}));

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: mockUseLazyLoadQuery,
  useMutation: () => [vi.fn(), false],
  useRelayEnvironment: () => ({}),
}));

vi.mock("@/api/relay/environment", () => ({
  default: {},
  executeAuthenticatedGraphQL: vi.fn().mockResolvedValue({ data: {} }),
  useWorkspaceEpoch: () => 0,
}));

vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="mock-layout">{children}</div>
  ),
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: "client",
    isClient: true,
    isAdmin: false,
    canToggleRole: false,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: "client",
    isClient: true,
    isAdmin: false,
    canToggleRole: false,
    setRole: vi.fn(),
  }),
}));

vi.mock("@/pilot/SavedViewsDigestBar", () => ({
  SavedViewsDigestBar: () => <div data-testid="mock-saved-views" />,
}));

vi.mock("@/components/pages/reports/RegionalAlertsCard", () => ({
  default: () => null,
}));

vi.mock("@/components/pages/reports/VoiceIntelligencePanel", () => ({
  default: () => null,
}));

import {
  normalizeSharedPeriod,
  periodToPilotPeriodKey,
  periodToScorecardRangeKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import SkuScorecardPage from "@/components/pages/reports/SkuScorecardPage";
import { ShelfVoicePage } from "@/components/pages/reports/ShelfVoicePage";
import { BuyerReportPage } from "@/pilot/BuyerReportPage";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 17 Track B — Tabbed Insights Deep Dive, Shared Period Sync & Data Rhythm", () => {
  beforeEach(() => {
    mockUseLazyLoadQuery.mockReset();
    useReportingPeriodStore.getState().clearPeriod();
  });

  describe("2. Shared reporting period sync & Ask Spark triggers across sub-reports", () => {
    it("normalizes and converts shared reporting periods cleanly", () => {
      expect(normalizeSharedPeriod("30")).toBe("30d");
      expect(normalizeSharedPeriod("90")).toBe("90d");
      expect(normalizeSharedPeriod("180")).toBe("180d");
      expect(normalizeSharedPeriod("ytd")).toBe("ytd");
      expect(normalizeSharedPeriod("custom")).toBeNull();
      expect(normalizeSharedPeriod("all")).toBeNull();

      expect(periodToScorecardRangeKey("30d", "90")).toBe("30");
      expect(periodToScorecardRangeKey("180d", "90")).toBe("180");
      expect(periodToScorecardRangeKey("ytd", "90")).toBe("ytd");
      expect(periodToScorecardRangeKey(null, "90")).toBe("90");

      expect(periodToPilotPeriodKey("30d", "90d")).toBe("30d");
      expect(periodToPilotPeriodKey("ytd", "90d")).toBe("ytd");
      expect(periodToPilotPeriodKey(null, "90d")).toBe("90d");
    });

    it("hydrates SkuScorecardPage from shared reportingPeriodStore unless URL ?range= overrides, and renders Ask Spark button", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        tenantSkuScorecard: {
          totalSkus: 0,
          totalDemos: 0,
          totalSamples: 0,
          totalUnitsSold: 0,
          unattributedUnitsSold: 0,
          items: [],
        },
      });

      useReportingPeriodStore.getState().setPeriod("30d");
      const syncedHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/reports/sku-scorecard"]}>
          <SkuScorecardPage />
        </MemoryRouter>,
      );
      expect(syncedHtml).toContain("Reports · Last 30 days");
      expect(syncedHtml).toContain('data-testid="sku-scorecard-ask-spark-btn"');
      expect(syncedHtml).toContain("Ask Spark");

      // Explicit URL ?range= takes precedence over stored session period
      const urlOverrideHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/reports/sku-scorecard?range=ytd"]}>
          <SkuScorecardPage />
        </MemoryRouter>,
      );
      expect(urlOverrideHtml).toContain("Reports · Year to date");
    });

    it("hydrates ShelfVoicePage from shared reportingPeriodStore unless URL ?period=/?range= overrides, and renders Ask Spark button", () => {
      mockUseLazyLoadQuery.mockReturnValue({ shelfVoiceHub: null });

      useReportingPeriodStore.getState().setPeriod("ytd");
      const syncedHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/shelf-voice"]}>
          <ShelfVoicePage />
        </MemoryRouter>,
      );
      expect(syncedHtml).toContain("spark-leaf-tab-btn");
      expect(syncedHtml).toMatch(/aria-selected="true"[^>]*><span>YTD<\/span>/);
      expect(syncedHtml).toContain('data-testid="shelf-voice-ask-spark-btn"');

      const urlOverrideHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/shelf-voice?period=30d"]}>
          <ShelfVoicePage />
        </MemoryRouter>,
      );
      expect(urlOverrideHtml).toContain("spark-leaf-tab-btn");
      expect(urlOverrideHtml).toMatch(
        /aria-selected="true"[^>]*><span>30 days<\/span>/,
      );
    });

    it("hydrates BuyerReportPage from shared reportingPeriodStore unless URL ?range=/?period= overrides", () => {
      mockUseLazyLoadQuery.mockReturnValue({
        workspaceOverview: null,
        weeklyBuyerStoreReport: null,
        storeRecommendationActions: [],
      });

      useReportingPeriodStore.getState().setPeriod("30d");
      const syncedHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/buyer-report"]}>
          <BuyerReportPage />
        </MemoryRouter>,
      );
      expect(syncedHtml).toContain("spark-leaf-tab-btn");
      expect(syncedHtml).toMatch(
        /aria-selected="true"[^>]*><span>30 days<\/span>/,
      );

      useReportingPeriodStore.getState().clearPeriod();
      const defaultHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/buyer-report"]}>
          <BuyerReportPage />
        </MemoryRouter>,
      );
      expect(defaultHtml).toContain("spark-leaf-tab-btn");
      expect(defaultHtml).toMatch(/aria-selected="true"[^>]*><span>All<\/span>/);
    });

    it("wires useReportingPeriodStore and dispatchOpenAskSpark across all 4 reporting surfaces", () => {
      const skuSrc = readSrc("src/components/pages/reports/SkuScorecardPage.tsx");
      const shelfSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
      const buyerSrc = readSrc("src/pilot/BuyerReportPage.tsx");
      const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");

      for (const [name, src] of [
        ["SkuScorecardPage", skuSrc],
        ["ShelfVoicePage", shelfSrc],
        ["BuyerReportPage", buyerSrc],
        ["SparkReports", reportsSrc],
      ] as const) {
        expect(src, name).toContain("useReportingPeriodStore");
        expect(src, name).toContain("normalizeSharedPeriod");
        expect(src, name).not.toMatch(/\bSparkles\b/);
      }

      expect(skuSrc).toContain("periodToScorecardRangeKey");
      expect(reportsSrc).toContain("periodToScorecardRangeKey");
      expect(shelfSrc).toContain("periodToPilotPeriodKey");
      expect(buyerSrc).toContain("periodToPilotPeriodKey");

      expect(skuSrc).toContain('data-testid="sku-scorecard-ask-spark-btn"');
      expect(skuSrc).toContain("dispatchOpenAskSpark(");
      expect(skuSrc).toContain("MessageSquare");

      expect(shelfSrc).toContain('data-testid="shelf-voice-ask-spark-btn"');
      expect(shelfSrc).toContain("dispatchOpenAskSpark(");
      expect(shelfSrc).toContain("MessageSquare");
    });
  });

  describe("3. Unified data-card rhythm, 11px typography floor & layout-matched skeletons", () => {
    it("defines .spark-data-card and .spark-sticky-horizon utilities in src/index.css", () => {
      const css = readSrc("src/index.css");

      expect(css).toContain(".spark-data-card");
      expect(css).toContain("padding: 1.25rem;");
      expect(css).toContain("@media (min-width: 640px)");
      expect(css).toContain("padding: 1.5rem;");

      expect(css).toContain(".spark-sticky-horizon");
      // A plain ground and a line under it, not a frosted panel
      expect(css).toMatch(
        /\.spark-sticky-horizon \{\s*background: var\(--spark-bg\);\s*border-bottom: 1px solid/,
      );
    });

    it("lifts residual sub-12px labels to 12px in SkuScorecardPage (LeaderPill) and AdminAiSpendCard", () => {
      const skuSrc = readSrc("src/components/pages/reports/SkuScorecardPage.tsx");
      const spendSrc = readSrc("src/components/settings/AdminAiSpendCard.tsx");

      expect(skuSrc).not.toContain("text-[10px]");
      expect(skuSrc).not.toContain("text-[11px]");
      expect(skuSrc).toContain("const LeaderPill");
      const leaderIdx = skuSrc.indexOf("const LeaderPill");
      expect(skuSrc.slice(leaderIdx, leaderIdx + 260)).toContain("text-xs");

      expect(spendSrc).not.toContain("text-[10px]");
      expect(spendSrc).not.toContain("text-[11px]");
      expect(spendSrc).not.toContain("fontSize: 10");
      expect(spendSrc).not.toContain("fontSize: 11");
      expect(spendSrc).toContain("mono text-xs");
      expect(spendSrc).toContain("fontSize: 12");
    });

    it("harmonizes card padding in ShelfVoicePage and adds layout-matched skeletons in SparkReports", () => {
      const shelfSrc = readSrc("src/components/pages/reports/ShelfVoicePage.tsx");
      const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");

      expect(shelfSrc).toContain("spark-card p-5 sm:p-6");
      expect(reportsSrc).toContain("ReportChartsGridSkeleton");
      expect(reportsSrc).toContain("ReportPhotoGridSkeleton");
      expect(reportsSrc).toContain("<PanelSkeleton label=\"Loading competitor mentions\"");
      expect(reportsSrc).toContain("<PanelSkeleton label=\"Loading regional product demand\"");
    });
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Target } from "lucide-react";
import { RequestQuickPeekSheet } from "@/requests/RequestQuickPeekSheet";
import { formatStoreDossierBrief } from "@/public/store/storeDossierBriefHelpers";
import {
  filterBuyerReportRows,
  formatBuyerReportActionBrief,
} from "@/pilot/buyerReportBriefHelpers";
import PerformanceInsights from "@/components/pages/dashboard-event/PerformanceInsights";
import { MarketInsightsList } from "@/components/pages/dashboard/MarketInsightsList";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 4 All-Six Spark Upgrades", () => {
  it("Upgrade #1: renders RequestQuickPeekSheet in docked mode and wires Split toggles on SparkApprovals and SparkClientApprovals", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RequestQuickPeekSheet
          mode="docked"
          open
          onOpenChange={vi.fn()}
          item={{
            uuid: "req-1",
            id: "UmVxdWVzdDox",
            reqLabel: "REQ-1042",
            venue: "Whole Foods South Congress",
            dateLabel: "Dec 14 · 12:00 PM",
            statusLabel: "Pending review",
            statusSlug: "pending",
            type: "Retail Sampling",
            requester: "Alex Buyer",
            fullHref: "/request/view/req-1",
            canApprove: true,
          }}
          index={0}
          total={5}
          onStep={vi.fn()}
          onOpenFull={vi.fn()}
          onApprove={vi.fn()}
          onDecline={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('data-testid="request-docked-inspector"');
    expect(html).toContain("REQ-1042");
    expect(html).toContain("Whole Foods South Congress");
    expect(html).toContain("Approve (a)");
    expect(html).toContain("Decline");

    const approvalsSrc = read("src/components/pages/approvals/SparkApprovals.tsx");
    expect(approvalsSrc).toContain('data-testid="approvals-split-inspect-toggle"');
    expect(approvalsSrc).toContain('mode="docked"');

    const clientApprovalsSrc = read(
      "src/components/pages/approvals/SparkClientApprovals.tsx",
    );
    expect(clientApprovalsSrc).toContain(
      'data-testid="client-approvals-split-inspect-toggle"',
    );
    expect(clientApprovalsSrc).toContain('import("@/recap/RecapQuickPeekSheet")');
    expect(clientApprovalsSrc).toContain('import("@/requests/RequestQuickPeekSheet")');
  });

  it("Upgrade #2: formats verified store dossier brief and adds Copy Link, Copy Store Brief, and editorial pull-quotes on PublicStoreDossier", () => {
    const brief = formatStoreDossierBrief(
      "Meadowlark",
      {
        name: "H-E-B Mueller",
        totals: {
          visits: 6,
          consumers: 480,
          unitsSold: 144,
          conversion: 30,
        },
        benchmark: {
          chainName: "H-E-B",
          conversionVsChainPp: 4.5,
          conversionVsBrandPp: 6.2,
        },
        shelfAudit: {
          osaRatePct: 100,
          priceTagRatePct: 100,
          avgFacings: 8,
          latestPrice: "3.99",
        },
        posHalo: {
          available: true,
          baselineAvgUnits: 24,
          demoWeekLiftPct: 72,
          postDemoHaloPct: 31,
        },
        products: [
          { label: "Yuzu Ginger Tonic", samples: 250, sold: 85 },
          { label: "Meyer Lemon Spritz", samples: 230, sold: 59 },
        ],
      },
      "Austin, TX",
    );

    expect(brief).toContain("Meadowlark × H-E-B Mueller (Austin, TX)");
    expect(brief).toContain("6 approved visits");
    expect(brief).toContain("144 units sold (30% conv)");
    expect(brief).toContain("+4.5pp vs H-E-B avg");
    expect(brief).toContain("100% OSA");
    expect(brief).toContain("Demo week +72%");
    expect(brief).toContain("Yuzu Ginger Tonic");

    const dossierSrc = read("src/public/store/PublicStoreDossier.tsx");
    expect(dossierSrc).toContain('data-testid="dossier-copy-link-btn"');
    expect(dossierSrc).toContain('data-testid="dossier-copy-brief-btn"');
    expect(dossierSrc).toContain("editorial-serif italic");
    expect(dossierSrc).toContain("formatEventDate");
  });

  it("Upgrade #3: filters Buyer Report rows, formats action briefs, and wires search + Buyer Deck handoff on BuyerReportPage", () => {
    const sampleRows = [
      {
        storeLabel: "Whole Foods #102 — Domain",
        retailerBanner: "Whole Foods",
        market: "Austin, TX",
        providers: ["Ignite Field"],
        visitCount: 4,
        repObservedUnits: 120,
        adjustedRegisterUnits: 185,
        recommendationSummary: "Rebook 2-demo Q1 wave",
        recommendationId: "f1",
        currentActionType: null,
      },
      {
        storeLabel: "Central Market Westgate",
        retailerBanner: "Central Market",
        market: "Austin, TX",
        providers: ["Ignite Field"],
        visitCount: 2,
        repObservedUnits: 42,
        adjustedRegisterUnits: null,
        recommendationSummary: null,
        recommendationId: null,
        currentActionType: null,
      },
    ];

    expect(filterBuyerReportRows(sampleRows, "", "all")).toHaveLength(2);
    expect(filterBuyerReportRows(sampleRows, "", "recommended")).toHaveLength(1);
    expect(filterBuyerReportRows(sampleRows, "", "needs_decision")).toHaveLength(1);
    expect(filterBuyerReportRows(sampleRows, "", "pos_matched")).toHaveLength(1);
    expect(filterBuyerReportRows(sampleRows, "central market", "all")).toHaveLength(1);

    const brief = formatBuyerReportActionBrief(sampleRows, {
      brandName: "Meadowlark",
      periodStart: "2026-10-01",
      periodEnd: "2026-12-10",
      totalVisits: 6,
      totalSupportedCost: "1450.00",
      retailerFilter: "Whole Foods",
    });

    expect(brief).toContain("Meadowlark — Buyer Store Summary & Action Brief");
    expect(brief).toContain("Whole Foods #102 — Domain");
    expect(brief).toContain("1 POS-matched");
    expect(brief).toContain("Rebook 2-demo Q1 wave");

    const buyerReportSrc = read("src/pilot/BuyerReportPage.tsx");
    expect(buyerReportSrc).toContain('data-testid="buyer-report-search-input"');
    expect(buyerReportSrc).toContain('data-testid="buyer-report-copy-brief-btn"');
    expect(buyerReportSrc).toContain('data-testid="buyer-report-open-buyer-deck-btn"');
    expect(buyerReportSrc).toContain("openStoreSheet");
  });

  it("Upgrade #4: splits BrandViewSwitch off BrandCompare on both Home dashboards and lazy-loads overlays on Billing & Staffing", () => {
    const adminHome = read("src/components/pages/dashboard-event/DashboardEvent.tsx");
    const clientHome = read(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    const brandCompare = read("src/components/brandGroup/BrandCompare.tsx");
    const billing = read("src/components/pages/billing/SparkBilling.tsx");
    const billingModals = read("src/components/pages/billing/SparkBillingModals.tsx");
    const staffing = read("src/components/pages/staffing/SparkStaffingBoard.tsx");

    expect(adminHome).toContain('from "@/components/brandGroup/BrandViewSwitch"');
    expect(adminHome).toContain('import("@/components/brandGroup/BrandCompare")');
    expect(adminHome).not.toContain('from "@/components/brandGroup/BrandCompare"');

    expect(clientHome).toContain('from "@/components/brandGroup/BrandViewSwitch"');
    expect(clientHome).toContain('import("@/components/brandGroup/BrandCompare")');
    expect(clientHome).not.toContain('from "@/components/brandGroup/BrandCompare"');

    expect(brandCompare).toContain('lazy(() => import("@/shared/SparkOverlay"))');
    expect(brandCompare).not.toContain('import SparkOverlay from "@/shared/SparkOverlay"');

    expect(billingModals).toContain('lazy(() => import("@/shared/SparkOverlay"))');
    expect(billing).toContain('lazy(() => import("@/shared/SparkConfirm"))');
    expect(billing).not.toContain('import SparkOverlay from "@/shared/SparkOverlay"');
    expect(billingModals).not.toContain('import SparkOverlay from "@/shared/SparkOverlay"');

    expect(staffing).toContain('lazy(() => import("@/shared/SparkOverlay"))');
    expect(staffing).toContain('lazy(() => import("@/requests/InviteBAModal"))');
    expect(staffing).not.toContain('import InviteBAModal from "@/requests/InviteBAModal"');
  });

  it("Upgrade #5: defers remaining react-chartjs-2 and qrcode.react imports behind lazy wrappers", () => {
    for (const rel of [
      "src/components/pages/reports/CohortAndRepeatSection.tsx",
      "src/components/charts/ConsumerCharts.tsx",
      "src/components/charts/FeedbackThemes.tsx",
      "src/components/ai/TenantKpiCharts.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} must not eagerly import react-chartjs-2`).not.toContain(
        'from "react-chartjs-2"',
      );
      expect(src, `${rel} must not eagerly import sparkChartRegister`).not.toContain(
        'import "@/lib/sparkChartRegister"',
      );
    }

    for (const rel of [
      "src/components/pages/reports/ClientRebatesPage.tsx",
      "src/components/pages/receipts/SparkReceipts.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} must not eagerly import qrcode.react`).not.toContain(
        'from "qrcode.react"',
      );
      expect(src, `${rel} should lazy-load LazyQrCodeCanvas`).toContain(
        "LazyQrCodeCanvas",
      );
    }
  });

  it("Upgrade #6: replaces rainbow pastel grids and shadow-xl legacy shells with neutral hairline ledgers", () => {
    const perfHtml = renderToStaticMarkup(
      <PerformanceInsights
        data={{
          knewAboutBrand: 210,
          knewAboutBrandPercentage: 34.5,
          willingToPurchase: 480,
          willingToPurchasePercentage: 78.2,
          bestMonth: { month: "Nov", eventsCount: 24, consumersCount: 1920 },
          growthRate: 18.4,
        }}
      />,
    );
    expect(perfHtml).toContain('data-testid="performance-insights-ledger"');
    expect(perfHtml).toContain("tab-num");
    expect(perfHtml).not.toContain("bg-purple-50");
    expect(perfHtml).not.toContain("bg-amber-50");

    const listHtml = renderToStaticMarkup(
      <MarketInsightsList
        data={[
          {
            title: "Top Market",
            value: "Austin",
            metric: "32% conversion",
            icon: Target,
            bgColor: "bg-amber-50",
            borderColor: "border-amber-200",
          },
        ]}
      />,
    );
    expect(listHtml).toContain('data-testid="market-insights-ledger"');
    expect(listHtml).not.toContain("bg-amber-50");
    expect(listHtml).not.toContain("border-amber-200");

    const retailDash = read(
      "src/components/pages/dashboard-retail/DashboardRetail.tsx",
    );
    expect(retailDash).not.toContain("bg-pink-50");
    expect(retailDash).not.toContain("bg-blue-50");

    for (const rel of [
      "src/users/CreateUser.tsx",
      "src/events/components/EventCard.tsx",
      "src/requests/components/RequestCard.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should not use shadow-xl`).not.toContain("shadow-xl");
      expect(src, `${rel} should not use backdrop-blur`).not.toContain(
        "backdrop-blur",
      );
      expect(src, `${rel} should use spark-card`).toContain("spark-card");
    }
  });
});

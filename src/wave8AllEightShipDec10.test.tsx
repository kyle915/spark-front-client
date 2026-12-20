import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildUpcomingScheduleBrief,
  buildUpcomingScheduleCsv,
  summarizeUpcomingReadiness,
  type UpcomingBriefRow,
} from "./components/pages/upcoming/upcomingBriefHelpers";
import {
  buildBillingAgingBrief,
  buildInvoicesCsv,
  buildUnbilledRollupCsv,
} from "./components/pages/billing/billingHelpers";
import {
  buildPitchExecutiveBrief,
  buildPitchStoreCsv,
} from "./public/pitch/pitchCsvExport";
import type { PitchPayload } from "./public/pitch/pitchDeckTypes";

const read = (relPath: string) =>
  readFileSync(resolve(process.cwd(), relPath), "utf8");

describe("Wave 8 (Dec 10) — All 8 Operational, Data, AI & Buyer Deck Ship Checks", () => {
  it("wires territory states/chains into TenantCompetitorMentions, TenantProductRegions & consumers", () => {
    const compQ = read("src/api/queries/TenantCompetitorMentionsQuery.ts");
    const regQ = read("src/api/queries/TenantProductRegionsQuery.ts");
    expect(compQ).toContain("$states: [String!]");
    expect(compQ).toContain("$chains: [String!]");
    expect(regQ).toContain("$states: [String!]");
    expect(regQ).toContain("$chains: [String!]");

    for (const file of [
      "src/components/charts/CommentInsights.tsx",
      "src/components/pages/reports/ReportEvidenceStrip.tsx",
      "src/components/pages/reports/ShelfVoicePage.tsx",
    ]) {
      const src = read(file);
      expect(src).toContain("useActiveTerritoryScope");
      expect(src).toContain("territoryFilterArgs");
    }
    const prefetchSrc = read("src/lib/prefetchHotRelayData.ts");
    expect(prefetchSrc).toContain("readCurrentTerritoryFilterArgs");
  });

  it("computes Upcoming Schedule readiness, safe CSV, and paste-ready brief", () => {
    const items: UpcomingBriefRow[] = [
      {
        uuid: "1",
        name: "=Total Wine Austin",
        date: "2026-12-11",
        startRaw: "12:00:00",
        endRaw: "16:00:00",
        location: "100 Main St, Austin, TX",
        market: "Austin",
        stateCode: "TX",
        status: "Booked",
        statusSlug: "booked",
        source: "request",
        hasAddress: true,
        requestType: "Retail Sampling",
        assignedBaCount: 0,
        confirmedBaCount: 0,
        openShiftsCount: 1,
        schedulingStatus: "unstaffed",
        productNames: ["Yuzu Ginger"],
      },
      {
        uuid: "2",
        name: "Kroger Houston",
        date: "2026-12-14",
        startRaw: "14:00:00",
        endRaw: "18:00:00",
        location: "200 Oak Rd, Houston, TX",
        market: "Houston",
        stateCode: "TX",
        status: "Booked",
        statusSlug: "booked",
        source: "event",
        hasAddress: true,
        requestType: "Retail Sampling",
        assignedBaCount: 1,
        confirmedBaCount: 1,
        openShiftsCount: 0,
        schedulingStatus: "confirmed",
        productNames: ["Blood Orange"],
      },
    ];
    const readiness = summarizeUpcomingReadiness(items);
    expect(readiness.total).toBe(2);
    expect(readiness.confirmedOrStaffed).toBe(1);
    expect(readiness.unstaffedOrOpen).toBe(1);
    expect(readiness.openShiftsTotal).toBe(1);

    const csv = buildUpcomingScheduleCsv(items);
    expect(csv).toContain("Date,Time,Event / Retailer,Location");
    expect(csv).toContain("'=Total Wine Austin");

    const brief = buildUpcomingScheduleBrief(items, 30, "TX");
    expect(brief).toContain("Upcoming Schedule Brief");
    expect(brief).toContain("Next 30 days (TX)");
    expect(brief).toContain("Total Wine Austin");

    const upcomingSrc = read("src/components/pages/upcoming/SparkUpcomingEvents.tsx");
    expect(upcomingSrc).toContain("Copy Schedule Brief");
    expect(upcomingSrc).toContain("Export CSV");
    expect(upcomingSrc).toContain("aria-sort");
    expect(upcomingSrc).toContain('data-testid="upcoming-readiness-kpi-band"');
    const listSrc = read("src/components/pages/upcoming/UpcomingList.tsx");
    expect(listSrc).toContain("staffingReadinessLabel");
  });

  it("upgrades Client & Admin Approvals with zero-extra-query briefs, live counts, Bulk Decline & RecapPhotoImg", () => {
    const adminApprovals = read("src/components/pages/approvals/SparkApprovals.tsx");
    expect(adminApprovals).not.toContain("ApprovalsCopyQueueButtonInner");
    expect(adminApprovals).toContain("aria-sort");
    expect(adminApprovals).toContain("<tfoot");

    const clientApprovals = read("src/components/pages/approvals/SparkClientApprovals.tsx");
    expect(clientApprovals).toContain("useSidebarCounts");
    expect(clientApprovals).toContain("RecapPhotoImg");
    expect(clientApprovals).toContain("Copy Approval Brief");
    expect(clientApprovals).toContain("Export CSV");
    expect(clientApprovals).toMatch(/Decline selected|Bulk decline/i);
  });

  it("upgrades Inbox & Client Feedback with territory scoping, / search, Bulk Decline & Feedback CSV", () => {
    const inboxSrc = read("src/components/pages/inbox/SparkInbox.tsx");
    expect(inboxSrc).toContain("useActiveTerritoryScope");
    expect(inboxSrc).toContain("TerritoryScopeBadge");
    expect(inboxSrc).toContain("Copy Triage Brief");
    expect(inboxSrc).toContain("Soonest Event");

    const streamsSrc = read("src/components/pages/inbox/InboxActivityStreams.tsx");
    expect(streamsSrc).toContain("RecapPhotoImg");
    expect(streamsSrc).toContain("Export Feedback CSV");
  });

  it("adds BOM, Tax Amount, Days Overdue, unbilled rollup CSV & aging brief to Billing + store-or-network across pilot pages", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const sampleInvoices = [
      {
        number: "INV-1001",
        status: "sent",
        clientName: "Meadowlark",
        issueDate: "2026-11-01",
        dueDate: "2026-12-01",
        paidAt: null,
        subtotal: "1000.00",
        taxRate: "8.25",
        taxAmount: "82.50",
        total: "1082.50",
        currency: "USD",
        notes: "Q4 activations",
        lineItems: [],
      },
    ];
    const csv = buildInvoicesCsv(sampleInvoices, now);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Tax Amount");
    expect(csv).toContain("Days Overdue");
    expect(csv).toContain("82.50");

    const unbilledCsv = buildUnbilledRollupCsv([
      {
        tenantId: "t-1",
        tenantName: "Meadowlark",
        unbilledEventsCount: 3,
        estimatedRevenue: 975,
        earliestDate: "2026-12-01",
        latestDate: "2026-12-08",
      },
    ]);
    expect(unbilledCsv.startsWith("\uFEFF")).toBe(true);
    expect(unbilledCsv).toContain("Est. Billable (USD)");
    expect(unbilledCsv).toContain("Meadowlark");
    expect(unbilledCsv).toContain("975.00");

    const brief = buildBillingAgingBrief(sampleInvoices, false, now);
    expect(brief).toContain("AR Aging Brief");
    expect(brief).toContain("INV-1001");
    expect(brief).toContain("Meadowlark");
    expect(brief).toContain("OVERDUE 9d");

    const billingSrc = read("src/components/pages/billing/SparkBilling.tsx");
    expect(billingSrc).toContain("aria-sort");
    expect(billingSrc).toContain("<tfoot");
    expect(billingSrc).toContain("Export Unbilled CSV");

    const plansSrc = read("src/pilot/PlansAndBillingPage.tsx");
    expect(plansSrc).toContain("SparkConfirm");
    expect(plansSrc).toContain("SparkPageHeader");
    expect(plansSrc).toContain('"store-or-network"');
    expect(plansSrc).toContain("aria-sort");

    for (const file of [
      "src/pilot/BrandWorkspacePage.tsx",
      "src/pilot/ProviderImportsPage.tsx",
      "src/pilot/FinanceQueuePage.tsx",
    ]) {
      expect(read(file)).toContain('"store-or-network"');
    }
  });

  it("upgrades Rebate Receipts with SparkPageHeader, Table ledger, live onQueueChanged sync & RecapPhotoImg", () => {
    const receiptsSrc = read("src/components/pages/receipts/SparkReceipts.tsx");
    expect(receiptsSrc).toContain("SparkPageHeader");
    expect(receiptsSrc).toContain("RecapPhotoImg");
    expect(receiptsSrc).toContain("onQueueChanged?.()");
    expect(receiptsSrc).toContain("aria-sort");
    expect(receiptsSrc).toContain("<tfoot");
    expect(receiptsSrc).toContain("Copy Rebate Ops Brief");
  });

  it("exports extended Buyer Pitch CSV sections, Executive Brief, sortable tables, final RecapPhotoImg & static map API import", () => {
    const samplePitch: PitchPayload = {
      title: "Meadowlark Q4 Retail Buyer Proof",
      brandName: "Meadowlark",
      periodStart: "2026-10-01",
      periodEnd: "2026-12-10",
      retailerFilter: "Total Wine",
      kpis: {
        storesActivated: 18,
        totalVisits: 42,
        totalSamplesDistributed: 2100,
        repObservedUnits: 840,
        unitsPerDemo: 20,
        conversionPct: 40,
      },
      retailerBreakdown: [
        {
          retailerBanner: "Total Wine",
          storesCount: 18,
          visits: 42,
          samplesDistributed: 2100,
          repObservedUnits: 840,
          adjustedRegisterUnits: 1120,
        },
      ],
      winningSkus: [
        {
          skuName: "Yuzu Ginger 4pk",
          demosCount: 42,
          samplesCount: 1200,
          unitsSold: 520,
          unitsPerDemo: 12.4,
          conversionPct: 43.3,
          sharePct: 61.9,
        },
      ],
      footprint: {
        statesCount: 2,
        marketsCount: 3,
        states: [
          { state: "TX", stores: 12, visits: 30, samples: 1500, repUnits: 620, registerUnits: 800 },
          { state: "FL", stores: 6, visits: 12, samples: 600, repUnits: 220, registerUnits: 320 },
        ],
        topMarkets: [],
      },
      merchandisingLift: {
        available: true,
        auditedVisits: 38,
        secondaryDisplayMultiplier: 1.85,
        placements: [
          {
            level: "cold_box",
            label: "Cold Box Endcap",
            visits: 16,
            unitsSold: 400,
            avgUnitsPerDemo: 25,
            conversionPct: 46.2,
            liftVsAislePct: 85,
          },
        ],
        beforeAfterPairs: [],
      },
      posHalo: {
        available: true,
        baselineAvgUnits: 14,
        demoWeekLiftPct: 142,
        postDemoHaloPct: 38,
        matchedStores: 14,
        weeks: [
          { offset: 0, label: "Demo Wk", avgUnits: 34, totalUnits: 476, storeWeeks: 14, liftPct: 142 },
        ],
      },
      shelfCompliance: {
        available: true,
        auditedVisits: 38,
        unreadVisits: 0,
        onShelfCount: 36,
        notFoundCount: 2,
        unclearCount: 0,
        osaRatePct: 94.7,
        priceTagVisibleCount: 35,
        priceTagRatePct: 92.1,
        avgFacings: 4.5,
        medianPrice: "12.99",
        oosGapsFlagged: 2,
      },
      topStoreWins: [
        {
          storeLabel: "Total Wine Austin #501",
          retailerBanner: "Total Wine",
          market: "Austin, TX",
          visits: 4,
          samplesDistributed: 220,
          repObservedUnits: 98,
          adjustedRegisterUnits: 132,
        },
      ],
    };

    const csv = buildPitchStoreCsv(samplePitch);
    expect(csv).toContain("US State Footprint");
    expect(csv).toContain("TX,12,30,1500,620,800");
    expect(csv).toContain("Velocity by Placement");
    expect(csv).toContain("Cold Box Endcap");
    expect(csv).toContain("POS Halo & Shelf Execution");
    expect(csv).toContain("On-Shelf Availability (OSA) %,94.7");
    expect(csv).toContain("POS Halo Weekly Trajectory");

    const brief = buildPitchExecutiveBrief(samplePitch, "https://client.igniteproductions.co/pitch/tok");
    expect(brief).toContain("Meadowlark Q4 Retail Buyer Proof");
    expect(brief).toContain("18 doors");
    expect(brief).toContain("94.7% OSA");
    expect(brief).toContain("Yuzu Ginger 4pk");
    expect(brief).toContain("https://client.igniteproductions.co/pitch/tok");

    const pitchSrc = read("src/public/pitch/PublicPitch.tsx");
    const pitchPrimitivesSrc = read("src/public/pitch/PitchPrimitives.tsx");
    expect(pitchSrc).toContain("PitchSortTh");
    expect(pitchPrimitivesSrc).toContain("aria-sort");
    expect(pitchSrc).toContain("<tfoot");
    expect(pitchSrc).toContain('aria-label="Switch presentation layout"');
    expect(pitchSrc).toContain("Copy brief");
    expect(pitchSrc).toContain("RecapPhotoImg");

    expect(read("src/components/pages/reports/BuyerProofPackSheet.tsx")).toContain("RecapPhotoImg");
    expect(read("src/components/pages/client-recap/SparkClientRecapDraft.tsx")).toContain("RecapPhotoImg");

    const mapSrc = read("src/components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).not.toContain('import("./accountMapIntelApi")');
    expect(mapSrc).toContain('from "./accountMapIntelApi"');
  });
});

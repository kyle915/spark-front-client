import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  classifyFieldPlanRows,
  filterFieldPlanRows,
  formatRmmFieldPlanBrief,
} from "@/field/fieldMarketingBriefHelpers";
import type { FmEvent, Kpi } from "@/field/fieldMarketingTypes";
import {
  buildSingleInvoiceLineItemsCsv,
  formatInvoiceApSummary,
  formatPaymentFollowUpNote,
  sanitizeInvoiceCsvFilename,
} from "@/components/pages/billing/billingApHelpers";
import {
  buildCampaignActivationsCsv,
  formatCampaignExecutiveBrief,
  formatProgramShareBrief,
} from "@/reports/campaignReportBriefHelpers";
import type { CampaignReportData } from "@/reports/CampaignReportView";
import type { ProgramSharePayload } from "@/public/program/programShare";
import {
  countMissingRecapTiers,
  filterMissingRecapRows,
  formatMissingRecapChaseNote,
  type MissingRecapRowLike,
} from "@/recap/missingRecapsQueueHelpers";
import {
  buildAdminStockCsv,
  buildDemoKitsCsv,
  buildInventoryMovementsCsv,
  countDemoKitFilters,
  filterDemoKits,
  formatOverdueKitChaseBrief,
} from "@/components/pages/inventory/inventoryOpsHelpers";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function makeFmEvent(overrides: Partial<FmEvent> = {}): FmEvent {
  return {
    id: "fm-1",
    market: "miami",
    marketLabel: "Miami",
    managerName: "Alec Aparicio",
    activity: "event_activation",
    activityLabel: "Event activation",
    name: "Wynwood Food Fest",
    startsOn: "2026-12-12",
    days: 1,
    setupDay: false,
    address: "2500 NW 2nd Ave, Miami, FL",
    notes: "Bring chilled cans",
    samplingFormat: "4oz_pour",
    samplingLabel: "4oz pour",
    supportType: "",
    supportLabel: "",
    supportOther: "",
    skuNames: ["Yuzu Ginger"],
    needsFieldSupport: true,
    ambassadorCount: 2,
    supportTimes: "12:00 PM - 4:00 PM",
    startTime: "12:00",
    endTime: "16:00",
    supportScope: "",
    plannedFullCans: 120,
    plannedPourSamples: 300,
    plannedEmails: 40,
    loggedFullCans: null,
    loggedPourSamples: null,
    loggedEmails: null,
    loggedDays: null,
    loggedCases: null,
    status: "draft",
    requestCode: null,
    requestUuid: null,
    requestCancelled: false,
    canBook: true,
    deleteEffect: "remove",
    deletedAt: null,
    deletedByName: "",
    deleteCancelledRequest: false,
    resultsCounted: 0,
    resultsPending: 0,
    ...overrides,
  };
}

describe("Wave 5 — All 6 Upgrades (Field Plans, Billing AP, Public Reports, Missing Recaps, Admin Inventory, Deferred Geo)", () => {
  it("1) classifies, filters, and formats RMM standup briefs on Field Marketing Plans", () => {
    const rows: FmEvent[] = [
      makeFmEvent({
        id: "r1",
        name: "Wynwood Food Fest",
        status: "draft",
        address: "",
      }),
      makeFmEvent({
        id: "r2",
        name: "Houston Music Stop",
        market: "houston",
        marketLabel: "Houston",
        managerName: "Victoria Quintana",
        status: "submitted",
        requestUuid: "req-uuid-2",
        requestCode: "REQ-402",
        loggedPourSamples: 450,
        resultsCounted: 1,
      }),
      makeFmEvent({
        id: "r3",
        name: "Load-in setup",
        setupDay: true,
        status: "submitted",
        requestUuid: "req-uuid-3",
        requestCode: "REQ-403",
      }),
    ];

    const counts = classifyFieldPlanRows(rows);
    expect(counts).toEqual({
      all: 3,
      draft: 1,
      booked: 2,
      needs_results: 1,
      missing_address: 1,
    });

    expect(
      filterFieldPlanRows(rows, { query: "REQ-402", statusFilter: "booked" }).map(
        (r) => r.id,
      ),
    ).toEqual(["r2"]);
    expect(
      filterFieldPlanRows(rows, { query: "", statusFilter: "missing_address" }).map(
        (r) => r.id,
      ),
    ).toEqual(["r1"]);

    const kpis: Kpi[] = [
      {
        key: "pours",
        label: "4oz Pour Samples",
        detail: "",
        target: 3456,
        planned: 1200,
        logged: 450,
        unit: "pours",
      },
    ];
    const brief = formatRmmFieldPlanBrief({
      scopeLabel: "December 2026",
      marketLabel: "Miami",
      managerName: "Alec Aparicio",
      kpis,
      rows,
    });
    expect(brief).toContain("Field Marketing Plan Brief — December 2026 (Miami · Alec Aparicio)");
    expect(brief).toContain("3 activations · 2 booked with Ignite · 1 draft · 1 awaiting results · 1 missing address");
    expect(brief).toContain("4oz Pour Samples: 450 actual / 1,200 planned (target 3,456)");
    expect(brief).toContain("[Needs address]");

    const src = read("src/field/FieldMarketing.tsx");
    expect(src).toContain('data-testid="field-plan-search-input"');
    expect(src).toContain('data-testid="field-plan-copy-brief-btn"');
    expect(src).toContain('lazy(() => import("./FieldMarketingCalendar"))');
    expect(src).toContain('lazy(() => import("./FieldMarketingPlanForm"))');
    expect(src).toContain('lazy(() => import("./PlanResultsSheet"))');
  });

  it("2) builds AP remittance summaries, follow-ups, and formula-safe line-item CSVs for Invoices & Billing", () => {
    const inv = {
      number: "INV-2026-088",
      status: "sent",
      clientName: "=Meadowlark Botanicals",
      issueDate: "2026-11-01",
      dueDate: "2026-12-01",
      currency: "USD",
      notes: "Net 30",
      subtotal: "1200.00",
      taxRate: "0",
      taxAmount: "0.00",
      total: "1200.00",
      lineItems: [
        {
          description: "+Whole Foods Austin 4hr Demo",
          quantity: "3",
          unitPrice: "400.00",
          amount: "1200.00",
        },
      ],
    };

    const now = new Date(2026, 11, 10);
    const summary = formatInvoiceApSummary(inv, {
      shareUrl: "https://client.igniteproductions.co/invoice/tok123",
      now,
    });
    expect(summary).toContain("Invoice INV-2026-088");
    expect(summary).toContain("Overdue · 9d past due");
    expect(summary).toContain("$1,200.00");
    expect(summary).toContain("https://client.igniteproductions.co/invoice/tok123");

    const followUp = formatPaymentFollowUpNote(
      inv,
      "https://client.igniteproductions.co/invoice/tok123",
      now,
    );
    expect(followUp).toContain("INV-2026-088");
    expect(followUp).toContain("9d past due");

    const csv = buildSingleInvoiceLineItemsCsv(inv);
    expect(csv).toContain("'=Meadowlark Botanicals");
    expect(csv).toContain("'+Whole Foods Austin 4hr Demo");
    expect(sanitizeInvoiceCsvFilename("INV-2026/088")).toBe(
      "invoice-inv-2026-088-line-items.csv",
    );

    const publicInvoiceSrc = read("src/public/billing/PublicInvoice.tsx");
    expect(publicInvoiceSrc).toContain("skeleton-block");
    expect(publicInvoiceSrc).toContain('copyButtonTestId="public-invoice-copy-link-btn"');
    expect(publicInvoiceSrc).toContain('data-testid="public-invoice-copy-ap-btn"');
    expect(publicInvoiceSrc).toContain('data-testid="public-invoice-csv-btn"');

    const billingSrc = read("src/components/pages/billing/SparkBilling.tsx");
    expect(billingSrc).toContain('data-testid="billing-copy-ap-summary-btn"');
    expect(billingSrc).toContain('data-testid="billing-export-line-items-csv-btn"');
  });

  it("3) formats Public Program & Campaign Report executive briefs and activations CSV", () => {
    const program: ProgramSharePayload = {
      brand: "Meadowlark Botanicals",
      generatedAt: "2026-12-10T12:00:00Z",
      totals: {
        activations: 42,
        events: 42,
        consumersReached: 3800,
        samplesDistributed: 2500,
        productsSold: 625,
        states: 4,
      },
      markets: [
        { state: "TX", activations: 24, events: 22 },
        { state: "CA", activations: 18, events: 18 },
      ],
      photos: [],
    };
    const programBrief = formatProgramShareBrief(program, {
      shareUrl: "https://client.igniteproductions.co/program/abc",
      stateFilter: "TX",
    });
    expect(programBrief).toContain("Meadowlark Botanicals — Field Program Summary");
    expect(programBrief).toContain("sold 25.0% of samples handed out");
    expect(programBrief).toContain("Market focus: TX (22 events)");

    const report: CampaignReportData = {
      requestId: "req-1",
      brandName: "Meadowlark Botanicals",
      title: "Q4 Texas Retail Push",
      dateRange: "Nov 1 – Dec 10, 2026",
      generatedAt: "2026-12-10T12:00:00Z",
      kpis: {
        events: 12,
        recaps: 12,
        consumersReached: 1400,
        samplesDistributed: 900,
        productsSold: 270,
        cansSold: 270,
        packsSold: 0,
        brandAwareConsumers: 180,
        firstTimeConsumers: 1220,
        willingToPurchase: 340,
        totalEngagements: 1400,
      },
      events: [
        {
          id: "e1",
          name: "=Central Market North Lamar",
          date: "2026-12-05T18:00:00Z",
          locationName: "Central Market",
          city: "Austin",
          state: "TX",
          recapCount: 1,
        },
      ],
      photos: [],
      ambassadors: [],
      highlights: [
        { text: "Shoppers loved the Yuzu Ginger over ice.", source: "Austin, TX" },
      ],
      rebates: {
        submitted: 48,
        validated: 44,
        paid: 40,
        rebatePaid: 160,
        rebateCommitted: 16,
        receiptPurchaseTotal: 420.5,
        redemptionRatePct: 3.1,
      },
    };
    const execBrief = formatCampaignExecutiveBrief(report, {
      shareUrl: "https://client.igniteproductions.co/report/xyz",
    });
    expect(execBrief).toContain("Meadowlark Botanicals — Q4 Texas Retail Push");
    expect(execBrief).toContain("sold 30.0% of samples handed out");
    expect(execBrief).toContain("Verified rebates: 48 submitted");
    expect(execBrief).toContain("Shoppers loved the Yuzu Ginger over ice.");

    const csv = buildCampaignActivationsCsv(report);
    expect(csv).toContain("'=Central Market North Lamar");
    expect(csv).toContain("2026-12-05,Central Market,Austin,TX,1");

    const pubProgramSrc = read("src/public/program/PublicProgram.tsx");
    expect(pubProgramSrc).toContain('copyButtonTestId="public-program-copy-link-btn"');
    expect(pubProgramSrc).toContain('data-testid="public-program-copy-brief-btn"');
    expect(pubProgramSrc).toContain('data-testid="public-program-market-pills"');

    const pubReportSrc = read("src/public/reports/PublicCampaignReport.tsx");
    expect(pubReportSrc).toContain('data-testid="public-report-copy-brief-btn"');
    expect(pubReportSrc).toContain('data-testid="public-report-activations-csv-btn"');

    const adminReportSrc = read("src/reports/CampaignReportAdminView.tsx");
    expect(adminReportSrc).toContain('data-testid="admin-report-copy-brief-btn"');
    expect(adminReportSrc).toContain('data-testid="admin-report-activations-csv-btn"');
  });

  it("4) counts overdue tiers, filters rows, and formats BA chase notes on Missing Recaps", () => {
    const rows: MissingRecapRowLike[] = [
      {
        eventUuid: "e1",
        eventName: "Total Wine Austin",
        venue: "Total Wine #402",
        stateCode: "TX",
        hoursOverdue: 96,
        suggestedWalkupAttach: null,
        assignedAmbassadors: [
          {
            ambassadorEventUuid: "ae1",
            ambassadorUuid: "a1",
            name: "Maya Lin",
            email: "maya@example.com",
          },
        ],
      },
      {
        eventUuid: "e2",
        eventName: "Binny's Chicago",
        venue: "Binny's Lincoln Park",
        stateCode: "IL",
        hoursOverdue: 30,
        suggestedWalkupAttach: { orphanEventName: "Binny's walkup" },
        assignedAmbassadors: [],
      },
    ];

    expect(countMissingRecapTiers(rows)).toEqual({
      all: 2,
      critical_72h: 1,
      overdue_24h: 2,
      unassigned: 1,
      walkup_match: 1,
    });
    expect(
      filterMissingRecapRows(rows, { query: "maya", tier: "critical_72h" }).map(
        (r) => r.eventUuid,
      ),
    ).toEqual(["e1"]);
    expect(
      filterMissingRecapRows(rows, { query: "", tier: "walkup_match" }).map(
        (r) => r.eventUuid,
      ),
    ).toEqual(["e2"]);

    const chase = formatMissingRecapChaseNote({
      baName: "Maya Lin",
      venueLabel: "Total Wine #402",
      shiftDateLabel: "Dec 6, 2026",
      hoursOverdue: 96,
      stateCode: "TX",
    });
    expect(chase).toContain("Hi Maya");
    expect(chase).toContain("Total Wine #402 (TX)");
    expect(chase).toContain("4d overdue");

    const src = read("src/recap/SparkRecapsMissing.tsx");
    expect(src).toContain('data-testid="missing-recaps-search-input"');
    expect(src).toContain('data-testid="missing-recap-copy-chase-btn"');
    expect(src).toContain('lazy(() => import("./DismissedRecapsList"))');
    expect(src).toContain('lazy(() => import("./ImportConnecteamButton"))');
  });

  it("5) filters Demo Kits, formats overdue chase briefs, and exports formula-safe Admin Inventory CSVs", () => {
    const kits = [
      {
        kit: {
          kitCode: "ML-ATX-01",
          kitName: "Folding Table + Cooler",
          status: "with_ba",
          market: "Austin, TX",
          contents: "Table, cooler",
          ambassadorName: "Jordan Patel",
          ambassadorPhone: "512-555-0199",
          returnDueAt: "2026-12-01",
          trackingNumber: "",
          notes: "",
        },
        overdueDays: 9,
      },
      {
        kit: {
          kitCode: "ML-DEN-02",
          kitName: "Canopy Kit",
          status: "in_storage",
          market: "Denver, CO",
          contents: "10x10 canopy",
          ambassadorName: null,
          ambassadorPhone: null,
          returnDueAt: null,
          trackingNumber: "",
          notes: "",
        },
        overdueDays: 0,
      },
    ];

    expect(countDemoKitFilters(kits)).toEqual({
      all: 2,
      with_ba: 1,
      overdue: 1,
      return_requested: 0,
      in_storage: 1,
    });
    expect(
      filterDemoKits(kits, { filter: "overdue", normalizedSearch: "jordan" }),
    ).toHaveLength(1);

    const chase = formatOverdueKitChaseBrief({
      brandName: "Meadowlark",
      kits,
    });
    expect(chase).toContain("Meadowlark — Overdue Demo Kit Chase List");
    expect(chase).toContain("[9d overdue] ML-ATX-01");
    expect(chase).toContain("Jordan Patel (512-555-0199)");

    const stockCsv = buildAdminStockCsv([
      {
        market: "Austin, TX",
        storageAddress: "123 Storage Rd",
        skuLabel: "=Yuzu 12-pk",
        quantityOnHand: 4,
        unitType: "cases",
        unitsPerCase: 12,
        lowStockThreshold: 6,
        upcomingDemosInMarket: 5,
        estimatedCasesNeeded: 8,
        estimatedWeeksOfSupply: 1.5,
        projectedRunoutDate: "2026-12-21",
        isLowStock: true,
        notes: "",
      },
    ]);
    expect(stockCsv).toContain("'=Yuzu 12-pk");

    const kitsCsv = buildDemoKitsCsv(kits);
    expect(kitsCsv).toContain("ML-ATX-01,Folding Table + Cooler,with_ba,9");

    const movCsv = buildInventoryMovementsCsv([
      {
        createdAt: "2026-12-10T14:22:00Z",
        market: "Austin, TX",
        skuLabel: "Yuzu 12-pk",
        movementType: "inbound_shipment",
        quantityDelta: 10,
        quantityAfter: 14,
        trackingNumber: "1Z999",
        note: "@Delivered",
        actorName: "Kyle",
      },
    ]);
    expect(movCsv).toContain("'@Delivered");

    const invSrc = read("src/components/pages/inventory/SparkInventory.tsx");
    expect(invSrc).toContain("computeRunwayBarMeta");
    expect(invSrc).toContain('data-testid="admin-inventory-copy-3pl-btn"');
    expect(invSrc).toContain('data-testid="admin-inventory-copy-kit-chase-btn"');
    expect(invSrc).toContain('data-testid="admin-inventory-export-stock-csv"');
    expect(invSrc).toContain('data-testid="admin-inventory-export-kits-csv"');
    expect(invSrc).toContain('data-testid="admin-inventory-export-movements-csv"');
    expect(invSrc).toContain('lazy(() => import("./RequestRestockSheet"))');
    expect(invSrc).toContain('lazy(() => import("@/shared/SparkConfirm"))');
    expect(invSrc).not.toContain("#0A0B0D");
  });

  it("6) defers vendor-geo Google Maps off CampaignReportView, SparkClientLive, and SparkLiveBoard", () => {
    const campaignReportSrc = read("src/reports/CampaignReportView.tsx");
    expect(campaignReportSrc).not.toContain("@vis.gl/react-google-maps");
    expect(campaignReportSrc).not.toContain("SparkMapProvider");
    expect(campaignReportSrc).toContain('lazy(() => import("./CampaignActivationMap"))');

    const activationMapSrc = read("src/reports/CampaignActivationMap.tsx");
    expect(activationMapSrc).toContain("@vis.gl/react-google-maps");
    expect(activationMapSrc).toContain("SparkMapProvider");

    const clientLiveSrc = read("src/components/pages/staffing/SparkClientLive.tsx");
    expect(clientLiveSrc).not.toMatch(/import\s+LiveShiftMapPanel\s+from/);
    expect(clientLiveSrc).toContain('lazy(() => import("./LiveShiftMapPanel"))');

    const liveBoardSrc = read("src/components/pages/staffing/SparkLiveBoard.tsx");
    expect(liveBoardSrc).not.toMatch(/import\s+LiveShiftMapPanel\s+from/);
    expect(liveBoardSrc).toContain('lazy(() => import("./LiveShiftMapPanel"))');
  });
});

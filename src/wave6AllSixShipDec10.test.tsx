import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeMapPopoverPlacement,
  mapDirectionsHref,
} from "@/shared/map/mapPopoverPlacement";
import {
  effectiveFieldPlanMetrics,
  sortFieldPlanRows,
  summarizeFieldPlanTotals,
} from "@/field/fieldMarketingBriefHelpers";
import type { FmEvent } from "@/field/fieldMarketingTypes";
import {
  classifyAndFilterStoreVisits,
  formatStoreDossierBrief,
} from "@/public/store/storeDossierBriefHelpers";
import {
  countPayrollQuickFilters,
  countStaffingQuickFilters,
  filterAndSortPayrollRows,
  formatOpenShiftsDispatchBrief,
  formatPayrollCloseoutBrief,
  type PayrollRowLike,
  type StaffingBoardShiftLike,
} from "@/components/pages/staffing/staffingPayrollHelpers";
import {
  sortSampleStockItems,
  summarizeSampleStockTotals,
} from "@/components/pages/inventory/sampleStockRunwayHelpers";
import {
  filterAndSortDemoCostRollups,
  filterAndSortFinanceExceptions,
  formatDemoSpendBrief,
  formatFinanceReconciliationBrief,
  parsePilotDecimal,
  summarizeDemoCostRollups,
  summarizeFinanceExceptions,
} from "@/pilot/pilotHelpers";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function readRepoFile(relPath: string): string {
  return readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Item 1: Shared MapOverlayAnchor & zero stock InfoWindow across secondary maps", () => {
  it("computes clamped map popover coordinates and Google Maps directions URLs", () => {
    const placement = computeMapPopoverPlacement({
      pinX: 300,
      pinY: 260,
      containerWidth: 640,
      containerHeight: 360,
      cardWidth: 280,
      cardHeight: 160,
      pinOffset: 16,
    });
    expect(placement.visible).toBe(true);
    expect(placement.placement).toBe("above");
    expect(placement.left).toBe(160);
    expect(mapDirectionsHref({ lat: 39.7392, lng: -104.9903 })).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=39.7392%2C-104.9903",
    );
  });

  it("removes stock <InfoWindow from all 6 secondary maps and wires MapOverlayAnchor", () => {
    const mapFiles = [
      "src/components/pages/today/TodayMapView.tsx",
      "src/components/pages/client-dashboard/ClientLiveMapView.tsx",
      "src/components/pages/staffing/LiveShiftMapPanel.tsx",
      "src/reports/CampaignActivationMap.tsx",
      "src/requests/ShiftReplayPanel.tsx",
      "src/plans/PlanCalendarAndMap.tsx",
    ];
    for (const rel of mapFiles) {
      const src = readRepoFile(rel);
      expect(src, `${rel} should not render stock <InfoWindow`).not.toContain(
        "<InfoWindow",
      );
      expect(src, `${rel} should mount MapOverlayAnchor`).toContain(
        "MapOverlayAnchor",
      );
      expect(src, `${rel} should mount SparkMapPopoverShell`).toContain(
        "SparkMapPopoverShell",
      );
    }
  });
});

describe("Item 2: RecapPhotoImg rollout across store, dossier, program, and triage views", () => {
  it("wires RecapPhotoImg across remaining store/recap photo views", () => {
    for (const rel of [
      "src/components/pages/store/SparkStoreProfile.tsx",
      "src/public/store/PublicStoreDossier.tsx",
      "src/public/program/PublicProgram.tsx",
      "src/components/pages/approvals/ApprovalStoreTriagePane.tsx",
      "src/requests/RequestQuickPeekSheet.tsx",
    ]) {
      const src = readRepoFile(rel);
      expect(src, `${rel} should import RecapPhotoImg`).toContain(
        "RecapPhotoImg",
      );
    }
    expect(
      readRepoFile("src/components/pages/store/SparkStoreProfile.tsx"),
    ).not.toContain("handleThumbError");
    expect(
      readRepoFile("src/public/store/PublicStoreDossier.tsx"),
    ).not.toContain("handleThumbError");
    expect(
      readRepoFile("src/public/program/PublicProgram.tsx"),
    ).not.toContain("handleThumbError");
    expect(
      readRepoFile("src/components/pages/approvals/ApprovalStoreTriagePane.tsx"),
    ).not.toContain("handleThumbError");
  });
});

describe("Item 3: Field Marketing sorting, totals summary & inline row editors", () => {
  const mkFmRow = (over: Partial<FmEvent>): FmEvent => ({
    id: over.id ?? "fm-1",
    market: over.market ?? "miami",
    marketLabel: over.marketLabel ?? "Miami",
    managerName: over.managerName ?? "Rep A",
    activity: over.activity ?? "event_activation",
    activityLabel: over.activityLabel ?? "Event activation",
    name: over.name ?? "Food Festival",
    startsOn: over.startsOn ?? "2026-10-15",
    days: over.days ?? 2,
    setupDay: over.setupDay ?? false,
    address: over.address ?? "100 Bayfront",
    notes: "",
    samplingFormat: "4oz_pour",
    samplingLabel: "4oz pour",
    supportType: "",
    supportLabel: "",
    supportOther: "",
    skuNames: [],
    needsFieldSupport: true,
    ambassadorCount: 2,
    supportTimes: "",
    startTime: "10:00",
    endTime: "16:00",
    supportScope: "",
    plannedFullCans: over.plannedFullCans ?? 0,
    plannedPourSamples: over.plannedPourSamples ?? 0,
    plannedEmails: over.plannedEmails ?? 0,
    loggedFullCans: over.loggedFullCans ?? null,
    loggedPourSamples: over.loggedPourSamples ?? null,
    loggedEmails: over.loggedEmails ?? null,
    loggedDays: over.loggedDays ?? null,
    loggedCases: over.loggedCases ?? null,
    status: over.status ?? "submitted",
    requestCode: over.requestCode ?? "REQ-100",
    requestUuid: over.requestUuid ?? "uuid-1",
    requestCancelled: over.requestCancelled ?? false,
    canBook: over.canBook ?? false,
    deleteEffect: "remove",
    deletedAt: null,
    deletedByName: "",
    deleteCancelledRequest: false,
    resultsCounted: over.resultsCounted ?? 1,
    resultsPending: over.resultsPending ?? 0,
  });

  it("computes effective row metrics, sorts with nulls last, and excludes setup days from event day totals", () => {
    const setupRow = mkFmRow({
      id: "fm-setup",
      name: "Load-In Day",
      setupDay: true,
      days: 1,
      plannedFullCans: 0,
      loggedEmails: 50,
    });
    const bigRow = mkFmRow({
      id: "fm-big",
      name: "Sports Conference",
      days: 3,
      plannedFullCans: 400,
      loggedPourSamples: 900,
      loggedEmails: 120,
    });
    const emptyRow = mkFmRow({
      id: "fm-empty",
      name: "Draft Stop",
      status: "draft",
      requestUuid: null,
      days: 1,
      plannedFullCans: 0,
      plannedEmails: 0,
      resultsCounted: 0,
    });

    expect(effectiveFieldPlanMetrics(setupRow).days).toBeNull();
    expect(effectiveFieldPlanMetrics(bigRow)).toEqual({
      days: 3,
      cans: 400,
      pours: 900,
      cases: null,
      emails: 120,
    });

    const byCansDesc = sortFieldPlanRows(
      [setupRow, emptyRow, bigRow],
      "cans",
      "desc",
    );
    expect(byCansDesc[0].id).toBe("fm-big");

    const totals = summarizeFieldPlanTotals([setupRow, bigRow, emptyRow]);
    expect(totals.rowCount).toBe(3);
    expect(totals.setupCount).toBe(1);
    expect(totals.eventDays).toBe(4); // 3 + 1 (setup day excluded!)
    expect(totals.cans).toBe(400);
    expect(totals.pours).toBe(900);
    expect(totals.emails).toBe(170);

    const src = readRepoFile("src/field/FieldMarketing.tsx");
    expect(src).toContain('data-testid="field-plan-inline-editor"');
    expect(src).toContain("<tfoot");
  });
});

describe("Item 4: Store Profile brief enrichment & visit history filter pills", () => {
  it("appends field signals & shopper quotes to store brief and classifies visit filters", () => {
    const brief = formatStoreDossierBrief(
      "Liquid Death",
      {
        name: "Total Wine #42",
        totals: { visits: 4, consumers: 240, unitsSold: 96, conversion: 40 },
        fieldSignals: {
          hasSignals: true,
          stockoutDetail: "Endcap ran dry at 3pm",
          reorderDetail: "Buyer asked for 12 cases",
        },
        comments: [{ text: "Loved the Severed Lime crispness." }],
      },
      "Denver, CO",
    );
    expect(brief).toContain("Field signals:");
    expect(brief).toContain("Endcap ran dry at 3pm");
    expect(brief).toContain("Shopper feedback:");
    expect(brief).toContain("Loved the Severed Lime crispness.");

    const visits = [
      { eventUuid: "v1", date: "2026-12-01", status: "recap_approved", recapUuid: "r1" },
      { eventUuid: "v2", date: "2026-12-05", status: "recap_approved", recapUuid: "r2" },
      { eventUuid: "v3", date: "2026-12-20", status: "upcoming", recapUuid: null },
    ];
    const classified = classifyAndFilterStoreVisits(visits, "with_photos", {
      photos: [{ recapUuid: "r1", eventDate: "2026-12-01" }],
      recentShelfChecks: [
        {
          recapUuid: "r2",
          eventDate: "2026-12-05",
          outOfStockGap: "yes",
          productOnShelf: "yes",
        },
      ],
      fieldSignals: { hasSignals: true, stockoutDate: "2026-12-05" },
    });
    expect(classified.counts).toEqual({
      all: 3,
      with_photos: 1,
      shelf_signal: 1,
      upcoming: 1,
    });
    expect(classified.filtered.map((v) => v.eventUuid)).toEqual(["v1"]);
    expect(classified.photoInfoByVisitUuid.get("v1")).toEqual({
      count: 1,
      firstIndex: 0,
    });

    const profileSrc = readRepoFile(
      "src/components/pages/store/SparkStoreProfile.tsx",
    );
    expect(profileSrc).toContain('data-testid="store-profile-copy-brief-btn"');
    expect(profileSrc).toContain('data-testid="store-visit-filter-pills"');
  });
});

describe("Item 5: Staffing Board & Payroll triage helpers + lazy SparkOverlay", () => {
  it("counts next-72h staffing gaps and formats open shifts dispatch brief", () => {
    const nowMs = Date.parse("2026-12-10T16:00:00Z");
    const shifts: StaffingBoardShiftLike[] = [
      {
        eventId: "e1",
        eventName: "Whole Foods Demo",
        brandName: "Meadowlark",
        date: "2026-12-11",
        startTime: "2026-12-11T17:00:00Z",
        startLocal: "12:00",
        endLocal: "16:00",
        address: "100 Main St, Austin, TX",
        store: "Whole Foods Lamar",
        isStaffed: false,
        assigned: [],
      },
      {
        eventId: "e2",
        eventName: "Total Wine Demo",
        brandName: "Meadowlark",
        date: "2026-12-18",
        startTime: "2026-12-18T17:00:00Z",
        address: "200 Oak Ave",
        store: "Total Wine #4",
        isStaffed: false,
        assigned: [],
      },
      {
        eventId: "e3",
        eventName: "Binny's Demo",
        brandName: "Meadowlark",
        date: "2026-12-11",
        startTime: "2026-12-11T18:00:00Z",
        address: "300 Pine St",
        store: "Binny's #1",
        isStaffed: true,
        assigned: [{ name: "Jordan Reed" }],
      },
    ];

    expect(countStaffingQuickFilters(shifts, nowMs)).toEqual({
      all: 3,
      unstaffed: 2,
      next_72h_gaps: 1,
      staffed: 1,
    });
    const brief = formatOpenShiftsDispatchBrief({
      scopeLabel: "Meadowlark",
      rangeLabel: "2026-12-10 to 2026-12-18",
      shifts,
      nowMs,
    });
    expect(brief).toContain("2 open shifts out of 3 total");
    expect(brief).toContain("[≤72h] Meadowlark — Whole Foods Lamar");
  });

  it("filters, sorts, and formats Payroll closeout brief and lazy-loads SparkOverlay", () => {
    const rows: PayrollRowLike[] = [
      {
        ambassadorUuid: "ba-1",
        name: "Alex Rivera",
        email: "alex@example.com",
        phone: "555-0100",
        shifts: 3,
        hours: 12,
        estimatedPay: 360,
        mileageReimbursement: 25,
        extensionPay: 0,
        expenseReimbursement: 10,
        referralBonus: 0,
        totalPayout: 395,
        needsReview: true,
        highHoursCheckWarnings: 1,
        geofenceMismatchMiles: null,
        approved: false,
        paidAt: null,
      },
      {
        ambassadorUuid: "ba-2",
        name: "Jordan Lee",
        email: "jordan@example.com",
        phone: "555-0101",
        shifts: 2,
        hours: 8,
        estimatedPay: 240,
        mileageReimbursement: 0,
        extensionPay: 0,
        expenseReimbursement: 0,
        referralBonus: 0,
        totalPayout: 240,
        needsReview: false,
        highHoursCheckWarnings: 0,
        geofenceMismatchMiles: null,
        approved: true,
        paidAt: null,
      },
    ];

    expect(countPayrollQuickFilters(rows)).toEqual({
      all: 2,
      flagged: 1,
      unapproved: 1,
      approved_unpaid: 1,
      has_extras: 1,
    });
    const sorted = filterAndSortPayrollRows(rows, {
      query: "",
      statusFilter: "all",
      sortKey: "total_payout",
      sortDir: "desc",
    });
    expect(sorted.map((r) => r.ambassadorUuid)).toEqual(["ba-1", "ba-2"]);

    const brief = formatPayrollCloseoutBrief({
      startDate: "2026-12-01",
      endDate: "2026-12-10",
      tenantLabel: "All clients",
      rows,
      totalRowCount: 2,
    });
    expect(brief).toContain("Total $635.00");
    expect(brief).toContain("Alex Rivera");

    const payrollSrc = readRepoFile(
      "src/components/pages/staffing/SparkPayroll.tsx",
    );
    expect(payrollSrc).toContain('lazy(() => import("@/shared/SparkOverlay"))');
    expect(payrollSrc).not.toContain('import SparkOverlay from "@/shared/SparkOverlay"');
  });
});

describe("Item 6: Sortable Sample Stock Runway & Spend/Exception briefs", () => {
  it("sorts sample stock by shortest runway with nulls last and summarizes totals", () => {
    const items = [
      {
        market: "Miami",
        skuLabel: "Citrus 12oz",
        quantityOnHand: 20,
        upcomingDemosInMarket: 10,
        estimatedCasesNeeded: 12,
        estimatedWeeksOfSupply: null,
        isLowStock: false,
      },
      {
        market: "Austin",
        skuLabel: "Peach 12oz",
        quantityOnHand: 5,
        upcomingDemosInMarket: 8,
        estimatedCasesNeeded: 9,
        estimatedWeeksOfSupply: 1.5,
        isLowStock: true,
      },
      {
        market: "Denver",
        skuLabel: "Lime 12oz",
        quantityOnHand: 40,
        upcomingDemosInMarket: 4,
        estimatedCasesNeeded: 4,
        estimatedWeeksOfSupply: 6.5,
        isLowStock: false,
      },
    ];
    const byRunway = sortSampleStockItems(items, "runway", "asc");
    expect(byRunway.map((i) => i.market)).toEqual(["Austin", "Denver", "Miami"]);

    const totals = summarizeSampleStockTotals(items);
    expect(totals.totalOnHand).toBe(65);
    expect(totals.totalUpcomingDemos).toBe(22);
    expect(totals.totalEstimatedNeeded).toBe(25);
    expect(totals.lowStockCount).toBe(1);
    expect(totals.medianWeeksOfSupply).toBe(4);
  });

  it("parses decimal strings honestly and builds Demo Spend & Finance Reconciliation briefs", () => {
    expect(parsePilotDecimal("125.50")).toBe(125.5);
    expect(parsePilotDecimal(null)).toBeNull();
    expect(parsePilotDecimal("")).toBeNull();

    const rollups = [
      {
        key: "s1",
        label: "Whole Foods Lamar",
        visitCount: 3,
        completeVisitCount: 3,
        incompleteVisitCount: 0,
        totalCost: "900.00",
        knownTotalCost: "900.00",
        supportedCost: "850.00",
        invoicedCost: "900.00",
        paidCost: "600.00",
        hasIncompleteCosts: false,
        costPerSample: "3.20",
        costPerObservedUnit: "8.10",
      },
      {
        key: "s2",
        label: "Total Wine #4",
        visitCount: 2,
        completeVisitCount: 1,
        incompleteVisitCount: 1,
        totalCost: null,
        knownTotalCost: "400.00",
        supportedCost: "400.00",
        invoicedCost: "400.00",
        paidCost: "400.00",
        hasIncompleteCosts: true,
        costPerSample: null,
        costPerObservedUnit: null,
      },
    ];
    const sortedRollups = filterAndSortDemoCostRollups(rollups, {
      query: "",
      sortKey: "cost_per_sample",
      sortDir: "asc",
    });
    expect(sortedRollups[0].key).toBe("s1"); // null sinks last
    expect(summarizeDemoCostRollups(rollups).knownTotalCost).toBe(1300);

    const spendBrief = formatDemoSpendBrief({
      brandName: "Meadowlark",
      groupByLabel: "Store",
      periodLabel: "Last 30 days",
      rollups,
    });
    expect(spendBrief).toContain("Meadowlark — Demo Spend & Reconciliation Brief");
    expect(spendBrief).toContain("Whole Foods Lamar");

    const exceptions = [
      {
        uuid: "ex-1",
        exceptionType: "missing_proof",
        severity: "high",
        status: "open",
        affectedAmount: "250.00",
        sourceLabel: "Invoice #91",
        explanation: "Receipt missing",
        storeLabel: "Whole Foods Lamar",
        visitDate: "2026-12-04",
        providerName: "Ignite",
        ownerEmail: null,
        createdAt: "2026-12-05T10:00:00Z",
      },
      {
        uuid: "ex-2",
        exceptionType: "suspected_duplicate",
        severity: "medium",
        status: "resolved",
        affectedAmount: "100.00",
        sourceLabel: "Invoice #92",
        explanation: "Resolved duplicate",
        storeLabel: "Total Wine #4",
        visitDate: "2026-12-02",
        providerName: "Ignite",
        ownerEmail: "ops@ignite.co",
        createdAt: "2026-12-03T10:00:00Z",
      },
    ];
    const sortedExc = filterAndSortFinanceExceptions(exceptions, {
      query: "",
      sortKey: "affected_amount",
      sortDir: "desc",
    });
    expect(sortedExc[0].uuid).toBe("ex-1");
    expect(summarizeFinanceExceptions(exceptions).openOrClarifyCount).toBe(1);
    expect(summarizeFinanceExceptions(exceptions).knownAmountAtRisk).toBe(250);

    const excBrief = formatFinanceReconciliationBrief({
      brandName: "Meadowlark",
      exceptions,
    });
    expect(excBrief).toContain("1 open / needs clarification");
    expect(excBrief).toContain("Whole Foods Lamar");
  });
});

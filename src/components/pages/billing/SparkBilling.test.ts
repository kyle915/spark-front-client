import { describe, expect, it } from "vitest";
import {
  ROLLUP_WINDOW_PRESETS,
  rollupWindowDates,
} from "./unbilledRollupWindow";
import {
  buildInvoicesCsv,
  classifyInvoiceBucket,
  CLIENT_STATUS_TABS,
  computeDraftInvoiceTotals,
  computeDraftLineAmount,
  computeInvoiceKpis,
  countForInvoiceTab,
  filterBillingInvoices,
  formatBillingDate,
  formatMoney,
  isInvoiceOverdue,
  overdueDaysCount,
  parseBillingNumber,
  STATUS_TABS,
  stripPct,
  summarizeUnbilledRollup,
  todayLocalYmd,
  visibleBillingInvoices,
  type BillingInvoiceLike,
} from "./billingHelpers";

const NOW = new Date(2026, 5, 15, 14, 30, 0); // 2026-06-15 (Q2)

const SAMPLE_INVOICES: BillingInvoiceLike[] = [
  {
    number: "INV-2026-001",
    status: "sent",
    clientName: "Liquid Death",
    issueDate: "2026-05-01",
    dueDate: "2026-06-01", // 14d overdue
    paidAt: null,
    subtotal: "2000.00",
    taxRate: "0",
    total: "2000.00",
    currency: "USD",
    notes: "Q2 Austin retail demos",
    lineItems: [{ description: "Whole Foods #104 Retail Demo" }],
  },
  {
    number: "INV-2026-002",
    status: "sent",
    clientName: "Brew Dr. Kombucha",
    issueDate: "2026-06-01",
    dueDate: "2026-06-30", // open, not overdue
    paidAt: null,
    subtotal: "1500.00",
    taxRate: "0",
    total: "$1,500.00",
    currency: "USD",
    notes: "PO-88412",
    lineItems: [{ description: "Sprouts Portland Sampling" }],
  },
  {
    number: "INV-2026-003",
    status: "paid",
    clientName: "Torch",
    issueDate: "2026-04-01",
    dueDate: "2026-05-01", // past due date, but paid -> NOT overdue
    paidAt: "2026-04-28T16:00:00Z",
    subtotal: "3200.00",
    taxRate: "5",
    total: "3360.00",
    currency: "USD",
    notes: "April retail wave",
    lineItems: [{ description: "April Texas Sampling Package" }],
  },
  {
    number: "INV-2026-004",
    status: "draft",
    clientName: "Neutonic",
    issueDate: "2026-06-14",
    dueDate: "2026-06-10", // draft with past dueDate -> NOT overdue
    paidAt: null,
    subtotal: "850.00",
    taxRate: "0",
    total: "850.00",
    currency: "USD",
    notes: "Internal review pending",
    lineItems: [{ description: "Event Activation Crew" }],
  },
  {
    number: "INV-2026-005",
    status: "void",
    clientName: "Liquid Death",
    issueDate: "2026-03-01",
    dueDate: "2026-04-01",
    paidAt: null,
    subtotal: "400.00",
    taxRate: "0",
    total: "400.00",
    currency: "USD",
    notes: "Duplicate entry",
    lineItems: [{ description: "Cancelled shift" }],
  },
];

describe("unbilledRollupWindow", () => {
  it("exposes all 4 window presets in display order", () => {
    expect(ROLLUP_WINDOW_PRESETS.map((p) => p.key)).toEqual([
      "30d",
      "90d",
      "quarter",
      "ytd",
    ]);
  });

  it("computes inclusive 30-day and 90-day windows accurately", () => {
    const w30 = rollupWindowDates("30d", new Date(2026, 5, 15));
    expect(w30).toEqual({ startDate: "2026-05-17", endDate: "2026-06-15" });

    const w90 = rollupWindowDates("90d", new Date(2026, 5, 15));
    expect(w90).toEqual({ startDate: "2026-03-18", endDate: "2026-06-15" });
  });

  it("handles year-boundary wrap on 30d and leap-year dates on 90d", () => {
    expect(rollupWindowDates("30d", new Date(2026, 0, 10))).toEqual({
      startDate: "2025-12-12",
      endDate: "2026-01-10",
    });
    // 2024 is a leap year (Feb has 29 days)
    expect(rollupWindowDates("30d", new Date(2024, 2, 1))).toEqual({
      startDate: "2024-02-01",
      endDate: "2024-03-01",
    });
  });

  it("computes quarter start across Q1, Q2, Q3, and Q4", () => {
    expect(rollupWindowDates("quarter", new Date(2026, 1, 20))).toEqual({
      startDate: "2026-01-01",
      endDate: "2026-02-20",
    });
    expect(rollupWindowDates("quarter", new Date(2026, 5, 15))).toEqual({
      startDate: "2026-04-01",
      endDate: "2026-06-15",
    });
    expect(rollupWindowDates("quarter", new Date(2026, 8, 30))).toEqual({
      startDate: "2026-07-01",
      endDate: "2026-09-30",
    });
    expect(rollupWindowDates("quarter", new Date(2026, 11, 5))).toEqual({
      startDate: "2026-10-01",
      endDate: "2026-12-05",
    });
  });

  it("computes YTD starting Jan 1 of the reference year", () => {
    expect(rollupWindowDates("ytd", new Date(2026, 10, 29))).toEqual({
      startDate: "2026-01-01",
      endDate: "2026-11-29",
    });
  });
});

describe("billingHelpers — overdue & invoice bucket classification", () => {
  it("formats local YMD deterministically", () => {
    expect(todayLocalYmd(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(todayLocalYmd(NOW)).toBe("2026-06-15");
  });

  it("classifies sent invoices as open vs overdue relative to due date", () => {
    expect(
      classifyInvoiceBucket({ status: "sent", dueDate: "2026-06-14" }, NOW),
    ).toBe("overdue");
    // Due today is still open, not overdue
    expect(
      classifyInvoiceBucket({ status: "sent", dueDate: "2026-06-15" }, NOW),
    ).toBe("open");
    expect(
      classifyInvoiceBucket({ status: "sent", dueDate: "2026-06-30" }, NOW),
    ).toBe("open");
    // ISO datetime prefix is handled safely
    expect(
      isInvoiceOverdue(
        { status: "sent", dueDate: "2026-06-01T00:00:00Z" },
        NOW,
      ),
    ).toBe(true);
    // Missing or malformed due dates are never overdue
    expect(isInvoiceOverdue({ status: "sent", dueDate: null }, NOW)).toBe(false);
    expect(isInvoiceOverdue({ status: "sent", dueDate: "TBD" }, NOW)).toBe(false);
  });

  it("never marks paid, draft, or void invoices as overdue even if dueDate passed", () => {
    expect(
      classifyInvoiceBucket({ status: "paid", dueDate: "2026-01-01" }, NOW),
    ).toBe("paid");
    expect(
      classifyInvoiceBucket({ status: "draft", dueDate: "2026-01-01" }, NOW),
    ).toBe("draft");
    expect(
      classifyInvoiceBucket({ status: "void", dueDate: "2026-01-01" }, NOW),
    ).toBe("void");
    expect(
      classifyInvoiceBucket({ status: "custom", dueDate: "2026-01-01" }, NOW),
    ).toBe("other");
  });

  it("counts overdue days and clamps non-overdue or invalid dates to 0", () => {
    expect(overdueDaysCount("2026-06-01", NOW)).toBe(14);
    expect(overdueDaysCount("2026-06-15", NOW)).toBe(0);
    expect(overdueDaysCount("2026-07-01", NOW)).toBe(0);
    expect(overdueDaysCount(null, NOW)).toBe(0);
    expect(overdueDaysCount("not-a-date", NOW)).toBe(0);
  });
});

describe("billingHelpers — currency, date & draft line math", () => {
  it("parses formatted currency strings, European comma decimals, and rejects NaN / null safely", () => {
    expect(parseBillingNumber("$1,250.50")).toBe(1250.5);
    expect(parseBillingNumber("38,50")).toBe(38.5);
    expect(parseBillingNumber("€1.234,56")).toBe(1234.56);
    expect(parseBillingNumber("12,5")).toBe(12.5);
    expect(parseBillingNumber("1,234")).toBe(1234);
    expect(parseBillingNumber(" 42 ")).toBe(42);
    expect(parseBillingNumber(null)).toBe(0);
    expect(parseBillingNumber(undefined)).toBe(0);
    expect(parseBillingNumber("abc")).toBe(0);
    expect(parseBillingNumber("")).toBe(0);
    expect(stripPct(" 8.5% ")).toBe("8.5");
    expect(stripPct("$1,200.00")).toBe("1200.00");
    expect(stripPct(null)).toBe("");
  });

  it("formats currency codes and falls back cleanly on unknown ISO codes", () => {
    expect(formatMoney(1250.5, "USD")).toBe("$1,250.50");
    expect(formatMoney(0, "")).toBe("$0.00");
    expect(formatMoney(99, "eur")).toBe("€99.00");
    expect(formatMoney(45.5, "NOT_A_CURRENCY")).toBe("NOT_A_CURRENCY 45.50");
    expect(formatMoney(-120, "USD")).toBe("-$120.00");
  });

  it("formats YYYY-MM-DD dates without timezone day-shift and handles blanks", () => {
    expect(formatBillingDate("2026-06-01")).toBe("Jun 1, 2026");
    expect(formatBillingDate(null)).toBe("—");
    expect(formatBillingDate("")).toBe("—");
  });

  it("computes draft line amounts, tax, and invoice totals", () => {
    expect(computeDraftLineAmount({ quantity: "4", unitPrice: "225.50" })).toBe(
      902,
    );
    const totals = computeDraftInvoiceTotals(
      [
        { quantity: "4", unitPrice: "250" },
        { quantity: "2.5", unitPrice: "40" },
      ],
      "8.5",
    );
    expect(totals.subtotal).toBe(1100);
    expect(totals.taxPct).toBe(8.5);
    expect(totals.taxAmount).toBeCloseTo(93.5, 5);
    expect(totals.total).toBeCloseTo(1193.5, 5);

    expect(computeDraftInvoiceTotals([], "10")).toEqual({
      subtotal: 0,
      taxPct: 10,
      taxAmount: 0,
      total: 0,
    });
  });
});

describe("billingHelpers — KPI rollups, filtering, readOnly & CSV export", () => {
  it("computes open, overdue, paid, draft, and void totals and tab counts", () => {
    const kpis = computeInvoiceKpis(SAMPLE_INVOICES, NOW);
    // Open includes both overdue ($2000) and on-time sent ($1500)
    expect(kpis.openCount).toBe(2);
    expect(kpis.openSum).toBe(3500);
    expect(kpis.overdueCount).toBe(1);
    expect(kpis.overdueSum).toBe(2000);
    expect(kpis.paidCount).toBe(1);
    expect(kpis.paidSum).toBe(3360);
    expect(kpis.draftCount).toBe(1);
    expect(kpis.draftSum).toBe(850);
    expect(kpis.voidCount).toBe(1);
    expect(kpis.voidSum).toBe(400);

    expect(countForInvoiceTab("all", SAMPLE_INVOICES.length, kpis)).toBe(5);
    expect(countForInvoiceTab("sent", SAMPLE_INVOICES.length, kpis)).toBe(2);
    expect(countForInvoiceTab("overdue", SAMPLE_INVOICES.length, kpis)).toBe(1);
    expect(countForInvoiceTab("paid", SAMPLE_INVOICES.length, kpis)).toBe(1);
    expect(countForInvoiceTab("draft", SAMPLE_INVOICES.length, kpis)).toBe(1);
    expect(countForInvoiceTab("void", SAMPLE_INVOICES.length, kpis)).toBe(1);
  });

  it("hides drafts in client readOnly mode and exposes client tabs without draft", () => {
    const clientVisible = visibleBillingInvoices(SAMPLE_INVOICES, true);
    expect(clientVisible.map((i) => i.number)).toEqual([
      "INV-2026-001",
      "INV-2026-002",
      "INV-2026-003",
      "INV-2026-005",
    ]);
    expect(CLIENT_STATUS_TABS.some((t) => t.key === "draft")).toBe(false);
    expect(STATUS_TABS.some((t) => t.key === "draft")).toBe(true);
  });

  it("filters invoices by status tab and search query across #, client, notes, and line items", () => {
    expect(
      filterBillingInvoices(SAMPLE_INVOICES, "overdue", "", NOW).map(
        (i) => i.number,
      ),
    ).toEqual(["INV-2026-001"]);
    expect(
      filterBillingInvoices(SAMPLE_INVOICES, "sent", "", NOW).map(
        (i) => i.number,
      ),
    ).toEqual(["INV-2026-001", "INV-2026-002"]);
    expect(
      filterBillingInvoices(SAMPLE_INVOICES, "all", "  PO-88412 ", NOW).map(
        (i) => i.number,
      ),
    ).toEqual(["INV-2026-002"]);
    expect(
      filterBillingInvoices(
        SAMPLE_INVOICES,
        "all",
        "whole foods #104",
        NOW,
      ).map((i) => i.number),
    ).toEqual(["INV-2026-001"]);
    expect(
      filterBillingInvoices(SAMPLE_INVOICES, "paid", "liquid death", NOW),
    ).toEqual([]);
  });

  it("exports CSV with overdue status resolution and spreadsheet formula neutralization", () => {
    const csv = buildInvoicesCsv(
      [
        {
          ...SAMPLE_INVOICES[0],
          clientName: '=CMD|" /C calc"!A0',
          notes: 'Promo, "Q2"\nUrgent',
        },
      ],
      NOW,
    );
    const lines = csv.split("\n");
    expect(lines[0]).toContain("Invoice #,Status,Client");
    expect(csv).toContain(",overdue,");
    expect(csv).toContain(`"'=CMD|"" /C calc""!A0"`);
    expect(csv).toContain(`"Promo, ""Q2""\nUrgent"`);
  });

  it("summarizes unbilled rollup rows across brands and flags missing rate cards", () => {
    const summary = summarizeUnbilledRollup([
      {
        tenantId: "t1",
        tenantName: "Liquid Death",
        unbilledEventsCount: 5,
        estimatedRevenue: 1750,
      },
      {
        tenantId: "t2",
        tenantName: "Torch",
        unbilledEventsCount: 3,
        estimatedRevenue: 0,
      },
      {
        tenantId: "t3",
        tenantName: "Brew Dr",
        unbilledEventsCount: 2,
        estimatedRevenue: 640.5,
      },
    ]);
    expect(summary).toEqual({
      brandCount: 3,
      totalUnbilledEvents: 10,
      totalEstimatedRevenue: 2390.5,
      brandsMissingRateCard: 1,
    });
    expect(summarizeUnbilledRollup([])).toEqual({
      brandCount: 0,
      totalUnbilledEvents: 0,
      totalEstimatedRevenue: 0,
      brandsMissingRateCard: 0,
    });
  });
});

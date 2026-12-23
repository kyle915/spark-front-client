import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeafTabs } from "@/motion/LeafTabs";
import {
  buildStageBreakdownCsv,
  formatStageExecutiveBrief,
} from "@/components/charts/programPerformanceHelpers";
import { formatFieldSamplingExecutiveBrief } from "@/components/pages/field-sampling-report/SparkFieldSamplingReport";
import { getFieldPlanBookingGaps } from "@/field/fieldMarketingBriefHelpers";
import { formatActivationPlansPortfolioBrief } from "@/plans/PlansList";
import {
  complianceQueueDefaultVariables,
  fieldSamplingEventTypesVariables,
  rebatesAnalyticsDefaultVariables,
} from "@/lib/hotPrefetchVariables";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";

const readRepo = (relPath: string): string =>
  readFileSync(resolve(__dirname, "..", relPath), "utf8");

describe("Wave 34 — All 8 Clean-Tech Dashboard, Mobile Reports, Shared Pickers, Ops Workflow & Relay Warmup Upgrades", () => {
  it("1. adds testId support to LeafTabs and upgrades ProgramPerformanceStage tabs + brief/CSV exports", () => {
    const html = renderToStaticMarkup(
      <LeafTabs
        ariaLabel="Sample tabs"
        value="a"
        onChange={() => {}}
        options={[
          { key: "a", label: "Alpha", count: 5, testId: "leaf-tab-a" },
          { key: "b", label: "Beta", testId: "leaf-tab-b" },
        ]}
      />,
    );
    expect(html).toContain('data-testid="leaf-tab-a"');
    expect(html).toContain('data-testid="leaf-tab-b"');

    const brief = formatStageExecutiveBrief({
      sectionTitle: "Last 30 days",
      friendlyDates: "Nov 15 – Dec 14, 2026",
      channelLabel: "In-Store & On-Premise",
      activeKpiLabel: "Consumers sampled",
      totalSampled: 1240,
      sold: 380,
      convPct: 30.6,
      totalEvents: 24,
      countedEvents: 22,
      avgPerEvent: 56,
      topBreakdownRows: [
        { label: "Whole Foods Lamar", value: 185 },
        { label: "HEB Mueller", value: 140 },
      ],
    });
    expect(brief).toContain("Last 30 days");
    expect(brief).toContain("1,240");
    expect(brief).toContain("30.6%");
    expect(brief).toContain("Avg / event: 56 (across 22 events with a count)");
    expect(brief).toContain("Whole Foods Lamar");

    const csv = buildStageBreakdownCsv({
      friendlyDates: "Nov 15 – Dec 14, 2026",
      channelLabel: "All channels",
      activeKpiLabel: "Consumers sampled",
      totalSampled: 1240,
      sold: 380,
      convPct: 30.6,
      totalEvents: 22,
      avgPerEvent: 56,
      breakdownHeader: "Store",
      rows: [
        { label: "=HYPERLINK(\"bad\")", value: 90 },
        { label: "Whole Foods, Austin", value: 185, secondary: "3 recaps" },
      ],
    });
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"Whole Foods, Austin"');

    const stage = readRepo("src/components/charts/ProgramPerformanceStage.tsx");
    expect(stage).toContain("<LeafTabs");
    expect(stage).not.toContain('className="pill-group');
    expect(stage).toContain('data-testid="stage-copy-brief-btn"');
    expect(stage).toContain('data-testid="stage-export-csv-btn"');
    expect(stage).toContain("channel-lens-pill-");
    expect(stage).toContain("channel-subpill-");
  });

  it("2. adds mobile stacked cards and studio inputs across SKU Scorecard, Shelf & Voice, and Client Rebates", () => {
    const sku = readRepo("src/components/pages/reports/SkuScorecardPage.tsx");
    expect(sku).toContain('data-testid="sku-scorecard-mobile-cards"');
    expect(sku).toContain("spark-input");
    expect(sku).not.toContain('className="pill-group');

    const shelf = readRepo("src/components/pages/reports/ShelfVoicePage.tsx");
    expect(shelf).toContain('data-testid="shelf-voice-mobile-cards"');
    expect(shelf).toContain("spark-input");
    expect(shelf).not.toContain("const FIELD_STYLE");
    expect(shelf).not.toContain('className="pill-group');

    const rebates = readRepo("src/components/pages/reports/ClientRebatesPage.tsx");
    expect(rebates).toContain('data-testid="rebates-stores-mobile-cards"');
    expect(rebates).toContain('data-testid="rebates-skus-mobile-cards"');
    expect(rebates).toContain("<LeafTabs");
    expect(rebates).toContain("spark-input");
    expect(rebates).not.toContain("const FIELD_STYLE");
  });

  it("3. upgrades Field Sampling Report with LeafTabs presets, search, Copy Field Brief, and mobile stop cards", () => {
    const fieldBrief = formatFieldSamplingExecutiveBrief({
      startDate: "2026-12-01",
      endDate: "2026-12-14",
      perHourLabel: "Samples / hr",
      perHour: 24.5,
      samplesLabel: "Window samples",
      windowSamples: 980,
      hours: 40,
      ytdSamples: 14200,
      stopsCount: 12,
      windowSkus: [
        { product: "Original 2oz", total: 640 },
        { product: "Berry 2oz", total: 340 },
      ],
      locations: [
        { market: "Austin", corridor: "South Congress", date: "2026-12-12" },
        { market: "Austin", corridor: "Domain", date: "2026-12-13" },
      ],
      aiSummary: "Strong weekend velocity along South Congress.",
    });
    expect(fieldBrief).toContain("980");
    expect(fieldBrief).toContain("Original 2oz");
    expect(fieldBrief).toContain("Austin");
    expect(fieldBrief).toContain("South Congress");

    const fsSrc = readRepo(
      "src/components/pages/field-sampling-report/SparkFieldSamplingReport.tsx",
    );
    expect(fsSrc).toContain("<LeafTabs");
    expect(fsSrc).toContain("field-sampling-preset-");
    expect(fsSrc).toContain('data-testid="field-sampling-search"');
    expect(fsSrc).toContain('data-testid="field-sampling-copy-brief-btn"');
    expect(fsSrc).toContain('data-testid="field-sampling-mobile-locations"');
    expect(fsSrc).toContain("w-full max-w-[1600px]");
    expect(fsSrc).not.toContain("#1f2418");
    expect(fsSrc).not.toContain("const inputStyle =");
  });

  it("4. upgrades FormDatePicker (lazy DayPicker + native popover), FormInputTime (presets + 24h), and FormAddressSearch (combobox)", () => {
    const datePicker = readRepo("src/shared/FormDatePicker.tsx");
    expect(datePicker).toContain("LazyDayPicker");
    expect(datePicker).not.toContain("cally");
    expect(datePicker).toContain('popover="auto"');
    expect(datePicker).toContain("popoverTarget={popoverId}");
    expect(datePicker).toContain("dropdown");
    expect(datePicker).not.toContain("form-control");
    expect(datePicker).not.toContain("label-text");
    expect(datePicker).not.toContain("#0a0d09");
    expect(datePicker).toContain("Tomorrow");
    expect(datePicker).toContain("+7d");

    const timePicker = readRepo("src/shared/FormInputTime.tsx");
    expect(timePicker).toContain("spark-input");
    expect(timePicker).toContain("spark-popover");
    expect(timePicker).toContain("Double-check AM vs PM.");
    expect(timePicker).toContain("11:00 AM");
    expect(timePicker).toContain("12:00 PM");
    expect(timePicker).toContain("3:00 PM");
    expect(timePicker).toContain("4:00 PM");
    expect(timePicker).not.toContain("form-control");
    expect(timePicker).not.toContain("label-text");

    const addrSearch = readRepo("src/shared/FormAddressSearch.tsx");
    expect(addrSearch).toContain('role="combobox"');
    expect(addrSearch).toContain('role="listbox"');
    expect(addrSearch).toContain('role="option"');
    expect(addrSearch).toContain("ArrowDown");
    expect(addrSearch).toContain("ArrowUp");
    expect(addrSearch).toContain("Loader2");
    expect(addrSearch).toContain("MapPin");
    expect(addrSearch).not.toContain("loading-spinner");
    expect(addrSearch).not.toContain("form-control");
    expect(addrSearch).not.toContain("#0a0d09");
  });

  it("5. upgrades Clients, People, and Compliance Queue triage shortcuts & quick-select controls", () => {
    const clients = readRepo("src/components/pages/clients/SparkClients.tsx");
    expect(clients).toContain("<LeafTabs");
    expect(clients).toContain("PanelSkeleton");
    expect(clients).not.toContain("Loading clients…");
    expect(clients).toContain('data-testid="clients-copy-pending-emails-btn"');
    expect(clients).toContain('data-testid="clients-export-stakeholders-csv-btn"');

    const people = readRepo("src/components/pages/people/SparkPeople.tsx");
    expect(people).toContain("<LeafTabs");
    expect(people).not.toContain('className="pill-group');

    const compliance = readRepo(
      "src/components/pages/people/SparkComplianceQueue.tsx",
    );
    expect(compliance).toContain('data-testid="compliance-preview-shortcuts"');
    expect(compliance).toContain('data-testid="compliance-select-unscanned-btn"');
    expect(compliance).toContain('data-testid="compliance-select-ai-matched-btn"');
    expect(compliance).toContain("handleBulkAiScan");
  });

  it("6. upgrades CalendarByBaGrid toolbar/mobile agenda and SparkWalkups clickable anomaly KPI band", () => {
    const byBa = readRepo(
      "src/components/pages/calendar/CalendarByBaGrid.tsx",
    );
    expect(byBa).toContain('data-testid="calendar-by-ba-toolbar"');
    expect(byBa).toContain('data-testid="calendar-by-ba-search"');
    expect(byBa).toContain('data-testid="calendar-by-ba-mobile-agenda"');
    expect(byBa).toContain("<LeafTabs");
    expect(byBa).not.toContain("#c5f546");

    const walkups = readRepo(
      "src/components/pages/walkups/SparkWalkups.tsx",
    );
    expect(walkups).toContain('data-testid="walkups-anomaly-kpi-band"');
    expect(walkups).toContain("max-w-[1600px]");
    expect(walkups).toContain("stepInspect");
  });

  it("7. adds FieldMarketing booking readiness + mobile cards and PlansList Copy Plan Brief + mobile cards", () => {
    const draftMissingGaps = getFieldPlanBookingGaps({
      status: "draft",
      activity: "event_activation",
      address: "",
      startsOn: "2026-12-20",
      needsFieldSupport: true,
      supportTimes: "",
      startTime: "",
    });
    expect(draftMissingGaps).toContain("Missing address");
    expect(draftMissingGaps).toContain("Missing shift time");

    const submittedGaps = getFieldPlanBookingGaps({
      status: "submitted",
      activity: "event_activation",
      address: "",
      startsOn: "",
      needsFieldSupport: true,
      supportTimes: "",
      startTime: "",
    });
    expect(submittedGaps).toEqual([]);

    const fm = readRepo("src/field/FieldMarketing.tsx");
    expect(fm).toContain('data-testid="field-marketing-mobile-cards"');
    expect(fm).toContain('data-testid="field-plan-readiness-summary"');
    expect(fm).toContain("Ready to book");

    const planBrief = formatActivationPlansPortfolioBrief([
      {
        id: "p1",
        uuid: "u1",
        name: "Q1 Texas Retail Blitz",
        stage: "active",
        startDate: "2027-01-10",
        endDate: "2027-03-31",
        targetCount: 40,
        activationTypes: ["retail"],
        markets: ["TX"],
        focusRetailers: ["HEB"],
        ownerName: "Kyle",
        ownerEmail: "kyle@igniteproductions.co",
        pipeline: {
          planned: 24,
          approved: 20,
          staffed: 16,
          executed: 10,
          verified: 8,
        },
        outcomes: {
          consumersSampled: 1850,
          unitsSold: 420,
          conversionPct: 22.7,
          casesCommitted: 0,
          pendingApprovalCount: 2,
          channelCounts: [{ channel: "retail", count: 24 }],
        },
      } as never,
    ]);
    expect(planBrief).toContain("Q1 Texas Retail Blitz");
    expect(planBrief).toContain("1,850");

    const plans = readRepo("src/plans/PlansList.tsx");
    expect(plans).toContain('data-testid="plans-copy-brief-btn"');
    expect(plans).toContain('data-testid="plans-list-mobile-cards"');
  });

  it("8. lazy-splits ReceiptCampaignFormModal and adds 7 pointer-intent Relay route warmups", () => {
    const receipts = readRepo(
      "src/components/pages/receipts/SparkReceipts.tsx",
    );
    expect(receipts).toMatch(
      /lazy\(\s*\(\)\s*=>\s*import\("\.\/ReceiptCampaignFormModal"\)\s*,?\s*\)/,
    );
    expect(receipts).toContain('data-testid="receipts-split-pane-cockpit"');

    const modal = readRepo(
      "src/components/pages/receipts/ReceiptCampaignFormModal.tsx",
    );
    expect(modal).toContain("spark-input");
    expect(modal).toContain("InkSwitch");

    const fixedNow = new Date(2026, 11, 14);
    const rebateVars = rebatesAnalyticsDefaultVariables(
      "42",
      null,
      "",
      "",
      null,
      fixedNow,
    );
    expect(rebateVars.tenantId).toBe("42");
    expect(rebateVars.campaignId).toBeNull();
    expect(rebateVars.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rebateVars.endDate).toBe("2026-12-14");

    expect(fieldSamplingEventTypesVariables("42")).toEqual({
      filters: { tenantId: "42" },
      first: 50,
    });
    expect(complianceQueueDefaultVariables()).toEqual({
      verificationStatus: "pending",
      docType: null,
      expiringWithinDays: null,
      limit: 120,
    });

    const prefetch = readRepo("src/lib/prefetchHotRelayData.ts");
    for (const route of [
      '"/reports/rebates"',
      '"/field-sampling-report"',
      '"/walkups"',
      '"/receipts"',
      '"/people"',
      '"/people/compliance"',
      '"/clients"',
    ]) {
      expect(prefetch, `prefetchHotRelayData missing ${route}`).toContain(route);
    }
    expect(prefetch).not.toContain('"store-and-network"');
  });

  it("ships plain-language client & staff What's New 2026-12-14s72 / 2026-12-14s72o with strict audience hygiene", () => {
    expect(Boolean(LATEST_CLIENT_WHATS_NEW_ID)).toBe(true);
    expect(Boolean(LATEST_STAFF_WHATS_NEW_ID)).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s72")).toBe(true);
    expect(
      WHATS_NEW.some((e) => e.id === "2026-12-14s72o" && e.staffOnly),
    ).toBe(true);

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-14s72");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toMatch(
      /\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i,
    );
    expect(clientBlob).not.toContain("`");
  });
});

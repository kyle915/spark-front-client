import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isNaturalLanguageQuestion,
  scoreJumpEntry,
} from "./layout/jumpRecents";
import { computeRequestLifecycleSteps } from "./requests/SparkRequestView";
import {
  REQUEST_DECLINE_QUICK_REASONS,
  resolveApprovalListKey,
  resolveQuickReasonShortcut,
} from "./components/pages/approvals/clientApprovalTriage";
import { hasLiveProgramSignals } from "./components/pages/dashboard-event/programSummary";
import { formatAskSparkForSlack } from "./components/ai/AskSparkGroundingBar";
import { buildPortfolioExecutiveBrief } from "./components/pages/portfolio/SparkPortfolio";
import {
  channelLensLabel,
  normalizeChannelLens,
} from "./store/channelLensStore";
import { buildChannelLensOptions } from "./components/charts/programPerformanceHelpers";
import {
  classifyRecapChannelBadge,
  resolveRecapChannelStats,
} from "./recap/recapChannelHelpers";
import { filterAccountMapPinsByChannel } from "./components/pages/map/SparkAccountMap";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "./layout/whatsNewBadge";
import { whatsNewFor } from "./layout/whatsNew";

const readSrc = (rel: string) =>
  readFileSync(resolve(__dirname, "..", rel), "utf8");

describe("Wave 23 — Clean-Tech Shell, Layouts & Fast Workflows", () => {
  it("Item #1 & #2: flush topbar horizon, split Jump/Ask pill, zero heroicons in layout & Raycast CommandPalette NL promotion", () => {
    const topbar = readSrc("src/layout/SparkTopbar.tsx");
    expect(topbar).toContain("md:min-h-[51px]");
    expect(topbar).toContain('data-testid="ask-spark-launcher"');
    expect(topbar).not.toContain("PublicFormPillSlot");

    const publicPill = readSrc("src/layout/PublicFormPill.tsx");
    expect(publicPill).not.toContain("@heroicons");

    expect(isNaturalLanguageQuestion("How did our Texas stores convert last month?")).toBe(true);
    expect(isNaturalLanguageQuestion("recaps")).toBe(false);
    expect(
      scoreJumpEntry({ label: "Approvals", hint: "/approvals" }, "Approvals"),
    ).toBeGreaterThan(
      scoreJumpEntry({ label: "Account Map", hint: "/account-map" }, "Approvals"),
    );
  });

  it("Item #3 & #4: SparkSheet spark-scale + Lucide X, StoreSheet sticky footer, 2-col Request workspace + 5-step lifecycle + gated NotesLoader", () => {
    const sheet = readSrc("src/shared/SparkSheet.tsx");
    expect(sheet).toContain("spark-scale");
    expect(sheet).not.toContain(">✕<");

    const reqView = readSrc("src/requests/SparkRequestView.tsx");
    expect(reqView).toContain("xl:grid-cols-[minmax(0,1fr)_340px]");
    expect(reqView).toContain('data-testid="request-lifecycle-stepper"');

    const steps = computeRequestLifecycleSteps({
      statusSlug: "approved",
      events: [{ recapCount: 1, approvedRecapCount: 1, hasAmbassadors: true }],
    });
    expect(steps.map((s) => s.label)).toEqual([
      "Requested",
      "Approved",
      "Staffed",
      "Shift Complete",
      "Recap Approved",
    ]);
    expect(steps.every((s) => s.state === "done")).toBe(true);
  });

  it("Item #5, #6 & #7: Upcoming readiness band + .ics, zero double-padding on Finance/Imports, Jobs KPI band, People unified tabs & Payroll table", () => {
    const upcoming = readSrc("src/components/pages/upcoming/SparkUpcomingEvents.tsx");
    expect(upcoming).toContain('data-testid="upcoming-readiness-kpi-band"');
    expect(upcoming).toContain("downloadShiftsIcs");

    const finance = readSrc("src/pilot/FinanceQueuePage.tsx");
    const imports = readSrc("src/pilot/ProviderImportsPage.tsx");
    expect(finance).not.toContain("p-4 lg:p-8");
    expect(imports).not.toContain("p-4 lg:p-8");

    const jobs = readSrc("src/components/pages/jobs/SparkJobs.tsx");
    expect(jobs).toContain('data-testid="jobs-kpi-band"');

    const payroll = readSrc("src/components/pages/wingspan/SparkPayroll.tsx");
    expect(payroll).toContain('data-testid="wingspan-payroll-kpi-band"');
    expect(payroll).toContain("<table");
  });

  it("Item #8, #9 & #10: Optimistic keyboard approvals (D/F/Z + 1-5), 1-line setup signals & cache, Slack formatter & Portfolio executive brief", () => {
    expect(
      resolveApprovalListKey({ key: "d", isTypingTarget: false, hasRows: true }),
    ).toBe("decline");
    expect(
      resolveApprovalListKey({ key: "f", isTypingTarget: false, hasRows: true }),
    ).toBe("feedback");
    expect(
      resolveApprovalListKey({
        key: "z",
        isTypingTarget: false,
        hasRows: false,
        hasPendingUndo: true,
      }),
    ).toBe("undo");
    expect(
      resolveQuickReasonShortcut("2", REQUEST_DECLINE_QUICK_REASONS)?.key,
    ).toBe("2");

    expect(hasLiveProgramSignals({ done30d: 1 })).toBe(true);
    expect(hasLiveProgramSignals({ pendingWalkups: 2 })).toBe(true);
    expect(hasLiveProgramSignals({ weeklySummary: "Strong weekend." })).toBe(true);
    expect(hasLiveProgramSignals({})).toBe(false);

    const onboardingClient = readSrc(
      "src/components/pages/help/brandOnboardingClient.ts",
    );
    expect(onboardingClient).toContain("bypassCache?: boolean");

    const slack = formatAskSparkForSlack(
      "**Top store:** [Total Wine #42](/store/42)",
      {
        brandName: "Liquid Death",
        windowLabel: "Last 90d",
        channelLabel: "Field Events",
      },
    );
    expect(slack).toContain("*Ask Spark · Liquid Death* · Last 90d · Channel: Field Events");
    expect(slack).toContain("*Top store:*");
    expect(slack).toContain("<https://client.igniteproductions.co/store/42|Total Wine #42>");

    const brief = buildPortfolioExecutiveBrief({
      canAccessPortfolio: true,
      brandCount: 1,
      startDate: "2026-11-01",
      endDate: "2026-12-01",
      totalRecapsApproved: 10,
      totalConversionBase: 1000,
      totalConsumersSampled: 1000,
      totalUnitsSold: 264,
      overallConversionPct: 26.4,
      totalSpendAmount: 4000,
      totalBudgetTarget: 5000,
      totalUpcomingShifts: 4,
      totalPendingRecaps: 2,
      caveat: "",
      brands: [
        {
          tenantId: "1",
          tenantUuid: "u-1",
          tenantName: "Liquid Death",
          recapsApproved: 10,
          eventsApproved: 9,
          consumersSampled: 1000,
          unitsSold: 264,
          conversionPct: 26.4,
          conversionSold: 264,
          conversionBase: 1000,
          spendAmount: 4000,
          budgetTarget: 5000,
          pacingPct: 80,
          upcomingShifts: 4,
          pendingRecaps: 2,
          posActiveImports: 0,
        },
      ],
    });
    expect(brief).toContain("*Portfolio Executive Brief · 2026-11-01 → 2026-12-01*");
    expect(brief).toContain("Liquid Death");
    expect(brief).toContain("9 events · 1,000 sampled · 264 units sold");
    expect(brief).toContain(
      "26.4% retail and on-premise conversion, of 1,000 counted for conversion",
    );
  });
});

describe("Wave 24 — Field Events vs. In-Store & On-Premise Channel Split", () => {
  it("normalizes channel lenses and builds multi-channel lens pills + retail/onprem sub-pills", () => {
    expect(normalizeChannelLens("field")).toBe("field");
    expect(normalizeChannelLens("onprem")).toBe("onprem");
    expect(normalizeChannelLens("invalid")).toBe("all");
    expect(channelLensLabel("store")).toBe("In-Store & On-Premise");
    expect(channelLensLabel("field")).toBe("Field Events");

    const options = buildChannelLensOptions({
      hasMultipleChannels: true,
      retailRecaps: 14,
      onpremRecaps: 6,
      fieldRecaps: 5,
      totalRecaps: 25,
      totalEvents: 25,
      storeEvents: 20,
      storeSampled: 1400,
      storeUnitsSold: 380,
      storeConversionBase: 1400,
      storeConversionPct: 27.1,
      storeDoorsHit: 18,
      retailEvents: 14,
      retailSampled: 1000,
      retailUnitsSold: 290,
      retailConversionPct: 29.0,
      retailDoorsHit: 12,
      onpremEvents: 6,
      onpremSampled: 400,
      onpremUnitsSold: 90,
      onpremConversionPct: 22.5,
      onpremAccountSpend: 1250,
      onpremAccountsHit: 6,
      fieldEvents: 5,
      fieldSampled: 2200,
      fieldPeopleEngaged: 2600,
      fieldHours: 28,
      fieldSamplesPerHour: 78.6,
      fieldAvgPerEvent: 440,
      fieldPurchaseIntentPct: 71.2,
      fieldVenuesHit: 5,
    });
    expect(options.filter((o) => !o.isSubOption).map((o) => o.key)).toEqual([
      "all",
      "store",
      "field",
    ]);
    expect(options.filter((o) => o.isSubOption).map((o) => o.key)).toEqual([
      "retail",
      "onprem",
    ]);
  });

  it("adapts RecapCard & Quick-Peek stats and badges to In-Store, On-Premise, and Field Event channels", () => {
    expect(classifyRecapChannelBadge("event").label).toBe("Field Event");
    expect(classifyRecapChannelBadge("onprem").label).toBe("On-Premise");
    expect(classifyRecapChannelBadge("retail").label).toBe("In-Store");

    const fieldStats = resolveRecapChannelStats(
      {
        recapType: "event",
        engagements: 480,
        consumersSampled: 480,
        peopleEngaged: 620,
        productsSold: null,
        fileCount: 7,
      },
      { convValue: "—", convLive: false },
    );
    expect(fieldStats.map((s) => s.label)).toEqual(["Sampled", "Engaged", "Photos"]);
    expect(fieldStats.some((s) => s.label === "Conv")).toBe(false);

    const onpremStats = resolveRecapChannelStats(
      {
        recapType: "onprem",
        engagements: 110,
        consumersSampled: 110,
        productsSold: 38,
        accountSpendAmount: 425,
      },
      { convValue: "34.5%", convLive: true },
    );
    expect(onpremStats[2]).toEqual({ label: "Tab spend", value: "$425" });

    const retailStats = resolveRecapChannelStats(
      {
        recapType: "retail",
        engagements: 90,
        consumersSampled: 90,
        productsSold: 27,
      },
      { convValue: "30.0%", convLive: true },
    );
    expect(retailStats.map((s) => s.label)).toEqual(["Sampled", "Sold", "Conv"]);
  });

  it("filters Account Map pins by channel and guards Buyer Report retail scope", () => {
    const pins = [
      { id: "1", channel: "retail" },
      { id: "2", channel: "onprem" },
      { id: "3", channel: "event" },
      { id: "4", channel: null },
    ];
    expect(filterAccountMapPinsByChannel(pins, "all")).toHaveLength(4);
    expect(filterAccountMapPinsByChannel(pins, "retail")).toHaveLength(2);
    expect(filterAccountMapPinsByChannel(pins, "onprem")).toHaveLength(1);
    expect(filterAccountMapPinsByChannel(pins, "event")).toHaveLength(1);

    const stage = readSrc("src/components/charts/ProgramPerformanceStage.tsx");
    expect(stage).toContain('data-testid="program-channel-lens-bar"');
    expect(stage).toContain('data-testid="channel-comparison-strip"');

    const map = readSrc("src/components/pages/map/SparkAccountMap.tsx");
    expect(map).toContain('data-testid="account-map-channel-filter"');

    const buyer = readSrc("src/pilot/BuyerReportPage.tsx");
    expect(buyer).toContain('data-testid="buyer-report-channel-scope"');
  });

  it("keeps mandatory What's New release notes bumped & cleanly split for Waves 23 and 24", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID).toBeTruthy();
    expect(LATEST_STAFF_WHATS_NEW_ID).toBeTruthy();
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));
    expect(clientIds.has("2026-12-13s61")).toBe(true);
    expect(clientIds.has("2026-12-13s62")).toBe(true);
    expect(clientIds.has("2026-12-13s61o")).toBe(false);
    expect(clientIds.has("2026-12-13s62o")).toBe(false);
    expect(staffIds.has("2026-12-13s61o")).toBe(true);
    expect(staffIds.has("2026-12-13s62o")).toBe(true);
  });
});

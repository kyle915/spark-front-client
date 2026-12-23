import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * A demo's units count toward a conversion rate only where that demo has people
 * or samples to divide them by. The server applies the rule, so the website
 * shows its rate and leaves a blank one blank.
 */
const hoisted = vi.hoisted(() => ({
  lazyQueryMock: vi.fn<(...args: unknown[]) => unknown>(() => ({})),
}));

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: (...args: unknown[]) => hoisted.lazyQueryMock(...args),
  useMutation: () => [vi.fn(), false] as const,
  useRelayEnvironment: () => ({}),
}));

vi.mock("@/hooks/useSparkRole", () => {
  const role = () => ({
    role: "admin",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: vi.fn(),
  });
  return { default: role, useSparkRole: role };
});

vi.mock("@/components/charts/ChartBlock", () => ({
  default: ({ title, tableRows }: { title: string; tableRows?: unknown }) => (
    <pre data-chart={title}>{JSON.stringify(tableRows)}</pre>
  ),
}));

import { CohortAndRepeatSection } from "@/components/pages/reports/CohortAndRepeatSection";
import {
  PlanResultsTab,
  buildPlanResultsBriefText,
  buildPlanResultsCsv,
} from "@/plans/PlanResultsTab";
import { formatActivationPlansPortfolioBrief } from "@/plans/PlansList";
import { visitsConversionPct } from "@/public/store/storeDossierBriefHelpers";
import { buildCustomRecapCollageKpis } from "@/recap/RecapCustomView";

const targets: ComponentProps<typeof PlanResultsTab>["targets"] = {
  name: "Spring sampling",
  channels: ["retail"],
  targetCount: 10,
};

type Results = Parameters<typeof buildPlanResultsCsv>[0];

/** 70 sold and 250 sampled, but only 40 of the 70 had anyone to divide by. */
const results = {
  planId: "1",
  planUuid: "plan-1",
  kpis: {
    plannedCount: 9,
    approvedCount: 9,
    staffedCount: 9,
    executedCount: 8,
    verifiedCount: 8,
    consumersSampled: 250,
    samplesDistributed: 250,
    unitsSold: 70,
    cansSold: 70,
    packsSold: 0,
    casesCommitted: 0,
    conversionPct: 26.7,
    firstTimeConsumers: 0,
    actualSpend: 0,
    costPerSample: null,
    costPerUnit: null,
  },
  byChannel: [],
  weekly: [],
  topVenues: [
    {
      venue: "Store 2",
      city: "Town C",
      state: "CO",
      channel: "retail",
      visits: 2,
      consumersSampled: 100,
      unitsSold: 30,
      conversionPct: 12.5,
      casesCommitted: 0,
    },
  ],
  byMarket: [
    // 10 of 50 would be 20%; the server divides by the people engaged.
    { market: "Market B", planned: 3, verified: 2, samples: 50, unitsSold: 10, conversionPct: 16.1 },
    { market: "Market C", planned: 2, verified: 2, samples: 100, unitsSold: 30, conversionPct: null },
  ],
  skus: [],
  photos: [],
  quotes: [],
} as unknown as Results;

afterEach(() => {
  hoisted.lazyQueryMock.mockReset();
  vi.unstubAllGlobals();
});

describe("plan results", () => {
  it("copies the server's rate for each market and no rate where it is blank", () => {
    const text = buildPlanResultsBriefText({ targets, results, pureDrop: false });
    expect(text).toContain("Market B: 2/3 stops, 50 sampled, 10 units sold, 16.1% conversion");
    expect(text).toMatch(/Market C: 2\/2 stops, 100 sampled, 30 units sold$/m);
    expect(text).toContain("Store 2 (Town C, CO): 2 visits, 100 sampled, 30 units sold, 12.5% conversion");
    expect(text).not.toContain("30%");
  });

  it("never says the plan's rate is units sold over consumers sampled", () => {
    const text = buildPlanResultsBriefText({ targets, results, pureDrop: false });
    expect(text).toMatch(/^Units sold: 70$/m);
    expect(text).toMatch(/^Conversion: 26\.7% \(from stops that recorded people or samples\)$/m);
    expect(text).not.toMatch(/% of [\d,]+ sampled/);
  });

  it("exports a blank cell for a market with no rate", () => {
    const rows = buildPlanResultsCsv(results).split("\n");
    expect(rows.find((r) => r.includes("Market B"))).toContain("50,10,16.1%");
    expect(rows.find((r) => r.includes("Market C"))).toMatch(/100,30,,\s*$/);
  });

  it("shows the same on the page", () => {
    hoisted.lazyQueryMock.mockReturnValue({ activationPlanResults: results });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PlanResultsTab planUuid="plan-1" refreshKey={0} targets={targets} />
      </MemoryRouter>,
    );
    expect(html).toContain("26.7%");
    expect(html).toContain("From stops that recorded people or samples");
    expect(html).not.toContain("Sold per 100 sampled");
    expect(html).not.toContain("70 sold, 250 sampled");
    expect(html).toContain("16.1%");
    // Market C's own 30 over 100.
    expect(html).not.toMatch(/\b30(\.0)?%/);
  });
});

describe("plan list", () => {
  const plan = (outcomes: Record<string, unknown>) =>
    ({
      id: "p",
      uuid: "p",
      name: "Plan",
      stage: "active",
      startDate: "2026-11-01",
      endDate: "2026-12-31",
      targetCount: 10,
      activationTypes: ["retail"],
      markets: [],
      focusRetailers: [],
      pipeline: { planned: 5, approved: 5, staffed: 5, executed: 5, verified: 5, recapsDue: 0 },
      outcomes: { casesCommitted: 0, pendingApprovalCount: 0, channelCounts: [], ...outcomes },
    }) as never;

  it("divides the units that count by what they are divided by, over every plan", () => {
    const text = formatActivationPlansPortfolioBrief([
      plan({ consumersSampled: 250, unitsSold: 70, conversionPct: 26.7, conversionUnits: 40, conversionBase: 150 }),
      plan({ consumersSampled: 50, unitsSold: 20, conversionPct: 40, conversionUnits: 20, conversionBase: 50 }),
    ]);
    expect(text).toContain("300 consumers sampled · 90 units sold");
    // 60 of 200. The old line said 90 of 300 sampled.
    expect(text).toContain("30.0% conversion (60 sold of 200 counted for conversion)");
    expect(text).not.toContain("% of sampled");
  });

  it("gives no rate when no plan has anything to divide by", () => {
    const text = formatActivationPlansPortfolioBrief([
      plan({ consumersSampled: 100, unitsSold: 30, conversionPct: null, conversionUnits: 0, conversionBase: 0 }),
    ]);
    expect(text).toContain("30 units sold");
    expect(text).not.toContain("conversion");
  });
});

describe("repeat-visit chart", () => {
  it("leaves a visit number with no rate blank, not 0%", () => {
    vi.stubGlobal("window", {
      location: { hash: "#report-repeat" },
      matchMedia: () => ({ matches: false }),
    });
    const visit = (label: string, conversionPct: number | null) => ({
      key: label,
      label,
      visits: 12,
      uniqueStores: 10,
      consumers: 300,
      unitsSold: 90,
      avgConsumers: 25,
      avgUnitsSold: 7.5,
      conversionPct,
      firstTimePct: null,
    });
    hoisted.lazyQueryMock.mockReturnValue({
      tenantRepeatVisitCurve: {
        totalVisits: 24,
        repeatStoreCount: 10,
        byVisitOrdinal: [visit("Visit #1", 31.5), visit("Visit #2", null)],
        byCadence: [],
        oneVisitWinners: [],
        fatiguedStores: [],
      },
    });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CohortAndRepeatSection tenantId="t-1" startDate="2026-11-01" endDate="2026-12-01" />
      </MemoryRouter>,
    ).replaceAll("&quot;", '"');
    expect(html).toContain('{"label":"Visit #1","value":31.5');
    expect(html).toContain('{"label":"Visit #2","value":"","emptyNote":"No rate"');
  });
});

describe("one recap's photo card", () => {
  it("divides a dry demo by the people engaged", () => {
    expect(
      buildCustomRecapCollageKpis({
        sampled: 10,
        sold: 9,
        peopleEngaged: 60,
        isDryDemo: true,
        recapType: "retail",
      }),
    ).toEqual([
      { label: "Engaged", value: "60" },
      { label: "Sold", value: "9" },
      { label: "Conversion", value: "15.0%" },
    ]);
  });

  it("gives a dry demo with nobody counted no rate", () => {
    const labels = (peopleEngaged: number | null) =>
      buildCustomRecapCollageKpis({
        sampled: 10,
        sold: 9,
        peopleEngaged,
        isDryDemo: true,
        recapType: "retail",
      }).map((k) => k.label);
    expect(labels(null)).not.toContain("Conversion");
    expect(labels(0)).not.toContain("Conversion");
  });
});

describe("shared store page visit total", () => {
  it("keeps out the units of a visit with nothing to divide by", () => {
    expect(
      visitsConversionPct([
        { unitsSold: 30, conversionBase: 100 },
        { unitsSold: 25, conversionBase: null },
        { unitsSold: 0, conversionBase: 50 },
      ]),
    ).toBe(20);
    expect(visitsConversionPct([{ unitsSold: 25, conversionBase: null }])).toBeNull();
    expect(visitsConversionPct([])).toBeNull();
  });
});

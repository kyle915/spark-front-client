/** Small answers for the report and staff-only panels the dashboard loads as you scroll. */
const daysAgo = (n: number) =>
  new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const MONTHS = [7, 8, 9, 10, 11, 12].map((m) => `2026-${String(m).padStart(2, "0")}`);

const mention = (key: string, label: string, polarity: string, counts: number[]) => ({
  key,
  label,
  polarity,
  counts,
  total: counts.reduce((sum, n) => sum + n, 0),
  current: counts[5],
  previous: counts[4],
  currentShare: 32,
  previousShare: 21,
  direction: "up",
  quote: "Loved the citrus flavor.",
});

const kpis = (recaps: number, consumers: number, units: number) => ({
  events: recaps,
  recaps,
  consumersReached: consumers,
  samplesDistributed: consumers + 60,
  productsSold: units,
  cansSold: units,
  packsSold: 0,
  totalEngagements: consumers,
  firstTimeConsumers: 486,
  brandAwareConsumers: 243,
  willingToPurchase: 567,
  program: {
    recaps,
    demos: recaps,
    consumersSampled: consumers,
    unitsSold: units,
    cansSold: units,
    packsSold: 0,
    conversionPct: Math.round((units / consumers) * 1000) / 10,
    dryDemos: 0,
    dryPeopleEngaged: 0,
    firstTimeConsumers: 486,
    firstTimeBase: consumers,
    brandAwareConsumers: 243,
    willingToPurchase: 567,
  },
});

const fieldTotal = (label: string, total: number) => ({
  label,
  total,
  recaps: 18,
  average: Math.round((total / 18) * 10) / 10,
  isPercent: false,
  kind: "number",
  sampledQuestion: false,
});

export const REPORT_PANELS: Record<string, Record<string, unknown>> = {
  ShelfSummaryQuery: {
    shelfSummary: {
      status: "ready",
      visits: 18,
      onShelf: 15,
      notFound: 2,
      notFoundMore: 0,
      unclear: 1,
      unreadVisits: 0,
      priceTagVisible: 13,
      notFoundStores: [
        { eventDate: daysAgo(6), storeName: "Sprouts #231" },
        { eventDate: daysAgo(12), storeName: "Whole Foods #119" },
      ],
    },
  },
  TenantCompetitorMentionsQuery: {
    tenantCompetitorMentions: {
      status: "ready",
      truncated: false,
      commentCount: 42,
      mentionCommentCount: 6,
      recapCount: 18,
      brands: [
        {
          brand: "Another sparkling water",
          preferOurs: 4,
          preferTheirs: 1,
          neutral: 1,
          recapCount: 6,
          quote: "This one tastes cleaner.",
        },
      ],
    },
  },
  TenantFeedbackThemesQuery: {
    tenantFeedbackThemes: {
      status: "ready",
      truncated: false,
      generatedAt: `${daysAgo(0)}T12:00:00+00:00`,
      commentCount: 42,
      recapCount: 18,
      sentences: [{ section: "liked", text: "Shoppers liked the citrus flavor." }],
      themes: [
        { section: "liked", label: "Citrus flavor", recapCount: 11, quote: "Loved the citrus." },
        { section: "passed", label: "Price", recapCount: 4, quote: "A little pricey." },
      ],
    },
  },
  TenantProductRegionsQuery: {
    tenantProductRegions: {
      status: "not_enough",
      commentsStatus: "not_enough",
      hasSampled: false,
      hasSold: false,
      minStateRecaps: 3,
      recapCount: 18,
      states: [],
    },
  },
  TenantRecapFieldTotalsQuery: {
    tenantBoothDayCounting: false,
    tenantRecapFieldTotals: [
      {
        section: "Sales",
        fields: [fieldTotal("Units sold", 312), fieldTotal("Single cans sold", 188)],
      },
    ],
  },
  TenantMentionTrendsQuery: {
    tenantMentionTrends: {
      status: "ready",
      months: MONTHS,
      recapCounts: [9, 11, 12, 10, 14, 18],
      compareMonth: MONTHS[5],
      priorMonth: MONTHS[4],
      minMonthRecaps: 5,
      minTrendMentions: 3,
      otherCount: 2,
      headlines: ["Citrus flavor is mentioned more often this month."],
      taggedAt: `${daysAgo(0)}T12:00:00+00:00`,
      themes: [mention("citrus", "Citrus flavor", "positive", [2, 3, 4, 3, 5, 11])],
      brands: [],
    },
  },
  ProgramTotalsQuery: {
    tenantConsumerBreakdown: {
      total: 810,
      events: 18,
      recaps: 18,
      byMonth: [
        { monthStart: "2026-10-01", consumers: 240, recaps: 5 },
        { monthStart: "2026-11-01", consumers: 570, recaps: 13 },
      ],
    },
    priorBreakdown: { total: 690, events: 14, recaps: 14 },
    tenantKpiComparison: {
      currentLabel: "Oct 20 – Nov 18, 2026",
      previousLabel: "Sep 20 – Oct 19, 2026",
      current: kpis(18, 810, 312),
      previous: kpis(14, 690, 260),
      months: [
        { month: "2026-10", recaps: 5, engagements: 240, samples: 280, consumersSampled: 240, unitsSold: 92 },
        { month: "2026-11", recaps: 13, engagements: 570, samples: 660, consumersSampled: 570, unitsSold: 220 },
      ],
    },
  },
  UntrackedMetricsQuery: { tenantKpiStatus: { untrackedMetrics: [] } },
};

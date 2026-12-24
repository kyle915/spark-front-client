import type { Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./mockGraphql";
import { withCountFields } from "./countFields";
import { photoGallery, photoRecaps, serveFieldPhotos, TODAY, type FieldPhoto } from "./fieldPhotos";
import { REPORT_PANELS } from "./reportPanels";

/** A made-up brand with a full set of results, on a day that never moves. */
export { TODAY };

export type Json = Record<string, unknown>;
const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => ymd(new Date(TODAY.getTime() - n * DAY));
const mondayOf = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
};
/** Mondays of every week the dates touch. */
function mondays(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = mondayOf(start); ymd(d) <= end; d = new Date(d.getTime() + 7 * DAY)) out.push(ymd(d));
  return out;
}
const WAVE = [612, 744, 538, 881, 467, 702, 655, 918, 590, 733, 804, 520, 698, 845, 611];

/** Each store's part of everything sampled: in these dates, and in the dates before. Both add up to 1. */
const STORES: ReadonlyArray<[string, string, number, number]> = [
  ["Whole Foods #104 — Austin, TX", "TX", 0.17, 0.13],
  ["Sprouts #218 — Denver, CO", "CO", 0.14, 0.17],
  ["Publix #412 — Tampa, FL", "FL", 0.12, 0.12],
  ["Kroger #31 — Dallas, TX", "TX", 0.11, 0.13],
  ["Central Market #2 — Houston, TX", "TX", 0.1, 0.11],
  ["Harris Teeter #88 — Charlotte, NC", "NC", 0.09, 0.07],
  ["Safeway #1204 — Phoenix, AZ", "AZ", 0.08, 0.06],
  ["Sprouts #51 — Scottsdale, AZ", "AZ", 0.07, 0.11],
  ["Whole Foods #322 — Orlando, FL", "FL", 0.07, 0.06],
  ["Kroger #19 — Nashville, TN", "TN", 0.05, 0.04],
];

/** A whole number shared out so that the parts add up to it again. */
function shareOut(total: number, shares: readonly number[]): number[] {
  const parts = shares.map((share) => Math.floor(total * share + 1e-9));
  const byRest = shares
    .map((share, i) => [total * share - parts[i], i] as const)
    .sort((a, b) => b[0] - a[0]);
  for (let left = total - parts.reduce((sum, n) => sum + n, 0), n = 0; left > 0; left--, n++) parts[byRest[n][1]] += 1;
  return parts;
}

function breakdown(start: string, end: string, factor: number, earlier = false): Json {
  const weeks = mondays(start, end);
  const byWeek = weeks.map((weekStart, i) => {
    const share = i === weeks.length - 1 ? 0.4 : 1;
    const consumers = Math.round(WAVE[i % WAVE.length] * factor * share);
    return { weekStart, consumers, recaps: Math.max(1, Math.round(consumers / 72)) };
  });
  const total = byWeek.reduce((s, w) => s + w.consumers, 0);
  const recaps = byWeek.reduce((s, w) => s + w.recaps, 0);
  const shares = STORES.map(([, , now, before]) => (earlier ? before : now));
  const consumers = shareOut(total, shares);
  const visits = shareOut(recaps, shares);
  const byStore = STORES.map(([label, , share], i) => ({
    label,
    kind: "named",
    consumers: consumers[i],
    recaps: visits[i],
    storeKey: `s${Math.round(share * 1000)}`,
  }));
  const states = new Map<string, { consumers: number; recaps: number }>();
  STORES.forEach(([, state], i) => {
    const row = states.get(state) ?? { consumers: 0, recaps: 0 };
    row.consumers += byStore[i].consumers;
    row.recaps += byStore[i].recaps;
    states.set(state, row);
  });
  return {
    total,
    recaps,
    events: recaps,
    byWeek,
    byStore,
    byState: [...states].map(([label, row]) => ({ label, kind: "named", ...row })),
    storeCount: STORES.length,
    stateCount: states.size,
  };
}

function sales(start: string, end: string, factor: number, rate: number) {
  return mondays(start, end).map((weekStart, i, all) => {
    const share = i === all.length - 1 ? 0.4 : 1;
    const base = Math.round(WAVE[i % WAVE.length] * factor * share * 0.92);
    const sold = Math.round(base * (rate + (i % 3) * 0.02));
    const events = Math.max(1, Math.round(base / 72));
    return { weekStart, sold, base, recaps: events, events, pct: (sold / base) * 100 };
  });
}
const add = (rows: { sold: number; base: number; events: number }[]) => {
  const sold = rows.reduce((s, r) => s + r.sold, 0);
  const base = rows.reduce((s, r) => s + r.base, 0);
  return { sold, base, events: rows.reduce((s, r) => s + r.events, 0), pct: Math.round((sold / base) * 1000) / 10 };
};

export function stage(v: Json, channels: boolean): Json {
  const [start, end, pStart, pEnd] = [v.startDate, v.endDate, v.priorStartDate, v.priorEndDate].map(String);
  const cur = breakdown(start, end, 1);
  const prior = breakdown(pStart, pEnd, 0.72, true);
  const now = sales(start, end, 1, 0.33);
  const before = sales(pStart, pEnd, 0.72, 0.29);
  const a = add(now);
  const b = add(before);
  return {
    currentBreakdown: cur,
    priorBreakdown: prior,
    tenantConversionKpis: {
      sold: a.sold,
      engagements: a.base,
      pct: a.pct,
      previousSold: b.sold,
      previousEngagements: b.base,
      previousPct: b.pct,
      drySold: 0,
      dryEngagements: 0,
      dryRecaps: 0,
      unpairedDryRecaps: 0,
      recaps: a.events,
      previousRecaps: b.events,
      sparseNote: null,
      currentLabel: "This period",
      previousLabel: "Prior period",
      byWeek: now,
      previousByWeek: before,
    },
    tenantChannelSplit: {
      hasMultipleChannels: channels,
      retailRecaps: Math.round(Number(cur.recaps) * 0.8),
      onpremRecaps: Math.round(Number(cur.recaps) * 0.2),
      fieldRecaps: 0,
      totalRecaps: cur.recaps,
      storeEvents: cur.events,
      storeSampled: cur.total,
      storeUnitsSold: a.sold,
      storeConversionBase: a.base,
      storeConversionPct: a.pct,
      storeDoorsHit: 10,
      retailEvents: Math.round(Number(cur.recaps) * 0.8),
      retailSampled: Math.round(Number(cur.total) * 0.8),
      retailUnitsSold: Math.round(a.sold * 0.85),
      retailConversionPct: 36.2,
      retailDoorsHit: 8,
      onpremEvents: Math.round(Number(cur.recaps) * 0.2),
      onpremSampled: Math.round(Number(cur.total) * 0.2),
      onpremUnitsSold: Math.round(a.sold * 0.15),
      onpremConversionPct: 24.1,
      onpremAccountSpend: 0,
      onpremAccountsHit: 2,
      fieldEvents: 0,
      fieldSampled: 0,
      fieldPeopleEngaged: 0,
      fieldHours: 0,
      fieldSamplesPerHour: null,
      fieldAvgPerEvent: null,
      fieldPurchaseIntentPct: null,
      fieldVenuesHit: 0,
    },
  };
}

const driver = (dimension: string, label: string, metric: string, prior: number, now: number, share: number | null) => ({
  dimension,
  key: label,
  label,
  metric,
  delta: Math.round((now - prior) * 10) / 10,
  priorValue: prior,
  currentValue: now,
  direction: now >= prior ? "up" : "down",
  shareOfChangePct: share,
});

const WHAT_CHANGED = {
  tenantWhatChanged: {
    text: "Consumers sampled rose 17% against the period before, led by Whole Foods Market in Texas. Conversion rose 3.7 points.",
    source: "computed",
    previousStartDate: null,
    previousEndDate: null,
    conversionDeltaPts: 3.7,
    // The same figures as the lists and the map.
    drivers: [
      driver("chain", "Whole Foods Market", "sampled", 482, 711, 54),
      driver("state", "TX", "sampled", 939, 1126, 44),
      driver("chain", "Sprouts Farmers Market", "sampled", 710, 622, -21),
      driver("sku", "Citrus Spark 12oz Sparkling Functional Beverage", "conversion", 28.3, 34.5, 44),
      driver("chain", "Kroger", "conversion", 40.2, 36.5, -12),
    ],
  },
};

const finding = (id: string, code: string, subject: string, text: string) => ({
  id,
  kind: "recommendation",
  code,
  subject,
  text,
  periodStart: daysAgo(30),
  periodEnd: daysAgo(1),
  isDraft: false,
  scopeKey: `store:${id}`,
  visitCount: 4,
  comparisonPeriod: "",
  supportedCost: "920.00",
  adjustedPosUnits: null,
  eligibleStores: [{ storeKey: id, storeLabel: subject }],
  currentActionUuid: null,
  currentActionType: null,
  currentActionStatus: null,
  currentActionOwner: null,
  currentActionProvider: null,
});

const STORE_FINDINGS = {
  tenantStoreInsights: {
    recommendations: [
      finding("s1", "top_store", "Kroger #31", "Kroger #31 converted 42% over 9 visits, the best rate of any store with at least three demos."),
      finding("s2", "low_sales", "Sprouts #218", "Sprouts #218 converted 19% against 33% for the program."),
      finding("s3", "top_store", "Whole Foods #104", "Whole Foods #104 sold 452 units over 17 visits."),
    ],
    alerts: [
      {
        id: "a1",
        kind: "alert",
        code: "no_product_week",
        subject: "",
        text: "Product not found at 2 stores last week: Target #9; Target #14.",
        periodStart: daysAgo(10),
        periodEnd: daysAgo(4),
        isDraft: false,
        scopeKey: "brand",
        visitCount: null,
        comparisonPeriod: "",
      },
    ],
  },
};
const CALLOUTS = {
  tenantCallouts: [
    {
      key: "state:TN",
      kind: "state_quiet",
      text: "Tennessee has had no approved recap for 4 weeks.",
      numbers: [],
      link: { store: null, state: "TN", startDate: daysAgo(30), endDate: daysAgo(1) },
    },
  ],
};
const TILES = {
  tenantInsights: {
    generatedAt: `${daysAgo(0)}T10:00:00Z`,
    scopeLabel: `${daysAgo(30)} → ${daysAgo(1)}`,
    items: [
      { title: "Units sold", detail: "936 products sold.", sentiment: "positive", metric: "936", key: "sales" },
      { title: "Best day", detail: "Saturday demos sampled the most people.", sentiment: "positive", metric: "Saturday", key: "best_day" },
    ],
  },
};

const sku = (productId: string, productName: string, samples: number, units: number, pct: number, prior: number, firstTimePct: number) => ({
  productId,
  productName,
  category: "Sparkling",
  imageUrl: null,
  demosCount: Math.round(samples / 60),
  samplesCount: samples,
  unitsSold: units,
  unitsPerDemo: Math.round((units / Math.round(samples / 60)) * 10) / 10,
  conversionPct: pct,
  firstTimePct,
  conversionSampledBase: samples,
  firstTimeBase: samples,
  themesSource: "computed",
  priorDemosCount: 10,
  priorSamplesCount: Math.round(samples * 0.8),
  priorUnitsSold: Math.round(units * 0.7),
  priorConversionPct: prior,
  weeklyTrend: [],
  topRetailers: [],
  feedbackThemes: [],
  sampleQuotes: [],
});
const SKUS = {
  tenantSkuScorecard: {
    totalSkus: 5,
    totalDemos: 41,
    totalSamples: 3100,
    totalUnitsSold: 936,
    unattributedUnitsSold: 0,
    retailers: [],
    startDate: daysAgo(30),
    endDate: daysAgo(1),
    items: [
      sku("p1", "Citrus Spark 12oz", 1120, 386, 34.5, 28.3, 64),
      sku("p2", "Berry Reserve 12oz", 860, 232, 27, 27.8, 61),
      sku("p3", "Ginger Peach 12oz", 540, 167, 30.9, 26.4, 59),
      sku("p4", "Cold Brew Tonic 8oz", 360, 112, 31.1, 30.2, 55),
      sku("p5", "Hibiscus Lime 12oz", 220, 39, 17.7, 19.6, 52),
    ],
  },
};
const PULSE = {
  tenantSkuPulse: {
    mode: "samples",
    totalSamples: 3100,
    items: SKUS.tenantSkuScorecard.items.map((i) => ({ product: i.productName, samples: i.samplesCount })),
  },
};

const slot = (label: string, recaps: number, sampled: number, sold: number, base: number) => ({
  label,
  recaps,
  sampled,
  sold,
  hours: recaps * 4,
  samplesPerHour: Math.round((sampled / (recaps * 4)) * 10) / 10,
  unitsPerHour: Math.round((sold / (recaps * 4)) * 10) / 10,
  conversionSold: sold,
  conversionBase: base,
  conversionPct: Math.round((sold / base) * 1000) / 10,
  avgUnitsPerVisit: Math.round((sold / recaps) * 10) / 10,
  avgConsumersPerVisit: Math.round((sampled / recaps) * 10) / 10,
});
const EFFICIENCY = {
  tenantFieldEfficiency: {
    total: slot("All", 41, 2962, 936, 2725),
    byWeekday: [slot("Thursday", 7, 466, 133, 429), slot("Friday", 10, 722, 225, 664), slot("Saturday", 15, 1215, 423, 1118), slot("Sunday", 9, 559, 155, 514)],
    byDaypart: [slot("Morning", 8, 493, 141, 454), slot("Midday", 18, 1352, 447, 1244), slot("Afternoon", 15, 1117, 348, 1027)],
    topStores: [slot("Whole Foods #104", 7, 504, 188, 464), slot("Kroger #31", 4, 326, 127, 300), slot("Publix #412", 5, 355, 118, 327)],
    heatmap: [],
    retailers: ["Whole Foods Market", "Kroger", "Publix"],
    recapsWithoutHours: 0,
    headline: "Saturday demos sampled the most people per hour.",
    ratesHeld: 0,
  },
};

const MARKETS = {
  tenantMarketPerformance: [
    ["TX", 1126, 410, 15], ["AZ", 444, 146, 6], ["FL", 562, 190, 8], ["CO", 415, 72, 6], ["NC", 267, 80, 4], ["TN", 148, 38, 2],
  ].map(([state, consumers, sold, events]) => ({
    state,
    eventCount: events,
    recapCount: events,
    consumersReached: consumers,
    samplesDistributed: consumers,
    productsSold: sold,
    totalEngagements: consumers,
  })),
};

const rebookRow = (storeKey: string, storeName: string, state: string, visitsCount: number, consumersSampled: number, unitsSold: number, conversionBase: number) => ({
  storeKey,
  storeName,
  chain: storeName.split(" #")[0],
  state,
  visitsCount,
  auditedVisits: visitsCount,
  consumersSampled,
  unitsSold,
  conversionBase,
  conversionPct: Math.round((unitsSold / conversionBase) * 1000) / 10,
  inStockPct: 100,
  avgFacings: 4,
  oosCount: 0,
  missingPriceTagCount: 0,
  bucket: "scale_rebook",
  reason: "Sells well above the median",
});
const REBOOK_ROWS = [
  rebookRow("s104", "Whole Foods #104", "TX", 7, 504, 188, 464),
  rebookRow("s31", "Kroger #31", "TX", 4, 326, 127, 300),
  rebookRow("s88", "Harris Teeter Neighborhood Food & Pharmacy #88", "NC", 4, 267, 80, 246),
];

/** The panels further down, with the same dates and the same totals as the headline. */
const kpis = (recaps: number, consumers: number, samples: number, units: number) => {
  const program = REPORT_PANELS.ProgramTotalsQuery.tenantKpiComparison as { current: { program: Json } };
  const people = { firstTimeConsumers: Math.round(consumers * 0.54), brandAwareConsumers: Math.round(consumers * 0.26), willingToPurchase: Math.round(consumers * 0.31) };
  return {
    ...program.current,
    ...people,
    events: recaps,
    recaps,
    consumersReached: consumers,
    samplesDistributed: samples,
    productsSold: units,
    cansSold: units,
    totalEngagements: consumers,
    program: {
      ...program.current.program,
      ...people,
      firstTimeBase: Math.round(consumers * 0.89),
      recaps,
      demos: recaps,
      consumersSampled: consumers,
      unitsSold: units,
      cansSold: units,
      conversionPct: Math.round((units / (consumers * 0.92)) * 1000) / 10,
    },
  };
};
const field = (label: string, total: number) => ({ label, total, recaps: 41, average: Math.round((total / 41) * 10) / 10, isPercent: false, kind: "number", sampledQuestion: false });
/** Retailers side by side, adding up to the same 41 recaps, 2,962 people and 936 units as the rest of the page. */
const COHORTS = ([
  ["Whole Foods Market", 10, 6, 711, 240, 36.7],
  ["Sprouts Farmers Market", 8, 5, 622, 201, 35.1],
  ["Kroger", 7, 4, 474, 158, 36.5],
  ["Publix", 5, 3, 355, 109, 33.5],
  ["Central Market", 4, 2, 296, 91, 33.4],
  ["Safeway", 4, 3, 281, 77, 29.8],
  ["Harris Teeter", 3, 2, 223, 60, 28.8],
] as const).map(([label, visits, uniqueStores, consumers, unitsSold, conversionPct]) => ({
  cohortKey: label.toLowerCase(), label, visits, uniqueStores, consumers, unitsSold, conversionPct,
  avgUnitsPerDemo: Math.round((unitsSold / visits) * 10) / 10, avgConsumersPerDemo: Math.round((consumers / visits) * 10) / 10,
  osaRatePct: null, auditedVisits: 0, avgShelfPrice: null, priceVariancePct: null, posLiftPct: null, demoSpend: null, costPerUnit: null,
}));

const PANELS: Record<string, Json> = {
  CohortAnalyticsQueriesCohortMatrixQuery: {
    tenantCohortMatrix: {
      groupBy: "retailer", startDate: null, endDate: null, targetMsrp: null,
      totalVisits: 41, totalConsumers: 2962, totalUnitsSold: 936, overallConversionPct: 34.3, rows: COHORTS,
    },
  },
  ProgramTotalsQuery: {
    tenantConsumerBreakdown: {
      total: 2962,
      events: 41,
      recaps: 41,
      byMonth: [
        { monthStart: "2026-11-01", consumers: 1356, recaps: 19 },
        { monthStart: "2026-12-01", consumers: 1606, recaps: 22 },
      ],
    },
    priorBreakdown: { total: 2536, events: 35, recaps: 35 },
    tenantKpiComparison: {
      currentLabel: "Nov 24 – Dec 23, 2026",
      previousLabel: "Oct 25 – Nov 23, 2026",
      current: kpis(41, 2962, 3100, 936),
      previous: kpis(35, 2536, 2650, 713),
      months: [
        { month: "2026-11", recaps: 19, engagements: 1356, samples: 1420, consumersSampled: 1356, unitsSold: 425 },
        { month: "2026-12", recaps: 22, engagements: 1606, samples: 1680, consumersSampled: 1606, unitsSold: 511 },
      ],
    },
  },
  ShelfSummaryQuery: {
    shelfSummary: { ...(REPORT_PANELS.ShelfSummaryQuery.shelfSummary as Json), visits: 34, onShelf: 29, notFound: 2, unclear: 3, priceTagVisible: 25 },
  },
  TenantCompetitorMentionsQuery: {
    tenantCompetitorMentions: { ...(REPORT_PANELS.TenantCompetitorMentionsQuery.tenantCompetitorMentions as Json), commentCount: 96, recapCount: 41 },
  },
  TenantFeedbackThemesQuery: {
    tenantFeedbackThemes: { ...(REPORT_PANELS.TenantFeedbackThemesQuery.tenantFeedbackThemes as Json), commentCount: 96, recapCount: 41 },
  },
  TenantProductRegionsQuery: {
    tenantProductRegions: { ...(REPORT_PANELS.TenantProductRegionsQuery.tenantProductRegions as Json), recapCount: 41 },
  },
  TenantRecapFieldTotalsQuery: {
    tenantBoothDayCounting: false,
    tenantRecapFieldTotals: [{ section: "Sales", fields: [field("Units sold", 936), field("Single cans sold", 612)] }],
  },
};
const BRIEF = {
  programBrief: {
    enough: true,
    approvedRecaps: 41,
    brief: {
      id: "ProgramBrief:1",
      startDate: "2026-11-24",
      endDate: "2026-12-23",
      preset: "30",
      paragraph: "41 events ran in 6 states and 2,962 consumers were sampled.",
      bullets: ["Citrus flavor came up on 11 recaps."],
      quote: "Loved the citrus flavor.",
      status: "reviewed",
      isDraft: false,
      stale: false,
      autoReviewed: true,
      generatedAt: "2026-12-23T12:00:00Z",
      reviewedByName: null,
      reviewedAt: "2026-12-23T12:00:00Z",
    },
  },
};

const INSIGHTS = (rebooks: boolean) => ({
  tenantProgramDashboardInsights: {
    startDate: daysAgo(30),
    endDate: daysAgo(1),
    msrpDispersion: null,
    funnel: {
      visitsCount: 41, consumersSampled: 2962, samplesPoured: 3100, unitsSold: 936, conversionBase: 2725, conversionPct: 34.3,
      brandSpend: null, costPerTrial: null, costPerUnit: null, firstTimeConsumers: 1610, firstTimeBase: 2640, ntbSharePct: 61, costPerNtbTrier: null,
      topNtbRetailers: [{ retailer: "Whole Foods Market", visitsCount: 10, firstTimeConsumers: 402, sampledBase: 640, ntbSharePct: 62.8 }],
    },
    skuQuadrant: {
      medianSamples: 540,
      medianConversionPct: 30.9,
      items: SKUS.tenantSkuScorecard.items.map((i, n) => ({
        productId: i.productId, productName: i.productName, category: i.category, demosCount: i.demosCount, samplesCount: i.samplesCount,
        unitsSold: i.unitsSold, conversionPct: i.conversionPct, firstTimePct: i.firstTimePct, quadrant: ["workhorse_winner", "traffic_driver", "workhorse_winner", "hidden_gem", "slow_mover"][n],
      })),
    },
    storeActionMatrix: {
      medianConversionPct: 30,
      totalStores: 3,
      scaleCount: 3,
      restockCount: 0,
      fixPlacementCount: 0,
      deprioritizeCount: 0,
      needsDataCount: 0,
      rows: rebooks ? REBOOK_ROWS : [],
    },
    shelfBeforeAfter: [],
    weeklyUnits: [],
    shelfPlacementLift: null,
    priceElasticity: null,
    posHaloCurve: null,
    visionTelemetry: null,
  },
});

/** Every answer for dates without one approved recap: zeros, empty lists, and no rate at all. What is booked stays. */
export function noResults(op: string, data: Json): Json {
  const empty = (value: unknown, key = ""): unknown =>
    typeof value === "number"
      ? /pct|percent|rate/i.test(key)
        ? null
        : 0
      : Array.isArray(value)
        ? []
        : value && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, empty(v, k)]))
          : value;
  return /MyDistributorScope|SidebarCounts|ClientApprovals/.test(op) ? data : (empty(data) as Json);
}

export type StoryOptions = {
  path?: string;
  width?: number;
  height?: number;
  /** More than one sales channel, so the page offers to pick one. */
  channels?: boolean;
  /** How many different things wait for the client. */
  decisions?: 0 | 1 | 3 | 4;
  /** A login that can look and change nothing. */
  viewOnly?: boolean;
  /** Demo photos. Left out, the server has none. */
  photos?: FieldPhoto[];
  /** How many photos there are in all, when that is more than `photos`. */
  photoTotal?: number;
  /** Queries that do not answer. */
  fail?: string[];
  /** Changes an answer, or waits before it, after it was made. */
  answer?: (op: string, data: Json, variables: Json) => Json | Promise<Json>;
};

/** Opens a dashboard on the made-up results. The list it gives back holds every query that was asked. */
export async function openStory(
  page: Page,
  persona: "admin-multi" | "client-single",
  { path, width = 1440, height = 900, channels = false, decisions = 0, viewOnly = false, photos, photoTotal, fail = [], answer }: StoryOptions = {},
): Promise<string[]> {
  await page.clock.setFixedTime(TODAY);
  await page.setViewportSize({ width, height });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  if (photos) await serveFieldPhotos(page);
  const texts = new Map<string, string>();
  const asked: string[] = [];
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as {
      operationName?: string;
      query?: string;
      variables?: Json;
      extensions?: { persistedQuery?: { sha256Hash?: string } };
    } | null;
    const hash = body?.extensions?.persistedQuery?.sha256Hash ?? "";
    if (body?.query && hash) texts.set(hash, body.query);
    const text = body?.query ?? texts.get(hash) ?? "";
    const op = body?.operationName ?? /(?:query|mutation)\s+(\w+)/.exec(text)?.[1] ?? "";
    asked.push(op);
    if (fail.includes(op)) {
      return route.fulfill({ json: { data: null, errors: [{ message: "Not available" }] } });
    }
    const v = body?.variables ?? {};
    const give = async (data: Json) =>
      route.fulfill({ json: { data: withCountFields(answer ? await answer(op, data, v) : data) } });
    switch (op) {
      case "MyDistributorScope":
        return give({
          myDistributorScope: {
            isDistributorScoped: viewOnly,
            distributorNames: viewOnly ? ["North Route"] : [],
          },
        });
      case "ClientHomeOverviewQuery":
      case "ProgramPerformanceStageQuery":
        return give(stage(v, channels));
      case "ProgramReportOverviewQuery": {
        const s = stage(v, channels);
        const metrics = (intent: number, base: number, events: number, sampled: number) => ({
          totalEvents: events,
          consumersSampled: sampled,
          brandAwareness: 61.5,
          purchaseIntent: intent,
          brandAwarenessBase: base,
          purchaseIntentBase: base,
        });
        return give({
          ...s,
          eventDashboard: { metrics: metrics(74.2, 1248, 41, 2962), performanceInsights: { willingToPurchase: 926, knewAboutBrand: 768 } },
          priorDashboard: { metrics: metrics(69.5, 1090, 35, 2536), performanceInsights: { willingToPurchase: 757, knewAboutBrand: 632 } },
          ...PULSE,
          tenantRequestsRollup: {
            totalCount: 33,
            byDay: Array.from({ length: 14 }, (_, i) => ({ date: daysAgo(i * 2 + 1), count: 1 + (i % 4) })),
            byRequestType: [{ name: "Retail Demo", count: 26 }, { name: "Sampling Event", count: 7 }],
            topRetailers: [{ name: "Whole Foods Market", count: 10 }, { name: "Sprouts Farmers Market", count: 8 }, { name: "Kroger", count: 5 }],
          },
        });
      }
      case "TenantPhotoGalleryQuery":
        if (!photos) break;
        return give(photoGallery(photos, photoTotal));
      case "ReportsFieldPhotosQuery":
        if (!photos) break;
        return give(photoRecaps(photos, Number(v.first ?? 10)));
      case "ReportsBestPhotosQuery":
        if (!photos) break;
        return give(photoGallery(photos.filter((photo) => photo.isPick)));
      case "TenantWhatChangedQuery":
        return give(WHAT_CHANGED);
      case "TenantStoreInsightsQuery":
        return give(STORE_FINDINGS);
      case "TenantCalloutsQuery":
        return give(CALLOUTS);
      case "TenantInsightsQuery":
        return give(TILES);
      case "TenantSkuScorecardQuery":
        return give(SKUS);
      case "TenantSkuPulseQuery":
        return give(PULSE);
      case "FieldEfficiencySectionQuery":
        return give(EFFICIENCY);
      case "TenantMarketPerformanceQuery":
        return give(MARKETS);
      case "ClientProgramSnapshotQuery":
        return give({
          currentDashboard: { metrics: { totalEvents: 41, consumersSampled: 2962, purchaseIntent: 74.2, purchaseIntentBase: 1248 }, performanceInsights: { willingToPurchase: 926 } },
          priorDashboard: { metrics: { totalEvents: 35, consumersSampled: 2536, purchaseIntent: 69.5, purchaseIntentBase: 1090 }, performanceInsights: { willingToPurchase: 757 } },
          tenantConversionKpis: null,
          tenantRequestsRollup: null,
        });
      case "SidebarCountsQuery":
        return give({
          sidebarRequestCounts: { tracker: 14, approvals: decisions >= 1 ? 3 : 0, approvalsSlaBreach: 1, upcoming: 7, done30d: 26, recapsDue: 2 },
          sidebarAlertCandidates: decisions >= 3 ? ["a1", "a2"].map((id) => ({ id, createdAt: TODAY.toISOString(), updatedAt: TODAY.toISOString(), statusSlug: "approved" })) : [],
          pendingWalkupCount: 1,
          recapsNeedsReview: { total: 4 },
          myUnreadNotificationCount: decisions >= 3 ? 2 : 0,
        });
      case "ProgramDashboardInsightsQuery":
        return give(INSIGHTS(decisions === 4));
      default:
        if (PANELS[op]) return give(PANELS[op]);
        if (text.includes("programBrief(")) return give(BRIEF);
        break;
    }
    if (op === "ClientApprovalsOverviewQuery" && Number(v.first) === 1) {
      const none = { edges: [], totalCount: 0 };
      return give({
        requests: none,
        recaps: none,
        customRecaps: { edges: [], totalCount: decisions >= 3 ? 2 : 0 },
      });
    }
    return route.fallback();
  });
  await page.goto(path ?? (persona === "client-single" ? "/client-dashboard" : "/"), {
    waitUntil: "domcontentloaded",
  });
  return asked;
}

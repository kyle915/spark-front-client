import type { Page, Route } from "@playwright/test";
import {
  TENANT_A,
  TENANT_B,
  installMockGraphql,
  type MockGraphqlOptions,
} from "./mockGraphql";

export interface CapturedMutation {
  operationName: string;
  query: string;
  variables: Record<string, unknown>;
}

export interface ApqLogEntry {
  operationName: string;
  hash: string | null;
  hadQuery: boolean;
  hit: boolean;
  missReturned: boolean;
}

export interface SprintR2MockOptions extends MockGraphqlOptions {
  /** Weekly consumer trend fixture shape. Default: "multi" (>= 6 non-zero weeks). */
  chartMode?: "multi" | "single" | "empty";
  /** /today fixture shape. Default: "mapped" (3 events with valid coords). */
  todayMode?: "mapped" | "no-coords" | "empty";
  /** /requests/list fixture shape. Default: "populated" (4 requests). */
  trackerMode?: "populated" | "empty";
  /** Whether /request/view/:uuid includes valid coordinates. Default: true. */
  requestMapCoords?: boolean;
  /** Simulate stale/expired session returning "Authentication required". */
  authMode?: "valid" | "stale";
  /** Simulate blocking LegalClickwrap gate. */
  legalNeedsAcceptance?: boolean;
  /** Program Pacing Bar fixture mode. */
  pacingMode?: "active" | "no-plan" | "fully-committed" | "boundary-84";
  /** Happening Today live activations fixture mode. */
  liveMode?: "active" | "quiet" | "all-buckets";
  /** SKU Scorecard fixture mode. */
  scorecardMode?: "populated" | "empty";
  /** Recaps / Approvals fixture mode ("long-store" populates Bottles Beverage Superstore Mount Pleasant). */
  recapMode?: "none" | "long-store";
  /** Account Map fixture mode ("e42" includes recap-derived e42 + s104 pins). */
  accountMapMode?: "default" | "e42";
  /** Initial repair count returned by first RepairAccountMapPinsMutation. */
  initialRepairCount?: number;
  /** Field proof / gallery photos mode. */
  fieldProofMode?: "empty" | "populated";
  /** Optional delay (ms) applied to mutations (e.g., to test !saving Escape guard). */
  mutationDelayMs?: number;
}

export interface SprintR2MockController {
  mutations: CapturedMutation[];
  apqLog: ApqLogEntry[];
  getAccountMapCalls: () => number;
  getRepairCalls: () => number;
  getStoreProfileKeys: () => string[];
  setChartMode: (mode: "multi" | "single" | "empty") => void;
  setTodayMode: (mode: "mapped" | "no-coords" | "empty") => void;
  setTrackerMode: (mode: "populated" | "empty") => void;
  setRequestMapCoords: (enabled: boolean) => void;
  setPacingMode: (mode: "active" | "no-plan" | "fully-committed" | "boundary-84") => void;
  setLiveMode: (mode: "active" | "quiet" | "all-buckets") => void;
  setScorecardMode: (mode: "populated" | "empty") => void;
}

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function mondayWeeksAgo(weeksAgo: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow - weeksAgo * 7);
  return formatLocalYmd(d);
}

function opsTodayYmd(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const R2_WEEKLY_BUCKETS = [
  { weeksAgo: 6, consumers: 120, recaps: 2 },
  { weeksAgo: 5, consumers: 185, recaps: 3 },
  { weeksAgo: 4, consumers: 240, recaps: 4 },
  { weeksAgo: 3, consumers: 160, recaps: 2 },
  { weeksAgo: 2, consumers: 310, recaps: 4 },
  { weeksAgo: 1, consumers: 275, recaps: 3 },
] as const;

export const R2_REQUEST_DETAIL = {
  id: "UmVxdWVzdDoxMDAx",
  uuid: "11111111-aaaa-4111-8111-111111111001",
  name: "Whole Foods #104 — Austin, TX",
  address: "525 N Lamar Blvd, Austin, TX 78703",
  market: "Austin, TX",
  coordinates: [30.2701, -97.7541] as [number, number],
};

export interface MockTrackerRequest {
  id: string;
  uuid: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  address: string;
  market: string;
  statusSlug: string;
  statusName: string;
  retailerName: string;
  requestTypeName: string;
  eventUuid: string | null;
  eventId: string | null;
}

function initialTrackerRequests(): MockTrackerRequest[] {
  return [
    {
      id: "UmVxdWVzdDoxMDEx",
      uuid: "11111111-aaaa-4111-8111-111111111001",
      name: "Whole Foods #104",
      date: "2026-12-08",
      startTime: "2026-12-08T11:00:00",
      endTime: "2026-12-08T15:00:00",
      address: "525 N Lamar Blvd, Austin, TX 78703",
      market: "TX",
      statusSlug: "pending",
      statusName: "Pending",
      retailerName: "Whole Foods #104",
      requestTypeName: "Retail Demo",
      eventUuid: "ev-1011",
      eventId: "RXZlbnQ6MTAxMQ==",
    },
    {
      id: "UmVxdWVzdDoxMDEy",
      uuid: "11111111-aaaa-4111-8111-111111111002",
      name: "Sprouts #218",
      date: "2026-12-07",
      startTime: "2026-12-07T12:00:00",
      endTime: "2026-12-07T16:00:00",
      address: "197 E 3rd Ave, Denver, CO 80203",
      market: "CO",
      statusSlug: "queue",
      statusName: "Queue for Ignite",
      retailerName: "Sprouts #218",
      requestTypeName: "Retail Demo",
      eventUuid: "ev-1012",
      eventId: "RXZlbnQ6MTAxMg==",
    },
    {
      id: "UmVxdWVzdDoxMDEz",
      uuid: "11111111-aaaa-4111-8111-111111111003",
      name: "Central Market #09",
      date: "2026-12-06",
      startTime: "2026-12-06T13:00:00",
      endTime: "2026-12-06T17:00:00",
      address: "4650 W Lovers Ln, Dallas, TX 75209",
      market: "TX",
      statusSlug: "approved",
      statusName: "Approved",
      retailerName: "Central Market #09",
      requestTypeName: "Sampling Event",
      eventUuid: "ev-1013",
      eventId: "RXZlbnQ6MTAxMw==",
    },
    {
      id: "UmVxdWVzdDoxMDE0",
      uuid: "11111111-aaaa-4111-8111-111111111004",
      name: "HEB #42",
      date: "2026-12-05",
      startTime: "2026-12-05T14:00:00",
      endTime: "2026-12-05T18:00:00",
      address: "1601 Nogalitos St, San Antonio, TX 78204",
      market: "TX",
      statusSlug: "scheduled",
      statusName: "Scheduled",
      retailerName: "HEB #42",
      requestTypeName: "Retail Demo",
      eventUuid: "ev-1014",
      eventId: "RXZlbnQ6MTAxNA==",
    },
  ];
}

function extractOperationName(queryText: string, explicitOp?: string): string {
  if (explicitOp) return explicitOp;
  const match = /\b(?:query|mutation)\s+([A-Za-z0-9_]+)/.exec(queryText);
  return match ? match[1] : "";
}

function buildTrackerNode(r: MockTrackerRequest) {
  return {
    __typename: "RequestType",
    id: r.id,
    uuid: r.uuid,
    name: r.name,
    date: r.date,
    startTime: r.startTime,
    endTime: r.endTime,
    address: r.address,
    market: r.market,
    schedulingStatus: "needs_scheduling",
    isNonActiveProductRequired: null,
    activationPlan: null,
    retailer: {
      __typename: "RetailerType",
      id: `UmV0YWlsZXI6${r.uuid.slice(-4)}`,
      name: r.retailerName,
    },
    requestType: {
      __typename: "RequestTypeType",
      id: "UmVxdWVzdFR5cGU6MQ==",
      name: r.requestTypeName,
    },
    productNames: ["Citrus Spark 12oz", "Berry Reserve 12oz"],
    openShiftsOpen: 0,
    openShiftsTotal: 0,
    openShiftsTooltip: "",
    status: {
      __typename: "RequestStatusType",
      id: `U3RhdHVz:${r.statusSlug}`,
      name: r.statusName,
      slug: r.statusSlug,
    },
    rmmAsigned: {
      id: "VXNlcjo1",
      firstName: "Alex",
      lastName: "Rivera",
    },
    event: r.eventUuid
      ? {
          id: r.eventId,
          uuid: r.eventUuid,
          date: r.date,
          startTime: r.startTime,
          assignedAmbassadorsCount: 1,
          confirmedAmbassadorsCount: 1,
        }
      : null,
    recapsFiledCount: 0,
    recapEventUuid: null,
    eventsCount: r.eventUuid ? 1 : 0,
    recapDismissed: false,
  };
}

/**
 * Composable Playwright GraphQL overlay for Sprint R2–R4 tests.
 * Installs `installMockGraphql` first and registers LIFO route handlers for
 * R2 queries/mutations, falling through to `installMockGraphql` via
 * `route.fallback()` for everything else.
 */
export async function installSprintR2Mocks(
  page: Page,
  options: SprintR2MockOptions = {},
): Promise<SprintR2MockController> {
  await installMockGraphql(page, options);

  const state = {
    chartMode: options.chartMode ?? "multi",
    todayMode: options.todayMode ?? "mapped",
    trackerMode: options.trackerMode ?? "populated",
    requestMapCoords: options.requestMapCoords ?? true,
    authMode: options.authMode ?? "valid",
    legalNeedsAcceptance: options.legalNeedsAcceptance ?? false,
    pacingMode: options.pacingMode ?? "active",
    liveMode: options.liveMode ?? "active",
    scorecardMode: options.scorecardMode ?? "populated",
    recapMode: options.recapMode ?? "none",
    accountMapMode: options.accountMapMode ?? "default",
    initialRepairCount: options.initialRepairCount ?? 2,
    fieldProofMode: options.fieldProofMode ?? "empty",
    mutationDelayMs: options.mutationDelayMs ?? 0,
    activeTenantUuid: options.activeTenantUuid ?? TENANT_A.uuid,
    trackerRequests: initialTrackerRequests(),
  };

  const mutations: CapturedMutation[] = [];
  const apqLog: ApqLogEntry[] = [];
  const persistedQueries = new Map<string, string>();
  let accountMapCalls = 0;
  let repairCalls = 0;
  const storeProfileKeys: string[] = [];

  const handleR2Graphql = async (route: Route) => {
    const req = route.request();
    if (req.method() !== "POST") {
      await route.fallback();
      return;
    }

    let payload: {
      query?: string;
      operationName?: string;
      variables?: Record<string, unknown>;
      extensions?: {
        persistedQuery?: {
          version?: number;
          sha256Hash?: string;
        };
      };
    } = {};
    try {
      payload = req.postDataJSON() as typeof payload;
    } catch {
      payload = {};
    }

    const hash = payload.extensions?.persistedQuery?.sha256Hash ?? null;
    let queryText = payload.query ?? "";
    if (queryText && hash) {
      persistedQueries.set(hash, queryText);
      apqLog.push({
        operationName: extractOperationName(queryText, payload.operationName),
        hash,
        hadQuery: true,
        hit: false,
        missReturned: false,
      });
    } else if (!queryText && hash) {
      const cached = persistedQueries.get(hash);
      if (cached) {
        queryText = cached;
        apqLog.push({
          operationName: extractOperationName(queryText, payload.operationName),
          hash,
          hadQuery: false,
          hit: true,
          missReturned: false,
        });
      } else {
        apqLog.push({
          operationName: payload.operationName ?? "",
          hash,
          hadQuery: false,
          hit: false,
          missReturned: true,
        });
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            errors: [
              {
                message: "PersistedQueryNotFound",
                extensions: { code: "PERSISTED_QUERY_NOT_FOUND" },
              },
            ],
          }),
        });
        return;
      }
    }

    const operationName = extractOperationName(queryText, payload.operationName);
    const variables = payload.variables ?? {};

    if (state.authMode === "stale") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: null,
          errors: [{ message: "Authentication required" }],
        }),
      });
      return;
    }

    const isMutation =
      /^\s*mutation\b/i.test(queryText) || /Mutation$/i.test(operationName);

    if (isMutation) {
      mutations.push({
        operationName,
        query: queryText,
        variables,
      });
      if (state.mutationDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, state.mutationDelayMs));
      }
    }

    if (
      operationName === "PilotMutationsSwitchContextMutation" &&
      typeof variables.tenantUuid === "string"
    ) {
      state.activeTenantUuid = variables.tenantUuid;
      await route.fallback();
      return;
    }

    const fulfill = async (data: Record<string, unknown>) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data }),
      });
    };

    // ── Wave 26 composite dashboard queries (must precede substring fallbacks) ──
    if (operationName === "ClientHomeOverviewQuery") {
      const today = opsTodayYmd();
      const statesFilter = Array.isArray(variables.states)
        ? (variables.states as string[]).map((s) => s.toUpperCase())
        : [];
      const chainsFilter = Array.isArray(variables.chains)
        ? (variables.chains as string[])
        : [];
      const scoped = statesFilter.length > 0 || chainsFilter.length > 0;

      const totalMulti = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.consumers, 0);
      const recapsMulti = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.recaps, 0);
      const currentBreakdown =
        state.chartMode === "empty"
          ? {
              total: 0,
              recaps: 0,
              events: 0,
              storeCount: 0,
              stateCount: 0,
              byWeek: [],
              byStore: [],
              byState: [],
            }
          : state.chartMode === "single"
            ? {
                total: 145,
                recaps: 2,
                events: 2,
                storeCount: 1,
                stateCount: 1,
                byWeek: [{ weekStart: mondayWeeksAgo(1), consumers: 145, recaps: 2 }],
                byStore: [
                  {
                    label: "Whole Foods #104 — Austin, TX",
                    kind: "named",
                    consumers: 145,
                    recaps: 2,
                  },
                ],
                byState: [{ label: "TX", kind: "state", consumers: 145, recaps: 2 }],
              }
            : {
                total: totalMulti,
                recaps: recapsMulti,
                events: recapsMulti,
                storeCount: 3,
                stateCount: 3,
                byWeek: R2_WEEKLY_BUCKETS.map((b) => ({
                  weekStart: mondayWeeksAgo(b.weeksAgo),
                  consumers: b.consumers,
                  recaps: b.recaps,
                })),
                byStore: [
                  {
                    label: "Whole Foods #104 — Austin, TX",
                    kind: "named",
                    consumers: 480,
                    recaps: 7,
                  },
                  {
                    label: "Sprouts #218 — Denver, CO",
                    kind: "named",
                    consumers: 350,
                    recaps: 6,
                  },
                  {
                    label: "Publix #412 — Tampa, FL",
                    kind: "named",
                    consumers: 270,
                    recaps: 5,
                  },
                ],
                byState: [
                  { label: "TX", kind: "state", consumers: 480, recaps: 7 },
                  { label: "CO", kind: "state", consumers: 350, recaps: 6 },
                  { label: "FL", kind: "state", consumers: 270, recaps: 5 },
                ],
              };

      const priorBreakdown =
        state.chartMode === "empty"
          ? {
              total: 0,
              recaps: 0,
              events: 0,
              storeCount: 0,
              stateCount: 0,
              byWeek: [],
              byStore: [],
              byState: [],
            }
          : state.chartMode === "single"
            ? {
                total: 108,
                recaps: 2,
                events: 2,
                storeCount: 1,
                stateCount: 1,
                byWeek: [{ weekStart: mondayWeeksAgo(14), consumers: 108, recaps: 2 }],
                byStore: [],
                byState: [],
              }
            : {
                total: 960,
                recaps: 15,
                events: 15,
                storeCount: 3,
                stateCount: 3,
                byWeek: [],
                byStore: [],
                byState: [],
              };

      const tenantConversionKpis =
        state.chartMode === "empty"
          ? {
              sold: 0,
              engagements: 0,
              pct: null,
              previousSold: 0,
              previousEngagements: 0,
              previousPct: null,
              drySold: 0,
              dryEngagements: 0,
              dryRecaps: 0,
              unpairedDryRecaps: 0,
              recaps: 0,
              previousRecaps: 0,
              sparseNote: null,
              currentLabel: "This period",
              previousLabel: "prior window",
            }
          : {
              sold: 492,
              engagements: 1290,
              pct: 38.1,
              previousSold: 380,
              previousEngagements: 1090,
              previousPct: 34.9,
              drySold: 0,
              dryEngagements: 0,
              dryRecaps: 0,
              unpairedDryRecaps: 0,
              recaps: 18,
              previousRecaps: 14,
              sparseNote: null,
              currentLabel: "This period",
              previousLabel: "prior window",
            };

      const pacingBlock =
        state.pacingMode === "no-plan"
          ? {
              programPacing: {
                completed: 0,
                scheduled: 0,
                target: 0,
                remaining: 0,
                pacePct: 0,
                planName: null,
                startDate: null,
                endDate: null,
              },
              activationPlans: [],
            }
          : (() => {
              const completed =
                state.pacingMode === "fully-committed"
                  ? 80
                  : state.pacingMode === "boundary-84"
                    ? 64
                    : scoped
                      ? 24
                      : 74;
              const scheduled =
                state.pacingMode === "fully-committed"
                  ? 25
                  : state.pacingMode === "boundary-84"
                    ? 20
                    : scoped
                      ? 6
                      : 18;
              const target = 100;
              const remaining = Math.max(0, target - completed - scheduled);
              return {
                programPacing: {
                  completed,
                  scheduled,
                  target,
                  remaining,
                  pacePct: Number(((completed / target) * 100).toFixed(1)),
                  planName: "Q4 Retail Wave",
                  startDate: "2026-10-01",
                  endDate: "2026-12-31",
                },
                activationPlans: [
                  {
                    id: "QWN0aXZhdGlvblBsYW46MQ==",
                    uuid: "plan-q4-1",
                    name: "Q4 Retail Wave",
                    startDate: "2026-10-01",
                    endDate: "2026-12-31",
                    targetCount: 100,
                    requestCount: completed + scheduled,
                  },
                ],
              };
            })();

      const photoEdges =
        state.fieldProofMode === "populated"
          ? [
              {
                id: "Q3VzdG9tUmVjYXA6NzAx",
                uuid: "field-proof-1",
                eventDate: "2026-11-28",
                eventRetailer: "Whole Foods #104",
                eventState: "TX",
                customRecapFiles: [
                  {
                    url: "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
                    displayUrl:
                      "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
                    fileType: { name: "image" },
                    fileRecapCategory: { name: "Setup" },
                  },
                ],
              },
              {
                id: "Q3VzdG9tUmVjYXA6NzAy",
                uuid: "field-proof-2",
                eventDate: "2026-11-27",
                eventRetailer: "Publix #412",
                eventState: "FL",
                customRecapFiles: [
                  {
                    url: "https://storage.googleapis.com/spark-e2e-assets/field/publix-412.jpg",
                    displayUrl:
                      "https://storage.googleapis.com/spark-e2e-assets/field/publix-412.jpg",
                    fileType: { name: "image" },
                    fileRecapCategory: { name: "Sampling" },
                  },
                ],
              },
            ]
              .filter(
                (n) =>
                  statesFilter.length === 0 || statesFilter.includes(n.eventState),
              )
              .map((node) => ({ node }))
          : [];

      await fulfill({
        currentBreakdown,
        priorBreakdown,
        tenantConversionKpis,
        tenantChannelSplit: {
          hasMultipleChannels: false,
          retailRecaps: currentBreakdown.recaps,
          onpremRecaps: 0,
          fieldRecaps: 0,
          totalRecaps: currentBreakdown.recaps,
          storeEvents: currentBreakdown.events,
          storeSampled: currentBreakdown.total,
          storeUnitsSold: tenantConversionKpis.sold,
          storeConversionBase: tenantConversionKpis.engagements,
          storeConversionPct: tenantConversionKpis.pct,
          storeDoorsHit: currentBreakdown.storeCount,
          retailEvents: currentBreakdown.events,
          retailSampled: currentBreakdown.total,
          retailUnitsSold: tenantConversionKpis.sold,
          retailConversionPct: tenantConversionKpis.pct,
          retailDoorsHit: currentBreakdown.storeCount,
          onpremEvents: 0,
          onpremSampled: 0,
          onpremUnitsSold: 0,
          onpremConversionPct: null,
          onpremAccountSpend: 0,
          onpremAccountsHit: 0,
          fieldEvents: 0,
          fieldSampled: 0,
          fieldPeopleEngaged: 0,
          fieldHours: 0,
          fieldSamplesPerHour: null,
          fieldAvgPerEvent: null,
          fieldPurchaseIntentPct: null,
          fieldVenuesHit: 0,
        },
        currentDashboard: {
          metrics: {
            totalEvents: currentBreakdown.events,
            consumersSampled: currentBreakdown.total,
            purchaseIntent: 74.2,
            purchaseIntentBase: 900,
          },
        },
        priorDashboard: {
          metrics: {
            totalEvents: priorBreakdown.events,
            consumersSampled: priorBreakdown.total,
            purchaseIntent: 69.5,
            purchaseIntentBase: 900,
          },
        },
        tenantWeeklySummary: {
          weekStart: "2026-11-15",
          weekEnd: "2026-11-21",
          isDraft: false,
          reviewedAt: "2026-11-22T10:00:00Z",
          text: "18 retail demos ran across Austin and Denver last week with 39% conversion and strong repeat velocity on Citrus Spark 12oz.",
        },
        customRecaps: { edges: photoEdges },
        clientSignalCounts: {
          oosCount: 1,
          leadsCount: 1,
          deckActivityCount: 1,
        },
        ...pacingBlock,
        tenantRequestsRollup: {
          totalCount: 6,
          byDay: [
            { date: mondayWeeksAgo(2), count: 2 },
            { date: mondayWeeksAgo(1), count: 2 },
            { date: today, count: 2 },
          ],
          byRequestType: [
            { name: "Retail Demo", count: 4 },
            { name: "Sampling Event", count: 2 },
          ],
          topRetailers: [
            { name: "Whole Foods Market", count: 3 },
            { name: "Sprouts Farmers Market", count: 2 },
          ],
        },
      });
      return;
    }

    if (operationName === "AdminInsightsOverviewQuery") {
      const totalMulti = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.consumers, 0);
      const recapsMulti = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.recaps, 0);
      await fulfill({
        currentBreakdown: {
          total: state.chartMode === "empty" ? 0 : totalMulti,
          recaps: state.chartMode === "empty" ? 0 : recapsMulti,
          events: state.chartMode === "empty" ? 0 : recapsMulti,
          storeCount: state.chartMode === "empty" ? 0 : 3,
          stateCount: state.chartMode === "empty" ? 0 : 3,
          byWeek:
            state.chartMode === "empty"
              ? []
              : R2_WEEKLY_BUCKETS.map((b) => ({
                  weekStart: mondayWeeksAgo(b.weeksAgo),
                  consumers: b.consumers,
                  recaps: b.recaps,
                })),
          byStore:
            state.chartMode === "empty"
              ? []
              : [
                  {
                    label: "Whole Foods #104 — Austin, TX",
                    kind: "named",
                    consumers: 480,
                    recaps: 7,
                  },
                  {
                    label: "Sprouts #218 — Denver, CO",
                    kind: "named",
                    consumers: 350,
                    recaps: 6,
                  },
                ],
          byState:
            state.chartMode === "empty"
              ? []
              : [
                  { label: "TX", kind: "state", consumers: 480, recaps: 7 },
                  { label: "CO", kind: "state", consumers: 350, recaps: 6 },
                ],
        },
        priorBreakdown: {
          total: state.chartMode === "empty" ? 0 : 960,
          recaps: state.chartMode === "empty" ? 0 : 15,
          events: state.chartMode === "empty" ? 0 : 15,
          storeCount: state.chartMode === "empty" ? 0 : 3,
          stateCount: state.chartMode === "empty" ? 0 : 3,
          byWeek: [],
          byStore: [],
          byState: [],
        },
        tenantConversionKpis: {
          sold: state.chartMode === "empty" ? 0 : 492,
          engagements: state.chartMode === "empty" ? 0 : 1290,
          pct: state.chartMode === "empty" ? null : 38.1,
          previousSold: state.chartMode === "empty" ? 0 : 380,
          previousEngagements: state.chartMode === "empty" ? 0 : 1090,
          previousPct: state.chartMode === "empty" ? null : 34.9,
          drySold: 0,
          dryEngagements: 0,
          dryRecaps: 0,
          unpairedDryRecaps: 0,
          recaps: state.chartMode === "empty" ? 0 : 18,
          previousRecaps: state.chartMode === "empty" ? 0 : 14,
          sparseNote: null,
          currentLabel: "This period",
          previousLabel: "prior window",
        },
        tenantChannelSplit: {
          hasMultipleChannels: false,
          retailRecaps: state.chartMode === "empty" ? 0 : 18,
          onpremRecaps: 0,
          fieldRecaps: 0,
          totalRecaps: state.chartMode === "empty" ? 0 : 18,
          storeEvents: state.chartMode === "empty" ? 0 : 18,
          storeSampled: state.chartMode === "empty" ? 0 : totalMulti,
          storeUnitsSold: state.chartMode === "empty" ? 0 : 492,
          storeConversionBase: state.chartMode === "empty" ? 0 : 1290,
          storeConversionPct: state.chartMode === "empty" ? null : 38.1,
          storeDoorsHit: state.chartMode === "empty" ? 0 : 3,
          retailEvents: state.chartMode === "empty" ? 0 : 18,
          retailSampled: state.chartMode === "empty" ? 0 : totalMulti,
          retailUnitsSold: state.chartMode === "empty" ? 0 : 492,
          retailConversionPct: state.chartMode === "empty" ? null : 38.1,
          retailDoorsHit: state.chartMode === "empty" ? 0 : 3,
          onpremEvents: 0,
          onpremSampled: 0,
          onpremUnitsSold: 0,
          onpremConversionPct: null,
          onpremAccountSpend: 0,
          onpremAccountsHit: 0,
          fieldEvents: 0,
          fieldSampled: 0,
          fieldPeopleEngaged: 0,
          fieldHours: 0,
          fieldSamplesPerHour: null,
          fieldAvgPerEvent: null,
          fieldPurchaseIntentPct: null,
          fieldVenuesHit: 0,
        },
        tenantActivationBreakdown: {
          startDate: "2026-11-01",
          endDate: "2026-11-30",
          buckets: [
            { key: "retail", label: "Retail", count: 18 },
            { key: "onprem", label: "On-Premise", count: 4 },
            { key: "event", label: "Event", count: 3 },
          ],
        },
        tenantFieldCadence: {
          scheduledNext7: 9,
          approvedRecapsLast7: 14,
          scheduleStart: "2026-12-01",
          scheduleEnd: "2026-12-07",
          approvedStart: "2026-11-24",
          approvedEnd: "2026-11-30",
        },
        tenantKpiComparison: {
          period: "month",
          currentLabel: "This month",
          previousLabel: "Last month",
          sparseNote: null,
          current: {
            events: 18,
            recaps: 18,
            consumersReached: 1290,
            samplesDistributed: 1420,
            productsSold: 492,
            cansSold: 492,
            packsSold: 0,
            totalEngagements: 1290,
            firstTimeConsumers: 820,
            brandAwareConsumers: 470,
            willingToPurchase: 940,
            program: {
              recaps: 18,
              demos: 18,
              consumersSampled: 1290,
              unitsSold: 492,
              cansSold: 492,
              packsSold: 0,
              conversionPct: 38.1,
              dryDemos: 0,
              dryPeopleEngaged: 0,
              firstTimeConsumers: 820,
              firstTimeBase: 1290,
              brandAwareConsumers: 470,
              willingToPurchase: 940,
            },
          },
          previous: {
            events: 14,
            recaps: 14,
            consumersReached: 980,
            samplesDistributed: 1080,
            productsSold: 380,
            cansSold: 380,
            packsSold: 0,
            totalEngagements: 980,
            firstTimeConsumers: 610,
            brandAwareConsumers: 370,
            willingToPurchase: 710,
            program: {
              recaps: 14,
              demos: 14,
              consumersSampled: 980,
              unitsSold: 380,
              cansSold: 380,
              packsSold: 0,
              conversionPct: 34.9,
              dryDemos: 0,
              dryPeopleEngaged: 0,
              firstTimeConsumers: 610,
              firstTimeBase: 980,
              brandAwareConsumers: 370,
              willingToPurchase: 710,
            },
          },
        },
        tenantSkuPulse: {
          mode: "samples",
          totalSamples: 1420,
          items: [
            { product: "Citrus Spark 12oz", samples: 840 },
            { product: "Berry Reserve 12oz", samples: 580 },
          ],
        },
        tenantWhatChanged: {
          text: "Consumers sampled rose 32% against the prior window.",
          source: "deterministic",
          previousStartDate: "2026-10-01",
          previousEndDate: "2026-10-30",
          conversionDeltaPts: 3.2,
          drivers: [],
        },
        tenantCallouts: [],
        monthHighlight: null,
        tenantStoreInsights: {
          recommendations: [],
          alerts: [],
        },
        tenantWeeklySummary: {
          weekStart: "2026-11-15",
          weekEnd: "2026-11-21",
          isDraft: false,
          reviewedAt: "2026-11-22T10:00:00Z",
          text: "18 retail demos ran across Austin and Denver last week with 38% conversion.",
        },
      });
      return;
    }

    if (operationName === "ProgramReportOverviewQuery") {
      const totalMulti = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.consumers, 0);
      const recapsMulti = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.recaps, 0);
      const isEmpty = state.chartMode === "empty";
      const isSingle = state.chartMode === "single";
      const comparePrior = Boolean(variables.comparePrior);
      const hasPrior = Boolean(variables.hasPrior);
      const priorBuckets = [
        { weeksAgo: 19, consumers: 95, recaps: 2 },
        { weeksAgo: 18, consumers: 130, recaps: 2 },
        { weeksAgo: 17, consumers: 260, recaps: 4 },
        { weeksAgo: 16, consumers: 145, recaps: 2 },
        { weeksAgo: 15, consumers: 205, recaps: 3 },
        { weeksAgo: 14, consumers: 125, recaps: 2 },
      ] as const;
      const priorByWeek = isEmpty
        ? []
        : isSingle
          ? [{ weekStart: mondayWeeksAgo(14), consumers: 108, recaps: 2 }]
          : priorBuckets.map((b) => ({
              weekStart: mondayWeeksAgo(b.weeksAgo),
              consumers: b.consumers,
              recaps: b.recaps,
            }));
      const priorTotal = priorByWeek.reduce((s, w) => s + w.consumers, 0);
      const priorRecaps = priorByWeek.reduce((s, w) => s + w.recaps, 0);
      await fulfill({
        eventDashboard: {
          metrics: {
            totalEvents: isEmpty ? 0 : isSingle ? 2 : 18,
            consumersSampled: isEmpty ? 0 : isSingle ? 145 : totalMulti,
            brandAwareness: isEmpty ? null : 61.5,
            purchaseIntent: isEmpty ? null : 74.2,
            brandAwarenessBase: isEmpty ? 0 : 900,
            purchaseIntentBase: isEmpty ? 0 : 900,
          },
        },
        ...(comparePrior
          ? {
              priorDashboard: {
                metrics: {
                  totalEvents: isEmpty ? 0 : isSingle ? 2 : 14,
                  consumersSampled: isEmpty ? 0 : isSingle ? 108 : 980,
                  brandAwareness: isEmpty ? null : 58.0,
                  purchaseIntent: isEmpty ? null : 69.5,
                  brandAwarenessBase: isEmpty ? 0 : 720,
                  purchaseIntentBase: isEmpty ? 0 : 720,
                },
              },
            }
          : {}),
        currentBreakdown: {
          total: isEmpty ? 0 : isSingle ? 145 : totalMulti,
          recaps: isEmpty ? 0 : isSingle ? 2 : recapsMulti,
          events: isEmpty ? 0 : isSingle ? 2 : recapsMulti,
          storeCount: isEmpty ? 0 : isSingle ? 1 : 3,
          stateCount: isEmpty ? 0 : isSingle ? 1 : 3,
          byWeek: isEmpty
            ? []
            : isSingle
              ? [{ weekStart: mondayWeeksAgo(1), consumers: 145, recaps: 2 }]
              : R2_WEEKLY_BUCKETS.map((b) => ({
                  weekStart: mondayWeeksAgo(b.weeksAgo),
                  consumers: b.consumers,
                  recaps: b.recaps,
                })),
          byStore: isEmpty
            ? []
            : isSingle
              ? [
                  {
                    label: "Whole Foods #104 — Austin, TX",
                    kind: "named",
                    consumers: 145,
                    recaps: 2,
                  },
                ]
              : [
                  {
                    label: "Whole Foods #104 — Austin, TX",
                    kind: "named",
                    consumers: 480,
                    recaps: 7,
                  },
                  {
                    label: "Sprouts #218 — Denver, CO",
                    kind: "named",
                    consumers: 350,
                    recaps: 6,
                  },
                ],
          byState: isEmpty
            ? []
            : isSingle
              ? [{ label: "TX", kind: "state", consumers: 145, recaps: 2 }]
              : [
                  { label: "TX", kind: "state", consumers: 480, recaps: 7 },
                  { label: "CO", kind: "state", consumers: 350, recaps: 6 },
                ],
        },
        ...(hasPrior
          ? {
              priorBreakdown: {
                total: priorTotal,
                recaps: priorRecaps,
                events: priorRecaps,
                storeCount: isEmpty ? 0 : isSingle ? 1 : 3,
                stateCount: isEmpty ? 0 : isSingle ? 1 : 3,
                byWeek: priorByWeek,
                byStore: [],
                byState: [],
              },
            }
          : {}),
        tenantConversionKpis: {
          sold: isEmpty ? 0 : 492,
          engagements: isEmpty ? 0 : totalMulti,
          pct: isEmpty ? null : 38.1,
          previousSold: isEmpty ? 0 : 380,
          previousEngagements: isEmpty ? 0 : 1090,
          previousPct: isEmpty ? null : 34.9,
          drySold: 0,
          dryEngagements: 0,
          dryRecaps: 0,
          unpairedDryRecaps: 0,
          recaps: isEmpty ? 0 : 18,
          previousRecaps: isEmpty ? 0 : 14,
          sparseNote: null,
          currentLabel: "This period",
          previousLabel: "prior window",
        },
        tenantSkuPulse: {
          mode: "samples",
          totalSamples: isEmpty ? 0 : 1420,
          items: isEmpty
            ? []
            : [
                { product: "Citrus Spark 12oz", samples: 840 },
                { product: "Berry Reserve 12oz", samples: 580 },
              ],
        },
        tenantRequestsRollup: {
          totalCount: isEmpty ? 0 : 6,
          byDay: isEmpty
            ? []
            : [
                { date: mondayWeeksAgo(2), count: 2 },
                { date: mondayWeeksAgo(1), count: 2 },
                { date: opsTodayYmd(), count: 2 },
              ],
          byRequestType: isEmpty ? [] : [{ name: "In-Store Sampling", count: 6 }],
          topRetailers: isEmpty
            ? []
            : [
                { name: "Whole Foods Market", count: 3 },
                { name: "Sprouts Farmers Market", count: 2 },
              ],
        },
        tenantPhotoGallery: {
          total: state.fieldProofMode === "populated" ? 1 : 0,
          photos:
            state.fieldProofMode === "populated"
              ? [
                  {
                    id: "photo-e2e-1",
                    url: "https://storage.googleapis.com/spark-e2e-assets/field/bottles-sc.jpg",
                    caption: "Chilled endcap display",
                    store: "Whole Foods #104 — Austin, TX",
                    state: "TX",
                    eventDate: mondayWeeksAgo(1),
                  },
                ]
              : [],
        },
        tenantChannelSplit: {
          hasMultipleChannels: false,
          retailRecaps: isEmpty ? 0 : isSingle ? 2 : 18,
          onpremRecaps: 0,
          fieldRecaps: 0,
          totalRecaps: isEmpty ? 0 : isSingle ? 2 : 18,
          storeEvents: isEmpty ? 0 : isSingle ? 2 : 18,
          storeSampled: isEmpty ? 0 : isSingle ? 145 : totalMulti,
          storeUnitsSold: isEmpty ? 0 : isSingle ? 54 : 492,
          storeConversionBase: isEmpty ? 0 : isSingle ? 145 : totalMulti,
          storeConversionPct: isEmpty ? null : 38.1,
          storeDoorsHit: isEmpty ? 0 : isSingle ? 1 : 3,
          retailEvents: isEmpty ? 0 : isSingle ? 2 : 18,
          retailSampled: isEmpty ? 0 : isSingle ? 145 : totalMulti,
          retailUnitsSold: isEmpty ? 0 : isSingle ? 54 : 492,
          retailConversionPct: isEmpty ? null : 38.1,
          retailDoorsHit: isEmpty ? 0 : isSingle ? 1 : 3,
          onpremEvents: 0,
          onpremSampled: 0,
          onpremUnitsSold: 0,
          onpremConversionPct: null,
          onpremAccountSpend: 0,
          onpremAccountsHit: 0,
          fieldEvents: 0,
          fieldSampled: 0,
          fieldPeopleEngaged: 0,
          fieldHours: 0,
          fieldSamplesPerHour: null,
          fieldAvgPerEvent: null,
          fieldPurchaseIntentPct: null,
          fieldVenuesHit: 0,
        },
      });
      return;
    }

    if (operationName === "ClientApprovalsOverviewQuery") {
      const filters = (variables.customRecapFilters ?? {}) as {
        approved?: boolean;
      };
      const isPendingFilter = filters.approved === false;
      const includeLongStore = state.recapMode === "long-store";
      const heroUrl =
        state.fieldProofMode === "populated"
          ? "https://storage.googleapis.com/spark-e2e-assets/field/bottles-sc.jpg"
          : null;
      await fulfill({
        recapListKinds: { hasLegacy: false, hasCustom: true },
        recaps: {
          totalCount: 0,
          pageInfo: {
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            endCursor: null,
          },
          edges: [],
        },
        customRecaps: includeLongStore
          ? {
              totalCount: 1,
              pageInfo: {
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: "c-1",
                endCursor: "c-1",
              },
              edges: [
                {
                  cursor: "c-1",
                  node: {
                    id: "Q3VzdG9tUmVjYXA6MTAx",
                    uuid: "11111111-2222-4333-8444-555555555101",
                    name: "Bottles Beverage Superstore Mount Pleasant Sampling",
                    createdAt: "2026-11-29T18:00:00Z",
                    totalEngagements: 120,
                    approved: !isPendingFilter,
                    approvedAt: isPendingFilter ? null : "2026-11-29T20:22:00Z",
                    approvedBy: isPendingFilter
                      ? null
                      : {
                          firstName: "Nena",
                          lastName: "Admin",
                          email: "nena@sparkdemo.example",
                        },
                    isThirdParty: false,
                    excludeFromAggregates: false,
                    sourceLabel: null,
                    coActivation: null,
                    storeMappingStatus: "mapped",
                    shareToken: "share-bottles-101",
                    sharedAt: null,
                    archivedAt: null,
                    eventId: 101,
                    eventDate: "2026-11-28",
                    eventAddress: "1525 Highway 17 N, Mount Pleasant, SC 29464",
                    eventRetailer: "Bottles Beverage Superstore Mount Pleasant",
                    eventState: "SC",
                    ambassador: {
                      id: "QW1iYXNzYWRvcjo1",
                      user: {
                        firstName: "Kathy",
                        lastName: "Shoemaker",
                      },
                    },
                    customRecapTemplate: {
                      id: "VGVtcGxhdGU6MQ==",
                      name: "Standard Retail Sampling",
                    },
                    recapType: "retail",
                    soldUnits: 24,
                    consumersSampled: 100,
                    isDryDemo: false,
                    peopleEngaged: 120,
                    heroImageUrl: heroUrl,
                    customRecapFilesCount: 2,
                    customRecapPhotosCount: 2,
                    accountSpend: 250,
                    baDisplayName: "Kathy Shoemaker",
                  },
                },
              ],
            }
          : {
              totalCount: 0,
              pageInfo: {
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: null,
                endCursor: null,
              },
              edges: [],
            },
      });
      return;
    }

    if (operationName === "AdminApprovalsOverviewQuery") {
      await fulfill({
        queueRequests: { edges: [] },
        decidedRequests: { edges: [] },
        ...(variables.includeOpsCleanQueue ? { opsCleanRecapQueue: [] } : {}),
      });
      return;
    }

    if (operationName === "SparkApprovalsPageQuery") {
      await fulfill({
        requests: {
          totalCount: 0,
          pageInfo: { hasNextPage: false, endCursor: null },
          edges: [],
        },
      });
      return;
    }

    if (operationName === "ClientTodayCompletionQuery") {
      await fulfill({
        clientTodayCompletion: {
          scheduled: 0,
          filed: 0,
          startDate: "2026-11-18",
          endDate: "2026-12-18",
          lookbackDays: 30,
        },
      });
      return;
    }

    if (operationName === "ActivityLogsQuery") {
      await fulfill({
        activityLogs: [],
      });
      return;
    }

    if (operationName === "BaProductQaSummaryQuery") {
      await fulfill({
        baProductQa: {
          questions: [],
        },
      });
      return;
    }

    if (operationName === "JobDetailOverviewQuery") {
      await fulfill({
        ...(variables.includeJobs
          ? {
              jobs: {
                totalCount: 0,
                pageInfo: {
                  hasNextPage: false,
                  hasPreviousPage: false,
                  startCursor: null,
                  endCursor: null,
                },
                edges: [],
              },
            }
          : {}),
        ...(variables.includeJobScoped ? { jobApplications: [] } : {}),
        ...(variables.includeAdminPools
          ? {
              invitedGroupsByJob: { edges: [] },
              ambassadorGroups: { edges: [] },
            }
          : {}),
      });
      return;
    }

    if (operationName === "MasterTrackerOverviewQuery") {
      if (state.trackerMode === "empty") {
        await fulfill({
          requests: {
            pageInfo: { hasNextPage: false, endCursor: null },
            edges: [],
          },
          trackerStatusCounts: {
            total: 0,
            buckets: [],
            marketCodes: [],
          },
        });
        return;
      }
      const q =
        typeof variables.q === "string" ? variables.q.toLowerCase().trim() : "";
      const filtered = q
        ? state.trackerRequests.filter((r) =>
            `${r.name} ${r.retailerName} ${r.address} ${r.market}`
              .toLowerCase()
              .includes(q),
          )
        : state.trackerRequests;
      const countsBySlug = new Map<string, number>();
      const markets = new Set<string>();
      for (const r of state.trackerRequests) {
        countsBySlug.set(
          r.statusSlug,
          (countsBySlug.get(r.statusSlug) ?? 0) + 1,
        );
        if (r.market) markets.add(r.market);
      }
      await fulfill({
        requests: {
          pageInfo: {
            hasNextPage: false,
            endCursor: filtered.length > 0 ? `r${filtered.length - 1}` : null,
          },
          edges: filtered.map((r, idx) => ({
            cursor: `r${idx}`,
            node: buildTrackerNode(r),
          })),
        },
        trackerStatusCounts: {
          total: state.trackerRequests.length,
          buckets: [...countsBySlug.entries()].map(([slug, count]) => ({
            slug,
            count,
          })),
          marketCodes: [...markets],
        },
      });
      return;
    }

    // ── Consolidated Client Home snapshot & performance stage queries ───────
    if (
      operationName === "ClientProgramSnapshotQuery" ||
      queryText.includes("currentDashboard: eventDashboard")
    ) {
      const today = opsTodayYmd();
      await fulfill({
        currentDashboard: {
          metrics: {
            totalEvents: 18,
            consumersSampled: 1290,
            purchaseIntent: 74.2,
            purchaseIntentBase: 900,
          },
        },
        priorDashboard: {
          metrics: {
            totalEvents: 14,
            consumersSampled: 980,
            purchaseIntent: 69.5,
            purchaseIntentBase: 900,
          },
        },
        tenantConversionKpis: {
          sold: 492,
          engagements: 1290,
          pct: 38.1,
          previousSold: 380,
          previousEngagements: 1090,
          previousPct: 34.9,
          recaps: 18,
          previousRecaps: 14,
        },
        tenantRequestsRollup: {
          byDay: [
            { date: mondayWeeksAgo(2), count: 2 },
            { date: mondayWeeksAgo(1), count: 2 },
            { date: today, count: 2 },
          ],
          topRetailers: [
            { name: "Whole Foods Market", count: 3 },
            { name: "Sprouts Farmers Market", count: 2 },
          ],
        },
      });
      return;
    }

    if (
      operationName === "ProgramPerformanceStageQuery" ||
      queryText.includes("currentBreakdown: tenantConsumerBreakdown")
    ) {
      if (state.chartMode === "empty") {
        await fulfill({
          currentBreakdown: {
            total: 0,
            recaps: 0,
            byStore: [],
          },
          priorBreakdown: {
            total: 0,
            recaps: 0,
          },
          tenantConversionKpis: {
            sold: 0,
            engagements: 0,
            pct: null,
            previousSold: 0,
            previousEngagements: 0,
            previousPct: null,
            drySold: 0,
            dryEngagements: 0,
            dryRecaps: 0,
            unpairedDryRecaps: 0,
            recaps: 0,
            previousRecaps: 0,
            sparseNote: null,
            currentLabel: "This period",
            previousLabel: "prior window",
          },
        });
        return;
      }

      if (state.chartMode === "single") {
        await fulfill({
          currentBreakdown: {
            total: 145,
            recaps: 2,
            byStore: [
              {
                label: "Whole Foods #104 — Austin, TX",
                kind: "named",
                consumers: 145,
              },
            ],
          },
          priorBreakdown: {
            total: 108,
            recaps: 2,
          },
          tenantConversionKpis: {
            sold: 492,
            engagements: 1290,
            pct: 38.1,
            previousSold: 380,
            previousEngagements: 1090,
            previousPct: 34.9,
            drySold: 0,
            dryEngagements: 0,
            dryRecaps: 0,
            unpairedDryRecaps: 0,
            recaps: 18,
            previousRecaps: 14,
            sparseNote: null,
            currentLabel: "This period",
            previousLabel: "prior window",
          },
        });
        return;
      }

      const total = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.consumers, 0);
      const recaps = R2_WEEKLY_BUCKETS.reduce((s, w) => s + w.recaps, 0);
      await fulfill({
        currentBreakdown: {
          total,
          recaps,
          byStore: [
            {
              label: "Whole Foods #104 — Austin, TX",
              kind: "named",
              consumers: 480,
            },
            {
              label: "Sprouts #218 — Denver, CO",
              kind: "named",
              consumers: 350,
            },
            {
              label: "Publix #412 — Tampa, FL",
              kind: "named",
              consumers: 270,
            },
          ],
        },
        priorBreakdown: {
          total: 960,
          recaps: 15,
        },
        tenantConversionKpis: {
          sold: 492,
          engagements: 1290,
          pct: 38.1,
          previousSold: 380,
          previousEngagements: 1090,
          previousPct: 34.9,
          drySold: 0,
          dryEngagements: 0,
          dryRecaps: 0,
          unpairedDryRecaps: 0,
          recaps: 18,
          previousRecaps: 14,
          sparseNote: null,
          currentLabel: "This period",
          previousLabel: "prior window",
        },
      });
      return;
    }

    // ── R2-Charts: ConsumerBreakdownQuery & ConsumersPerEventQuery ──────────
    if (
      operationName === "ConsumerBreakdownQuery" ||
      operationName === "ConsumersPerEventQuery" ||
      queryText.includes("tenantConsumerBreakdown")
    ) {
      if (state.chartMode === "empty") {
        await fulfill({
          tenantConsumerBreakdown: {
            total: 0,
            recaps: 0,
            events: 0,
            storeCount: 0,
            stateCount: 0,
            byWeek: [],
            byStore: [],
            byState: [],
          },
        });
        return;
      }

      const endDate =
        typeof variables.endDate === "string" ? variables.endDate : "";
      const isPriorWindow = Boolean(endDate && endDate < mondayWeeksAgo(3));

      if (state.chartMode === "single") {
        const consumers = isPriorWindow ? 108 : 145;
        const weekOffset = isPriorWindow ? 14 : 1;
        await fulfill({
          tenantConsumerBreakdown: {
            total: consumers,
            recaps: 2,
            events: 2,
            storeCount: 1,
            stateCount: 1,
            byWeek: [
              { weekStart: mondayWeeksAgo(weekOffset), consumers, recaps: 2 },
            ],
            byStore: [
              {
                label: "Whole Foods #104 — Austin, TX",
                kind: "named",
                consumers,
                recaps: 2,
              },
            ],
            byState: [
              { label: "TX", kind: "named", consumers, recaps: 2 },
            ],
          },
        });
        return;
      }

      const priorBuckets = [
        { weeksAgo: 19, consumers: 95, recaps: 2 },
        { weeksAgo: 18, consumers: 130, recaps: 2 },
        { weeksAgo: 17, consumers: 260, recaps: 4 },
        { weeksAgo: 16, consumers: 145, recaps: 2 },
        { weeksAgo: 15, consumers: 205, recaps: 3 },
        { weeksAgo: 14, consumers: 125, recaps: 2 },
      ] as const;

      const sourceBuckets = isPriorWindow ? priorBuckets : R2_WEEKLY_BUCKETS;
      const byWeek = sourceBuckets.map((b) => ({
        weekStart: mondayWeeksAgo(b.weeksAgo),
        consumers: b.consumers,
        recaps: b.recaps,
      }));
      const total = byWeek.reduce((s, w) => s + w.consumers, 0);
      const recaps = byWeek.reduce((s, w) => s + w.recaps, 0);

      await fulfill({
        tenantConsumerBreakdown: {
          total,
          recaps,
          events: recaps,
          storeCount: 3,
          stateCount: 3,
          byWeek,
          byStore: isPriorWindow
            ? [
                {
                  label: "Whole Foods #104 — Austin, TX",
                  kind: "named",
                  consumers: 415,
                  recaps: 6,
                },
                {
                  label: "Sprouts #218 — Denver, CO",
                  kind: "named",
                  consumers: 315,
                  recaps: 5,
                },
                {
                  label: "Central Market #09 — Dallas, TX",
                  kind: "named",
                  consumers: 230,
                  recaps: 4,
                },
              ]
            : [
                {
                  label: "Whole Foods #104 — Austin, TX",
                  kind: "named",
                  consumers: 560,
                  recaps: 8,
                },
                {
                  label: "Sprouts #218 — Denver, CO",
                  kind: "named",
                  consumers: 420,
                  recaps: 6,
                },
                {
                  label: "Central Market #09 — Dallas, TX",
                  kind: "named",
                  consumers: 310,
                  recaps: 4,
                },
              ],
          byState: isPriorWindow
            ? [
                { label: "TX", kind: "named", consumers: 645, recaps: 10 },
                { label: "CO", kind: "named", consumers: 315, recaps: 5 },
              ]
            : [
                { label: "TX", kind: "named", consumers: 870, recaps: 12 },
                { label: "CO", kind: "named", consumers: 420, recaps: 6 },
              ],
        },
      });
      return;
    }

    if (
      operationName === "TenantKpisQuery" ||
      queryText.includes("tenantKpis(")
    ) {
      await fulfill({
        tenantKpis: {
          events: 18,
          recaps: 18,
          consumersReached: 1290,
          samplesDistributed: 1480,
          productsSold: 492,
          cansSold: 380,
          packsSold: 112,
          totalEngagements: 1290,
          firstTimeConsumers: 790,
          brandAwareConsumers: 610,
          willingToPurchase: 920,
          monthlyTrend: [
            {
              month: "2026-09",
              recaps: 5,
              engagements: 340,
              samples: 390,
              consumersSampled: 340,
              unitsSold: 120,
            },
            {
              month: "2026-10",
              recaps: 6,
              engagements: 430,
              samples: 510,
              consumersSampled: 430,
              unitsSold: 168,
            },
            {
              month: "2026-11",
              recaps: 7,
              engagements: 520,
              samples: 580,
              consumersSampled: 520,
              unitsSold: 204,
            },
          ],
          trendSeries: [
            { key: "engagements", label: "Engagements" },
            { key: "samples", label: "Samples" },
          ],
          trendNote: "Approved recaps only.",
          program: null,
        },
      });
      return;
    }

    if (
      operationName === "TenantKpiStatusQuery" ||
      queryText.includes("tenantKpiStatus(")
    ) {
      await fulfill({
        tenantKpiStatus: {
          untrackedMetrics: [],
          pending: [],
        },
      });
      return;
    }

    if (
      operationName === "ProgramReportHeaderQuery" ||
      (queryText.includes("eventDashboard(") &&
        !queryText.includes("eventDashboardFilterOptions"))
    ) {
      await fulfill({
        eventDashboard: {
          metrics: {
            totalEvents: 18,
            consumersSampled: 1290,
            brandAwareness: 61.5,
            purchaseIntent: 74.2,
            brandAwarenessBase: 900,
            purchaseIntentBase: 900,
          },
        },
        ...(variables?.comparePrior
          ? {
              priorDashboard: {
                metrics: {
                  totalEvents: 14,
                  consumersSampled: 980,
                  brandAwareness: 58.0,
                  purchaseIntent: 69.5,
                },
              },
            }
          : {}),
        ...(variables?.includeChannelSplit
          ? {
              tenantChannelSplit: {
                hasMultipleChannels: false,
                retailRecaps: 18,
                onpremRecaps: 0,
                fieldRecaps: 0,
                totalRecaps: 18,
                storeEvents: 18,
                storeSampled: 1290,
                storeUnitsSold: 492,
                storeConversionBase: 1290,
                storeConversionPct: 38.1,
                storeDoorsHit: 3,
                retailEvents: 18,
                retailSampled: 1290,
                retailUnitsSold: 492,
                retailConversionPct: 38.1,
                retailDoorsHit: 3,
                onpremEvents: 0,
                onpremSampled: 0,
                onpremUnitsSold: 0,
                onpremConversionPct: null,
                onpremAccountSpend: 0,
                onpremAccountsHit: 0,
                fieldEvents: 0,
                fieldSampled: 0,
                fieldPeopleEngaged: 0,
                fieldHours: 0,
                fieldSamplesPerHour: null,
                fieldAvgPerEvent: null,
                fieldPurchaseIntentPct: null,
                fieldVenuesHit: 0,
              },
            }
          : {}),
      });
      return;
    }

    if (
      operationName === "EventDashboardQuery" ||
      (queryText.includes("eventDashboard(") &&
        queryText.includes("eventDashboardFilterOptions"))
    ) {
      await fulfill({
        eventDashboard: {
          globalKpis: {
            singleCansSold: 380,
            multiPacksSold: 112,
            packCansEquivalent: 448,
            productsSold: 492,
            byRmm: [],
          },
          metrics: {
            totalEvents: 18,
            consumersSampled: 1290,
            brandAwareness: 61.5,
            purchaseIntent: 74.2,
            brandAwarenessBase: 900,
            purchaseIntentBase: 900,
            comparisonPeriod: "prior 30d",
            comparisonValues: {
              totalEvents: 14,
              consumersSampled: 980,
              brandAwareness: 58.0,
              purchaseIntent: 69.5,
            },
          },
          monthlyTrends: {
            dataPoints: [
              {
                month: "2026-10",
                consumersSampled: 430,
                willingToPurchase: 310,
                conversionRate: 36.2,
                eventsCount: 6,
              },
              {
                month: "2026-11",
                consumersSampled: 520,
                willingToPurchase: 390,
                conversionRate: 39.4,
                eventsCount: 7,
              },
            ],
          },
          performanceInsights: {
            knewAboutBrand: 550,
            knewAboutBrandPercentage: 61.5,
            willingToPurchase: 668,
            willingToPurchasePercentage: 74.2,
            bestMonth: {
              month: "2026-11",
              eventsCount: 7,
              consumersCount: 520,
            },
            growthRate: 31.6,
          },
          goalsProgress: [],
          recentEvents: [],
        },
        eventDashboardFilterOptions: {
          distributors: [],
          rmms: [],
          quarters: [],
          tenants: [],
        },
      });
      return;
    }

    if (
      operationName === "TenantConversionKpisQuery" ||
      queryText.includes("tenantConversionKpis(")
    ) {
      await fulfill({
        tenantConversionKpis: {
          sold: 492,
          engagements: 1290,
          pct: 38.1,
          previousSold: 380,
          previousEngagements: 1090,
          previousPct: 34.9,
          drySold: 0,
          dryEngagements: 0,
          dryRecaps: 0,
          unpairedDryRecaps: 0,
          recaps: 18,
          previousRecaps: 14,
          sparseNote: null,
          currentLabel: "This period",
          previousLabel: "prior window",
        },
      });
      return;
    }

    if (
      operationName === "TenantRequestsRollupQuery" ||
      queryText.includes("tenantRequestsRollup(")
    ) {
      const today = opsTodayYmd();
      await fulfill({
        tenantRequestsRollup: {
          totalCount: 6,
          byDay: [
            { date: mondayWeeksAgo(2), count: 2 },
            { date: mondayWeeksAgo(1), count: 2 },
            { date: today, count: 2 },
          ],
          byRequestType: [
            { name: "Retail Demo", count: 4 },
            { name: "Sampling Event", count: 2 },
          ],
          topRetailers: [
            { name: "Whole Foods Market", count: 3 },
            { name: "Sprouts Farmers Market", count: 2 },
          ],
        },
      });
      return;
    }

    if (
      operationName === "ReportsFieldPhotosQuery" ||
      (!queryText.includes("totalCount") &&
        queryText.includes("customRecaps(") &&
        /\bcustomRecapFiles\s*\{/.test(queryText))
    ) {
      if (state.fieldProofMode === "populated") {
        const filters = (variables.filters ?? {}) as { states?: string[] };
        const statesFilter = Array.isArray(filters.states)
          ? filters.states.map((s) => s.toUpperCase())
          : [];
        const allNodes = [
          {
            id: "Q3VzdG9tUmVjYXA6NzAx",
            uuid: "field-proof-1",
            eventDate: "2026-11-28",
            eventRetailer: "Whole Foods #104",
            eventState: "TX",
            customRecapFiles: [
              {
                url: "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
                displayUrl:
                  "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
                fileType: { name: "image" },
                fileRecapCategory: { name: "Setup" },
              },
            ],
          },
          {
            id: "Q3VzdG9tUmVjYXA6NzAy",
            uuid: "field-proof-2",
            eventDate: "2026-11-27",
            eventRetailer: "Publix #412",
            eventState: "FL",
            customRecapFiles: [
              {
                url: "https://storage.googleapis.com/spark-e2e-assets/field/publix-412.jpg",
                displayUrl:
                  "https://storage.googleapis.com/spark-e2e-assets/field/publix-412.jpg",
                fileType: { name: "image" },
                fileRecapCategory: { name: "Sampling" },
              },
            ],
          },
        ];
        const filtered =
          statesFilter.length > 0
            ? allNodes.filter((n) => statesFilter.includes(n.eventState))
            : allNodes;
        await fulfill({
          customRecaps: {
            edges: filtered.map((node) => ({ node })),
          },
        });
        return;
      }
      await fulfill({ customRecaps: { edges: [] } });
      return;
    }

    if (
      operationName === "ReportsBestPhotosQuery" ||
      operationName === "TenantPhotoGalleryQuery" ||
      queryText.includes("tenantPhotoGallery(")
    ) {
      if (state.fieldProofMode === "populated") {
        const statesFilter = Array.isArray(variables.states)
          ? (variables.states as string[]).map((s) => s.toUpperCase())
          : [];
        const stateFilter =
          typeof variables.state === "string"
            ? variables.state.toUpperCase()
            : "";
        const allPhotos = [
          {
            id: "ph-1",
            url: "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
            category: "Setup",
            recapUuid: "field-proof-1",
            store: "Whole Foods #104",
            state: "TX",
            eventDate: "2026-11-28",
            isPick: true,
            caption: "Chilled endcap display in Austin",
          },
          {
            id: "ph-2",
            url: "https://storage.googleapis.com/spark-e2e-assets/field/publix-412.jpg",
            category: "Sampling",
            recapUuid: "field-proof-2",
            store: "Publix #412",
            state: "FL",
            eventDate: "2026-11-27",
            isPick: true,
            caption: "Weekend tasting table in Miami",
          },
        ];
        const filtered = stateFilter
          ? allPhotos.filter((p) => p.state === stateFilter)
          : statesFilter.length > 0
            ? allPhotos.filter((p) => statesFilter.includes(p.state))
            : allPhotos;
        await fulfill({
          tenantPhotoGallery: {
            total: filtered.length,
            categories: ["Setup", "Sampling"],
            states: ["TX", "FL"],
            photos: filtered,
          },
        });
        return;
      }
      await fulfill({
        tenantPhotoGallery: {
          total: 0,
          categories: [],
          states: [],
          photos: [],
        },
      });
      return;
    }

    if (
      operationName === "ClientSignalCountsQuery" ||
      queryText.includes("clientSignalCounts(")
    ) {
      await fulfill({
        clientSignalCounts: {
          oosCount: 1,
          leadsCount: 1,
          deckActivityCount: 1,
        },
      });
      return;
    }

    if (
      operationName === "PinnedPhotoRefsQuery" ||
      queryText.includes("pinnedPhotoRefs(")
    ) {
      await fulfill({
        pinnedPhotoRefs: [],
      });
      return;
    }

    if (
      operationName === "TenantRecapFieldTotalsQuery" ||
      queryText.includes("tenantRecapFieldTotals(")
    ) {
      await fulfill({
        tenantBoothDayCounting: false,
        tenantRecapFieldTotals: [],
      });
      return;
    }

    if (
      operationName === "TenantProductRegionsQuery" ||
      queryText.includes("tenantProductRegions(")
    ) {
      await fulfill({
        tenantProductRegions: {
          status: "too_few",
          commentsStatus: "none",
          hasSold: false,
          hasSampled: false,
          recapCount: 0,
          minStateRecaps: 2,
          states: [],
        },
      });
      return;
    }

    if (
      operationName === "TenantMarketPerformanceQuery" ||
      queryText.includes("tenantMarketPerformance(")
    ) {
      await fulfill({
        tenantMarketPerformance: [],
      });
      return;
    }

    if (
      operationName === "ClientRecapDraftQueryDecksQuery" ||
      queryText.includes("clientRecapDecks(")
    ) {
      await fulfill({
        clientRecapDecks: [],
      });
      return;
    }

    if (
      operationName === "TenantSkuPulseQuery" ||
      queryText.includes("tenantSkuPulse(")
    ) {
      if (state.chartMode === "empty") {
        await fulfill({
          tenantSkuPulse: {
            mode: "empty",
            totalSamples: 0,
            items: [],
          },
        });
        return;
      }
      await fulfill({
        tenantSkuPulse: {
          mode: "samples",
          totalSamples: 940,
          items: [
            { product: "Citrus Spark 12oz", samples: 560 },
            { product: "Berry Reserve 12oz", samples: 380 },
          ],
        },
      });
      return;
    }

    if (
      operationName === "FieldEfficiencySectionQuery" ||
      queryText.includes("tenantFieldEfficiency(")
    ) {
      await fulfill({
        tenantFieldEfficiency: {
          total: {
            label: "All",
            recaps: 18,
            sampled: 1290,
            sold: 492,
            hours: 72,
            samplesPerHour: 17.9,
            unitsPerHour: 6.8,
          },
          byWeekday: [],
          byDaypart: [],
          topStores: [],
          recapsWithoutHours: 0,
          headline: "",
          ratesHeld: 0,
        },
      });
      return;
    }

    if (
      operationName === "RetentionAutomationQueriesExecutiveSnapshotQuery" ||
      queryText.includes("executiveSnapshot(")
    ) {
      await fulfill({ executiveSnapshot: null });
      return;
    }

    if (
      operationName === "MonthHighlightQuery" ||
      queryText.includes("monthHighlight(")
    ) {
      await fulfill({ monthHighlight: null });
      return;
    }

    if (
      operationName === "TenantWhatChangedQuery" ||
      queryText.includes("tenantWhatChanged(")
    ) {
      await fulfill({
        tenantWhatChanged: {
          text: "Sampling rose 31% vs the prior period led by Whole Foods #104.",
        },
      });
      return;
    }

    if (
      operationName === "TenantCalloutsQuery" ||
      queryText.includes("tenantCallouts(")
    ) {
      await fulfill({ tenantCallouts: [] });
      return;
    }

    if (
      operationName === "TenantFeedbackThemesQuery" ||
      queryText.includes("tenantFeedbackThemes(")
    ) {
      await fulfill({
        tenantFeedbackThemes: {
          status: "too_few",
          recapCount: 0,
          commentCount: 0,
          truncated: false,
          generatedAt: null,
          themes: [],
          sentences: [],
        },
      });
      return;
    }

    if (
      operationName === "TenantCompetitorMentionsQuery" ||
      queryText.includes("tenantCompetitorMentions(")
    ) {
      await fulfill({
        tenantCompetitorMentions: {
          status: "too_few",
          mentionCommentCount: 0,
          recapCount: 0,
          commentCount: 0,
          truncated: false,
          brands: [],
        },
      });
      return;
    }

    if (
      operationName === "ShelfSummaryQuery" ||
      queryText.includes("shelfSummary(")
    ) {
      await fulfill({
        shelfSummary: {
          status: "none",
          visits: 0,
          onShelf: 0,
          notFound: 0,
          unclear: 0,
          priceTagVisible: 0,
          unreadVisits: 0,
          notFoundStores: [],
          notFoundMore: 0,
        },
      });
      return;
    }

    if (
      operationName === "TenantFieldCadenceQuery" ||
      queryText.includes("tenantFieldCadence(")
    ) {
      await fulfill({
        tenantFieldCadence: { scheduledNext7: 9, approvedRecapsLast7: 14 },
      });
      return;
    }

    if (
      operationName === "TenantAiAnswerQuery" ||
      queryText.includes("tenantAiAnswer(")
    ) {
      await fulfill({
        tenantAiAnswer: {
          ok: true,
          answer:
            "Whole Foods #104 led Austin conversions at 44% across 4 weekend demos.",
          reason: null,
          chart: null,
          sources: [
            {
              tool: "tenant_ai_answer",
              label: "Program performance",
              link: "/client-dashboard#performance",
            },
          ],
        },
      });
      return;
    }

    if (
      operationName === "BrandChatQuery" ||
      queryText.includes("brandChat(")
    ) {
      await fulfill({
        brandChat: {
          ok: true,
          reason: null,
          brandName: TENANT_A.name,
          conversationId: "conv-1",
          suggestions: ["Which stores converted best this month?"],
          questionsPerHour: 20,
          questionsLeftThisHour: 19,
          sessions: [],
          turns: [],
        },
      });
      return;
    }

    // ── R2-Maps: /today (EventsQuery, RecentLocationPingsQuery, LiveShiftBoardQuery)
    if (
      operationName === "EventsQuery" ||
      /\bevents\s*\(/.test(queryText)
    ) {
      const today = opsTodayYmd();
      if (state.todayMode === "empty") {
        await fulfill({
          events: {
            totalCount: 0,
            pageInfo: {
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: null,
              endCursor: null,
            },
            edges: [],
          },
        });
        return;
      }

      const withCoords = state.todayMode === "mapped";
      const rows = [
        {
          uuid: "today-ev-1",
          id: "RXZlbnQ6OTAwMQ==",
          name: "Whole Foods #104 Demo",
          address: "525 N Lamar Blvd, Austin, TX 78703",
          retailerName: "Whole Foods #104",
          coords: withCoords ? [30.2701, -97.7541] : null,
          startTime: `${today}T11:00:00`,
          endTime: `${today}T15:00:00`,
        },
        {
          uuid: "today-ev-2",
          id: "RXZlbnQ6OTAwMg==",
          name: "Sprouts #218 Sampling",
          address: "197 E 3rd Ave, Denver, CO 80203",
          retailerName: "Sprouts #218",
          coords: withCoords ? [39.7212, -104.9845] : null,
          startTime: `${today}T12:00:00`,
          endTime: `${today}T16:00:00`,
        },
        {
          uuid: "today-ev-3",
          id: "RXZlbnQ6OTAwMw==",
          name: "Central Market #09 Activation",
          address: "4650 W Lovers Ln, Dallas, TX 75209",
          retailerName: "Central Market #09",
          coords: withCoords ? [32.8511, -96.8195] : null,
          startTime: `${today}T13:00:00`,
          endTime: `${today}T17:00:00`,
        },
      ];

      await fulfill({
        events: {
          totalCount: rows.length,
          pageInfo: {
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: "e0",
            endCursor: `e${rows.length - 1}`,
          },
          edges: rows.map((ev, idx) => ({
            cursor: `e${idx}`,
            node: {
              __typename: "EventType",
              id: ev.id,
              uuid: ev.uuid,
              name: ev.name,
              date: today,
              localDate: today,
              timezone: {
                __typename: "TimezoneType",
                id: "VHox",
                uuid: "tz-1",
                name: "America/Chicago",
                code: "CDT",
                offset: -5,
              },
              startTime: ev.startTime,
              endTime: ev.endTime,
              address: ev.address,
              coordinates: ev.coords,
              isNational: false,
              notes: "",
              request: {
                __typename: "RequestType",
                id: `UmVxdWVzdDo5MDA${idx + 1}`,
                uuid: `req-today-${idx + 1}`,
                name: ev.name,
                date: today,
                retailer: {
                  __typename: "RetailerType",
                  id: `UmV0YWlsZXI6OTAw${idx + 1}`,
                  uuid: `ret-today-${idx + 1}`,
                  name: ev.retailerName,
                },
              },
              tenantId: TENANT_A.id,
              eventType: {
                __typename: "EventTypeType",
                id: "RXZlbnRUeXBlOjE=",
                uuid: "et-1",
                name: "Retail Demo",
              },
              location: { id: "TG9jOjE=" },
              state: { id: "U3RhdGU6MQ==" },
              status: {
                __typename: "EventStatusType",
                id: "RXZlbnRTdGF0dXM6MQ==",
                uuid: "es-1",
                name: "Scheduled",
                slug: "scheduled",
              },
            },
          })),
        },
      });
      return;
    }

    if (
      operationName === "RecentLocationPingsQuery" ||
      queryText.includes("recentLocationPings")
    ) {
      await fulfill({ recentLocationPings: [] });
      return;
    }

    if (
      operationName === "LiveShiftBoardQuery" ||
      queryText.includes("liveShiftBoard")
    ) {
      if (state.todayMode === "empty") {
        await fulfill({ liveShiftBoard: [] });
        return;
      }
      const today = opsTodayYmd();
      const withCoords = state.todayMode === "mapped";
      await fulfill({
        liveShiftBoard: [
          {
            eventUuid: "today-ev-1",
            eventName: "Whole Foods #104 Demo",
            brandName: TENANT_A.name,
            date: today,
            localDate: today,
            startTime: `${today}T11:00:00`,
            endTime: `${today}T15:00:00`,
            startLocal: "11:00",
            endLocal: "15:00",
            lastClockInTapAt: null,
            address: "525 N Lamar Blvd, Austin, TX 78703",
            lat: withCoords ? 30.2701 : null,
            lng: withCoords ? -97.7541 : null,
            locationSource: withCoords ? "event" : null,
            store: "Whole Foods #104",
            requestUuid: "req-today-1",
            onClock: 1,
            noShows: 0,
            pendingApproval: 0,
            assigned: [
              {
                ambassadorUuid: "ba-1",
                name: "Alicia Gomez",
                status: "clocked_in",
                clockInAt: `${today}T10:58:00Z`,
                clockOutAt: null,
                workedHours: null,
                lat: withCoords ? 30.2702 : null,
                lng: withCoords ? -97.754 : null,
                locationAt: new Date().toISOString(),
                locationSource: "phone",
                pendingApproval: false,
                registeredAt: null,
                bookingSource: "board",
              },
            ],
          },
        ],
      });
      return;
    }

    // ── R2-Maps: /request/view/:uuid (RequestUuidQuery & RequestFieldReportsQuery)
    if (operationName === "RequestUuidQuery") {
      const reqUuid =
        typeof variables.uuid === "string"
          ? variables.uuid
          : R2_REQUEST_DETAIL.uuid;
      const validCoords =
        state.requestMapCoords && !reqUuid.includes("invalid");
      await fulfill({
        request: {
          __typename: "RequestType",
          id: R2_REQUEST_DETAIL.id,
          uuid: reqUuid,
          name: R2_REQUEST_DETAIL.name,
          notes: "Endcap near refrigerated beverages.",
          baCount: 1,
          date: "2026-12-05",
          startTime: "2026-12-05T11:00:00",
          endTime: "2026-12-05T15:00:00",
          address: R2_REQUEST_DETAIL.address,
          market: R2_REQUEST_DETAIL.market,
          coordinates: validCoords ? R2_REQUEST_DETAIL.coordinates : null,
          schedulingStatus: "already_scheduled",
          isNonActiveProductRequired: null,
          casesToBeShipped: null,
          accountSpendAmount: null,
          eventAssetsNeeded: null,
          loadInTime: null,
          onsitePoc: null,
          additionalTeamDetails: null,
          storeNumber: "104",
          reviewed: false,
          clientName: TENANT_A.name,
          clientEmail: "brand@sparkdemo.example",
          distributorName: "UNFI",
          distributorEmail: null,
          retailerName: "Whole Foods #104",
          retailerAddress: R2_REQUEST_DETAIL.address,
          retailerStoreContact: null,
          storeManagerName: null,
          storeManagerPhone: null,
          declineReason: null,
          rmmAsigned: {
            id: "VXNlcjo1",
            uuid: "rmm-5",
            firstName: "Alex",
            lastName: "Rivera",
            email: "alex@sparkdemo.example",
          },
          client: {
            __typename: "ClientType",
            id: "Q2xpZW50OjEwMQ==",
            uuid: "client-101",
            name: TENANT_A.name,
            email: "brand@sparkdemo.example",
          },
          billingEntity: null,
          distributor: null,
          retailer: {
            __typename: "RetailerType",
            id: "UmV0YWlsZXI6MTAwMQ==",
            uuid: "ret-1001",
            name: "Whole Foods #104",
            isNational: false,
            address: R2_REQUEST_DETAIL.address,
            storeContact: null,
            location: {
              id: "TG9jOjEwNA==",
              name: "Austin",
              code: "ATX",
              zip: "78703",
              state: { id: "U3RhdGU6VFg=", name: "Texas", code: "TX" },
            },
          },
          requestorEmail: "brand@sparkdemo.example",
          storeManagers: [],
          createdBy: {
            firstName: "Kyle",
            lastName: "Ops",
            email: "admin@sparkdemo.example",
            image: null,
          },
          approvedBy: null,
          requestType: {
            __typename: "RequestTypeType",
            id: "UmVxdWVzdFR5cGU6MQ==",
            uuid: "rt-1",
            name: "Retail Demo",
          },
          status: {
            __typename: "RequestStatusType",
            id: "U3RhdHVzOnBlbmRpbmc=",
            uuid: "st-pending",
            name: "Pending",
            slug: "pending",
          },
          timezone: {
            __typename: "TimezoneType",
            id: "VHox",
            uuid: "tz-1",
            name: "America/Chicago",
            code: "CST",
            offset: -6,
          },
          products: [
            {
              id: "UHJvZHVjdDo1MDE=",
              name: "Citrus Spark 12oz",
              image: null,
              productType: { id: "UFR5cGU6MQ==", name: "Beverage" },
            },
          ],
          coBrands: [],
          tenantId: TENANT_A.id,
          tenant: {
            id: TENANT_A.id,
            uuid: TENANT_A.uuid,
            slug: TENANT_A.tenantSlug,
          },
          events: [
            {
              id: "RXZlbnQ6MTAxMQ==",
              uuid: "ev-1011",
              name: R2_REQUEST_DETAIL.name,
              address: R2_REQUEST_DETAIL.address,
              date: "2026-12-05",
              startTime: "2026-12-05T11:00:00",
              endTime: "2026-12-05T15:00:00",
              status: { id: "RXZlbnRTdGF0dXM6MQ==", name: "Scheduled", slug: "scheduled" },
              recaps: [],
              customRecaps: [],
            },
          ],
          createdAt: "2026-11-20T12:00:00Z",
          updatedAt: "2026-11-25T12:00:00Z",
        },
      });
      return;
    }

    if (operationName === "RequestFieldReportsQuery") {
      const reqUuid =
        typeof variables.uuid === "string"
          ? variables.uuid
          : R2_REQUEST_DETAIL.uuid;
      await fulfill({
        request: {
          id: R2_REQUEST_DETAIL.id,
          uuid: reqUuid,
          events: [],
        },
      });
      return;
    }

    if (operationName === "UsersQuery" || /\busers\s*\(/.test(queryText)) {
      await fulfill({
        users: {
          totalCount: 1,
          pageInfo: {
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: "u0",
            endCursor: "u0",
          },
          edges: [
            {
              cursor: "u0",
              node: {
                __typename: "UserType",
                id: "VXNlcjoxMDAx",
                uuid: "99999999-9999-4999-8999-999999999991",
                firstName: "Kyle",
                lastName: "Ops",
                email: "admin@sparkdemo.example",
                image: null,
                role: {
                  __typename: "RoleType",
                  id: "Um9sZTox",
                  uuid: "88888888-8888-4888-8888-888888888881",
                  name: "admin",
                },
              },
            },
          ],
        },
      });
      return;
    }

    // ── R2-Tracker: /requests/list ─────────────────────────────────────────
    if (
      operationName === "TrackerListQuery" ||
      (operationName !== "RequestsQuery" && /\brequests\s*\(/.test(queryText))
    ) {
      if (state.trackerMode === "empty") {
        await fulfill({
          requests: {
            pageInfo: { hasNextPage: false, endCursor: null },
            edges: [],
          },
        });
        return;
      }

      const q =
        typeof variables.q === "string" ? variables.q.toLowerCase().trim() : "";
      const filtered = q
        ? state.trackerRequests.filter((r) =>
            `${r.name} ${r.retailerName} ${r.address} ${r.market}`
              .toLowerCase()
              .includes(q),
          )
        : state.trackerRequests;

      await fulfill({
        requests: {
          pageInfo: {
            hasNextPage: false,
            endCursor: filtered.length > 0 ? `r${filtered.length - 1}` : null,
          },
          edges: filtered.map((r, idx) => ({
            cursor: `r${idx}`,
            node: buildTrackerNode(r),
          })),
        },
      });
      return;
    }

    if (
      operationName === "TrackerStatusCountsQuery" ||
      queryText.includes("trackerStatusCounts(")
    ) {
      if (state.trackerMode === "empty") {
        await fulfill({
          trackerStatusCounts: {
            total: 0,
            buckets: [],
            marketCodes: [],
          },
        });
        return;
      }
      const countsBySlug = new Map<string, number>();
      const markets = new Set<string>();
      for (const r of state.trackerRequests) {
        countsBySlug.set(
          r.statusSlug,
          (countsBySlug.get(r.statusSlug) ?? 0) + 1,
        );
        if (r.market) markets.add(r.market);
      }
      await fulfill({
        trackerStatusCounts: {
          total: state.trackerRequests.length,
          buckets: [...countsBySlug.entries()].map(([slug, count]) => ({
            slug,
            count,
          })),
          marketCodes: [...markets],
        },
      });
      return;
    }

    if (
      operationName === "RmmClientsQuery" ||
      queryText.includes("rmmClients(")
    ) {
      await fulfill({
        rmmClients: [
          {
            id: "VXNlcjo1",
            uuid: "rmm-5",
            username: "alex-rivera",
            firstName: "Alex",
            lastName: "Rivera",
          },
        ],
      });
      return;
    }

    // Tracker mutations (ApproveRequest, UpdateRequest, UpdateEvent, Reschedule)
    if (
      operationName === "ApproveRequestMutation" ||
      operationName === "Approve" ||
      queryText.includes("approveRequest(")
    ) {
      const input = (variables.input ?? {}) as { id?: string };
      const target =
        state.trackerRequests.find((r) => r.id === input.id) ??
        state.trackerRequests[0];
      if (target) {
        target.statusSlug = "approved";
        target.statusName = "Approved";
      }
      await fulfill({
        approveRequest: {
          success: true,
          message: "Request approved",
          clientMutationId: null,
          request: target
            ? {
                __typename: "RequestType",
                id: target.id,
                uuid: target.uuid,
                status: {
                  __typename: "RequestStatusType",
                  id: "U3RhdHVzOmFwcHJvdmVk",
                  uuid: "st-approved",
                  name: "Approved",
                },
              }
            : null,
          event: target?.eventId
            ? {
                __typename: "EventType",
                id: target.eventId,
                uuid: target.eventUuid,
                name: target.name,
              }
            : null,
        },
      });
      return;
    }

    if (
      operationName === "UpdateRequestMutation" ||
      queryText.includes("updateRequest(")
    ) {
      const input = (variables.input ?? {}) as Record<string, unknown>;
      const target =
        state.trackerRequests.find(
          (r) => r.id === input.id || r.uuid === input.uuid,
        ) ?? state.trackerRequests[0];
      if (target) {
        if (typeof input.date === "string") target.date = input.date;
        if (typeof input.startTime === "string")
          target.startTime = input.startTime;
        if (typeof input.endTime === "string") target.endTime = input.endTime;

        let rawStatus: string | null = null;
        if (typeof input.statusSlug === "string" && input.statusSlug) {
          rawStatus = input.statusSlug;
        } else if (typeof input.status === "string" && input.status) {
          rawStatus = input.status;
        } else if (typeof input.statusId === "string" && input.statusId) {
          if (input.statusId.includes(":")) {
            rawStatus = input.statusId.split(":").slice(1).join(":");
          } else {
            try {
              const decoded = atob(input.statusId);
              const match = /^[^:]+:([a-z0-9_-]+)$/i.exec(decoded);
              rawStatus = match ? match[1] : null;
            } catch {
              rawStatus = null;
            }
          }
        }
        if (rawStatus) {
          target.statusSlug = rawStatus.toLowerCase();
          target.statusName =
            target.statusSlug.charAt(0).toUpperCase() +
            target.statusSlug.slice(1);
        }
      }
      await fulfill({
        updateRequest: {
          success: true,
          message: "Request updated",
          clientMutationId: null,
          request: target
            ? {
                id: target.id,
                name: target.name,
                date: target.date,
                startTime: target.startTime,
                endTime: target.endTime,
                address: target.address,
                coordinates: R2_REQUEST_DETAIL.coordinates,
                timezone: {
                  id: "VHox",
                  name: "America/Chicago",
                  code: "CST",
                  offset: -6,
                },
                requestType: {
                  id: "UmVxdWVzdFR5cGU6MQ==",
                  name: target.requestTypeName,
                },
                status: {
                  id: `U3RhdHVz:${target.statusSlug}`,
                  name: target.statusName,
                },
                retailer: {
                  id: `UmV0YWlsZXI6${target.uuid.slice(-4)}`,
                  name: target.retailerName,
                },
                distributor: null,
                products: [],
                updatedAt: new Date().toISOString(),
              }
            : null,
        },
      });
      return;
    }

    if (
      operationName === "UpdateEventMutation" ||
      queryText.includes("updateEvent(")
    ) {
      const input = (variables.input ?? {}) as Record<string, unknown>;
      const target =
        state.trackerRequests.find(
          (r) => r.eventId === input.id || r.eventUuid === input.uuid,
        ) ?? state.trackerRequests[0];
      if (target) {
        if (typeof input.date === "string") target.date = input.date;
        if (typeof input.startTime === "string")
          target.startTime = input.startTime;
        if (typeof input.endTime === "string") target.endTime = input.endTime;
      }
      await fulfill({
        updateEvent: {
          success: true,
          message: "Event updated",
          clientMutationId: null,
        },
      });
      return;
    }

    if (
      operationName === "RescheduleEventMutation" ||
      queryText.includes("rescheduleEvent(")
    ) {
      const input = (variables.input ?? {}) as Record<string, unknown>;
      const target =
        state.trackerRequests.find(
          (r) =>
            r.eventUuid === input.eventId ||
            r.eventId === input.eventId ||
            r.eventUuid === input.eventUuid ||
            r.eventId === input.id,
        ) ?? state.trackerRequests[0];
      if (target) {
        const nextDate =
          typeof input.date === "string" ? input.date : target.date;
        target.date = nextDate;
        if (typeof input.startTime === "string") {
          target.startTime = input.startTime.includes("T")
            ? input.startTime
            : `${nextDate}T${input.startTime.length === 5 ? `${input.startTime}:00` : input.startTime}`;
        }
        if (typeof input.endTime === "string") {
          target.endTime = input.endTime.includes("T")
            ? input.endTime
            : `${nextDate}T${input.endTime.length === 5 ? `${input.endTime}:00` : input.endTime}`;
        }
      }
      await fulfill({
        rescheduleEvent: {
          success: true,
          message: "Event rescheduled",
        },
      });
      return;
    }

    // ── R6–R16 Overlay Handlers ────────────────────────────────────────────
    if (
      state.legalNeedsAcceptance &&
      (operationName === "legalStatusQuery" ||
        queryText.includes("myLegalStatus"))
    ) {
      await fulfill({
        myLegalStatus: {
          required: true,
          needsAcceptance: true,
          currentVersion: "2026-11-29",
          isUpdate: false,
          changeSummary: null,
          documents: [
            {
              document: "terms",
              title: "Terms of Service",
              path: "/legal/terms.html",
              version: "2026-11-29",
              acceptedVersion: null,
              acceptedAt: null,
              needsAcceptance: true,
            },
          ],
        },
      });
      return;
    }

    if (
      state.pacingMode !== "active" &&
      (operationName === "ProgramPacingBarQuery" ||
        queryText.includes("programPacing("))
    ) {
      if (state.pacingMode === "no-plan") {
        await fulfill({
          programPacing: {
            completed: 0,
            scheduled: 0,
            target: 0,
            remaining: 0,
            pacePct: 0,
            planName: null,
            startDate: null,
            endDate: null,
          },
          activationPlans: [],
        });
        return;
      }
      const completed = state.pacingMode === "fully-committed" ? 80 : 64;
      const scheduled = state.pacingMode === "fully-committed" ? 25 : 20;
      const target = 100;
      const remaining = Math.max(0, target - completed - scheduled);
      await fulfill({
        programPacing: {
          completed,
          scheduled,
          target,
          remaining,
          pacePct: Number(((completed / target) * 100).toFixed(1)),
          planName: "Q4 Retail Wave",
          startDate: "2026-10-01",
          endDate: "2026-12-31",
        },
        activationPlans: [
          {
            id: "QWN0aXZhdGlvblBsYW46MQ==",
            uuid: "plan-q4-1",
            name: "Q4 Retail Wave",
            startDate: "2026-10-01",
            endDate: "2026-12-31",
            targetCount: 100,
            requestCount: completed + scheduled,
          },
        ],
      });
      return;
    }

    if (
      state.liveMode !== "active" &&
      (operationName === "ClientLiveActivationsQuery" ||
        queryText.includes("clientLiveActivations("))
    ) {
      if (state.liveMode === "quiet") {
        await fulfill({
          clientLiveActivations: {
            date: opsTodayYmd(),
            totalToday: 0,
            onFloorCount: 0,
            startingSoonCount: 0,
            wrappedCount: 0,
            states: [],
            activations: [],
            photos: [],
            lowStockAlerts: [],
          },
        });
        return;
      }
      const today = opsTodayYmd();
      await fulfill({
        clientLiveActivations: {
          date: today,
          totalToday: 3,
          onFloorCount: 1,
          startingSoonCount: 1,
          wrappedCount: 1,
          states: ["TX", "FL", "CO"],
          activations: [
            {
              eventUuid: "live-ev-1",
              store: "Whole Foods #104",
              retailerName: "Whole Foods",
              city: "Austin",
              state: "TX",
              startLocal: `${today}T11:00:00`,
              endLocal: `${today}T15:00:00`,
              clockInLocal: `${today}T10:58:00`,
              status: "on_floor",
              // Canary PII that must be stripped by sanitizeLiveFeedItem and never appear in client DOM:
              ambassadorName: "CANARY_BA_ALICIA_GOMEZ",
              ambassadorPhone: "555-019-9988",
              ambassadorEmail: "canary.ba@sparkdemo.example",
              payRate: "$42.50/hr",
            },
            {
              eventUuid: "live-ev-2",
              store: "Publix #412",
              retailerName: "Publix",
              city: "Miami",
              state: "FL",
              startLocal: `${today}T14:00:00`,
              endLocal: `${today}T18:00:00`,
              clockInLocal: null,
              status: "starting_soon",
            },
            {
              eventUuid: "live-ev-3",
              store: "Sprouts #218",
              retailerName: "Sprouts",
              city: "Denver",
              state: "CO",
              startLocal: `${today}T09:00:00`,
              endLocal: `${today}T13:00:00`,
              clockInLocal: `${today}T08:55:00`,
              status: "wrapped",
            },
          ],
          photos:
            state.fieldProofMode === "populated"
              ? [
                  {
                    id: "live-ph-1",
                    url: "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
                    store: "Whole Foods #104",
                    state: "TX",
                    category: "Setup",
                    eventDate: today,
                  },
                ]
              : [],
          lowStockAlerts: [],
        },
      });
      return;
    }

    if (
      operationName === "TenantSkuScorecardQuery" ||
      queryText.includes("tenantSkuScorecard(")
    ) {
      if (state.scorecardMode === "empty") {
        await fulfill({
          tenantSkuScorecard: {
            totalSkus: 0,
            totalDemos: 0,
            totalSamples: 0,
            totalUnitsSold: 0,
            unattributedUnitsSold: 0,
            startDate: "2026-08-31",
            endDate: "2026-11-29",
            items: [],
          },
        });
        return;
      }
      const statesFilter = Array.isArray(variables.states)
        ? (variables.states as string[]).map((s) => s.toUpperCase())
        : [];
      if (statesFilter.length > 0 && !statesFilter.includes("TX") && !statesFilter.includes("CO")) {
        await fulfill({
          tenantSkuScorecard: {
            totalSkus: 0,
            totalDemos: 0,
            totalSamples: 0,
            totalUnitsSold: 0,
            unattributedUnitsSold: 0,
            startDate: "2026-08-31",
            endDate: "2026-11-29",
            items: [],
          },
        });
        return;
      }
      await route.fallback();
      return;
    }

    if (
      state.fieldProofMode === "populated" &&
      (operationName === "PhotoLibraryQuery" ||
        queryText.includes("photoLibrary("))
    ) {
      const filters = (variables.filters ?? {}) as { states?: string[] };
      const statesFilter = Array.isArray(filters.states)
        ? filters.states.map((s) => s.toUpperCase())
        : [];
      const allPhotos = [
        {
          id: "lib-ph-1",
          url: "https://storage.googleapis.com/spark-e2e-assets/field/wfm-104.jpg",
          caption: "Chilled endcap display in Austin",
          category: "Setup",
          shows: ["endcap"],
          showLabels: ["Endcap"],
          crowdSize: "medium",
          crowdLabel: "Steady traffic",
          setting: "grocery",
          settingLabel: "Grocery",
          peoplePresent: true,
          qualityScore: 92,
          issues: [],
          products: ["Citrus Spark 12oz"],
          store: "Whole Foods #104",
          city: "Austin",
          state: "TX",
          eventDate: "2026-11-28",
          recapUuid: "field-proof-1",
          isPick: true,
          approved: true,
          tagged: true,
        },
        {
          id: "lib-ph-2",
          url: "https://storage.googleapis.com/spark-e2e-assets/field/publix-412.jpg",
          caption: "Weekend tasting table in Miami",
          category: "Sampling",
          shows: ["table"],
          showLabels: ["Demo Table"],
          crowdSize: "busy",
          crowdLabel: "Busy",
          setting: "grocery",
          settingLabel: "Grocery",
          peoplePresent: true,
          qualityScore: 95,
          issues: [],
          products: ["Berry Reserve 12oz"],
          store: "Publix #412",
          city: "Miami",
          state: "FL",
          eventDate: "2026-11-27",
          recapUuid: "field-proof-2",
          isPick: true,
          approved: true,
          tagged: true,
        },
      ];
      const filtered =
        statesFilter.length > 0
          ? allPhotos.filter((p) => statesFilter.includes(p.state))
          : allPhotos;
      await fulfill({
        photoLibrary: {
          total: filtered.length,
          inScope: filtered.length,
          tagged: filtered.length,
          states: ["TX", "FL"],
          approvedOnly: true,
          products: [{ key: "501", label: "Citrus Spark 12oz" }],
          showOptions: [{ key: "endcap", label: "Endcap" }],
          crowdOptions: [{ key: "medium", label: "Steady traffic" }],
          settingOptions: [{ key: "grocery", label: "Grocery" }],
          photos: filtered,
        },
      });
      return;
    }

    if (state.recapMode === "long-store") {
      if (operationName === "RecapListKindsProbeQuery") {
        await fulfill({
          recaps: { totalCount: 0 },
          customRecaps: { totalCount: 1 },
        });
        return;
      }

      if (
        operationName === "RecapListKindsQuery" ||
        queryText.includes("recapListKinds(")
      ) {
        await fulfill({
          recapListKinds: { hasLegacy: false, hasCustom: true },
        });
        return;
      }

      if (operationName === "RecapsListQuery") {
        await fulfill({
          recaps: {
            totalCount: 0,
            pageInfo: {
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: null,
              endCursor: null,
            },
            edges: [],
          },
        });
        return;
      }

      if (operationName === "CustomRecapsListQuery") {
        const filters = (variables.filters ?? {}) as { approved?: boolean };
        const isPendingFilter = filters.approved === false;
        const heroUrl =
          state.fieldProofMode === "populated"
            ? "https://storage.googleapis.com/spark-e2e-assets/field/bottles-sc.jpg"
            : null;
        await fulfill({
          customRecaps: {
            totalCount: 1,
            pageInfo: {
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: "c-1",
              endCursor: "c-1",
            },
            edges: [
              {
                cursor: "c-1",
                node: {
                  id: "Q3VzdG9tUmVjYXA6MTAx",
                  uuid: "11111111-2222-4333-8444-555555555101",
                  name: "Bottles Beverage Superstore Mount Pleasant Sampling",
                  createdAt: "2026-11-29T18:00:00Z",
                  totalEngagements: 120,
                  approved: !isPendingFilter,
                  approvedAt: isPendingFilter ? null : "2026-11-29T20:22:00Z",
                  approvedBy: isPendingFilter
                    ? null
                    : {
                        firstName: "Nena",
                        lastName: "Admin",
                        email: "nena@sparkdemo.example",
                      },
                  isThirdParty: false,
                  excludeFromAggregates: false,
                  sourceLabel: null,
                  coActivation: null,
                  storeMappingStatus: "mapped",
                  shareToken: "share-bottles-101",
                  sharedAt: null,
                  archivedAt: null,
                  eventDate: "2026-11-28",
                  eventAddress: "1525 Highway 17 N, Mount Pleasant, SC 29464",
                  eventRetailer: "Bottles Beverage Superstore Mount Pleasant",
                  eventState: "SC",
                  ambassador: {
                    id: "QW1iYXNzYWRvcjo1",
                    user: {
                      firstName: "Kathy",
                      lastName: "Shoemaker",
                    },
                  },
                  customRecapTemplate: {
                    id: "VGVtcGxhdGU6MQ==",
                    name: "Standard Retail Sampling",
                  },
                  recapType: "retail",
                  soldUnits: 24,
                  consumersSampled: 100,
                  isDryDemo: false,
                  peopleEngaged: 120,
                  heroImageUrl: heroUrl,
                  customRecapFilesCount: 2,
                  accountSpend: 250,
                  baDisplayName: "Kathy Shoemaker",
                },
              },
            ],
          },
        });
        return;
      }

      if (
        operationName === "RecapBaRosterQuery" ||
        queryText.includes("chatRecipientAmbassadors(")
      ) {
        await fulfill({
          chatRecipientAmbassadors: [
            {
              id: "QW1iYXNzYWRvcjo1",
              uuid: "ba-uuid-5",
              name: "Kathy Shoemaker",
              email: "kathy@sparkdemo.example",
            },
          ],
        });
        return;
      }

      if (
        operationName === "ApproveCustomRecapMutation" ||
        queryText.includes("approveCustomRecap(")
      ) {
        await fulfill({
          approveCustomRecap: {
            success: true,
            message: "Recap approved",
            clientMutationId: null,
            customRecap: {
              __typename: "CustomRecapType",
              id: "Q3VzdG9tUmVjYXA6MTAx",
              uuid: "11111111-2222-4333-8444-555555555101",
              name: "Bottles Beverage Superstore Mount Pleasant Sampling",
              approved: true,
              eventRetailer: "Bottles Beverage Superstore Mount Pleasant",
              retailerProposal: null,
              approvedAt: "2026-11-29T21:00:00Z",
              approvedBy: {
                firstName: "Maya",
                lastName: "Brand",
                email: "brand@sparkdemo.example",
              },
              archivedAt: null,
              archiveReason: null,
            },
          },
        });
        return;
      }
    }

    if (state.accountMapMode === "e42") {
      if (
        operationName === "RepairAccountMapPinsMutation" ||
        queryText.includes("repairAccountMapPins(")
      ) {
        repairCalls += 1;
        const repaired = repairCalls === 1 ? state.initialRepairCount : 0;
        await fulfill({
          repairAccountMapPins: {
            repaired,
            notFound: 0,
            remaining: 0,
            lookupAvailable: true,
          },
        });
        return;
      }

      if (
        operationName === "AccountMapQuery" ||
        queryText.includes("accountMapPins(")
      ) {
        accountMapCalls += 1;
        const pins = [
          {
            id: "RXZlbnQ6NDI=",
            name: "Total Wine Event Store",
            address: "100 Main St, Austin, TX 78701",
            lat: 30.26,
            lng: -97.74,
            statusSlug: "done",
            date: "2026-11-15",
            retailerName: "Total Wine Event Store",
            locationName: "Austin",
            stateCode: "TX",
            coverageClass: "sampled",
            visitCount: 1,
            planned: false,
            storeKey: "e42",
            locationSource: "event",
            lastVisitDate: "2026-11-15",
          },
          {
            id: "UmV0YWlsZXI6MTA0",
            name: "Whole Foods #104",
            address: "525 N Lamar Blvd, Austin, TX 78703",
            lat: 30.2701,
            lng: -97.7541,
            statusSlug: "done",
            date: "2026-11-12",
            retailerName: "Whole Foods #104",
            locationName: "Austin",
            stateCode: "TX",
            coverageClass: "repeat",
            visitCount: 3,
            planned: false,
            storeKey: "s104",
            locationSource: "event",
            lastVisitDate: "2026-11-12",
          },
          {
            id: "UmV0YWlsZXI6NDEy",
            name: "Publix #412",
            address: "1776 Biscayne Blvd, Miami, FL 33132",
            lat: 25.7928,
            lng: -80.1893,
            statusSlug: "approved",
            date: "2026-11-18",
            retailerName: "Publix #412",
            locationName: "Miami",
            stateCode: "FL",
            coverageClass: "never_visited",
            visitCount: 0,
            planned: false,
            storeKey: "s412",
            locationSource: "request",
            lastVisitDate: null,
          },
        ];
        await fulfill({
          accountMapPinTotal: pins.length,
          accountMapPins: pins,
          accountMapCoverage: {
            rosterTotal: pins.length,
            sampled: 1,
            repeat: 1,
            neverVisited: 1,
            planned: 0,
          },
        });
        return;
      }

      if (
        operationName === "StoreProfileQuery" ||
        queryText.includes("storeProfile(")
      ) {
        const storeKey = String(variables.storeKey ?? "");
        storeProfileKeys.push(storeKey);
        if (!/^[se]\d{1,18}$/.test(storeKey)) {
          await fulfill({ storeProfile: null });
          return;
        }
        const isEventStore = storeKey.startsWith("e");
        await fulfill({
          storeProfile: {
            storeKey,
            name: isEventStore ? "Total Wine Event Store" : "Whole Foods #104",
            address: isEventStore
              ? "100 Main St, Austin, TX 78701"
              : "525 N Lamar Blvd, Austin, TX 78703",
            city: "Austin",
            state: "TX",
            summary: isEventStore
              ? "Strong evening sampling velocity from recap-derived event store."
              : "Repeat top-performing Austin flagship store.",
            summarySource: "ai",
            visitTotal: 1,
            logisticsNotes: "",
            logisticsNotesUpdatedAt: null,
            totals: {
              visits: 1,
              upcoming: 0,
              approvedRecaps: 1,
              consumers: 120,
              unitsSold: 24,
              conversion: 20,
              averageConsumers: 120,
              averageUnitsSold: 24,
              firstVisit: "2026-11-15",
              lastVisit: "2026-11-15",
            },
            visits: [
              {
                eventId: "RXZlbnQ6NDI=",
                eventUuid: "event-uuid-42",
                requestUuid: null,
                title: isEventStore
                  ? "Total Wine Event Store Sampling"
                  : "Whole Foods #104 Demo",
                date: "2026-11-15",
                activationType: "Retail Sampling",
                status: "done",
                recapUuid: "11111111-2222-4333-8444-555555555142",
                recapKind: "custom",
                consumers: 120,
                unitsSold: 24,
                conversion: 20,
              },
            ],
            products: [
              {
                label: "Citrus Spark 12oz",
                samples: 120,
                sold: 24,
              },
            ],
            comments: [],
            photos: [],
            staff: null,
          },
        });
        return;
      }
    }

    // ── R2-CmdK: JumpSearchQuery ───────────────────────────────────────────
    if (
      operationName === "JumpSearchQuery" ||
      queryText.includes("jumpSearch(")
    ) {
      const q =
        typeof variables.q === "string" ? variables.q.toLowerCase().trim() : "";

      const allStores = [
        {
          key: "wfm-104",
          storeKey: "wfm-104",
          name: "Whole Foods #104",
          address: "525 N Lamar Blvd, Austin, TX 78703",
          city: "Austin",
          state: "TX",
        },
        {
          key: "spr-218",
          storeKey: "spr-218",
          name: "Sprouts #218",
          address: "197 E 3rd Ave, Denver, CO 80203",
          city: "Denver",
          state: "CO",
        },
      ];
      const allRequests = state.trackerRequests.map((r) => ({
        uuid: r.uuid,
        name: r.name,
        date: r.date,
        retailerName: r.retailerName,
      }));
      const allEvents = [
        {
          uuid: "ev-1011",
          name: "Whole Foods #104 Demo",
          date: "2026-12-05",
          address: "525 N Lamar Blvd, Austin, TX 78703",
          retailerName: "Whole Foods #104",
        },
      ];
      const allClients = [
        {
          uuid: "client-101",
          name: TENANT_A.name,
          email: "brand@sparkdemo.example",
          tenantId: TENANT_A.id,
          tenantUuid: TENANT_A.uuid,
          tenantName: TENANT_A.name,
          slug: TENANT_A.tenantSlug,
          checkinCode: TENANT_A.checkinCode,
        },
        {
          uuid: "client-102",
          name: TENANT_B.name,
          email: "team@summitcoldbrew.example",
          tenantId: TENANT_B.id,
          tenantUuid: TENANT_B.uuid,
          tenantName: TENANT_B.name,
          slug: TENANT_B.tenantSlug,
          checkinCode: TENANT_B.checkinCode,
        },
      ];

      const matches = (text: string) => !q || text.toLowerCase().includes(q);

      await fulfill({
        jumpSearch: {
          requests: allRequests.filter((r) =>
            matches(`${r.name} ${r.retailerName}`),
          ),
          events: allEvents.filter((e) =>
            matches(`${e.name} ${e.retailerName} ${e.address}`),
          ),
          stores: allStores.filter((s) =>
            matches(`${s.name} ${s.address} ${s.city} ${s.state}`),
          ),
          recaps: [],
          ambassadors: [],
          clients: allClients.filter((c) =>
            matches(`${c.name} ${c.tenantName} ${c.slug}`),
          ),
        },
      });
      return;
    }

    if (
      operationName === "VoiceIntelligenceQueriesTenantQuery" ||
      queryText.includes("tenantVoiceIntelligence")
    ) {
      await fulfill({
        tenantVoiceIntelligence: {
          tenantId:
            typeof variables.tenantId === "string"
              ? variables.tenantId
              : TENANT_A.id,
          startDate:
            typeof variables.startDate === "string" ? variables.startDate : null,
          endDate:
            typeof variables.endDate === "string" ? variables.endDate : null,
          recapsAnalyzed: 0,
          purchaseIntent: {
            likely: 0,
            mixed: 0,
            unlikely: 0,
            unknown: 0,
            likelyPct: null,
          },
          topObjections: [],
          topCompetitors: [],
          topThemes: [],
          bySku: [],
          byRetailer: [],
          byMarket: [],
          verbatimQuotes: [],
          quoteClusters: [],
        },
      });
      return;
    }

    if (
      operationName === "VoiceIntelligenceQueriesSentimentQuery" ||
      queryText.includes("tenantSentiment")
    ) {
      await fulfill({
        tenantSentiment: {
          overallSentiment: "positive",
          positivePct: 86,
          summary: "Shoppers highlighted the crisp citrus finish and zero-sugar profile.",
          sampleSize: 42,
          themes: [{ label: "Citrus flavor", tone: "positive" }],
        },
      });
      return;
    }

    if (
      operationName === "VoiceIntelligenceQueriesWeeklyNarrationQuery" ||
      queryText.includes("tenantWeeklyNarration")
    ) {
      await fulfill({ tenantWeeklyNarration: null });
      return;
    }

    if (
      operationName === "StandingCheckinStudioTakedownMutation" ||
      queryText.includes("takedownStandingCheckinLink(")
    ) {
      await fulfill({
        takedownStandingCheckinLink: {
          success: true,
          message: "Check-in link taken down. Anyone opening it now sees an inactive link.",
          revokedCodes: [],
          clearedEventCodes: 0,
          checkinCode: null,
          checkinTeamCode: null,
        },
      });
      return;
    }

    if (
      operationName === "OpsCleanRecapQueueQuery" ||
      queryText.includes("opsCleanRecapQueue")
    ) {
      await fulfill({ opsCleanRecapQueue: [] });
      return;
    }

    await route.fallback();
  };

  await page.route("**/graphql", handleR2Graphql);
  await page.route("**/undefined", handleR2Graphql);
  // Gracefully decline SSE streaming so AskAiModal falls back to mocked TenantAiAnswerQuery with zero 404 noise.
  await page.route("**/api/brand-chat/stream", async (route) => {
    await route.fulfill({ status: 204, body: "" });
  });

  return {
    mutations,
    apqLog,
    getAccountMapCalls: () => accountMapCalls,
    getRepairCalls: () => repairCalls,
    getStoreProfileKeys: () => storeProfileKeys,
    setChartMode: (mode) => {
      state.chartMode = mode;
    },
    setTodayMode: (mode) => {
      state.todayMode = mode;
    },
    setTrackerMode: (mode) => {
      state.trackerMode = mode;
    },
    setRequestMapCoords: (enabled) => {
      state.requestMapCoords = enabled;
    },
    setPacingMode: (mode) => {
      state.pacingMode = mode;
    },
    setLiveMode: (mode) => {
      state.liveMode = mode;
    },
    setScorecardMode: (mode) => {
      state.scorecardMode = mode;
    },
  };
}

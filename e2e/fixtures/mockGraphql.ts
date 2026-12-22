import type { Page, Route } from "@playwright/test";

export type MockPersona = "admin-multi" | "client-single";

export interface MockGraphqlOptions {
  persona?: MockPersona;
  /** Initial active tenant UUID. */
  activeTenantUuid?: string;
  /** Optional initial user preferences (e.g. territoriesByTenant). */
  initialPrefs?: Record<string, unknown>;
  /** Optional artificial delay (ms) keyed by GraphQL operation name to test async race guards. */
  operationDelayMs?: Partial<Record<string, number>>;
  /** Brands (tenant ids) on which this person is a view-only distributor login. */
  distributorTenantIds?: readonly string[];
}

const TENANT_A = {
  id: "VGVuYW50OjEwMQ==",
  uuid: "11111111-1111-4111-8111-111111111111",
  name: "Spark Demo Beverage",
  requestUrlName: "Spark Demo Beverage",
  tenantSlug: "spark-demo-beverage",
  checkinCode: "SD-DEMO01",
  image: null,
};

const TENANT_B = {
  id: "VGVuYW50OjEwMg==",
  uuid: "22222222-2222-4222-8222-222222222222",
  name: "Summit Cold Brew",
  requestUrlName: "Summit Cold Brew",
  tenantSlug: "summit-cold-brew",
  checkinCode: "SC-DEMO02",
  image: null,
};

const TENANT_ARCHIVED = {
  id: "VGVuYW50OjEwMw==",
  uuid: "33333333-3333-4333-8333-333333333333",
  name: "[ARCHIVED] Legacy Drink Co",
  requestUrlName: "[ARCHIVED] Legacy Drink Co",
  tenantSlug: "archived-legacy-drink",
  checkinCode: "AL-OLD001",
  image: null,
};

const PROVIDER_IGNITE = {
  uuid: "aaaa1111-1111-4111-8111-111111111111",
  name: "Ignite Productions",
  slug: "ignite-productions",
  contactEmail: "ops@sparkdemo.example",
  isIgniteManaged: true,
  includeInCombinedReporting: true,
  inclusionNotes: "Primary field agency",
};

const PROVIDER_FIELDPULSE = {
  uuid: "bbbb2222-2222-4222-8222-222222222222",
  name: "FieldPulse Demos",
  slug: "fieldpulse-demos",
  contactEmail: "team@fieldpulse.example",
  isIgniteManaged: false,
  includeInCombinedReporting: true,
  inclusionNotes: "Midwest regional partner",
};

const WORKSPACE_OVERVIEW = {
  tenantUuid: TENANT_A.uuid,
  tenantName: TENANT_A.name,
  mode: "hybrid",
  planTier: "pilot_pro",
  defaultContributionPerUnit: "2.40",
  viewerRole: "brand_admin",
  viewerProviderUuid: null,
  viewerProviderName: null,
  isBrandAdmin: true,
  canViewConsolidated: true,
  canEditBrandOps: true,
  canApproveRecaps: true,
  canEditFinance: true,
  canApproveSpend: true,
  canManagePos: true,
  providers: [PROVIDER_IGNITE, PROVIDER_FIELDPULSE],
  members: [
    {
      uuid: "mem-1",
      userId: 10,
      email: "admin@sparkdemo.example",
      fullName: "Kyle Admin",
      workspaceRole: "brand_admin",
      providerUuid: null,
      providerName: null,
      canApproveRecaps: true,
      canApproveFinance: true,
      canApproveSpend: true,
      status: "active",
      createdAt: "2026-10-01T14:00:00Z",
    },
    {
      uuid: "mem-2",
      userId: 11,
      email: "finance@sparkdemo.example",
      fullName: "Jordan Lee",
      workspaceRole: "finance_reviewer",
      providerUuid: null,
      providerName: null,
      canApproveRecaps: false,
      canApproveFinance: true,
      canApproveSpend: true,
      status: "active",
      createdAt: "2026-10-05T16:30:00Z",
    },
  ],
  invitations: [],
  assignments: [
    {
      uuid: "asg-1",
      providerUuid: PROVIDER_FIELDPULSE.uuid,
      providerName: PROVIDER_FIELDPULSE.name,
      scopeType: "program",
      programName: "Retail Sampling Q4",
      visitUuid: null,
      storeLabel: "Whole Foods #104 — Austin, TX",
      status: "assigned",
      submissionCode: "FP-7741",
      dueDate: "2026-11-30",
      notes: "Focus on chilled endcap placement.",
      responseNote: "Confirmed rep coverage",
    },
  ],
  auditLogs: [
    {
      uuid: "aud-1",
      actorEmail: "admin@sparkdemo.example",
      category: "permissions",
      action: "provider_registered",
      summary: "Registered FieldPulse Demos for Midwest retail coverage",
      createdAt: "2026-11-18T15:20:00Z",
    },
  ],
  programs: [
    { id: 1, name: "Retail Sampling Q4", subtitle: "In-store demos" },
    { id: 2, name: "Event Activations", subtitle: "Festivals & roadshows" },
  ],
  stores: [
    { id: 101, name: "Whole Foods #104", subtitle: "Austin, TX" },
    { id: 102, name: "Sprouts #218", subtitle: "Denver, CO" },
  ],
  products: [
    { id: 501, name: "Citrus Spark 12oz", subtitle: "SKU-CIT-12" },
    { id: 502, name: "Berry Reserve 12oz", subtitle: "SKU-BER-12" },
  ],
};

function extractOperationName(queryText: string, explicitOp?: string): string {
  if (explicitOp) return explicitOp;
  const match = /\b(?:query|mutation)\s+([A-Za-z0-9_]+)/.exec(queryText);
  return match ? match[1] : "";
}

interface MockBrandKitState {
  tenantId: string;
  tenantName: string;
  targetMsrp: string | null;
  talkingPoints: string;
  trainingUrl: string;
  canReview: boolean;
  activeSkus: Array<{
    id: string;
    uuid: string;
    name: string;
    description: string;
    category: string;
    imageUrl: string | null;
  }>;
  shopperFaqs: Array<{ question: string; answer: string }>;
  prepLinks: Array<{
    label: string;
    kind: string;
    url: string;
    note: string | null;
  }>;
  pendingProposals: Array<Record<string, unknown>>;
  recentProposals: Array<Record<string, unknown>>;
}

interface MockGraphqlState {
  activeTenantUuid: string;
  prefs: Record<string, unknown>;
  brandKit: MockBrandKitState;
  requestStatuses: Record<string, { slug: string; name: string }>;
  distributorTenantIds: readonly string[];
}

function isoDateOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildMockCalendarStaffingWeek() {
  const d0 = isoDateOffset(0);
  const d1 = isoDateOffset(1);
  const d2 = isoDateOffset(2);
  const openShift = {
    eventId: "RXZlbnQ6OTAwMQ==",
    eventUuid: "ev-open-9001",
    eventName: "Whole Foods #104 — Austin, TX",
    brandName: TENANT_A.name,
    store: "Whole Foods #104",
    date: d1,
    startTime: "11:00:00",
    endTime: "15:00:00",
    startLocal: "11:00",
    endLocal: "15:00",
    hours: 4,
    estimatedPay: 120,
    status: "open",
    neededCount: 1,
    assignedCount: 0,
    isLiveNow: false,
  };
  const liveShift = {
    eventId: "RXZlbnQ6OTAwMg==",
    eventUuid: "ev-live-9002",
    eventName: "Central Market #208 — Austin, TX",
    brandName: TENANT_A.name,
    store: "Central Market #208",
    date: d0,
    startTime: "12:00:00",
    endTime: "16:00:00",
    startLocal: "12:00",
    endLocal: "16:00",
    hours: 4,
    estimatedPay: 128,
    status: "clocked_in",
    neededCount: 1,
    assignedCount: 1,
    isLiveNow: true,
  };
  const confirmedShift = {
    eventId: "RXZlbnQ6OTAwMw==",
    eventUuid: "ev-conf-9003",
    eventName: "Sprouts #311 — Dallas, TX",
    brandName: TENANT_A.name,
    store: "Sprouts #311",
    date: d2,
    startTime: "13:00:00",
    endTime: "17:00:00",
    startLocal: "13:00",
    endLocal: "17:00",
    hours: 4,
    estimatedPay: 112,
    status: "unconfirmed",
    neededCount: 1,
    assignedCount: 1,
    isLiveNow: false,
  };
  return {
    startDate: d0,
    endDate: isoDateOffset(6),
    openShifts: [openShift],
    baRows: [
      {
        ambassadorId: "QW1iYXNzYWRvcjoxMDE=",
        ambassadorUuid: "ba-101",
        name: "Maya Lin",
        phone: "(512) 555-0142",
        hourlyRate: 32,
        totalHours: 4,
        estimatedPay: 128,
        isComplianceReady: true,
        readinessMissing: [],
        shifts: [liveShift],
      },
      {
        ambassadorId: "QW1iYXNzYWRvcjoxMDI=",
        ambassadorUuid: "ba-102",
        name: "Devon Carter",
        phone: "(214) 555-0198",
        hourlyRate: 28,
        totalHours: 4,
        estimatedPay: 112,
        isComplianceReady: false,
        readinessMissing: ["ICA", "Wingspan"],
        shifts: [confirmedShift],
      },
    ],
    dailyTotals: [
      { date: d0, shiftCount: 1, openCount: 0, totalHours: 4, estimatedPay: 128 },
      { date: d1, shiftCount: 1, openCount: 1, totalHours: 4, estimatedPay: 120 },
      { date: d2, shiftCount: 1, openCount: 0, totalHours: 4, estimatedPay: 112 },
    ],
    activeShiftsNow: [liveShift],
    openCoverRequests: [
      {
        eventId: "RXZlbnQ6OTAwMQ==",
        eventUuid: "ev-open-9001",
        eventName: "Whole Foods #104 — Austin, TX",
        brandName: TENANT_A.name,
        date: d1,
        startTime: "11:00:00",
        reason: "BA requested cover — travel delay",
        hourlyRate: 30,
        isUrgent: true,
      },
    ],
  };
}

function buildGraphqlData(
  queryText: string,
  operationName: string,
  persona: MockPersona,
  state: MockGraphqlState,
  variables: Record<string, unknown> = {},
): Record<string, unknown> {
  const op = operationName;

  if (queryText.includes("myDistributorScope")) {
    const scoped = state.distributorTenantIds.includes(
      String(variables.tenantId ?? ""),
    );
    return {
      myDistributorScope: {
        isDistributorScoped: scoped,
        distributorNames: scoped ? ["Northline Distributing"] : [],
      },
    };
  }

  if (op === "MeQuery" || /\bme\s*\{/.test(queryText)) {
    const isClient = persona === "client-single";
    return {
      me: {
        __typename: "UserType",
        id: isClient ? "VXNlcjoxMDAy" : "VXNlcjoxMDAx",
        uuid: isClient
          ? "99999999-9999-4999-8999-999999999992"
          : "99999999-9999-4999-8999-999999999991",
        email: isClient
          ? "brand@sparkdemo.example"
          : "admin@sparkdemo.example",
        firstName: isClient ? "Maya" : "Kyle",
        lastName: isClient ? "Brand" : "Ops",
        username: isClient ? "maya-brand" : "kyle-ops",
        image: null,
        role: {
          __typename: "RoleType",
          id: isClient ? "Um9sZToy" : "Um9sZTox",
          uuid: isClient
            ? "88888888-8888-4888-8888-888888888882"
            : "88888888-8888-4888-8888-888888888881",
          name: isClient ? "client" : "admin",
        },
      },
    };
  }

  if (op === "legalStatusQuery" || queryText.includes("myLegalStatus")) {
    return {
      myLegalStatus: {
        required: false,
        needsAcceptance: false,
        currentVersion: "2026-10",
        isUpdate: false,
        changeSummary: null,
        documents: [],
      },
    };
  }

  if (op === "TenantQuery" || /\btenants\s*\(/.test(queryText)) {
    const nodes =
      persona === "client-single"
        ? [TENANT_A]
        : [TENANT_A, TENANT_B, TENANT_ARCHIVED];
    return {
      tenants: {
        totalCount: nodes.length,
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: "c0",
          endCursor: `c${nodes.length - 1}`,
        },
        edges: nodes.map((node, idx) => ({
          cursor: `c${idx}`,
          node,
        })),
      },
    };
  }

  if (op === "SidebarWorkspaceCapabilitiesQuery") {
    if (persona === "client-single") {
      return {
        myWorkspaceContexts: [
          {
            tenantUuid: TENANT_A.uuid,
            providerUuid: null,
            workspaceRole: "brand_admin",
          },
        ],
        workspaceOverview: {
          mode: "managed",
          planTier: "managed_sow",
          viewerProviderUuid: null,
          providers: [
            {
              uuid: PROVIDER_IGNITE.uuid,
              isIgniteManaged: true,
            },
          ],
        },
      };
    }
    return {
      myWorkspaceContexts: [
        {
          tenantUuid: TENANT_A.uuid,
          providerUuid: null,
          workspaceRole: "brand_admin",
        },
      ],
      workspaceOverview: {
        mode: WORKSPACE_OVERVIEW.mode,
        planTier: WORKSPACE_OVERVIEW.planTier,
        viewerProviderUuid: WORKSPACE_OVERVIEW.viewerProviderUuid,
        providers: WORKSPACE_OVERVIEW.providers.map((p) => ({
          uuid: p.uuid,
          isIgniteManaged: p.isIgniteManaged,
        })),
      },
    };
  }

  if (
    op === "PilotQueriesWorkspaceContextsQuery" ||
    queryText.includes("myWorkspaceContexts")
  ) {
    if (persona === "client-single") {
      return {
        myWorkspaceContexts: [
          {
            membershipUuid: "mem-single-1",
            tenantUuid: TENANT_A.uuid,
            tenantName: TENANT_A.name,
            tenantSlug: TENANT_A.tenantSlug,
            workspaceRole: "brand_admin",
            providerUuid: null,
            providerName: null,
            canApproveRecaps: true,
            canApproveFinance: true,
            canApproveSpend: true,
            displayLabel: `${TENANT_A.name} · Brand Admin`,
            isCurrent: true,
          },
        ],
      };
    }

    return {
      myWorkspaceContexts: [
        {
          membershipUuid: "mem-multi-a",
          tenantUuid: TENANT_A.uuid,
          tenantName: TENANT_A.name,
          tenantSlug: TENANT_A.tenantSlug,
          workspaceRole: "brand_admin",
          providerUuid: null,
          providerName: null,
          canApproveRecaps: true,
          canApproveFinance: true,
          canApproveSpend: true,
          displayLabel: `${TENANT_A.name} · Brand Admin`,
          isCurrent: state.activeTenantUuid === TENANT_A.uuid,
        },
        {
          membershipUuid: "mem-multi-b",
          tenantUuid: TENANT_B.uuid,
          tenantName: TENANT_B.name,
          tenantSlug: TENANT_B.tenantSlug,
          workspaceRole: "brand_admin",
          providerUuid: null,
          providerName: null,
          canApproveRecaps: true,
          canApproveFinance: true,
          canApproveSpend: true,
          displayLabel: `${TENANT_B.name} · Brand Admin`,
          isCurrent: state.activeTenantUuid === TENANT_B.uuid,
        },
        {
          membershipUuid: "mem-multi-archived",
          tenantUuid: TENANT_ARCHIVED.uuid,
          tenantName: TENANT_ARCHIVED.name,
          tenantSlug: TENANT_ARCHIVED.tenantSlug,
          workspaceRole: "brand_viewer",
          providerUuid: null,
          providerName: null,
          canApproveRecaps: false,
          canApproveFinance: false,
          canApproveSpend: false,
          displayLabel: `${TENANT_ARCHIVED.name} · Read-Only Viewer`,
          isCurrent: false,
        },
      ],
    };
  }

  if (
    op === "PilotMutationsSwitchContextMutation" ||
    queryText.includes("switchWorkspaceContext")
  ) {
    return {
      switchWorkspaceContext: {
        ok: true,
        error: null,
        targetUuid: state.activeTenantUuid,
      },
    };
  }

  if (
    op === "PilotMutationsCreateStoreActionMutation" ||
    queryText.includes("createStoreInsightAction")
  ) {
    return {
      createStoreInsightAction: {
        ok: true,
        error: null,
        targetUuid: "act-created-1",
      },
    };
  }

  if (op === "SidebarCountsQuery" || queryText.includes("sidebarRequestCounts")) {
    return {
      sidebarRequestCounts: {
        tracker: 14,
        approvals: 3,
        approvalsSlaBreach: 1,
        upcoming: 7,
        done30d: 26,
        recapsDue: 2,
      },
      sidebarAlertCandidates: [],
      pendingWalkupCount: 1,
      recapsNeedsReview: { total: 4 },
    };
  }

  if (queryText.includes("myUnreadNotificationCount")) {
    return { myUnreadNotificationCount: 2 };
  }

  if (queryText.includes("pendingShiftExtensions")) {
    return {
      pendingShiftExtensions: [],
      myNotifications: [],
    };
  }

  if (queryText.includes("chatUnreadCount")) {
    return { chatUnreadCount: 0 };
  }

  if (queryText.includes("brandGroupAccess") || queryText.includes("brandCompareGate")) {
    return { brandGroupAccess: null, canCompareBrands: false };
  }

  if (queryText.includes("liveShiftBoard")) {
    return { liveShiftBoard: [] };
  }

  if (queryText.includes("sheetShifts")) {
    return { sheetShifts: [] };
  }

  if (queryText.includes("clockSessions")) {
    return { clockSessions: [] };
  }

  if (op === "ClientHomeOverviewQuery") {
    const statesFilter = Array.isArray(variables.states)
      ? (variables.states as string[]).map((s) => s.toUpperCase())
      : [];
    const chainsFilter = Array.isArray(variables.chains)
      ? (variables.chains as string[])
      : [];
    const scoped = statesFilter.length > 0 || chainsFilter.length > 0;
    const completed = scoped ? 24 : 74;
    const scheduled = scoped ? 6 : 18;
    const target = 100;
    const remaining = Math.max(0, target - completed - scheduled);
    const today = new Date();
    const d1 = new Date(today);
    d1.setDate(today.getDate() + 1);
    const d2 = new Date(today);
    d2.setDate(today.getDate() + 3);
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return {
      currentBreakdown: {
        total: 810,
        recaps: 18,
        events: 18,
        storeCount: 2,
        stateCount: 2,
        byWeek: [],
        byStore: [
          {
            label: "Whole Foods #104 — Austin, TX",
            kind: "named",
            consumers: 420,
            recaps: 10,
          },
          {
            label: "Sprouts #218 — Denver, CO",
            kind: "named",
            consumers: 390,
            recaps: 8,
          },
        ],
        byState: [
          { label: "TX", kind: "state", consumers: 420, recaps: 10 },
          { label: "CO", kind: "state", consumers: 390, recaps: 8 },
        ],
      },
      priorBreakdown: {
        total: 690,
        recaps: 14,
        events: 14,
        storeCount: 2,
        stateCount: 2,
        byWeek: [],
        byStore: [],
        byState: [],
      },
      tenantConversionKpis: {
        sold: 312,
        engagements: 810,
        pct: 38.5,
        previousSold: 260,
        previousEngagements: 760,
        previousPct: 34.1,
        previousLabel: "prior 30d",
        currentLabel: "This period",
        sparseNote: null,
        drySold: 0,
        dryEngagements: 0,
        dryRecaps: 0,
        unpairedDryRecaps: 0,
        recaps: 18,
        previousRecaps: 14,
      },
      tenantChannelSplit: {
        hasMultipleChannels: false,
        retailRecaps: 18,
        onpremRecaps: 0,
        fieldRecaps: 0,
        totalRecaps: 18,
        storeEvents: 18,
        storeSampled: 810,
        storeUnitsSold: 312,
        storeConversionBase: 810,
        storeConversionPct: 38.5,
        storeDoorsHit: 2,
        retailEvents: 18,
        retailSampled: 810,
        retailUnitsSold: 312,
        retailConversionPct: 38.5,
        retailDoorsHit: 2,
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
          totalEvents: 18,
          consumersSampled: 810,
          purchaseIntent: 72,
          purchaseIntentBase: 600,
        },
      },
      priorDashboard: {
        metrics: {
          totalEvents: 14,
          consumersSampled: 690,
          purchaseIntent: 68,
          purchaseIntentBase: 500,
        },
      },
      tenantWeeklySummary: {
        weekStart: "2026-11-15",
        weekEnd: "2026-11-21",
        isDraft: false,
        reviewedAt: "2026-11-22T10:00:00Z",
        text: "18 retail demos ran across Austin and Denver last week with 39% conversion and strong repeat velocity on Citrus Spark 12oz.",
      },
      customRecaps: {
        edges: [],
      },
      clientSignalCounts: {
        oosCount: 1,
        leadsCount: 1,
        deckActivityCount: 1,
      },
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
          requestCount: 92,
        },
      ],
      tenantRequestsRollup: {
        totalCount: scoped ? 2 : 6,
        byDay: [
          { date: fmt(d1), count: scoped ? 1 : 4 },
          { date: fmt(d2), count: scoped ? 1 : 2 },
        ],
        byRequestType: [{ name: "Retail Sampling", count: scoped ? 2 : 6 }],
        topRetailers: scoped
          ? [{ name: "Whole Foods #104", count: 2 }]
          : [
              { name: "Whole Foods #104", count: 4 },
              { name: "Sprouts #218", count: 2 },
            ],
      },
    };
  }

  if (op === "AdminInsightsOverviewQuery") {
    return {
      currentBreakdown: {
        total: 810,
        recaps: 18,
        events: 18,
        storeCount: 2,
        stateCount: 2,
        byWeek: [],
        byStore: [
          {
            label: "Whole Foods #104 — Austin, TX",
            kind: "named",
            consumers: 420,
            recaps: 10,
          },
          {
            label: "Sprouts #218 — Denver, CO",
            kind: "named",
            consumers: 390,
            recaps: 8,
          },
        ],
        byState: [
          { label: "TX", kind: "state", consumers: 420, recaps: 10 },
          { label: "CO", kind: "state", consumers: 390, recaps: 8 },
        ],
      },
      priorBreakdown: {
        total: 690,
        recaps: 14,
        events: 14,
        storeCount: 2,
        stateCount: 2,
        byWeek: [],
        byStore: [],
        byState: [],
      },
      tenantConversionKpis: {
        sold: 312,
        engagements: 810,
        pct: 38.5,
        previousSold: 260,
        previousEngagements: 760,
        previousPct: 34.1,
        previousLabel: "prior 30d",
        currentLabel: "This period",
        sparseNote: null,
        drySold: 0,
        dryEngagements: 0,
        dryRecaps: 0,
        unpairedDryRecaps: 0,
        recaps: 18,
        previousRecaps: 14,
      },
      tenantChannelSplit: {
        hasMultipleChannels: false,
        retailRecaps: 18,
        onpremRecaps: 0,
        fieldRecaps: 0,
        totalRecaps: 18,
        storeEvents: 18,
        storeSampled: 810,
        storeUnitsSold: 312,
        storeConversionBase: 810,
        storeConversionPct: 38.5,
        storeDoorsHit: 2,
        retailEvents: 18,
        retailSampled: 810,
        retailUnitsSold: 312,
        retailConversionPct: 38.5,
        retailDoorsHit: 2,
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
          consumersReached: 810,
          samplesDistributed: 940,
          productsSold: 312,
          cansSold: 312,
          packsSold: 0,
          totalEngagements: 810,
          firstTimeConsumers: 520,
          brandAwareConsumers: 290,
          willingToPurchase: 600,
          program: {
            recaps: 18,
            demos: 18,
            consumersSampled: 810,
            unitsSold: 312,
            cansSold: 312,
            packsSold: 0,
            conversionPct: 38.5,
            dryDemos: 0,
            dryPeopleEngaged: 0,
            firstTimeConsumers: 520,
            firstTimeBase: 810,
            brandAwareConsumers: 290,
            willingToPurchase: 600,
          },
        },
        previous: {
          events: 14,
          recaps: 14,
          consumersReached: 690,
          samplesDistributed: 790,
          productsSold: 260,
          cansSold: 260,
          packsSold: 0,
          totalEngagements: 690,
          firstTimeConsumers: 410,
          brandAwareConsumers: 280,
          willingToPurchase: 480,
          program: {
            recaps: 14,
            demos: 14,
            consumersSampled: 690,
            unitsSold: 260,
            cansSold: 260,
            packsSold: 0,
            conversionPct: 34.1,
            dryDemos: 0,
            dryPeopleEngaged: 0,
            firstTimeConsumers: 410,
            firstTimeBase: 690,
            brandAwareConsumers: 280,
            willingToPurchase: 480,
          },
        },
      },
      tenantSkuPulse: {
        mode: "samples",
        totalSamples: 940,
        items: [
          { product: "Citrus Spark 12oz", samples: 560 },
          { product: "Berry Reserve 12oz", samples: 380 },
        ],
      },
      tenantWhatChanged: {
        text: "Consumers sampled rose 17% against the prior window, led by Austin and Denver weekend demos.",
        source: "deterministic",
        previousStartDate: "2026-10-01",
        previousEndDate: "2026-10-30",
        conversionDeltaPts: 4.4,
        drivers: [],
      },
      tenantCallouts: [],
      monthHighlight: null,
      tenantStoreInsights: {
        recommendations: [
          {
            id: "rec-1",
            kind: "store",
            code: "top_store",
            subject: "Whole Foods #104 — Austin, TX",
            text: "Strong 44% sample-to-purchase conversion over 4 weekend demos. Schedule a repeat demo before holiday display reset.",
            periodStart: "2026-08-24",
            periodEnd: "2026-11-22",
            isDraft: false,
            scopeKey: "store:wfm-104",
            visitCount: 4,
            comparisonPeriod: "vs 28% chain avg",
            supportedCost: "920.00",
            adjustedPosUnits: 148,
            eligibleStores: [
              {
                storeKey: "wfm-104",
                storeLabel: "Whole Foods #104 — Austin, TX",
              },
            ],
            currentActionUuid: null,
            currentActionType: null,
            currentActionStatus: null,
            currentActionOwner: null,
            currentActionProvider: null,
          },
          {
            id: "rec-2",
            kind: "store",
            code: "repeat_no_product",
            subject: "Sprouts #218 — Denver, CO",
            text: "Citrus Spark 12oz sold out mid-shift on 2 consecutive visits. Confirm backroom restock before booking another crew.",
            periodStart: "2026-08-24",
            periodEnd: "2026-11-22",
            isDraft: false,
            scopeKey: "store:spr-218",
            visitCount: 3,
            comparisonPeriod: "2 OOS flags",
            supportedCost: "675.00",
            adjustedPosUnits: 64,
            eligibleStores: [
              {
                storeKey: "spr-218",
                storeLabel: "Sprouts #218 — Denver, CO",
              },
            ],
            currentActionUuid: null,
            currentActionType: null,
            currentActionStatus: null,
            currentActionOwner: null,
            currentActionProvider: null,
          },
        ],
        alerts: [
          {
            id: "alert-1",
            kind: "store",
            code: "oos_alert",
            subject: "Central Market #09 — Dallas, TX",
            text: "Zero facings of Berry Reserve 12oz reported on Saturday afternoon check-in.",
            periodStart: "2026-11-15",
            periodEnd: "2026-11-22",
            isDraft: false,
            scopeKey: "store:cm-09",
            visitCount: 2,
            comparisonPeriod: "Last 7d",
          },
        ],
      },
      tenantWeeklySummary: {
        weekStart: "2026-11-15",
        weekEnd: "2026-11-21",
        isDraft: false,
        reviewedAt: "2026-11-22T10:00:00Z",
        text: "18 retail demos ran across Austin and Denver last week with 39% conversion and strong repeat velocity on Citrus Spark 12oz.",
      },
    };
  }

  if (op === "ProgramReportOverviewQuery") {
    const comparePrior = Boolean(variables.comparePrior);
    const hasPrior = Boolean(variables.hasPrior);
    return {
      eventDashboard: {
        metrics: {
          totalEvents: 18,
          consumersSampled: 810,
          brandAwareness: 61.5,
          purchaseIntent: 74.2,
          brandAwarenessBase: 640,
          purchaseIntentBase: 640,
        },
      },
      ...(comparePrior
        ? {
            priorDashboard: {
              metrics: {
                totalEvents: 14,
                consumersSampled: 690,
                brandAwareness: 58.0,
                purchaseIntent: 69.5,
                brandAwarenessBase: 540,
                purchaseIntentBase: 540,
              },
            },
          }
        : {}),
      currentBreakdown: {
        total: 810,
        recaps: 18,
        events: 18,
        storeCount: 2,
        stateCount: 2,
        byWeek: [],
        byStore: [
          {
            label: "Whole Foods #104 — Austin, TX",
            kind: "named",
            consumers: 420,
            recaps: 10,
          },
          {
            label: "Sprouts #218 — Denver, CO",
            kind: "named",
            consumers: 390,
            recaps: 8,
          },
        ],
        byState: [
          { label: "TX", kind: "state", consumers: 420, recaps: 10 },
          { label: "CO", kind: "state", consumers: 390, recaps: 8 },
        ],
      },
      ...(hasPrior
        ? {
            priorBreakdown: {
              total: 690,
              recaps: 14,
              events: 14,
              storeCount: 2,
              stateCount: 2,
              byWeek: [],
              byStore: [],
              byState: [],
            },
          }
        : {}),
      tenantConversionKpis: {
        sold: 312,
        engagements: 810,
        pct: 38.5,
        previousSold: 260,
        previousEngagements: 760,
        previousPct: 34.1,
        drySold: 0,
        dryEngagements: 0,
        dryRecaps: 0,
        unpairedDryRecaps: 0,
        recaps: 18,
        previousRecaps: 14,
        sparseNote: null,
        currentLabel: "This period",
        previousLabel: "prior 30d",
      },
      tenantSkuPulse: {
        mode: "samples",
        totalSamples: 940,
        items: [
          { product: "Citrus Spark 12oz", samples: 560 },
          { product: "Berry Reserve 12oz", samples: 380 },
        ],
      },
      tenantRequestsRollup: {
        totalCount: 6,
        byDay: [
          { date: "2026-11-15", count: 2 },
          { date: "2026-11-22", count: 4 },
        ],
        byRequestType: [{ name: "In-Store Sampling", count: 6 }],
        topRetailers: [
          { name: "Whole Foods #104", count: 4 },
          { name: "Sprouts #218", count: 2 },
        ],
      },
      tenantPhotoGallery: {
        total: 0,
        photos: [],
      },
      tenantChannelSplit: {
        hasMultipleChannels: false,
        retailRecaps: 18,
        onpremRecaps: 0,
        fieldRecaps: 0,
        totalRecaps: 18,
        storeEvents: 18,
        storeSampled: 810,
        storeUnitsSold: 312,
        storeConversionBase: 810,
        storeConversionPct: 38.5,
        storeDoorsHit: 2,
        retailEvents: 18,
        retailSampled: 810,
        retailUnitsSold: 312,
        retailConversionPct: 38.5,
        retailDoorsHit: 2,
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
    };
  }

  if (op === "TenantAiAnswerQuery") {
    return {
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
    };
  }

  if (op === "ClientApprovalsOverviewQuery") {
    return {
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
      customRecaps: {
        totalCount: 0,
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: null,
          endCursor: null,
        },
        edges: [],
      },
    };
  }

  if (op === "AdminApprovalsOverviewQuery") {
    return {
      queueRequests: { edges: [] },
      decidedRequests: { edges: [] },
      ...(variables.includeOpsCleanQueue ? { opsCleanRecapQueue: [] } : {}),
    };
  }

  if (op === "SparkApprovalsPageQuery") {
    return {
      requests: {
        totalCount: 0,
        pageInfo: { hasNextPage: false, endCursor: null },
        edges: [],
      },
    };
  }

  if (op === "ClientTodayCompletionQuery") {
    return {
      clientTodayCompletion: {
        scheduled: 0,
        filed: 0,
        startDate: "2026-11-18",
        endDate: "2026-12-18",
        lookbackDays: 30,
      },
    };
  }

  if (op === "ActivityLogsQuery") {
    return {
      activityLogs: [],
    };
  }

  if (op === "BaProductQaSummaryQuery") {
    return {
      baProductQa: {
        questions: [],
      },
    };
  }

  if (op === "JobDetailOverviewQuery") {
    return {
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
            ambassadorGroups: {
              edges: [
                {
                  node: {
                    id: "R3JvdXA6MQ==",
                    uuid: "group-uuid-1",
                    name: "Austin VIP Captains",
                    members: [{ id: "QW1iYXNzYWRvcjoxMDE=" }],
                  },
                },
              ],
            },
          }
        : {}),
    };
  }

  if (op === "MasterTrackerOverviewQuery") {
    return {
      requests: {
        pageInfo: { hasNextPage: false, endCursor: null },
        edges: [],
      },
      trackerStatusCounts: {
        total: 0,
        buckets: [],
        marketCodes: [],
      },
    };
  }

  if (
    op === "TenantStoreInsightsQuery" ||
    queryText.includes("tenantStoreInsights")
  ) {
    return {
      tenantStoreInsights: {
        recommendations: [
          {
            id: "rec-1",
            kind: "store",
            // Detector codes must match GO_BACK_CODES / FIX_CODES in
            // src/lib/storeInsights.ts or the card renders empty groups.
            code: "top_store",
            subject: "Whole Foods #104 — Austin, TX",
            text: "Strong 44% sample-to-purchase conversion over 4 weekend demos. Schedule a repeat demo before holiday display reset.",
            periodStart: "2026-08-24",
            periodEnd: "2026-11-22",
            isDraft: false,
            scopeKey: "store:wfm-104",
            visitCount: 4,
            comparisonPeriod: "vs 28% chain avg",
            supportedCost: "920.00",
            adjustedPosUnits: 148,
            eligibleStores: [
              {
                storeKey: "wfm-104",
                storeLabel: "Whole Foods #104 — Austin, TX",
              },
            ],
            currentActionUuid: null,
            currentActionType: null,
            currentActionStatus: null,
            currentActionOwner: null,
            currentActionProvider: null,
          },
          {
            id: "rec-2",
            kind: "store",
            code: "repeat_no_product",
            subject: "Sprouts #218 — Denver, CO",
            text: "Citrus Spark 12oz sold out mid-shift on 2 consecutive visits. Confirm backroom restock before booking another crew.",
            periodStart: "2026-08-24",
            periodEnd: "2026-11-22",
            isDraft: false,
            scopeKey: "store:spr-218",
            visitCount: 3,
            comparisonPeriod: "2 OOS flags",
            supportedCost: "675.00",
            adjustedPosUnits: 64,
            eligibleStores: [
              {
                storeKey: "spr-218",
                storeLabel: "Sprouts #218 — Denver, CO",
              },
            ],
            // Leave action unset so Restock check / Hold stay available
            // alongside the go-back Rebook row above.
            currentActionUuid: null,
            currentActionType: null,
            currentActionStatus: null,
            currentActionOwner: null,
            currentActionProvider: null,
          },
        ],
        alerts: [
          {
            id: "alert-1",
            kind: "store",
            code: "oos_alert",
            subject: "Central Market #09 — Dallas, TX",
            text: "Zero facings of Berry Reserve 12oz reported on Saturday afternoon check-in.",
            periodStart: "2026-11-15",
            periodEnd: "2026-11-22",
            isDraft: false,
            scopeKey: "store:cm-09",
            visitCount: 2,
            comparisonPeriod: "Last 7d",
          },
        ],
      },
    };
  }

  if (queryText.includes("programBrief")) {
    return {
      programBrief: {
        enough: true,
        approvedRecaps: 4,
        brief: {
          id: "ProgramBrief:1",
          startDate: "2026-10-24",
          endDate: "2026-11-23",
          preset: "30",
          paragraph: "4 events ran and 40 consumers were sampled.",
          bullets: ["Citrus flavor came up on 3 recaps."],
          quote: "Loved the citrus flavor.",
          status: "reviewed",
          isDraft: false,
          stale: false,
          autoReviewed: true,
          generatedAt: "2026-11-23T12:00:00Z",
          reviewedByName: null,
          reviewedAt: "2026-11-23T12:00:00Z",
        },
      },
    };
  }

  if (queryText.includes("tenantWeeklySummary")) {
    return {
      tenantWeeklySummary: {
        weekStart: "2026-11-15",
        weekEnd: "2026-11-21",
        isDraft: false,
        text: "18 retail demos ran across Austin and Denver last week with 39% conversion and strong repeat velocity on Citrus Spark 12oz.",
      },
    };
  }

  if (
    op === "ClientProgramSnapshotQuery" ||
    queryText.includes("currentDashboard: eventDashboard")
  ) {
    return {
      currentDashboard: {
        metrics: {
          totalEvents: 0,
          consumersSampled: 0,
          purchaseIntent: 0,
          purchaseIntentBase: 0,
        },
      },
      priorDashboard: {
        metrics: {
          totalEvents: 0,
          consumersSampled: 0,
          purchaseIntent: 0,
          purchaseIntentBase: 0,
        },
      },
      tenantConversionKpis: {
        sold: 312,
        engagements: 810,
        pct: 38.5,
        previousSold: 260,
        previousEngagements: 760,
        previousPct: 34.1,
        recaps: 18,
        previousRecaps: 14,
      },
      tenantRequestsRollup: {
        byDay: [],
        topRetailers: [],
      },
    };
  }

  if (
    op === "ProgramPerformanceStageQuery" ||
    queryText.includes("currentBreakdown: tenantConsumerBreakdown")
  ) {
    return {
      currentBreakdown: {
        total: 810,
        recaps: 18,
        byStore: [
          {
            label: "Whole Foods #104 — Austin, TX",
            kind: "named",
            consumers: 420,
          },
          {
            label: "Sprouts #218 — Denver, CO",
            kind: "named",
            consumers: 390,
          },
        ],
      },
      priorBreakdown: {
        total: 690,
        recaps: 14,
      },
      tenantConversionKpis: {
        sold: 312,
        engagements: 810,
        pct: 38.5,
        previousSold: 260,
        previousEngagements: 760,
        previousPct: 34.1,
        previousLabel: "prior 30d",
        currentLabel: "This period",
        sparseNote: null,
        drySold: 0,
        dryEngagements: 0,
        dryRecaps: 0,
        unpairedDryRecaps: 0,
        recaps: 18,
        previousRecaps: 14,
      },
    };
  }

  if (queryText.includes("tenantConversionKpis")) {
    return {
      tenantConversionKpis: {
        sold: 312,
        engagements: 810,
        pct: 38.5,
        previousSold: 260,
        previousEngagements: 760,
        previousPct: 34.1,
        previousLabel: "prior 30d",
        currentLabel: "This period",
        sparseNote: null,
        drySold: 0,
        dryEngagements: 0,
        dryRecaps: 0,
        unpairedDryRecaps: 0,
        recaps: 18,
        previousRecaps: 14,
        retailSold: 312,
        retailEngagements: 810,
        onPremSold: 0,
        onPremEngagements: 0,
      },
    };
  }

  if (queryText.includes("tenantFieldCadence")) {
    return {
      tenantFieldCadence: {
        scheduledNext7: 9,
        approvedRecapsLast7: 14,
      },
    };
  }

  if (queryText.includes("tenantKpiComparison")) {
    return {
      tenantKpiComparison: {
        currentLabel: "This month",
        previousLabel: "Last month",
        sparseNote: null,
        current: {
          consumersReached: 810,
          samplesDistributed: 940,
          totalEngagements: 810,
          firstTimeConsumers: 520,
          program: { firstTimeBase: 810, firstTimeConsumers: 520 },
        },
        previous: {
          consumersReached: 690,
          samplesDistributed: 790,
          totalEngagements: 690,
          firstTimeConsumers: 410,
          program: { firstTimeBase: 690, firstTimeConsumers: 410 },
        },
      },
    };
  }

  if (queryText.includes("tenantActivationBreakdown")) {
    return {
      tenantActivationBreakdown: {
        buckets: [
          { key: "retail", label: "Retail", count: 18 },
          { key: "onprem", label: "On-Premise", count: 4 },
          { key: "event", label: "Event", count: 3 },
        ],
      },
    };
  }

  if (queryText.includes("tenantSkuPulse")) {
    return {
      tenantSkuPulse: {
        totalSamples: 940,
        items: [
          { product: "Citrus Spark 12oz", samples: 560 },
          { product: "Berry Reserve 12oz", samples: 380 },
        ],
      },
    };
  }

  if (op === "OnboardingTenantIdentityQuery") {
    return {
      tenant: null,
      darkTheme: null,
      lightTheme: null,
    };
  }

  if (op === "OnboardingWorkspaceOverviewQuery") {
    return {
      workspaceOverview: null,
    };
  }

  if (op === "PilotQueriesWorkspaceOverviewQuery") {
    return { workspaceOverview: WORKSPACE_OVERVIEW };
  }

  if (op === "PilotQueriesImportsPageQuery") {
    return {
      workspaceOverview: {
        tenantName: WORKSPACE_OVERVIEW.tenantName,
        viewerRole: WORKSPACE_OVERVIEW.viewerRole,
        viewerProviderUuid: null,
        viewerProviderName: null,
        isBrandAdmin: true,
        canViewConsolidated: true,
        canEditBrandOps: true,
        providers: WORKSPACE_OVERVIEW.providers.map((p) => ({
          uuid: p.uuid,
          name: p.name,
          includeInCombinedReporting: p.includeInCombinedReporting,
        })),
        stores: WORKSPACE_OVERVIEW.stores,
        products: WORKSPACE_OVERVIEW.products,
      },
      providerImportWorkspace: {
        presets: [
          {
            key: "agency_fieldpulse",
            label: "FieldPulse Standard CSV",
            columnMapJson: "{}",
          },
          {
            key: "generic_demo",
            label: "Generic Retail Demo CSV",
            columnMapJson: "{}",
          },
        ],
        savedMappings: [
          {
            uuid: "map-1",
            providerUuid: PROVIDER_FIELDPULSE.uuid,
            providerName: PROVIDER_FIELDPULSE.name,
            name: "Q4 Standard Export",
            presetKey: "agency_fieldpulse",
            columnMapJson: "{}",
            isDefault: true,
          },
        ],
        recentJobs: [
          {
            uuid: "job-1",
            providerUuid: PROVIDER_FIELDPULSE.uuid,
            providerName: PROVIDER_FIELDPULSE.name,
            filename: "fieldpulse_nov_week2.csv",
            status: "completed",
            isHistorical: false,
            totalRows: 24,
            createdCount: 19,
            updatedCount: 3,
            unchangedCount: 1,
            reviewCount: 1,
            errorCount: 0,
            createdAt: "2026-11-19T18:10:00Z",
          },
        ],
        reviewQueue: [
          {
            rowUuid: "rev-row-1",
            rowNumber: 14,
            status: "needs_review",
            errorCode: "store_alias_uncertain",
            message: "Unmatched store 'WFM Lamar #104' — confirm store mapping.",
            rawRowJson: "{}",
            normalizedRowJson: "{}",
          },
        ],
      },
    };
  }

  if (op === "PilotQueriesDemoCostsPageQuery") {
    return {
      workspaceOverview: {
        tenantName: WORKSPACE_OVERVIEW.tenantName,
        isBrandAdmin: true,
        canViewConsolidated: true,
        canEditFinance: true,
        canApproveSpend: true,
        providers: WORKSPACE_OVERVIEW.providers.map((p) => ({
          uuid: p.uuid,
          name: p.name,
        })),
      },
      brandCostDashboard: {
        groupBy: "store",
        agreements: [
          {
            uuid: "agr-1",
            providerUuid: PROVIDER_IGNITE.uuid,
            providerName: PROVIDER_IGNITE.name,
            name: "Standard Retail Rate Card",
            contractedDemoFee: "225.00",
            includedHours: "4.00",
            extraHourRate: "45.00",
            mileageRate: "0.67",
            adminFeePercent: "10.00",
            adminFeeBases: ["product"],
            taxPercent: "0.00",
          },
        ],
        rollups: [
          {
            key: "wfm-104",
            label: "Whole Foods #104 — Austin, TX",
            visitCount: 4,
            completeVisitCount: 3,
            incompleteVisitCount: 1,
            totalCost: "1180.00",
            knownTotalCost: "1180.00",
            supportedCost: "920.00",
            invoicedCost: "920.00",
            paidCost: "690.00",
            estimatedCost: "260.00",
            hasIncompleteCosts: true,
            costPerSample: "2.15",
            costPerObservedUnit: "7.97",
          },
        ],
      },
      canonicalVisits: [
        {
          uuid: "vis-1",
          storeKey: "wfm-104",
          storeLabel: "Whole Foods #104 — Austin, TX",
          chainLabel: "Whole Foods Market",
          market: "Austin, TX",
          visitDate: "2026-11-16",
          shiftKey: "afternoon",
          status: "completed",
          primaryProviderName: "Ignite Productions",
          excludeFromAggregates: false,
          samplesDistributed: 140,
          consumersSampled: 118,
          repObservedUnits: 44,
          totalCost: "285.50",
          supportedCost: "285.50",
          isCostIncomplete: false,
          settlementStatus: "paid",
          evidenceStatus: "supported",
          costPerSample: "2.04",
          costPerObservedUnit: "6.49",
          efficiencyWithheldReason: null,
          submissions: [],
          costLines: [
            {
              uuid: "cl-1",
              category: "demo_fee",
              sourceType: "rate_card",
              description: "4hr retail demo",
              amount: "225.00",
              isConfirmedZero: false,
              settlementStatus: "paid",
              evidenceStatus: "supported",
              allocationPercentage: "100.00",
              providerName: "Ignite Productions",
              evidenceCount: 1,
              hasUnitemizedProof: false,
            },
            {
              uuid: "cl-2",
              category: "product",
              sourceType: "receipt",
              description: "Sample stock purchase",
              amount: "60.50",
              isConfirmedZero: false,
              settlementStatus: "invoiced",
              evidenceStatus: "supported",
              allocationPercentage: "100.00",
              providerName: "Ignite Productions",
              evidenceCount: 1,
              hasUnitemizedProof: false,
            },
          ],
        },
        {
          uuid: "vis-2",
          storeKey: "spr-218",
          storeLabel: "Sprouts #218 — Denver, CO",
          chainLabel: "Sprouts Farmers Market",
          market: "Denver, CO",
          visitDate: "2026-11-18",
          shiftKey: "morning",
          status: "completed",
          primaryProviderName: "FieldPulse Demos",
          excludeFromAggregates: false,
          samplesDistributed: 92,
          consumersSampled: 80,
          repObservedUnits: 21,
          totalCost: null,
          supportedCost: "0.00",
          isCostIncomplete: true,
          settlementStatus: "estimated",
          evidenceStatus: "missing",
          costPerSample: null,
          costPerObservedUnit: null,
          efficiencyWithheldReason: "Missing itemized receipt proof for product spend.",
          submissions: [],
          costLines: [],
        },
      ],
    };
  }

  if (op === "PilotMutationsRefreshFinanceQueueMutation") {
    return {
      refreshFinanceQueue: {
        ok: true,
        error: null,
        targetUuid: null,
        status: "evaluated:1",
      },
    };
  }

  if (op === "ResolveNoShowCascadeMutation") {
    return {
      resolveNoShowCascade: {
        success: true,
        message: "Cascade alert marked covered.",
        alert: {
          uuid: "cascade-alert-1",
          status: "covered",
          notes: "",
          resolvedAt: "2026-12-18T22:00:00Z",
        },
      },
    };
  }

  if (op === "PilotQueriesFinanceQueuePageQuery") {
    return {
      workspaceOverview: {
        tenantName: WORKSPACE_OVERVIEW.tenantName,
        isBrandAdmin: true,
        canEditFinance: true,
        members: WORKSPACE_OVERVIEW.members.map((m) => ({
          uuid: m.uuid,
          userId: m.userId,
          email: m.email,
          fullName: m.fullName,
          workspaceRole: m.workspaceRole,
          status: m.status,
        })),
        providers: WORKSPACE_OVERVIEW.providers.map((p) => ({
          uuid: p.uuid,
          name: p.name,
        })),
      },
      financeExceptionQueue: {
        exceptions: [
          {
            uuid: "exc-1",
            exceptionType: "missing_proof",
            severity: "high",
            status: "open",
            affectedAmount: "64.20",
            sourceLabel: "Product receipt",
            explanation:
              "Product purchase line lacks an itemized store receipt photo.",
            disputePack: {
              summary:
                "$64.20 Product Spend charge has no supporting receipt or proof attached.",
              source: "rules",
              facts: [
                "Affected amount: $64.20",
                "Source: Product receipt",
                "Store: Sprouts #218 — Denver, CO",
              ],
              suggestedNextStep:
                "Attach an itemized receipt to the cost line before resolving.",
            },
            visitUuid: "vis-2",
            storeLabel: "Sprouts #218 — Denver, CO",
            visitDate: "2026-11-18",
            costLineUuid: "cl-9",
            providerName: "FieldPulse Demos",
            ownerUserId: 11,
            ownerEmail: "finance@sparkdemo.example",
            clarificationNote: null,
            resolutionReason: null,
            createdAt: "2026-11-19T12:00:00Z",
            audits: [
              {
                uuid: "fa-1",
                actorEmail: "system",
                action: "opened",
                note: "Auto-flagged during recap ingest",
                createdAt: "2026-11-19T12:00:00Z",
              },
            ],
          },
          {
            uuid: "exc-2",
            exceptionType: "unitemized_proof",
            severity: "medium",
            status: "resolved",
            affectedAmount: "42.00",
            sourceLabel: "Supplies",
            explanation: "Ice and cups slip verified against store total.",
            disputePack: {
              summary: "Ice and cups slip verified against store total.",
              source: "rules",
              facts: ["Affected amount: $42.00", "Source: Supplies"],
              suggestedNextStep:
                "Replace the summary slip with an itemized receipt, or grant a documented exception.",
            },
            visitUuid: "vis-1",
            storeLabel: "Whole Foods #104 — Austin, TX",
            visitDate: "2026-11-16",
            costLineUuid: "cl-8",
            providerName: "Ignite Productions",
            ownerUserId: 10,
            ownerEmail: "admin@sparkdemo.example",
            clarificationNote: null,
            resolutionReason: "Verified itemized receipt attached.",
            createdAt: "2026-11-17T09:15:00Z",
            audits: [],
          },
        ],
        operationalNotices: [
          {
            id: "opn-1",
            kind: "short_clock_in",
            status: "advisory",
            detail: "Clocked duration 3h 40m vs 4h booked at Sprouts #218.",
            eventId: "ev-22",
            createdAt: "2026-11-18T19:00:00Z",
          },
        ],
      },
      canonicalVisits: [
        {
          uuid: "vis-1",
          storeLabel: "Whole Foods #104 — Austin, TX",
          visitDate: "2026-11-16",
        },
        {
          uuid: "vis-2",
          storeLabel: "Sprouts #218 — Denver, CO",
          visitDate: "2026-11-18",
        },
      ],
    };
  }

  if (op === "PilotQueriesRetailerPosPageQuery") {
    return {
      workspaceOverview: {
        tenantName: WORKSPACE_OVERVIEW.tenantName,
        defaultContributionPerUnit: "2.40",
        canManagePos: true,
        stores: WORKSPACE_OVERVIEW.stores,
        products: WORKSPACE_OVERVIEW.products,
      },
      posAutomationWorkspace: {
        presets: [
          {
            key: "unfi_clearview",
            label: "UNFI ClearView",
            columnMapJson: "{}",
            defaultBanner: "Whole Foods Market",
          },
          {
            key: "kehe_connect",
            label: "KeHE Connect",
            columnMapJson: "{}",
            defaultBanner: "Sprouts Farmers Market",
          },
        ],
        feeds: [],
        recentDrops: [],
      },
      retailerPosDashboard: {
        available: true,
        unavailableMessage: null,
        retailerBanners: ["Whole Foods Market", "Sprouts Farmers Market"],
        matchedStoreSkuWeeks: 18,
        eligibleStoreSkuWeeks: 20,
        coverageRatio: "0.90",
        unmatchedRowCount: 1,
        missingRows: [],
        repObservedUnits: 196,
        registerUnits: 242,
        crewPurchasedUnits: 18,
        adjustedRegisterUnits: 224,
        observedVsBaselineDiff: "+58",
        incrementalLiftUnits: "58",
        incrementalContribution: "139.20",
        eligibleBrandCost: "920.00",
        roi: "1.42",
        liftWithheldReason: null,
        roiWithheldReason: null,
        imports: [
          {
            uuid: "pos-imp-1",
            retailerBanner: "Whole Foods Market",
            periodStart: "2026-11-09",
            periodEnd: "2026-11-15",
            version: 1,
            isActiveVersion: true,
            feedCompleteness: "complete",
            filename: "wfm_pos_w46.csv",
            totalRows: 20,
            matchedRows: 19,
            unmatchedRows: 1,
            createdAt: "2026-11-17T10:00:00Z",
          },
        ],
        unmatchedRows: [
          {
            uuid: "pos-unm-1",
            rowNumber: 7,
            rawRetailer: "Whole Foods",
            rawStoreId: "WFM-991",
            rawStoreName: "WFM Domain North",
            rawSku: "CITRUS-12PK",
            rawWeekStart: "2026-11-09",
            registerUnits: 32,
            matchStatus: "unmatched",
            matchNote: "Store ID not yet linked to a canonical store.",
          },
        ],
        storeWeeks: [
          {
            storeKey: "wfm-104",
            storeLabel: "Whole Foods #104 — Austin, TX",
            weekStart: "2026-11-09",
            weekEnd: "2026-11-15",
            demoCount: 2,
            sharedStoreWeek: true,
            repObservedUnits: 84,
            registerUnits: 112,
            crewPurchasedUnits: 10,
            adjustedRegisterUnits: 102,
            observedVsBaselineDiff: "+34",
            incrementalLiftUnits: "34",
            eligibleBrandCost: "480.00",
            incrementalContribution: "81.60",
            roi: "1.65",
            roiWithheldReason: null,
            skuCellsJson: "[]",
          },
        ],
      },
      canonicalVisits: [
        {
          uuid: "vis-1",
          storeKey: "wfm-104",
          storeLabel: "Whole Foods #104 — Austin, TX",
          visitDate: "2026-11-16",
        },
      ],
    };
  }

  if (op === "PilotQueriesBuyerReportPageQuery") {
    return {
      workspaceOverview: {
        tenantName: WORKSPACE_OVERVIEW.tenantName,
        isBrandAdmin: true,
        canEditBrandOps: true,
        canApproveSpend: true,
        canManagePos: true,
        buyerWeeklyDigestEnabled: false,
        buyerDigestRecipientEmails: "",
        viewerProviderUuid: PROVIDER_FIELDPULSE.uuid,
        providers: WORKSPACE_OVERVIEW.providers.map((p) => ({
          uuid: p.uuid,
          name: p.name,
        })),
        members: WORKSPACE_OVERVIEW.members.map((m) => ({
          uuid: m.uuid,
          userId: m.userId,
          email: m.email,
          fullName: m.fullName,
          workspaceRole: m.workspaceRole,
          status: m.status,
        })),
      },
      weeklyBuyerStoreReport: {
        periodStart: "2026-10-24",
        periodEnd: "2026-11-22",
        posAvailable: true,
        totalVisits: 12,
        totalSupportedCost: "2,840.00",
        rows: [
          {
            storeKey: "wfm-104",
            storeLabel: "Whole Foods #104 — Austin, TX",
            retailerBanner: "Whole Foods Market",
            market: "Austin, TX",
            providers: ["Ignite Productions"],
            visitCount: 4,
            supportedBrandCost: "920.00",
            totalBrandCost: "1180.00",
            hasIncompleteCost: false,
            samplesDistributed: 420,
            repObservedUnits: 148,
            matchedRegisterUnits: 162,
            adjustedRegisterUnits: 152,
            posCoverageLabel: "100% matched",
            recommendationId: "rec-1",
            recommendationCode: "go_back_high_conversion",
            recommendationSummary: "Repeat weekend demo before holiday reset.",
            currentActionUuid: "act-1",
            currentActionType: "rebook",
            currentActionStatus: "scheduled",
            currentActionOwner: "admin@sparkdemo.example",
            currentActionProvider: "Ignite Productions",
          },
        ],
      },
      storeRecommendationActions: [
        {
          uuid: "act-1",
          findingId: "rec-1",
          findingCode: "go_back_high_conversion",
          findingScopeKey: "store:wfm-104",
          storeKey: "wfm-104",
          storeLabel: "Whole Foods #104 — Austin, TX",
          actionType: "rebook",
          status: "scheduled",
          providerUuid: PROVIDER_FIELDPULSE.uuid,
          providerName: PROVIDER_FIELDPULSE.name,
          previousProviderName: null,
          ownerEmail: "admin@sparkdemo.example",
          targetDate: "2026-12-05",
          dueDate: null,
          holdReason: null,
          nextReviewDate: null,
          providerResponseStatus: "pending",
          providerResponseNote: null,
          restockVerificationMethod: null,
          restockVerificationNote: null,
          submissionCode: "FP-REBOOK-1",
          linkedRequestUuid: null,
          outcomeVisitUuid: null,
          decisionSnapshotJson: "{}",
          outcomeSummaryJson: "{}",
          historyLogJson: "[]",
          createdAt: "2026-11-20T15:00:00Z",
        },
        {
          uuid: "act-2",
          findingId: "rec-2",
          findingCode: "fix_low_inventory",
          findingScopeKey: "store:spr-218",
          storeKey: "spr-218",
          storeLabel: "Sprouts #218 — Denver, CO",
          actionType: "restock",
          status: "open",
          providerUuid: PROVIDER_IGNITE.uuid,
          providerName: PROVIDER_IGNITE.name,
          previousProviderName: null,
          ownerEmail: "admin@sparkdemo.example",
          targetDate: null,
          dueDate: "2026-11-28",
          holdReason: null,
          nextReviewDate: null,
          providerResponseStatus: "accepted",
          providerResponseNote: null,
          restockVerificationMethod: null,
          restockVerificationNote: null,
          submissionCode: null,
          linkedRequestUuid: null,
          outcomeVisitUuid: null,
          decisionSnapshotJson: "{}",
          outcomeSummaryJson: "{}",
          historyLogJson: "[]",
          createdAt: "2026-11-20T16:30:00Z",
        },
      ],
    };
  }

  // SPA-35 Buyer Pitch Decks — share card on /buyer-report & Client Home
  // SharedDeckEngagementStrip load this query alongside buyerInquiries.
  if (
    op === "PitchDeckQueriesBuyerPitchDecksQuery" ||
    queryText.includes("buyerPitchDecks")
  ) {
    return {
      buyerPitchDecks: [
        {
          uuid: "deck-demo-1",
          token: "pitch-demo-token-aaaa",
          title: "Sprouts Line Review",
          subtitle: "",
          buyerName: "Category Buyer",
          periodStart: "2026-10-24",
          periodEnd: "2026-11-22",
          retailerFilter: "Sprouts",
          marketFilter: "",
          includeCosts: false,
          hasPasscode: true,
          expiresAt: "2026-12-22T00:00:00Z",
          revokedAt: null,
          photoCount: 2,
          viewCount: 0,
          lastViewedAt: null,
          inquiryCount: 0,
          lastInquiryAt: null,
          createdAt: "2026-11-20T18:00:00Z",
          createdByEmail: "admin@sparkdemo.example",
        },
      ],
      buyerInquiries: [],
    };
  }
  if (
    op === "ProgramShareLinkQuery" ||
    queryText.includes("programShareLink(")
  ) {
    return {
      programShareLink: {
        enabled: false,
        token: null,
        expiresAt: null,
        expired: false,
        views: 0,
        lastViewedAt: null,
      },
    };
  }
  if (
    op === "ShelfOosRadarQuery" ||
    queryText.includes("shelfVoiceHub(")
  ) {
    return {
      shelfVoiceHub: {
        status: "empty",
        startDate: "2026-10-24",
        endDate: "2026-11-22",
        notFoundCount: 0,
        oosGapsCount: 0,
        stores: [],
        shelfPhotos: [],
      },
    };
  }
  if (
    op === "UpcomingLowStockShiftsQuery" ||
    queryText.includes("upcomingLowStockShifts(")
  ) {
    return {
      upcomingLowStockShifts: [],
    };
  }
  if (
    op === "ConsumerBreakdownQuery" ||
    op === "ConsumersPerEventQuery" ||
    queryText.includes("tenantConsumerBreakdown")
  ) {
    return {
      tenantConsumerBreakdown: {
        total: 810,
        recaps: 18,
        events: 18,
        storeCount: 2,
        stateCount: 2,
        byWeek: [
          { weekStart: "2026-11-02", consumers: 240, recaps: 5 },
          { weekStart: "2026-11-09", consumers: 270, recaps: 6 },
          { weekStart: "2026-11-16", consumers: 300, recaps: 7 },
        ],
        byStore: [
          {
            label: "Whole Foods #104 — Austin, TX",
            kind: "named",
            consumers: 420,
            recaps: 9,
          },
          {
            label: "Sprouts #218 — Denver, CO",
            kind: "named",
            consumers: 390,
            recaps: 9,
          },
        ],
        byState: [
          { label: "TX", kind: "named", consumers: 420, recaps: 9 },
          { label: "CO", kind: "named", consumers: 390, recaps: 9 },
        ],
      },
    };
  }
  if (
    op === "PitchDeckQueriesPhotoWallQuery" ||
    queryText.includes("photoWall(")
  ) {
    return {
      photoWall: {
        total: 0,
        pinnedCount: 0,
        retailers: [],
        markets: [],
        skus: [],
        categories: [],
        photos: [],
      },
    };
  }

  // Safe empty stubs for dashboard / chart / attention queries so Relay
  // consumers render (or quietly no-op) without throwing before StoreInsights.
  if (queryText.includes("eventDashboard")) {
    return {
      eventDashboard: {
        globalKpis: {
          singleCansSold: 0,
          multiPacksSold: 0,
          packCansEquivalent: 0,
          productsSold: 0,
          byRmm: [],
        },
        metrics: {
          totalEvents: 0,
          consumersSampled: 0,
          brandAwareness: 0,
          purchaseIntent: 0,
          brandAwarenessBase: 0,
          purchaseIntentBase: 0,
          comparisonPeriod: "prior 30d",
          comparisonValues: {
            totalEvents: 0,
            consumersSampled: 0,
            brandAwareness: 0,
            purchaseIntent: 0,
          },
        },
        monthlyTrends: {
          dataPoints: [],
        },
        performanceInsights: {
          knewAboutBrand: 0,
          knewAboutBrandPercentage: 0,
          willingToPurchase: 0,
          willingToPurchasePercentage: 0,
          bestMonth: null,
          growthRate: 0,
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
    };
  }
  if (queryText.includes("executiveSummary") || op.includes("ExecutiveSummary")) {
    return { executiveSummary: null };
  }
  if (queryText.includes("tenantGoals") || op.includes("TenantGoals")) {
    return { tenantGoals: [] };
  }
  if (
    queryText.includes("weeklySummary") ||
    queryText.includes("tenantWeeklySummary") ||
    op.includes("WeeklySummary")
  ) {
    return { tenantWeeklySummary: null, weeklySummary: null };
  }
  if (queryText.includes("setupChecklist")) {
    return { setupChecklist: null };
  }
  if (queryText.includes("clockSummary") || queryText.includes("todayClock")) {
    return { clockSummary: null, todayClockSessions: [] };
  }
  if (queryText.includes("staffingGlance") || queryText.includes("staffingBoard")) {
    return { staffingGlance: null, staffingBoard: [] };
  }
  // SPA-37 Budget Pacing / Today's Attention — must precede the generic
  // "Attention" catch-all below (that matcher also hits these op names and
  // previously returned `{}`-shaped data → strip crash on brand switch).
  if (
    queryText.includes("todayAttentionQueue") ||
    op.includes("TodayAttentionQueue")
  ) {
    return {
      todayAttentionQueue: {
        totalCount: 0,
        buckets: [],
      },
    };
  }
  if (
    queryText.includes("demoBudgetPacingAndLeaderboard") ||
    op.includes("RoiPacingQueriesPage")
  ) {
    return {
      demoBudgetPacingAndLeaderboard: {
        month: "2026-11",
        monthEnd: "2026-11-30",
        targetAmount: 0,
        spentAmount: 0,
        committedAmount: 0,
        projectedAmount: 0,
        elapsedDays: 1,
        daysInMonth: 30,
        elapsedPct: 0,
        expectedSpendToDate: 0,
        paceStatus: "on_track",
        paceNote: null,
        visitCount: 0,
        incompleteCostVisits: 0,
        canEditBudget: false,
        groupBy: "retailer",
        sortBy: "units_per_dollar",
        targets: [],
        leaderboard: [],
      },
    };
  }
  if (
    queryText.includes("discardTodayAttentionItems") ||
    op.includes("DiscardTodayAttentionItems")
  ) {
    return {
      discardTodayAttentionItems: {
        ok: true,
        reason: null,
        discardedCount: 0,
        fingerprints: [],
      },
    };
  }
  if (
    queryText.includes("upsertDemoBudgetTarget") ||
    op.includes("RoiPacingMutations")
  ) {
    return {
      upsertDemoBudgetTarget: {
        ok: true,
        reason: null,
        target: null,
      },
    };
  }
  if (
    op === "MyPreferencesQuery" ||
    queryText.includes("myPreferences")
  ) {
    return {
      myPreferences: {
        prefs: state.prefs,
      },
    };
  }

  if (
    op === "SetMyPreferencesMutation" ||
    queryText.includes("setMyPreferences")
  ) {
    const input = (variables.input ?? {}) as {
      prefs?: Record<string, unknown>;
    };
    const incoming = input.prefs ?? {};
    const nextPrefs = { ...state.prefs, ...incoming };
    if (
      incoming.territoriesByTenant &&
      typeof incoming.territoriesByTenant === "object" &&
      !Array.isArray(incoming.territoriesByTenant)
    ) {
      const prevMap =
        state.prefs.territoriesByTenant &&
        typeof state.prefs.territoriesByTenant === "object"
          ? { ...(state.prefs.territoriesByTenant as Record<string, unknown>) }
          : {};
      for (const [k, v] of Object.entries(
        incoming.territoriesByTenant as Record<string, unknown>,
      )) {
        if (v === null || v === undefined) {
          delete prevMap[k];
        } else {
          prevMap[k] = v;
        }
      }
      nextPrefs.territoriesByTenant = prevMap;
    }
    state.prefs = nextPrefs;
    return {
      setMyPreferences: {
        success: true,
        message: "Preferences saved.",
        preferences: {
          prefs: state.prefs,
        },
      },
    };
  }

  if (
    op === "RetailersQuery" ||
    /\bretailers\s*\(/.test(queryText)
  ) {
    return {
      retailers: {
        totalCount: 2,
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: "r0",
          endCursor: "r1",
        },
        edges: [
          {
            cursor: "r0",
            node: {
              __typename: "Retailer",
              id: "UmV0YWlsZXI6MTAx",
              uuid: "ret-101",
              name: "Whole Foods #104",
              address: "525 N Lamar Blvd, Austin, TX 78703",
              storeContact: null,
              location: {
                state: { id: "U3RhdGU6VFg=", name: "Texas", code: "TX" },
              },
            },
          },
          {
            cursor: "r1",
            node: {
              __typename: "Retailer",
              id: "UmV0YWlsZXI6MTAy",
              uuid: "ret-102",
              name: "Sprouts #218",
              address: "3555 E 1st Ave, Denver, CO 80206",
              storeContact: null,
              location: {
                state: { id: "U3RhdGU6Q08=", name: "Colorado", code: "CO" },
              },
            },
          },
        ],
      },
    };
  }

  if (
    op === "ApprovalsTerritoryCountQuery"
  ) {
    return {
      requests: {
        totalCount: 2,
      },
    };
  }

  if (
    op === "PhotoLibraryQuery" ||
    queryText.includes("photoLibrary(")
  ) {
    return {
      photoLibrary: {
        total: 0,
        inScope: 0,
        tagged: 0,
        states: [],
        approvedOnly: true,
        products: [],
        showOptions: [],
        crowdOptions: [],
        settingOptions: [],
        photos: [],
      },
    };
  }

  if (
    op === "TenantPhotoGalleryQuery" ||
    queryText.includes("tenantPhotoGallery(")
  ) {
    return {
      tenantPhotoGallery: {
        total: 0,
        categories: [],
        states: [],
        photos: [],
      },
    };
  }

  if (
    op === "BrandKitQuery" ||
    queryText.includes("brandKit(")
  ) {
    return {
      brandKit: {
        ...state.brandKit,
        canReview: persona !== "client-single",
      },
    };
  }

  if (
    op === "BrandKitMutationsProposeMutation" ||
    queryText.includes("proposeBrandKitUpdate(")
  ) {
    const input = (variables.input ?? {}) as Record<string, unknown>;
    const proposal = {
      id: `QnJhbmRLaXRQcm9wb3NhbDox`,
      uuid: `prop-${Date.now()}`,
      status: "pending",
      proposedTalkingPoints:
        (input.proposedTalkingPoints as string | null) ?? null,
      proposedShopperFaqs:
        (input.proposedShopperFaqs as Array<{
          question: string;
          answer: string;
        }> | null) ?? null,
      proposedTargetMsrp: (input.proposedTargetMsrp as string | null) ?? null,
      clearTargetMsrp: Boolean(input.clearTargetMsrp),
      proposedPrepLinks:
        (input.proposedPrepLinks as Array<{
          label: string;
          kind: string;
          url: string;
          note: string | null;
        }> | null) ?? null,
      summaryNote: String(input.summaryNote ?? ""),
      createdByName: persona === "client-single" ? "Maya Brand" : "Kyle Ops",
      createdByEmail:
        persona === "client-single"
          ? "brand@sparkdemo.example"
          : "admin@sparkdemo.example",
      createdAt: "2026-11-29T18:00:00Z",
      reviewedByName: "",
      reviewedAt: null,
      reviewNote: "",
    };
    state.brandKit = {
      ...state.brandKit,
      pendingProposals: [proposal, ...state.brandKit.pendingProposals],
    };
    return {
      proposeBrandKitUpdate: {
        success: true,
        message: "Brand Kit update submitted for Ignite review.",
        proposal,
        brandKit: {
          ...state.brandKit,
          canReview: persona !== "client-single",
        },
      },
    };
  }

  if (
    op === "BrandKitMutationsReviewMutation" ||
    queryText.includes("reviewBrandKitProposal(")
  ) {
    const input = (variables.input ?? {}) as {
      proposalId?: string;
      decision?: string;
      reviewNote?: string | null;
    };
    const target = state.brandKit.pendingProposals.find(
      (p) => p.id === input.proposalId,
    );
    const remaining = state.brandKit.pendingProposals.filter(
      (p) => p.id !== input.proposalId,
    );
    const approved = input.decision === "APPROVE";
    const reviewed = target
      ? {
          ...target,
          status: approved ? "approved" : "declined",
          reviewedByName: "Kyle Ops",
          reviewedAt: "2026-11-29T18:05:00Z",
          reviewNote: input.reviewNote ?? "",
        }
      : null;
    if (approved && target) {
      state.brandKit = {
        ...state.brandKit,
        talkingPoints:
          typeof target.proposedTalkingPoints === "string"
            ? target.proposedTalkingPoints
            : state.brandKit.talkingPoints,
        targetMsrp: target.clearTargetMsrp
          ? null
          : typeof target.proposedTargetMsrp === "string"
            ? target.proposedTargetMsrp
            : state.brandKit.targetMsrp,
        shopperFaqs: Array.isArray(target.proposedShopperFaqs)
          ? (target.proposedShopperFaqs as Array<{
              question: string;
              answer: string;
            }>)
          : state.brandKit.shopperFaqs,
        prepLinks: Array.isArray(target.proposedPrepLinks)
          ? (target.proposedPrepLinks as Array<{
              label: string;
              kind: string;
              url: string;
              note: string | null;
            }>)
          : state.brandKit.prepLinks,
        pendingProposals: remaining,
        recentProposals: reviewed
          ? [reviewed, ...state.brandKit.recentProposals]
          : state.brandKit.recentProposals,
      };
    } else {
      state.brandKit = {
        ...state.brandKit,
        pendingProposals: remaining,
        recentProposals: reviewed
          ? [reviewed, ...state.brandKit.recentProposals]
          : state.brandKit.recentProposals,
      };
    }
    return {
      reviewBrandKitProposal: {
        success: true,
        message: approved ? "Published to BAs." : "Proposal declined.",
        proposal: reviewed,
        brandKit: {
          ...state.brandKit,
          canReview: persona !== "client-single",
        },
      },
    };
  }

  if (
    op === "TenantSkuScorecardQuery" ||
    queryText.includes("tenantSkuScorecard(")
  ) {
    return {
      tenantSkuScorecard: {
        totalSkus: 2,
        totalDemos: 18,
        totalSamples: 1420,
        totalUnitsSold: 386,
        unattributedUnitsSold: 0,
        startDate: "2026-08-31",
        endDate: "2026-11-29",
        items: [
          {
            productId: "UHJvZHVjdDo1MDE=",
            productName: "Citrus Spark 12oz",
            category: "Sparkling Functional",
            imageUrl: null,
            demosCount: 12,
            samplesCount: 920,
            unitsSold: 254,
            unitsPerDemo: 21.2,
            conversionPct: 27.6,
            firstTimePct: 68.4,
            themesSource: "keyword",
            topRetailers: [
              {
                retailerName: "Whole Foods",
                demosCount: 7,
                samplesCount: 540,
                unitsSold: 158,
                unitsPerDemo: 22.6,
              },
              {
                retailerName: "Sprouts",
                demosCount: 5,
                samplesCount: 380,
                unitsSold: 96,
                unitsPerDemo: 19.2,
              },
            ],
            feedbackThemes: [
              {
                category: "taste",
                label: "Crisp citrus finish",
                sentiment: "positive",
                mentionCount: 19,
                quote: "Super refreshing and not overly sweet.",
              },
              {
                category: "price",
                label: "Promo price appeal",
                sentiment: "positive",
                mentionCount: 8,
                quote: "Great value at 2 for $6.",
              },
            ],
            sampleQuotes: [
              {
                text: "Super refreshing and not overly sweet — grabbed two cans for the week.",
                retailerName: "Whole Foods",
                state: "TX",
                eventDate: "2026-11-16",
              },
            ],
          },
          {
            productId: "UHJvZHVjdDo1MDI=",
            productName: "Berry Reserve 12oz",
            category: "Sparkling Functional",
            imageUrl: null,
            demosCount: 10,
            samplesCount: 500,
            unitsSold: 132,
            unitsPerDemo: 13.2,
            conversionPct: 26.4,
            firstTimePct: 72.1,
            themesSource: "keyword",
            topRetailers: [
              {
                retailerName: "Sprouts",
                demosCount: 6,
                samplesCount: 310,
                unitsSold: 84,
                unitsPerDemo: 14.0,
              },
            ],
            feedbackThemes: [
              {
                category: "taste",
                label: "Bold berry aroma",
                sentiment: "positive",
                mentionCount: 14,
                quote: "Love the tart berry note.",
              },
            ],
            sampleQuotes: [
              {
                text: "Love the tart berry note without artificial aftertaste.",
                retailerName: "Sprouts",
                state: "CO",
                eventDate: "2026-11-18",
              },
            ],
          },
        ],
      },
    };
  }

  if (
    op === "ProgramPacingBarQuery" ||
    queryText.includes("programPacing(")
  ) {
    const states = Array.isArray(variables.states)
      ? (variables.states as string[])
      : [];
    const chains = Array.isArray(variables.chains)
      ? (variables.chains as string[])
      : [];
    const scoped = states.length > 0 || chains.length > 0;
    const completed = scoped ? 24 : 74;
    const scheduled = scoped ? 6 : 18;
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
          requestCount: 92,
        },
      ],
    };
  }

  if (
    op === "ClientLiveActivationsQuery" ||
    queryText.includes("clientLiveActivations(")
  ) {
    const statesFilter = Array.isArray(variables.states)
      ? (variables.states as string[]).map((s) => s.toUpperCase())
      : [];
    const chainsFilter = Array.isArray(variables.chains)
      ? (variables.chains as string[]).map((c) => c.toLowerCase())
      : [];
    const allLive = [
      {
        eventUuid: "live-ev-1",
        store: "Whole Foods #104",
        retailerName: "Whole Foods",
        city: "Austin",
        state: "TX",
        startLocal: "2026-11-29T11:00:00",
        endLocal: "2026-11-29T15:00:00",
        clockInLocal: "2026-11-29T10:58:00",
        status: "on_floor",
      },
      {
        eventUuid: "live-ev-2",
        store: "Publix #412",
        retailerName: "Publix",
        city: "Miami",
        state: "FL",
        startLocal: "2026-11-29T14:00:00",
        endLocal: "2026-11-29T18:00:00",
        clockInLocal: null,
        status: "starting_soon",
      },
    ];
    const activations = allLive.filter((a) => {
      if (statesFilter.length > 0 && !statesFilter.includes(a.state)) {
        return false;
      }
      if (
        chainsFilter.length > 0 &&
        !chainsFilter.some((c) => a.store.toLowerCase().includes(c))
      ) {
        return false;
      }
      return true;
    });
    const onFloorCount = activations.filter(
      (a) => a.status === "on_floor",
    ).length;
    const startingSoonCount = activations.filter(
      (a) => a.status === "starting_soon",
    ).length;
    const wrappedCount = activations.filter(
      (a) => a.status === "wrapped",
    ).length;
    return {
      clientLiveActivations: {
        date: "2026-11-29",
        totalToday: activations.length,
        onFloorCount,
        startingSoonCount,
        wrappedCount,
        states: Array.from(new Set(activations.map((a) => a.state))),
        activations,
        photos: [],
        lowStockAlerts: [],
      },
    };
  }

  if (op === "ClientLiveEventCoordsQuery") {
    return {
      events: {
        edges: [
          { node: { uuid: "live-ev-1", coordinates: [30.2701, -97.7541] } },
          { node: { uuid: "live-ev-2", coordinates: [25.7617, -80.1918] } },
        ],
      },
    };
  }

  if (
    op === "TenantRequestsRollupQuery" ||
    queryText.includes("tenantRequestsRollup(")
  ) {
    const statesFilter = Array.isArray(variables.states)
      ? (variables.states as string[]).map((s) => s.toUpperCase())
      : [];
    const scoped = statesFilter.length > 0;
    const today = new Date();
    const d1 = new Date(today);
    d1.setDate(today.getDate() + 1);
    const d2 = new Date(today);
    d2.setDate(today.getDate() + 3);
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return {
      tenantRequestsRollup: {
        totalCount: scoped ? 2 : 6,
        byDay: [
          { date: fmt(d1), count: scoped ? 1 : 4 },
          { date: fmt(d2), count: scoped ? 1 : 2 },
        ],
        byRequestType: [{ name: "Retail Sampling", count: scoped ? 2 : 6 }],
        topRetailers: scoped
          ? [{ name: "Whole Foods #104", count: 2 }]
          : [
              { name: "Whole Foods #104", count: 4 },
              { name: "Sprouts #218", count: 2 },
            ],
      },
    };
  }

  if (
    op === "ReportsFieldPhotosQuery" ||
    queryText.includes("customRecaps(")
  ) {
    return {
      customRecaps: {
        edges: [],
      },
    };
  }

  if (
    op === "AccountMapQuery" ||
    queryText.includes("accountMapPins(")
  ) {
    const pins = [
      {
        id: "UmVxdWVzdDox",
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
        storeKey: "store-tx-104",
        locationSource: "event",
        lastVisitDate: "2026-11-12",
      },
      {
        id: "UmVxdWVzdDoy",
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
        storeKey: "store-fl-412",
        locationSource: "request",
        lastVisitDate: null,
      },
      {
        id: "UmVxdWVzdDoz",
        name: "Sprouts #218",
        address: "3555 E 1st Ave, Denver, CO 80206",
        lat: 39.7185,
        lng: -104.9465,
        statusSlug: "done",
        date: "2026-11-05",
        retailerName: "Sprouts #218",
        locationName: "Denver",
        stateCode: "CO",
        coverageClass: "sampled",
        visitCount: 1,
        planned: false,
        storeKey: "store-co-218",
        locationSource: "event",
        lastVisitDate: "2026-11-05",
      },
      {
        id: "UmVxdWVzdDo0",
        name: "H-E-B Mueller",
        address: "1801 E 51st St, Austin, TX 78723",
        lat: 30.3016,
        lng: -97.6994,
        statusSlug: "pending",
        date: "2026-11-22",
        retailerName: "H-E-B Mueller",
        locationName: "Austin",
        stateCode: "TX",
        coverageClass: "never_visited",
        visitCount: 0,
        planned: false,
        storeKey: "store-tx-heb",
        locationSource: "request",
        lastVisitDate: null,
      },
      {
        id: "UmVxdWVzdDo1",
        name: "Whole Foods OOS FL",
        address: "900 Brickell Ave, Miami, FL 33131",
        lat: 25.7642,
        lng: -80.1912,
        statusSlug: "done",
        date: "2026-11-20",
        retailerName: "Whole Foods OOS FL",
        locationName: "Miami",
        stateCode: "FL",
        coverageClass: "sampled",
        visitCount: 1,
        planned: false,
        storeKey: "store-fl-oos",
        locationSource: "event",
        lastVisitDate: "2026-11-20",
      },
    ];
    return {
      accountMapPinTotal: pins.length,
      accountMapPins: pins,
      accountMapCoverage: {
        rosterTotal: pins.length,
        sampled: 2,
        repeat: 1,
        neverVisited: 2,
        planned: 0,
      },
    };
  }

  if (
    op === "AccountListQuery" ||
    queryText.includes("accountListEntries(")
  ) {
    return {
      accountListEntries: [
        {
          uuid: "list-fl-onlist",
          name: "Whole Foods OnList FL",
          address: "500 Pine St",
          city: "Orlando",
          state: "FL",
          zip: "32801",
          chain: "Whole Foods",
          lat: 28.541,
          lng: -81.371,
          positionStatus: "ok",
        },
      ],
    };
  }

  if (
    op === "ClientSignalCountsQuery" ||
    queryText.includes("clientSignalCounts(")
  ) {
    return {
      clientSignalCounts: {
        oosCount: 1,
        leadsCount: 1,
        deckActivityCount: 1,
      },
    };
  }

  if (
    op === "PinnedPhotoRefsQuery" ||
    queryText.includes("pinnedPhotoRefs(")
  ) {
    return {
      pinnedPhotoRefs: [],
    };
  }

  if (
    op === "AccountMapStoreSignalsQuery" ||
    queryText.includes("accountMapStoreSignals(")
  ) {
    return {
      accountMapStoreSignals: [
        {
          recapUuid: "recap-sig-oos",
          storeKey: "store-fl-oos",
          storeName: "Whole Foods OOS FL",
          address: "900 Brickell Ave, Miami, FL 33131",
          city: "Miami",
          stateCode: "FL",
          eventDate: "2026-11-20",
          stockoutRisk: "Out of stock on Citrus Spark 12oz",
          reorderOpportunity: "Buyer requested 8-case reorder",
          managerContact: "Alex Rivera",
          managerNote: "Deliveries Tue/Thu",
          competitorBrand: "",
          competitorPromo: "",
          rmmEmail: "",
          distributorName: "UNFI",
        },
      ],
    };
  }

  if (
    op === "TenantSampleNextQuery" ||
    queryText.includes("tenantSampleNext(")
  ) {
    return { tenantSampleNext: null };
  }

  if (
    op === "RepairAccountMapPinsMutation" ||
    queryText.includes("repairAccountMapPins(")
  ) {
    return {
      repairAccountMapPins: {
        repaired: 0,
        notFound: 0,
        remaining: 0,
        lookupAvailable: false,
      },
    };
  }

  if (
    op === "VoiceIntelligenceQueriesTenantQuery" ||
    queryText.includes("tenantVoiceIntelligence")
  ) {
    return {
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
    };
  }

  if (
    op === "VoiceIntelligenceQueriesSentimentQuery" ||
    queryText.includes("tenantSentiment")
  ) {
    return {
      tenantSentiment: {
        overallSentiment: "positive",
        positivePct: 86,
        summary: "Shoppers highlighted the crisp citrus finish and zero-sugar profile.",
        sampleSize: 42,
        themes: [{ label: "Citrus flavor", tone: "positive" }],
      },
    };
  }

  if (
    op === "VoiceIntelligenceQueriesWeeklyNarrationQuery" ||
    queryText.includes("tenantWeeklyNarration")
  ) {
    return { tenantWeeklyNarration: null };
  }

  if (
    op === "OpsCleanRecapQueueQuery" ||
    queryText.includes("opsCleanRecapQueue")
  ) {
    return { opsCleanRecapQueue: [] };
  }

  if (
    op === "CalendarStaffingWeek" ||
    queryText.includes("calendarStaffingWeek(")
  ) {
    return { calendarStaffingWeek: buildMockCalendarStaffingWeek() };
  }

  if (
    op === "CalendarShiftSignals" ||
    queryText.includes("calendarShiftSignals(")
  ) {
    return { calendarShiftSignals: [] };
  }

  if (op === "EventsQuery") {
    const d0 = isoDateOffset(0);
    const d1 = isoDateOffset(1);
    const mkEvent = (
      id: string,
      uuid: string,
      name: string,
      date: string,
      startTime: string,
      endTime: string,
      address: string,
      retailerName: string,
    ) => ({
      __typename: "EventType",
      id,
      uuid,
      name,
      date,
      localDate: date,
      timezone: {
        __typename: "TimezoneType",
        id: "VHox",
        uuid: "tz-1",
        name: "America/Chicago",
        code: "CST",
        offset: -6,
      },
      startTime,
      endTime,
      address,
      coordinates: "30.2672,-97.7431",
      isNational: false,
      notes: "",
      retailer: { id: "UmV0OjE=", name: retailerName },
      request: {
        __typename: "RequestType",
        id: "UmVxOjkx",
        uuid: "req-91",
        name,
        date,
        retailerName,
        state: { id: "U3Q6VFg=", code: "TX" },
        retailer: {
          __typename: "RetailerType",
          id: "UmV0OjE=",
          uuid: "ret-1",
          name: retailerName,
        },
      },
      tenantId: TENANT_A.id,
      eventType: {
        __typename: "EventTypeType",
        id: "RXZUOjE=",
        uuid: "et-1",
        name: "Retail Demo",
      },
      location: { id: "TG9jOjE=", state: { id: "U3Q6VFg=", code: "TX" } },
      state: { id: "U3Q6VFg=", code: "TX" },
      status: {
        __typename: "EventStatusType",
        id: "RXZTOjE=",
        uuid: "es-1",
        name: "Scheduled",
        slug: "scheduled",
      },
    });
    const edges = [
      {
        cursor: "ev-c1",
        node: mkEvent(
          "RXZlbnQ6OTAwMg==",
          "ev-live-9002",
          "Central Market #208 — Austin, TX",
          d0,
          "12:00:00",
          "16:00:00",
          "4001 N Lamar Blvd, Austin, TX",
          "Central Market",
        ),
      },
      {
        cursor: "ev-c2",
        node: mkEvent(
          "RXZlbnQ6OTAwMQ==",
          "ev-open-9001",
          "Whole Foods #104 — Austin, TX",
          d1,
          "11:00:00",
          "15:00:00",
          "525 N Lamar Blvd, Austin, TX",
          "Whole Foods Market",
        ),
      },
    ];
    return {
      events: {
        totalCount: edges.length,
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: "ev-c1",
          endCursor: "ev-c2",
        },
        edges,
      },
    };
  }

  if (op === "TalentRosterQuery" || op === "AmbassadorsListQuery") {
    const baNodes = [
      {
        id: "QW1iYXNzYWRvcjoxMDE=",
        uuid: "ba-101",
        rating: 4.92,
        address: "Austin, TX",
        isActive: true,
        college: null,
        inCollege: false,
        headshotUrl: null,
        phone: "(512) 555-0142",
        lastWorkedMarket: "Austin, TX",
        lastWorkedTenant: TENANT_A.name,
        user: {
          firstName: "Maya",
          lastName: "Lin",
          email: "maya.lin@talent.example",
        },
      },
      {
        id: "QW1iYXNzYWRvcjoxMDI=",
        uuid: "ba-102",
        rating: 4.68,
        address: "Dallas, TX",
        isActive: true,
        college: null,
        inCollege: false,
        headshotUrl: null,
        phone: "(214) 555-0198",
        lastWorkedMarket: "Dallas, TX",
        lastWorkedTenant: TENANT_A.name,
        user: {
          firstName: "Devon",
          lastName: "Carter",
          email: "devon.carter@talent.example",
        },
      },
      {
        id: "QW1iYXNzYWRvcjoxMDM=",
        uuid: "ba-103",
        rating: 4.55,
        address: "Los Angeles, CA",
        isActive: true,
        college: "UCLA",
        inCollege: true,
        headshotUrl: null,
        phone: "(310) 555-0174",
        lastWorkedMarket: "Los Angeles, CA",
        lastWorkedTenant: TENANT_A.name,
        user: {
          firstName: "Sofia",
          lastName: "Patel",
          email: "sofia.patel@talent.example",
        },
      },
    ];
    return {
      ambassadors: {
        totalCount: baNodes.length,
        pageInfo: { hasNextPage: false, endCursor: null },
        edges: baNodes.map((node) => ({ node })),
      },
    };
  }

  if (
    op === "AmbassadorsReadiness" ||
    queryText.includes("ambassadorsReadiness(")
  ) {
    return {
      ambassadorsReadiness: [
        {
          ambassadorId: "QW1iYXNzYWRvcjoxMDE=",
          ambassadorNumericId: 101,
          isComplianceReady: true,
          missingIca: false,
          missingWingspan: false,
          missingBrandCert: false,
          readinessMissing: [],
        },
        {
          ambassadorId: "QW1iYXNzYWRvcjoxMDI=",
          ambassadorNumericId: 102,
          isComplianceReady: false,
          missingIca: true,
          missingWingspan: true,
          missingBrandCert: false,
          readinessMissing: ["ICA", "Wingspan"],
        },
        {
          ambassadorId: "QW1iYXNzYWRvcjoxMDM=",
          ambassadorNumericId: 103,
          isComplianceReady: false,
          missingIca: false,
          missingWingspan: false,
          missingBrandCert: true,
          readinessMissing: ["Brand Cert"],
        },
      ],
    };
  }

  if (
    op === "SendBulkReadinessNudge" ||
    queryText.includes("sendBulkReadinessNudge(")
  ) {
    const ids = Array.isArray(variables.ambassadorIds)
      ? variables.ambassadorIds
      : [];
    return {
      sendBulkReadinessNudge: {
        success: true,
        message: `Sent ${ids.length} readiness reminder${ids.length === 1 ? "" : "s"}.`,
        sentCount: ids.length,
        skippedCount: 0,
      },
    };
  }

  if (
    op === "TalentPoolsAndNotesQueriesPoolsQuery" ||
    queryText.includes("ambassadorGroups(")
  ) {
    return {
      ambassadorGroups: {
        edges: [
          {
            node: {
              id: "R3JvdXA6MQ==",
              name: "Austin VIP Captains",
              members: [{ id: "QW1iYXNzYWRvcjoxMDE=" }],
            },
          },
          {
            node: {
              id: "R3JvdXA6Mg==",
              name: "West Coast Retail Pros",
              members: [],
            },
          },
        ],
      },
    };
  }

  if (
    op === "TalentPoolsAndNotesMutationsAddMembersMutation" ||
    queryText.includes("addAmbassadorsToGroup(")
  ) {
    return {
      addAmbassadorsToGroup: {
        success: true,
        message: "Added selected ambassadors to pool.",
      },
    };
  }

  if (op === "RequestsQuery") {
    const d1 = isoDateOffset(1);
    const d2 = isoDateOffset(2);
    const d3 = isoDateOffset(3);
    const rows = [
      {
        id: "UmVxdWVzdDo5MDE=",
        uuid: "req-inbox-901",
        name: "Whole Foods #104 — Austin, TX",
        date: d1,
        startTime: "11:00:00",
        endTime: "15:00:00",
        address: "525 N Lamar Blvd, Austin, TX 78703",
        market: "Austin, TX",
        stateCode: "TX",
        retailerName: "Whole Foods Market",
        statusKey: "req-inbox-901",
        defaultSlug: "pending",
        defaultName: "Pending",
        eventId: "RXZlbnQ6OTAx",
        eventUuid: "ev-inbox-901",
        assigned: 1,
        confirmed: 1,
      },
      {
        id: "UmVxdWVzdDo5MDI=",
        uuid: "req-inbox-902",
        name: "Central Market #208 — Dallas, TX",
        date: d2,
        startTime: "12:00:00",
        endTime: "16:00:00",
        address: "5750 E Lovers Ln, Dallas, TX 75206",
        market: "Dallas, TX",
        stateCode: "TX",
        retailerName: "Central Market",
        statusKey: "req-inbox-902",
        defaultSlug: "pending",
        defaultName: "Pending",
        eventId: "RXZlbnQ6OTAy",
        eventUuid: "ev-inbox-902",
        assigned: 0,
        confirmed: 0,
      },
      {
        id: "UmVxdWVzdDo5MDM=",
        uuid: "req-inbox-903",
        name: "Sprouts #311 — Denver, CO",
        date: d3,
        startTime: "13:00:00",
        endTime: "17:00:00",
        address: "3625 E Colfax Ave, Denver, CO 80206",
        market: "Denver, CO",
        stateCode: "CO",
        retailerName: "Sprouts Farmers Market",
        statusKey: "req-inbox-903",
        defaultSlug: "approved",
        defaultName: "Approved",
        eventId: "RXZlbnQ6OTAz",
        eventUuid: "ev-inbox-903",
        assigned: 1,
        confirmed: 1,
      },
    ];
    const edges = rows.map((r, idx) => {
      const st = state.requestStatuses[r.statusKey] ?? {
        slug: r.defaultSlug,
        name: r.defaultName,
      };
      return {
        cursor: `req-c-${idx + 1}`,
        node: {
          __typename: "RequestType",
          id: r.id,
          uuid: r.uuid,
          name: r.name,
          date: r.date,
          startTime: r.startTime,
          endTime: r.endTime,
          address: r.address,
          market: r.market,
          coordinates: "30.2672,-97.7431",
          schedulingStatus: "scheduled",
          isNonActiveProductRequired: false,
          location: { id: `TG9jOjk0${idx}`, name: r.market },
          state: { id: `U3Q6${r.stateCode}`, name: r.stateCode, code: r.stateCode },
          client: {
            __typename: "TenantType",
            id: TENANT_A.id,
            uuid: TENANT_A.uuid,
            name: TENANT_A.name,
          },
          distributor: null,
          retailer: {
            __typename: "RetailerType",
            id: `UmV0Ojk0${idx}`,
            uuid: `ret-90${idx}`,
            name: r.retailerName,
            location: {
              id: `TG9jOjk0${idx}`,
              name: r.market,
              state: { id: `U3Q6${r.stateCode}`, name: r.stateCode, code: r.stateCode },
            },
          },
          requestType: {
            __typename: "RequestTypeType",
            id: "UlQ6MQ==",
            uuid: "rt-1",
            name: "In-Store Demo",
          },
          products: [
            { id: "UHJvZHVjdDo1MDE=", name: "Citrus Spark 12oz" },
            { id: "UHJvZHVjdDo1MDI=", name: "Berry Reserve 12oz" },
          ],
          openShifts: [],
          status: {
            __typename: "RequestStatusType",
            id: `U3RhdHVzOjk0${idx}`,
            uuid: `st-${st.slug}`,
            name: st.name,
            slug: st.slug,
          },
          event: {
            __typename: "EventType",
            id: r.eventId,
            uuid: r.eventUuid,
            name: r.name,
            assignedAmbassadorsCount: r.assigned,
            confirmedAmbassadorsCount: r.confirmed,
          },
          recapsFiledCount: 0,
          recapEventUuid: null,
          eventsCount: 1,
          tenantId: TENANT_A.id,
          createdAt: new Date(Date.now() - (idx + 1) * 3600_000).toISOString(),
          updatedAt: new Date(Date.now() - idx * 1800_000).toISOString(),
        },
      };
    });
    return {
      requests: {
        totalCount: edges.length,
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: "req-c-1",
          endCursor: "req-c-3",
        },
        edges,
      },
    };
  }

  if (op === "InboxWorkbenchDetail") {
    const reqUuid = String(variables.uuid ?? "req-inbox-901");
    return {
      request: {
        id: reqUuid === "req-inbox-902" ? "UmVxdWVzdDo5MDI=" : "UmVxdWVzdDo5MDE=",
        uuid: reqUuid,
        notes: "Focus on chilled grab-and-go endcap and sample Citrus Spark first.",
        declineReason: null,
        onsitePoc: "Alex Rivera (Grocery TL)",
        storeManagerName: "Alex Rivera",
        storeManagerPhone: "(512) 555-0190",
        casesToBeShipped: "4",
        baCount: 1,
        requestorEmail: "brand@sparkdemo.example",
        events: [{ id: "RXZlbnQ6OTAx", uuid: "ev-inbox-901" }],
        activityLog: [
          {
            uuid: "act-1",
            kind: "request_submitted",
            summary: "Activation requested by Spark Demo Beverage",
            actorName: "Maya Brand",
            createdAt: new Date(Date.now() - 7200_000).toISOString(),
          },
        ],
      },
    };
  }

  if (op === "InboxWorkbenchRoster") {
    return {
      ambassadorEvents: {
        edges: [
          {
            node: {
              id: "QUU6MQ==",
              isApproved: true,
              confirmedAt: new Date().toISOString(),
              ambassador: {
                uuid: "ba-101",
                rating: 4.92,
                headshotUrl: null,
                user: { firstName: "Maya", lastName: "Lin" },
              },
            },
          },
        ],
      },
    };
  }

  if (
    op === "ApproveRequestMutation" ||
    queryText.includes("approveRequest(")
  ) {
    const inp = (variables.input ?? {}) as { id?: string };
    if (inp.id === "UmVxdWVzdDo5MDE=") {
      state.requestStatuses["req-inbox-901"] = { slug: "approved", name: "Approved" };
    } else if (inp.id === "UmVxdWVzdDo5MDI=") {
      state.requestStatuses["req-inbox-902"] = { slug: "approved", name: "Approved" };
    }
    return {
      approveRequest: {
        success: true,
        message: "Request approved.",
        request: { id: inp.id ?? "UmVxdWVzdDo5MDE=", status: { slug: "approved", name: "Approved" } },
      },
    };
  }

  if (
    op === "DeclineRequestMutation" ||
    queryText.includes("declineRequest(")
  ) {
    const inp = (variables.input ?? {}) as { id?: string };
    if (inp.id === "UmVxdWVzdDo5MDE=") {
      state.requestStatuses["req-inbox-901"] = { slug: "declined", name: "Declined" };
    } else if (inp.id === "UmVxdWVzdDo5MDI=") {
      state.requestStatuses["req-inbox-902"] = { slug: "declined", name: "Declined" };
    }
    return {
      declineRequest: {
        success: true,
        message: "Request declined.",
        request: { id: inp.id ?? "UmVxdWVzdDo5MDI=", status: { slug: "declined", name: "Declined" } },
      },
    };
  }

  if (
    op === "StandingCheckinStudioTakedownMutation" ||
    queryText.includes("takedownStandingCheckinLink(")
  ) {
    return {
      takedownStandingCheckinLink: {
        success: true,
        message: "Check-in link taken down. Anyone opening it now sees an inactive link.",
        revokedCodes: [],
        clearedEventCodes: 0,
        checkinCode: null,
        checkinTeamCode: null,
      },
    };
  }

  if (queryText.includes("attention") || queryText.includes("Attention")) {
    return {
      homeAttention: null,
      attentionItems: [],
      requests: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
    };
  }

  // Fallback for non-critical dashboard/background queries (charts, prefetch, etc.)
  return {};
}

/**
 * Seed localStorage auth + appearance state before the app boots so every
 * route renders immediately in the target appearance and persona.
 */
export async function seedSparkSession(
  page: Page,
  opts: {
    appearance: "light" | "dark";
    authenticated: boolean;
    persona?: MockPersona;
  },
): Promise<void> {
  const persona = opts.persona ?? "admin-multi";
  await page.addInitScript(
    ({ appearance, authenticated, tenant, isClient }) => {
      try {
        localStorage.clear();
        localStorage.setItem("@spark.appearance", appearance);
        localStorage.setItem("@theme", "spark-v2");
        if (authenticated) {
          localStorage.setItem("@token", "playwright-mock-jwt-token");
          localStorage.setItem("@refreshToken", "playwright-mock-refresh-token");
          localStorage.setItem("@tenantUuid", tenant.uuid);
          localStorage.setItem("@tenantId", tenant.id);
          localStorage.setItem("@tenantSlug", tenant.tenantSlug);
          localStorage.setItem("@tenantRequestUrlName", tenant.requestUrlName);
          localStorage.setItem("@tenantCheckinCode", tenant.checkinCode);
          localStorage.setItem(
            "@membershipUuid",
            isClient ? "mem-single-1" : "mem-multi-a",
          );
          localStorage.setItem("@workspaceRole", "brand_admin");
        }
      } catch {
        /* ignore */
      }
    },
    {
      appearance: opts.appearance,
      authenticated: opts.authenticated,
      tenant: TENANT_A,
      isClient: persona === "client-single",
    },
  );
}

/**
 * Intercept all GraphQL requests (plus block external third-party hosts so
 * CI runs stay offline, fast, and 100% deterministic).
 */
export async function installMockGraphql(
  page: Page,
  options: MockGraphqlOptions = {},
): Promise<void> {
  const persona = options.persona ?? "admin-multi";
  const state: MockGraphqlState = {
    activeTenantUuid: options.activeTenantUuid ?? TENANT_A.uuid,
    prefs: options.initialPrefs ? { ...options.initialPrefs } : {},
    brandKit: {
      tenantId: TENANT_A.id,
      tenantName: TENANT_A.name,
      targetMsrp: "4.99",
      talkingPoints:
        "Zero added sugar, cold-pressed citrus blend, best served chilled from the grab-and-go cooler.",
      trainingUrl: "https://example.com/spark-ba-guide",
      canReview: persona !== "client-single",
      activeSkus: [
        {
          id: "UHJvZHVjdDo1MDE=",
          uuid: "prod-501",
          name: "Citrus Spark 12oz",
          description: "Bright yuzu and blood orange functional sparkling beverage.",
          category: "Sparkling Functional",
          imageUrl: null,
        },
        {
          id: "UHJvZHVjdDo1MDI=",
          uuid: "prod-502",
          name: "Berry Reserve 12oz",
          description: "Tart blackberry and hibiscus infusion with electrolytes.",
          category: "Sparkling Functional",
          imageUrl: null,
        },
      ],
      shopperFaqs: [
        {
          question: "How much sugar is in each can?",
          answer: "Zero grams of added sugar and 15 calories per 12oz can.",
        },
      ],
      prepLinks: [
        {
          label: "Q4 Field Playbook",
          kind: "pdf",
          url: "https://example.com/q4-playbook.pdf",
          note: "Check endcap cooler placement on arrival.",
        },
      ],
      pendingProposals: [],
      recentProposals: [],
    },
      requestStatuses: {},
    distributorTenantIds: options.distributorTenantIds ?? [],
  };
  const persistedQueries = new Map<string, string>();

  const handleGraphql = async (route: Route) => {
    const req = route.request();
    if (req.method() !== "POST") {
      await route.continue();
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

    const hash = payload.extensions?.persistedQuery?.sha256Hash;
    let queryText = payload.query ?? "";
    if (queryText && hash) {
      persistedQueries.set(hash, queryText);
    } else if (!queryText && hash) {
      const cached = persistedQueries.get(hash);
      if (cached) {
        queryText = cached;
      } else {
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

    if (
      operationName === "PilotMutationsSwitchContextMutation" &&
      typeof payload.variables?.tenantUuid === "string"
    ) {
      state.activeTenantUuid = payload.variables.tenantUuid;
    }

    const data = buildGraphqlData(
      queryText,
      operationName,
      persona,
      state,
      payload.variables ?? {},
    );
    const delayMs = options.operationDelayMs?.[operationName] ?? 0;
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data }),
    });
  };

  await page.route("**/graphql", handleGraphql);
  await page.route("**/undefined", handleGraphql);
  await page.route("**/api/brand-kit/studio/status*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        available: true,
        configured: true,
        dailyCapExceeded: false,
        model: "gpt-image-2.6-sunburst",
        idealSetupImageUrl: null,
        idealSetupNote: "",
        reason: null,
      }),
    });
  });

  // Stub Google GSI script so Login page never stalls waiting on external CDN
  await page.route("https://accounts.google.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: "window.google = window.google || { accounts: { id: { initialize(){}, renderButton(){}, prompt(){} } } };",
    });
  });

  // Allowlist first-party fonts + maps tiles; soft-block everything else with
  // an empty 204 so Chromium does not emit net::ERR_FAILED console noise that
  // would fail the crash guard.
  const ALLOWED_EXTERNAL =
    /^(?:https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|maps\.googleapis\.com|maps\.gstatic\.com)(?:\/|$))/i;

  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, async (route) => {
    const url = route.request().url();
    if (ALLOWED_EXTERNAL.test(url)) {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 204, body: "" });
  });
}

export { TENANT_A, TENANT_B, TENANT_ARCHIVED };

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockShowAlert, mockCommitAddMembers, mockFetchQuery } = vi.hoisted(
  () => ({
    mockShowAlert: vi.fn(),
    mockCommitAddMembers: vi.fn(),
    mockFetchQuery: vi.fn(),
  }),
);

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [mockCommitAddMembers, false] as const,
  useRelayEnvironment: () => ({}),
}));

vi.mock("relay-runtime", () => ({
  fetchQuery: mockFetchQuery,
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (
    selector: (s: { showAlert: typeof mockShowAlert }) => unknown,
  ) => selector({ showAlert: mockShowAlert }),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: Object.assign(
    () => ({ tenantId: "VGVuYW50OjEwMQ==" }),
    {
      getState: () => ({
        token: "test-jwt-token",
        tenantUuid: "tenant-uuid-1",
        membershipUuid: null,
        tenantId: "VGVuYW50OjEwMQ==",
      }),
    },
  ),
}));

import {
  buildTalentCsv,
  computeTalentSegmentCounts,
  describeComplianceBadges,
  escapeCsvCell,
  filterTalentBySegment,
  formatReadinessNudgeToast,
  getInitialTalentView,
  inferUsTimezoneFromLocation,
  persistTalentView,
  TALENT_VIEW_STORAGE_KEY,
  type TalentDirectoryRow,
} from "./talentDirectoryUtils";
import {
  fetchAmbassadorsReadiness,
  sendBulkReadinessNudge,
  type AmbassadorReadiness,
} from "./talentReadinessClient";
import TalentDirectoryTable, {
  ComplianceReadinessBadges,
} from "./TalentDirectoryTable";
import TalentBulkActionsBar from "./TalentBulkActionsBar";

const SAMPLE_ROWS: TalentDirectoryRow[] = [
  {
    id: "QW1iYXNzYWRvcjox",
    uuid: "ba-uuid-1",
    name: "Maya Lin",
    email: "maya@example.com",
    phone: "(512) 555-0199",
    source: {
      firstName: "Maya",
      lastName: "Lin",
      email: "maya@example.com",
      phone: "5125550199",
    },
    homeCity: "Austin",
    rawAddress: "1200 Congress Ave, Austin, TX 78701",
    initials: "ML",
    location: "Austin, TX · Liquid Death",
    college: "UT Austin",
    inCollege: true,
    headshotUrl: null,
    rating: 4.9,
    jobs: 18,
    tier: "CAPTAIN",
    isActive: true,
    isWalkup: false,
  },
  {
    id: "QW1iYXNzYWRvcjoy",
    uuid: "ba-uuid-2",
    name: "Jordan Brooks",
    email: "jordan@example.com",
    phone: "(310) 555-0142",
    source: {
      firstName: "Jordan",
      lastName: "Brooks",
      email: "jordan@example.com",
      phone: "3105550142",
    },
    homeCity: "Los Angeles",
    rawAddress: "8400 Sunset Blvd, Los Angeles, CA 90069",
    initials: "JB",
    location: "Los Angeles, CA",
    college: "",
    inCollege: false,
    headshotUrl: "https://cdn.example.com/jordan.jpg",
    rating: 4.7,
    jobs: 6,
    tier: "TOP",
    isActive: true,
    isWalkup: false,
  },
  {
    id: "QW1iYXNzYWRvcjoz",
    uuid: "ba-uuid-3",
    name: "(212) 555-0188",
    email: "",
    phone: "(212) 555-0188",
    source: {
      firstName: "",
      lastName: "",
      email: "checkin-2125550188@walkup.spark",
      phone: null,
      lastWorkedMarket: "Brooklyn, NY",
      lastWorkedTenant: "Torch",
    },
    homeCity: "",
    rawAddress: "",
    initials: "BA",
    location: "Brooklyn, NY · Torch",
    college: "",
    inCollege: false,
    headshotUrl: null,
    rating: null,
    jobs: null,
    tier: "NEW",
    isActive: true,
    isWalkup: true,
  },
];

const SAMPLE_READINESS = new Map<string, AmbassadorReadiness>([
  [
    "QW1iYXNzYWRvcjox",
    {
      ambassadorId: "QW1iYXNzYWRvcjox",
      ambassadorNumericId: 1,
      isComplianceReady: true,
      missingIca: false,
      missingWingspan: false,
      missingBrandCert: false,
      readinessMissing: [],
    },
  ],
  [
    "QW1iYXNzYWRvcjoy",
    {
      ambassadorId: "QW1iYXNzYWRvcjoy",
      ambassadorNumericId: 2,
      isComplianceReady: false,
      missingIca: true,
      missingWingspan: true,
      missingBrandCert: true,
      readinessMissing: [
        "Independent Contractor Agreement (ICA)",
        "Wingspan payout setup / W-9",
        "Brand readiness certification",
      ],
    },
  ],
  [
    "QW1iYXNzYWRvcjoz",
    {
      ambassadorId: "QW1iYXNzYWRvcjoz",
      ambassadorNumericId: 3,
      isComplianceReady: false,
      missingIca: false,
      missingWingspan: true,
      missingBrandCert: false,
      readinessMissing: ["Wingspan payout setup / W-9"],
    },
  ],
]);

describe("inferUsTimezoneFromLocation", () => {
  it("maps US 2-letter state codes deterministically across all US zones", () => {
    expect(inferUsTimezoneFromLocation("Los Angeles, CA")).toBe("PT");
    expect(inferUsTimezoneFromLocation("Denver, CO")).toBe("MT");
    expect(inferUsTimezoneFromLocation("Austin, TX · Liquid Death")).toBe("CT");
    expect(inferUsTimezoneFromLocation("Brooklyn, NY · Torch")).toBe("ET");
    expect(inferUsTimezoneFromLocation("Anchorage, AK")).toBe("AKT");
    expect(inferUsTimezoneFromLocation("Honolulu, HI")).toBe("HT");
  });

  it("handles lowercase state codes after commas, full state names, and Washington DC vs Washington state", () => {
    expect(inferUsTimezoneFromLocation("Portland, or")).toBe("PT");
    expect(inferUsTimezoneFromLocation("Miami, Florida")).toBe("ET");
    expect(inferUsTimezoneFromLocation("Seattle, Washington")).toBe("PT");
    expect(inferUsTimezoneFromLocation("Washington, DC")).toBe("ET");
    expect(inferUsTimezoneFromLocation("Washington D.C.")).toBe("ET");
  });

  it("falls back to rawAddress when location is only a city, and maps major US metros", () => {
    expect(
      inferUsTimezoneFromLocation("Round Rock", "501 Main St, Round Rock, TX 78664"),
    ).toBe("CT");
    expect(inferUsTimezoneFromLocation("Chicago")).toBe("CT");
    expect(inferUsTimezoneFromLocation("San Francisco")).toBe("PT");
    expect(inferUsTimezoneFromLocation("Atlanta")).toBe("ET");
    expect(inferUsTimezoneFromLocation("Phoenix")).toBe("MT");
  });

  it("ignores brand suffixes and returns null for unknown or empty inputs", () => {
    expect(inferUsTimezoneFromLocation("Los Angeles, CA · Oregon Trail Co")).toBe(
      "PT",
    );
    expect(inferUsTimezoneFromLocation("")).toBeNull();
    expect(inferUsTimezoneFromLocation("Unknown Market")).toBeNull();
  });
});

describe("segment filtering & view persistence", () => {
  it("filters rows accurately for all, ready, missing_compliance, and in_college segments", () => {
    expect(
      filterTalentBySegment(SAMPLE_ROWS, "all", SAMPLE_READINESS).map(
        (r) => r.id,
      ),
    ).toEqual([
      "QW1iYXNzYWRvcjox",
      "QW1iYXNzYWRvcjoy",
      "QW1iYXNzYWRvcjoz",
    ]);

    expect(
      filterTalentBySegment(SAMPLE_ROWS, "ready", SAMPLE_READINESS).map(
        (r) => r.id,
      ),
    ).toEqual(["QW1iYXNzYWRvcjox"]);

    expect(
      filterTalentBySegment(
        SAMPLE_ROWS,
        "missing_compliance",
        SAMPLE_READINESS,
      ).map((r) => r.id),
    ).toEqual(["QW1iYXNzYWRvcjoy", "QW1iYXNzYWRvcjoz"]);

    expect(
      filterTalentBySegment(SAMPLE_ROWS, "in_college", SAMPLE_READINESS).map(
        (r) => r.id,
      ),
    ).toEqual(["QW1iYXNzYWRvcjox"]);
  });

  it("computes live segment counts and suppresses premature compliance zeros while loading", () => {
    const loadingCounts = computeTalentSegmentCounts(SAMPLE_ROWS, new Map(), {
      readinessLoaded: false,
      brandCertifiedOnly: false,
      hasTenant: true,
    });
    expect(loadingCounts.all).toBe(3);
    expect(loadingCounts.in_college).toBe(1);
    expect(loadingCounts.ready).toBeNull();
    expect(loadingCounts.missing_compliance).toBeNull();

    const loadedCounts = computeTalentSegmentCounts(
      SAMPLE_ROWS,
      SAMPLE_READINESS,
      {
        readinessLoaded: true,
        brandCertifiedOnly: false,
        hasTenant: true,
      },
    );
    expect(loadedCounts).toEqual({
      all: 3,
      ready: 1,
      missing_compliance: 2,
      brand_certified: 2,
      in_college: 1,
    });
  });

  it("defaults view by viewport width and respects @spark.talent.view localStorage", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });

    expect(getInitialTalentView(1280)).toBe("table");
    expect(getInitialTalentView(390)).toBe("cards");

    persistTalentView("cards");
    expect(store.get(TALENT_VIEW_STORAGE_KEY)).toBe("cards");
    expect(getInitialTalentView(1440)).toBe("cards");

    persistTalentView("table");
    expect(getInitialTalentView(390)).toBe("table");

    vi.unstubAllGlobals();
  });
});

describe("RFC-4180 CSV escaping & buildTalentCsv", () => {
  it("escapes commas, quotes, and newlines per RFC-4180", () => {
    expect(escapeCsvCell("plain")).toBe("plain");
    expect(escapeCsvCell("Austin, TX")).toBe('"Austin, TX"');
    expect(escapeCsvCell('Jane "JD" Doe')).toBe('"Jane ""JD"" Doe"');
    expect(escapeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    expect(escapeCsvCell(null)).toBe("");
  });

  it("serializes selected ambassadors with timezone, rating, gigs, compliance status, and missing items", () => {
    const trickyRow: TalentDirectoryRow = {
      ...SAMPLE_ROWS[1]!,
      name: 'Jordan "JB" Brooks',
    };
    const csv = buildTalentCsv(
      [SAMPLE_ROWS[0]!, trickyRow, SAMPLE_ROWS[2]!],
      SAMPLE_READINESS,
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(
      "Name,Email,Phone,Location,Timezone,Tier,Rating,Gigs,Compliance Status,Missing Items",
    );
    expect(lines[1]).toBe(
      'Maya Lin,maya@example.com,(512) 555-0199,"Austin, TX · Liquid Death",CT,CAPTAIN,4.9,18,Ready,',
    );
    expect(lines[2]).toBe(
      '"Jordan ""JB"" Brooks",jordan@example.com,(310) 555-0142,"Los Angeles, CA",PT,TOP,4.7,6,Missing Compliance,Independent Contractor Agreement (ICA); Wingspan payout setup / W-9; Brand readiness certification',
    );
    expect(lines[3]).toBe(
      '(212) 555-0188,,(212) 555-0188,"Brooklyn, NY · Torch",ET,NEW,,,Missing Compliance,Wingspan payout setup / W-9',
    );
  });
});

describe("TalentDirectoryTable & ComplianceReadinessBadges", () => {
  it("describes ready vs multi-flag missing compliance pills with full tooltip", () => {
    const ready = describeComplianceBadges(
      SAMPLE_READINESS.get("QW1iYXNzYWRvcjox")!,
    );
    expect(ready.badges).toEqual([
      { key: "ready", label: "READY", tone: "ready" },
    ]);

    const missing = describeComplianceBadges(
      SAMPLE_READINESS.get("QW1iYXNzYWRvcjoy")!,
    );
    expect(missing.badges.map((b) => b.label)).toEqual([
      "Missing ICA",
      "No Wingspan",
      "Cert needed",
    ]);
    expect(missing.tooltip).toContain(
      "Independent Contractor Agreement (ICA)",
    );
    expect(missing.tooltip).toContain("Wingspan payout setup / W-9");
    expect(missing.tooltip).toContain("Brand readiness certification");
  });

  it("renders checkboxes, READY & warning pills, timezone tags, Walk-up badge, ratings, gigs, college tag, and View action", () => {
    const html = renderToStaticMarkup(
      <TalentDirectoryTable
        rows={SAMPLE_ROWS}
        selectedIds={new Set(["QW1iYXNzYWRvcjox"])}
        readinessById={SAMPLE_READINESS}
        readinessLoading={false}
        onToggleSelect={vi.fn()}
        onToggleSelectAllVisible={vi.fn()}
        onOpenBa={vi.fn()}
      />,
    );

    // Checkboxes (select all + per row)
    expect(html).toContain('aria-label="Select all visible ambassadors"');
    expect(html).toContain('aria-label="Select Maya Lin"');
    expect(html).toContain('aria-label="Select Jordan Brooks"');

    // Compliance pills & full tooltip
    expect(html).toContain(">READY<");
    expect(html).toContain(">Missing ICA<");
    expect(html).toContain(">No Wingspan<");
    expect(html).toContain(">Cert needed<");
    expect(html).toContain("Independent Contractor Agreement (ICA)");

    // Timezone abbreviations
    expect(html).toContain(">CT<");
    expect(html).toContain(">PT<");
    expect(html).toContain(">ET<");

    // Ambassador identity, walk-up tag, rating, gigs, college, action
    expect(html).toContain("Maya Lin");
    expect(html).toContain("Walk-up");
    expect(html).toContain("4.9★");
    expect(html).toContain("4.7★");
    expect(html).toContain(">18<");
    expect(html).toContain("In college");
    expect(html).toContain(">View<");
  });

  it("renders subtle Checking… skeleton while readiness is loading", () => {
    const html = renderToStaticMarkup(
      <ComplianceReadinessBadges readiness={null} loading={true} />,
    );
    expect(html).toContain("Checking…");
  });
});

describe("TalentBulkActionsBar", () => {
  it("renders nothing when selection is empty", () => {
    const html = renderToStaticMarkup(
      <TalentBulkActionsBar
        selectedIds={new Set()}
        selectedRows={[]}
        readinessById={SAMPLE_READINESS}
        onClearSelection={vi.fn()}
      />,
    );
    expect(html).toBe("");
  });

  it("renders floating pill with selection count, Clear, Add to Talent Pool, Send Readiness Nudge, and Export CSV", () => {
    const html = renderToStaticMarkup(
      <TalentBulkActionsBar
        selectedIds={new Set(["QW1iYXNzYWRvcjox", "QW1iYXNzYWRvcjoy"])}
        selectedRows={SAMPLE_ROWS.slice(0, 2)}
        readinessById={SAMPLE_READINESS}
        onClearSelection={vi.fn()}
      />,
    );

    expect(html).toContain("spark-floating-bulk-bar");
    expect(html).toContain("spark-floating-bulk-pill");
    expect(html).toContain("2 selected");
    expect(html).toContain(">Clear<");
    expect(html).toContain("Add to Talent Pool");
    expect(html).toContain("Send Readiness Nudge");
    expect(html).toContain("Export CSV");
  });

  it("renders inline Talent Pool picker popover listing workspace pools", () => {
    const html = renderToStaticMarkup(
      <TalentBulkActionsBar
        selectedIds={new Set(["QW1iYXNzYWRvcjox", "QW1iYXNzYWRvcjoy"])}
        selectedRows={SAMPLE_ROWS.slice(0, 2)}
        readinessById={SAMPLE_READINESS}
        onClearSelection={vi.fn()}
        initialPoolPopoverOpen={true}
        poolsOverride={[
          { id: "pool-1", name: "Austin TABC Certified", memberCount: 12 },
          { id: "pool-2", name: "SoCal Beer Pros", memberCount: 1 },
        ]}
      />,
    );

    expect(html).toContain('role="menu"');
    expect(html).toContain("Add 2 to pool");
    expect(html).toContain("Austin TABC Certified");
    expect(html).toContain("12 BAs");
    expect(html).toContain("SoCal Beer Pros");
    expect(html).toContain("1 BA");
  });

  it("formats readiness nudge toast messages accurately for sent, already ready, zero-sent, and error outcomes", () => {
    expect(
      formatReadinessNudgeToast(
        { success: true, message: "", sentCount: 4, skippedCount: 2 },
        2,
      ),
    ).toEqual({
      message: "Sent readiness reminders to 4 ambassadors (2 already ready).",
      tone: "success",
    });

    expect(
      formatReadinessNudgeToast(
        { success: true, message: "", sentCount: 1, skippedCount: 3 },
        1,
      ),
    ).toEqual({
      message: "Sent readiness reminders to 1 ambassador (3 skipped).",
      tone: "success",
    });

    expect(
      formatReadinessNudgeToast({
        success: true,
        message: "All selected ambassadors are already ready.",
        sentCount: 0,
        skippedCount: 2,
      }),
    ).toEqual({
      message: "All selected ambassadors are already ready.",
      tone: "info",
    });

    expect(
      formatReadinessNudgeToast({
        success: false,
        message: "Admin access required.",
        sentCount: 0,
        skippedCount: 0,
      }),
    ).toEqual({
      message: "Admin access required.",
      tone: "error",
    });
  });
});

describe("talentReadinessClient", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_GRAPHQL_ENDPOINT", "https://api.example.test/graphql");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("fetches batched readiness with JWT Authorization header and degrades gracefully on error", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ambassadorsReadiness: [
            {
              ambassadorId: "QW1iYXNzYWRvcjox",
              ambassadorNumericId: 1,
              isComplianceReady: true,
              missingIca: false,
              missingWingspan: false,
              missingBrandCert: false,
              readinessMissing: [],
            },
          ],
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const okRes = await fetchAmbassadorsReadiness(
      ["QW1iYXNzYWRvcjox"],
      "VGVuYW50OjEwMQ==",
    );
    expect(okRes.failed).toBe(false);
    expect(okRes.byId.get("QW1iYXNzYWRvcjox")?.isComplianceReady).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "JWT test-jwt-token",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Network offline")),
    );
    const failedRes = await fetchAmbassadorsReadiness(["QW1iYXNzYWRvcjox"]);
    expect(failedRes.failed).toBe(true);
    expect(failedRes.byId.size).toBe(0);
  });

  it("posts sendBulkReadinessNudge and parses sentCount / skippedCount", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            sendBulkReadinessNudge: {
              success: true,
              message: "Sent readiness nudge to 4 ambassadors (2 skipped).",
              sentCount: 4,
              skippedCount: 2,
            },
          },
        }),
      }),
    );

    const res = await sendBulkReadinessNudge(
      ["QW1iYXNzYWRvcjox", "QW1iYXNzYWRvcjoy"],
      "VGVuYW50OjEwMQ==",
    );
    expect(res).toEqual({
      success: true,
      message: "Sent readiness nudge to 4 ambassadors (2 skipped).",
      sentCount: 4,
      skippedCount: 2,
    });
  });

  it("preserves SparkTalent layout guardrails and all existing modals/tabs", () => {
    const src = readFileSync(
      resolve(__dirname, "SparkTalent.tsx"),
      "utf8",
    );
    expect(src).toContain("w-full max-w-[1600px]");
    expect(src).toContain("SparkPageHeader");
    expect(src).toContain("InviteNewBAModal");
    expect(src).toContain("BAProfileModal");
    expect(src).toContain("TalentPoolsSection");
    expect(src).toContain("TalentDirectoryTable");
    expect(src).toContain("TalentBulkActionsBar");
    expect(src).toContain("Ready to Book");
    expect(src).toContain("Missing Compliance");
  });
});

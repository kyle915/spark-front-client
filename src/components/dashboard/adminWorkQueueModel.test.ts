import { describe, expect, it } from "vitest";
import {
  arrangeQueueStages,
  buildAdminWorkQueue,
  discardableVisibleItems,
  extractBrandOptions,
  failedQueueStages,
  filterQueueItems,
  formatQueueAge,
  groupProblemLabel,
  groupQueueItems,
  QUEUE_STAGES,
  queueScopeLabel,
  splitNotice,
  summarizeQueueStages,
  type AdminWorkQueueItem,
  type QueueStageKey,
} from "./adminWorkQueueModel";
import type { BoardAssignee, BoardShift } from "./todayAttention";
import type {
  OpsTriageBrandRow,
  OpsTriagePayload,
} from "./CrossTenantOpsTriageStrip";
import type { AttentionStripItem } from "./todayAttentionStripHelpers";

const NOW = new Date("2026-12-21T18:00:00Z");

const ba = (over: Partial<BoardAssignee> = {}): BoardAssignee => ({
  ambassadorUuid: "ba-1",
  name: "Dana R",
  status: "upcoming",
  clockInAt: null,
  clockOutAt: null,
  pendingApproval: false,
  ...over,
});

const shift = (over: Partial<BoardShift> = {}): BoardShift => ({
  eventUuid: "ev-1",
  eventName: "Whole Foods Austin",
  brandName: "Torch THC",
  store: "Whole Foods — Lamar",
  startTime: "14:00",
  endTime: "18:00",
  startInstant: "2026-12-21T16:00:00Z",
  assigned: [],
  ...over,
});

const triageBrand = (
  over: Partial<OpsTriageBrandRow> = {},
): OpsTriageBrandRow => ({
  id: "tenant-1",
  uuid: "uuid-torch",
  name: "Torch THC",
  logo: null,
  requestUrlName: null,
  tenantSlug: "keee-torch-thc",
  checkinCode: null,
  pendingApprovals: 0,
  overdueApprovals72h: 0,
  recapsNeedsReview: 0,
  overdueRecaps24h: 0,
  pendingWalkups: 0,
  pendingReceipts: 0,
  awaitingPayoutReceipts: 0,
  totalActionable: 0,
  urgencyScore: 0,
  ...over,
});

const triagePayload = (
  brands: OpsTriageBrandRow[],
  over: Partial<OpsTriagePayload["totals"]> = {},
): OpsTriagePayload => ({
  ok: true,
  brands,
  totals: {
    pendingApprovals: brands.reduce((s, b) => s + b.pendingApprovals, 0),
    overdueApprovals72h: brands.reduce((s, b) => s + b.overdueApprovals72h, 0),
    recapsNeedsReview: brands.reduce((s, b) => s + b.recapsNeedsReview, 0),
    overdueRecaps24h: brands.reduce((s, b) => s + b.overdueRecaps24h, 0),
    pendingWalkups: brands.reduce((s, b) => s + b.pendingWalkups, 0),
    pendingReceipts: brands.reduce((s, b) => s + b.pendingReceipts, 0),
    awaitingPayoutReceipts: brands.reduce(
      (s, b) => s + b.awaitingPayoutReceipts,
      0,
    ),
    totalActionable: brands.reduce((s, b) => s + b.totalActionable, 0),
    brandsWithWork: brands.length,
    ...over,
  },
});

const notice = (
  over: Partial<AttentionStripItem> = {},
): AttentionStripItem => ({
  bucket: "missing_recaps",
  title: "Missing recap — Total Wine",
  subtitle: "Houston, TX",
  severity: "medium",
  actionUrl: "/recaps/missing",
  actionLabel: "Open",
  refId: "recap-ref-1",
  ...over,
});

describe("formatQueueAge", () => {
  it("formats <1h, Xh, and Xd cleanly and returns null for invalid inputs", () => {
    expect(formatQueueAge(0)).toBe("<1h");
    expect(formatQueueAge(42 * 60_000)).toBe("<1h");
    expect(formatQueueAge(60 * 60_000)).toBe("1h");
    expect(formatQueueAge(23.9 * 3_600_000)).toBe("23h");
    expect(formatQueueAge(24 * 3_600_000)).toBe("1d");
    expect(formatQueueAge(97 * 3_600_000)).toBe("4d");
    expect(formatQueueAge(null)).toBeNull();
    expect(formatQueueAge(undefined)).toBeNull();
    expect(formatQueueAge(-1000)).toBeNull();
    expect(formatQueueAge(Number.NaN)).toBeNull();
  });
});

describe("buildAdminWorkQueue deduplication", () => {
  it("drops unstaffed notices matching live-board unbooked eventUuid or identical store title", () => {
    const items = buildAdminWorkQueue({
      today: [
        shift({
          eventUuid: "ev-abc-123",
          store: "Total Wine — Austin",
          assigned: [],
        }),
        shift({
          eventUuid: "ev-def-456",
          store: "Binny's Lakeview",
          assigned: [],
        }),
      ],
      yesterday: [],
      attentionNotices: [
        notice({
          bucket: "unstaffed",
          refId: "EV-ABC-123",
          title: "Unstaffed shift",
        }),
        notice({
          bucket: "unstaffed",
          refId: "other-ref",
          title: "binny's lakeview",
        }),
        notice({
          bucket: "unstaffed",
          refId: "ev-unique-999",
          title: "Specs Midtown",
        }),
      ],
      activeTenantUuid: "uuid-torch",
      activeBrandName: "Torch THC",
      now: NOW,
    });

    const unstaffed = items.filter((i) => i.type === "unbooked");
    expect(unstaffed.map((i) => i.source)).toEqual([
      "live_board",
      "live_board",
      "attention_notice",
    ]);
    expect(unstaffed[2].issue).toBe("Specs Midtown");
    expect(unstaffed[2].discardable).toBe(true);
    expect(unstaffed[2].ageMs).toBeNull();
    expect(unstaffed[2].ageLabel).toBeNull();
  });

  it("subtracts live-board walk-ups from the active brand ops-triage pendingWalkups only", () => {
    const items = buildAdminWorkQueue({
      today: [
        shift({
          eventUuid: "ev-w1",
          brandName: "Torch THC",
          assigned: [
            ba({
              ambassadorUuid: "ba-1",
              name: "Sam",
              pendingApproval: true,
              registeredAt: "2026-12-21T16:00:00Z",
            }),
            ba({
              ambassadorUuid: "ba-2",
              name: "Alex",
              pendingApproval: true,
              registeredAt: "2026-12-21T17:00:00Z",
            }),
          ],
        }),
      ],
      yesterday: [],
      opsTriage: triagePayload([
        triageBrand({
          uuid: "uuid-torch",
          name: "Torch THC",
          pendingWalkups: 2,
        }),
        triageBrand({
          uuid: "uuid-ld",
          name: "Liquid Death",
          pendingWalkups: 3,
        }),
      ]),
      activeTenantUuid: "uuid-torch",
      now: NOW,
    });

    const walkups = items.filter((i) => i.type === "walkup");
    expect(walkups).toHaveLength(3);
    expect(walkups.filter((i) => i.source === "live_board")).toHaveLength(2);
    expect(walkups.filter((i) => i.source === "ops_triage")).toHaveLength(1);
    expect(walkups.find((i) => i.source === "ops_triage")?.brandName).toBe(
      "Liquid Death",
    );
    expect(walkups.find((i) => i.source === "ops_triage")?.issue).toBe(
      "3 walk-ups waiting for approval",
    );
  });

  it("keeps remainder active-brand walk-up rollup when ops-triage count exceeds live-board count", () => {
    const items = buildAdminWorkQueue({
      today: [
        shift({
          eventUuid: "ev-w1",
          brandName: "Torch THC",
          assigned: [
            ba({ ambassadorUuid: "ba-1", name: "Sam", pendingApproval: true }),
          ],
        }),
      ],
      yesterday: [],
      opsTriage: triagePayload([
        triageBrand({
          uuid: "uuid-torch",
          name: "Torch THC",
          pendingWalkups: 4,
        }),
      ]),
      activeTenantUuid: "uuid-torch",
      now: NOW,
    });

    const opsWalkup = items.find(
      (i) => i.source === "ops_triage" && i.type === "walkup",
    );
    expect(opsWalkup?.issue).toBe("3 walk-ups waiting for approval");
  });

  it("suppresses stale_requests and unscheduled_requests when active brand has ops-triage pendingApprovals", () => {
    const suppressed = buildAdminWorkQueue({
      today: [],
      yesterday: [],
      staleRequests: 3,
      unscheduledRequests: 2,
      opsTriage: triagePayload([
        triageBrand({
          uuid: "uuid-torch",
          name: "Torch THC",
          pendingApprovals: 5,
        }),
      ]),
      activeTenantUuid: "uuid-torch",
      now: NOW,
    });
    expect(suppressed).toHaveLength(1);
    expect(suppressed[0].source).toBe("ops_triage");
    expect(suppressed[0].type).toBe("approval");

    const fallback = buildAdminWorkQueue({
      today: [],
      yesterday: [],
      staleRequests: 3,
      unscheduledRequests: 2,
      opsTriage: triagePayload([
        triageBrand({
          uuid: "uuid-ld",
          name: "Liquid Death",
          pendingApprovals: 4,
        }),
      ]),
      activeTenantUuid: "uuid-torch",
      activeBrandName: "Torch THC",
      now: NOW,
    });
    expect(fallback.some((i) => i.key === "live:stale-requests")).toBe(true);
    expect(fallback.some((i) => i.key === "live:unscheduled-requests")).toBe(
      true,
    );
  });

  it("attaches oldestPendingHours / ageLabel only to the matching oldestPendingKind", () => {
    const items = buildAdminWorkQueue({
      today: [],
      yesterday: [],
      opsTriage: triagePayload([
        triageBrand({
          uuid: "uuid-ld",
          name: "Liquid Death",
          pendingApprovals: 2,
          overdueApprovals72h: 1,
          recapsNeedsReview: 1,
          pendingReceipts: 3,
          awaitingPayoutReceipts: 1,
          oldestPendingKind: "approval",
          oldestPendingHours: 96,
          oldestPendingAgeLabel: "4d",
        }),
      ]),
      activeTenantUuid: "uuid-torch",
      now: NOW,
    });

    const approval = items.find((i) => i.type === "approval");
    const recap = items.find((i) => i.type === "recap_review");
    const receipt = items.find((i) => i.type === "receipt");
    const payout = items.find((i) => i.type === "payout");

    expect(approval?.ageLabel).toBe("4d");
    expect(approval?.ageMs).toBe(96 * 3_600_000);
    expect(recap?.ageLabel).toBeNull();
    expect(recap?.ageMs).toBeNull();
    expect(receipt?.ageLabel).toBeNull();
    expect(receipt?.ageMs).toBeNull();
    expect(payout?.ageLabel).toBeNull();
    expect(payout?.ageMs).toBeNull();
  });
});

describe("sorting, wording, filtering, and discardableVisibleItems", () => {
  it("sorts by urgency tier, then oldest real timestamp first, then null timestamps, then brand + key", () => {
    const items = buildAdminWorkQueue({
      today: [
        shift({
          eventUuid: "ev-ns-new",
          startInstant: "2026-12-21T17:00:00Z", // 1h ago
          assigned: [ba({ ambassadorUuid: "ba-n1", status: "no_show" })],
        }),
        shift({
          eventUuid: "ev-unbooked-future",
          startInstant: "2026-12-21T20:00:00Z", // future -> null age
          assigned: [],
        }),
        shift({
          eventUuid: "ev-unbooked-past",
          startInstant: "2026-12-21T14:00:00Z", // 4h ago
          assigned: [],
        }),
      ],
      yesterday: [
        shift({
          eventUuid: "ev-open-old",
          assigned: [
            ba({
              ambassadorUuid: "ba-o1",
              clockInAt: "2026-12-20T18:00:00Z", // 24h ago
              clockOutAt: null,
            }),
          ],
        }),
      ],
      attentionNotices: [
        notice({ bucket: "rebooks", refId: "rb-1", severity: "low", title: "Rebook Alpha" }),
        notice({ bucket: "receipt_checks", refId: "rc-1", severity: "high", title: "Flagged receipt" }),
        notice({ bucket: "missing_recaps", refId: "mr-1", severity: "medium", title: "Missing recap Beta" }),
      ],
      opsTriage: triagePayload([
        triageBrand({
          uuid: "uuid-ld",
          name: "Liquid Death",
          pendingReceipts: 2,
        }),
        triageBrand({
          uuid: "uuid-bd",
          name: "Brew Dr",
          pendingApprovals: 1,
          overdueApprovals72h: 1,
          oldestPendingKind: "approval",
          oldestPendingHours: 75,
        }),
      ]),
      activeTenantUuid: "uuid-torch",
      activeBrandName: "Torch THC",
      now: NOW,
    });

    // Tier 0: 75h approval -> 24h open_punch -> 1h no_show -> high notice (no timestamp)
    // Tier 1: 4h unbooked -> null timestamps sorted by brand + key ("live:..." < "notice:...")
    // Tier 2: low notice
    // Tier 3: receipt rollup
    expect(items.map((i) => i.key)).toEqual([
      "triage:uuid-bd:approval",
      "live:open:ev-open-old:ba-o1",
      "live:noshow:ev-ns-new:ba-n1",
      "notice:receipt_checks:rc-1",
      "live:unbooked:ev-unbooked-past",
      "live:unbooked:ev-unbooked-future",
      "notice:missing_recaps:mr-1",
      "notice:rebooks:rb-1",
      "triage:uuid-ld:receipt",
    ]);

    // Check-in / Check-out wording invariant across all rows
    for (const item of items) {
      expect(item.issue).not.toMatch(/\b(clock in|clocked in|on the clock)\b/i);
      expect(item.typeLabel).not.toMatch(/\b(clock in|clocked in|on the clock)\b/i);
    }
  });

  it("filters by brand and stage, counts work rather than rows, and isolates discardable visible items", () => {
    const items = buildAdminWorkQueue({
      today: [shift({ eventUuid: "ev-1", brandName: "Torch THC", assigned: [] })],
      yesterday: [],
      attentionNotices: [
        notice({ bucket: "missing_recaps", refId: "mr-1", title: "Recap 1" }),
        notice({ bucket: "receipt_checks", refId: "rc-1", title: "Receipt 1" }),
      ],
      opsTriage: triagePayload([
        triageBrand({ uuid: "uuid-ld", name: "Liquid Death", pendingReceipts: 2 }),
      ]),
      activeTenantUuid: "uuid-torch",
      activeBrandName: "Torch THC",
      now: NOW,
    });

    expect(extractBrandOptions(items).map((b) => [b.label, b.count])).toEqual([
      ["Liquid Death", 2],
      ["Torch THC", 3],
    ]);

    const torchVisible = filterQueueItems(items, {
      brandFilter: "id:uuid-torch",
      stage: "all",
    });
    expect(torchVisible).toHaveLength(3);
    expect(discardableVisibleItems(torchVisible).map((i) => i.key)).toEqual([
      "notice:missing_recaps:mr-1",
      "notice:receipt_checks:rc-1",
    ]);
    expect(
      filterQueueItems(items, { brandFilter: "all", stage: "receipts" }).map((i) => i.type),
    ).toEqual(["receipt_check", "receipt"]);

    const ldVisible = filterQueueItems(items, {
      brandFilter: "id:uuid-ld",
      stage: "all",
    });
    expect(discardableVisibleItems(ldVisible)).toHaveLength(0);
  });
});

describe("queue stages", () => {
  const base = {
    today: [],
    yesterday: [],
    activeTenantUuid: "uuid-torch",
    activeBrandName: "Torch THC",
    now: NOW,
  };

  it("keeps every stage in the row, says Clear at zero, and flags only what is past its limit", () => {
    const stages = summarizeQueueStages(
      buildAdminWorkQueue({
        ...base,
        opsTriage: triagePayload([
          triageBrand({ pendingApprovals: 4, overdueApprovals72h: 1, recapsNeedsReview: 3 }),
        ]),
      }),
    );
    expect(stages.map((s) => s.label)).toEqual([
      "Requests",
      "Staffing",
      "On shift",
      "Missing recaps",
      "Recap review",
      "Receipts",
      "Rebooks",
    ]);
    const by = new Map(stages.map((s) => [s.key, s]));
    expect(by.get("requests")).toMatchObject({ count: 4, overdue: true, line: "1 over 72 hours" });
    expect(by.get("recap_review")).toMatchObject({ count: 3, overdue: false, line: "To approve" });
    expect(by.get("rebooks")).toMatchObject({ count: 0, overdue: false, line: "Clear" });
  });

  it("puts every kind of work in exactly one stage", () => {
    const types = QUEUE_STAGES.flatMap((s) => s.types);
    expect(new Set(types).size).toBe(types.length);
  });

  it("counts everything the server knows about, not only the five notices it sends", () => {
    const items = buildAdminWorkQueue({
      ...base,
      attentionNotices: [notice({ refId: "mr-1" }), notice({ refId: "mr-2" })],
      noticeTotals: { missing_recaps: 9 },
    });
    expect(summarizeQueueStages(items).find((s) => s.key === "missing_recaps")?.count).toBe(9);
    expect(items.find((i) => i.key === "notice:missing_recaps:rest")?.issue).toBe(
      "7 more missing recaps",
    );
  });

  it("says a stage did not load instead of calling it clear", () => {
    const failed = failedQueueStages({ live: true, requests: false, notices: false, ops: false });
    const stages = summarizeQueueStages([], failed);
    expect(stages.filter((s) => s.count === null).map((s) => s.key)).toEqual([
      "staffing",
      "on_shift",
    ]);
    expect(stages.find((s) => s.key === "on_shift")?.line).toBe("Did not load");
    expect(stages.find((s) => s.key === "rebooks")?.line).toBe("Clear");
  });
});

describe("arrangeQueueStages", () => {
  const item = (type: AdminWorkQueueItem["type"]) => ({ type }) as AdminWorkQueueItem;
  const stage = (key: QueueStageKey, count: number | null, overdue = false) => ({
    key,
    label: key,
    count,
    overdue,
    line: "",
  });

  it("puts work past its limit first, then follows the most urgent item of each", () => {
    const { waiting, clear, notLoaded } = arrangeQueueStages(
      [
        stage("requests", 4),
        stage("staffing", 2),
        stage("on_shift", null),
        stage("missing_recaps", 1),
        stage("recap_review", 9, true),
        stage("receipts", 0),
        stage("rebooks", 0),
      ],
      [item("missing_recap"), item("approval"), item("unbooked"), item("recap_review")],
    );
    expect(waiting.map((s) => s.key)).toEqual([
      "recap_review",
      "missing_recaps",
      "requests",
      "staffing",
    ]);
    expect(clear.map((s) => s.key)).toEqual(["receipts", "rebooks"]);
    // Nothing is known about it, so it is never on the clear line.
    expect(notLoaded.map((s) => s.key)).toEqual(["on_shift"]);
  });

  it("keeps every stage in exactly one place", () => {
    const stages = summarizeQueueStages([], new Set<QueueStageKey>(["staffing"]));
    const { waiting, clear, notLoaded } = arrangeQueueStages(stages, []);
    expect([...waiting, ...clear, ...notLoaded]).toHaveLength(stages.length);
  });
});

describe("queueScopeLabel", () => {
  const ops = (returned: number, withWork: number) =>
    triagePayload(
      Array.from({ length: returned }, (_, i) => triageBrand({ uuid: `b-${i}` })),
      { brandsWithWork: withWork },
    );

  it("says which part covers every brand and which covers the open one", () => {
    expect(
      queueScopeLabel({ isAdmin: true, brandName: "Torch THC", opsTriage: ops(2, 2), opsFailed: false }),
    ).toBe(
      "Requests, walk-ups, recap review and rebate receipts: every brand. Everything else: Torch THC only.",
    );
    expect(
      queueScopeLabel({ isAdmin: true, brandName: "", opsTriage: ops(2, 2), opsFailed: false }),
    ).toBe("Every brand");
  });

  it("does not claim every brand when some were cut off or did not load", () => {
    expect(
      queueScopeLabel({ isAdmin: true, brandName: "", opsTriage: ops(3, 8), opsFailed: false }),
    ).toBe("The 3 most urgent of 8 brands with work");
    expect(
      queueScopeLabel({ isAdmin: true, brandName: "Torch THC", opsTriage: null, opsFailed: true }),
    ).toBe("Torch THC only. The other brands did not load.");
    expect(
      queueScopeLabel({ isAdmin: false, brandName: "Torch THC", opsTriage: null, opsFailed: false }),
    ).toBe("Torch THC only");
  });
});

describe("splitNotice", () => {
  it("reads store, date and person out of the server's receipt-check line", () => {
    expect(splitNotice("Duplicate photo", "Total Wine · Austin · Dec 3 · Dana R.")).toEqual({
      problem: "Duplicate photo",
      store: "Total Wine · Austin",
      person: "Dana R.",
      dateLabel: "Dec 3",
    });
  });

  it("moves the store out of the title for recap, staffing and rebook notices", () => {
    expect(splitNotice("Recap due · Binny's Lakeview", "Dec 18")).toMatchObject({
      problem: "Recap due",
      store: "Binny's Lakeview",
      dateLabel: "Dec 18",
    });
    expect(splitNotice("Unstaffed · Specs", "Dec 22 · 2:00 PM")).toMatchObject({
      problem: "No ambassador booked",
      store: "Specs",
      person: null,
      dateLabel: "Dec 22, 2:00 PM",
    });
  });

  it("keeps text it does not recognise", () => {
    expect(splitNotice("Odd receipt", "Total does not match the lines")).toEqual({
      problem: "Odd receipt",
      store: "Total does not match the lines",
      person: null,
      dateLabel: null,
    });
  });
});

describe("groupQueueItems", () => {
  const build = () =>
    buildAdminWorkQueue({
      today: [],
      yesterday: [],
      attentionNotices: [
        notice({ bucket: "receipt_checks", refId: "a", severity: "high", title: "Duplicate photo", subtitle: "Store A · Dec 1" }),
        notice({ bucket: "missing_recaps", refId: "m", title: "Recap due · Store B", subtitle: "Dec 2" }),
        notice({ bucket: "receipt_checks", refId: "b", title: "Duplicate photo", subtitle: "Store C · Dec 3" }),
      ],
      opsTriage: triagePayload([
        triageBrand({ uuid: "uuid-ld", name: "Liquid Death", pendingReceipts: 2 }),
      ]),
      activeTenantUuid: "uuid-torch",
      activeBrandName: "Torch THC",
      now: NOW,
    });

  it("folds repeats of one type and brand, keeps every item, and leaves rollups alone", () => {
    const items = build();
    const entries = groupQueueItems(items);
    expect(entries.map((e) => e.kind)).toEqual(["group", "item", "item"]);
    const group = entries[0];
    if (group.kind !== "group") throw new Error("expected a group");
    expect(group.items.map((i) => i.key)).toEqual([
      "notice:receipt_checks:a",
      "notice:receipt_checks:b",
    ]);
    expect(groupProblemLabel(group.items)).toBe("Duplicate photo");
    const flat = entries.flatMap((e) => (e.kind === "group" ? e.items : [e.item]));
    expect(flat).toHaveLength(items.length);
  });

  it("names each kind when a group mixes problems", () => {
    const [a, , b] = build();
    expect(groupProblemLabel([a, { ...b, problem: "Receipt math" }])).toBe(
      "Duplicate photo (1), Receipt math (1)",
    );
  });
});

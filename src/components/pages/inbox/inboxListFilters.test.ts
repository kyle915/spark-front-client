import { describe, expect, it } from "vitest";
import {
  countInboxQuickFilters,
  filterInboxByQuickFilter,
  formatInboxTimeRange,
  INBOX_PAGE_SIZE,
  inboxEndCursor,
  inboxHasMore,
  isInboxItemActionable,
  mergeInboxByUuid,
  resolveNextInboxActiveUuid,
} from "./inboxListFilters";

describe("inboxListFilters", () => {
  it("keeps page size at the server users/requests cap", () => {
    expect(INBOX_PAGE_SIZE).toBeLessThanOrEqual(100);
    expect(INBOX_PAGE_SIZE).toBeGreaterThan(0);
  });

  it("reads end cursor only when present", () => {
    expect(inboxEndCursor(null)).toBeNull();
    expect(inboxEndCursor({ hasNextPage: true, endCursor: "" })).toBeNull();
    expect(
      inboxEndCursor({ hasNextPage: true, endCursor: "abc" }),
    ).toBe("abc");
  });

  it("requires both hasNext and a cursor for Load more", () => {
    expect(inboxHasMore({ hasNextPage: true, endCursor: null })).toBe(false);
    expect(inboxHasMore({ hasNextPage: false, endCursor: "x" })).toBe(false);
    expect(inboxHasMore({ hasNextPage: true, endCursor: "x" })).toBe(true);
  });

  it("merges by uuid without duplicates", () => {
    const a = [{ uuid: "1" }, { uuid: "2" }];
    const b = [{ uuid: "2" }, { uuid: "3" }];
    expect(mergeInboxByUuid(a, b).map((r) => r.uuid)).toEqual(["1", "2", "3"]);
  });

  it("filters and counts All, Unread, and Needs Action quick-filter pills", () => {
    const rows = [
      { uuid: "u-sla", kind: "sla" as const, unread: true },
      { uuid: "u-pend-read", kind: "pending" as const, unread: false },
      { uuid: "u-dec-unread", kind: "declined" as const, unread: true },
      { uuid: "u-dec-read", kind: "declined" as const, unread: false },
    ];

    expect(isInboxItemActionable(rows[0])).toBe(true);
    expect(isInboxItemActionable(rows[1])).toBe(true);
    expect(isInboxItemActionable(rows[2])).toBe(false);

    expect(countInboxQuickFilters(rows)).toEqual({
      all: 4,
      unread: 2,
      needsAction: 2,
    });

    expect(filterInboxByQuickFilter(rows, "all").map((r) => r.uuid)).toEqual([
      "u-sla",
      "u-pend-read",
      "u-dec-unread",
      "u-dec-read",
    ]);
    expect(
      filterInboxByQuickFilter(rows, "unread").map((r) => r.uuid),
    ).toEqual(["u-sla", "u-dec-unread"]);
    expect(
      filterInboxByQuickFilter(rows, "needs_action").map((r) => r.uuid),
    ).toEqual(["u-sla", "u-pend-read"]);
  });

  it("auto-advances active item UUID cleanly after approve or dismiss", () => {
    const rows = [{ uuid: "a" }, { uuid: "b" }, { uuid: "c" }];

    // Removing the middle active item advances to the next item ("c").
    expect(resolveNextInboxActiveUuid(rows, new Set(["b"]), "b")).toBe("c");

    // Removing the last active item steps back to the new last item ("b").
    expect(resolveNextInboxActiveUuid(rows, new Set(["c"]), "c")).toBe("b");

    // Removing an unrelated item preserves the current active item ("b").
    expect(resolveNextInboxActiveUuid(rows, new Set(["a"]), "b")).toBe("b");

    // Removing the only remaining items clears active selection.
    expect(
      resolveNextInboxActiveUuid(rows, new Set(["a", "b", "c"]), "a"),
    ).toBeNull();
  });

  it("formats naive ISO and HH:MM time ranges cleanly", () => {
    expect(
      formatInboxTimeRange("2026-12-10T12:00:00", "2026-12-10T16:30:00"),
    ).toBe("12p–4:30p");
    expect(formatInboxTimeRange("09:00", "13:00")).toBe("9a–1p");
    expect(formatInboxTimeRange(null, null)).toBe("");
  });
});

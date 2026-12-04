import { afterEach, describe, expect, it } from "vitest";
import {
  JUMP_GROUP_ORDER,
  clearJumpRecents,
  clearWorkspaceJumpRecents,
  jumpGroupOf,
  loadJumpRecents,
  loadWorkspaceJumpRecents,
  rememberJumpRecent,
  rememberWorkspaceJumpRecent,
} from "./jumpRecents";

afterEach(() => {
  clearJumpRecents();
});

describe("jumpRecents", () => {
  it("persists last 8 and dedupes by id", () => {
    for (let i = 0; i < 10; i += 1) {
      rememberJumpRecent({
        id: `page-${i}`,
        label: `Page ${i}`,
        hint: "Pages",
        to: `/${i}`,
      });
    }
    rememberJumpRecent({
      id: "page-9",
      label: "Page 9 again",
      hint: "Pages",
      to: "/9",
    });
    const recents = loadJumpRecents();
    expect(recents).toHaveLength(8);
    expect(recents[0].id).toBe("page-9");
    expect(recents[0].label).toBe("Page 9 again");
  });

  it("groups Jump rows", () => {
    expect(jumpGroupOf("recent-dashboard")).toBe("recents");
    expect(jumpGroupOf("recap-abc")).toBe("recaps");
    expect(jumpGroupOf("crecap-xyz")).toBe("recaps");
    expect(jumpGroupOf("req-1")).toBe("requests");
    expect(jumpGroupOf("event-9")).toBe("events");
    expect(jumpGroupOf("store-7")).toBe("stores");
    expect(jumpGroupOf("client-3")).toBe("clients");
    expect(jumpGroupOf("ba-2")).toBe("people");
    expect(jumpGroupOf("dashboard")).toBe("pages");
    expect(JUMP_GROUP_ORDER[0]).toBe("recents");
    expect(JUMP_GROUP_ORDER).toContain("stores");
  });

  it("isolates up to 6 workspace-scoped visited stores, requests, and recaps per tenant", () => {
    for (let i = 0; i < 8; i += 1) {
      rememberWorkspaceJumpRecent("Tenant:A", {
        id: `store-s${i}`,
        label: `HEB #${100 + i}`,
        hint: "Store · TX",
        to: `/store/s${i}`,
      });
    }
    rememberWorkspaceJumpRecent("Tenant:B", {
      id: "req-u1",
      label: "REQ-925 · Whole Foods",
      hint: "Dec 4 · Approved",
      to: "/requests/view/u1",
    });

    const aRecents = loadWorkspaceJumpRecents("Tenant:A");
    const bRecents = loadWorkspaceJumpRecents("Tenant:B");
    expect(aRecents).toHaveLength(6);
    expect(aRecents[0]?.id).toBe("store-s7");
    expect(bRecents).toHaveLength(1);
    expect(bRecents[0]?.id).toBe("req-u1");

    clearWorkspaceJumpRecents("Tenant:A");
    expect(loadWorkspaceJumpRecents("Tenant:A")).toHaveLength(0);
    expect(loadWorkspaceJumpRecents("Tenant:B")).toHaveLength(1);
  });
});

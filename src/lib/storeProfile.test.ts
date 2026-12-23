import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isClientPortalHost } from "@/hooks/sparkRoleAccess";
import {
  activationLabel,
  dayLabel,
  isStoreKey,
  linksForLabels,
  monthKey,
  monthOfDate,
  percent,
  previousMonth,
  recapHref,
  storeHref,
  visitChartPoints,
  visitSeries,
  visitStatusLabel,
} from "./storeProfile";

describe("store links", () => {
  it("links only a key with the shape of a store key (request s<pk> or recap e<pk>)", () => {
    expect(storeHref("s42")).toBe("/store/s42");
    expect(storeHref(" s42 ")).toBe("/store/s42");
    expect(storeHref("e42")).toBe("/store/e42");
    expect(storeHref(" e42 ")).toBe("/store/e42");
    expect(isStoreKey("e42")).toBe(true);
    for (const bad of ["list:abc", "42", "s", "e", "x42", "s4/../x", "e4/../x", "", null, undefined]) {
      expect(storeHref(bad)).toBeNull();
      expect(isStoreKey(bad)).toBe(false);
    }
  });

  it("opens a recap by its kind", () => {
    expect(recapHref("custom", "u1")).toBe("/recap/view-custom/u1");
    expect(recapHref("legacy", "u1")).toBe("/recap/view/u1");
    expect(recapHref(null, "u1")).toBe("/recap/view-custom/u1");
  });

  it("links a chart row only when its name is one store", () => {
    const links = [
      { name: "Costco", storeKey: "s7" },
      { name: "Bad", storeKey: "list:1" },
    ];
    expect(linksForLabels(["costco ", "Kroger", "Costco", "Bad"], links)).toEqual([
      { name: "costco", href: "/store/s7" },
    ]);
    expect(linksForLabels([], links)).toEqual([]);
    expect(
      linksForLabels(["Trader Joe's"], [{ name: "TRADER JOES", storeKey: "s9" }]),
    ).toEqual([{ name: "Trader Joe's", href: "/store/s9" }]);
    // One spelling, two stores: a banner, so no link.
    expect(
      linksForLabels(
        ["Trader Joe's"],
        [
          { name: "Trader Joes", storeKey: "s8" },
          { name: "Trader Joe's", storeKey: "s9" },
        ],
      ),
    ).toEqual([]);
  });
});

describe("what the store page says", () => {
  it("never tells a client a recap is in review", () => {
    expect(visitStatusLabel("recap_in_review", true)).toBe("Recap in review");
    expect(visitStatusLabel("recap_in_review", false)).toBe("No approved recap");
    expect(visitStatusLabel("recap_approved", false)).toBe("Recap approved");
    expect(visitStatusLabel("upcoming", false)).toBe("Upcoming");
    expect(visitStatusLabel("no_approved_recap", true)).toBe("No approved recap");
  });

  it("formats days, types and rates", () => {
    expect(dayLabel("2026-10-05")).toBe("Oct 5, 2026");
    expect(dayLabel("2026-10-05T18:00:00")).toBe("Oct 5, 2026");
    expect(dayLabel("nope")).toBe("");
    expect(activationLabel("onprem")).toBe("On-Premise");
    expect(activationLabel("mystery")).toBe("");
    expect(percent(16.2)).toBe("16.2%");
    expect(percent(null)).toBe("—");
  });

  it("charts visits oldest first, and only with three or more figures", () => {
    const visits = [
      { date: "2026-10-07", consumers: 30 },
      { date: "2026-10-05", consumers: 10 },
      { date: "2026-10-06", consumers: null },
      { date: "2026-10-09", consumers: 20 },
    ];
    expect(visitSeries(visits)).toEqual({
      labels: ["Oct 5", "Oct 7", "Oct 9"],
      values: [10, 30, 20],
    });
    expect(visitSeries(visits.slice(0, 3))).toEqual({ labels: [], values: [] });
  });

  it("keeps a visit's blank conversion rate blank in the trend chart", () => {
    const rows = visitChartPoints([
      { date: "2026-10-09", status: "upcoming", consumers: null, unitsSold: null, conversion: null },
      { date: "2026-10-07", status: "approved", consumers: 40, unitsSold: 10, conversion: 25 },
      { date: "2026-10-05", status: "approved", consumers: null, unitsSold: 12, conversion: null },
    ]);
    expect(rows.map((r) => [r.sold, r.conversion])).toEqual([
      [12, null],
      [10, 25],
    ]);
  });
});

describe("months for the highlight", () => {
  it("names a month and the one before it", () => {
    expect(monthKey(new Date(2026, 10, 15))).toBe("2026-11");
    expect(previousMonth("2026-11")).toBe("2026-10");
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("soon")).toBe("");
    expect(monthOfDate("2026-10-31")).toBe("2026-10");
    expect(monthOfDate("")).toBe("");
  });
});

describe("client-portal and staff-only Store Profile guards", () => {
  it("recognizes client.igniteproductions.co as a strict client-only host", () => {
    expect(isClientPortalHost("client.igniteproductions.co")).toBe(true);
    expect(isClientPortalHost("CLIENT.IGNITEPRODUCTIONS.CO")).toBe(true);
    expect(isClientPortalHost("spark-new-client.web.app")).toBe(true);
    expect(isClientPortalHost("admin.igniteproductions.co")).toBe(false);
    expect(isClientPortalHost("localhost")).toBe(false);
    expect(isClientPortalHost(null)).toBe(false);
  });

  it("gates Staff only section on isAdmin && canToggleRole && !isClient and @skip(if: $isClient)", () => {
    const repoRoot = path.resolve(import.meta.dirname, "../..");
    const pageSrc = readFileSync(
      path.join(repoRoot, "src/components/pages/store/SparkStoreProfile.tsx"),
      "utf8",
    );
    const querySrc = readFileSync(
      path.join(repoRoot, "src/api/queries/StoreProfileQuery.ts"),
      "utf8",
    );
    expect(querySrc).toContain("staff @skip(if: $isClient)");
    expect(pageSrc).toContain(
      "const isStaff = isAdmin && canToggleRole && !isClient && store.staff != null;",
    );
    expect(pageSrc).toContain(
      "const canEditLogistics = isAdmin && canToggleRole && !isClient;",
    );
    expect(pageSrc).toContain("{canEditLogistics ? (");
    expect(pageSrc).toContain('title="Door & check-in notes"');
    expect(pageSrc).toContain("{isStaff && store.staff ? (");
    expect(pageSrc).not.toContain("const isStaff = store.staff != null;");
  });
});

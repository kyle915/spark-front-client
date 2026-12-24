import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import { sectionIdForHash } from "./programAnchors";
import {
  computeProgramWindow,
  parsePreset,
  periodFromKey,
  periodKey,
  periodOptions,
  stageRange,
} from "./programPeriod";
import { summaryCardTiles, summarySentence } from "./programSummary";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");
const NOW = new Date(2026, 10, 28, 15, 30);

describe("the page's dates", () => {
  it("covers exactly the days each choice names", () => {
    const span = (key: Parameters<typeof periodFromKey>[0]) => {
      const { startDate, endDate } = computeProgramWindow(periodFromKey(key), NOW);
      return [startDate, endDate];
    };
    expect(span("7d")).toEqual(["2026-11-22", "2026-11-28"]);
    expect(span("30d")).toEqual(["2026-10-30", "2026-11-28"]);
    expect(span("90d")).toEqual(["2026-08-31", "2026-11-28"]);
    expect(span("mtd")).toEqual(["2026-11-01", "2026-11-28"]);
    expect(span("qtd")).toEqual(["2026-10-01", "2026-11-28"]);
    expect(span("ytd")).toEqual(["2026-01-01", "2026-11-28"]);
    expect(span("last_month")).toEqual(["2026-10-01", "2026-10-31"]);
  });

  it("reads last month as the whole month before, across a new year too", () => {
    const { heading, startDate, endDate } = computeProgramWindow(
      periodFromKey("last_month"),
      new Date(2027, 0, 5),
    );
    expect([heading, startDate, endDate]).toEqual(["Last month", "2026-12-01", "2026-12-31"]);
    expect(computePriorDateWindow(startDate, endDate)).toMatchObject({
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      shortLabel: "Nov 2026",
      longLabel: "November 2026",
    });
  });

  it("offers last month and this year in both views, and keeps saved links working", () => {
    for (const staff of [true, false]) {
      const labels = Object.fromEntries(periodOptions(staff, "30d").map((o) => [o.key, o.label]));
      expect(labels).toMatchObject({ last_month: "Last month", ytd: "This year" });
      expect(parsePreset("last_month", staff)).toBe("last_month");
      expect(parsePreset("ytd", staff)).toBe("ytd");
    }
  });

  it("offers 7 days to staff only, even from a link", () => {
    expect(periodOptions(true, "30d").map((o) => o.key)).toContain("7d");
    expect(periodOptions(false, "30d").map((o) => o.key)).not.toContain("7d");
    expect(parsePreset("7d", true)).toBe("7d");
    expect(parsePreset("7d", false)).toBeNull();
  });

  it("names month to date when an old link asks for it", () => {
    expect(periodOptions(false, "mtd").find((o) => o.key === "mtd")?.label).toBe("Month to date");
    expect(periodOptions(false, "30d").some((o) => o.key === "mtd")).toBe(false);
  });

  it("round-trips every choice", () => {
    for (const { key } of periodOptions(true, "mtd")) {
      expect(periodKey(periodFromKey(key))).toBe(key);
    }
  });

  it("covers the whole last quarter and last year, across a new year too", () => {
    const dates = (key: "last_quarter" | "last_year", now: Date) => {
      const { startDate, endDate } = computeProgramWindow(periodFromKey(key), now);
      return [startDate, endDate];
    };
    expect(dates("last_quarter", new Date(2026, 11, 22))).toEqual(["2026-07-01", "2026-09-30"]);
    expect(dates("last_quarter", new Date(2027, 1, 3))).toEqual(["2026-10-01", "2026-12-31"]);
    expect(dates("last_year", new Date(2026, 11, 22))).toEqual(["2025-01-01", "2025-12-31"]);
    expect(periodOptions(false, "30d").map((o) => o.label)).toEqual(
      expect.arrayContaining(["Last quarter", "Last year"]),
    );
  });

  it("compares a whole quarter or year with the one before it", () => {
    expect(computePriorDateWindow("2026-07-01", "2026-09-30")).toMatchObject({
      startDate: "2026-04-01",
      endDate: "2026-06-30",
      longLabel: "April to June 2026",
    });
    expect(computePriorDateWindow("2026-01-01", "2026-03-31")).toMatchObject({
      startDate: "2025-10-01",
      endDate: "2025-12-31",
    });
    expect(computePriorDateWindow("2025-01-01", "2025-12-31")).toMatchObject({
      startDate: "2024-01-01",
      endDate: "2024-12-31",
      longLabel: "2024",
    });
    // Past a quarter the short label stops counting days.
    expect(computePriorDateWindow("2026-01-01", "2026-12-22")).toMatchObject({
      spanDays: 356,
      shortLabel: "prior period",
      longLabel: "the prior period",
    });
    expect(computePriorDateWindow("2026-11-23", "2026-12-22")?.shortLabel).toBe("prior 30d");
    // Three months that are not a calendar quarter keep the same-length rule.
    expect(computePriorDateWindow("2026-02-01", "2026-04-30")).toMatchObject({
      endDate: "2026-01-31",
      spanDays: 89,
    });
  });

  it("picks the chart range from the dates", () => {
    expect(stageRange(periodFromKey("7d"))).toBe("7d");
    expect(stageRange(periodFromKey("qtd"))).toBe("90d");
  });
});

describe("the summary sentence", () => {
  const s = { totalEvents: 1, stateCount: 2, totalSampled: 1200, sold: 0, sellingApplies: true };

  it("states only what was recorded", () => {
    expect(summarySentence(s)).toBe("1 event in 2 states, 1,200 consumers sampled.");
    expect(summarySentence({ ...s, totalEvents: 3, stateCount: 0, sold: 1 })).toBe(
      "3 events, 1,200 consumers sampled, 1 unit sold.",
    );
    expect(summarySentence({ ...s, sold: 40, sellingApplies: false })).not.toContain("sold");
    expect(summarySentence({ ...s, totalEvents: 0 })).toBe("No approved events in these dates yet.");
    // Over the tiles it does not say the largest figure twice.
    expect(summarySentence({ ...s, sold: 40 }, { aboveTheTiles: true })).toBe(
      "1 event in 2 states, 40 units sold.",
    );
    expect(summarySentence({ ...s, totalEvents: 0 }, { aboveTheTiles: true })).toBe(
      "No approved events in these dates yet.",
    );
  });

  it("leaves units sold off the card where nothing is sold", () => {
    const labels = (sellingApplies: boolean) =>
      summaryCardTiles({ ...s, sellingApplies }).map((t) => t.label);
    expect(labels(true)).toContain("Units sold");
    expect(labels(false)).not.toContain("Units sold");
  });
});

describe("links into the page", () => {
  it("keeps every old report link landing on a section", () => {
    expect(sectionIdForHash("#report-velocity")).toBe("report-velocity");
    expect(sectionIdForHash("#report")).toBe("report-velocity");
    expect(sectionIdForHash("#program-report")).toBe("report-velocity");
    expect(sectionIdForHash("#report-repeat")).toBe("report-cohorts");
    expect(sectionIdForHash("#report-shelf")).toBe("report-shelf");
    expect(sectionIdForHash("#report-products")).toBe("report-products");
    expect(sectionIdForHash("#performance")).toBe("performance");
    expect(sectionIdForHash("#staff-only")).toBe("staff-only");
    expect(sectionIdForHash("")).toBeNull();
    expect(sectionIdForHash("#anything-else")).toBeNull();
  });
});

describe("staff layout", () => {
  it("puts today's cards in one row after the queue, with no side rail left", () => {
    const today = read("StaffToday.tsx");
    const row = today.slice(today.indexOf('spark-dash-today"'));
    const at = ["<StartsTodayPanel", "<DemoCompletionCard", "<ClockSummaryCard", "<OnTheSheets"].map(
      (mark) => row.indexOf(mark),
    );
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);

    const css = read("../../../index.css");
    for (const gone of [".spark-twin", ".spark-dash-rail", ".spark-dash-rest"]) {
      expect(css).not.toContain(gone);
    }
  });

  it("shows five rows of the queue here and the longer list in the inbox", () => {
    const page = read("DashboardEvent.tsx");
    expect(page).toMatch(/<AdminWorkQueue[^>]*initialRows=\{5\}[^>]*collapsible/);
    expect(read("../inbox/StaffInbox.tsx")).toContain("<AdminWorkQueue />");
    expect(read("../../dashboard/AdminWorkQueue.tsx")).toContain("INBOX_ROWS = 15");
  });

  it("marks staff results as staff only and leaves them out of a presentation", () => {
    const staff = read("StaffResults.tsx");
    expect(staff).toContain("Clients do not see this section.");
    expect(staff).toContain('data-present-hide="true"');
    // Already in the full report, so not repeated here
    for (const repeated of [
      "FeedbackThemes",
      "CompetitorMentions",
      "ProductRegions",
      "OnShelfSummary",
      "TenantGeoHeatmap",
      "FieldEfficiencySection",
      "ProgramPerformanceStage",
      "PaceToGoalHero",
    ]) {
      expect(staff).not.toContain(repeated);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  formatPlanWindow,
  pipelineForViewer,
  planHealth,
  planNextSteps,
  planStatus,
  planWindowKind,
  shortPlanWindow,
} from "./planHealth";

describe("planHealth", () => {
  it("marks empty plans", () => {
    expect(planHealth({ planned: 0, approved: 0, staffed: 0, executed: 0, verified: 0 }).kind).toBe(
      "empty",
    );
  });

  it("flags staffing gaps", () => {
    expect(
      planHealth({ planned: 10, approved: 10, staffed: 2, executed: 0, verified: 0 })
        .kind,
    ).toBe("needs_staffing");
  });

  it("flags recap gaps when staffed", () => {
    expect(
      planHealth({ planned: 10, approved: 10, staffed: 9, executed: 2, verified: 1 })
        .kind,
    ).toBe("needs_recaps");
  });

  it("marks complete when verified covers planned", () => {
    expect(
      planHealth({ planned: 5, approved: 5, staffed: 5, executed: 5, verified: 5 })
        .kind,
    ).toBe("done");
  });
});

describe("planWindowKind", () => {
  const today = new Date("2026-09-16T12:00:00");

  it("classifies upcoming / active / past", () => {
    expect(planWindowKind("2026-10-01", "2026-10-31", today)).toBe("upcoming");
    expect(planWindowKind("2026-09-01", "2026-09-30", today)).toBe("active");
    expect(planWindowKind("2026-07-01", "2026-08-01", today)).toBe("past");
    expect(planWindowKind(null, null, today)).toBe("undated");
  });
});

describe("formatPlanWindow", () => {
  it("formats ranges", () => {
    expect(formatPlanWindow("2026-09-01", "2026-09-30")).toContain("→");
    expect(formatPlanWindow(null, null)).toBe("No dates set");
  });
});

describe("planStatus", () => {
  const today = new Date("2026-12-21T12:00:00");
  const at = (
    counts: [number, number, number, number, number],
    extra: Record<string, unknown> = {},
  ) => {
    const [planned, approved, staffed, executed, verified] = counts;
    const { recapsDue = 0, ...plan } = extra;
    return {
      startDate: "2026-12-01",
      endDate: "2027-01-31",
      pipeline: {
        planned,
        approved,
        staffed,
        executed,
        verified,
        recapsDue: recapsDue as number,
      },
      ...plan,
    };
  };
  const staff = { today };
  const client = { today, isClient: true };

  it("does not ask for recaps on a staffed plan that has not started", () => {
    const plan = at([20, 20, 20, 0, 0], {
      startDate: "2027-01-05",
      endDate: "2027-02-05",
    });
    expect(planStatus(plan, ["retail"], staff)).toMatchObject({
      label: "Ready",
      needsAction: false,
    });
  });

  it("names the most pressing job first and lists the rest", () => {
    const plan = at([24, 22, 18, 12, 10], {
      recapsDue: 3,
      outcomes: { pendingApprovalCount: 2 },
    });
    expect(planStatus(plan, ["retail"], staff)).toMatchObject({
      label: "3 recaps missing",
      needsAction: true,
    });
    expect(planNextSteps(plan, ["retail"], staff).map((s) => s.label)).toEqual([
      "3 recaps missing",
      "2 to approve",
      "4 to staff",
      "2 recaps to review",
    ]);
  });

  it("shows a client progress, never Ignite's own to-do list", () => {
    const plan = at([24, 24, 18, 12, 10], { recapsDue: 3 });
    const seen = {
      ...plan,
      pipeline: pipelineForViewer(plan.pipeline, true, ["retail"]),
    };
    expect(seen.pipeline.executed).toBe(10);
    expect(planNextSteps(seen, ["retail"], client)).toEqual([]);
    expect(planStatus(seen, ["retail"], client)).toMatchObject({
      label: "Recaps coming in",
      needsAction: false,
    });
  });

  it("only calls a finished plan complete when it reached its goal", () => {
    const over = { startDate: "2026-10-01", endDate: "2026-11-30" };
    expect(
      planStatus(at([16, 16, 16, 16, 16], { ...over, targetCount: 24 }), ["retail"], staff)
        .label,
    ).toBe("Ended 8 short of goal");
    expect(
      planStatus(at([16, 16, 16, 16, 16], { ...over, targetCount: 16 }), ["retail"], staff)
        .label,
    ).toBe("Complete");
  });

  it("gives a weekly pace while stops are still to be booked", () => {
    const [step] = planNextSteps(
      at([10, 10, 10, 0, 0], {
        startDate: "2026-12-20",
        endDate: "2027-01-31",
        targetCount: 24,
      }),
      ["retail"],
      staff,
    );
    expect(step).toMatchObject({
      key: "schedule",
      label: "14 left to schedule",
      detail: "About 3 a week to finish by Jan 31, 2027.",
      needsAction: false,
    });
  });
});

describe("shortPlanWindow", () => {
  it("adds the year only when it is not this one", () => {
    const today = new Date("2026-12-21T12:00:00");
    expect(shortPlanWindow("2026-12-01", "2027-01-31", today)).toBe(
      "Dec 1 – Jan 31, 2027",
    );
    expect(shortPlanWindow("2027-01-05", "2027-02-05", today)).toBe(
      "Jan 5 – Feb 5, 2027",
    );
    expect(shortPlanWindow(null, null, today)).toBe("No dates");
  });
});

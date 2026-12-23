import { describe, expect, it } from "vitest";
import { clientWaitLabel, completionSteps, type Reliability } from "./demoCompletion";

const base = { days: 30, clientWaitHours: 20, clientWaitDemos: 2 };

describe("completionSteps", () => {
  it("names what dropped off at each step", () => {
    const steps = completionSteps({ ...base, booked: 10, worked: 9, filed: 7, approved: 7 });
    expect(steps.map((s) => [s.count, s.lost])).toEqual([
      [10, null],
      [9, "1 demo with no check-in or recap"],
      [7, "2 demos still owe a recap"],
      [7, null],
    ]);
  });

  it("asks a person to act only on recaps more than a day late, and never on more than are owed", () => {
    const d = { ...base, booked: 10, worked: 9, filed: 6, approved: 6 };
    const filed = (recapsMissing: number) =>
      completionSteps(d, { recapsMissing } as Reliability).find((s) => s.key === "filed");
    expect(filed(0)).toMatchObject({
      lost: "3 demos still owe a recap, none past 24 hours",
      late: false,
    });
    expect(filed(1)).toMatchObject({
      lost: "3 demos still owe a recap, 1 past 24 hours",
      late: true,
    });
    expect(filed(8)?.lost).toBe("3 demos still owe a recap, all past 24 hours");
  });
});

describe("clientWaitLabel", () => {
  it("reads as a person would say it", () => {
    expect([null, 0.4, 1, 20.4, 48, 60].map(clientWaitLabel)).toEqual([
      null,
      "under an hour",
      "1 hour",
      "20 hours",
      "2 days",
      "2.5 days",
    ]);
  });
});

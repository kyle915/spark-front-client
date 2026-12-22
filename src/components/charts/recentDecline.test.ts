import { describe, expect, it } from "vitest";
import { recentDecline } from "./recentDecline";

const w = (consumers: number, recaps = 4) => ({ consumers, recaps });

describe("recentDecline", () => {
  it("flags a slowdown the overall total would hide", () => {
    expect(recentDecline([w(10), w(200), w(300), w(100, 2), w(150, 3)], null)).toEqual({
      pct: 50,
      recent: 250,
      before: 500,
      recentRecaps: 5,
      beforeRecaps: 8,
      fewerRecaps: true,
    });
  });

  it("leaves the week in progress out", () => {
    expect(recentDecline([w(200), w(200), w(200), w(200), w(5, 1)], 4)).toBeNull();
  });

  it("stays quiet on small numbers, small drops and short windows", () => {
    expect(recentDecline([w(40), w(40), w(5), w(5)], null)).toBeNull();
    expect(recentDecline([w(200, 1), w(200, 1), w(5), w(5)], null)).toBeNull();
    expect(recentDecline([w(200), w(200), w(190), w(170)], null)).toBeNull();
    expect(recentDecline([w(200), w(5), w(5)], null)).toBeNull();
  });
});

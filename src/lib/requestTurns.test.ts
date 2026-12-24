import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOST_AT_ONCE, personActed, takeTurn } from "./requestTurns";

const settle = () => vi.advanceTimersByTimeAsync(0);

describe("how many reads the page has open at once", () => {
  let open: Array<() => void> = [];
  let started: number[] = [];

  /** A read that starts when its turn comes and stays open until the test ends it. */
  const read = (id: number) =>
    void takeTurn().then((leave) => {
      started.push(id);
      open.push(leave);
    });

  beforeEach(() => {
    vi.useFakeTimers();
    open = [];
    started = [];
  });
  afterEach(async () => {
    for (let i = 0; i < 100 && open.length > 0; i += 1) {
      open.splice(0).forEach((leave) => leave());
      await settle();
    }
    vi.useRealTimers();
  });

  it("starts a page's worth together and keeps the rest in the order they were asked", async () => {
    for (let id = 0; id < MOST_AT_ONCE + 3; id += 1) read(id);
    await settle();
    expect(started).toEqual(Array.from({ length: MOST_AT_ONCE }, (_, id) => id));

    open[4]();
    await settle();
    expect(started.slice(MOST_AT_ONCE)).toEqual([MOST_AT_ONCE]);

    open[0]();
    open[1]();
    await settle();
    expect(started.slice(MOST_AT_ONCE)).toEqual([MOST_AT_ONCE, MOST_AT_ONCE + 1, MOST_AT_ONCE + 2]);
  });

  it("gives one place back however often a read says it is done", async () => {
    for (let id = 0; id < MOST_AT_ONCE + 2; id += 1) read(id);
    await settle();
    open[0]();
    open[0]();
    await settle();
    expect(started).toHaveLength(MOST_AT_ONCE + 1);
  });

  it("does not let reads that never end hold the page up for good", async () => {
    for (let id = 0; id < MOST_AT_ONCE + 1; id += 1) read(id);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(started).toHaveLength(MOST_AT_ONCE);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(started).toHaveLength(MOST_AT_ONCE + 1);
  });

  it("does not put what a person asks for behind the page they came from", async () => {
    for (let id = 0; id < MOST_AT_ONCE + 5; id += 1) read(id);
    await settle();
    expect(started).toHaveLength(MOST_AT_ONCE);

    personActed();
    read(100);
    await settle();
    // The five that waited are sent, so nobody who still needs one is left out.
    expect(started.slice(MOST_AT_ONCE)).toEqual([14, 15, 16, 17, 18, 100]);

    // The new page has a full set of places, and old reads give none back.
    for (let id = 101; id < 100 + MOST_AT_ONCE + 2; id += 1) read(id);
    await settle();
    expect(started.at(-1)).toBe(100 + MOST_AT_ONCE - 1);
    open[0]();
    open[1]();
    await settle();
    expect(started.at(-1)).toBe(100 + MOST_AT_ONCE - 1);
    open[MOST_AT_ONCE + 5]();
    await settle();
    expect(started.at(-1)).toBe(100 + MOST_AT_ONCE);
  });
});

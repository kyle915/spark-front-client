import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitUntilLoaded } from "./usePrintEverything";

type Mark = { closest: (selector: string) => unknown };

/** A page whose loading marks are whatever `marks` holds at that moment. */
const pageWith = (marks: () => Mark[]) =>
  ({ querySelectorAll: () => marks() }) as unknown as HTMLElement;
const loading: Mark = { closest: () => null };
const loadingButNotPrinted: Mark = {
  closest: (selector) => (selector.includes("print") ? {} : null),
};

describe("waiting for every section before the print window opens", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** When the wait ended, in ms, and how. */
  async function run(root: () => HTMLElement | null, giveUpAfterMs?: number) {
    const from = Date.now();
    let ended: { after: number; loaded: boolean } | null = null;
    void waitUntilLoaded(root, giveUpAfterMs).then((loaded) => {
      ended = { after: Date.now() - from, loaded };
    });
    await vi.advanceTimersByTimeAsync(60_000);
    return ended as { after: number; loaded: boolean } | null;
  }
  const since = (from: number) => Date.now() - from;

  it("waits through a short gap between two loads", async () => {
    const from = Date.now();
    // Loads until 1 s, looks done for half a second, then loads the next part.
    const busy = () => since(from) < 1000 || (since(from) > 1500 && since(from) < 4000);
    const ended = await run(() => pageWith(() => (busy() ? [loading] : [])));
    expect(ended?.loaded).toBe(true);
    expect(ended?.after).toBeGreaterThanOrEqual(4800);
  });

  it("waits for a page that is not there yet", async () => {
    const from = Date.now();
    const ended = await run(() => (since(from) < 3000 ? null : pageWith(() => [])));
    expect(ended?.loaded).toBe(true);
    expect(ended?.after).toBeGreaterThanOrEqual(3000);
  });

  it("does not wait for a part that is not printed", async () => {
    const ended = await run(() => pageWith(() => [loadingButNotPrinted]));
    expect(ended).toEqual({ after: 1000, loaded: true });
  });

  it("gives up at some point, and says so", async () => {
    const ended = await run(() => pageWith(() => [loading]), 10_000);
    expect(ended?.loaded).toBe(false);
    expect(ended?.after).toBeLessThan(11_000);
  });
});

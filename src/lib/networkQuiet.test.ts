import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackRequest, whenNetworkQuiet } from "./networkQuiet";

/** A request the test answers when it likes. */
function request() {
  let answer = () => {};
  let fail = () => {};
  const promise = new Promise<string>((resolve, reject) => {
    answer = () => resolve("answer");
    fail = () => reject(new Error("no answer"));
  });
  return { promise: trackRequest(promise), answer, fail };
}

describe("waiting for the page to finish its own reads", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("never runs in the first moment, when the page has not asked for anything yet", async () => {
    const run = vi.fn();
    whenNetworkQuiet(run);
    await vi.advanceTimersByTimeAsync(1_400);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("waits for every request, and for the ones that follow an answer", async () => {
    const run = vi.fn();
    const first = request();
    const second = request();
    whenNetworkQuiet(run);
    await vi.advanceTimersByTimeAsync(10_000);
    first.answer();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(run).not.toHaveBeenCalled();

    second.answer();
    await vi.advanceTimersByTimeAsync(600);
    const third = request();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(run).not.toHaveBeenCalled();

    third.answer();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("counts a request that failed as finished, and hands its error on", async () => {
    const run = vi.fn();
    const failing = request();
    const caught = failing.promise.catch((error: Error) => error.message);
    whenNetworkQuiet(run);
    failing.fail();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await caught).toBe("no answer");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not run once it is no longer wanted", async () => {
    const run = vi.fn();
    const stop = whenNetworkQuiet(run);
    await vi.advanceTimersByTimeAsync(1_000);
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { swallowViewTransitionAbort } from "./routeViewTransition";

describe("swallowViewTransitionAbort", () => {
  it("suppresses rejected ready, updateCallbackDone, and finished promises", async () => {
    const abortErr = () =>
      Object.assign(new Error("Transition was skipped. skipTransition() called"), {
        name: "AbortError",
      });

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      const ready = Promise.reject(abortErr());
      const updateCallbackDone = Promise.reject(abortErr());
      const finished = Promise.reject(abortErr());

      swallowViewTransitionAbort({ ready, updateCallbackDone, finished });

      await Promise.allSettled([ready, updateCallbackDone, finished]);
      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("safely handles null, undefined, and partial ViewTransition handles", () => {
    expect(() => swallowViewTransitionAbort(null)).not.toThrow();
    expect(() => swallowViewTransitionAbort(undefined)).not.toThrow();
    expect(() => swallowViewTransitionAbort({})).not.toThrow();
  });
});

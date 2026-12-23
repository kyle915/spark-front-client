import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout } from "./checkinHelpers";
import { withTimeout } from "./timedFetch";

describe("withTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("aborts a request that stalls, so it fails like a dead connection", async () => {
    const stalled = (_: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    const p = withTimeout(stalled, 1000)("https://x.test");
    const caught = p.catch((e: Error) => e.name);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await caught).toBe("AbortError");
  });

  it("passes a fast response straight through", async () => {
    const ok = { ok: true } as Response;
    const res = await withTimeout(async () => ok, 1000)("https://x.test");
    expect(res).toBe(ok);
  });

  /** An answer that starts and never ends. */
  const halfAnswer = async (_: string, init?: RequestInit) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"clo'));
          init?.signal?.addEventListener("abort", () =>
            controller.error(new DOMException("aborted", "AbortError")),
          );
        },
      }),
    );

  it("also covers the body, so an answer that stops half way is no answer", async () => {
    const p = withTimeout(halfAnswer, 1000)("https://x.test").then(
      () => "answered",
      (e: Error) => e.name,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toBe("AbortError");
  });

  it("covers the body of the page's own timed request too", async () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("fetch", halfAnswer);
    const p = fetchWithTimeout("https://x.test", {}, 1000).then(
      () => "answered",
      (e: Error) => e.name,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toBe("AbortError");
    vi.unstubAllGlobals();
  });

  it("hands on the status and the body as they came", async () => {
    const res = await withTimeout(
      async () => new Response('{"error":"past_day"}', { status: 409 }),
      1000,
    )("https://x.test");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "past_day" });
    const empty = await withTimeout(async () => new Response(null, { status: 204 }), 1000)("https://x.test");
    expect(empty.status).toBe(204);
  });
});

/**
 * public/checkin/sw.js — the recap preview's API answer is kept for offline
 * use, under the same "only a real answer" bar as the page shell.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type SwEvent = {
  request?: Request;
  data?: unknown;
  respondWith?: (p: Promise<Response>) => void;
  waitUntil?: (p: Promise<unknown>) => void;
};
type Handler = (event: SwEvent) => void;

function loadWorker(fetchImpl: (req: Request) => Promise<Response>) {
  const store = new Map<string, Map<string, Response>>();
  const cacheFor = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const map = store.get(name)!;
    return {
      put: async (req: Request | string, res: Response) => {
        map.set(typeof req === "string" ? req : req.url, res);
      },
      match: async (req: Request | string) =>
        map.get(typeof req === "string" ? req : req.url)?.clone(),
      keys: async () => [...map.keys()],
      delete: async (req: Request | string) =>
        map.delete(typeof req === "string" ? req : req.url),
      addAll: async () => {},
    };
  };
  const caches = {
    open: async (name: string) => cacheFor(name),
    match: async () => undefined,
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  };
  const handlers: Record<string, Handler> = {};
  const self = {
    location: { origin: "https://client.example.test" },
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn;
    },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  };
  const src = readFileSync(resolve(__dirname, "../../../../public/checkin/sw.js"), "utf8");
  new Function("self", "caches", "fetch", src)(self, caches, fetchImpl);
  const dispatch = async (url: string) => {
    let out: Promise<Response> | undefined;
    handlers.fetch({
      request: new Request(url),
      respondWith: (p) => {
        out = p;
      },
    });
    return out;
  };
  const postMessage = async (data: unknown) => {
    let pending: Promise<unknown> | undefined;
    handlers.message?.({
      data,
      waitUntil: (p) => {
        pending = p;
      },
    });
    if (pending) await pending;
  };
  return { dispatch, postMessage, store };
}

const API = "https://api.example.test/api/public/checkin/LD-1/preview?program=7";

// `type` is read-only on Response; the worker only accepts basic/cors answers.
const withType = (res: Response, type: ResponseType) => {
  Object.defineProperty(res, "type", { value: type });
  return res;
};

describe("check-in service worker: recap preview", () => {
  it("keeps a real JSON answer and serves it with no signal", async () => {
    const json = () =>
      withType(
        new Response(JSON.stringify({ template: { name: "Retail recap" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
        "cors",
      );
    const online = loadWorker(async () => json());
    const res = await online.dispatch(API);
    expect(res).toBeDefined();
    expect((await res!).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(online.store.get("spark-checkin-preview-v1")?.has(API)).toBe(true);
  });

  it("never keeps a captive-portal page or an error", async () => {
    const portal = loadWorker(async () =>
      withType(
        new Response("<html>Log in to Wi-Fi</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
        "cors",
      ),
    );
    await (await portal.dispatch(API))!;
    await new Promise((r) => setTimeout(r, 0));
    expect(portal.store.get("spark-checkin-preview-v1")?.has(API) ?? false).toBe(false);

    const error = loadWorker(async () =>
      withType(
        new Response(JSON.stringify({ error: "server" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        }),
        "cors",
      ),
    );
    await (await error.dispatch(API))!;
    await new Promise((r) => setTimeout(r, 0));
    expect(error.store.get("spark-checkin-preview-v1")?.has(API) ?? false).toBe(false);
  });

  it("leaves other API calls alone", async () => {
    const w = loadWorker(async () => new Response("{}"));
    expect(await w.dispatch("https://api.example.test/api/public/checkin/LD-1")).toBeUndefined();
    expect(await w.dispatch("https://api.example.test/api/public/checkin/LD-1/identify")).toBeUndefined();
  });

  it("handles Background Sync by waking open /checkin clients and precaches manifest + Latin fonts", async () => {
    const src = readFileSync(resolve(__dirname, "../../../../public/checkin/sw.js"), "utf8");
    expect(src).toContain("/checkin/manifest.webmanifest");
    expect(src).toContain("/fonts/V8mDoQDjQSkFtoMM3T6r8E7mPbF4C_k3HqU.woff2");

    const posted: Array<{ url: string; msg: unknown }> = [];
    const handlers: Record<string, (ev: unknown) => void> = {};
    const selfObj = {
      location: { origin: "https://client.example.test" },
      addEventListener: (type: string, fn: (ev: unknown) => void) => {
        handlers[type] = fn;
      },
      skipWaiting: () => Promise.resolve(),
      clients: {
        claim: () => Promise.resolve(),
        matchAll: async () => [
          {
            url: "https://client.example.test/checkin/LD-1",
            postMessage: (msg: unknown) => posted.push({ url: "/checkin/LD-1", msg }),
          },
          {
            url: "https://client.example.test/approvals",
            postMessage: (msg: unknown) => posted.push({ url: "/approvals", msg }),
          },
        ],
      },
    };
    const cachesStub = {
      open: async () => ({ put: async () => {}, match: async () => undefined, addAll: async () => {} }),
      match: async () => undefined,
      keys: async () => [],
      delete: async () => true,
    };
    new Function("self", "caches", "fetch", src)(selfObj, cachesStub, async () => new Response(""));

    let pending: Promise<unknown> | undefined;
    handlers.sync({
      tag: "spark-checkin-sync",
      waitUntil: (p: Promise<unknown>) => {
        pending = p;
      },
    });
    await pending;

    expect(posted).toEqual([
      {
        url: "/checkin/LD-1",
        msg: { type: "SPARK_CHECKIN_SYNC", tag: "spark-checkin-sync" },
      },
    ]);
  });

  it("prunes stale shell caches on activate while retaining active v5, preview, and training caches", async () => {
    const src = readFileSync(resolve(__dirname, "../../../../public/checkin/sw.js"), "utf8");
    const keys = [
      "spark-checkin-shell-v3",
      "spark-checkin-shell-v4",
      "spark-checkin-shell-v5",
      "spark-checkin-preview-v1",
      "spark-checkin-training-v1",
    ];
    const deleted: string[] = [];
    const handlers: Record<string, (ev: { waitUntil: (p: Promise<unknown>) => void }) => void> = {};
    const selfObj = {
      location: { origin: "https://client.example.test" },
      addEventListener: (
        type: string,
        fn: (ev: { waitUntil: (p: Promise<unknown>) => void }) => void,
      ) => {
        handlers[type] = fn;
      },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    };
    const cachesStub = {
      open: async () => ({ put: async () => {}, match: async () => undefined, addAll: async () => {} }),
      match: async () => undefined,
      keys: async () => keys,
      delete: async (k: string) => {
        deleted.push(k);
        return true;
      },
    };
    new Function("self", "caches", "fetch", src)(selfObj, cachesStub, async () => new Response(""));

    let pending: Promise<unknown> | undefined;
    handlers.activate({
      waitUntil: (p) => {
        pending = p;
      },
    });
    await pending;

    expect(deleted).toEqual(["spark-checkin-shell-v3", "spark-checkin-shell-v4"]);
  });

  it("pre-caches Ideal Tasting Table Setup photo via SPARK_CHECKIN_PRECACHE_MEDIA and serves it offline", async () => {
    const setupUrl =
      "https://storage.googleapis.com/spark-media/brand-kit/setup/42/ideal_setup_123.jpg";
    let online = true;
    const w = loadWorker(async () => {
      if (!online) throw new Error("network offline");
      return withType(
        new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
        "cors",
      );
    });

    await w.postMessage({
      type: "SPARK_CHECKIN_PRECACHE_MEDIA",
      urls: [setupUrl],
    });
    expect(w.store.get("spark-checkin-media-v1")?.has(setupUrl)).toBe(true);

    // Go offline and verify cached photo is still served cleanly.
    online = false;
    const cachedResp = await w.dispatch(setupUrl);
    expect(cachedResp).toBeDefined();
    const res = await cachedResp!;
    expect(res.ok).toBe(true);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
  });

  it("never caches captive-portal HTML or 500 errors in spark-checkin-media-v1", async () => {
    const setupUrl =
      "https://storage.googleapis.com/spark-media/brand-kit/setup/42/ideal_setup_999.jpg";
    const portal = loadWorker(async () =>
      withType(
        new Response("<html>Captive Wi-Fi Login</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
        "cors",
      ),
    );
    await portal.postMessage({
      type: "SPARK_CHECKIN_PRECACHE_MEDIA",
      urls: [setupUrl],
    });
    expect(portal.store.get("spark-checkin-media-v1")?.has(setupUrl) ?? false).toBe(
      false,
    );

    const errWorker = loadWorker(async () =>
      withType(
        new Response("internal error", {
          status: 500,
          headers: { "content-type": "text/plain" },
        }),
        "cors",
      ),
    );
    await (await errWorker.dispatch(setupUrl))!;
    await new Promise((r) => setTimeout(r, 0));
    expect(
      errWorker.store.get("spark-checkin-media-v1")?.has(setupUrl) ?? false,
    ).toBe(false);
  });
});

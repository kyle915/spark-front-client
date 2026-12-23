/* Spark check-in shell worker.
 *
 * Scoped to /checkin/ (registered from PublicFieldApp only). Caches the SPA
 * shell so a BA can Add to Home Screen and reopen the clock / recap form
 * with no bars. Does not claim admin or client-portal navigations.
 *
 * /checkin/<code>/preview (the read-only recap preview) is a /checkin
 * navigation, so it gets the same shell; its API answer is kept in
 * PREVIEW_CACHE so the preview reopens offline.
 */
const CACHE = "spark-checkin-shell-v5";
// Background Sync tag registered whenever check-in queues work offline.
const SYNC_TAG = "spark-checkin-sync";
// The read-only recap preview's answer (GET /api/public/checkin/<code>/preview),
// kept so a BA who opened the preview at home can reread it in a store with no
// signal. Separate from the shell so neither can evict the other.
const PREVIEW_CACHE = "spark-checkin-preview-v1";
// Public training hub API answers (GET /api/public/training/<code>), kept so
// a BA can reopen their brand guide offline inside a store.
const TRAINING_CACHE = "spark-checkin-training-v1";
// Prep Kit visual reference photos (e.g. Ideal Tasting Table Setup), pre-cached
// when a BA opens their check-in card so tap-to-zoom works in dead-zone basements.
const MEDIA_CACHE = "spark-checkin-media-v1";
const MEDIA_CACHE_LIMIT = 16;
// Hashed Vite chunks under /assets/* get their own FIFO-bounded cache so
// repeated deploys cannot accumulate stale bundles without bound on iOS Safari.
// The check-in page alone uses about 60, and a file dropped here is a screen
// that cannot open without signal.
const ASSETS_CACHE = "spark-checkin-assets-v1";
const ASSETS_CACHE_LIMIT = 150;
const KEEP = [CACHE, ASSETS_CACHE, PREVIEW_CACHE, TRAINING_CACHE, MEDIA_CACHE];
// A navigation that has not answered by now falls back to the cached shell.
// Network-first with no deadline meant one bar of signal held a reload on a
// blank white page for as long as the browser cared to wait — exactly when a
// BA is mid-recap. The network answer still refreshes the cache when it lands.
const NAV_TIMEOUT_MS = 4000;
const SHELL = [
  "/",
  "/index.html",
  "/checkin/manifest.webmanifest",
  "/fonts/fonts.css",
  "/fonts/V8mDoQDjQSkFtoMM3T6r8E7mPbF4C_k3HqU.woff2",
  "/fonts/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxDcwgknk-4.woff2",
  "/fonts/N0bU2SZBIuF2PU_0DXR1C9zfmQ.woff2",
  "/checkin/icon-192.png",
  "/checkin/icon-512.png",
  "/checkin/icon-512-maskable.png",
  "/legal/spark-logo.png",
  "/legal/ignite-square-orange.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

function isCheckinNav(request, url) {
  return request.mode === "navigate" && url.pathname.startsWith("/checkin");
}

/** Only a real copy of our own page is worth keeping as the offline shell —
 *  never a captive-portal login page or a gateway error. */
function cacheableShell(res) {
  return Boolean(res && res.ok && !res.redirected && res.type === "basic");
}

function checkinNavigation(request) {
  const network = fetch(request).then((res) => {
    if (cacheableShell(res)) {
      const copy = res.clone();
      void caches.open(CACHE).then((cache) => cache.put("/index.html", copy)).catch(() => {});
    }
    return res;
  });
  const cached = () => caches.match("/index.html").then((hit) => hit || caches.match("/"));
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled || !res) return false;
      settled = true;
      resolve(res);
      return true;
    };
    const timer = setTimeout(() => {
      void cached().then((hit) => {
        if (!finish(hit)) {
          // Nothing cached yet: keep waiting on the network.
        }
      });
    }, NAV_TIMEOUT_MS);
    network.then(
      (res) => {
        clearTimeout(timer);
        finish(res);
      },
      () => {
        clearTimeout(timer);
        void cached().then((hit) => {
          if (!finish(hit)) finish(Response.error());
        });
      },
    );
  });
}

/** The public recap-preview API. The API lives on its own host, so this is
 *  matched by path; only pages this worker controls (our /checkin/ pages)
 *  ever route a request through here. */
function isPreviewApi(request, url) {
  return (
    request.method === "GET" &&
    /^\/api\/public\/checkin\/[^/]+\/preview\/?$/.test(url.pathname)
  );
}

function isTrainingApi(request, url) {
  return (
    request.method === "GET" &&
    /^\/api\/public\/training\/[^/]+\/?$/.test(url.pathname)
  );
}

/** Same bar as the shell: only a real, successful JSON answer from the API is
 *  kept — never a captive portal page, a redirect, an error or an opaque
 *  response we can't read. */
function cacheablePreview(res) {
  if (!res || !res.ok || res.redirected) return false;
  if (res.type !== "basic" && res.type !== "cors") return false;
  const type = res.headers.get("content-type") || "";
  return type.includes("application/json");
}

function cachedJsonRequest(request, cacheName) {
  const network = fetch(request).then((res) => {
    if (cacheablePreview(res)) {
      const copy = res.clone();
      void caches.open(cacheName).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return res;
  });
  const cached = () => caches.open(cacheName).then((cache) => cache.match(request));
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (res) => {
      if (settled || !res) return false;
      settled = true;
      resolve(res);
      return true;
    };
    const timer = setTimeout(() => {
      void cached().then((hit) => finish(hit));
    }, NAV_TIMEOUT_MS);
    network.then(
      (res) => {
        clearTimeout(timer);
        finish(res);
      },
      (err) => {
        clearTimeout(timer);
        void cached().then((hit) => {
          if (!finish(hit) && !settled) {
            settled = true;
            reject(err);
          }
        });
      },
    );
  });
}

function isHashedAsset(url) {
  return url.origin === self.location.origin && url.pathname.startsWith("/assets/");
}

function isShellAsset(url) {
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname.startsWith("/legal/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/checkin/") ||
    url.pathname.startsWith("/training/")
  );
}

function isPrepMediaImage(request, url) {
  if (request.method !== "GET") return false;
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (/\/brand-kit\/setup\/[^?#]*\.(?:jpe?g|png|webp)$/i.test(url.pathname)) {
    return true;
  }
  if (request.destination === "image" && url.origin !== self.location.origin) {
    return /\.(?:jpe?g|png|webp|avif)$/i.test(url.pathname);
  }
  return false;
}

/** Only keep real images (or opaque cross-origin image responses from no-cors
 *  fallback) — never a captive-portal HTML login page or a 4xx/5xx error. */
function cacheableImage(res) {
  if (!res) return false;
  if (res.type === "opaque") return true;
  if (!res.ok || res.redirected) return false;
  const ct = (res.headers && res.headers.get("content-type")) || "";
  if (ct && !ct.toLowerCase().startsWith("image/")) return false;
  return true;
}

async function trimCache(cache, limit) {
  if (!cache || typeof cache.keys !== "function" || typeof cache.delete !== "function") {
    return;
  }
  try {
    const keys = await cache.keys();
    if (keys.length > limit) {
      const excess = keys.slice(0, keys.length - limit);
      await Promise.all(excess.map((k) => cache.delete(k)));
    }
  } catch {
    /* ignore cache trim errors */
  }
}

function trimMediaCache(cache) {
  return trimCache(cache, MEDIA_CACHE_LIMIT);
}

function cachedMediaRequest(request) {
  return caches.open(MEDIA_CACHE).then(async (cache) => {
    const hit = await cache.match(request);
    const refresh = fetch(request)
      .then((res) => {
        if (cacheableImage(res)) {
          const copy = res.clone();
          void cache
            .put(request, copy)
            .then(() => trimMediaCache(cache))
            .catch(() => {});
        }
        return res;
      })
      .catch(() => null);
    if (hit) {
      void refresh;
      return hit;
    }
    const net = await refresh;
    if (net) return net;
    return Response.error();
  });
}

async function precachePrepMedia(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const unique = [];
  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed, self.location.origin);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      const normalized = parsed.toString();
      if (!unique.includes(normalized)) unique.push(normalized);
    } catch {
      continue;
    }
    if (unique.length >= 6) break;
  }
  if (unique.length === 0) return;
  const cache = await caches.open(MEDIA_CACHE);
  for (const targetUrl of unique) {
    try {
      const existing = await cache.match(targetUrl);
      if (existing) continue;
      let res = null;
      let corsThrew = false;
      try {
        res = await fetch(
          new Request(targetUrl, { mode: "cors", credentials: "omit" }),
        );
      } catch {
        corsThrew = true;
      }
      if (corsThrew) {
        try {
          res = await fetch(
            new Request(targetUrl, { mode: "no-cors", credentials: "omit" }),
          );
        } catch {
          res = null;
        }
      }
      if (res && cacheableImage(res)) {
        await cache.put(targetUrl, res.clone());
      }
    } catch {
      /* fail open per media URL */
    }
  }
  await trimMediaCache(cache);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isCheckinNav(request, url)) {
    event.respondWith(checkinNavigation(request));
    return;
  }

  if (isPreviewApi(request, url)) {
    event.respondWith(cachedJsonRequest(request, PREVIEW_CACHE));
    return;
  }

  if (isTrainingApi(request, url)) {
    event.respondWith(cachedJsonRequest(request, TRAINING_CACHE));
    return;
  }

  if (isPrepMediaImage(request, url)) {
    event.respondWith(cachedMediaRequest(request));
    return;
  }

  if (isHashedAsset(url)) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) {
          void cache
            .put(request, res.clone())
            .then(() => trimCache(cache, ASSETS_CACHE_LIMIT))
            .catch(() => {});
        }
        return res;
      }),
    );
    return;
  }

  if (!isShellAsset(url)) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(request);
      if (hit) return hit;
      try {
        const res = await fetch(request);
        if (res.ok) void cache.put(request, res.clone());
        return res;
      } catch (err) {
        if (hit) return hit;
        throw err;
      }
    }),
  );
});

function notifyCheckinClientsToSync(tag) {
  if (!self.clients || typeof self.clients.matchAll !== "function") {
    return Promise.resolve();
  }
  return self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((clients) => {
      for (const client of clients) {
        try {
          const url = new URL(client.url);
          if (url.pathname.startsWith("/checkin")) {
            client.postMessage({
              type: "SPARK_CHECKIN_SYNC",
              tag: tag || SYNC_TAG,
            });
          }
        } catch {
          /* ignore malformed client URL */
        }
      }
    })
    .catch(() => {});
}

self.addEventListener("sync", (event) => {
  if (event.tag && event.tag !== SYNC_TAG) return;
  if (typeof event.waitUntil === "function") {
    event.waitUntil(notifyCheckinClientsToSync(event.tag || SYNC_TAG));
  }
});

self.addEventListener("message", (event) => {
  const data = event && event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "SKIP_WAITING" && typeof self.skipWaiting === "function") {
    void self.skipWaiting();
  } else if (data.type === "SPARK_CHECKIN_PING_SYNC") {
    const p = notifyCheckinClientsToSync(SYNC_TAG);
    if (typeof event.waitUntil === "function") event.waitUntil(p);
  } else if (data.type === "SPARK_CHECKIN_PRECACHE_MEDIA") {
    const p = precachePrepMedia(data.urls);
    if (typeof event.waitUntil === "function") event.waitUntil(p);
  }
});

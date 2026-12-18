import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type HeaderEntry = { key: string; value: string };
type HeaderRule = { source: string; headers: HeaderEntry[] };
type RewriteRule = {
  source: string;
  destination?: string;
  run?: { serviceId: string; region: string };
};
type RedirectRule = { source: string; destination: string; type: number };
type HostingTarget = {
  target: string;
  public: string;
  ignore?: string[];
  rewrites?: RewriteRule[];
  headers?: HeaderRule[];
  redirects?: RedirectRule[];
};

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function loadFirebaseJson(): { hosting: HostingTarget[] } {
  const raw = readFileSync(path.join(REPO_ROOT, "firebase.json"), "utf8");
  return JSON.parse(raw) as { hosting: HostingTarget[] };
}

function extractInlineScriptSha256s(html: string): string[] {
  const hashes: string[] = [];
  const scriptRegex = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const body = match[1];
    if (!body.trim()) continue;
    const digest = createHash("sha256").update(body, "utf8").digest("base64");
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

function parseCspDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const rawDirective of csp.split(";")) {
    const trimmed = rawDirective.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const name = parts[0]?.toLowerCase() ?? "";
    if (!name) continue;
    map.set(name, parts.slice(1));
  }
  return map;
}

function headerMapFor(rule: HeaderRule): Map<string, string> {
  return new Map(rule.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

describe("firebase.json R3 security headers, R4 split caching & R6b edge CDN", () => {
  it("preserves the spark redirect target intact with security headers", () => {
    const config = loadFirebaseJson();
    const spark = config.hosting.find((h) => h.target === "spark");
    expect(spark).toBeDefined();
    expect(spark?.public).toBe("hosting/spark-redirect");
    expect(spark?.ignore).toContain("**/*.map");
    const sparkGlobal = spark?.headers?.find((r) => r.source === "**");
    expect(sparkGlobal).toBeDefined();
    const sparkHeaders = headerMapFor(sparkGlobal!);
    expect(sparkHeaders.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains; preload",
    );
    expect(sparkHeaders.get("x-content-type-options")).toBe("nosniff");
    expect(sparkHeaders.get("x-frame-options")).toBe("DENY");
    expect(sparkHeaders.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(spark?.redirects).toEqual([
      {
        source: "/",
        destination: "https://client.igniteproductions.co/",
        type: 301,
      },
      {
        source: "/:path*",
        destination: "https://client.igniteproductions.co/:path",
        type: 301,
      },
    ]);
  });

  it("matches exact SHA-256 of index.html (and dist/index.html) inline scripts without unsafe-inline or wildcards", () => {
    const config = loadFirebaseJson();
    const indexHtml = readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
    const indexHashes = extractInlineScriptSha256s(indexHtml);
    expect(indexHashes).toHaveLength(1);

    const distPath = path.join(REPO_ROOT, "dist", "index.html");
    if (existsSync(distPath)) {
      const distHtml = readFileSync(distPath, "utf8");
      expect(extractInlineScriptSha256s(distHtml)).toEqual(indexHashes);
    }

    for (const targetName of ["admin", "client"] as const) {
      const target = config.hosting.find((h) => h.target === targetName);
      expect(target).toBeDefined();
      const globalRule = target?.headers?.find((r) => r.source === "**");
      expect(globalRule).toBeDefined();
      const csp = headerMapFor(globalRule!).get("content-security-policy") ?? "";
      const directives = parseCspDirectives(csp);
      const scriptSrc = directives.get("script-src") ?? [];

      expect(scriptSrc).not.toContain("'unsafe-inline'");
      expect(scriptSrc).not.toContain("*");
      for (const hash of indexHashes) {
        expect(scriptSrc).toContain(hash);
      }
    }
  });

  it("enforces required R3 security headers, BA walk-up Permissions-Policy, and allowlisted CSP on admin & client", () => {
    const config = loadFirebaseJson();

    for (const targetName of ["admin", "client"] as const) {
      const target = config.hosting.find((h) => h.target === targetName);
      expect(target).toBeDefined();
      const rules = target?.headers ?? [];
      const globalIdx = rules.findIndex((r) => r.source === "**");
      expect(globalIdx).toBeGreaterThanOrEqual(0);
      const headers = headerMapFor(rules[globalIdx]!);

      expect(headers.get("strict-transport-security")).toBe(
        "max-age=31536000; includeSubDomains; preload",
      );
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
      expect(headers.get("referrer-policy")).toBe(
        "strict-origin-when-cross-origin",
      );
      expect(headers.get("cross-origin-opener-policy")).toBe(
        "same-origin-allow-popups",
      );

      // BA walk-up check-in & clock routes MUST retain camera, microphone, geolocation
      const permissions = headers.get("permissions-policy") ?? "";
      expect(permissions).toContain("camera=(self)");
      expect(permissions).toContain("microphone=(self)");
      expect(permissions).toContain("geolocation=(self)");
      expect(permissions).not.toMatch(/\b(camera|microphone|geolocation)=\(\)/);

      const csp = headers.get("content-security-policy") ?? "";
      const directives = parseCspDirectives(csp);

      expect(directives.get("default-src")).toEqual(["'self'"]);
      expect(directives.get("script-src")).toEqual(
        expect.arrayContaining([
          "'self'",
          "'wasm-unsafe-eval'",
          "https://accounts.google.com",
          "https://maps.googleapis.com",
          "https://maps.gstatic.com",
        ]),
      );
      expect(directives.get("style-src")).toEqual(
        expect.arrayContaining([
          "'self'",
          "'unsafe-inline'",
          "https://accounts.google.com",
          "https://fonts.googleapis.com",
        ]),
      );
      expect(directives.get("font-src")).toEqual(
        expect.arrayContaining(["'self'", "data:", "https://fonts.gstatic.com"]),
      );
      expect(directives.get("img-src")).toEqual(
        expect.arrayContaining([
          "'self'",
          "data:",
          "blob:",
          "https:",
          "https://api.igniteproductions.co",
          "https://*.igniteproductions.co",
        ]),
      );
      expect(directives.get("connect-src")).toEqual(
        expect.arrayContaining([
          "'self'",
          "https://api.igniteproductions.co",
          "https://*.igniteproductions.co",
          "https://spark-api-new-490085168610.us-central1.run.app",
          "https://accounts.google.com",
          "https://maps.googleapis.com",
          "https://places.googleapis.com",
          "https://maps.gstatic.com",
          "https://storage.googleapis.com",
          "https://photon.komoot.io",
          "https://api.open-meteo.com",
        ]),
      );
      expect(directives.get("connect-src")).not.toContain("https://*.run.app");
      expect(directives.get("connect-src")).not.toContain("https://*.googleapis.com");
      expect(directives.get("worker-src")).toEqual(["'self'", "blob:"]);
      expect(directives.get("manifest-src")).toEqual(["'self'", "blob:"]);
      expect(directives.get("media-src")).toEqual(
        expect.arrayContaining([
          "'self'",
          "blob:",
          "data:",
          "https://storage.googleapis.com",
          "https://spark-api-new-490085168610.us-central1.run.app",
          "https://api.igniteproductions.co",
          "https://*.igniteproductions.co",
        ]),
      );
      expect(directives.get("media-src")).not.toContain("https://*.run.app");
      expect(directives.get("media-src")).not.toContain("https://*.googleapis.com");
      expect(directives.get("frame-src")).toEqual(
        expect.arrayContaining([
          "'self'",
          "blob:",
          "https://accounts.google.com",
          "https://storage.googleapis.com",
          "https://api.igniteproductions.co",
          "https://*.igniteproductions.co",
          "https://spark-api-new-490085168610.us-central1.run.app",
          "https://www.youtube-nocookie.com",
          "https://www.youtube.com",
          "https://player.vimeo.com",
          "https://drive.google.com",
        ]),
      );
      expect(directives.get("frame-src")).not.toContain("https://*.run.app");
      expect(directives.get("frame-src")).not.toContain("https://*.googleapis.com");
      expect(directives.get("frame-ancestors")).toEqual(["'self'"]);
      expect(directives.get("object-src")).toEqual(["'none'"]);
      expect(directives.get("base-uri")).toEqual(["'self'"]);
      expect(directives.get("form-action")).toEqual([
        "'self'",
        "https://accounts.google.com",
      ]);

      // Admin target must also opt out of indexing globally
      if (targetName === "admin") {
        expect(headers.get("x-robots-tag")).toBe("noindex, nofollow");
      }

      // Source maps must never be uploaded to Firebase Hosting
      expect(target?.ignore).toContain("**/*.map");

      // Tokenized public & magic routes must suppress Referer leaks and indexing
      const tokenizedRule = rules.find(
        (r) =>
          r.source ===
          "/@(magic|r|pitch|clock|approve|invoice|report|drop|rescue|jobs)/**",
      );
      expect(tokenizedRule).toBeDefined();
      const tokenizedHeaders = headerMapFor(tokenizedRule!);
      expect(tokenizedHeaders.get("referrer-policy")).toBe("no-referrer");
      expect(tokenizedHeaders.get("x-robots-tag")).toBe("noindex, nofollow");

      // /training/**/*.html CSP override must sit AFTER ** and isolate into a sandboxed origin
      const trainingHtmlIdx = rules.findIndex(
        (r) => r.source === "/training/**/*.html",
      );
      expect(trainingHtmlIdx).toBeGreaterThan(globalIdx);
      const trainingCsp =
        headerMapFor(rules[trainingHtmlIdx]!).get("content-security-policy") ?? "";
      const trainingDirectives = parseCspDirectives(trainingCsp);
      expect(trainingDirectives.get("sandbox")).toEqual(
        expect.arrayContaining([
          "allow-scripts",
          "allow-popups",
          "allow-downloads",
        ]),
      );
      expect(trainingDirectives.get("sandbox")).not.toContain(
        "allow-same-origin",
      );
      expect(trainingDirectives.get("script-src")).toEqual(
        expect.arrayContaining(["'self'", "'unsafe-inline'", "'unsafe-eval'", "blob:"]),
      );
    }
  });

  it("configures R4 split caching and clean SPA rewrites compatible with firebase-adminsdk Hosting IAM", () => {
    const config = loadFirebaseJson();

    for (const targetName of ["admin", "client"] as const) {
      const target = config.hosting.find((h) => h.target === targetName);
      expect(target).toBeDefined();

      // Rewrites must only contain ** -> /index.html (no Cloud Run rewrite requiring run.services.get)
      const rewrites = target?.rewrites ?? [];
      expect(rewrites).toEqual([
        {
          source: "**",
          destination: "/index.html",
        },
      ]);

      // R4 split caching
      const rules = target?.headers ?? [];
      expect(
        rules.find(
          (r) =>
            r.source ===
            "**/*.@(js|css|woff|woff2|ttf|otf|png|jpg|jpeg|gif|webp|svg|ico)",
        ),
      ).toBeUndefined();

      const headerValue = (source: string, key: string) =>
        rules
          .find((r) => r.source === source)
          ?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

      expect(headerValue("/assets/**", "cache-control")).toBe(
        "public, max-age=31536000, immutable",
      );
      expect(headerValue("/fonts/*.woff2", "cache-control")).toBe(
        "public, max-age=31536000, immutable",
      );

      for (const swrSource of [
        "/*.@(png|jpg|jpeg|gif|webp|svg|ico)",
        "/legal/**",
        "/fonts/fonts.css",
      ]) {
        expect(headerValue(swrSource, "cache-control")).toBe(
          "public, max-age=86400, stale-while-revalidate=604800",
        );
      }

      expect(
        headerValue(
          "/training/**/*.@(mp4|mov|m4v|webm|pdf|html|jpg|jpeg|png|webp)",
          "cache-control",
        ),
      ).toBe("public, max-age=604800");

      expect(headerValue("/checkin/sw.js", "cache-control")).toBe(
        "no-cache, no-store, must-revalidate",
      );
      expect(headerValue("/checkin/sw.js", "content-type")).toBe(
        "application/javascript",
      );
      expect(headerValue("/checkin/manifest.webmanifest", "cache-control")).toBe(
        "no-cache, no-store, must-revalidate",
      );
      expect(headerValue("/checkin/manifest.webmanifest", "content-type")).toBe(
        "application/manifest+json",
      );

      expect(
        headerValue("/.well-known/apple-app-site-association", "content-type"),
      ).toBe("application/json");
      expect(
        headerValue("/.well-known/apple-app-site-association", "cache-control"),
      ).toBe("no-cache, no-store, must-revalidate");

      expect(rules.find((r) => r.source === "/api/public/img/thumb")).toBeUndefined();
    }

    const clientRules =
      config.hosting.find((h) => h.target === "client")?.headers ?? [];
    expect(
      clientRules
        .find((r) => r.source === "/training/**")
        ?.headers.find((h) => h.key.toLowerCase() === "x-robots-tag")?.value,
    ).toBe("noindex, nofollow");
  });

  it("omits heic2any chunks from dist/assets when built (pure-WASM libheif-js only)", () => {
    const distAssetsDir = path.join(REPO_ROOT, "dist", "assets");
    if (!existsSync(distAssetsDir)) return;
    const files = readdirSync(distAssetsDir);
    const heic2anyChunks = files.filter((f) => /^heic2any.*\.js$/i.test(f));
    expect(heic2anyChunks).toEqual([]);
  });
});

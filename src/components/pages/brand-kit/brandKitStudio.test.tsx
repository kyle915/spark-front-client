import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  fetchBrandKitStudioStatus,
  generateIdealTastingSetup,
  generatePitchCoverBanner,
  generateSkuStudioPackshot,
  revertSkuStudioPackshot,
} from "./brandKitStudioClient";
import { fetchAdminAiTelemetry } from "@/components/settings/adminAiTelemetryClient";
import {
  parseStorePrepKit,
  storePrepKitHasContent,
} from "@/components/pages/checkin/storePrepKit";

describe("Brand Kit Visual Studio client & Training Hub integration", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    store.clear();
  });

  it("sends JWT auth header and parses studio status payload", async () => {
    localStorage.setItem("@token", "jwt-test-token");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          available: true,
          configured: true,
          dailyCapExceeded: false,
          model: "gpt-image-2.6-sunburst",
          idealSetupImageUrl: "https://cdn.example.com/setup.jpg",
          idealSetupNote: "Chilled display on matte charcoal cloth",
          reason: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const status = await fetchBrandKitStudioStatus("42");
    expect(status.available).toBe(true);
    expect(status.model).toBe("gpt-image-2.6-sunburst");
    expect(status.idealSetupImageUrl).toBe("https://cdn.example.com/setup.jpg");

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain("/api/brand-kit/studio/status?tenantId=42");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "JWT jwt-test-token",
    );
  });

  it("posts multipart FormData when uploading a phone photo for SKU studio packshot", async () => {
    localStorage.setItem("@token", "jwt-upload");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          productId: "7",
          productName: "Yuzu Ginger 12oz",
          blobName: "products/studio/42/sku_7.png",
          imageUrl: "https://cdn.example.com/products/studio/42/sku_7.png",
          model: "gpt-image-2.6-sunburst",
          estimatedCostUsd: 0.08,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const file = new File([new Uint8Array([1, 2, 3])], "can.jpg", {
      type: "image/jpeg",
    });
    const res = await generateSkuStudioPackshot({
      tenantId: "42",
      productId: "7",
      file,
      styleNotes: "Chilled beads",
    });
    expect(res.ok).toBe(true);
    expect(res.productName).toBe("Yuzu Ginger 12oz");

    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.body).toBeInstanceOf(FormData);
    const fd = init?.body as FormData;
    expect(fd.get("tenantId")).toBe("42");
    expect(fd.get("productId")).toBe("7");
    expect(fd.get("styleNotes")).toBe("Chilled beads");
    expect(fd.get("file")).toBeInstanceOf(File);
  });

  it("posts JSON for Ideal Tasting Table Setup and surfaces API error messages cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          error: "daily_cap_exceeded",
          message: "Spark's daily AI spend cap has been reached.",
        }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      generateIdealTastingSetup({ tenantId: "42", setupNotes: "Ice bucket" }),
    ).rejects.toThrow(/daily AI spend cap/i);
  });

  it("wires Visual Studio tab into BrandKitPage, BrandOnboardingWizard, and TrainingHub", () => {
    const brandKitSrc = readFileSync(
      resolve(__dirname, "./BrandKitPage.tsx"),
      "utf8",
    );
    expect(brandKitSrc).toContain("BrandKitStudioPanel");
    expect(brandKitSrc).toContain("Ideal Tasting Table Setup");
    expect(brandKitSrc).toContain("Visual Studio");

    const wizardSrc = readFileSync(
      resolve(__dirname, "../help/BrandOnboardingWizard.tsx"),
      "utf8",
    );
    expect(wizardSrc).toContain('to="/brand-kit?tab=studio"');

    const trainingSrc = readFileSync(
      resolve(__dirname, "../../../public/training/TrainingHub.tsx"),
      "utf8",
    );
    expect(trainingSrc).toContain("idealSetupImageUrl");
    expect(trainingSrc).toContain("Ideal Tasting Table Setup");

    const prepCardSrc = readFileSync(
      resolve(__dirname, "../checkin/StorePrepKitCard.tsx"),
      "utf8",
    );
    expect(prepCardSrc).toContain("checkin-ideal-setup-card");
    expect(prepCardSrc).toContain("checkin-ideal-setup-modal");

    const studioPanelSrc = readFileSync(
      resolve(__dirname, "./BrandKitStudioPanel.tsx"),
      "utf8",
    );
    expect(studioPanelSrc).toContain("studio-packshot-compare-slider");
    expect(studioPanelSrc).toContain("studio-batch-polish-panel");
    expect(studioPanelSrc).toContain("studio-pitch-cover-card");

    const pitchSrc = readFileSync(
      resolve(__dirname, "../../../public/pitch/PublicPitch.tsx"),
      "utf8",
    );
    expect(pitchSrc).toContain("public-pitch-hero-cover");

    const settingsSrc = readFileSync(
      resolve(__dirname, "../settings/SparkSettings.tsx"),
      "utf8",
    );
    expect(settingsSrc).toContain("AdminAiSpendCard");

    const sysHealthSrc = readFileSync(
      resolve(__dirname, "../system-health/SparkSystemHealth.tsx"),
      "utf8",
    );
    expect(sysHealthSrc).toContain("fetchAdminAiTelemetry");
  });

  it("supports SKU packshot revert, 16:9 Pitch Cover generation, Check-In ideal setup parsing, and 7d/30d Admin AI telemetry", async () => {
    localStorage.setItem("@token", "jwt-admin");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            productId: "7",
            productName: "Yuzu Ginger 12oz",
            blobName: "products/raw/original.jpg",
            imageUrl: "https://cdn.example.com/products/raw/original.jpg",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            blobName: "brand-kit/pitch-cover/42/cover.jpg",
            imageUrl: "https://cdn.example.com/brand-kit/pitch-cover/42/cover.jpg",
            note: "Editorial light limestone hero",
            model: "gpt-image-2.6-sunburst",
            skuCountReferenced: 3,
            estimatedCostUsd: 0.08,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            telemetry: {
              windowHours: 168,
              calls: 42,
              errors: 0,
              fallbacks: 1,
              flexCalls: 12,
              flexFallbacks: 0,
              flexSharePct: 28.6,
              inputTokens: 120000,
              cachedTokens: 45000,
              outputTokens: 32000,
              reasoningTokens: 0,
              cacheHitRatePct: 37.5,
              avgLatencyMs: 920,
              windowSpendUsd: 4.82,
              dailySpendUsd: 1.12,
              dailyCapUsd: 50,
              capExceeded: false,
              promptCacheRetention: "24h",
              storeDisabled: true,
              byFeature: [],
              byModel: [],
              byTenant: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const rev = await revertSkuStudioPackshot({
      tenantId: "42",
      productId: "7",
      previousBlobName: "products/raw/original.jpg",
    });
    expect(rev.ok).toBe(true);
    expect(rev.blobName).toBe("products/raw/original.jpg");

    const cover = await generatePitchCoverBanner({
      tenantId: "42",
      coverStyle: "Editorial light limestone studio",
    });
    expect(cover.ok).toBe(true);
    expect(cover.skuCountReferenced).toBe(3);

    const tel = await fetchAdminAiTelemetry(168);
    expect(tel.windowHours).toBe(168);
    expect(tel.windowSpendUsd).toBe(4.82);

    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      "/api/brand-kit/studio/sku-packshot/revert",
    );
    expect(String(fetchSpy.mock.calls[1][0])).toContain(
      "/api/brand-kit/studio/pitch-cover",
    );
    expect(String(fetchSpy.mock.calls[2][0])).toContain(
      "/api/admin/ai-telemetry?hours=168",
    );

    const parsedKit = parseStorePrepKit({
      idealSetupImageUrl: "https://cdn.example.com/setup.jpg",
      idealSetupNote: "Forward-facing chilled lineup",
    });
    expect(parsedKit?.idealSetupImageUrl).toBe("https://cdn.example.com/setup.jpg");
    expect(parsedKit?.idealSetupNote).toBe("Forward-facing chilled lineup");
    expect(storePrepKitHasContent(parsedKit)).toBe(true);
  });
});

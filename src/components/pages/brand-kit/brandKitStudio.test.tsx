import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  fetchBrandKitStudioStatus,
  generateIdealTastingSetup,
  generatePitchCoverBanner,
  generateRetailShelfConcept,
  generateSkuStudioPackshot,
  revertSkuStudioPackshot,
} from "./brandKitStudioClient";
import {
  buildBrandVisualPackFilename,
  buildBrandVisualPackZip,
  collectBrandVisualPackEntries,
  detectImageExtension,
} from "./brandVisualPackZip";
import { buildBuyerDeckPptxZip } from "@/public/pitch/buyerDeckPptx";
import type { PitchPayload } from "@/public/pitch/pitchDeckTypes";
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
    expect(studioPanelSrc).toContain("studio-shelf-concept-card");
    expect(studioPanelSrc).toContain("download-brand-visual-pack-btn");
    expect(brandKitSrc).toContain("brand-kit-visual-pack-btn");

    const pitchSrc = readFileSync(
      resolve(__dirname, "../../../public/pitch/PublicPitch.tsx"),
      "utf8",
    );
    expect(pitchSrc).toContain("public-pitch-hero-cover");
    expect(pitchSrc).toContain("public-pitch-deck-cover-hero");

    const topbarModalSrc = readFileSync(
      resolve(__dirname, "../../../layout/TopbarInfoModal.tsx"),
      "utf8",
    );
    expect(topbarModalSrc).toContain("whatsNewClientRecent");
    expect(topbarModalSrc).toContain("whats-new-load-archive-btn");

    const bellSrc = readFileSync(
      resolve(__dirname, "../../../layout/NotificationBell.tsx"),
      "utf8",
    );
    expect(bellSrc).toContain("NotificationBellPopover");

    const sidebarSrc = readFileSync(
      resolve(__dirname, "../../../layout/SparkSidebar.tsx"),
      "utf8",
    );
    expect(sidebarSrc).toContain('lazy(() => import("./TenantPicker"))');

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
              providers: {
                openaiConfigured: true,
                anthropicConfigured: true,
                proseProvider: "anthropic",
                askSparkProvider: "anthropic",
                failoverEnabled: true,
                anthropicModel: "claude-sonnet-5-5",
                openaiReasoningModel: "gpt-6.3-astra",
              },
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
    expect(tel.providers?.anthropicConfigured).toBe(true);
    expect(tel.providers?.askSparkProvider).toBe("anthropic");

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

  it("posts JSON for Retailer Shelf Concept and builds an organized Brand Visual Pack .zip", async () => {
    localStorage.setItem("@token", "jwt-shelf");
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(detectImageExtension(pngBytes)).toBe("png");
    expect(detectImageExtension(jpgBytes)).toBe("jpg");
    expect(detectImageExtension(webpBytes)).toBe("webp");
    expect(
      buildBrandVisualPackFilename(
        "Meadowlark Botanicals!",
        new Date(2026, 11, 9),
      ),
    ).toBe("Meadowlark_Botanicals_Visual_Pack_2026-12-09.zip");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            blobName: "brand-kit/shelf-concept/42/shelf.jpg",
            imageUrl: "https://cdn.example.com/brand-kit/shelf-concept/42/shelf.jpg",
            note: "Sprouts · Eye-level cold box",
            retailFormat: "Natural grocer chilled cold-box",
            model: "gpt-image-2.6-sunburst",
            skuCountReferenced: 2,
            estimatedCostUsd: 0.08,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const shelf = await generateRetailShelfConcept({
      tenantId: "42",
      retailFormat: "Natural grocer chilled cold-box",
      targetRetailer: "Sprouts",
      conceptNotes: "4 facings per flavor",
    });
    expect(shelf.ok).toBe(true);
    expect(shelf.skuCountReferenced).toBe(2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      "/api/brand-kit/studio/shelf-concept",
    );

    const entries = collectBrandVisualPackEntries({
      tenantName: "Meadowlark Botanicals",
      activeSkus: [
        { id: "1", name: "Yuzu Ginger 12oz", imageUrl: "https://cdn.example.com/sku1.png" },
        { id: "2", name: "No Photo SKU", imageUrl: null },
      ],
      idealSetupImageUrl: "https://cdn.example.com/setup.jpg",
      pitchCoverImageUrl: "https://cdn.example.com/cover.jpg",
      shelfConceptImageUrl: shelf.imageUrl,
    });
    expect(entries).toHaveLength(4);

    const pack = await buildBrandVisualPackZip(
      {
        tenantName: "Meadowlark Botanicals",
        activeSkus: [
          { id: "1", name: "Yuzu Ginger 12oz", imageUrl: "https://cdn.example.com/sku1.png" },
        ],
        idealSetupImageUrl: "https://cdn.example.com/setup.jpg",
        pitchCoverImageUrl: "https://cdn.example.com/cover.jpg",
        shelfConceptImageUrl: shelf.imageUrl,
      },
      {
        now: new Date("2026-12-09T18:00:00Z"),
        fetcher: async (input) => {
          const u = String(input);
          if (u.includes("sku1.png")) {
            return new Response(pngBytes, {
              status: 200,
              headers: { "Content-Type": "image/png" },
            });
          }
          if (u.includes("cover.jpg")) {
            return new Response("missing", { status: 404 });
          }
          return new Response(jpgBytes, {
            status: 200,
            headers: { "Content-Type": "image/jpeg" },
          });
        },
      },
    );

    expect(pack.includedCount).toBe(3);
    expect(pack.skippedCount).toBe(1);
    expect(pack.includedPaths).toEqual([
      "01_SKU_Packshots/Yuzu_Ginger_12oz.png",
      "02_Field_Merchandising/Ideal_Tasting_Table_Setup.jpg",
      "03_Buyer_Pitch_Assets/Retailer_Shelf_Placement_Concept_16x9.jpg",
    ]);
    const readme = await pack.zip.file("README.txt")?.async("string");
    expect(readme).toContain("Meadowlark Botanicals — Spark Brand Visual Pack");
    expect(readme).toContain("01_SKU_Packshots/Yuzu_Ginger_12oz.png");
    expect(readme).toContain("Buyer Proof Pack Cover (16:9) (HTTP 404)");
  });

  it("embeds the 16:9 Buyer Pitch Cover into exported PowerPoint (.pptx) Slide 1", async () => {
    const jpgBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
      0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0xff, 0xd9,
    ]);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(jpgBytes, {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      }),
    );

    const payload: PitchPayload = {
      title: "Meadowlark Q4 Retail Buyer Pitch",
      brandName: "Meadowlark Botanicals",
      retailerFilter: "Greenway Market",
      marketFilter: "TX",
      periodStart: "2026-09-01",
      periodEnd: "2026-12-01",
      sellStory: "Strong velocity across specialty grocery cold boxes.",
      brand: {
        name: "Meadowlark Botanicals",
        primary: "#2B4C08",
        pitchCoverImageUrl: "https://cdn.example.com/brand-kit/pitch-cover/42/cover.jpg",
        pitchCoverNote: "Editorial limestone lineup",
      },
      kpis: {
        totalVisits: 18,
        storesActivated: 9,
        totalSamplesDistributed: 2400,
        repObservedUnits: 620,
      },
      photos: [],
    };

    const { zip } = await buildBuyerDeckPptxZip(payload, { fetchPhotos: true });
    const slide1Xml = await zip.file("ppt/slides/slide1.xml")?.async("string");
    const slide1Rels = await zip
      .file("ppt/slides/_rels/slide1.xml.rels")
      ?.async("string");
    expect(slide1Xml).toContain('name="CoverHeroBanner"');
    expect(slide1Xml).toContain("Editorial limestone lineup");
    expect(slide1Rels).toContain("../media/image1.jpeg");
    expect(zip.file("ppt/media/image1.jpeg")).not.toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  fetchBrandKitStudioStatus,
  generateIdealTastingSetup,
  generateSkuStudioPackshot,
} from "./brandKitStudioClient";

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
          model: "gemini-nano-banana-2.1",
          idealSetupImageUrl: "https://cdn.example.com/setup.jpg",
          idealSetupNote: "Chilled display on matte charcoal cloth",
          reason: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const status = await fetchBrandKitStudioStatus("42");
    expect(status.available).toBe(true);
    expect(status.model).toBe("gemini-nano-banana-2.1");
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
          model: "gemini-nano-banana-2.1",
          estimatedCostUsd: 0.04,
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
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildCardFilename,
  cardDimensionsFor,
  copyOrDownloadBrandedCard,
  renderBrandedCardCanvas,
  renderBrandedCardPng,
  type BrandedCardSpec,
} from "./copyBrandedCard";
import { CopyBrandedCardButton } from "./CopyBrandedCardButton";
import { PhotoLightbox } from "./PhotoLightbox";

function createMockCanvasEnvironment(opts?: {
  throwSecurityErrorOnFirstToBlob?: boolean;
}) {
  let toBlobCalls = 0;
  const createdCanvases: Array<{
    width: number;
    height: number;
    ops: string[];
    texts: string[];
    fillStyles: string[];
    drawCalls: Array<{ x: number; y: number; w: number; h: number; prevFillStyle: string }>;
    maxWidths: Array<{ text: string; maxWidth: number | undefined }>;
  }> = [];

  const createCanvas = (w: number, h: number): HTMLCanvasElement => {
    const ops: string[] = [];
    const texts: string[] = [];
    const fillStyles: string[] = [];
    const drawCalls: Array<{ x: number; y: number; w: number; h: number; prevFillStyle: string }> = [];
    const maxWidths: Array<{ text: string; maxWidth: number | undefined }> = [];
    let lastFillStyle = "";
    const ctx = {
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      font: "",
      textBaseline: "alphabetic",
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      scale: (sx: number, sy: number) => ops.push(`scale:${sx},${sy}`),
      fillRect: () => ops.push("fillRect"),
      beginPath: () => ops.push("beginPath"),
      moveTo: () => ops.push("moveTo"),
      lineTo: () => ops.push("lineTo"),
      quadraticCurveTo: () => ops.push("quadraticCurveTo"),
      closePath: () => ops.push("closePath"),
      fill: () => {
        ops.push("fill");
        lastFillStyle = String(ctx.fillStyle);
        fillStyles.push(lastFillStyle);
      },
      stroke: () => ops.push("stroke"),
      clip: () => ops.push("clip"),
      fillText: (text: string, _x?: number, _y?: number, maxWidth?: number) => {
        ops.push("fillText");
        texts.push(text);
        maxWidths.push({ text, maxWidth });
      },
      measureText: (text: string) => ({ width: text.length * 8 }),
      drawImage: (_img: unknown, x = 0, y = 0, dw = 0, dh = 0) => {
        ops.push("drawImage");
        drawCalls.push({ x, y, w: dw, h: dh, prevFillStyle: lastFillStyle });
      },
    } as unknown as CanvasRenderingContext2D;

    const record = { width: w, height: h, ops, texts, fillStyles, drawCalls, maxWidths };
    createdCanvases.push(record);

    const canvas = {
      get width() {
        return record.width;
      },
      set width(val: number) {
        record.width = val;
      },
      get height() {
        return record.height;
      },
      set height(val: number) {
        record.height = val;
      },
      getContext: (type: string) => (type === "2d" ? ctx : null),
      toBlob: (cb: BlobCallback, mime?: string) => {
        toBlobCalls += 1;
        if (opts?.throwSecurityErrorOnFirstToBlob && toBlobCalls === 1) {
          throw Object.assign(new Error("Tainted canvases may not be exported."), {
            name: "SecurityError",
          });
        }
        cb(new Blob(["mock-png"], { type: mime || "image/png" }));
      },
    };
    return canvas as unknown as HTMLCanvasElement;
  };

  return { createCanvas, createdCanvases, getToBlobCalls: () => toBlobCalls };
}

const ALL_SPECS: BrandedCardSpec[] = [
  {
    kind: "kpi-snapshot",
    brandName: "Liquid Death",
    periodLabel: "Last 30 days",
    comparisonLabel: "vs prior 30 days",
    tiles: [
      { label: "Events run", value: "42", delta: "+18%", direction: "up", sublabel: "35 prior" },
      { label: "Consumers sampled", value: "3,410", delta: "+22%", direction: "up" },
      { label: "Units sold", value: "1,180", delta: "+14%", direction: "up" },
      { label: "Conversion", value: "34.6%", delta: "+2.4pp", direction: "up" },
      { label: "Purchase intent", value: "78%", sublabel: "412 asked" },
    ],
  },
  {
    kind: "weekly-summary",
    brandName: "Brew Dr.",
    weekLabel: "Nov 18 – Nov 24",
    headline: "Strong weekend velocity across Florida Sprouts doors.",
    bullets: [
      "42 activations delivered 3,410 samples with 34.6% sample-to-sale conversion.",
      "Shoppers highlighted crisp ginger notes and 2-for-$5 promo pricing.",
    ],
  },
  {
    kind: "store-profile",
    brandName: "Torch Hemp",
    storeName: "Whole Foods Market — Lamar",
    location: "Austin, TX",
    latestDemo: "Nov 23",
    summary: "Consistent weekend endcap traffic near beverage cooler #4.",
    metrics: [
      { label: "Visits", value: "12", note: "2 upcoming" },
      { label: "Consumers sampled", value: "980", note: "82 per recap" },
      { label: "Units sold", value: "340", note: "28 per recap" },
      { label: "Conversion", value: "34.7%", note: "12 approved recaps" },
    ],
  },
  {
    kind: "field-photo",
    brandName: "Neutonic",
    photoUrl: "https://storage.googleapis.com/sparkio-production/recaps/2026/endcap.jpg",
    title: "Erewhon Venice — Front Endcap",
    subtitle: "Nov 22, 2026",
    caption: "Table & chilled display",
    badge: "Best photo",
  },
];

describe("R13 copyBrandedCard 2× compositor & clipboard pipeline", () => {
  it("renders all 4 card templates at 2× DPR with wordmark fallback when external images fail", async () => {
    for (const spec of ALL_SPECS) {
      const env = createMockCanvasEnvironment();
      const expected = cardDimensionsFor(spec);
      const loadImage = vi.fn(async () => null);

      const canvas = await renderBrandedCardCanvas(spec, {
        dpr: 2,
        createCanvas: env.createCanvas,
        loadImage,
        waitForFonts: async () => undefined,
      });

      expect(canvas.width).toBe(expected.width * 2);
      expect(canvas.height).toBe(expected.height * 2);
      expect(env.createdCanvases[0].ops).toContain("scale:2,2");
      expect(env.createdCanvases[0].texts).toContain("×");
      expect(env.createdCanvases[0].texts).toContain("SPARK");
      if (spec.kind === "kpi-snapshot") {
        const valueDraw = env.createdCanvases[0].maxWidths.find(
          (entry) => entry.text === "3,410",
        );
        expect(valueDraw?.maxWidth).toBeGreaterThan(0);
      }
    }
  });

  it("renders the black-on-transparent Spark wordmark on a light surface pill (never black-on-black)", async () => {
    for (const spec of ALL_SPECS) {
      const env = createMockCanvasEnvironment();
      const loadImage = vi.fn(async (url: string) => {
        if (url === "/legal/spark-logo.png") {
          return {
            image: {} as CanvasImageSource,
            width: 719,
            height: 304,
          };
        }
        return null;
      });

      await renderBrandedCardCanvas(spec, {
        dpr: 2,
        createCanvas: env.createCanvas,
        loadImage,
        waitForFonts: async () => undefined,
      });

      const sparkDraw = env.createdCanvases[0].drawCalls[0];
      expect(sparkDraw).toBeDefined();
      expect(sparkDraw.prevFillStyle).toBe("#FFFFFF");
      expect(sparkDraw.prevFillStyle).not.toBe("#14160F");
    }
  });

  it("recovers cleanly from a tainted-canvas SecurityError by re-rendering without external images", async () => {
    const env = createMockCanvasEnvironment({ throwSecurityErrorOnFirstToBlob: true });
    const loadImage = vi.fn(async () => ({
      image: {} as CanvasImageSource,
      width: 800,
      height: 600,
      cleanup: vi.fn(),
    }));

    const blob = await renderBrandedCardPng(ALL_SPECS[3], {
      createCanvas: env.createCanvas,
      loadImage,
      waitForFonts: async () => undefined,
    });

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("image/png");
    // 1st attempt threw SecurityError -> 2nd attempt succeeded without external images
    expect(env.getToBlobCalls()).toBe(2);
    expect(env.createdCanvases).toHaveLength(2);
  });

  it("preserves Safari user gesture by passing synchronous Promise<Blob> to ClipboardItem", async () => {
    let resolveRender!: (blob: Blob) => void;
    const deferred = new Promise<Blob>((r) => {
      resolveRender = r;
    });
    const renderPng = vi.fn(() => deferred);
    let capturedItemPayload: Record<string, Blob | PromiseLike<Blob>> | null = null;
    const createClipboardItem = vi.fn(
      (items: Record<string, Blob | PromiseLike<Blob>>) => {
        capturedItemPayload = items;
        return { types: ["image/png"] } as unknown as ClipboardItem;
      },
    );
    const clipboardWrite = vi.fn(async () => undefined);
    const downloadBlob = vi.fn();

    const copyPromise = copyOrDownloadBrandedCard(ALL_SPECS[0], {
      renderPng,
      createClipboardItem,
      clipboardWrite,
      downloadBlob,
    });

    // Synchronous tick BEFORE renderPng resolves: ClipboardItem & clipboardWrite MUST already be called
    expect(renderPng).toHaveBeenCalledTimes(1);
    expect(createClipboardItem).toHaveBeenCalledTimes(1);
    expect(clipboardWrite).toHaveBeenCalledTimes(1);
    expect(capturedItemPayload?.["image/png"]).toBe(deferred);

    resolveRender(new Blob(["png"], { type: "image/png" }));
    const res = await copyPromise;
    expect(res).toEqual({
      outcome: "copied",
      filename: "liquid-death-last-30-days-spark-card.png",
    });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("falls back to <slug>-spark-card.png download when ClipboardItem is missing or clipboard.write rejects", async () => {
    const png = new Blob(["png-bytes"], { type: "image/png" });
    const renderPng = vi.fn(async () => png);
    const downloadBlob = vi.fn();

    // Case 1: ClipboardItem missing
    vi.stubGlobal("ClipboardItem", undefined);
    const resNoApi = await copyOrDownloadBrandedCard(ALL_SPECS[1], {
      renderPng,
      downloadBlob,
    });
    expect(resNoApi).toEqual({
      outcome: "downloaded",
      filename: "brew-dr-nov-18-nov-24-spark-card.png",
    });
    expect(downloadBlob).toHaveBeenCalledWith(png, resNoApi.filename);
    vi.unstubAllGlobals();

    // Case 2: clipboard.write rejects
    const downloadBlob2 = vi.fn();
    const resRejected = await copyOrDownloadBrandedCard(ALL_SPECS[2], {
      renderPng,
      createClipboardItem: (items) => items as unknown as ClipboardItem,
      clipboardWrite: vi.fn().mockRejectedValue(new Error("NotAllowedError")),
      downloadBlob: downloadBlob2,
    });
    expect(resRejected.outcome).toBe("downloaded");
    expect(resRejected.filename).toBe(buildCardFilename(ALL_SPECS[2]));
    expect(downloadBlob2).toHaveBeenCalledWith(png, resRejected.filename);
  });

  it("renders CopyBrandedCardButton and PhotoLightbox cleanly via SSR renderToStaticMarkup", () => {
    const btnHtml = renderToStaticMarkup(
      <CopyBrandedCardButton card={ALL_SPECS[0]} />,
    );
    expect(btnHtml).toContain("Copy card");
    expect(btnHtml).toContain("Copy co-branded PNG card to clipboard");

    const lightboxHtml = renderToStaticMarkup(
      <PhotoLightbox
        photos={[
          {
            url: "https://storage.googleapis.com/sparkio-production/recaps/a.jpg",
            caption: "Endcap setup",
            name: "Erewhon",
          },
        ]}
        index={0}
        onClose={() => {}}
        onStep={() => {}}
      />,
    );
    expect(lightboxHtml).toContain("Copy card");
    expect(lightboxHtml).toContain("Endcap setup");
  });

  it("is wired into all 4 target surfaces + PhotoLightbox filmstrip WebP fallback", () => {
    const read = (rel: string) =>
      readFileSync(resolve(__dirname, "..", rel), "utf8");

    const snapshotSrc = read("components/pages/client-dashboard/ClientProgramSnapshot.tsx");
    expect(snapshotSrc).toContain("CopyBrandedCardButton");
    expect(snapshotSrc).toContain('kind: "kpi-snapshot"');

    const weeklySrc = read("components/ai/WeeklySummaryCard.tsx");
    expect(weeklySrc).toContain("CopyBrandedCardButton");
    expect(weeklySrc).toContain('kind: "weekly-summary"');

    const storeSrc = read("components/pages/store/SparkStoreProfile.tsx");
    expect(storeSrc).toContain("CopyBrandedCardButton");
    expect(storeSrc).toContain('kind: "store-profile"');

    const proofSrc = read("components/pages/client-dashboard/ClientFieldProofStrip.tsx");
    expect(proofSrc).toContain("CopyBrandedCardButton");
    expect(proofSrc).toContain('kind: "field-photo"');

    const gallerySrc = read("components/pages/photos/SparkPhotoGallery.tsx");
    expect(gallerySrc).toContain("CopyBrandedCardButton");
    expect(gallerySrc).toContain('kind: "field-photo"');

    const lightboxSrc = read("shared/PhotoLightbox.tsx");
    expect(lightboxSrc).toContain("CopyBrandedCardButton");
    expect(lightboxSrc).toContain("RecapPhotoImg");
    expect(lightboxSrc).toContain("useRecapPhotoSrc");
  });
});

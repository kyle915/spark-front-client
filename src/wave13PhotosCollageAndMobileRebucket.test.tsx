import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  buildCardFilename,
  cardDimensionsFor,
  computePhotoCollageSlots,
  downloadBrandedCard,
  renderBrandedCardCanvas,
  renderBrandedCardPng,
  type PhotoCollageCardSpec,
} from "@/shared/copyBrandedCard";
import { PhotoBucketZone } from "@/components/pages/checkin/RecapPhotoStep";
import { reBucketPhotoState } from "@/components/pages/checkin/RecapForm";
import {
  multipleReceiptPhotoIds,
  multipleReceiptsSyntheticRead,
  multipleReceiptSubmitBlock,
  type ReceiptReadResult,
} from "@/components/pages/checkin/receiptRead";
import type { Photo, PhotoBucket } from "@/components/pages/checkin/checkinTypes";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function createMockCanvasEnv(opts?: { throwSecurityErrorOnFirstToBlob?: boolean }) {
  let toBlobCalls = 0;
  const canvases: Array<{
    width: number;
    height: number;
    ops: string[];
    texts: string[];
    drawImageCount: number;
  }> = [];

  const createCanvas = (w: number, h: number): HTMLCanvasElement => {
    const ops: string[] = [];
    const texts: string[] = [];
    let drawImageCount = 0;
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
      fill: () => ops.push("fill"),
      stroke: () => ops.push("stroke"),
      clip: () => ops.push("clip"),
      fillText: (text: string) => {
        ops.push("fillText");
        texts.push(text);
      },
      measureText: (text: string) => ({ width: text.length * 8 }),
      drawImage: () => {
        ops.push("drawImage");
        drawImageCount += 1;
      },
    } as unknown as CanvasRenderingContext2D;

    const record = {
      width: w,
      height: h,
      ops,
      texts,
      get drawImageCount() {
        return drawImageCount;
      },
    };
    canvases.push(record);

    return {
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
        cb(new Blob(["mock-collage-png"], { type: mime || "image/png" }));
      },
    } as unknown as HTMLCanvasElement;
  };

  return { createCanvas, canvases, getToBlobCalls: () => toBlobCalls };
}

function makePhoto(id: string, overrides: Partial<Photo> = {}): Photo {
  return {
    id,
    file: new File([new Uint8Array([1, 2, 3])], `${id}.jpg`, { type: "image/jpeg" }),
    blobName: `checkin/${id}.jpg`,
    previewUrl: `blob:mock/${id}`,
    state: "done",
    category: "b-receipts",
    ...overrides,
  };
}

const SAMPLE_BUCKETS: PhotoBucket[] = [
  { id: "b-sampling", name: "Consumer Sampling Pictures", helper: "Show product clearly", min: 2 },
  { id: "b-setup", name: "Table Set Up", helper: "Wide shot of demo table", min: 1 },
  { id: "b-receipts", name: "Expense Receipts", helper: "One receipt per shot", min: 1 },
];

describe("Wave 13 — Track F2: 2×2 Photo Collage PNG, Custom Album Composer, Recap Curation & 1-Tap Mobile Re-Bucketing", () => {
  describe("Feature #6A: copyBrandedCard photo-collage spec & compositor", () => {
    it("computes 1200×900 landscape and 1080×1080 square dimensions plus 2-up, 3-up asymmetric, and 2×2 slot geometry", () => {
      const base: PhotoCollageCardSpec = {
        kind: "photo-collage",
        brandName: "Brew Dr. Kombucha",
        title: "Whole Foods Lamar · Weekend Highlights",
        subtitle: "Austin, TX · Dec 12, 2026",
        photos: [
          { url: "https://cdn.example.com/1.jpg", caption: "Endcap" },
          { url: "https://cdn.example.com/2.jpg", caption: "Sampling" },
        ],
      };

      expect(cardDimensionsFor(base)).toEqual({ width: 1200, height: 900 });
      expect(cardDimensionsFor({ ...base, aspect: "square" })).toEqual({
        width: 1080,
        height: 1080,
      });

      const box = { x: 52, y: 160, w: 1096, h: 560 };
      const twoUp = computePhotoCollageSlots(2, box, 12);
      expect(twoUp).toHaveLength(2);
      expect(twoUp[0].w).toBeCloseTo(twoUp[1].w, 5);
      expect(twoUp[1].x - (twoUp[0].x + twoUp[0].w)).toBeCloseTo(12, 5);
      expect(twoUp[0].h).toBe(560);

      const threeUp = computePhotoCollageSlots(3, box, 12);
      expect(threeUp).toHaveLength(3);
      // Left hero spans full height and is wider than stacked right tiles
      expect(threeUp[0].h).toBe(560);
      expect(threeUp[0].w).toBeGreaterThan(threeUp[1].w);
      expect(threeUp[1].x).toBe(threeUp[2].x);
      expect(threeUp[2].y - (threeUp[1].y + threeUp[1].h)).toBeCloseTo(12, 5);

      const fourUp = computePhotoCollageSlots(4, box, 12);
      expect(fourUp).toHaveLength(4);
      expect(fourUp[0].w).toBeCloseTo(fourUp[1].w, 5);
      expect(fourUp[0].h).toBeCloseTo(fourUp[2].h, 5);
      expect(fourUp[1].x - (fourUp[0].x + fourUp[0].w)).toBeCloseTo(12, 5);
      expect(fourUp[2].y - (fourUp[0].y + fourUp[0].h)).toBeCloseTo(12, 5);
    });

    it("renders 2-up, 3-up, and 4-up collages at 2× DPR with KPI band, safe fallbacks, asset cleanup, and SecurityError recovery", async () => {
      const cleanupCalls = vi.fn();
      const spec4: PhotoCollageCardSpec = {
        kind: "photo-collage",
        brandName: "Liquid Death",
        accent: "#C4D82E",
        title: "Sprouts #402 · Saturday Demo",
        subtitle: "Sprouts Farmers Market · Austin, TX · Dec 12, 2026",
        photos: [
          { url: "https://cdn.example.com/a.jpg", caption: "Table setup" },
          { url: "https://cdn.example.com/b.jpg", caption: "Sampling" },
          { url: "https://cdn.example.com/broken.jpg", caption: "Cold box" },
          { url: "https://cdn.example.com/d.jpg", caption: "Shopper moment" },
        ],
        kpis: [
          { label: "Sampled", value: "148" },
          { label: "Sold", value: "52" },
          { label: "Conversion", value: "35.1%" },
        ],
        aspect: "square",
      };

      const env = createMockCanvasEnv();
      const loadImage = vi.fn(async (url: string) => {
        if (url.includes("broken")) return null;
        return {
          image: {} as CanvasImageSource,
          width: 1200,
          height: 900,
          cleanup: cleanupCalls,
        };
      });

      const canvas = await renderBrandedCardCanvas(spec4, {
        dpr: 2,
        createCanvas: env.createCanvas,
        loadImage,
        waitForFonts: async () => undefined,
      });

      expect(canvas.width).toBe(2160);
      expect(canvas.height).toBe(2160);
      expect(env.canvases[0].texts).toContain("Sprouts #402 · Saturday Demo");
      expect(env.canvases[0].texts).toContain("148");
      expect(env.canvases[0].texts).toContain("35.1%");
      expect(env.canvases[0].texts).toContain("IGNITE · SPARK");
      // Broken tile falls back cleanly to editorial label instead of throwing
      expect(env.canvases[0].texts).toContain("FIELD PHOTO 3");
      // 3 loaded collage tiles + Spark logo = 4 drawImage calls and 4 cleanups
      expect(env.canvases[0].drawImageCount).toBe(4);
      expect(cleanupCalls).toHaveBeenCalledTimes(4);

      // SecurityError recovery on toBlob re-renders cleanly without external images
      const taintedEnv = createMockCanvasEnv({ throwSecurityErrorOnFirstToBlob: true });
      const pngBlob = await renderBrandedCardPng(spec4, {
        createCanvas: taintedEnv.createCanvas,
        loadImage,
        waitForFonts: async () => undefined,
      });
      expect(pngBlob).toBeInstanceOf(Blob);
      expect(pngBlob.type).toBe("image/png");
      expect(taintedEnv.getToBlobCalls()).toBe(2);

      // downloadBrandedCard downloads PNG directly with descriptive filename
      const downloadBlob = vi.fn();
      const dl = await downloadBrandedCard(spec4, {
        renderPng: async () => pngBlob,
        downloadBlob,
      });
      expect(dl.outcome).toBe("downloaded");
      expect(dl.filename).toBe(buildCardFilename(spec4));
      expect(dl.filename).toContain("square-spark-card.png");
      expect(downloadBlob).toHaveBeenCalledWith(pngBlob, dl.filename);
    });
  });

  describe("Feature #6B: Custom Album Composer & Direct Recap Photo Curation", () => {
    it("wires custom Album Title + Buyer Note composer and 2×2 Collage PNG into SparkPhotoGallery and PhotoWallPage", () => {
      const gallerySrc = read("src/components/pages/photos/SparkPhotoGallery.tsx");
      expect(gallerySrc).toContain('data-testid="share-album-composer"');
      expect(gallerySrc).toContain("Create & copy link");
      expect(gallerySrc).toContain("maxLength={140}");
      expect(gallerySrc).toContain("maxLength={500}");
      expect(gallerySrc).toContain("Highlights from this month's top-performing doors");
      expect(gallerySrc).toContain('data-testid="gallery-collage-copy-btn"');
      expect(gallerySrc).toContain('data-testid="gallery-collage-download-btn"');
      expect(gallerySrc).toContain('kind: "photo-collage"');
      expect(gallerySrc).toContain("2×2 Collage PNG");
      expect(gallerySrc).toContain("chosen.length >= 2 && chosen.length <= 4");

      const wallSrc = read("src/pilot/PhotoWallPage.tsx");
      expect(wallSrc).toContain('data-testid="photo-wall-share-album-btn"');
      expect(wallSrc).toContain('data-testid="share-album-composer"');
      expect(wallSrc).toContain("Create & copy link");
      expect(wallSrc).toContain("maxLength={140}");
      expect(wallSrc).toContain("maxLength={500}");
      expect(wallSrc).toContain("Curated Photo Album");
      expect(wallSrc).toContain("CreatePhotoAlbumShareLinkMutation");
    });

    it("wires Pin for Buyer Deck, 1-click Copy 2×2 Highlight Card, multi-select collage, and Album Composer into SparkRecapView while preserving Wave 12 guardrails", () => {
      const recapSrc = read("src/recap/SparkRecapView.tsx");
      expect(recapSrc).toContain("PitchDeckMutationsTogglePinMutation");
      expect(recapSrc).toContain("CreatePhotoAlbumShareLinkMutation");
      expect(recapSrc).toContain('data-testid="recap-photo-pin-btn"');
      expect(recapSrc).toContain('data-testid="recap-copy-highlight-collage-btn"');
      expect(recapSrc).toContain("Copy 2×2 Highlight Card");
      expect(recapSrc).toContain('data-testid="recap-select-photos-toggle"');
      expect(recapSrc).toContain('data-testid="recap-photo-curation-bar"');
      expect(recapSrc).toContain('data-testid="recap-selected-collage-btn"');
      expect(recapSrc).toContain('data-testid="recap-collage-aspect-toggle"');
      expect(recapSrc).toContain('data-testid="recap-share-album-btn"');
      expect(recapSrc).toContain('data-testid="share-album-composer"');
      expect(recapSrc).toContain('kind: "photo-collage"');

      // Wave 12 editorial invariants preserved
      expect(recapSrc).not.toMatch(/[⬇↗⇄✎✓✕◉★◍]/u);
      expect(recapSrc).toContain("spark-title text-2xl sm:text-[1.85rem] font-semibold");
      expect(recapSrc).toContain('aria-label="More recap actions"');
    });
  });

  describe("Feature #7A: 1-Tap Mobile Check-In Photo Re-Bucketing", () => {
    it("renders Move pill only when template has >= 2 buckets and opens thumb-friendly inline bucket sheet without breaking Wave 12 mobile layout", () => {
      const singleHtml = renderToStaticMarkup(
        <PhotoBucketZone
          bucket={SAMPLE_BUCKETS[0]}
          photos={[makePhoto("p1", { category: "b-sampling" })]}
          onAdd={() => {}}
          onRemove={() => {}}
          accent="#C4D82E"
        />,
      );
      expect(singleHtml).not.toContain('data-testid="photo-move-bucket-btn"');
      expect(singleHtml).not.toContain('data-testid="photo-move-bucket-menu"');

      const multiClosedHtml = renderToStaticMarkup(
        <PhotoBucketZone
          bucket={SAMPLE_BUCKETS[2]}
          photos={[makePhoto("p-misplaced", { category: "b-receipts" })]}
          onAdd={() => {}}
          onRemove={() => {}}
          onMovePhoto={() => {}}
          allBuckets={SAMPLE_BUCKETS}
          accent="#C4D82E"
          blockedPhotoIds={new Set(["p-misplaced"])}
        />,
      );
      expect(multiClosedHtml).toContain('data-testid="photo-move-bucket-btn"');
      expect(multiClosedHtml).toContain('class="spark-checkin-photo-remove"');
      expect(multiClosedHtml).toContain('data-testid="photo-warning-stack"');
      expect(multiClosedHtml).not.toContain('data-testid="photo-move-bucket-menu"');

      const multiOpenHtml = renderToStaticMarkup(
        <PhotoBucketZone
          bucket={SAMPLE_BUCKETS[2]}
          photos={[makePhoto("p-misplaced", { category: "b-receipts" })]}
          onAdd={() => {}}
          onRemove={() => {}}
          onMovePhoto={() => {}}
          allBuckets={SAMPLE_BUCKETS}
          initialMovingPhotoId="p-misplaced"
          accent="#C4D82E"
        />,
      );
      const gridIdx = multiOpenHtml.indexOf('data-testid="photo-thumbnail-grid"');
      const menuIdx = multiOpenHtml.indexOf('data-testid="photo-move-bucket-menu"');
      expect(gridIdx).toBeGreaterThan(-1);
      expect(menuIdx).toBeGreaterThan(gridIdx);
      expect(multiOpenHtml).toContain("Consumer Sampling Pictures");
      expect(multiOpenHtml).toContain("Table Set Up");
      expect(multiOpenHtml).toContain("Expense Receipts");
      expect(multiOpenHtml).toContain("Current");
      expect(multiOpenHtml).toContain("Move here →");
      expect(multiOpenHtml).toContain("min-height:44px");
    });

    it("reassigns photo bucket without re-upload, clears stale receipt warnings/blockers on move-out, and signals receipt read on move-in", () => {
      const flaggedDisplayShot = makePhoto("p-display", {
        category: "b-receipts",
        blobName: "checkin/already-uploaded.jpg",
        multipleReceiptsCount: 2,
        check: { kind: "warn", message: "Expected a receipt photo", dismissed: false },
      });
      const initialReads: Record<string, ReceiptReadResult> = {
        "p-display": multipleReceiptsSyntheticRead(2),
      };

      // Before moving out, the display photo falsely blocks submit
      expect(multipleReceiptPhotoIds([flaggedDisplayShot], initialReads).has("p-display")).toBe(true);
      expect(multipleReceiptSubmitBlock([flaggedDisplayShot], initialReads)).not.toBeNull();

      // Move OUT of Expense Receipts -> Table Set Up
      const movedOut = reBucketPhotoState({
        photos: [flaggedDisplayShot],
        receiptReads: initialReads,
        buckets: SAMPLE_BUCKETS,
        photoId: "p-display",
        targetBucketIdOrName: "b-setup",
      });

      expect(movedOut.changed).toBe(true);
      expect(movedOut.movedOutOfReceipt).toBe(true);
      expect(movedOut.movedIntoReceipt).toBe(false);
      expect(movedOut.photos[0].category).toBe("b-setup");
      // Existing GCS upload is preserved (zero re-upload)
      expect(movedOut.photos[0].blobName).toBe("checkin/already-uploaded.jpg");
      expect(movedOut.photos[0].state).toBe("done");
      // Stale receipt warnings & multipleReceiptsCount are cleared
      expect(movedOut.photos[0].multipleReceiptsCount).toBeUndefined();
      expect(movedOut.photos[0].check).toBeUndefined();
      expect(movedOut.receiptReads["p-display"]).toBeUndefined();
      expect(multipleReceiptPhotoIds(movedOut.photos, movedOut.receiptReads).size).toBe(0);
      expect(multipleReceiptSubmitBlock(movedOut.photos, movedOut.receiptReads)).toBeNull();

      // Move INTO Expense Receipts by bucket name -> flags movedIntoReceipt so RecapForm triggers receipt OCR
      const movedIn = reBucketPhotoState({
        photos: movedOut.photos,
        receiptReads: movedOut.receiptReads,
        buckets: SAMPLE_BUCKETS,
        photoId: "p-display",
        targetBucketIdOrName: "Expense Receipts",
      });
      expect(movedIn.changed).toBe(true);
      expect(movedIn.movedIntoReceipt).toBe(true);
      expect(movedIn.movedOutOfReceipt).toBe(false);
      expect(movedIn.photos[0].category).toBe("b-receipts");

      // Moving to current bucket is a safe no-op
      const noop = reBucketPhotoState({
        photos: movedIn.photos,
        receiptReads: movedIn.receiptReads,
        buckets: SAMPLE_BUCKETS,
        photoId: "p-display",
        targetBucketIdOrName: "b-receipts",
      });
      expect(noop.changed).toBe(false);

      // Verify RecapForm wires movePhoto + draft persistence + receipt OCR guard
      const formSrc = read("src/components/pages/checkin/RecapForm.tsx");
      expect(formSrc).toContain("onMovePhoto={buckets.length >= 2 ? movePhoto : undefined}");
      expect(formSrc).toContain("allBuckets={buckets.length >= 2 ? buckets : undefined}");
      expect(formSrc).toContain("if (!stillReceipt) return;");
      expect(formSrc).toContain("if (outcome.movedIntoReceipt && !isPhotosOnly)");
    });
  });
});

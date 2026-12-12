/**
 * Zero-dependency 2× retina `<canvas>` compositor for 1-click co-branded
 * (`Brand × Spark`) PNG cards across KPI Snapshot, Weekly Summary, Store
 * Profile, and Field Photo surfaces.
 *
 * Designed for:
 *  - Strict CSP / Tailwind v4 `oklch()` compatibility (no DOM-to-SVG foreignObject)
 *  - Zero tainted-canvas `SecurityError` (CORS load + reload fetch + image-free fallback)
 *  - Safari transient user activation (`new ClipboardItem({ "image/png": pngPromise })`
 *    created synchronously before any `await`, with PNG download fallback)
 */

export interface BrandedCardHeader {
  brandName?: string | null;
  brandLogoUrl?: string | null;
  brandLogoCandidates?: readonly string[];
  accentColor?: string | null;
  fileSlug?: string;
}

export interface KpiSnapshotCardTile {
  label: string;
  value: string;
  delta?: string | null;
  direction?: "up" | "down" | "flat";
  sublabel?: string | null;
}

export interface KpiSnapshotCardSpec extends BrandedCardHeader {
  kind: "kpi-snapshot";
  periodLabel: string;
  comparisonLabel?: string | null;
  tiles: ReadonlyArray<KpiSnapshotCardTile>;
  footerNote?: string;
}

export interface WeeklySummaryCardSpec extends BrandedCardHeader {
  kind: "weekly-summary";
  weekLabel: string;
  headline?: string | null;
  bullets: ReadonlyArray<string>;
  isArchive?: boolean;
  footerNote?: string;
}

export interface StoreProfileCardMetric {
  label: string;
  value: string;
  note?: string | null;
}

export interface StoreProfileCardSpec extends BrandedCardHeader {
  kind: "store-profile";
  storeName: string;
  location?: string | null;
  metrics: ReadonlyArray<StoreProfileCardMetric>;
  latestDemo?: string | null;
  summary?: string | null;
}

export interface FieldPhotoCardSpec extends BrandedCardHeader {
  kind: "field-photo";
  photoUrl: string;
  fallbackPhotoUrl?: string | null;
  title: string;
  subtitle?: string | null;
  caption?: string | null;
  badge?: string | null;
}

export interface DaypartHeatmapCardCell {
  weekday: number;
  daypart: string;
  recaps: number;
  conversionPct: number | null;
  unitsPerHour: number | null;
}

export interface DaypartHeatmapCardSpec extends BrandedCardHeader {
  kind: "daypart-heatmap";
  periodLabel: string;
  headline?: string | null;
  cells: ReadonlyArray<DaypartHeatmapCardCell>;
  footerNote?: string;
}

export interface MsrpStripCardRow {
  chain: string;
  minPrice: number | null;
  medianPrice: number | null;
  maxPrice: number | null;
  observations: number;
  missingPriceTagCount?: number;
}

export interface MsrpStripCardSpec extends BrandedCardHeader {
  kind: "msrp-strip";
  periodLabel: string;
  targetMsrp: number | null;
  overallMedian: number | null;
  rows: ReadonlyArray<MsrpStripCardRow>;
  footerNote?: string;
}

export interface SkuQuadrantCardItem {
  productName: string;
  samplesCount: number;
  unitsSold: number;
  conversionPct: number | null;
  quadrant: string;
}

export interface SkuQuadrantCardSpec extends BrandedCardHeader {
  kind: "sku-quadrant";
  periodLabel: string;
  medianSamples: number | null;
  medianConversionPct: number | null;
  items: ReadonlyArray<SkuQuadrantCardItem>;
  footerNote?: string;
}

export interface PhotoCollageCardPhoto {
  url: string;
  fallbackUrl?: string | null;
  caption?: string | null;
}

export interface PhotoCollageCardKpi {
  label: string;
  value: string;
}

export type PhotoCollageAspect = "landscape" | "square";

export interface PhotoCollageCardSpec extends BrandedCardHeader {
  kind: "photo-collage";
  brandName: string;
  accent?: string | null;
  title: string;
  subtitle?: string | null;
  photos: ReadonlyArray<PhotoCollageCardPhoto>;
  kpis?: ReadonlyArray<PhotoCollageCardKpi>;
  aspect?: PhotoCollageAspect;
  footerNote?: string;
}

export interface CollageSlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RankedBarCardRow {
  label: string;
  value: number;
  valueFormatted?: string;
  sharePct?: number | null;
  secondary?: string | null;
  quiet?: boolean;
}

export interface RankedBarsCardSpec extends BrandedCardHeader {
  kind: "ranked-bars";
  title: string;
  subtitle?: string | null;
  valueHeader?: string | null;
  rows: ReadonlyArray<RankedBarCardRow>;
  total?: number | null;
  nonAdditive?: boolean;
  footerNote?: string;
}

export type BrandedCardSpec =
  | KpiSnapshotCardSpec
  | WeeklySummaryCardSpec
  | StoreProfileCardSpec
  | FieldPhotoCardSpec
  | DaypartHeatmapCardSpec
  | MsrpStripCardSpec
  | SkuQuadrantCardSpec
  | PhotoCollageCardSpec
  | RankedBarsCardSpec;

export type BrandedCardCopyOutcome = "copied" | "downloaded";

export interface BrandedCardCopyResult {
  outcome: BrandedCardCopyOutcome;
  filename: string;
}

export type LoadedImageAsset = {
  image: CanvasImageSource;
  width: number;
  height: number;
  cleanup?: () => void;
};

export interface RenderBrandedCardOptions {
  dpr?: number;
  allowExternalImages?: boolean;
  createCanvas?: (width: number, height: number) => HTMLCanvasElement;
  loadImage?: (url: string, timeoutMs?: number) => Promise<LoadedImageAsset | null>;
  waitForFonts?: () => Promise<void>;
}

export interface CopyBrandedCardDeps {
  renderPng?: (spec: BrandedCardSpec) => Promise<Blob>;
  createClipboardItem?: (items: Record<string, Blob | PromiseLike<Blob>>) => ClipboardItem;
  clipboardWrite?: (items: ClipboardItem[]) => Promise<void>;
  downloadBlob?: (blob: Blob, filename: string) => void;
}

const PALETTE = {
  canvasBg: "#FAF9F5",
  surface: "#FFFFFF",
  surfaceMuted: "#F2F1EA",
  border: "#DCDDD5",
  borderStrong: "#C6C8BD",
  ink: "#14160F",
  secondary: "#4F5447",
  meta: "#767B6C",
  accent: "#C4D82E",
  upInk: "#2B4C08",
  upBg: "#E7F2D4",
  downInk: "#A8340F",
  downBg: "#FCECE6",
  flatInk: "#4F5447",
  flatBg: "#EFEFE9",
  photoStage: "#14160F",
} as const;

const DISPLAY_FONT = '"Space Grotesk", "Geist", system-ui, -apple-system, sans-serif';
const SERIF_FONT = '"Newsreader", Georgia, "Times New Roman", serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
const SPARK_LOGO_PATH = "/legal/spark-logo.png";

export function cardDimensionsFor(spec: BrandedCardSpec): { width: number; height: number } {
  switch (spec.kind) {
    case "kpi-snapshot":
    case "store-profile":
      return { width: 1200, height: 675 };
    case "weekly-summary":
    case "daypart-heatmap":
    case "msrp-strip":
    case "sku-quadrant":
      return { width: 1200, height: 720 };
    case "field-photo":
      return { width: 1200, height: 860 };
    case "ranked-bars":
      return { width: 1200, height: 760 };
    case "photo-collage":
      return spec.aspect === "square"
        ? { width: 1080, height: 1080 }
        : { width: 1200, height: 900 };
  }
}

function slugifySegment(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function buildCardFilename(spec: BrandedCardSpec): string {
  const explicit = slugifySegment(spec.fileSlug);
  if (explicit) return `${explicit}-spark-card.png`;

  const brand = slugifySegment(spec.brandName);
  const subject =
    spec.kind === "kpi-snapshot"
      ? slugifySegment(spec.periodLabel) || "kpi-snapshot"
      : spec.kind === "weekly-summary"
        ? slugifySegment(spec.weekLabel) || "weekly-summary"
        : spec.kind === "store-profile"
          ? slugifySegment(spec.storeName) || "store-profile"
          : spec.kind === "daypart-heatmap"
            ? slugifySegment(spec.periodLabel) || "daypart-heatmap"
            : spec.kind === "msrp-strip"
              ? slugifySegment(spec.periodLabel) || "msrp-strip"
              : spec.kind === "sku-quadrant"
                ? slugifySegment(spec.periodLabel) || "sku-quadrant"
                : spec.kind === "photo-collage"
                  ? `${slugifySegment(spec.title) || "activation-highlights"}-${spec.aspect === "square" ? "square" : "collage"}`
                  : spec.kind === "ranked-bars"
                    ? slugifySegment(spec.title) || "ranked-bars"
                    : slugifySegment(spec.title) || "field-photo";

  const combined = [brand, subject].filter(Boolean).join("-");
  return `${combined || "spark-program"}-spark-card.png`;
}

async function defaultWaitForFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.ready) return;
  await Promise.race([
    document.fonts.ready.then(() => undefined),
    new Promise<void>((resolve) => globalThis.setTimeout(resolve, 250)),
  ]);
}

function isSameOriginUrl(url: string): boolean {
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  if (url.startsWith("data:") || url.startsWith("blob:")) return true;
  if (typeof window === "undefined" || !window.location?.origin) return false;
  try {
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

function loadImageElement(
  src: string,
  crossOrigin: "anonymous" | null,
  timeoutMs: number,
): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = globalThis.setTimeout(() => finish(null), timeoutMs);
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      finish(w > 0 && h > 0 ? img : null);
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

/**
 * Loads an image without tainting `<canvas>`. Cross-origin URLs use
 * `crossOrigin = "anonymous"`, and if a browser serves a cached non-CORS copy,
 * falls back to `fetch(url, { mode: "cors", cache: "reload" })` -> Blob URL.
 */
export async function loadCorsSafeImage(
  url: string | null | undefined,
  timeoutMs = 3500,
): Promise<LoadedImageAsset | null> {
  const trimmed = url?.trim() ?? "";
  if (!trimmed || typeof Image === "undefined") return null;

  const sameOrigin = isSameOriginUrl(trimmed);
  const direct = await loadImageElement(
    trimmed,
    sameOrigin ? null : "anonymous",
    timeoutMs,
  );
  if (direct) {
    return {
      image: direct,
      width: direct.naturalWidth || direct.width,
      height: direct.naturalHeight || direct.height,
    };
  }

  if (
    !sameOrigin &&
    /^https?:\/\//i.test(trimmed) &&
    typeof fetch === "function" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    let objectUrl: string | null = null;
    try {
      const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller
        ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
        : null;
      const res = await fetch(trimmed, {
        mode: "cors",
        cache: "reload",
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timer != null) globalThis.clearTimeout(timer);
      if (!res.ok) return null;
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      const viaBlob = await loadImageElement(objectUrl, null, timeoutMs);
      if (viaBlob) {
        const toRevoke = objectUrl;
        return {
          image: viaBlob,
          width: viaBlob.naturalWidth || viaBlob.width,
          height: viaBlob.naturalHeight || viaBlob.height,
          cleanup: () => {
            try {
              URL.revokeObjectURL(toRevoke);
            } catch {
              /* ignore */
            }
          },
        };
      }
      URL.revokeObjectURL(objectUrl);
    } catch {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          /* ignore */
        }
      }
    }
  }

  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
): void {
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned || maxLines <= 0) return [];
  const words = cleaned.split(" ");
  const lines: string[] = [];
  let current = "";

  const truncateToFit = (line: string) => {
    let out = line;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1).trimEnd();
    }
    return `${out}…`;
  };

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (!current) {
      lines.push(truncateToFit(word));
    } else {
      lines.push(current);
      current = word;
    }

    if (lines.length === maxLines) {
      lines[maxLines - 1] = truncateToFit(lines[maxLines - 1]);
      return lines;
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      lines[maxLines - 1] = truncateToFit(lines[maxLines - 1]);
    } else {
      lines.push(current);
    }
  }
  return lines;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const lines = wrapCanvasLines(ctx, text, maxWidth, maxLines);
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], x, y + i * lineHeight);
  }
  return y + lines.length * lineHeight;
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  asset: LoadedImageAsset,
  x: number,
  y: number,
  boxW: number,
  boxH: number,
): void {
  const scale = Math.min(boxW / asset.width, boxH / asset.height);
  const drawW = asset.width * scale;
  const drawH = asset.height * scale;
  const dx = x + (boxW - drawW) / 2;
  const dy = y + (boxH - drawH) / 2;
  ctx.drawImage(asset.image, dx, dy, drawW, drawH);
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  asset: LoadedImageAsset,
  x: number,
  y: number,
  boxW: number,
  boxH: number,
): void {
  const scale = Math.max(boxW / asset.width, boxH / asset.height);
  const drawW = asset.width * scale;
  const drawH = asset.height * scale;
  const dx = x + (boxW - drawW) / 2;
  const dy = y + (boxH - drawH) / 2;
  ctx.drawImage(asset.image, dx, dy, drawW, drawH);
}

async function resolveFirstImage(
  urls: ReadonlyArray<string | null | undefined>,
  loadImage: (url: string, timeoutMs?: number) => Promise<LoadedImageAsset | null>,
): Promise<LoadedImageAsset | null> {
  for (const raw of urls) {
    const url = raw?.trim();
    if (!url) continue;
    const loaded = await loadImage(url, 3500);
    if (loaded) return loaded;
  }
  return null;
}

function collectBrandLogoUrls(spec: BrandedCardSpec): string[] {
  const list: string[] = [];
  if (spec.brandLogoUrl?.trim()) list.push(spec.brandLogoUrl.trim());
  for (const candidate of spec.brandLogoCandidates ?? []) {
    const trimmed = candidate.trim();
    if (trimmed && !list.includes(trimmed)) list.push(trimmed);
  }
  return list;
}

function drawCardFrameAndHeader(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: BrandedCardSpec,
  eyebrow: string,
  brandAsset: LoadedImageAsset | null,
  sparkAsset: LoadedImageAsset | null,
): void {
  // Base warm editorial canvas
  ctx.fillStyle = PALETTE.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // Subtle machined outer hairline frame
  fillRoundedRect(ctx, 18, 18, width - 36, height - 36, 22, PALETTE.canvasBg, PALETTE.border, 1.5);

  // Top accent hairline bar
  const accent =
    spec.accentColor?.trim() ||
    (spec.kind === "photo-collage" ? spec.accent?.trim() : "") ||
    PALETTE.ink;
  fillRoundedRect(ctx, 52, 46, 42, 4, 2, accent);

  // Eyebrow label
  ctx.font = `600 13px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.meta;
  ctx.textBaseline = "middle";
  ctx.fillText(eyebrow.toUpperCase(), 106, 48);

  // Right-aligned Co-branded lockup: [Brand Logo or Wordmark] × [Spark]
  const rightEdge = width - 52;
  const lockupY = 34;
  const lockupH = 36;
  let cursorX = rightEdge;

  if (sparkAsset) {
    // `/legal/spark-logo.png` is black ink on transparent (with lime "BY"),
    // so render it on the same light surface pill as the partner brand logo.
    const pillW = 96;
    cursorX -= pillW;
    fillRoundedRect(
      ctx,
      cursorX,
      lockupY,
      pillW,
      lockupH,
      10,
      PALETTE.surface,
      PALETTE.border,
      1,
    );
    drawImageContain(
      ctx,
      sparkAsset,
      cursorX + 12,
      lockupY + 5,
      pillW - 24,
      lockupH - 10,
    );
  } else {
    ctx.font = `700 15px ${DISPLAY_FONT}`;
    const sparkLabel = "SPARK";
    const textW = ctx.measureText(sparkLabel).width;
    const pillW = Math.ceil(textW + 24);
    cursorX -= pillW;
    fillRoundedRect(
      ctx,
      cursorX,
      lockupY,
      pillW,
      lockupH,
      10,
      PALETTE.surface,
      PALETTE.border,
      1,
    );
    ctx.fillStyle = PALETTE.ink;
    ctx.textBaseline = "middle";
    ctx.fillText(sparkLabel, cursorX + 12, lockupY + lockupH / 2 + 1);
  }

  // Multiplication glyph
  cursorX -= 22;
  ctx.font = `600 16px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.meta;
  ctx.textBaseline = "middle";
  ctx.fillText("×", cursorX + 4, lockupY + lockupH / 2);

  const brandName = (spec.brandName || "").trim() || "Brand Partner";
  if (brandAsset) {
    const logoBoxW = 112;
    cursorX -= logoBoxW + 8;
    fillRoundedRect(ctx, cursorX, lockupY, logoBoxW, lockupH, 10, PALETTE.surface, PALETTE.border, 1);
    drawImageContain(ctx, brandAsset, cursorX + 10, lockupY + 5, logoBoxW - 20, lockupH - 10);
  } else {
    ctx.font = `700 15px ${DISPLAY_FONT}`;
    const maxNameW = 260;
    const clipped = wrapCanvasLines(ctx, brandName, maxNameW, 1)[0] || brandName;
    const pillW = Math.ceil(ctx.measureText(clipped).width + 24);
    cursorX -= pillW + 8;
    fillRoundedRect(ctx, cursorX, lockupY, pillW, lockupH, 10, PALETTE.surface, PALETTE.border, 1);
    ctx.fillStyle = PALETTE.ink;
    ctx.textBaseline = "middle";
    ctx.fillText(clipped, cursorX + 12, lockupY + lockupH / 2 + 1);
  }
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  leftNote: string,
  brandName?: string | null,
): void {
  const y = height - 48;
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(52, y - 18);
  ctx.lineTo(width - 52, y - 18);
  ctx.stroke();

  ctx.font = `500 13px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.meta;
  ctx.textBaseline = "middle";
  ctx.fillText(leftNote, 52, y);

  const rightLabel = `${(brandName || "Ignite Partner").trim()} · Powered by Spark`;
  const rightW = ctx.measureText(rightLabel).width;
  ctx.fillText(rightLabel, width - 52 - rightW, y);
}

function renderKpiSnapshot(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: KpiSnapshotCardSpec,
): void {
  ctx.font = `700 40px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  ctx.fillText(spec.periodLabel, 52, 92);

  if (spec.comparisonLabel) {
    ctx.font = `500 16px ${MONO_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    ctx.fillText(spec.comparisonLabel, 52, 144);
  }

  const tiles = spec.tiles.slice(0, 5);
  const gridX = 52;
  const gridY = 196;
  const gridW = width - 104;
  const gridH = 360;
  const gap = 16;
  const count = Math.max(1, tiles.length);
  const tileW = (gridW - gap * (count - 1)) / count;

  tiles.forEach((tile, idx) => {
    const tx = gridX + idx * (tileW + gap);
    fillRoundedRect(ctx, tx, gridY, tileW, gridH, 16, PALETTE.surface, PALETTE.border, 1.2);

    ctx.font = `600 15px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    ctx.textBaseline = "top";
    drawWrappedText(ctx, tile.label, tx + 20, gridY + 24, tileW - 40, 20, 2);

    ctx.font = `700 ${count >= 5 ? 42 : 48}px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(tile.value || "—", tx + 20, gridY + 112, tileW - 40);

    if (tile.delta) {
      const badgeBg =
        tile.direction === "up"
          ? PALETTE.upBg
          : tile.direction === "down"
            ? PALETTE.downBg
            : PALETTE.flatBg;
      const badgeInk =
        tile.direction === "up"
          ? PALETTE.upInk
          : tile.direction === "down"
            ? PALETTE.downInk
            : PALETTE.flatInk;
      const arrow =
        tile.direction === "up" ? "↑ " : tile.direction === "down" ? "↓ " : "";
      const deltaLabel = `${arrow}${tile.delta}`;
      ctx.font = `600 14px ${MONO_FONT}`;
      const badgeW = Math.min(tileW - 40, Math.ceil(ctx.measureText(deltaLabel).width + 22));
      fillRoundedRect(ctx, tx + 20, gridY + 208, badgeW, 30, 999, badgeBg);
      ctx.fillStyle = badgeInk;
      ctx.textBaseline = "middle";
      ctx.fillText(deltaLabel, tx + 31, gridY + 223);
    }

    if (tile.sublabel) {
      ctx.font = `500 13px ${MONO_FONT}`;
      ctx.fillStyle = PALETTE.meta;
      ctx.textBaseline = "top";
      drawWrappedText(ctx, tile.sublabel, tx + 20, gridY + 266, tileW - 40, 18, 3);
    }
  });

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || "PROGRAM PERFORMANCE SNAPSHOT",
    spec.brandName,
  );
}

function renderWeeklySummary(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: WeeklySummaryCardSpec,
): void {
  ctx.font = `700 38px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  ctx.fillText("Weekly program summary", 52, 92);

  ctx.font = `500 16px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.secondary;
  const sub = spec.isArchive ? `${spec.weekLabel} · Archive` : spec.weekLabel;
  ctx.fillText(sub, 52, 142);

  const cardX = 52;
  const cardY = 186;
  const cardW = width - 104;
  const cardH = 430;
  fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 18, PALETTE.surface, PALETTE.border, 1.2);

  let cursorY = cardY + 34;
  const contentW = cardW - 72;
  const contentX = cardX + 36;

  if (spec.headline) {
    ctx.font = `600 22px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.textBaseline = "top";
    cursorY = drawWrappedText(ctx, spec.headline, contentX, cursorY, contentW, 31, 4);
    cursorY += 18;
  }

  const bullets = spec.bullets.slice(0, 4);
  for (const bullet of bullets) {
    if (cursorY > cardY + cardH - 56) break;
    fillRoundedRect(ctx, contentX, cursorY + 9, 8, 8, 4, PALETTE.ink);
    ctx.font = `400 18px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    ctx.textBaseline = "top";
    cursorY = drawWrappedText(ctx, bullet, contentX + 22, cursorY, contentW - 22, 26, 3);
    cursorY += 12;
  }

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || "COMPILED FROM APPROVED FIELD RECAPS",
    spec.brandName,
  );
}

function renderStoreProfile(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: StoreProfileCardSpec,
): void {
  ctx.font = `700 38px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  drawWrappedText(ctx, spec.storeName, 52, 92, width - 104, 44, 1);

  const metaParts = [spec.location, spec.latestDemo ? `Latest demo ${spec.latestDemo}` : null].filter(
    Boolean,
  );
  if (metaParts.length > 0) {
    ctx.font = `500 15px ${MONO_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    drawWrappedText(ctx, metaParts.join(" · "), 52, 144, width - 104, 22, 1);
  }

  const metrics = spec.metrics.slice(0, 4);
  const gridX = 52;
  const gridY = 196;
  const gridW = width - 104;
  const gridH = spec.summary ? 236 : 340;
  const gap = 16;
  const count = Math.max(1, metrics.length);
  const tileW = (gridW - gap * (count - 1)) / count;

  metrics.forEach((metric, idx) => {
    const tx = gridX + idx * (tileW + gap);
    fillRoundedRect(ctx, tx, gridY, tileW, gridH, 16, PALETTE.surface, PALETTE.border, 1.2);

    ctx.font = `600 15px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    ctx.textBaseline = "top";
    drawWrappedText(ctx, metric.label, tx + 22, gridY + 24, tileW - 44, 20, 2);

    ctx.font = `700 46px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(metric.value || "—", tx + 22, gridY + 92);

    if (metric.note) {
      ctx.font = `500 13px ${MONO_FONT}`;
      ctx.fillStyle = PALETTE.meta;
      drawWrappedText(ctx, metric.note, tx + 22, gridY + gridH - 56, tileW - 44, 18, 2);
    }
  });

  if (spec.summary) {
    const sumY = gridY + gridH + 20;
    fillRoundedRect(ctx, 52, sumY, width - 104, 114, 14, PALETTE.surfaceMuted, PALETTE.border, 1);
    ctx.font = `400 16px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    ctx.textBaseline = "top";
    drawWrappedText(ctx, spec.summary, 74, sumY + 22, width - 148, 24, 3);
  }

  drawFooter(ctx, width, height, "STORE PERFORMANCE PROFILE", spec.brandName);
}

function renderFieldPhoto(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: FieldPhotoCardSpec,
  photoAsset: LoadedImageAsset | null,
): void {
  const frameX = 52;
  const frameY = 92;
  const frameW = width - 104;
  const frameH = 588;

  ctx.save();
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 18);
  ctx.clip();
  ctx.fillStyle = PALETTE.photoStage;
  ctx.fillRect(frameX, frameY, frameW, frameH);

  if (photoAsset) {
    drawImageCover(ctx, photoAsset, frameX, frameY, frameW, frameH);
  } else {
    // Clean editorial fallback when external photo lacks CORS headers
    ctx.fillStyle = "#1B1E16";
    ctx.fillRect(frameX, frameY, frameW, frameH);
    ctx.font = `600 15px ${MONO_FONT}`;
    ctx.fillStyle = "rgba(242, 243, 238, 0.72)";
    ctx.textBaseline = "middle";
    const label = "FIELD ACTIVATION PROOF";
    const lw = ctx.measureText(label).width;
    ctx.fillText(label, frameX + (frameW - lw) / 2, frameY + frameH / 2 - 14);
    ctx.font = `700 28px ${DISPLAY_FONT}`;
    ctx.fillStyle = "#F2F3EE";
    const titleLine = wrapCanvasLines(ctx, spec.title, frameW - 120, 1)[0] || spec.title;
    const tw = ctx.measureText(titleLine).width;
    ctx.fillText(titleLine, frameX + (frameW - tw) / 2, frameY + frameH / 2 + 22);
  }
  ctx.restore();

  // Crisp hairline border around photo frame
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 18);
  ctx.strokeStyle = PALETTE.borderStrong;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (spec.badge) {
    ctx.font = `600 13px ${MONO_FONT}`;
    const bw = Math.ceil(ctx.measureText(spec.badge.toUpperCase()).width + 24);
    fillRoundedRect(ctx, frameX + 20, frameY + 20, bw, 30, 999, "rgba(20, 22, 15, 0.82)");
    ctx.fillStyle = "#F6F6F2";
    ctx.textBaseline = "middle";
    ctx.fillText(spec.badge.toUpperCase(), frameX + 32, frameY + 35);
  }

  // Editorial caption bar below frame
  ctx.font = `700 28px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  drawWrappedText(ctx, spec.title, 52, 702, width - 104, 34, 1);

  const subline = [spec.subtitle, spec.caption].filter(Boolean).join(" · ");
  if (subline) {
    ctx.font = `400 16px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    drawWrappedText(ctx, subline, 52, 744, width - 104, 22, 2);
  }

  drawFooter(ctx, width, height, "VERIFIED FIELD PROOF", spec.brandName);
}

/**
 * Computes responsive grid rectangles for a 1–4 photo collage inside `box`
 * with consistent `gutter` spacing:
 *  - 2 photos: 2-up side-by-side
 *  - 3 photos: asymmetric 1 large hero (left ~58%) + 2 stacked (right ~42%)
 *  - 4 photos: balanced 2×2 grid
 */
export function computePhotoCollageSlots(
  count: number,
  box: CollageSlotRect,
  gutter = 12,
): CollageSlotRect[] {
  const n = Math.min(4, Math.max(0, Math.floor(count)));
  if (n === 0) return [];
  if (n === 1) {
    return [{ x: box.x, y: box.y, w: box.w, h: box.h }];
  }
  if (n === 2) {
    const colW = (box.w - gutter) / 2;
    return [
      { x: box.x, y: box.y, w: colW, h: box.h },
      { x: box.x + colW + gutter, y: box.y, w: colW, h: box.h },
    ];
  }
  if (n === 3) {
    const leftW = Math.round((box.w - gutter) * 0.58);
    const rightW = box.w - gutter - leftW;
    const halfH = (box.h - gutter) / 2;
    return [
      { x: box.x, y: box.y, w: leftW, h: box.h },
      { x: box.x + leftW + gutter, y: box.y, w: rightW, h: halfH },
      { x: box.x + leftW + gutter, y: box.y + halfH + gutter, w: rightW, h: halfH },
    ];
  }
  const colW = (box.w - gutter) / 2;
  const rowH = (box.h - gutter) / 2;
  return [
    { x: box.x, y: box.y, w: colW, h: rowH },
    { x: box.x + colW + gutter, y: box.y, w: colW, h: rowH },
    { x: box.x, y: box.y + rowH + gutter, w: colW, h: rowH },
    { x: box.x + colW + gutter, y: box.y + rowH + gutter, w: colW, h: rowH },
  ];
}

function renderPhotoCollage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: PhotoCollageCardSpec,
  photoAssets: ReadonlyArray<LoadedImageAsset | null>,
): void {
  const padX = 52;
  const contentW = width - padX * 2;
  const isSquare = spec.aspect === "square";

  // Editorial Newsreader title + crisp Geist subtitle header
  ctx.font = `600 ${isSquare ? 32 : 34}px ${SERIF_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  drawWrappedText(ctx, spec.title || "Activation Highlights", padX, 84, contentW, 40, 1);

  const trimmedSubtitle = spec.subtitle?.trim() || "";
  if (trimmedSubtitle) {
    ctx.font = `500 15px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    drawWrappedText(ctx, trimmedSubtitle, padX, 128, contentW, 20, 1);
  }

  const kpis = (spec.kpis ?? []).filter((k) => k.label.trim() && k.value.trim()).slice(0, 4);
  const hasKpis = kpis.length > 0;
  const footerDividerY = height - 66;
  const kpiBandH = 72;
  const kpiGap = 14;
  const kpiBandY = footerDividerY - kpiGap - kpiBandH;

  const gridY = trimmedSubtitle ? 160 : 138;
  const gridBottom = hasKpis ? kpiBandY - kpiGap : footerDividerY - 16;
  const gridH = Math.max(220, gridBottom - gridY);

  const photos = spec.photos.slice(0, 4);
  const slots = computePhotoCollageSlots(
    Math.max(1, photos.length),
    { x: padX, y: gridY, w: contentW, h: gridH },
    12,
  );

  slots.forEach((slot, idx) => {
    const photo = photos[idx];
    const asset = photoAssets[idx] ?? null;

    ctx.save();
    drawRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 14);
    ctx.clip();
    ctx.fillStyle = PALETTE.photoStage;
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);

    if (asset) {
      drawImageCover(ctx, asset, slot.x, slot.y, slot.w, slot.h);
    } else {
      ctx.fillStyle = "#1B1E16";
      ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
      ctx.font = `600 12px ${MONO_FONT}`;
      ctx.fillStyle = "rgba(242, 243, 238, 0.72)";
      ctx.textBaseline = "middle";
      const fallbackTag = `FIELD PHOTO ${idx + 1}`;
      const tagW = ctx.measureText(fallbackTag).width;
      ctx.fillText(fallbackTag, slot.x + (slot.w - tagW) / 2, slot.y + slot.h / 2 - 10);
      const fallbackText = photo?.caption?.trim() || spec.title;
      if (fallbackText) {
        ctx.font = `600 15px ${DISPLAY_FONT}`;
        ctx.fillStyle = "#F2F3EE";
        const line = wrapCanvasLines(ctx, fallbackText, slot.w - 36, 1)[0] || fallbackText;
        const lineW = ctx.measureText(line).width;
        ctx.fillText(line, slot.x + (slot.w - lineW) / 2, slot.y + slot.h / 2 + 14);
      }
    }

    const caption = photo?.caption?.trim();
    if (caption && asset) {
      ctx.font = `500 12px ${DISPLAY_FONT}`;
      const maxCapW = Math.max(80, slot.w - 36);
      const clipped = wrapCanvasLines(ctx, caption, maxCapW, 1)[0] || caption;
      const pillW = Math.min(slot.w - 20, Math.ceil(ctx.measureText(clipped).width + 20));
      const pillH = 26;
      const pillX = slot.x + 10;
      const pillY = slot.y + slot.h - pillH - 10;
      fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 999, "rgba(20, 22, 15, 0.78)");
      ctx.fillStyle = "#F6F6F2";
      ctx.textBaseline = "middle";
      ctx.fillText(clipped, pillX + 10, pillY + pillH / 2 + 0.5, pillW - 20);
    }
    ctx.restore();

    drawRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 14);
    ctx.strokeStyle = PALETTE.borderStrong;
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  if (hasKpis) {
    fillRoundedRect(ctx, padX, kpiBandY, contentW, kpiBandH, 14, PALETTE.surface, PALETTE.border, 1.2);
    const colW = contentW / kpis.length;
    kpis.forEach((kpi, idx) => {
      const colX = padX + idx * colW;
      if (idx > 0) {
        ctx.strokeStyle = PALETTE.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(colX, kpiBandY + 14);
        ctx.lineTo(colX, kpiBandY + kpiBandH - 14);
        ctx.stroke();
      }
      ctx.font = `600 11px ${MONO_FONT}`;
      ctx.fillStyle = PALETTE.meta;
      ctx.textBaseline = "top";
      ctx.fillText(kpi.label.toUpperCase(), colX + 20, kpiBandY + 14, colW - 36);

      ctx.font = `700 24px ${DISPLAY_FONT}`;
      ctx.fillStyle = PALETTE.ink;
      ctx.textBaseline = "top";
      ctx.fillText(kpi.value, colX + 20, kpiBandY + 34, colW - 36);
    });
  }

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || "IGNITE · SPARK",
    spec.brandName,
  );
}

function defaultCreateCanvas(width: number, height: number): HTMLCanvasElement {
  if (typeof document === "undefined") {
    throw new Error("Canvas rendering requires a browser document");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function eyebrowFor(spec: BrandedCardSpec): string {
  switch (spec.kind) {
    case "kpi-snapshot":
      return "Program Snapshot";
    case "weekly-summary":
      return "Weekly Brief";
    case "store-profile":
      return "Store Profile";
    case "field-photo":
      return "Field Proof";
    case "daypart-heatmap":
      return "Day × Time Matrix";
    case "msrp-strip":
      return "Retailer Price Dispersion";
    case "sku-quadrant":
      return "SKU Performance Quadrant";
    case "photo-collage":
      return "Activation Highlights";
    case "ranked-bars":
      return "Ranked Breakdown";
  }
}

function drawDashedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dash = 6,
  gap = 5,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist <= 0) return;
  const step = dash + gap;
  const ux = dx / dist;
  const uy = dy / dist;
  ctx.beginPath();
  for (let d = 0; d < dist; d += step) {
    const end = Math.min(d + dash, dist);
    ctx.moveTo(x1 + ux * d, y1 + uy * d);
    ctx.lineTo(x1 + ux * end, y1 + uy * end);
  }
  ctx.stroke();
}

function renderDaypartHeatmap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: DaypartHeatmapCardSpec,
): void {
  ctx.font = `700 34px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  ctx.fillText("Day × Time-of-Day Conversion", 52, 88);

  ctx.font = `500 15px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.secondary;
  ctx.fillText(spec.headline || spec.periodLabel, 52, 134);

  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const parts = ["Morning", "Midday", "Afternoon", "Evening"];
  const byKey = new Map<string, DaypartHeatmapCardCell>();
  let maxConv = 1;
  for (const c of spec.cells) {
    byKey.set(`${c.weekday}:${c.daypart}`, c);
    if (c.conversionPct != null && c.conversionPct > maxConv) {
      maxConv = c.conversionPct;
    }
  }

  const labelW = 136;
  const gridX = 52 + labelW;
  const gridY = 188;
  const gridW = width - 104 - labelW;
  const colGap = 10;
  const rowGap = 10;
  const colW = (gridW - colGap * (days.length - 1)) / days.length;
  const rowH = 92;

  ctx.font = `600 14px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.meta;
  ctx.textBaseline = "bottom";
  days.forEach((d, idx) => {
    const cx = gridX + idx * (colW + colGap);
    ctx.fillText(d.toUpperCase(), cx + 10, gridY - 10);
  });

  parts.forEach((part, rIdx) => {
    const ry = gridY + rIdx * (rowH + rowGap);
    ctx.font = `600 15px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    ctx.textBaseline = "middle";
    ctx.fillText(part, 52, ry + rowH / 2);

    days.forEach((_, dIdx) => {
      const cx = gridX + dIdx * (colW + colGap);
      const cell = byKey.get(`${dIdx}:${part}`);
      const conv = cell?.conversionPct ?? null;
      const ratio = conv != null ? Math.max(0.08, Math.min(1, conv / maxConv)) : 0;
      const fill =
        !cell || cell.recaps === 0
          ? PALETTE.surfaceMuted
          : ratio >= 0.75
            ? "#CBE581"
            : ratio >= 0.45
              ? "#E2F0BA"
              : "#F2F7E2";
      fillRoundedRect(ctx, cx, ry, colW, rowH, 12, fill, PALETTE.border, 1);

      if (cell && cell.recaps > 0) {
        ctx.font = `700 22px ${DISPLAY_FONT}`;
        ctx.fillStyle = PALETTE.ink;
        ctx.textBaseline = "top";
        ctx.fillText(
          conv != null ? `${conv.toFixed(0)}%` : "—",
          cx + 12,
          ry + 14,
          colW - 20,
        );
        ctx.font = `500 12px ${MONO_FONT}`;
        ctx.fillStyle = PALETTE.secondary;
        const sub =
          cell.unitsPerHour != null
            ? `${cell.unitsPerHour.toFixed(1)} u/hr · ${cell.recaps}`
            : `${cell.recaps} shifts`;
        ctx.fillText(sub, cx + 12, ry + 56, colW - 20);
      } else {
        ctx.font = `500 14px ${MONO_FONT}`;
        ctx.fillStyle = PALETTE.meta;
        ctx.textBaseline = "middle";
        ctx.fillText("—", cx + colW / 2 - 4, ry + rowH / 2);
      }
    });
  });

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || `${spec.periodLabel.toUpperCase()} · CONVERSION & VELOCITY`,
    spec.brandName,
  );
}

function renderMsrpStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: MsrpStripCardSpec,
): void {
  ctx.font = `700 34px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  ctx.fillText("Retailer Price Dispersion vs. MSRP", 52, 88);

  const refLabel =
    spec.targetMsrp != null
      ? `Target MSRP $${spec.targetMsrp.toFixed(2)} · ${spec.periodLabel}`
      : spec.overallMedian != null
        ? `Program Median $${spec.overallMedian.toFixed(2)} · ${spec.periodLabel}`
        : spec.periodLabel;
  ctx.font = `500 15px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.secondary;
  ctx.fillText(refLabel, 52, 134);

  const rows = spec.rows.slice(0, 8);
  const allPrices: number[] = [];
  if (spec.targetMsrp != null) allPrices.push(spec.targetMsrp);
  for (const r of rows) {
    if (r.minPrice != null) allPrices.push(r.minPrice);
    if (r.maxPrice != null) allPrices.push(r.maxPrice);
  }
  const minDomain = allPrices.length > 0 ? Math.max(0, Math.min(...allPrices) * 0.9) : 0;
  const maxDomain = allPrices.length > 0 ? Math.max(...allPrices) * 1.1 : 10;
  const span = Math.max(0.5, maxDomain - minDomain);

  const trackX = 330;
  const trackW = width - 52 - trackX - 130;
  const topY = 196;
  const rowH = 54;
  const toX = (p: number) => trackX + ((p - minDomain) / span) * trackW;

  const refVal = spec.targetMsrp ?? spec.overallMedian;
  if (refVal != null) {
    const rx = toX(refVal);
    ctx.strokeStyle = "#A8340F";
    ctx.lineWidth = 2;
    drawDashedLine(ctx, rx, topY - 14, rx, topY + rows.length * rowH, 6, 5);
    ctx.font = `600 12px ${MONO_FONT}`;
    ctx.fillStyle = "#A8340F";
    ctx.textBaseline = "bottom";
    ctx.fillText(
      `${spec.targetMsrp != null ? "MSRP" : "MEDIAN"} $${refVal.toFixed(2)}`,
      rx - 44,
      topY - 18,
    );
  }

  rows.forEach((r, idx) => {
    const cy = topY + idx * rowH + rowH / 2;
    ctx.font = `600 16px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.textBaseline = "middle";
    ctx.fillText(r.chain, 52, cy, 260);

    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(trackX, cy);
    ctx.lineTo(trackX + trackW, cy);
    ctx.stroke();

    if (r.minPrice != null && r.maxPrice != null) {
      const x1 = toX(r.minPrice);
      const x2 = Math.max(x1 + 6, toX(r.maxPrice));
      fillRoundedRect(ctx, x1, cy - 6, x2 - x1, 12, 6, "#CBE581", "#789828", 1);
    }
    if (r.medianPrice != null) {
      const mx = toX(r.medianPrice);
      fillRoundedRect(ctx, mx - 7, cy - 7, 14, 14, 7, PALETTE.ink, PALETTE.surface, 2);
      ctx.font = `700 14px ${MONO_FONT}`;
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText(`$${r.medianPrice.toFixed(2)}`, trackX + trackW + 18, cy);
    }
  });

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || "OBSERVED SHELF & RECEIPT UNIT PRICES",
    spec.brandName,
  );
}

function renderSkuQuadrant(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: SkuQuadrantCardSpec,
): void {
  ctx.font = `700 34px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  ctx.fillText("SKU Performance Quadrant", 52, 88);

  ctx.font = `500 15px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.secondary;
  ctx.fillText(
    `${spec.periodLabel} · Samples Reach vs. Conversion %`,
    52,
    134,
  );

  const plotX = 88;
  const plotY = 186;
  const plotW = width - 140;
  const plotH = 420;
  fillRoundedRect(ctx, plotX, plotY, plotW, plotH, 16, PALETTE.surface, PALETTE.border, 1.2);

  const items = spec.items.slice(0, 14);
  const maxSamples = Math.max(10, ...items.map((i) => i.samplesCount), (spec.medianSamples ?? 0) * 2);
  const maxConv = Math.max(25, ...items.map((i) => i.conversionPct ?? 0), (spec.medianConversionPct ?? 0) * 1.6);

  const midX =
    spec.medianSamples != null
      ? plotX + 40 + (spec.medianSamples / maxSamples) * (plotW - 80)
      : plotX + plotW / 2;
  const midY =
    spec.medianConversionPct != null
      ? plotY + plotH - 36 - (spec.medianConversionPct / maxConv) * (plotH - 72)
      : plotY + plotH / 2;

  ctx.strokeStyle = PALETTE.borderStrong;
  ctx.lineWidth = 1.5;
  drawDashedLine(ctx, midX, plotY + 14, midX, plotY + plotH - 14);
  drawDashedLine(ctx, plotX + 14, midY, plotX + plotW - 14, midY);

  ctx.font = `600 12px ${MONO_FONT}`;
  ctx.fillStyle = PALETTE.meta;
  ctx.textBaseline = "top";
  ctx.fillText("HIDDEN GEMS", plotX + 18, plotY + 16);
  ctx.fillText("WORKHORSE WINNERS", midX + 14, plotY + 16);
  ctx.fillText("SLOW MOVERS", plotX + 18, plotY + plotH - 28);
  ctx.fillText("TRAFFIC DRIVERS", midX + 14, plotY + plotH - 28);

  items.forEach((item) => {
    const px = plotX + 40 + (item.samplesCount / maxSamples) * (plotW - 80);
    const py =
      plotY +
      plotH -
      36 -
      ((item.conversionPct ?? 0) / maxConv) * (plotH - 72);
    const dotFill =
      item.quadrant === "workhorse_winner"
        ? "#65A30D"
        : item.quadrant === "hidden_gem"
          ? "#0284C7"
          : item.quadrant === "traffic_driver"
            ? "#D97706"
            : "#78716C";
    fillRoundedRect(ctx, px - 8, py - 8, 16, 16, 8, dotFill, PALETTE.surface, 2);
    ctx.font = `600 13px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.textBaseline = "middle";
    const shortName = item.productName.length > 22 ? `${item.productName.slice(0, 21)}…` : item.productName;
    ctx.fillText(shortName, Math.min(px + 12, plotX + plotW - 150), py);
  });

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || "SAMPLES POURED VS. TRIAL-TO-SALE CONVERSION",
    spec.brandName,
  );
}

function renderRankedBars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: RankedBarsCardSpec,
): void {
  const padX = 52;
  const contentW = width - padX * 2;

  ctx.font = `700 34px ${DISPLAY_FONT}`;
  ctx.fillStyle = PALETTE.ink;
  ctx.textBaseline = "top";
  drawWrappedText(ctx, spec.title || "Ranked Breakdown", padX, 88, contentW, 40, 1);

  const subtitleText =
    spec.subtitle?.trim() ||
    (spec.valueHeader?.trim() ? `${spec.valueHeader.trim()} · Top ranked breakdown` : "");
  if (subtitleText) {
    ctx.font = `500 15px ${MONO_FONT}`;
    ctx.fillStyle = PALETTE.secondary;
    drawWrappedText(ctx, subtitleText, padX, 134, contentW, 20, 1);
  }

  const cardX = padX;
  const cardY = 174;
  const cardW = contentW;
  const cardH = 496;
  fillRoundedRect(
    ctx,
    cardX,
    cardY,
    cardW,
    cardH,
    18,
    PALETTE.surface,
    PALETTE.border,
    1.2,
  );

  const rows = spec.rows.slice(0, 10);
  if (rows.length === 0) {
    ctx.font = `500 16px ${DISPLAY_FONT}`;
    ctx.fillStyle = PALETTE.meta;
    ctx.textBaseline = "middle";
    const emptyMsg = "No ranked rows in this window.";
    const ew = ctx.measureText(emptyMsg).width;
    ctx.fillText(emptyMsg, cardX + (cardW - ew) / 2, cardY + cardH / 2);
  } else {
    const maxVal = Math.max(
      1,
      ...rows.map((r) => (Number.isFinite(r.value) ? Math.max(0, r.value) : 0)),
    );
    const totalDenom =
      !spec.nonAdditive && typeof spec.total === "number" && spec.total > 0
        ? spec.total
        : !spec.nonAdditive
          ? rows.reduce(
              (sum, r) => sum + (Number.isFinite(r.value) ? Math.max(0, r.value) : 0),
              0,
            )
          : 0;

    let leaderIdx = -1;
    let leaderVal = -1;
    rows.forEach((r, idx) => {
      if (!r.quiet && Number.isFinite(r.value) && r.value > leaderVal) {
        leaderVal = r.value;
        leaderIdx = idx;
      }
    });

    const innerPadX = 24;
    const innerPadY = 22;
    const trackX = cardX + innerPadX;
    const trackW = cardW - innerPadX * 2;
    const rowGap = 8;
    const availH = cardH - innerPadY * 2;
    const rowH = Math.min(
      44,
      Math.max(30, Math.floor((availH - rowGap * (rows.length - 1)) / rows.length)),
    );
    const totalListH = rows.length * rowH + (rows.length - 1) * rowGap;
    const startY = cardY + Math.max(innerPadY, Math.floor((cardH - totalListH) / 2));

    rows.forEach((row, idx) => {
      const ry = startY + idx * (rowH + rowGap);
      const safeVal = Number.isFinite(row.value) ? Math.max(0, row.value) : 0;
      const fillRatio = Math.max(0.03, Math.min(1, safeVal / maxVal));
      const isLeader = idx === leaderIdx && safeVal > 0;

      // Subtle warm full-width row track
      fillRoundedRect(ctx, trackX, ry, trackW, rowH, 10, "#F7F6F1");

      // Proportional rounded fill bar
      const barW = Math.max(12, Math.round(trackW * fillRatio));
      const barFill = row.quiet
        ? "#F0EFE8"
        : isLeader
          ? PALETTE.upBg
          : "#E9E9E0";
      fillRoundedRect(ctx, trackX, ry, barW, rowH, 10, barFill);

      // Crisp left accent bar on leader row
      if (isLeader) {
        fillRoundedRect(ctx, trackX, ry, 5, rowH, 3, PALETTE.upInk);
      }

      const valueStr =
        row.valueFormatted?.trim() ||
        (Number.isFinite(row.value)
          ? Math.round(row.value).toLocaleString("en-US")
          : "—");
      const shareStr =
        row.sharePct != null && Number.isFinite(row.sharePct)
          ? `${row.sharePct.toFixed(1)}%`
          : !spec.nonAdditive && totalDenom > 0 && safeVal >= 0
            ? `${((safeVal / totalDenom) * 100).toFixed(1)}%`
            : row.secondary?.trim() || "";

      const cy = ry + rowH / 2 + 0.5;
      const rightEdge = trackX + trackW - 14;
      let labelRightLimit = rightEdge - 110;

      // Right-aligned % share (or secondary) column
      if (shareStr) {
        ctx.font = `500 13px ${MONO_FONT}`;
        ctx.fillStyle = PALETTE.secondary;
        ctx.textBaseline = "middle";
        const sw = ctx.measureText(shareStr).width;
        ctx.fillText(shareStr, rightEdge - sw, cy);
        labelRightLimit = rightEdge - Math.max(76, Math.ceil(sw) + 18);
      }

      // Direct tabular value
      ctx.font = `700 15px ${MONO_FONT}`;
      ctx.fillStyle = isLeader ? PALETTE.upInk : PALETTE.ink;
      ctx.textBaseline = "middle";
      const vw = ctx.measureText(valueStr).width;
      const valX = shareStr ? labelRightLimit - vw : rightEdge - vw;
      ctx.fillText(valueStr, valX, cy);

      // Left-aligned row label
      const labelX = trackX + 16;
      const maxLabelW = Math.max(120, valX - labelX - 18);
      ctx.font = `${row.quiet ? "400" : "600"} 15px ${DISPLAY_FONT}`;
      ctx.fillStyle = row.quiet ? PALETTE.secondary : PALETTE.ink;
      ctx.textBaseline = "middle";
      const clipped = wrapCanvasLines(ctx, row.label, maxLabelW, 1)[0] || row.label;
      ctx.fillText(clipped, labelX, cy, maxLabelW);
    });
  }

  drawFooter(
    ctx,
    width,
    height,
    spec.footerNote || "IGNITE · SPARK",
    spec.brandName,
  );
}

export async function renderBrandedCardCanvas(
  spec: BrandedCardSpec,
  options: RenderBrandedCardOptions = {},
): Promise<HTMLCanvasElement> {
  const dpr = options.dpr ?? 2;
  const allowExternal = options.allowExternalImages ?? true;
  const createCanvas = options.createCanvas ?? defaultCreateCanvas;
  const loadImage = options.loadImage ?? loadCorsSafeImage;
  const waitForFonts = options.waitForFonts ?? defaultWaitForFonts;

  const { width, height } = cardDimensionsFor(spec);
  const canvas = createCanvas(width * dpr, height * dpr);
  canvas.width = width * dpr;
  canvas.height = height * dpr;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable");
  }

  await waitForFonts();

  const logoUrls = allowExternal ? collectBrandLogoUrls(spec) : [];
  const [brandAsset, sparkAsset, photoAsset, collageAssets] = await Promise.all([
    allowExternal ? resolveFirstImage(logoUrls, loadImage) : Promise.resolve(null),
    loadImage(SPARK_LOGO_PATH, 2500),
    spec.kind === "field-photo" && allowExternal
      ? resolveFirstImage([spec.photoUrl, spec.fallbackPhotoUrl], loadImage)
      : Promise.resolve(null),
    spec.kind === "photo-collage" && allowExternal
      ? Promise.all(
          spec.photos
            .slice(0, 4)
            .map((p) => resolveFirstImage([p.url, p.fallbackUrl], loadImage)),
        )
      : Promise.resolve<Array<LoadedImageAsset | null>>([]),
  ]);

  try {
    ctx.save();
    ctx.scale(dpr, dpr);

    drawCardFrameAndHeader(
      ctx,
      width,
      height,
      spec,
      eyebrowFor(spec),
      brandAsset,
      sparkAsset,
    );

    if (spec.kind === "kpi-snapshot") {
      renderKpiSnapshot(ctx, width, height, spec);
    } else if (spec.kind === "weekly-summary") {
      renderWeeklySummary(ctx, width, height, spec);
    } else if (spec.kind === "store-profile") {
      renderStoreProfile(ctx, width, height, spec);
    } else if (spec.kind === "daypart-heatmap") {
      renderDaypartHeatmap(ctx, width, height, spec);
    } else if (spec.kind === "msrp-strip") {
      renderMsrpStrip(ctx, width, height, spec);
    } else if (spec.kind === "sku-quadrant") {
      renderSkuQuadrant(ctx, width, height, spec);
    } else if (spec.kind === "photo-collage") {
      renderPhotoCollage(ctx, width, height, spec, collageAssets);
    } else if (spec.kind === "ranked-bars") {
      renderRankedBars(ctx, width, height, spec);
    } else {
      renderFieldPhoto(ctx, width, height, spec, photoAsset);
    }

    ctx.restore();
  } finally {
    brandAsset?.cleanup?.();
    sparkAsset?.cleanup?.();
    photoAsset?.cleanup?.();
    for (const asset of collageAssets) {
      asset?.cleanup?.();
    }
  }

  return canvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Canvas PNG encoding returned null"));
        }
      }, "image/png");
    } catch (err) {
      reject(err);
    }
  });
}

function isTaintedCanvasError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  const msg = String((err as { message?: unknown }).message ?? "").toLowerCase();
  return name === "SecurityError" || msg.includes("tainted") || msg.includes("security");
}

export async function renderBrandedCardPng(
  spec: BrandedCardSpec,
  options: RenderBrandedCardOptions = {},
): Promise<Blob> {
  const canvas = await renderBrandedCardCanvas(spec, options);
  try {
    return await canvasToPngBlob(canvas);
  } catch (err) {
    if (options.allowExternalImages !== false && isTaintedCanvasError(err)) {
      const cleanCanvas = await renderBrandedCardCanvas(spec, {
        ...options,
        allowExternalImages: false,
      });
      return await canvasToPngBlob(cleanCanvas);
    }
    throw err;
  }
}

export function defaultDownloadPngBlob(blob: Blob, filename: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    throw new Error("Download requires browser document and URL");
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.style.display = "none";
  document.body?.appendChild(link);
  link.click();
  document.body?.removeChild(link);
  globalThis.setTimeout(() => {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      /* ignore */
    }
  }, 1500);
}

/**
 * Copies a crisp 2× retina PNG of `spec` to the clipboard using a synchronous
 * `new ClipboardItem({ "image/png": pngPromise })` (preserving Safari user
 * activation), falling back cleanly to downloading `<slug>-spark-card.png`.
 */
export async function copyOrDownloadBrandedCard(
  spec: BrandedCardSpec,
  deps: CopyBrandedCardDeps = {},
): Promise<BrandedCardCopyResult> {
  const filename = buildCardFilename(spec);
  const renderPng = deps.renderPng ?? ((s) => renderBrandedCardPng(s));

  // Start rendering synchronously inside the click tick BEFORE any `await`
  // so macOS/iOS Safari preserves transient user activation.
  const pngPromise = renderPng(spec);

  const clipboardWrite =
    deps.clipboardWrite ??
    (typeof navigator !== "undefined" && typeof navigator.clipboard?.write === "function"
      ? (items: ClipboardItem[]) => navigator.clipboard.write(items)
      : null);

  const createClipboardItem =
    deps.createClipboardItem ??
    (typeof ClipboardItem !== "undefined"
      ? (items: Record<string, Blob | PromiseLike<Blob>>) => new ClipboardItem(items)
      : null);

  const downloadBlob = deps.downloadBlob ?? defaultDownloadPngBlob;

  if (clipboardWrite && createClipboardItem) {
    try {
      const item = createClipboardItem({ "image/png": pngPromise });
      await clipboardWrite([item]);
      return { outcome: "copied", filename };
    } catch {
      // Clipboard blocked or unsupported in this context — fall through to PNG download.
    }
  }

  const blob = await pngPromise;
  downloadBlob(blob, filename);
  return { outcome: "downloaded", filename };
}

export const copyBrandedCard = copyOrDownloadBrandedCard;

/**
 * Renders and downloads a 2× retina PNG directly without attempting a clipboard write.
 */
export async function downloadBrandedCard(
  spec: BrandedCardSpec,
  deps: Pick<CopyBrandedCardDeps, "renderPng" | "downloadBlob"> = {},
): Promise<BrandedCardCopyResult> {
  const filename = buildCardFilename(spec);
  const renderPng = deps.renderPng ?? ((s) => renderBrandedCardPng(s));
  const downloadBlob = deps.downloadBlob ?? defaultDownloadPngBlob;
  const blob = await renderPng(spec);
  downloadBlob(blob, filename);
  return { outcome: "downloaded", filename };
}

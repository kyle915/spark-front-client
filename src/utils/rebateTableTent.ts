/**
 * Generates a print-ready 4×6" (1200×1600, 300 DPI) tasting-table QR tent card
 * PNG right in the browser from an existing QRCodeCanvas element — zero server
 * round-trips, zero extra dependencies.
 */

export interface RebateTableTentOptions {
  qrCanvas: HTMLCanvasElement;
  slug: string;
  brandName?: string | null;
  campaignName: string;
  headline?: string | null;
  rewardLabel: string;
  product?: string | null;
  shareUrl: string;
  accentColor?: string | null;
}

const WIDTH = 1200;
const HEIGHT = 1600;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(" ");
        let trimmed = rest;
        while (
          trimmed.length > 3 &&
          ctx.measureText(`${trimmed}…`).width > maxWidth
        ) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lines.push(rest === trimmed ? trimmed : `${trimmed}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function shortDisplayUrl(raw: string): string {
  return raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "rebate";
}

export function renderRebateTableTentDataUrl(
  opts: RebateTableTentOptions,
): string | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const ink = "#14160f";
  const muted = "#575c4f";
  const accent = (opts.accentColor || "").trim() || ink;

  // Warm paper canvas
  ctx.fillStyle = "#f9f8f3";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Double-rule editorial print frame
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, 44, 44, WIDTH - 88, HEIGHT - 88, 36);
  ctx.stroke();

  ctx.strokeStyle = "#d5d6ce";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 64, 64, WIDTH - 128, HEIGHT - 128, 26);
  ctx.stroke();

  // Brand kicker
  const kicker = (opts.brandName || "IN-STORE REBATE")
    .trim()
    .toUpperCase()
    .slice(0, 42);
  ctx.fillStyle = muted;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font =
    '700 28px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
  ctx.fillText(kicker, WIDTH / 2, 148);

  // Bold reward pill
  const rewardText = opts.rewardLabel.trim()
    ? `GET ${opts.rewardLabel.trim().toUpperCase()} BACK`
    : "CLAIM YOUR REBATE";
  ctx.font =
    '800 52px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const pillMetrics = ctx.measureText(rewardText);
  const pillW = Math.min(WIDTH - 200, Math.max(460, pillMetrics.width + 112));
  const pillH = 104;
  const pillX = (WIDTH - pillW) / 2;
  const pillY = 204;

  ctx.fillStyle = accent;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 52);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.fillText(rewardText, WIDTH / 2, pillY + pillH / 2 + 2);

  // Main headline
  const headlineText =
    (opts.headline || "").trim() ||
    (opts.campaignName || "").trim() ||
    "Try it today & get cash back";
  ctx.fillStyle = ink;
  ctx.font =
    '800 56px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const headlineLines = wrapLines(ctx, headlineText, WIDTH - 220, 2);
  let cursorY = 382;
  for (const line of headlineLines) {
    ctx.fillText(line, WIDTH / 2, cursorY);
    cursorY += 68;
  }

  // Product sub-line
  const productText = (opts.product || "").trim();
  if (productText) {
    ctx.fillStyle = muted;
    ctx.font =
      '500 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    const subLines = wrapLines(ctx, `Valid on ${productText}`, WIDTH - 240, 1);
    if (subLines[0]) {
      ctx.fillText(subLines[0], WIDTH / 2, cursorY + 8);
      cursorY += 46;
    }
  }

  // Centered crisp QR card with generous quiet zone
  const qrFrameSize = 620;
  const qrFrameX = (WIDTH - qrFrameSize) / 2;
  const qrFrameY = Math.max(545, cursorY + 24);

  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 32);
  ctx.fill();
  ctx.strokeStyle = "#d5d6ce";
  ctx.lineWidth = 3;
  ctx.stroke();

  const qrDrawSize = 532;
  const qrPad = (qrFrameSize - qrDrawSize) / 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    opts.qrCanvas,
    qrFrameX + qrPad,
    qrFrameY + qrPad,
    qrDrawSize,
    qrDrawSize,
  );
  ctx.imageSmoothingEnabled = true;

  // Scan caption
  const scanLabelY = qrFrameY + qrFrameSize + 58;
  ctx.fillStyle = ink;
  ctx.font =
    '700 28px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
  ctx.fillText("SCAN WITH YOUR PHONE CAMERA", WIDTH / 2, scanLabelY);

  // 3-step instructions bar
  const stepsY = Math.min(1375, scanLabelY + 84);
  const stepBoxX = 112;
  const stepBoxW = WIDTH - 224;
  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, stepBoxX, stepsY - 46, stepBoxW, 92, 20);
  ctx.fill();
  ctx.strokeStyle = "#e2e3dc";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.font =
    '600 25px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  ctx.fillText(
    "1. Buy in store   ·   2. Snap your receipt   ·   3. Paid via PayPal or Venmo",
    WIDTH / 2,
    stepsY + 2,
  );

  // URL footer
  ctx.fillStyle = muted;
  ctx.font =
    '600 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
  const urlLines = wrapLines(ctx, shortDisplayUrl(opts.shareUrl), WIDTH - 220, 1);
  ctx.fillText(urlLines[0] || opts.shareUrl, WIDTH / 2, HEIGHT - 108);

  return canvas.toDataURL("image/png");
}

export function downloadRebateTableTentPng(
  opts: RebateTableTentOptions,
): boolean {
  const dataUrl = renderRebateTableTentDataUrl(opts);
  if (!dataUrl) return false;
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `table-tent-${sanitizeSlug(opts.slug)}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

/**
 * Client-side 1-click Brand Visual Pack (`.zip`) bundler.
 *
 * Lazily loads `jszip` only when a brand or staff member clicks
 * "Download Visual Pack (.zip)", organizing SKU packshots, the Ideal Tasting
 * Table Setup reference card, the 16:9 Buyer Proof Pack cover banner, and the
 * 16:9 Retailer Shelf Placement Concept into clean presentation folders.
 */

import type JSZip from "jszip";

export interface BrandVisualPackSku {
  readonly id: string;
  readonly name: string;
  readonly imageUrl?: string | null;
}

export interface BrandVisualPackInput {
  readonly tenantName: string;
  readonly activeSkus: readonly BrandVisualPackSku[];
  readonly idealSetupImageUrl?: string | null;
  readonly pitchCoverImageUrl?: string | null;
  readonly shelfConceptImageUrl?: string | null;
}

export interface BrandVisualPackAssetEntry {
  readonly folder: string;
  readonly baseName: string;
  readonly label: string;
  readonly url: string;
  readonly fallbackExt: "png" | "jpg" | "webp";
}

export interface BrandVisualPackBuildResult {
  readonly zip: JSZip;
  readonly filename: string;
  readonly includedCount: number;
  readonly skippedCount: number;
  readonly totalCount: number;
  readonly includedPaths: readonly string[];
  readonly skippedLabels: readonly string[];
}

export interface BrandVisualPackDownloadResult {
  readonly filename: string;
  readonly includedCount: number;
  readonly skippedCount: number;
  readonly totalCount: number;
}

export interface BrandVisualPackOptions {
  readonly onProgress?: (
    completed: number,
    total: number,
    currentLabel: string,
  ) => void;
  readonly fetcher?: typeof fetch;
  readonly now?: Date;
}

function isFetchableUrl(url: string | null | undefined): url is string {
  const s = (url ?? "").trim();
  return (
    s.startsWith("https://") ||
    s.startsWith("http://") ||
    s.startsWith("/") ||
    s.startsWith("data:image/")
  );
}

export function sanitizePackSegment(raw: string, fallback = "Asset"): string {
  const cleaned = String(raw || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return cleaned || fallback;
}

export function buildBrandVisualPackFilename(
  tenantName: string,
  now: Date = new Date(),
): string {
  const slug = sanitizePackSegment(tenantName, "Brand");
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${slug}_Visual_Pack_${yyyy}-${mm}-${dd}.zip`;
}

export function detectImageExtension(
  bytes: Uint8Array,
  url?: string,
  contentType?: string | null,
): "png" | "jpg" | "webp" {
  // PNG magic header: 89 50 4E 47
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  // JPEG magic header: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }
  // WebP magic header: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("png")) return "png";
  if (ct.includes("webp")) return "webp";
  if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";

  const cleanUrl = (url || "").split("?")[0].toLowerCase();
  if (cleanUrl.endsWith(".png")) return "png";
  if (cleanUrl.endsWith(".webp")) return "webp";
  return "jpg";
}

export function collectBrandVisualPackEntries(
  input: BrandVisualPackInput,
): BrandVisualPackAssetEntry[] {
  const entries: BrandVisualPackAssetEntry[] = [];
  const usedSkuNames = new Map<string, number>();

  for (const sku of input.activeSkus) {
    if (!isFetchableUrl(sku.imageUrl)) continue;
    const rawBase = sanitizePackSegment(sku.name, `SKU_${sku.id}`);
    const seen = usedSkuNames.get(rawBase.toLowerCase()) ?? 0;
    usedSkuNames.set(rawBase.toLowerCase(), seen + 1);
    const baseName = seen === 0 ? rawBase : `${rawBase}_${seen + 1}`;
    entries.push({
      folder: "01_SKU_Packshots",
      baseName,
      label: sku.name || `SKU ${sku.id}`,
      url: sku.imageUrl.trim(),
      fallbackExt: "png",
    });
  }

  if (isFetchableUrl(input.idealSetupImageUrl)) {
    entries.push({
      folder: "02_Field_Merchandising",
      baseName: "Ideal_Tasting_Table_Setup",
      label: "Ideal Tasting Table Setup",
      url: input.idealSetupImageUrl.trim(),
      fallbackExt: "jpg",
    });
  }

  if (isFetchableUrl(input.pitchCoverImageUrl)) {
    entries.push({
      folder: "03_Buyer_Pitch_Assets",
      baseName: "Buyer_Proof_Pack_Cover_16x9",
      label: "Buyer Proof Pack Cover (16:9)",
      url: input.pitchCoverImageUrl.trim(),
      fallbackExt: "jpg",
    });
  }

  if (isFetchableUrl(input.shelfConceptImageUrl)) {
    entries.push({
      folder: "03_Buyer_Pitch_Assets",
      baseName: "Retailer_Shelf_Placement_Concept_16x9",
      label: "Retailer Shelf Placement Concept (16:9)",
      url: input.shelfConceptImageUrl.trim(),
      fallbackExt: "jpg",
    });
  }

  return entries;
}

export async function buildBrandVisualPackZip(
  input: BrandVisualPackInput,
  options: BrandVisualPackOptions = {},
): Promise<BrandVisualPackBuildResult> {
  const entries = collectBrandVisualPackEntries(input);
  const now = options.now ?? new Date();
  const filename = buildBrandVisualPackFilename(input.tenantName, now);
  const fetcher = options.fetcher ?? globalThis.fetch;

  const { default: JSZipCtor } = await import("jszip");
  const zip = new JSZipCtor();

  const includedPaths: string[] = [];
  const skippedLabels: string[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    options.onProgress?.(i, entries.length, entry.label);
    try {
      const resp = await fetcher(entry.url, {
        mode: "cors",
        credentials: "omit",
      });
      if (!resp.ok) {
        skippedLabels.push(`${entry.label} (HTTP ${resp.status})`);
        continue;
      }
      const buf = await resp.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.byteLength === 0) {
        skippedLabels.push(`${entry.label} (empty response)`);
        continue;
      }
      const ext = detectImageExtension(
        bytes,
        entry.url,
        resp.headers.get("content-type"),
      );
      const path = `${entry.folder}/${entry.baseName}.${ext || entry.fallbackExt}`;
      zip.file(path, bytes, { compression: "STORE" });
      includedPaths.push(path);
    } catch {
      skippedLabels.push(`${entry.label} (download unavailable)`);
    }
  }

  options.onProgress?.(entries.length, entries.length, "Finalizing archive");

  const readmeLines = [
    `${input.tenantName || "Brand"} — Spark Brand Visual Pack`,
    `Exported: ${now.toISOString()}`,
    `Included assets: ${includedPaths.length} of ${entries.length}`,
    "",
    "Folder Guide:",
    "  01_SKU_Packshots/        Transparent studio packshots & SKU product photos",
    "  02_Field_Merchandising/  Ideal Tasting Table Setup visual guide",
    "  03_Buyer_Pitch_Assets/   16:9 Buyer Proof Pack cover & retailer shelf placement concepts",
    "",
    "Included Files:",
    ...(includedPaths.length > 0
      ? includedPaths.map((p) => `  - ${p}`)
      : ["  (No visual assets could be bundled)"]),
  ];
  if (skippedLabels.length > 0) {
    readmeLines.push("", "Skipped Assets:");
    for (const label of skippedLabels) {
      readmeLines.push(`  - ${label}`);
    }
  }
  zip.file("README.txt", `${readmeLines.join("\n")}\n`, {
    compression: "DEFLATE",
  });

  return {
    zip,
    filename,
    includedCount: includedPaths.length,
    skippedCount: skippedLabels.length,
    totalCount: entries.length,
    includedPaths,
    skippedLabels,
  };
}

export async function downloadBrandVisualPackZip(
  input: BrandVisualPackInput,
  options: BrandVisualPackOptions = {},
): Promise<BrandVisualPackDownloadResult> {
  const result = await buildBrandVisualPackZip(input, options);
  if (result.totalCount === 0) {
    throw new Error(
      "No brand visuals are ready to pack yet. Add a SKU photo or generate a visual in Brand Visual Studio first.",
    );
  }
  if (result.includedCount === 0) {
    throw new Error(
      "Could not fetch brand visual images for download. Check your network connection and try again.",
    );
  }

  const blob = await result.zip.generateAsync({
    type: "blob",
    mimeType: "application/zip",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = result.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    filename: result.filename,
    includedCount: result.includedCount,
    skippedCount: result.skippedCount,
    totalCount: result.totalCount,
  };
}

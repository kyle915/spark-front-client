/**
 * Authenticated REST client for Spark's live in-app OpenAI Brand Kit Visual
 * Studio tools:
 * - GET  `/api/brand-kit/studio/status?tenantId=<id>`
 * - POST `/api/brand-kit/studio/sku-packshot`
 * - POST `/api/brand-kit/studio/sku-packshot/revert`
 * - POST `/api/brand-kit/studio/ideal-setup`
 * - POST `/api/brand-kit/studio/pitch-cover`
 * - POST `/api/brand-kit/studio/shelf-concept`
 */

export interface BrandKitStudioStatus {
  ok: boolean;
  available: boolean;
  configured: boolean;
  dailyCapExceeded: boolean;
  model: string;
  idealSetupImageUrl: string | null;
  idealSetupNote: string;
  pitchCoverImageUrl?: string | null;
  pitchCoverNote?: string;
  shelfConceptImageUrl?: string | null;
  shelfConceptNote?: string;
  shelfConceptFormat?: string;
  reason: string | null;
}

export interface SkuPackshotResult {
  ok: boolean;
  productId: string;
  productName: string;
  blobName: string;
  imageUrl: string | null;
  previousBlobName?: string | null;
  previousImageUrl?: string | null;
  model: string;
  estimatedCostUsd: number;
}

export interface RevertSkuPackshotResult {
  ok: boolean;
  productId: string;
  productName: string;
  blobName: string;
  imageUrl: string | null;
  replacedBlobName?: string | null;
}

export interface IdealTastingSetupResult {
  ok: boolean;
  blobName: string;
  imageUrl: string;
  note: string;
  model: string;
  skuCountReferenced: number;
  estimatedCostUsd: number;
}

export interface PitchCoverResult {
  ok: boolean;
  blobName: string;
  imageUrl: string;
  note: string;
  style?: string;
  model: string;
  skuCountReferenced: number;
  estimatedCostUsd: number;
}

export interface ShelfConceptResult {
  ok: boolean;
  blobName: string;
  imageUrl: string;
  note: string;
  retailFormat?: string;
  model: string;
  skuCountReferenced: number;
  estimatedCostUsd: number;
}

import { apiOrigin, requestJson } from "@/api/httpClient";

export async function fetchBrandKitStudioStatus(
  tenantId: string,
): Promise<BrandKitStudioStatus> {
  const url = `${apiOrigin()}/api/brand-kit/studio/status?tenantId=${encodeURIComponent(tenantId)}`;
  return requestJson<BrandKitStudioStatus>(
    url,
    { method: "GET" },
    { fallbackError: "Could not check Visual Studio status" },
  );
}

export async function generateSkuStudioPackshot(args: {
  tenantId: string;
  productId: string;
  file?: File | null;
  styleNotes?: string;
}): Promise<SkuPackshotResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/sku-packshot`;
  if (args.file) {
    const form = new FormData();
    form.append("tenantId", args.tenantId);
    form.append("productId", args.productId);
    if (args.styleNotes?.trim()) {
      form.append("styleNotes", args.styleNotes.trim());
    }
    form.append("file", args.file);
    return requestJson<SkuPackshotResult>(
      url,
      { method: "POST", body: form },
      { fallbackError: "Studio packshot generation failed" },
    );
  }
  return requestJson<SkuPackshotResult>(
    url,
    {
      method: "POST",
      body: JSON.stringify({
        tenantId: args.tenantId,
        productId: args.productId,
        styleNotes: args.styleNotes?.trim() || "",
      }),
    },
    { fallbackError: "Studio packshot generation failed" },
  );
}

export async function revertSkuStudioPackshot(args: {
  tenantId: string;
  productId: string;
  previousBlobName?: string | null;
}): Promise<RevertSkuPackshotResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/sku-packshot/revert`;
  return requestJson<RevertSkuPackshotResult>(
    url,
    {
      method: "POST",
      body: JSON.stringify({
        tenantId: args.tenantId,
        productId: args.productId,
        ...(args.previousBlobName ? { previousBlobName: args.previousBlobName } : {}),
      }),
    },
    { fallbackError: "Could not revert previous SKU photo" },
  );
}

export async function generateIdealTastingSetup(args: {
  tenantId: string;
  setupNotes?: string;
  tableStyle?: string;
}): Promise<IdealTastingSetupResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/ideal-setup`;
  return requestJson<IdealTastingSetupResult>(
    url,
    {
      method: "POST",
      body: JSON.stringify({
        tenantId: args.tenantId,
        setupNotes: args.setupNotes?.trim() || "",
        tableStyle: args.tableStyle?.trim() || "",
      }),
    },
    { fallbackError: "Ideal Tasting Table Setup generation failed" },
  );
}

export async function generatePitchCoverBanner(args: {
  tenantId: string;
  coverStyle?: string;
  coverNotes?: string;
}): Promise<PitchCoverResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/pitch-cover`;
  return requestJson<PitchCoverResult>(
    url,
    {
      method: "POST",
      body: JSON.stringify({
        tenantId: args.tenantId,
        coverStyle: args.coverStyle?.trim() || "",
        coverNotes: args.coverNotes?.trim() || "",
      }),
    },
    { fallbackError: "Buyer Proof Pack cover generation failed" },
  );
}

export async function generateRetailShelfConcept(args: {
  tenantId: string;
  retailFormat?: string;
  targetRetailer?: string;
  conceptNotes?: string;
}): Promise<ShelfConceptResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/shelf-concept`;
  return requestJson<ShelfConceptResult>(
    url,
    {
      method: "POST",
      body: JSON.stringify({
        tenantId: args.tenantId,
        retailFormat: args.retailFormat?.trim() || "",
        targetRetailer: args.targetRetailer?.trim() || "",
        conceptNotes: args.conceptNotes?.trim() || "",
      }),
    },
    { fallbackError: "Retailer shelf placement concept generation failed" },
  );
}

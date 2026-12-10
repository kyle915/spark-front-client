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

function apiOrigin(): string {
  try {
    return new URL(import.meta.env.VITE_GRAPHQL_ENDPOINT as string).origin;
  } catch {
    return "";
  }
}

function authHeader(): Record<string, string> {
  let token: string | null = null;
  try {
    token =
      typeof localStorage !== "undefined"
        ? localStorage.getItem("@token")
        : null;
  } catch {
    token = null;
  }
  return token ? { Authorization: `JWT ${token}` } : {};
}

async function parseErrorMessage(
  resp: Response,
  fallback: string,
): Promise<string> {
  try {
    const data = (await resp.json()) as { message?: string; error?: string };
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data?.error === "string" && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    /* non-JSON response */
  }
  return `${fallback} (${resp.status})`;
}

export async function fetchBrandKitStudioStatus(
  tenantId: string,
): Promise<BrandKitStudioStatus> {
  const url = `${apiOrigin()}/api/brand-kit/studio/status?tenantId=${encodeURIComponent(tenantId)}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) {
    throw new Error(
      await parseErrorMessage(resp, "Could not check Visual Studio status"),
    );
  }
  return (await resp.json()) as BrandKitStudioStatus;
}

export async function generateSkuStudioPackshot(args: {
  tenantId: string;
  productId: string;
  file?: File | null;
  styleNotes?: string;
}): Promise<SkuPackshotResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/sku-packshot`;
  let resp: Response;
  if (args.file) {
    const form = new FormData();
    form.append("tenantId", args.tenantId);
    form.append("productId", args.productId);
    if (args.styleNotes?.trim()) {
      form.append("styleNotes", args.styleNotes.trim());
    }
    form.append("file", args.file);
    resp = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...authHeader(),
      },
      body: form,
    });
  } else {
    resp = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...authHeader(),
      },
      body: JSON.stringify({
        tenantId: args.tenantId,
        productId: args.productId,
        styleNotes: args.styleNotes?.trim() || "",
      }),
    });
  }
  if (!resp.ok) {
    throw new Error(
      await parseErrorMessage(resp, "Studio packshot generation failed"),
    );
  }
  return (await resp.json()) as SkuPackshotResult;
}

export async function revertSkuStudioPackshot(args: {
  tenantId: string;
  productId: string;
  previousBlobName?: string | null;
}): Promise<RevertSkuPackshotResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/sku-packshot/revert`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...authHeader(),
    },
    body: JSON.stringify({
      tenantId: args.tenantId,
      productId: args.productId,
      ...(args.previousBlobName ? { previousBlobName: args.previousBlobName } : {}),
    }),
  });
  if (!resp.ok) {
    throw new Error(
      await parseErrorMessage(resp, "Could not revert previous SKU photo"),
    );
  }
  return (await resp.json()) as RevertSkuPackshotResult;
}

export async function generateIdealTastingSetup(args: {
  tenantId: string;
  setupNotes?: string;
  tableStyle?: string;
}): Promise<IdealTastingSetupResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/ideal-setup`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...authHeader(),
    },
    body: JSON.stringify({
      tenantId: args.tenantId,
      setupNotes: args.setupNotes?.trim() || "",
      tableStyle: args.tableStyle?.trim() || "",
    }),
  });
  if (!resp.ok) {
    throw new Error(
      await parseErrorMessage(
        resp,
        "Ideal Tasting Table Setup generation failed",
      ),
    );
  }
  return (await resp.json()) as IdealTastingSetupResult;
}

export async function generatePitchCoverBanner(args: {
  tenantId: string;
  coverStyle?: string;
  coverNotes?: string;
}): Promise<PitchCoverResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/pitch-cover`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...authHeader(),
    },
    body: JSON.stringify({
      tenantId: args.tenantId,
      coverStyle: args.coverStyle?.trim() || "",
      coverNotes: args.coverNotes?.trim() || "",
    }),
  });
  if (!resp.ok) {
    throw new Error(
      await parseErrorMessage(resp, "Buyer Proof Pack cover generation failed"),
    );
  }
  return (await resp.json()) as PitchCoverResult;
}

export async function generateRetailShelfConcept(args: {
  tenantId: string;
  retailFormat?: string;
  targetRetailer?: string;
  conceptNotes?: string;
}): Promise<ShelfConceptResult> {
  const url = `${apiOrigin()}/api/brand-kit/studio/shelf-concept`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...authHeader(),
    },
    body: JSON.stringify({
      tenantId: args.tenantId,
      retailFormat: args.retailFormat?.trim() || "",
      targetRetailer: args.targetRetailer?.trim() || "",
      conceptNotes: args.conceptNotes?.trim() || "",
    }),
  });
  if (!resp.ok) {
    throw new Error(
      await parseErrorMessage(
        resp,
        "Retailer shelf placement concept generation failed",
      ),
    );
  }
  return (await resp.json()) as ShelfConceptResult;
}

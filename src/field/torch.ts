export type FieldMarketingManager = {
  market: string;
  marketLabel: string;
  name: string;
  email: string;
  phone: string;
};

/** Strict Torch THC brand slugs (used for Torch-only defaults). */
const TORCH_BRANDS = new Set(["torch", "torch-thc", "keee-torch-thc"]);

/** Brands enabled for the Field Marketing Plans & Scorecard program. */
const FIELD_MARKETING_BRANDS = new Set([
  ...TORCH_BRANDS,
  "real-american-beer",
]);

/** Single source of truth for Torch-only fallback regional managers. */
export const TORCH_FALLBACK_MANAGERS: FieldMarketingManager[] = [
  {
    market: "miami",
    marketLabel: "Miami",
    name: "Alec Aparicio",
    email: "alec@torchdrinks.com",
    phone: "786-348-9538",
  },
  {
    market: "orlando",
    marketLabel: "Orlando",
    name: "Octavius Jefferson",
    email: "octavius@torchdrinks.com",
    phone: "772-646-2137",
  },
  {
    market: "houston",
    marketLabel: "Houston",
    name: "Victoria Quintana",
    email: "victoria@torchdrinks.com",
    phone: "979-575-1622",
  },
  {
    market: "austin-dallas",
    marketLabel: "Austin / Dallas",
    name: "Brittany Senglin",
    email: "brittany@torchdrinks.com",
    phone: "972-978-7253",
  },
];

export function isStrictTorchTenant(
  slug: string | null | undefined,
  requestUrlName?: string | null,
): boolean {
  return [slug, requestUrlName].some((value) =>
    TORCH_BRANDS.has((value || "").trim().toLowerCase()),
  );
}

export function isTorchTenant(
  slug: string | null | undefined,
  requestUrlName?: string | null,
): boolean {
  return [slug, requestUrlName].some((value) =>
    FIELD_MARKETING_BRANDS.has((value || "").trim().toLowerCase()),
  );
}

export const hasFieldMarketingProgram = isTorchTenant;

/** Build a tenant-scoped CSV export filename (never leaks another brand's slug). */
export function fieldMarketingCsvFilename(
  tenantSlug: string | null | undefined,
  stamp: string,
): string {
  const safeSlug = (tenantSlug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const safeStamp = (stamp || "all")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "all";
  return `${safeSlug || "brand"}-field-marketing-${safeStamp}.csv`;
}

const PREVIEW_MARKERS = [
  "[spark-preview]",
  "[rab-preview]",
  "rab-preview.walkup.spark",
  "preview.walkup.spark",
];

/** Detect records tagged by Spark's outbound-suppressed preview seeders. */
export function isPreviewRecord(text: string | null | undefined): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return PREVIEW_MARKERS.some((marker) => lower.includes(marker));
}

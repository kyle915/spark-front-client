/** Strict Torch THC brand slugs (used for Torch-only defaults). */
const TORCH_BRANDS = new Set(["torch", "torch-thc", "keee-torch-thc"]);

/** Brands enabled for the Field Marketing Plans & Scorecard program. */
const FIELD_MARKETING_BRANDS = new Set([
  ...TORCH_BRANDS,
  "real-american-beer",
]);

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

/**
 * Builds pre-filled "Book Repeat Demo" / "Book Visit" URLs from a shared recap,
 * client recap detail, reorder lead, or shelf out-of-stock alert.
 *
 * - Authenticated client/staff users land directly on `/requests/create?...`
 *   (which reads `venue`, `address`, `state`, and `notes` via `useSearchParams`).
 * - Unauthenticated public viewers on `/r/:token` land on the brand's public
 *   express booking form `/spark-form/:slug?...` (reading `venue`, `address`,
 *   and `notes`).
 */

export interface RepeatDemoHrefOptions {
  isAuthenticated?: boolean;
  requestUrlName?: string | null;
  tenantSlug?: string | null;
  storeName?: string | null;
  address?: string | null;
  state?: string | null;
  skuNames?: readonly (string | null | undefined)[];
  productIds?: readonly (string | null | undefined)[];
  sourceLabel?: string | null;
}

export function buildRepeatDemoHref(opts: RepeatDemoHrefOptions): string | null {
  const venue = (opts.storeName || "").trim();
  const address = (opts.address || "").trim();
  const state = (opts.state || "").trim();
  const cleanSkus = (opts.skuNames ?? [])
    .map((s) => (s || "").trim())
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 5);
  const cleanProductIds = (opts.productIds ?? [])
    .map((id) => (id || "").trim())
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .slice(0, 10);

  const source = (opts.sourceLabel || "recap").trim();
  const noteParts = [
    `Repeat demo requested from ${source}${venue ? ` at ${venue}` : ""}`,
  ];
  if (cleanSkus.length > 0) {
    noteParts.push(`Focus SKUs: ${cleanSkus.join(", ")}`);
  }

  const qs = new URLSearchParams();
  if (venue) qs.set("venue", venue);
  if (address) qs.set("address", address);
  if (opts.isAuthenticated && state) qs.set("state", state);
  if (cleanSkus.length > 0) qs.set("skus", cleanSkus.join(","));
  if (opts.isAuthenticated && cleanProductIds.length > 0) {
    qs.set("productIds", cleanProductIds.join(","));
  }
  qs.set("notes", noteParts.join(" · "));

  if (opts.isAuthenticated) {
    return `/requests/create?${qs.toString()}`;
  }

  const slug = (opts.requestUrlName || opts.tenantSlug || "").trim();
  if (!slug) return null;
  return `/spark-form/${encodeURIComponent(slug)}?${qs.toString()}`;
}

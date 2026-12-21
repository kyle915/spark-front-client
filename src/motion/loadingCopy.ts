/**
 * Shared accessible loading copy and slow-load threshold.
 *
 * Skeletons carry loading state visually without rotating phrases; after
 * `SLOW_LOAD_DELAY_MS`, `SparkWorkingIndicator` reveals `STILL_LOADING_LABEL`.
 */

export const SLOW_LOAD_DELAY_MS = 5000;
export const DEFAULT_LOADING_LABEL = "Loading";
export const STILL_LOADING_LABEL = "Still loading";

export function resolveLoadingLabel(label?: string | null): string {
  const cleaned = (label ?? "").trim();
  return cleaned || DEFAULT_LOADING_LABEL;
}

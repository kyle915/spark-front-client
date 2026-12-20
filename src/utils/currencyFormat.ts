export interface FormatUsdOptions {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  fallback?: string;
}

/**
 * Format a numeric value as US dollars, returning `fallback` (`"—"`) when
 * missing or non-finite.
 */
export function formatUsd(
  value: number | null | undefined,
  options?: FormatUsdOptions,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return options?.fallback ?? "—";
  }
  const min = options?.minimumFractionDigits ?? 2;
  const max = options?.maximumFractionDigits ?? min;
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
  })}`;
}

/**
 * Compact display code for an entity UUID/ID (e.g. `R-9A3F`, `REQ-4B12`).
 *
 * Strips non-alphanumeric characters before slicing the trailing 4 characters
 * so IDs ending in `-901` never format with a double hyphen (`R--901`).
 */
export function formatShortEntityCode(
  prefix: string,
  rawId: string | null | undefined,
  length = 4,
): string {
  const cleanPrefix = prefix.trim();
  const alnum = String(rawId ?? "")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase();
  if (!alnum) return cleanPrefix;
  const suffix = alnum.slice(-Math.max(1, length));
  return cleanPrefix ? `${cleanPrefix}-${suffix}` : suffix;
}

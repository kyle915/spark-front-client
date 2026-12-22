/** True for the bucket of rows with no name: "unknown", "Unknown market", "". */
export function isUnknownGroup(label: string | null | undefined): boolean {
  return /^(unknown\b.*)?$/i.test((label ?? "").trim());
}

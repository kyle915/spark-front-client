/**
 * Legacy `#approvals` and `#map` hash deep-links on `/client-dashboard`
 * redirect cleanly to their dedicated sidebar routes now that the duplicate
 * top tabs are consolidated.
 */
export function resolveClientDashboardLegacyHash(hash: string): string | null {
  const normalized = (hash || "").replace(/^#/, "").trim().toLowerCase();
  if (normalized === "approvals") return "/my-approvals";
  if (normalized === "map") return "/account-map";
  return null;
}

/** True for a link into the report sections, including the old Program Report tab. */
export function isReportHash(hash?: string): boolean {
  const id = (hash || "").replace(/^#/, "").trim().toLowerCase();
  return /^(program[-_]report|report(-.+)?)$/.test(id);
}

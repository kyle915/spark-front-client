export type ClientDashboardTabKey = "overview" | "performance";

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

export function readClientDashboardTabFromHash(
  hash?: string,
): ClientDashboardTabKey {
  const raw =
    hash ?? (typeof window !== "undefined" ? window.location.hash : "");
  const normalized = (raw || "").replace(/^#/, "").trim().toLowerCase();
  return normalized === "performance" ? "performance" : "overview";
}

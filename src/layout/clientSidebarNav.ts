export interface WorkspaceCapabilitySnapshot {
  isClient: boolean;
  workspaceRole?: string | null;
  contexts?: ReadonlyArray<{
    tenantUuid?: string | null;
    providerUuid?: string | null;
    workspaceRole?: string | null;
  }>;
  workspaceOverview?: {
    mode?: string | null;
    planTier?: string | null;
    viewerProviderUuid?: string | null;
    providers?: ReadonlyArray<{ isIgniteManaged?: boolean | null }> | null;
  } | null;
}

export const MULTI_AGENCY_SIDEBAR_PATHS: ReadonlySet<string> = new Set([
  "/workspace",
  "/imports",
  "/finance-queue",
]);

const PROVIDER_ROLES = new Set([
  "provider_manager",
  "provider_rep",
  "field_contributor",
]);

/**
 * Standard Ignite-managed clients (`mode === "managed"`, `planTier === "managed_sow"`,
 * no external providers / providerUuid) do not use multi-agency workspace tools.
 * Admins (`!isClient`) and pilot / self-serve / multi-agency workspaces always see them.
 */
export function shouldShowMultiAgencySidebarLinks(
  input: WorkspaceCapabilitySnapshot,
): boolean {
  if (!input.isClient) return true;

  if (
    input.workspaceRole &&
    PROVIDER_ROLES.has(input.workspaceRole.toLowerCase())
  ) {
    return true;
  }

  if (
    (input.contexts ?? []).some(
      (c) =>
        Boolean(c.providerUuid) ||
        (c.workspaceRole
          ? PROVIDER_ROLES.has(c.workspaceRole.toLowerCase())
          : false),
    )
  ) {
    return true;
  }

  const ov = input.workspaceOverview;
  if (!ov) return false;

  if (ov.viewerProviderUuid) return true;
  if (ov.mode && ov.mode.toLowerCase() !== "managed") return true;
  if (ov.planTier && ov.planTier.toLowerCase() !== "managed_sow") return true;

  const providers = ov.providers ?? [];
  if (
    providers.length > 1 ||
    providers.some((p) => p.isIgniteManaged === false)
  ) {
    return true;
  }

  return false;
}

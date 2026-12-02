export type StakeholderFilterMode = "all" | "multi" | "awaiting" | "active";

export interface DirectoryBrandRef {
  readonly tenantId: string;
  readonly tenantRelayId: string;
  readonly tenantUuid: string;
  readonly tenantName: string;
  readonly tenantSlug: string;
  readonly workspaceRole: string;
}

export interface DirectoryStakeholderItem {
  readonly userId: string;
  readonly userUuid: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly passwordSet: boolean;
  readonly lastLogin: string | null | undefined;
  readonly brands: ReadonlyArray<DirectoryBrandRef>;
}

export interface DirectoryBrandCountItem {
  readonly tenantId: string;
  readonly tenantRelayId: string;
  readonly tenantUuid: string;
  readonly tenantName: string;
  readonly stakeholderCount: number;
  readonly awaitingSignInCount: number;
  readonly activeCount: number;
}

export function formatStakeholderDisplayName(p: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}): string {
  const full = [p.firstName?.trim(), p.lastName?.trim()]
    .filter(Boolean)
    .join(" ");
  return full || p.email?.trim() || "(unnamed)";
}

export function isStakeholderAwaitingSignIn(p: {
  passwordSet?: boolean | null;
  lastLogin?: string | null;
}): boolean {
  return !p.lastLogin && !p.passwordSet;
}

export function filterClientDirectoryStakeholders<
  T extends DirectoryStakeholderItem,
>(
  stakeholders: ReadonlyArray<T>,
  opts: { search: string; mode: StakeholderFilterMode },
): T[] {
  const q = opts.search.trim().toLowerCase();
  return stakeholders.filter((s) => {
    if (opts.mode === "multi" && s.brands.length <= 1) return false;
    if (opts.mode === "awaiting" && !isStakeholderAwaitingSignIn(s)) {
      return false;
    }
    if (opts.mode === "active" && !s.lastLogin) return false;

    if (!q) return true;
    const fullName = formatStakeholderDisplayName(s).toLowerCase();
    if (fullName.includes(q)) return true;
    if ((s.email || "").toLowerCase().includes(q)) return true;
    return s.brands.some(
      (b) =>
        (b.tenantName || "").toLowerCase().includes(q) ||
        (b.tenantSlug || "").toLowerCase().includes(q),
    );
  });
}

export function buildBrandCountsLookup(
  counts: ReadonlyArray<DirectoryBrandCountItem>,
): Map<string, DirectoryBrandCountItem> {
  const map = new Map<string, DirectoryBrandCountItem>();
  for (const c of counts) {
    map.set(String(c.tenantId), c);
    map.set(String(c.tenantRelayId), c);
    if (c.tenantName) {
      map.set(`name:${c.tenantName.trim().toLowerCase()}`, c);
    }
  }
  return map;
}

import { emailGrantsIgniteAdmin, roleGrantsSparkAdminToggle } from "@/hooks/sparkRoleAccess";

/** The groups are only compared from this size up. */
const MIN_STORES = 5;
const MIN_DEMOS = 10;

export interface VisitOrdinalRow {
  readonly key: string;
  readonly visits: number;
  readonly uniqueStores: number;
  readonly unitsSold: number;
  readonly avgUnitsSold: number | null | undefined;
}

function hasRealSales(row: VisitOrdinalRow | undefined): row is VisitOrdinalRow & {
  avgUnitsSold: number;
} {
  if (!row || !row.avgUnitsSold || row.unitsSold <= 0) return false;
  // `visits` also counts demos with no sales recorded; units / average gives back
  // how many demos the average rests on.
  const demosWithSales = Math.round(row.unitsSold / row.avgUnitsSold);
  return (
    row.uniqueStores >= MIN_STORES &&
    row.visits >= MIN_DEMOS &&
    demosWithSales >= MIN_DEMOS
  );
}

/**
 * First against second visit, in the server's own figures. Later visits are left
 * out: the server averages them separately, and joining the averages would be a
 * number nobody measured.
 */
export function repeatVisitSentence(
  rows: ReadonlyArray<VisitOrdinalRow>,
): string | null {
  const first = rows.find((r) => r.key === "visit_1");
  const second = rows.find((r) => r.key === "visit_2");
  if (!hasRealSales(first) || !hasRealSales(second)) return null;
  return `Stores sold ${second.avgUnitsSold.toFixed(1)} units per demo on their second visit, against ${first.avgUnitsSold.toFixed(1)} on the first.`;
}

export interface StoreActionRow {
  readonly storeKey: string;
  readonly storeName: string;
  readonly state: string;
  readonly visitsCount: number;
  readonly unitsSold: number;
  readonly conversionPct: number | null | undefined;
  readonly bucket: string;
}

export interface RebookStore {
  storeKey: string;
  label: string;
  result: string;
}

/** Up to three stores the insights already recommend, best sellers first. */
export function pickRebookStores(
  rows: ReadonlyArray<StoreActionRow>,
): RebookStore[] {
  return rows
    .filter(
      (r) =>
        r.bucket === "scale_rebook" &&
        r.unitsSold > 0 &&
        r.conversionPct != null &&
        // Only keys the map knows. A chain's name alone could open another branch.
        /^[se]\d{1,18}$/.test(r.storeKey),
    )
    .slice(0, 3)
    .map((r) => ({
      storeKey: r.storeKey,
      label: [r.storeName, r.state].filter(Boolean).join(", "),
      result: [
        `${r.unitsSold.toLocaleString("en-US")} unit${r.unitsSold === 1 ? "" : "s"}`,
        `${(r.conversionPct ?? 0).toFixed(0)}% conversion`,
        `${r.visitsCount} demo${r.visitsCount === 1 ? "" : "s"}`,
      ].join(" · "),
    }));
}

/** Mirrors the server: the wave accepts the Client role and Ignite admins only. */
export function canCreateRequests(
  user:
    | { email?: string | null; role?: { name?: string | null } | null }
    | null
    | undefined,
): boolean {
  const role = user?.role?.name ?? "";
  return (
    emailGrantsIgniteAdmin(user?.email) ||
    roleGrantsSparkAdminToggle(role) ||
    role.trim().toLowerCase() === "client"
  );
}

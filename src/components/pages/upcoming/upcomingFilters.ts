import {
  resolveUpcomingStaffingReadiness,
} from "./upcomingBriefHelpers";

export type UpcomingHorizonDays = 7 | 14 | 30;

export const UPCOMING_HORIZONS: ReadonlyArray<{
  days: UpcomingHorizonDays;
  label: string;
}> = [
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
  { days: 30, label: "30 days" },
];

export type UpcomingAttentionFilter = "all" | "attention";

export function rowNeedsAttention(row: {
  statusSlug: string;
  hasAddress?: boolean;
  assignedBaCount?: number;
  confirmedBaCount?: number;
  openShiftsCount?: number;
  schedulingStatus?: string | null;
  requestType?: string | null;
}): boolean {
  if (
    row.statusSlug === "pending" ||
    row.statusSlug === "queue" ||
    row.hasAddress === false
  ) {
    return true;
  }
  const slug = (row.statusSlug || "").toLowerCase();
  if (slug === "cancelled" || slug === "canceled" || slug === "declined") {
    return false;
  }
  return resolveUpcomingStaffingReadiness(row) === "unstaffed";
}

export function filterUpcomingRows<
  T extends {
    name: string;
    location: string;
    statusSlug: string;
    hasAddress?: boolean;
    assignedBaCount?: number;
    confirmedBaCount?: number;
    openShiftsCount?: number;
    schedulingStatus?: string | null;
    requestType?: string | null;
    market?: string | null;
    stateCode?: string | null;
    productNames?: string[];
  },
>(
  rows: readonly T[],
  attention: UpcomingAttentionFilter,
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (attention === "attention" && !rowNeedsAttention(row)) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      row.name,
      row.location,
      row.market ?? "",
      row.stateCode ?? "",
      row.requestType ?? "",
      ...(row.productNames ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

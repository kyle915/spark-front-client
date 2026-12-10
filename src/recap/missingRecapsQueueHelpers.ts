import { walkupPhoneFromEmail } from "@/utils/clientSafeBaName";

/**
 * Pure filtering, severity tier counting, and SMS/Slack chase-note helpers
 * for `/recaps/missing` (`SparkRecapsMissing.tsx`).
 */

export type MissingRecapTierFilter =
  | "all"
  | "critical_72h"
  | "overdue_24h"
  | "unassigned"
  | "walkup_match";

export interface MissingRecapBaLike {
  readonly ambassadorEventUuid: string;
  readonly ambassadorUuid: string;
  readonly name: string;
  readonly email?: string | null;
}

export interface MissingRecapRowLike {
  readonly eventUuid: string;
  readonly eventName: string;
  readonly venue?: string | null;
  readonly address?: string | null;
  readonly stateCode?: string | null;
  readonly hoursOverdue?: number | null;
  readonly suggestedWalkupAttach?: {
    readonly orphanEventName: string;
    readonly orphanAddress?: string | null;
  } | null;
  readonly assignedAmbassadors: ReadonlyArray<MissingRecapBaLike>;
}

export interface MissingRecapTierCounts {
  all: number;
  critical_72h: number;
  overdue_24h: number;
  unassigned: number;
  walkup_match: number;
}

export function countMissingRecapTiers(
  rows: readonly MissingRecapRowLike[],
): MissingRecapTierCounts {
  let critical_72h = 0;
  let overdue_24h = 0;
  let unassigned = 0;
  let walkup_match = 0;

  for (const row of rows) {
    const hrs = row.hoursOverdue ?? 0;
    if (hrs >= 72) critical_72h += 1;
    if (hrs >= 24) overdue_24h += 1;
    if (row.assignedAmbassadors.length === 0) unassigned += 1;
    if (row.suggestedWalkupAttach != null) walkup_match += 1;
  }

  return {
    all: rows.length,
    critical_72h,
    overdue_24h,
    unassigned,
    walkup_match,
  };
}

export function filterMissingRecapRows<T extends MissingRecapRowLike>(
  rows: readonly T[],
  opts: {
    query: string;
    tier: MissingRecapTierFilter;
  },
): T[] {
  const q = opts.query.trim().toLowerCase();
  return rows.filter((row) => {
    const hrs = row.hoursOverdue ?? 0;
    switch (opts.tier) {
      case "critical_72h":
        if (hrs < 72) return false;
        break;
      case "overdue_24h":
        if (hrs < 24) return false;
        break;
      case "unassigned":
        if (row.assignedAmbassadors.length !== 0) return false;
        break;
      case "walkup_match":
        if (row.suggestedWalkupAttach == null) return false;
        break;
      case "all":
      default:
        break;
    }

    if (!q) return true;
    const baHay = row.assignedAmbassadors
      .map((ba) =>
        [
          ba.name,
          ba.email ?? "",
          ba.email ? walkupPhoneFromEmail(ba.email) ?? "" : "",
        ].join(" "),
      )
      .join(" ");
    const hay = [
      row.venue ?? "",
      row.eventName,
      row.address ?? "",
      row.stateCode ?? "",
      row.suggestedWalkupAttach?.orphanEventName ?? "",
      row.suggestedWalkupAttach?.orphanAddress ?? "",
      baHay,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

export function formatMissingRecapChaseNote(opts: {
  baName: string;
  venueLabel: string;
  shiftDateLabel: string;
  hoursOverdue?: number | null;
  stateCode?: string | null;
}): string {
  const firstName =
    opts.baName.trim().split(/\s+/)[0] || "there";
  const place = opts.stateCode
    ? `${opts.venueLabel} (${opts.stateCode})`
    : opts.venueLabel;
  const hrs = opts.hoursOverdue ?? null;
  const overdueTag =
    hrs != null && hrs >= 24
      ? ` (now ${Math.floor(hrs / 24)}d overdue)`
      : hrs != null && hrs > 0
        ? ` (now ${hrs}h overdue)`
        : "";

  return `Hi ${firstName} — quick reminder to submit your shift recap for ${place} on ${opts.shiftDateLabel}${overdueTag}. Reply here if you need your check-in link re-sent so we can close out the shift and approve payroll!`;
}

import { escapeCsvCell } from "@/public/pitch/pitchCsvExport";
import { formatUpcomingTimeRange } from "./upcomingHelpers";

export interface UpcomingBriefRow {
  uuid: string;
  name: string;
  date: string;
  startRaw: string | null;
  endRaw: string | null;
  location: string;
  status: string;
  statusSlug: string;
  source: "event" | "request";
  hasAddress?: boolean;
  assignedBaCount?: number;
  confirmedBaCount?: number;
  openShiftsCount?: number;
  schedulingStatus?: string | null;
  requestType?: string | null;
  market?: string | null;
  stateCode?: string | null;
  productNames?: string[];
}

export type UpcomingStaffingReadiness =
  | "confirmed"
  | "staffed"
  | "unstaffed"
  | "drop_only"
  | "pending"
  | "unknown";

const DROP_ONLY_RE = /drop|seed|ship|donation|merch/i;

export function isDropOnlyRequestType(requestType?: string | null): boolean {
  return Boolean(requestType && DROP_ONLY_RE.test(requestType));
}

export function resolveUpcomingStaffingReadiness(
  row: Pick<
    UpcomingBriefRow,
    | "statusSlug"
    | "assignedBaCount"
    | "confirmedBaCount"
    | "openShiftsCount"
    | "schedulingStatus"
    | "requestType"
  >,
): UpcomingStaffingReadiness {
  const slug = (row.statusSlug || "").toLowerCase();
  if (slug === "pending" || slug === "queue") return "pending";
  if (isDropOnlyRequestType(row.requestType)) return "drop_only";
  const open = row.openShiftsCount ?? 0;
  const confirmed = row.confirmedBaCount ?? 0;
  const assigned = row.assignedBaCount ?? 0;
  const sched = (row.schedulingStatus ?? "").toLowerCase();
  if (open > 0 || sched === "unstaffed") return "unstaffed";
  if (confirmed > 0) return "confirmed";
  if (assigned > 0 || sched === "staffed" || sched === "confirmed") {
    return "staffed";
  }
  if (
    row.assignedBaCount !== undefined ||
    row.confirmedBaCount !== undefined ||
    row.schedulingStatus
  ) {
    return "unstaffed";
  }
  return "unknown";
}

export function staffingReadinessLabel(
  row: Pick<
    UpcomingBriefRow,
    | "statusSlug"
    | "assignedBaCount"
    | "confirmedBaCount"
    | "openShiftsCount"
    | "schedulingStatus"
    | "requestType"
  >,
): string {
  const state = resolveUpcomingStaffingReadiness(row);
  if (state === "confirmed") {
    return row.confirmedBaCount && row.confirmedBaCount > 1
      ? `Confirmed (${row.confirmedBaCount})`
      : "Confirmed";
  }
  if (state === "staffed") {
    return row.assignedBaCount && row.assignedBaCount > 1
      ? `Staffed (${row.assignedBaCount})`
      : "Staffed";
  }
  if (state === "unstaffed") {
    return row.openShiftsCount && row.openShiftsCount > 0
      ? `Unstaffed (${row.openShiftsCount} open)`
      : "Unstaffed";
  }
  if (state === "drop_only") return "Drop / Seeding";
  if (state === "pending") return "Awaiting approval";
  return "—";
}

export function summarizeUpcomingReadiness(rows: readonly UpcomingBriefRow[]) {
  let confirmedOrStaffed = 0;
  let unstaffedOrOpen = 0;
  let pendingOrMissingAddress = 0;
  let openShiftsTotal = 0;

  for (const row of rows) {
    const state = resolveUpcomingStaffingReadiness(row);
    if (state === "confirmed" || state === "staffed") confirmedOrStaffed += 1;
    if (state === "unstaffed") unstaffedOrOpen += 1;
    openShiftsTotal += row.openShiftsCount ?? 0;
    const slug = (row.statusSlug || "").toLowerCase();
    if (slug === "pending" || slug === "queue" || row.hasAddress === false) {
      pendingOrMissingAddress += 1;
    }
  }

  return {
    total: rows.length,
    confirmedOrStaffed,
    unstaffedOrOpen,
    pendingOrMissingAddress,
    openShiftsTotal,
  };
}

export function buildUpcomingScheduleCsv(
  rows: readonly UpcomingBriefRow[],
): string {
  const headers = [
    "Date",
    "Time",
    "Event / Retailer",
    "Location",
    "Market",
    "State",
    "Tactic",
    "Products",
    "Staffing",
    "Assigned BAs",
    "Confirmed BAs",
    "Open Shifts",
    "Status",
    "Address Ready",
  ];
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    const t = formatUpcomingTimeRange(r.startRaw, r.endRaw);
    const timeRange = t.end ? `${t.startFull} - ${t.end}` : t.startFull;
    lines.push(
      [
        r.date,
        timeRange,
        r.name,
        r.location,
        r.market ?? "",
        r.stateCode ?? "",
        r.requestType ?? "",
        (r.productNames ?? []).join("; "),
        staffingReadinessLabel(r),
        r.assignedBaCount ?? "",
        r.confirmedBaCount ?? "",
        r.openShiftsCount ?? "",
        r.status || r.statusSlug,
        r.hasAddress === false ? "Missing" : "Yes",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function buildUpcomingScheduleBrief(
  rows: readonly UpcomingBriefRow[],
  horizonDays: number,
  scopeLabel?: string | null,
): string {
  const stats = summarizeUpcomingReadiness(rows);
  const scopePart = scopeLabel ? ` (${scopeLabel})` : "";
  const lines = [
    `Upcoming Schedule Brief — Next ${horizonDays} days${scopePart}`,
    `Total: ${stats.total} · Confirmed/Staffed: ${stats.confirmedOrStaffed} · Unstaffed/Open: ${stats.unstaffedOrOpen} · Needs Approval/Address: ${stats.pendingOrMissingAddress}`,
    "",
  ];
  const cap = 25;
  for (const r of rows.slice(0, cap)) {
    const t = formatUpcomingTimeRange(r.startRaw, r.endRaw);
    const timeStr = t.end ? `${t.start}–${t.end}` : t.start;
    const market = [r.market, r.stateCode].filter(Boolean).join(", ");
    const readiness = staffingReadinessLabel(r);
    const flags: string[] = [];
    if (r.statusSlug === "pending" || r.statusSlug === "queue") {
      flags.push("Needs approval");
    }
    if (r.hasAddress === false) flags.push("Needs address");
    const suffix = [
      market || null,
      readiness !== "—" ? readiness : null,
      ...flags,
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(
      `• ${r.date} ${timeStr ? `${timeStr} ` : ""}— ${r.name}${suffix ? ` (${suffix})` : ""}`,
    );
  }
  if (rows.length > cap) {
    lines.push(`…and ${rows.length - cap} more activations.`);
  }
  return lines.join("\n");
}

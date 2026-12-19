/** Pure helpers for summarizing and closing out no-show backup cascade alerts. */

export const ACTIVE_CASCADE_STATUSES = new Set(["open", "dispatched"]);

export type CascadeCloseStatus = "covered" | "dismissed" | "resolved";

export interface CascadeAlertLike {
  uuid: string;
  eventUuid?: string | null;
  eventName?: string | null;
  tenantName?: string | null;
  triggerReason?: string | null;
  status: string;
  minutesPastStart?: number | null;
  notifiedBackupBas?: unknown;
  deliveryAudit?: unknown;
  notes?: string | null;
  dispatchedAt?: string | null;
  createdAt?: string | null;
}

export interface CascadeAlertSummary {
  status: string;
  notifiedCount: number;
  rescueCount: number;
  claimedByName: string | null;
}

export function isActiveCascadeAlert(
  alert: Pick<CascadeAlertLike, "status"> | null | undefined,
): boolean {
  if (!alert?.status) return false;
  return ACTIVE_CASCADE_STATUSES.has(alert.status.trim().toLowerCase());
}

export function filterActiveCascadeAlerts<T extends CascadeAlertLike>(
  alerts: ReadonlyArray<T | null | undefined>,
): T[] {
  const out: T[] = [];
  for (const a of alerts) {
    if (a && isActiveCascadeAlert(a)) {
      out.push(a);
    }
  }
  return out;
}

export function summarizeCascadeAlert(
  alert: CascadeAlertLike,
): CascadeAlertSummary {
  const notified = Array.isArray(alert.notifiedBackupBas)
    ? (alert.notifiedBackupBas as Array<Record<string, unknown> | null>)
    : [];
  const rescueCount = notified.filter((row) => Boolean(row?.rescueUrl)).length;
  const audit =
    alert.deliveryAudit && typeof alert.deliveryAudit === "object"
      ? (alert.deliveryAudit as Record<string, unknown>)
      : null;
  const claimedByName =
    typeof audit?.claimedByName === "string" && audit.claimedByName.trim()
      ? audit.claimedByName.trim()
      : null;
  return {
    status: alert.status,
    notifiedCount: notified.length,
    rescueCount,
    claimedByName,
  };
}

export function formatCascadeStatusLabel(status: string): string {
  const clean = status.trim().toLowerCase();
  switch (clean) {
    case "open":
      return "Open";
    case "dispatched":
      return "Dispatched";
    case "covered":
      return "Covered";
    case "resolved":
      return "Resolved";
    case "dismissed":
      return "Dismissed";
    default:
      return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : "Alert";
  }
}

export function formatCascadeTriggerReason(
  reason: string | null | undefined,
): string {
  const clean = (reason ?? "").replace(/_/g, " ").trim();
  if (!clean) return "No-show backup cascade";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

import { commitMutation, type IEnvironment } from "relay-runtime";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import type { TrackerListQuery as TrackerListQueryType } from "@api/queries/__generated__/TrackerListQuery.graphql";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import { territoryFilterArgs, type ActiveTerritoryScope } from "@/store/territoryStore";
import { pickHourMinute } from "@/utils/venueTimezone";
import { isRecapDue } from "../lib/recapDue";
import {
  trackerDateRangeToServer,
  trackerSortToServer,
  trackerStatusToServer,
  type TrackerCustomRange,
  type TrackerDateRange,
} from "@/requests/masterTrackerFilters";

export function commitApproveRequest(
  environment: IEnvironment,
  id: string,
): Promise<{ success: boolean; message: string }> {
  return new Promise((resolve) => {
    commitMutation<ApproveRequestMutationType>(environment, {
      mutation: ApproveRequestMutation,
      variables: { input: { id } },
      onCompleted: (res, errors) => {
        if (errors?.length) {
          resolve({
            success: false,
            message:
              errors[0]?.message || "Couldn't approve — please try again.",
          });
          return;
        }
        const payload = res?.approveRequest;
        resolve({
          success: Boolean(payload?.success),
          message: payload?.message || "",
        });
      },
      onError: (err) => {
        resolve({
          success: false,
          message: err?.message || "Couldn't approve — please try again.",
        });
      },
    });
  });
}

// The STAFFING select carries two kinds of value: the request's own
// scheduling status, and whether its event has an ambassador on it.
export const STAFFING_UNSTAFFED = "__unstaffed";
export const STAFFING_STAFFED = "__staffed";
export const isSchedulingStatus = (v: string) =>
  v !== "all" && !v.startsWith("__");
export const staffingFlag = (v: string): boolean | null =>
  v === STAFFING_UNSTAFFED ? true : v === STAFFING_STAFFED ? false : null;

export const STATUS_DOT_COLOR: Record<string, string> = {
  done: "var(--spark-ok-ink)",
  scheduled: "var(--spark-sky)",
  approved: "var(--spark-purple)",
  queue: "var(--spark-amber)",
  pending: "var(--spark-orange)",
  declined: "var(--spark-text-meta)",
};

export const STATUS_LABEL: Record<string, string> = {
  done: "Done",
  scheduled: "Scheduled",
  approved: "Approved",
  queue: "Queue for Ignite",
  pending: "Pending",
  declined: "Declined",
};

// Friendly export labels for the two-value schedulingStatus metadata.
export const SCHEDULING_LABEL: Record<string, string> = {
  already_scheduled: "Already scheduled with the account",
  needs_scheduling: "Needs scheduling by Ignite",
};

// "Active" = anything not yet completed. Default landing for admins.
// Status slugs sent server-side via masterTrackerFilters.ts.
export const STATUS_FILTERS: {
  key: string;
  label: string;
  dotColor?: string;
}[] = [
  { key: "active", label: "Active" },
  { key: "pending", label: "Pending", dotColor: "var(--spark-orange)" },
  { key: "queue", label: "Queue", dotColor: "var(--spark-amber)" },
  { key: "approved", label: "Approved", dotColor: "var(--spark-purple)" },
  { key: "scheduled", label: "Scheduled", dotColor: "var(--spark-sky)" },
  { key: "done", label: "Done", dotColor: "var(--spark-ok-ink)" },
  { key: "all", label: "All" },
];

export type RecapStatus = "submitted" | "due" | "none";

export type TrackerHeaderSortMode =
  | "date-desc"
  | "date-asc"
  | "venue"
  | "venue-desc"
  | "status"
  | "status-desc";

export function toServerSortMode(
  mode: TrackerHeaderSortMode,
): "date-desc" | "date-asc" | "venue" | "status" {
  if (mode === "venue-desc") return "venue";
  if (mode === "status-desc") return "status";
  return mode;
}

export type PlanOption = {
  id: string;
  uuid: string;
  name: string;
  requestCount: number;
};

export type Row = {
  uuid: string;
  id: string;
  date: string;
  dateLabel: string;
  // Raw venue-local HH:MM strings used to seed inline quick-edit inputs.
  startTime: string;
  endTime: string;
  // Requested demo/event window from Request.startTime / endTime.
  // Empty string when the request has no start/end (rare legacy rows).
  timeLabel: string;
  statusSlug: string;
  market: string;
  venue: string;
  address: string;
  type: string;
  // Selected SKUs/products on the request (distinct names), shown as a
  // muted sub-line under the activation type. Empty when none selected.
  skus: string[];
  // Shift-swap activity: count of still-open (unclaimed) dropped slots, and
  // a human tooltip of who dropped / who grabbed each.
  openShiftsOpen: number;
  openShiftsTotal: number;
  openShiftsTooltip: string;
  eventUuid: string | null;
  eventId: string | null;
  eventDate: string | null;
  eventAddress: string | null;
  // UUID of the event that actually holds recaps (legacy or custom).
  // The list counts recaps across ALL of a request's events, but the
  // singular `event` (lowest-id) may be recap-less — clicking a "N
  // RECAP" row should land on the event that shows the recap. null when
  // no event on the request has any recap.
  recapEventUuid: string | null;
  // Aggregate of the request's events + recaps for the chip:
  //   "submitted" → at least one event has at least one recap
  //   "due"       → events scheduled but no recaps yet
  //   "none"      → no events scheduled yet (request still pending)
  recapStatus: RecapStatus;
  recapCount: number;
  // Two-value metadata: "already_scheduled" | "needs_scheduling" | "".
  schedulingStatus: string;
  // Torch form: true / false / null when the tenant doesn't collect it.
  isNonActiveProductRequired: boolean | null;
  // BA staffing on the linked event: assigned = invited + confirmed,
  // confirmed = the subset that accepted. Drives the per-row "BA
  // assigned" chip in the status column.
  assignedBa: number;
  confirmedBa: number;
  // Activation Plan this request belongs to (null when unplanned).
  planId: string | null;
  planName: string | null;
  // Assigned RMM (typo preserved from GraphQL: rmmAsigned). Used for
  // "By RMM" group headers; empty label when unassigned.
  rmmId: string | null;
  rmmLabel: string;
};

export const parseCalendarDate = (
  iso: string | null | undefined,
): Date | null => {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const pickIsoDate = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : raw.trim() || null;
};

export const fmtDateLabel = (raw: string | null | undefined) => {
  if (!raw) return "—";
  const d = parseCalendarDate(raw);
  if (!d) return raw;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

export const fmtTimeRange = (
  start: string | null | undefined,
  end: string | null | undefined,
) => {
  // Backend returns a full naive ISO ("2026-05-30T14:30:00") in the
  // venue's local timezone. Extract HH:MM by regex instead so the same
  // call works whether the backend sends time-only or a full datetime.
  const tone = (raw: string) => {
    const m = raw.match(/(?:^|T)(\d{2}):(\d{2})/);
    if (!m) return raw;
    const hh = parseInt(m[1], 10);
    const mm = m[2];
    if (!Number.isFinite(hh)) return raw;
    const ampm = hh >= 12 ? "p" : "a";
    const h12 = ((hh + 11) % 12) + 1;
    return mm && mm !== "00" ? `${h12}:${mm}${ampm}` : `${h12}${ampm}`;
  };
  if (!start && !end) return "";
  if (start && end) return `${tone(start)}–${tone(end)}`;
  return tone(start ?? end ?? "");
};

export type Mentionable = { id: string; name: string; email: string };

// Fallback roster used only when the live admin lookup hasn't loaded
// yet or returns nothing. Real admins come from the UsersQuery below.
export const ADMIN_ROSTER_FALLBACK: Mentionable[] = [
  { id: "kyle", name: "Kyle Christiansen", email: "kyle@igniteproductions.co" },
];

export const RMM_ROSTER_PAGE_SIZE = 100;

export const adminsFromUsersPage = (
  data: UsersQueryType["response"] | null | undefined,
): Mentionable[] => {
  const rows = (data?.users?.edges ?? [])
    .map((e) => e?.node)
    .filter((n): n is NonNullable<typeof n> => Boolean(n));
  return rows
    .filter((u) => {
      const role = (u.role?.name ?? "").toLowerCase();
      return role === "admin" || role === "spark-admin";
    })
    .map<Mentionable>((u) => ({
      id: String(u.id),
      name:
        [u.firstName, u.lastName].filter(Boolean).join(" ") ||
        u.email ||
        "Admin",
      email: u.email ?? "",
    }))
    .filter((m) => m.email);
};

export const fmtGroupHeading = (raw: string): string => {
  if (!raw) return "Undated";
  const d = parseCalendarDate(raw);
  if (!d) return raw;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

export type TrackerGroupBy = "none" | "date" | "rmm";

export const UNASSIGNED_RMM_LABEL = "Unassigned RMM";

export const rmmGroupKey = (r: Row): string => r.rmmId ?? "";
export const rmmGroupHeading = (r: Row): string =>
  r.rmmLabel.trim() || UNASSIGNED_RMM_LABEL;

/**
 * The human-facing request number shown in the request view + approval
 * emails: "REQ-" + the last 4 chars of the request id, uppercased. Kept in
 * one place so the tracker's search + row label match SparkRequestView
 * (`REQ-${String(request.id).slice(-4).toUpperCase()}`) exactly.
 */
export const reqCodeOf = (id: string): string => id.slice(-4).toUpperCase();

export const TRACKER_PAGE_SIZE = 50;

export const parseReqNeedle = (search: string): string | null => {
  const m = search.trim().match(/^req[-\s]*([a-z0-9]{1,4})$/i);
  return m ? m[1].toUpperCase() : null;
};

/** The pinned territory, narrowed to the one retailer in the address when there is one. */
export const trackerTerritoryArgs = (
  scope: ActiveTerritoryScope,
  chain: string | null,
): ReturnType<typeof territoryFilterArgs> => ({
  ...territoryFilterArgs(scope),
  ...(chain ? { chains: [chain] } : {}),
});

export const buildTrackerCountsFilters = ({
  tenantId,
  rmmFilter,
  dateRange,
  customRange,
  territoryArgs,
  schedulingFilter,
  marketFilter,
  planId,
  reqNeedle,
}: {
  tenantId: string;
  rmmFilter: string;
  dateRange: TrackerDateRange;
  customRange: TrackerCustomRange | null;
  territoryArgs: ReturnType<typeof territoryFilterArgs>;
  schedulingFilter: string;
  marketFilter: string;
  planId: string | null;
  reqNeedle: string | null;
}) => {
  const dateBounds = reqNeedle
    ? {}
    : trackerDateRangeToServer(dateRange, customRange);
  return {
    tenantId,
    rmmAsigned: rmmFilter === "all" ? null : rmmFilter,
    ...dateBounds,
    ...territoryArgs,
    // Status intentionally omitted — trackerStatusCounts ignores it
    // server-side too, but don't send a chip filter that could confuse
    // future schema changes.
    schedulingStatus:
      reqNeedle || !isSchedulingStatus(schedulingFilter)
        ? null
        : schedulingFilter,
    unstaffed: reqNeedle ? null : staffingFlag(schedulingFilter),
    stateCode: reqNeedle || marketFilter === "all" ? null : marketFilter,
    activationPlanId: reqNeedle || !planId ? null : planId,
  };
};

export const buildTrackerListFilters = ({
  tenantId,
  rmmFilter,
  dateRange,
  customRange,
  activeStatus,
  sortMode,
  territoryArgs,
  schedulingFilter,
  marketFilter,
  planId,
  reqNeedle,
}: {
  tenantId: string | null;
  rmmFilter: string;
  dateRange: TrackerDateRange;
  customRange: TrackerCustomRange | null;
  activeStatus: string;
  sortMode: TrackerHeaderSortMode;
  territoryArgs: ReturnType<typeof territoryFilterArgs>;
  schedulingFilter: string;
  marketFilter: string;
  planId: string | null;
  reqNeedle: string | null;
}) => {
  if (!tenantId) return null;
  const dateBounds = reqNeedle
    ? {}
    : trackerDateRangeToServer(dateRange, customRange);
  const statusBounds = reqNeedle ? {} : trackerStatusToServer(activeStatus);
  const sortBounds = reqNeedle
    ? {}
    : trackerSortToServer(toServerSortMode(sortMode));
  return {
    tenantId,
    rmmAsigned: rmmFilter === "all" ? null : rmmFilter,
    ...dateBounds,
    ...statusBounds,
    ...sortBounds,
    ...territoryArgs,
    schedulingStatus:
      reqNeedle || !isSchedulingStatus(schedulingFilter)
        ? null
        : schedulingFilter,
    unstaffed: reqNeedle ? null : staffingFlag(schedulingFilter),
    stateCode: reqNeedle || marketFilter === "all" ? null : marketFilter,
    activationPlanId: reqNeedle || !planId ? null : planId,
  };
};

export type TrackerRequestNode = NonNullable<
  NonNullable<
    NonNullable<TrackerListQueryType["response"]["requests"]>["edges"]
  >[number]
>["node"];

export const mapTrackerNodeToRow = (
  n: TrackerRequestNode | null | undefined,
): Row | null => {
  if (!n) return null;
  const market = n.market ?? "";
  const recapCount = n.recapsFiledCount ?? 0;
  // Prefer startTime's calendar date (which carries the venue's local
  // offset) before date so a UTC-serialized date never shifts by a day.
  const activationDate =
    pickIsoDate(n.event?.startTime) ||
    pickIsoDate(n.startTime) ||
    pickIsoDate(n.event?.date) ||
    pickIsoDate(n.date) ||
    null;
  const recapStatus: RecapStatus =
    (n.eventsCount ?? 0) === 0
      ? "none"
      : recapCount > 0
        ? "submitted"
        : n.recapDismissed
          ? // Staff dismissed it on Missing recaps: no recap is owed.
            "none"
          : isRecapDue(activationDate, 30)
            ? "due"
            : "none";
  return {
    uuid: String(n.uuid),
    id: String(n.id),
    date: activationDate ?? "",
    dateLabel: fmtDateLabel(activationDate),
    startTime: n.startTime ? pickHourMinute(n.startTime) : "",
    endTime: n.endTime ? pickHourMinute(n.endTime) : "",
    // Requested window on the Request row (spark-form / Create Request),
    // not event clock-in/out or BA shift times.
    timeLabel: fmtTimeRange(n.startTime, n.endTime),
    statusSlug: (n.status?.slug ?? n.status?.name ?? "pending")
      .toString()
      .toLowerCase(),
    market: market || "—",
    venue: n.retailer?.name ?? n.name ?? "—",
    address: n.address ?? "",
    type: n.requestType?.name ?? "—",
    skus: (n.productNames ?? [])
      .map((s) => (s ?? "").trim())
      .filter((s) => s.length > 0),
    openShiftsOpen: n.openShiftsOpen ?? 0,
    openShiftsTotal: n.openShiftsTotal ?? 0,
    openShiftsTooltip: n.openShiftsTooltip ?? "",
    eventUuid: n.event?.uuid ? String(n.event.uuid) : null,
    eventId: n.event?.id ? String(n.event.id) : null,
    eventDate: activationDate ? String(activationDate) : null,
    eventAddress: n.address ? String(n.address) : null,
    recapEventUuid: n.recapEventUuid ? String(n.recapEventUuid) : null,
    recapStatus,
    recapCount,
    schedulingStatus: n.schedulingStatus ?? "",
    isNonActiveProductRequired: n.isNonActiveProductRequired ?? null,
    assignedBa: n.event?.assignedAmbassadorsCount ?? 0,
    confirmedBa: n.event?.confirmedAmbassadorsCount ?? 0,
    planId: n.activationPlan?.id ? String(n.activationPlan.id) : null,
    planName: n.activationPlan?.name ? String(n.activationPlan.name) : null,
    rmmId: n.rmmAsigned?.id ? String(n.rmmAsigned.id) : null,
    rmmLabel: n.rmmAsigned
      ? [n.rmmAsigned.firstName, n.rmmAsigned.lastName]
          .filter(Boolean)
          .join(" ")
          .trim() || UNASSIGNED_RMM_LABEL
      : UNASSIGNED_RMM_LABEL,
  };
};

export function buildTrackerCsvContent(rows: ReadonlyArray<Row>): string {
  const header = [
    "Date",
    "Requested time",
    "Status",
    "Market",
    "Venue",
    "Address",
    "Type",
    "SKUs",
    "RMM",
    "Scheduling",
    "Non-Active Product",
    "Recap",
    "Recap Count",
    "Event UUID",
    "Request UUID",
  ];
  const esc = (raw: string) => {
    const s = (raw ?? "").toString();
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.dateLabel,
        r.timeLabel,
        r.statusSlug,
        r.market,
        r.venue,
        r.address,
        r.type,
        r.skus.join("; "),
        r.rmmLabel,
        r.schedulingStatus
          ? (SCHEDULING_LABEL[r.schedulingStatus] ?? r.schedulingStatus)
          : "",
        r.isNonActiveProductRequired == null
          ? ""
          : r.isNonActiveProductRequired
            ? "Yes"
            : "No",
        r.recapStatus,
        String(r.recapCount),
        r.eventUuid ?? "",
        r.uuid,
      ]
        .map(esc)
        .join(","),
    );
  }
  return lines.join("\n");
}

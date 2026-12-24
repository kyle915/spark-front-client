import { placeFromTitle } from "@/lib/placeFromTitle";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";
import {
  attentionRows,
  punchTime,
  shiftTime,
  type BoardShift,
} from "./todayAttention";
import type {
  OpsTriageBrandRow,
  OpsTriageOldestKind,
  OpsTriagePayload,
} from "./CrossTenantOpsTriageStrip";
import type { AttentionStripItem } from "./todayAttentionStripHelpers";

/**
 * Pure model for the unified cross-brand Admin Work Queue.
 *
 * Merges three existing dashboard sources into one deduplicated, sorted list:
 *  1. LiveShiftBoardQuery (today + yesterday) + request attention counts
 *  2. TodayAttentionQueueQuery (discardable notices, shared across all admins)
 *  3. /api/admin/ops-triage?limit=20 (cross-brand pending queues)
 *
 * Free of React / Relay imports so unit tests exercise every rule directly.
 */

export type QueueItemSource = "live_board" | "attention_notice" | "ops_triage";

export type QueueItemType =
  | "open_punch"
  | "not_clocked_in"
  | "no_show"
  | "unbooked"
  | "walkup"
  | "approval"
  | "recap_review"
  | "missing_recap"
  | "receipt_check"
  | "receipt"
  | "payout"
  | "rebook"
  | "request";

/** 0 = overdue / high, 1 = medium, 2 = low, 3 = summary / rollup. */
export type QueueUrgencyTier = 0 | 1 | 2 | 3;

export type QueueActionKind = "navigate" | "nudge" | "assign" | "ops_switch";

export interface QueueDiscardPayload {
  bucket: string;
  refId: string;
}

export interface AdminWorkQueueItem {
  key: string;
  source: QueueItemSource;
  type: QueueItemType;
  typeLabel: string;
  tier: QueueUrgencyTier;
  overdue: boolean;
  /** Pieces of work behind this row: 1, or the total a summary row stands for. */
  count: number;
  /** How many of `count` are past the time limit, for summary rows. */
  overdueCount: number;
  tenantUuid: string | null;
  brandName: string;
  brandFilterKey: string;
  isActiveBrand: boolean;
  /** The whole story in one string: titles, tooltips and screen readers. */
  issue: string;
  /** What is wrong, without the person or store. */
  problem: string;
  store: string;
  person: string | null;
  /** When the shift or visit was, in words ("Yesterday, 2 PM", "Dec 3"). */
  dateLabel: string | null;
  /** Elapsed age in ms from a real timestamp or server hours; null if unknown. */
  ageMs: number | null;
  /** Formatted compact age (`<1h`, `Xh`, `Xd`) or explicit server label; null if unknown. */
  ageLabel: string | null;
  actionKind: QueueActionKind;
  actionLabel: string;
  to: string;
  eventUuid?: string;
  ambassadorUuid?: string;
  ambassadorName?: string;
  discardable: boolean;
  discardPayload?: QueueDiscardPayload;
  brandTarget?: SwitchableTenant;
}

export interface QueueBrandOption {
  key: string;
  label: string;
  count: number;
}

export interface BuildAdminWorkQueueInput {
  today: ReadonlyArray<BoardShift>;
  yesterday: ReadonlyArray<BoardShift>;
  staleRequests?: number;
  unscheduledRequests?: number;
  attentionNotices?: ReadonlyArray<AttentionStripItem>;
  /** Server totals by notice bucket. The rows themselves stop at five a bucket. */
  noticeTotals?: Readonly<Record<string, number>>;
  opsTriage?: OpsTriagePayload | null;
  activeTenantUuid?: string | null;
  activeBrandName?: string | null;
  /** Used only when neither the shifts nor ops triage name the active brand. */
  fallbackBrandName?: string | null;
  now?: Date;
}

export const QUEUE_TYPE_LABELS: Record<QueueItemType, string> = {
  open_punch: "Missing check-out",
  not_clocked_in: "Not checked in",
  no_show: "No-show",
  unbooked: "Unstaffed",
  walkup: "Walk-up",
  approval: "Approval",
  recap_review: "Recap review",
  missing_recap: "Missing recap",
  receipt_check: "Receipt check",
  receipt: "Receipt",
  payout: "Payout",
  rebook: "Rebook",
  request: "Request",
};

export type QueueStageKey =
  | "requests"
  | "staffing"
  | "on_shift"
  | "missing_recaps"
  | "recap_review"
  | "receipts"
  | "rebooks";

/** The work in the order it happens: ask, staff, run, recap, approve, pay, book again. */
export const QUEUE_STAGES: ReadonlyArray<{
  key: QueueStageKey;
  label: string;
  types: ReadonlyArray<QueueItemType>;
  /** One short line under the count. */
  line: string;
  /** Replaces the line when some of it is past the time limit. */
  overdueLine?: string;
}> = [
  {
    key: "requests",
    label: "Requests",
    types: ["approval", "request"],
    line: "To approve",
    overdueLine: "over 72 hours",
  },
  {
    key: "staffing",
    label: "Staffing",
    types: ["unbooked", "walkup"],
    line: "To staff",
  },
  {
    key: "on_shift",
    label: "On shift",
    types: ["open_punch", "not_clocked_in", "no_show"],
    line: "Attendance",
  },
  {
    key: "missing_recaps",
    label: "Missing recaps",
    types: ["missing_recap"],
    line: "Not filed",
  },
  {
    key: "recap_review",
    label: "Recap review",
    types: ["recap_review"],
    line: "To approve",
    overdueLine: "over 24 hours",
  },
  {
    key: "receipts",
    label: "Receipts",
    types: ["receipt_check", "receipt", "payout"],
    line: "To check or pay",
  },
  {
    key: "rebooks",
    label: "Rebooks",
    types: ["rebook"],
    line: "To book again",
  },
];

const STAGE_BY_TYPE = new Map<QueueItemType, QueueStageKey>(
  QUEUE_STAGES.flatMap((stage) => stage.types.map((type) => [type, stage.key] as const)),
);

const HOUR_MS = 3_600_000;

const normalize = (value: string | null | undefined): string =>
  (value ?? "").trim().toLowerCase();

const brandKey = (
  tenantUuid: string | null | undefined,
  brandName: string | null | undefined,
): string => {
  const uuid = normalize(tenantUuid);
  if (uuid) return `id:${uuid}`;
  const name = normalize(brandName);
  if (name) return `name:${name}`;
  return "name:workspace";
};

const shiftPlace = (s: BoardShift): string =>
  placeFromTitle(s.store || s.eventName);

const namedAmbassador = (name: string | null | undefined): string =>
  (name ?? "").trim() || "Unnamed ambassador";

const plural = (n: number, one: string, many: string): string =>
  n === 1 ? one : many;

/**
 * Formats an elapsed duration in milliseconds into compact queue age text:
 * `<1h`, `Xh`, or `Xd`. Returns `null` when no valid non-negative duration exists.
 */
export function formatQueueAge(ageMs: number | null | undefined): string | null {
  if (typeof ageMs !== "number" || !Number.isFinite(ageMs) || ageMs < 0) {
    return null;
  }
  const hours = ageMs / HOUR_MS;
  if (hours < 1) return "<1h";
  if (hours < 24) return `${Math.floor(hours)}h`;
  return `${Math.floor(hours / 24)}d`;
}

function parseElapsedMs(
  iso: string | null | undefined,
  nowMs: number,
  options: { allowFuture?: boolean } = {},
): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  const diff = nowMs - parsed;
  if (diff < 0) {
    return options.allowFuture ? 0 : null;
  }
  return diff;
}

function mapNoticeBucketType(bucket: string): QueueItemType {
  switch (normalize(bucket)) {
    case "missing_recaps":
      return "missing_recap";
    case "receipt_checks":
      return "receipt_check";
    case "unstaffed":
      return "unbooked";
    case "rebooks":
      return "rebook";
    default:
      return "request";
  }
}

const NOTICE_REST: Readonly<
  Record<string, { type: QueueItemType; one: string; many: string; to: string }>
> = {
  missing_recaps: {
    type: "missing_recap",
    one: "missing recap",
    many: "missing recaps",
    to: "/recaps/missing",
  },
  receipt_checks: {
    type: "receipt_check",
    one: "receipt check",
    many: "receipt checks",
    to: "/receipt-checks",
  },
  unstaffed: {
    type: "unbooked",
    one: "unstaffed shift in the next 48 hours",
    many: "unstaffed shifts in the next 48 hours",
    to: "/schedule?filter=unstaffed",
  },
  rebooks: {
    type: "rebook",
    one: "store to book again",
    many: "stores to book again",
    to: "/buyer-report",
  },
};

function mapNoticeSeverityTier(severity: string): QueueUrgencyTier {
  switch (normalize(severity)) {
    case "high":
      return 0;
    case "medium":
      return 1;
    default:
      return 2;
  }
}

function resolveOpsAgeForRow(
  brand: OpsTriageBrandRow,
  rowKind: OpsTriageOldestKind | null,
  nowMs: number,
): { ageMs: number | null; ageLabel: string | null } {
  if (!rowKind || brand.oldestPendingKind !== rowKind) {
    return { ageMs: null, ageLabel: null };
  }

  let ageMs: number | null = parseElapsedMs(brand.oldestPendingAt, nowMs);
  if (
    ageMs == null &&
    typeof brand.oldestPendingHours === "number" &&
    Number.isFinite(brand.oldestPendingHours) &&
    brand.oldestPendingHours >= 0
  ) {
    ageMs = brand.oldestPendingHours * HOUR_MS;
  }

  const explicitLabel = (brand.oldestPendingAgeLabel ?? "").trim();
  const ageLabel = explicitLabel || formatQueueAge(ageMs);
  return { ageMs, ageLabel };
}

function findShiftAndAssignee(
  today: ReadonlyArray<BoardShift>,
  yesterday: ReadonlyArray<BoardShift>,
  eventUuid?: string,
  ambassadorUuid?: string,
): { shift: BoardShift | null; registeredAt: string | null; clockInAt: string | null } {
  if (!eventUuid) return { shift: null, registeredAt: null, clockInAt: null };
  const shift =
    today.find((s) => s.eventUuid === eventUuid) ??
    yesterday.find((s) => s.eventUuid === eventUuid) ??
    null;
  if (!shift || !ambassadorUuid) {
    return { shift, registeredAt: null, clockInAt: null };
  }
  const assignee = shift.assigned.find((a) => a.ambassadorUuid === ambassadorUuid);
  return {
    shift,
    registeredAt: assignee?.registeredAt ?? null,
    clockInAt: assignee?.clockInAt ?? null,
  };
}

function resolveActiveBrandName(input: BuildAdminWorkQueueInput): string {
  const explicit = (input.activeBrandName ?? "").trim();
  if (explicit) return explicit;
  const activeUuid = normalize(input.activeTenantUuid);
  if (activeUuid && input.opsTriage?.brands) {
    const matched = input.opsTriage.brands.find(
      (b) => normalize(b.uuid) === activeUuid,
    );
    if (matched?.name?.trim()) return matched.name.trim();
  }
  const shiftBrand =
    input.today.find((s) => s.brandName.trim())?.brandName.trim() ??
    input.yesterday.find((s) => s.brandName.trim())?.brandName.trim();
  return shiftBrand || (input.fallbackBrandName ?? "").trim();
}

const SHORT_DATE = /^[A-Z][a-z]{2} \d{1,2}$/;
const CLOCK_TIME = /^\d{1,2}:\d{2} [AP]M$/;

const NOTICE_TITLE_PREFIX: ReadonlyArray<{ prefix: string; problem: string }> = [
  { prefix: "Recap due · ", problem: "Recap due" },
  { prefix: "Unstaffed · ", problem: "No ambassador booked" },
  { prefix: "Rebook · ", problem: "Rebook" },
];

/**
 * Splits a server notice into problem, store, person and date. The server sends
 * "Store · Dec 3 · Dana R." for receipt checks, and "Recap due · Store" with the
 * date as subtitle for the rest. Text that fits neither shape is kept whole.
 */
export function splitNotice(
  title: string,
  subtitle: string,
): Pick<AdminWorkQueueItem, "problem" | "store" | "person" | "dateLabel"> {
  const parts = subtitle.split(" · ").map((p) => p.trim()).filter(Boolean);
  const dateAt = parts.findIndex((p) => SHORT_DATE.test(p));
  const time = dateAt >= 0 && CLOCK_TIME.test(parts[dateAt + 1] ?? "") ? parts[dateAt + 1] : "";
  const dateLabel = dateAt < 0 ? null : [parts[dateAt], time].filter(Boolean).join(", ");
  const before = dateAt < 0 ? subtitle.trim() : parts.slice(0, dateAt).join(" · ");
  const person =
    dateAt < 0 ? null : parts.slice(dateAt + (time ? 2 : 1)).join(" · ") || null;

  const known = NOTICE_TITLE_PREFIX.find((k) => title.startsWith(k.prefix));
  if (known) {
    return {
      problem: known.problem,
      store: placeFromTitle(title.slice(known.prefix.length)),
      person,
      // With no date the subtitle is a sentence such as "Soon"; keep it.
      dateLabel: dateLabel ?? (before || null),
    };
  }
  return { problem: title, store: placeFromTitle(before), person, dateLabel };
}

/**
 * Comparator implementing:
 *  1. Urgency tier ascending (0 overdue/high -> 1 medium -> 2 low -> 3 rollup)
 *  2. Oldest first among rows with real timestamps (ageMs descending)
 *  3. Rows with real timestamps ahead of rows without timestamps
 *  4. Brand name + key tie-breaker
 */
export function compareQueueItems(
  a: AdminWorkQueueItem,
  b: AdminWorkQueueItem,
): number {
  if (a.tier !== b.tier) return a.tier - b.tier;

  const aHasAge = typeof a.ageMs === "number" && Number.isFinite(a.ageMs);
  const bHasAge = typeof b.ageMs === "number" && Number.isFinite(b.ageMs);
  if (aHasAge && bHasAge && a.ageMs !== b.ageMs) {
    return b.ageMs! - a.ageMs!;
  }
  if (aHasAge !== bHasAge) return aHasAge ? -1 : 1;

  const brandCmp = a.brandName.localeCompare(b.brandName);
  if (brandCmp !== 0) return brandCmp;

  return a.key.localeCompare(b.key);
}

/**
 * Merges live shift board items, discardable attention notices, and cross-brand
 * ops-triage queues with deduplication and deterministic sorting.
 */
export function buildAdminWorkQueue(
  input: BuildAdminWorkQueueInput,
): AdminWorkQueueItem[] {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const activeTenantUuid = (input.activeTenantUuid ?? "").trim() || null;
  const activeTenantUuidNorm = normalize(activeTenantUuid);
  const activeBrandName = resolveActiveBrandName(input);

  const opsBrands = input.opsTriage?.brands ?? [];
  const activeOpsBrand = activeTenantUuidNorm
    ? (opsBrands.find((b) => normalize(b.uuid) === activeTenantUuidNorm) ?? null)
    : null;
  const coveredByOpsPendingApprovals = activeTenantUuidNorm
    ? (activeOpsBrand?.pendingApprovals ?? 0) > 0
    : (input.opsTriage?.totals?.pendingApprovals ?? 0) > 0;

  const staleRequests = coveredByOpsPendingApprovals
    ? 0
    : Math.max(0, input.staleRequests ?? 0);
  const unscheduledRequests = coveredByOpsPendingApprovals
    ? 0
    : Math.max(0, input.unscheduledRequests ?? 0);

  const items: AdminWorkQueueItem[] = [];

  // Track live-board unbooked shifts for notice deduplication, and walk-ups
  // for active-brand ops-triage subtraction.
  const unbookedEventUuids = new Set<string>();
  const unbookedStoreTitles = new Set<string>();
  let activeLiveWalkupCount = 0;
  const liveWalkupsByBrand = new Map<string, number>();

  // 1) Live shift board + fallback request attention rollups.
  const rawAttention = attentionRows({
    today: input.today,
    yesterday: input.yesterday,
    staleRequests,
    unscheduledRequests,
    now,
  });

  for (const row of rawAttention) {
    const kind = row.kind;
    if (!kind) continue;

    if (kind === "stale_requests" || kind === "unscheduled_requests") {
      const type: QueueItemType =
        kind === "stale_requests" ? "approval" : "request";
      const issue =
        kind === "stale_requests"
          ? `${row.subject} waiting over 24 hours`
          : `${row.subject} not scheduled yet`;
      items.push({
        key: `live:${row.key}`,
        source: "live_board",
        type,
        typeLabel: QUEUE_TYPE_LABELS[type],
        tier: 3,
        overdue: false,
        // The same request can sit in both rows, so the larger row counts for both.
        count:
          kind === "stale_requests"
            ? Math.max(staleRequests, unscheduledRequests)
            : staleRequests > 0
              ? 0
              : unscheduledRequests,
        overdueCount: 0,
        tenantUuid: activeTenantUuid,
        brandName: activeBrandName,
        brandFilterKey: brandKey(activeTenantUuid, activeBrandName),
        isActiveBrand: true,
        issue,
        problem: issue,
        store: "",
        person: null,
        dateLabel: null,
        ageMs: null,
        ageLabel: null,
        actionKind: "navigate",
        actionLabel: kind === "stale_requests" ? "Review" : "Open",
        to: row.to,
        discardable: false,
      });
      continue;
    }

    const { shift, registeredAt, clockInAt } = findShiftAndAssignee(
      input.today,
      input.yesterday,
      row.eventUuid,
      row.ambassadorUuid,
    );
    const shiftBrand = (shift?.brandName ?? "").trim() || activeBrandName;
    const store = shift ? shiftPlace(shift) : placeFromTitle(row.context);
    const baName = namedAmbassador(row.subject);
    const startLabel = shift ? shiftTime(shift.startTime) : "";
    const day = !shift ? "" : input.today.includes(shift) ? "Today" : "Yesterday";
    const dateLabel = [day, startLabel].filter(Boolean).join(", ") || null;

    if (kind === "open_punch") {
      const ageMs = parseElapsedMs(clockInAt, nowMs);
      items.push({
        key: `live:${row.key}`,
        source: "live_board",
        type: "open_punch",
        typeLabel: QUEUE_TYPE_LABELS.open_punch,
        tier: 0,
        overdue: true,
        count: 1,
        overdueCount: 0,
        tenantUuid: activeTenantUuid,
        brandName: shiftBrand,
        brandFilterKey: brandKey(activeTenantUuid, shiftBrand),
        isActiveBrand: true,
        issue: `${baName} — no check-out from yesterday`,
        problem: "No check-out",
        store,
        person: baName,
        dateLabel,
        ageMs,
        ageLabel: formatQueueAge(ageMs),
        actionKind: row.ambassadorUuid ? "nudge" : "navigate",
        actionLabel: row.ambassadorUuid ? "Contact" : "Open",
        to: row.to,
        eventUuid: row.eventUuid,
        ambassadorUuid: row.ambassadorUuid,
        ambassadorName: baName,
        discardable: false,
      });
      continue;
    }

    if (kind === "not_clocked_in") {
      const ageMs = parseElapsedMs(registeredAt, nowMs);
      const pressed = shift ? punchTime(shift.lastClockInTapAt) : "";
      const issue = pressed
        ? `${baName} — pressed Check in at ${pressed}, nothing saved`
        : `${baName} — not checked in yet`;
      items.push({
        key: `live:${row.key}`,
        source: "live_board",
        type: "not_clocked_in",
        typeLabel: QUEUE_TYPE_LABELS.not_clocked_in,
        tier: 0,
        overdue: true,
        count: 1,
        overdueCount: 0,
        tenantUuid: activeTenantUuid,
        brandName: shiftBrand,
        brandFilterKey: brandKey(activeTenantUuid, shiftBrand),
        isActiveBrand: true,
        issue,
        problem: pressed ? `Pressed Check in at ${pressed}, nothing saved` : "Not checked in yet",
        store,
        person: baName,
        dateLabel,
        ageMs,
        ageLabel: formatQueueAge(ageMs),
        actionKind: row.ambassadorUuid ? "nudge" : "navigate",
        actionLabel: row.ambassadorUuid ? "Contact" : "Open",
        to: row.to,
        eventUuid: row.eventUuid,
        ambassadorUuid: row.ambassadorUuid,
        ambassadorName: baName,
        discardable: false,
      });
      continue;
    }

    if (kind === "no_show") {
      const ageMs = parseElapsedMs(shift?.startInstant, nowMs);
      const issue = startLabel
        ? `${baName} — no-show (due ${startLabel})`
        : `${baName} — no-show`;
      items.push({
        key: `live:${row.key}`,
        source: "live_board",
        type: "no_show",
        typeLabel: QUEUE_TYPE_LABELS.no_show,
        tier: 0,
        overdue: true,
        count: 1,
        overdueCount: 0,
        tenantUuid: activeTenantUuid,
        brandName: shiftBrand,
        brandFilterKey: brandKey(activeTenantUuid, shiftBrand),
        isActiveBrand: true,
        issue,
        problem: "No-show",
        store,
        person: baName,
        dateLabel,
        ageMs,
        ageLabel: formatQueueAge(ageMs),
        actionKind: row.ambassadorUuid ? "nudge" : "navigate",
        actionLabel: row.ambassadorUuid ? "Contact" : "Open",
        to: row.to,
        eventUuid: row.eventUuid,
        ambassadorUuid: row.ambassadorUuid,
        ambassadorName: baName,
        discardable: false,
      });
      continue;
    }

    if (kind === "unbooked") {
      const evUuidNorm = normalize(row.eventUuid);
      if (evUuidNorm) unbookedEventUuids.add(evUuidNorm);
      const storeNorm = normalize(shift?.store || shift?.eventName || row.subject);
      if (storeNorm) unbookedStoreTitles.add(storeNorm);

      const ageMs = parseElapsedMs(shift?.startInstant, nowMs);
      const issue = startLabel
        ? `No ambassador booked (starts ${startLabel})`
        : "No ambassador booked";
      items.push({
        key: `live:${row.key}`,
        source: "live_board",
        type: "unbooked",
        typeLabel: QUEUE_TYPE_LABELS.unbooked,
        tier: 1,
        overdue: false,
        count: 1,
        overdueCount: 0,
        tenantUuid: activeTenantUuid,
        brandName: shiftBrand,
        brandFilterKey: brandKey(activeTenantUuid, shiftBrand),
        isActiveBrand: true,
        issue,
        problem: "No ambassador booked",
        store,
        person: null,
        dateLabel,
        ageMs,
        ageLabel: formatQueueAge(ageMs),
        actionKind: row.eventUuid ? "assign" : "navigate",
        actionLabel: row.eventUuid ? "Assign BA" : "Open",
        to: row.to,
        eventUuid: row.eventUuid,
        discardable: false,
      });
      continue;
    }

    if (kind === "walkup") {
      activeLiveWalkupCount += 1;
      const bNorm = normalize(shiftBrand);
      if (bNorm) {
        liveWalkupsByBrand.set(bNorm, (liveWalkupsByBrand.get(bNorm) ?? 0) + 1);
      }
      const ageMs = parseElapsedMs(registeredAt, nowMs);
      items.push({
        key: `live:${row.key}`,
        source: "live_board",
        type: "walkup",
        typeLabel: QUEUE_TYPE_LABELS.walkup,
        tier: 1,
        overdue: false,
        count: 1,
        overdueCount: 0,
        tenantUuid: activeTenantUuid,
        brandName: shiftBrand,
        brandFilterKey: brandKey(activeTenantUuid, shiftBrand),
        isActiveBrand: true,
        issue: `${baName} — walk-up waiting for approval`,
        problem: "Walk-up waiting for approval",
        store,
        person: baName,
        dateLabel,
        ageMs,
        ageLabel: formatQueueAge(ageMs),
        actionKind: "navigate",
        actionLabel: "Review",
        to: row.to,
        eventUuid: row.eventUuid,
        ambassadorUuid: row.ambassadorUuid,
        ambassadorName: baName,
        discardable: false,
      });
    }
  }

  // 2) Discardable attention notices (deduplicated against live-board unbooked shifts).
  for (const notice of input.attentionNotices ?? []) {
    const bucketNorm = normalize(notice.bucket);
    const refNorm = normalize(notice.refId);
    const titleTrim = (notice.title ?? "").trim();
    const titleNorm = normalize(titleTrim);

    if (bucketNorm === "unstaffed") {
      if (refNorm && unbookedEventUuids.has(refNorm)) continue;
      if (titleNorm && unbookedStoreTitles.has(titleNorm)) continue;
    }

    const type = mapNoticeBucketType(notice.bucket);
    const tier = mapNoticeSeverityTier(notice.severity);
    const canDiscard = Boolean(notice.bucket && notice.refId);

    items.push({
      key: `notice:${notice.bucket}:${notice.refId || titleTrim}`,
      source: "attention_notice",
      type,
      typeLabel: QUEUE_TYPE_LABELS[type],
      tier,
      overdue: tier === 0,
      count: 1,
      overdueCount: 0,
      tenantUuid: activeTenantUuid,
      brandName: activeBrandName,
      brandFilterKey: brandKey(activeTenantUuid, activeBrandName),
      isActiveBrand: true,
      issue: titleTrim || QUEUE_TYPE_LABELS[type],
      ...splitNotice(titleTrim || QUEUE_TYPE_LABELS[type], notice.subtitle ?? ""),
      ageMs: null,
      ageLabel: null,
      actionKind: "navigate",
      actionLabel: (notice.actionLabel ?? "").trim() || "Open",
      to: (notice.actionUrl ?? "").trim() || "/",
      discardable: canDiscard,
      discardPayload: canDiscard
        ? { bucket: notice.bucket, refId: notice.refId }
        : undefined,
    });
  }

  const pushRollup = (
    item: Omit<AdminWorkQueueItem, "problem" | "person" | "dateLabel">,
  ) => items.push({ ...item, problem: item.issue, person: null, dateLabel: null });

  // The server sends at most five rows a bucket with the real total beside
  // them. One row stands for the rest, so no count here reads low.
  for (const [bucket, total] of Object.entries(input.noticeTotals ?? {})) {
    const more = NOTICE_REST[normalize(bucket)];
    if (!more) continue;
    const listed = (input.attentionNotices ?? []).filter(
      (notice) => normalize(notice.bucket) === normalize(bucket),
    );
    let rest = total - listed.length;
    if (more.type === "unbooked") {
      // Today's unstaffed shifts from the live board are inside that total too.
      const listedRefs = new Set(listed.map((notice) => normalize(notice.refId)));
      rest -= input.today.filter(
        (shift) =>
          unbookedEventUuids.has(normalize(shift.eventUuid)) &&
          !listedRefs.has(normalize(shift.eventUuid)) &&
          Date.parse(shift.startInstant ?? "") >= nowMs,
      ).length;
    }
    if (rest <= 0) continue;
    pushRollup({
      key: `notice:${bucket}:rest`,
      source: "attention_notice",
      type: more.type,
      typeLabel: QUEUE_TYPE_LABELS[more.type],
      tier: 3,
      overdue: false,
      count: rest,
      overdueCount: 0,
      tenantUuid: activeTenantUuid,
      brandName: activeBrandName,
      brandFilterKey: brandKey(activeTenantUuid, activeBrandName),
      isActiveBrand: true,
      issue: `${rest.toLocaleString("en-US")} more ${plural(rest, more.one, more.many)}`,
      store: "",
      ageMs: null,
      ageLabel: null,
      actionKind: "navigate",
      actionLabel: "Open",
      to: more.to,
      discardable: false,
    });
  }

  // 3) Cross-brand ops-triage queues.
  for (const brand of opsBrands) {
    const bUuid = (brand.uuid ?? "").trim();
    const bName = (brand.name ?? "").trim() || "Brand";
    const isCurrent =
      Boolean(activeTenantUuidNorm) && normalize(bUuid) === activeTenantUuidNorm;
    const bFilterKey = brandKey(bUuid || null, bName);

    if (brand.pendingApprovals > 0) {
      const hasOverdue = brand.overdueApprovals72h > 0;
      const age = resolveOpsAgeForRow(brand, "approval", nowMs);
      pushRollup({
        key: `triage:${bUuid}:approval`,
        source: "ops_triage",
        type: "approval",
        typeLabel: QUEUE_TYPE_LABELS.approval,
        tier: hasOverdue ? 0 : 3,
        overdue: hasOverdue,
        count: brand.pendingApprovals,
        overdueCount: brand.overdueApprovals72h,
        tenantUuid: bUuid || null,
        brandName: bName,
        brandFilterKey: bFilterKey,
        isActiveBrand: isCurrent,
        issue: hasOverdue
          ? `${brand.pendingApprovals} pending ${plural(brand.pendingApprovals, "approval", "approvals")}, ${brand.overdueApprovals72h} over 72 hours`
          : `${brand.pendingApprovals} pending ${plural(brand.pendingApprovals, "approval", "approvals")}`,
        store: "",
        ageMs: age.ageMs,
        ageLabel: age.ageLabel,
        actionKind: isCurrent ? "navigate" : "ops_switch",
        actionLabel: "Review",
        to: "/approvals",
        discardable: false,
        brandTarget: brand,
      });
    }

    if (brand.recapsNeedsReview > 0) {
      const hasOverdue = brand.overdueRecaps24h > 0;
      const age = resolveOpsAgeForRow(brand, "recap", nowMs);
      pushRollup({
        key: `triage:${bUuid}:recap`,
        source: "ops_triage",
        type: "recap_review",
        typeLabel: QUEUE_TYPE_LABELS.recap_review,
        tier: hasOverdue ? 0 : 3,
        overdue: hasOverdue,
        count: brand.recapsNeedsReview,
        overdueCount: brand.overdueRecaps24h,
        tenantUuid: bUuid || null,
        brandName: bName,
        brandFilterKey: bFilterKey,
        isActiveBrand: isCurrent,
        issue: hasOverdue
          ? `${brand.recapsNeedsReview} ${plural(brand.recapsNeedsReview, "recap needs", "recaps need")} review, ${brand.overdueRecaps24h} over 24 hours`
          : `${brand.recapsNeedsReview} ${plural(brand.recapsNeedsReview, "recap needs", "recaps need")} review`,
        store: "",
        ageMs: age.ageMs,
        ageLabel: age.ageLabel,
        actionKind: isCurrent ? "navigate" : "ops_switch",
        actionLabel: "Review",
        to: "/recaps/list?status=needs_review&range=all",
        discardable: false,
        brandTarget: brand,
      });
    }

    if (brand.pendingWalkups > 0) {
      const subtractCount = isCurrent
        ? activeLiveWalkupCount
        : !activeTenantUuidNorm
          ? (liveWalkupsByBrand.get(normalize(bName)) ?? 0)
          : 0;
      const remainingWalkups = Math.max(0, brand.pendingWalkups - subtractCount);
      if (remainingWalkups > 0) {
        const age = resolveOpsAgeForRow(brand, "walkup", nowMs);
        pushRollup({
          key: `triage:${bUuid}:walkup`,
          source: "ops_triage",
          type: "walkup",
          typeLabel: QUEUE_TYPE_LABELS.walkup,
          tier: 3,
          overdue: false,
          count: remainingWalkups,
          overdueCount: 0,
          tenantUuid: bUuid || null,
          brandName: bName,
          brandFilterKey: bFilterKey,
          isActiveBrand: isCurrent,
          issue: `${remainingWalkups} ${plural(remainingWalkups, "walk-up", "walk-ups")} waiting for approval`,
          store: "",
          ageMs: age.ageMs,
          ageLabel: age.ageLabel,
          actionKind: isCurrent ? "navigate" : "ops_switch",
          actionLabel: "Review",
          to: "/walkups",
          discardable: false,
          brandTarget: brand,
        });
      }
    }

    if (brand.pendingReceipts > 0) {
      const age = resolveOpsAgeForRow(brand, "receipt", nowMs);
      pushRollup({
        key: `triage:${bUuid}:receipt`,
        source: "ops_triage",
        type: "receipt",
        typeLabel: QUEUE_TYPE_LABELS.receipt,
        tier: 3,
        overdue: false,
        count: brand.pendingReceipts,
        overdueCount: 0,
        tenantUuid: bUuid || null,
        brandName: bName,
        brandFilterKey: bFilterKey,
        isActiveBrand: isCurrent,
        issue: `${brand.pendingReceipts} ${plural(brand.pendingReceipts, "receipt", "receipts")} to review`,
        store: "",
        ageMs: age.ageMs,
        ageLabel: age.ageLabel,
        actionKind: isCurrent ? "navigate" : "ops_switch",
        actionLabel: "Review",
        to: "/receipts",
        discardable: false,
        brandTarget: brand,
      });
    }

    if (brand.awaitingPayoutReceipts > 0) {
      pushRollup({
        key: `triage:${bUuid}:payout`,
        source: "ops_triage",
        type: "payout",
        typeLabel: QUEUE_TYPE_LABELS.payout,
        tier: 3,
        overdue: false,
        count: brand.awaitingPayoutReceipts,
        overdueCount: 0,
        tenantUuid: bUuid || null,
        brandName: bName,
        brandFilterKey: bFilterKey,
        isActiveBrand: isCurrent,
        issue: `${brand.awaitingPayoutReceipts} ${plural(brand.awaitingPayoutReceipts, "payout", "payouts")} awaiting payment`,
        store: "",
        ageMs: null,
        ageLabel: null,
        actionKind: isCurrent ? "navigate" : "ops_switch",
        actionLabel: "Open",
        to: "/receipts",
        discardable: false,
        brandTarget: brand,
      });
    }
  }

  return items.sort(compareQueueItems);
}

export type QueueEntry =
  | { kind: "item"; key: string; item: AdminWorkQueueItem }
  | {
      kind: "group";
      key: string;
      /** Most urgent first, so the first item carries the group's tier and brand. */
      items: ReadonlyArray<AdminWorkQueueItem>;
    };

/**
 * Folds repeats of one type and brand into a single entry, placed where its most
 * urgent item was. Brand rollups already stand for many items and stay apart.
 */
export function groupQueueItems(
  items: ReadonlyArray<AdminWorkQueueItem>,
): QueueEntry[] {
  const groups = new Map<string, AdminWorkQueueItem[]>();
  const keyFor = (item: AdminWorkQueueItem) =>
    item.source === "ops_triage" || item.tier === 3
      ? item.key
      : `group:${item.type}|${item.brandFilterKey}`;
  for (const item of items) {
    const key = keyFor(item);
    const members = groups.get(key);
    if (members) members.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].map(([key, members]) =>
    members.length > 1
      ? { kind: "group", key, items: members }
      : { kind: "item", key: members[0].key, item: members[0] },
  );
}

/** "Duplicate photo", or "Duplicate photo (2), Receipt from another store (1)". */
export function groupProblemLabel(items: ReadonlyArray<AdminWorkQueueItem>): string {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.problem, (counts.get(item.problem) ?? 0) + 1);
  }
  if (counts.size === 1) return items[0].problem;
  return [...counts].map(([problem, n]) => `${problem} (${n})`).join(", ");
}

export function oldestAge(
  items: ReadonlyArray<AdminWorkQueueItem>,
): AdminWorkQueueItem | null {
  return items.reduce<AdminWorkQueueItem | null>(
    (oldest, item) =>
      item.ageMs !== null && (oldest === null || item.ageMs > (oldest.ageMs ?? -1))
        ? item
        : oldest,
    null,
  );
}

export function extractBrandOptions(
  items: ReadonlyArray<AdminWorkQueueItem>,
): QueueBrandOption[] {
  const byKey = new Map<string, QueueBrandOption>();
  for (const item of items) {
    const label = item.brandName.trim() || "This brand";
    const existing = byKey.get(item.brandFilterKey);
    if (existing) {
      existing.count += item.count;
    } else {
      byKey.set(item.brandFilterKey, {
        key: item.brandFilterKey,
        label,
        count: item.count,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Pieces of work behind a set of rows. */
export const countWork = (items: ReadonlyArray<AdminWorkQueueItem>): number =>
  items.reduce((sum, item) => sum + item.count, 0);

export interface QueueStageSummary {
  key: QueueStageKey;
  label: string;
  /** Null when nothing is known, because the source did not load. */
  count: number | null;
  overdue: boolean;
  line: string;
}

/**
 * Every stage with its count, zeros included, so the row never changes shape.
 * A stage whose source did not load says so instead of reading as clear.
 */
export function summarizeQueueStages(
  items: ReadonlyArray<AdminWorkQueueItem>,
  failed: ReadonlySet<QueueStageKey> = new Set(),
): QueueStageSummary[] {
  return QUEUE_STAGES.map((stage) => {
    const own = items.filter((item) => STAGE_BY_TYPE.get(item.type) === stage.key);
    const count = countWork(own);
    const overdue = stage.overdueLine
      ? own.reduce((sum, item) => sum + item.overdueCount, 0)
      : 0;
    if (count === 0 && failed.has(stage.key)) {
      return {
        key: stage.key,
        label: stage.label,
        count: null,
        overdue: false,
        line: "Did not load",
      };
    }
    return {
      key: stage.key,
      label: stage.label,
      count,
      overdue: overdue > 0,
      line:
        overdue > 0
          ? `${overdue.toLocaleString("en-US")} ${stage.overdueLine}`
          : count > 0
            ? stage.line
            : "Clear",
    };
  });
}

export interface ArrangedStages {
  /** The stages with work, the most urgent first. */
  waiting: QueueStageSummary[];
  /** Nothing is known about these, so they are not called clear. */
  notLoaded: QueueStageSummary[];
  clear: QueueStageSummary[];
}

/**
 * Splits the stages for the short row on the dashboard. `items` come sorted, so
 * a stage is as urgent as its first item; one past its time limit goes first.
 */
export function arrangeQueueStages(
  stages: ReadonlyArray<QueueStageSummary>,
  items: ReadonlyArray<AdminWorkQueueItem>,
): ArrangedStages {
  const first = new Map<QueueStageKey, number>();
  items.forEach((item, index) => {
    const key = STAGE_BY_TYPE.get(item.type);
    if (key && !first.has(key)) first.set(key, index);
  });
  const place = (s: QueueStageSummary) => first.get(s.key) ?? items.length;
  return {
    waiting: stages
      .filter((s) => (s.count ?? 0) > 0)
      .sort((a, b) => Number(b.overdue) - Number(a.overdue) || place(a) - place(b)),
    notLoaded: stages.filter((s) => s.count === null),
    clear: stages.filter((s) => s.count === 0),
  };
}

/** The stages each source feeds, for telling "clear" apart from "did not load". */
export function failedQueueStages(source: {
  live: boolean;
  requests: boolean;
  notices: boolean;
  ops: boolean;
}): Set<QueueStageKey> {
  const failed = new Set<QueueStageKey>();
  if (source.requests || source.ops) failed.add("requests");
  if (source.live || source.notices || source.ops) failed.add("staffing");
  if (source.live) failed.add("on_shift");
  if (source.notices) failed.add("missing_recaps").add("rebooks");
  if (source.ops) failed.add("recap_review");
  if (source.notices || source.ops) failed.add("receipts");
  return failed;
}

/**
 * What the queue covers, in one sentence. Requests, walk-ups, recap review and
 * rebate receipts are counted for every brand; the rest only for the open one.
 */
export function queueScopeLabel(input: {
  isAdmin: boolean;
  brandName: string;
  opsTriage: Pick<OpsTriagePayload, "totals" | "brands"> | null;
  opsFailed: boolean;
}): string {
  const brand = input.brandName.trim();
  const oneBrand = brand ? `${brand} only` : "";
  if (!input.isAdmin) return oneBrand;
  if (input.opsFailed && !input.opsTriage) {
    return oneBrand ? `${oneBrand}. The other brands did not load.` : "";
  }
  const returned = input.opsTriage?.brands.length ?? 0;
  const withWork = input.opsTriage?.totals.brandsWithWork ?? 0;
  const everyBrand =
    withWork > returned
      ? `the ${returned} most urgent of ${withWork} brands with work`
      : "every brand";
  if (!brand) return everyBrand.charAt(0).toUpperCase() + everyBrand.slice(1);
  return `Requests, walk-ups, recap review and rebate receipts: ${everyBrand}. Everything else: ${brand} only.`;
}

export function filterQueueItems(
  items: ReadonlyArray<AdminWorkQueueItem>,
  filters: { brandFilter: string; stage: QueueStageKey | "all" },
): AdminWorkQueueItem[] {
  return items.filter((item) => {
    if (
      filters.brandFilter !== "all" &&
      item.brandFilterKey !== filters.brandFilter
    ) {
      return false;
    }
    if (filters.stage !== "all" && STAGE_BY_TYPE.get(item.type) !== filters.stage) {
      return false;
    }
    return true;
  });
}

export function discardableVisibleItems(
  visibleItems: ReadonlyArray<AdminWorkQueueItem>,
): AdminWorkQueueItem[] {
  return visibleItems.filter(
    (item) =>
      item.discardable &&
      Boolean(item.discardPayload?.bucket && item.discardPayload?.refId),
  );
}

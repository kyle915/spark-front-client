import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  MoreHorizontal,
  X,
} from "lucide-react";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { TodayAttentionQueueQuery } from "@/api/queries/RoiPacingQueries";
import { DiscardTodayAttentionItemsMutation } from "@/api/mutations/RoiPacingMutations";
import type { RoiPacingQueriesTodayAttentionQueueQuery as QueueQueryType } from "@/api/queries/__generated__/RoiPacingQueriesTodayAttentionQueueQuery.graphql";
import type { RoiPacingMutationsDiscardTodayAttentionItemsMutation as DiscardMutationType } from "@/api/mutations/__generated__/RoiPacingMutationsDiscardTodayAttentionItemsMutation.graphql";
import {
  useStaleRequestCount,
  useUnscheduledRequestCount,
} from "@/components/pages/dashboard-event/AttentionEngine";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSparkRole from "@/hooks/useSparkRole";
import useSidebarCounts from "@/hooks/useSidebarCounts";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { apiOrigin, authHeader } from "@/api/httpClient";
import { useWorkspaceEpoch } from "@/api/relay/environment";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import SparkConfirm from "@/shared/SparkConfirm";
import { useFoldNumber, useInPhoneFold } from "@/shared/foldOnPhone";
import type { OpsTriagePayload } from "./CrossTenantOpsTriageStrip";
import { fetchEventPeekDetail, invalidateEventPeekCache, type EventPeekDetail } from "./eventPeekClient";
import type { BoardShift } from "./todayAttention";
import {
  nextFocusIndex,
  type AttentionStripItem,
} from "./todayAttentionStripHelpers";
import {
  arrangeQueueStages,
  buildAdminWorkQueue,
  countWork,
  discardableVisibleItems,
  extractBrandOptions,
  failedQueueStages,
  filterQueueItems,
  groupProblemLabel,
  groupQueueItems,
  oldestAge,
  queueScopeLabel,
  summarizeQueueStages,
  type AdminWorkQueueItem,
  type QueueStageKey,
} from "./adminWorkQueueModel";

const BAProfileModal = lazy(
  () => import("@/components/pages/talent/BAProfileModal"),
);
const InviteBAModal = lazy(() => import("@/requests/InviteBAModal"));
const EventQuickPeekSheet = lazy(() => import("./EventQuickPeekSheet"));

const INBOX_ROWS = 15;
const COLLAPSED_KEY = "@spark.adminDash.needsYouCollapsed.v1";
// The queue waits for every source, so a stuck one must not hold it back.
const OPS_TRIAGE_TIMEOUT_MS = 15_000;

interface LiveShiftsState {
  today: BoardShift[];
  yesterday: BoardShift[];
  loaded: boolean;
  failed?: boolean;
}

interface RequestCountsState {
  stale: number;
  unscheduled: number;
  loaded: boolean;
  failed?: boolean;
}

interface AttentionNoticesState {
  items: AttentionStripItem[];
  /** Server totals by bucket; the rows stop at five each. */
  totals: Record<string, number>;
  loaded: boolean;
  failed?: boolean;
}

const EMPTY_LIVE_SHIFTS: LiveShiftsState = {
  today: [],
  yesterday: [],
  loaded: false,
};

const EMPTY_REQUEST_COUNTS: RequestCountsState = {
  stale: 0,
  unscheduled: 0,
  loaded: false,
};

const EMPTY_NOTICES: AttentionNoticesState = {
  items: [],
  totals: {},
  loaded: false,
};

const ymd = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const toBoardShifts = (
  data: LiveShiftBoardQueryType["response"] | null | undefined,
): BoardShift[] =>
  (data?.liveShiftBoard ?? [])
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .map((row) => ({
      eventUuid: String(row.eventUuid),
      eventName: row.eventName ?? "",
      brandName: row.brandName ?? "",
      store: row.store ?? "",
      startTime: row.startLocal ?? row.startTime ?? "",
      endTime: row.endLocal ?? row.endTime ?? "",
      startInstant: row.startTime ?? null,
      lastClockInTapAt: row.lastClockInTapAt ?? null,
      assigned: (row.assigned ?? [])
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((a) => ({
          ambassadorUuid: String(a.ambassadorUuid),
          name: a.name ?? "",
          status: (a.status ?? "").toLowerCase(),
          clockInAt: a.clockInAt ?? null,
          clockOutAt: a.clockOutAt ?? null,
          pendingApproval: Boolean(a.pendingApproval),
          registeredAt: a.registeredAt ?? null,
        })),
    }));

const toNoticeItems = (
  queue: QueueQueryType["response"]["todayAttentionQueue"],
): AttentionStripItem[] => {
  if (!queue?.buckets) return [];
  const items: AttentionStripItem[] = [];
  for (const bucket of queue.buckets) {
    if (!bucket?.items) continue;
    for (const row of bucket.items) {
      if (!row) continue;
      items.push({
        bucket: row.bucket ?? bucket.key ?? "",
        title: row.title ?? "",
        subtitle: row.subtitle ?? "",
        severity: row.severity ?? "low",
        actionUrl: row.actionUrl ?? "/",
        actionLabel: row.actionLabel ?? "Open",
        refId: row.refId ?? "",
      });
    }
  }
  return items;
};

const toNoticeTotals = (
  queue: QueueQueryType["response"]["todayAttentionQueue"],
): Record<string, number> =>
  Object.fromEntries(
    (queue?.buckets ?? []).map((bucket) => [bucket.key, bucket.count]),
  );

const readCollapsed = (): boolean => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

const writeCollapsed = (collapsed: boolean) => {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage is off. The choice lasts until the page reloads.
  }
};

async function fetchOpsTriage(): Promise<OpsTriagePayload | null> {
  const url = `${apiOrigin()}/api/admin/ops-triage?limit=20`;
  const resp = await fetch(url, {
    method: "GET",
    signal: AbortSignal.timeout(OPS_TRIAGE_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) return null;
  const body = (await resp.json().catch(() => null)) as OpsTriagePayload | null;
  if (!body?.ok || !body.totals) return null;
  return body;
}

/** Lets the queue stop waiting on a source whose query failed. */
const SourceFailedFallback: React.FC<{ onFailed: () => void }> = ({
  onFailed,
}) => {
  useEffect(() => {
    onFailed();
  }, [onFailed]);
  return null;
};

interface HalfProps<T> {
  tenantId: string | null;
  /** What this half was read for. A half read for something else is never paired with it. */
  readFor: string;
  onRead: (half: { readFor: string; value: T }) => void;
}

/**
 * Runs two reads side by side and hands them on only as a pair, so the queue
 * never shows a count from one half, or one fresh half beside an old one.
 */
function useBothHalves<A, B>(readFor: string, onBoth: (a: A, b: B) => void) {
  const [a, setA] = useState<{ readFor: string; value: A } | null>(null);
  const [b, setB] = useState<{ readFor: string; value: B } | null>(null);
  useEffect(() => {
    if (a?.readFor === readFor && b?.readFor === readFor) onBoth(a.value, b.value);
  }, [a, b, readFor, onBoth]);
  return [setA, setB] as const;
}

const LiveShiftsHalf: React.FC<
  HalfProps<BoardShift[]> & { date?: string; fetchKey: number }
> = ({ tenantId, date, fetchKey, readFor, onRead }) => {
  const data = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    date ? { tenantId, date } : { tenantId },
    { fetchPolicy: fetchKey > 0 ? "network-only" : "store-and-network", fetchKey },
  );
  useEffect(() => onRead({ readFor, value: toBoardShifts(data) }), [data, readFor, onRead]);
  return null;
};

const LiveShiftsLoader: React.FC<{
  tenantId: string | null;
  fetchKey: number;
  onChange: (next: LiveShiftsState) => void;
}> = ({ tenantId, fetchKey, onChange }) => {
  const yesterday = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return ymd(d);
  }, []);
  const readFor = `${tenantId ?? ""}|${fetchKey}`;
  const [setToday, setYesterday] = useBothHalves<BoardShift[], BoardShift[]>(
    readFor,
    useCallback(
      (today, before) => onChange({ today, yesterday: before, loaded: true }),
      [onChange],
    ),
  );
  const half = { tenantId, fetchKey, readFor };
  return (
    <>
      <Suspense fallback={null}>
        <LiveShiftsHalf {...half} onRead={setToday} />
      </Suspense>
      <Suspense fallback={null}>
        <LiveShiftsHalf {...half} date={yesterday} onRead={setYesterday} />
      </Suspense>
    </>
  );
};

const StaleRequestsHalf: React.FC<HalfProps<number>> = ({ tenantId, readFor, onRead }) => {
  const value = useStaleRequestCount(tenantId);
  useEffect(() => onRead({ readFor, value }), [value, readFor, onRead]);
  return null;
};

const UnscheduledRequestsHalf: React.FC<HalfProps<number>> = ({ tenantId, readFor, onRead }) => {
  const value = useUnscheduledRequestCount(tenantId);
  useEffect(() => onRead({ readFor, value }), [value, readFor, onRead]);
  return null;
};

const RequestCountsLoader: React.FC<{
  tenantId: string | null;
  onChange: (next: RequestCountsState) => void;
}> = ({ tenantId, onChange }) => {
  const readFor = tenantId ?? "";
  const [setStale, setUnscheduled] = useBothHalves<number, number>(
    readFor,
    useCallback(
      (stale, unscheduled) => onChange({ stale, unscheduled, loaded: true }),
      [onChange],
    ),
  );
  const half = { tenantId, readFor };
  return (
    <>
      <Suspense fallback={null}>
        <StaleRequestsHalf {...half} onRead={setStale} />
      </Suspense>
      <Suspense fallback={null}>
        <UnscheduledRequestsHalf {...half} onRead={setUnscheduled} />
      </Suspense>
    </>
  );
};

const FIRST_NOTICE_KEY = "0:0";

const AttentionNoticesLoader: React.FC<{
  fetchKey: string;
  onChange: (next: AttentionNoticesState) => void;
}> = ({ fetchKey, onChange }) => {
  const fetchPolicy =
    fetchKey === FIRST_NOTICE_KEY ? "store-and-network" : "network-only";
  const data = useLazyLoadQuery<QueueQueryType>(
    TodayAttentionQueueQuery,
    {},
    { fetchPolicy, fetchKey },
  );
  useEffect(() => {
    onChange({
      items: toNoticeItems(data?.todayAttentionQueue ?? null),
      totals: toNoticeTotals(data?.todayAttentionQueue ?? null),
      loaded: true,
    });
  }, [data, onChange]);
  return null;
};

const ActiveRequestsMetaLink: React.FC = () => {
  const counts = useSidebarCounts();
  if (counts.tracker <= 0) return null;
  return (
    <Link
      to="/requests/list"
      data-testid="ops-active-requests-meta"
      className="dash-btn-text text-xs font-medium tab-num inline-flex items-center gap-1 no-underline hover:underline shrink-0"
      style={{ color: "var(--spark-text-meta)" }}
      title="View all active requests in Master Tracker"
    >
      <span>Active requests: {counts.tracker.toLocaleString()}</span>
      <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
};

type QueueRowModel =
  | { kind: "item"; key: string; item: AdminWorkQueueItem; nested: boolean }
  | {
      kind: "group";
      key: string;
      items: ReadonlyArray<AdminWorkQueueItem>;
      open: boolean;
    };

const ROW_BUTTON =
  "dash-btn inline-flex items-center justify-center gap-1 min-w-20 px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors bg-spark-surface-2 text-spark-text border border-spark-border hover:opacity-90";

/** Line 2 of a row: plain facts, then the age, the only part that turns orange. */
const RowMeta: React.FC<{
  facts: ReadonlyArray<string | null | undefined>;
  age: string | null;
  urgent: boolean;
}> = ({ facts, age, urgent }) => {
  const text = facts.filter(Boolean).join(" · ");
  return (
    <p className="text-xs leading-snug m-0 mt-0.5 tabular-nums break-words text-spark-secondary">
      {text}
      {age ? (
        <>
          {text ? " · " : ""}
          <span
            className="font-medium"
            style={{ color: urgent ? "var(--spark-orange)" : "var(--spark-text-meta)" }}
          >
            {age} old
          </span>
        </>
      ) : null}
    </p>
  );
};

const ItemRow: React.FC<{
  item: AdminWorkQueueItem;
  busy: boolean;
  onAction: () => void;
  onDiscard: () => void;
}> = ({ item, busy, onAction, onDiscard }) => (
  <div className="flex items-center gap-3 min-w-0">
    <div className="min-w-0 flex-1">
      <p className="text-[13px] leading-snug m-0 font-medium break-words text-spark-text">
        {item.problem}
        {item.store ? <span className="font-normal"> · {item.store}</span> : null}
      </p>
      <RowMeta
        facts={[item.brandName, item.person, item.dateLabel]}
        age={item.ageLabel}
        urgent={item.tier === 0}
      />
    </div>
    <div className="flex items-center justify-end gap-1 shrink-0">
      <button
        type="button"
        onClick={onAction}
        tabIndex={-1}
        title={
          item.actionKind === "ops_switch"
            ? `Switch to ${item.brandName} and open`
            : undefined
        }
        className={ROW_BUTTON}
      >
        {item.actionLabel}
      </button>
      {item.discardable ? (
        <button
          type="button"
          disabled={busy}
          tabIndex={-1}
          data-discard
          aria-label="Discard for all admins"
          title="Discard for all admins"
          onClick={onDiscard}
          className="h-7 w-7 rounded-md inline-flex items-center justify-center shrink-0 cursor-pointer transition-opacity disabled:opacity-40 opacity-100 [@media(hover:hover)]:opacity-40 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-[rgba(var(--spark-ink-rgb),0.08)] bg-transparent border-0 text-spark-meta"
        >
          <X size={13} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <span data-discard-gap className="h-7 w-7 shrink-0 max-md:hidden" aria-hidden="true" />
      )}
    </div>
  </div>
);

const MAX_GROUP_STORES = 3;

const GroupRow: React.FC<{
  row: Extract<QueueRowModel, { kind: "group" }>;
  onToggle: () => void;
}> = ({ row, onToggle }) => {
  const stores = [...new Set(row.items.map((item) => item.store).filter(Boolean))];
  const more = stores.length - MAX_GROUP_STORES;
  const oldest = oldestAge(row.items);
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-snug m-0 font-medium break-words text-spark-text">
          {groupProblemLabel(row.items)}
          <span className="font-normal"> · {row.items.length} items</span>
        </p>
        <RowMeta
          facts={[
            row.items[0].brandName,
            stores.slice(0, MAX_GROUP_STORES).join(", ") +
              (more > 0 ? ` and ${more} more` : ""),
          ]}
          age={oldest?.ageLabel ?? null}
          urgent={oldest?.tier === 0}
        />
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-expanded={row.open}
        onClick={onToggle}
        className={ROW_BUTTON}
      >
        {row.open ? "Hide" : `Show ${row.items.length}`}
        <ChevronDown
          size={13}
          strokeWidth={2}
          aria-hidden="true"
          className={`shrink-0 transition-transform motion-reduce:transition-none ${row.open ? "rotate-180" : ""}`}
        />
      </button>
      <span data-discard-gap className="h-7 w-7 -ml-2 shrink-0 max-md:hidden" aria-hidden="true" />
    </div>
  );
};

/** One stage: its name, how much is waiting, and one short line. */
const StageButton: React.FC<{
  label: string;
  count: number | null;
  line: string;
  overdue?: boolean;
  active: boolean;
  onSelect: () => void;
}> = ({ label, count, line, overdue = false, active, onSelect }) => (
  <button
    type="button"
    aria-pressed={active}
    disabled={!count}
    onClick={onSelect}
    className={`grow basis-[45%] sm:basis-[22%] xl:basis-0 min-w-0 text-left px-3 py-2.5 border-0 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--spark-lime)] ${
      active ? "bg-spark-surface-2" : "bg-spark-surface"
    } ${count ? "cursor-pointer hover:bg-spark-surface-2" : "cursor-default"}`}
    style={active ? { boxShadow: "inset 0 -2px 0 var(--spark-text)" } : undefined}
  >
    <span
      className={`block text-xs font-medium truncate ${count ? "text-spark-text" : "text-spark-meta"}`}
    >
      {label}
    </span>
    <span
      className={`block tab-num text-2xl leading-tight mt-1 tracking-[-0.02em] ${
        count ? "font-semibold text-spark-text" : "font-normal text-spark-meta"
      }`}
    >
      {count === null ? "—" : count.toLocaleString("en-US")}
    </span>
    <span
      className="block text-xs mt-0.5 tabular-nums"
      style={{
        color: overdue ? "var(--spark-flag-ink)" : "var(--spark-text-meta)",
      }}
    >
      {line}
    </span>
  </button>
);

/** The same stage on one short line, for a page where the queue is not the only thing. */
const ShortStageButton: React.FC<{
  label: string;
  count: number;
  /** What the count is of. On screen only when some of it is late, always in the name. */
  line: string;
  overdue?: boolean;
  active: boolean;
  onSelect: () => void;
}> = ({ label, count, line, overdue = false, active, onSelect }) => (
  <button
    type="button"
    aria-pressed={active}
    aria-label={`${label} ${count.toLocaleString("en-US")} ${line.charAt(0).toLowerCase()}${line.slice(1)}`}
    onClick={onSelect}
    title={line}
    className={`pill-btn whitespace-nowrap ${active ? "on" : ""}`}
  >
    {label} <span className="tab-num font-semibold text-spark-text">{count.toLocaleString("en-US")}</span>
    {overdue ? (
      <span className="tab-num text-xs font-medium" style={{ color: "var(--spark-flag-ink)" }}>
        {" "}
        {line}
      </span>
    ) : null}
  </button>
);

const stageNames = (stages: ReadonlyArray<{ label: string }>): string =>
  stages.map((s, i) => (i === 0 ? s.label : s.label.toLowerCase())).join(", ");

export interface AdminWorkQueueProps {
  refreshTick?: number;
  title?: string;
  /** Rows shown before "Show all". */
  initialRows?: number;
  /** Adds a Hide control that this browser remembers. */
  collapsible?: boolean;
  /** One short row of the stages with work, and the clear ones named on a line. */
  shortStages?: boolean;
}

const AdminWorkQueueInner: React.FC<AdminWorkQueueProps> = ({
  refreshTick = 0,
  title = "Work queue",
  initialRows = INBOX_ROWS,
  collapsible = false,
  shortStages = false,
}) => {
  const user = useAuthStore((s) => s.user);
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantUuid = useAuthStore((s) => s.tenantUuid);
  const fallbackBrandName = useAuthStore((s) =>
    tenantDisplayName(s.tenantMeta?.requestUrlName, s.tenantSlug),
  );
  const { isClient, isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const navigate = useNavigate();
  const location = useLocation();

  const [liveShifts, setLiveShifts] = useState<LiveShiftsState>(EMPTY_LIVE_SHIFTS);
  const [requestCounts, setRequestCounts] = useState<RequestCountsState>(
    EMPTY_REQUEST_COUNTS,
  );
  const [notices, setNotices] = useState<AttentionNoticesState>(EMPTY_NOTICES);
  const [opsTriage, setOpsTriage] = useState<OpsTriagePayload | null>(null);
  const [opsLoaded, setOpsLoaded] = useState(false);
  const [opsFailed, setOpsFailed] = useState(false);

  const [localLiveKey, setLocalLiveKey] = useState(0);
  const [localNoticeKey, setLocalNoticeKey] = useState(0);

  const [brandFilter, setBrandFilter] = useState<string>("all");
  const [stage, setStage] = useState<QueueStageKey | "all">("all");
  const inFold = useInPhoneFold();
  const [hidden, setHidden] = useState(() => collapsible && readCollapsed());
  const collapsed = hidden && !inFold;
  const [expanded, setExpanded] = useState(false);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [focusIndex, setFocusIndex] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Array<HTMLLIElement | null>>([]);

  const [nudgeTarget, setNudgeTarget] = useState<{
    uuid: string;
    name?: string;
  } | null>(null);
  const [peekEventUuid, setPeekEventUuid] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<EventPeekDetail | null>(
    null,
  );

  const [commitDiscard, discarding] = useMutation<DiscardMutationType>(
    DiscardTodayAttentionItemsMutation,
  );

  const liveFetchKey = refreshTick + localLiveKey;
  // The notices query carries no brand, so a brand switch has to ask again.
  // The two counts stay apart: added up, a refresh on one brand could match a
  // first look at the next.
  const workspaceEpoch = useWorkspaceEpoch();
  const noticeFetchKey = `${workspaceEpoch}:${refreshTick + localNoticeKey}`;

  const markLiveFailed = useCallback(() => {
    setLiveShifts((prev) => ({ ...prev, loaded: true, failed: true }));
  }, []);
  const markRequestsFailed = useCallback(() => {
    setRequestCounts((prev) => ({ ...prev, loaded: true, failed: true }));
  }, []);
  const markNoticesFailed = useCallback(() => {
    setNotices((prev) => ({ ...prev, loaded: true, failed: true }));
  }, []);

  useEffect(() => {
    if (!user || isClient || !isAdmin) {
      setOpsLoaded(true);
      return;
    }
    let cancelled = false;
    void fetchOpsTriage()
      .then((payload) => {
        if (cancelled) return;
        // Keep the last good rows when a background refresh fails.
        if (payload) setOpsTriage(payload);
        setOpsFailed(payload === null);
      })
      .catch(() => {
        if (!cancelled) setOpsFailed(true);
      })
      .finally(() => {
        if (!cancelled) setOpsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user, isClient, isAdmin, refreshTick, tenantUuid]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuWrapRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const allKnownShifts = useMemo(
    () => [...liveShifts.today, ...liveShifts.yesterday],
    [liveShifts.today, liveShifts.yesterday],
  );

  const allItems = useMemo(
    () =>
      buildAdminWorkQueue({
        today: liveShifts.today,
        yesterday: liveShifts.yesterday,
        staleRequests: requestCounts.stale,
        unscheduledRequests: requestCounts.unscheduled,
        attentionNotices: notices.items,
        noticeTotals: notices.totals,
        opsTriage: isAdmin ? opsTriage : null,
        activeTenantUuid: tenantUuid || null,
        fallbackBrandName,
      }),
    [
      liveShifts.today,
      liveShifts.yesterday,
      requestCounts.stale,
      requestCounts.unscheduled,
      notices.items,
      notices.totals,
      isAdmin,
      opsTriage,
      tenantUuid,
      fallbackBrandName,
    ],
  );

  const brandOptions = useMemo(() => extractBrandOptions(allItems), [allItems]);
  const effectiveBrandFilter = useMemo(
    () =>
      brandFilter !== "all" && brandOptions.some((b) => b.key === brandFilter)
        ? brandFilter
        : "all",
    [brandFilter, brandOptions],
  );

  const brandItems = useMemo(
    () =>
      filterQueueItems(allItems, { brandFilter: effectiveBrandFilter, stage: "all" }),
    [allItems, effectiveBrandFilter],
  );
  const opsMissing = isAdmin && opsFailed && !opsTriage;
  const stages = useMemo(
    () =>
      summarizeQueueStages(
        brandItems,
        failedQueueStages({
          live: Boolean(liveShifts.failed),
          requests: Boolean(requestCounts.failed),
          notices: Boolean(notices.failed),
          ops: opsMissing,
        }),
        // Only admins review recaps, so nobody else is told that stage is clear.
      ).filter((s) => isAdmin || s.key !== "recap_review"),
    [
      brandItems,
      liveShifts.failed,
      requestCounts.failed,
      notices.failed,
      opsMissing,
      isAdmin,
    ],
  );
  const effectiveStage = stages.some((s) => s.key === stage && s.count)
    ? stage
    : "all";
  const arranged = useMemo(() => arrangeQueueStages(stages, brandItems), [stages, brandItems]);
  const chooseStage = (key: typeof stage) => {
    setStage(key);
    setExpanded(false);
  };
  const total = countWork(allItems);
  const scope = queueScopeLabel({
    isAdmin,
    brandName: fallbackBrandName,
    opsTriage: isAdmin ? opsTriage : null,
    opsFailed,
  });

  const filteredItems = useMemo(
    () =>
      filterQueueItems(brandItems, { brandFilter: "all", stage: effectiveStage }),
    [brandItems, effectiveStage],
  );

  const entries = useMemo(() => groupQueueItems(filteredItems), [filteredItems]);
  const visibleEntries = useMemo(
    () => (expanded ? entries : entries.slice(0, initialRows)),
    [expanded, entries, initialRows],
  );
  /** What is on screen, in order: single items, groups, and an open group's items. */
  const rows = useMemo<QueueRowModel[]>(
    () =>
      visibleEntries.flatMap((entry): QueueRowModel[] => {
        if (entry.kind === "item") {
          return [{ kind: "item", key: entry.key, item: entry.item, nested: false }];
        }
        const open = openGroups.has(entry.key);
        return [
          { kind: "group", key: entry.key, items: entry.items, open },
          ...(open
            ? entry.items.map(
                (item): QueueRowModel => ({
                  kind: "item",
                  key: item.key,
                  item,
                  nested: true,
                }),
              )
            : []),
        ];
      }),
    [visibleEntries, openGroups],
  );
  const toggleGroup = useCallback((key: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);

  const discardableVisible = useMemo(
    () =>
      discardableVisibleItems(
        rows.flatMap((row) => (row.kind === "item" ? [row.item] : [])),
      ),
    [rows],
  );

  const allSourcesLoaded =
    liveShifts.loaded && requestCounts.loaded && notices.loaded && opsLoaded;
  const someSourceFailed =
    Boolean(liveShifts.failed || requestCounts.failed || notices.failed) ||
    (isAdmin && opsFailed);
  useFoldNumber(
    !allSourcesLoaded
      ? null
      : total > 0
        ? `${total.toLocaleString("en-US")} waiting`
        : someSourceFailed
          ? null
          : "All queues clear",
  );

  useEffect(() => {
    setFocusIndex((prev) =>
      rows.length === 0 ? 0 : Math.min(prev, rows.length - 1),
    );
    rowRefs.current = rowRefs.current.slice(0, rows.length);
  }, [rows.length]);

  // Discarding takes away the row that had keyboard focus. Once it is gone,
  // the row now in its place gets the focus.
  const discardedKeysRef = useRef<ReadonlyArray<string>>([]);
  useEffect(() => {
    const gone = discardedKeysRef.current;
    if (gone.length === 0 || rows.some((r) => gone.includes(r.key))) return;
    discardedKeysRef.current = [];
    if (document.activeElement && document.activeElement !== document.body) return;
    rowRefs.current[Math.min(focusIndex, rows.length - 1)]?.focus();
  }, [rows, focusIndex]);

  const openAssignByEventUuid = useCallback(
    async (eventUuid: string) => {
      try {
        const detail = await fetchEventPeekDetail(eventUuid);
        if (!detail) {
          showAlert("Couldn't load shift details for assignment.", "error");
          return;
        }
        setAssignTarget(detail);
      } catch {
        showAlert("Couldn't load shift details for assignment.", "error");
      }
    },
    [showAlert],
  );

  const handleDiscardItems = useCallback(
    (itemsToDiscard: ReadonlyArray<AdminWorkQueueItem>) => {
      const payload = itemsToDiscard
        .map((item) => item.discardPayload)
        .filter((p): p is { bucket: string; refId: string } =>
          Boolean(p?.bucket && p?.refId),
        );
      if (payload.length === 0) return;

      setBanner(null);
      commitDiscard({
        variables: { items: payload },
        onCompleted: (res) => {
          const result = res?.discardTodayAttentionItems;
          setConfirmDiscardOpen(false);
          if (!result?.ok) {
            setBanner(result?.reason || "Could not discard notices.");
            return;
          }
          const n = result.discardedCount ?? payload.length;
          setBanner(
            n === 1
              ? "Discarded 1 notice for all admins."
              : `Discarded ${n} notices for all admins.`,
          );
          discardedKeysRef.current = itemsToDiscard.map((item) => item.key);
          setLocalNoticeKey((k) => k + 1);
        },
        onError: () => {
          setConfirmDiscardOpen(false);
          setBanner("Could not discard notices.");
        },
      });
    },
    [commitDiscard],
  );

  const runItemAction = useCallback(
    (item: AdminWorkQueueItem) => {
      if (item.actionKind === "nudge" && item.ambassadorUuid) {
        setNudgeTarget({
          uuid: item.ambassadorUuid,
          name: item.ambassadorName,
        });
        return;
      }
      if (item.actionKind === "assign" && item.eventUuid) {
        void openAssignByEventUuid(item.eventUuid);
        return;
      }
      if (item.actionKind === "ops_switch" && item.brandTarget && !item.isActiveBrand) {
        switchWorkspace(item.brandTarget, {
          pathname: location.pathname,
          search: location.search,
          hash: location.hash,
          targetPath: item.to,
          replace: false,
          navigate,
        });
        return;
      }
      navigate(item.to);
    },
    [
      location.hash,
      location.pathname,
      location.search,
      navigate,
      openAssignByEventUuid,
    ],
  );

  const openRowDetail = useCallback(
    (item: AdminWorkQueueItem) => {
      if (
        item.source === "live_board" &&
        item.eventUuid &&
        (item.type === "unbooked" ||
          item.type === "no_show" ||
          item.type === "not_clocked_in")
      ) {
        setPeekEventUuid(item.eventUuid);
        return;
      }
      runItemAction(item);
    },
    [runItemAction],
  );

  const focusRow = useCallback((index: number) => {
    setFocusIndex(index);
    rowRefs.current[index]?.focus();
  }, []);

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (rows.length === 0) return;
    const target = e.target as HTMLElement | null;
    const inRow = Boolean(target?.closest("[data-work-queue-row]"));
    if (e.key === "ArrowDown" || e.key === "j") {
      e.preventDefault();
      focusRow(inRow ? nextFocusIndex(focusIndex, 1, rows.length) : 0);
      return;
    }
    if (e.key === "ArrowUp" || e.key === "k") {
      e.preventDefault();
      focusRow(
        inRow
          ? nextFocusIndex(focusIndex, -1, rows.length)
          : rows.length - 1,
      );
      return;
    }
    if (!inRow || target?.closest("a, button, select, input")) return;
    const row = rows[Math.max(0, focusIndex)] ?? rows[0];
    if (!row) return;
    if (row.kind === "group") {
      if (e.key === "Enter" || e.key === "o") {
        e.preventDefault();
        toggleGroup(row.key);
      }
      return;
    }
    const { item } = row;
    if (e.key === "Enter" || e.key === "o") {
      e.preventDefault();
      runItemAction(item);
      return;
    }
    if (
      (e.key === "d" || e.key === "Delete" || e.key === "Backspace") &&
      item.discardable
    ) {
      e.preventDefault();
      handleDiscardItems([item]);
    }
  };

  const peekShift = useMemo(
    () =>
      peekEventUuid
        ? (allKnownShifts.find((s) => s.eventUuid === peekEventUuid) ?? null)
        : null,
    [allKnownShifts, peekEventUuid],
  );

  const hiddenCount = entries.length - visibleEntries.length;
  const discardCount = discardableVisible.length;

  return (
    <>
      {/* Isolated source readers keep each query independent and non-blocking. */}
      <ErrorBoundary
        key={`live-${refreshTick}`}
        fallback={<SourceFailedFallback onFailed={markLiveFailed} />}
      >
        <Suspense fallback={null}>
          <LiveShiftsLoader
            tenantId={tenantId || null}
            fetchKey={liveFetchKey}
            onChange={setLiveShifts}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary
        key={`requests-${refreshTick}`}
        fallback={<SourceFailedFallback onFailed={markRequestsFailed} />}
      >
        <Suspense fallback={null}>
          <RequestCountsLoader
            tenantId={tenantId || null}
            onChange={setRequestCounts}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary
        key={`notices-${refreshTick}`}
        fallback={<SourceFailedFallback onFailed={markNoticesFailed} />}
      >
        <Suspense fallback={null}>
          <AttentionNoticesLoader
            fetchKey={noticeFetchKey}
            onChange={setNotices}
          />
        </Suspense>
      </ErrorBoundary>

      {!allSourcesLoaded ? (
        <section
          data-testid="admin-work-queue-skeleton"
          aria-busy="true"
          aria-label={`Loading ${title.toLowerCase()}`}
          className="spark-card p-4 sm:p-5 space-y-3 rounded-md"
        >
          <div className="skeleton-block" style={{ height: 18, width: 140 }} />
          {collapsed ? null : (
            <>
              <div className="skeleton-block" style={{ height: 84, width: "100%" }} />
              {Array.from({ length: Math.min(initialRows, 5) }, (_, i) => (
                <div
                  key={i}
                  className="skeleton-block"
                  style={{ height: 40, width: "100%" }}
                />
              ))}
            </>
          )}
        </section>
      ) : allItems.length === 0 && !someSourceFailed ? (
        <section
          data-testid="work-queue-clear"
          aria-label={title}
          className="spark-card px-4 sm:px-5 py-3 rounded-md flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
            <CheckCircle2
              size={15}
              strokeWidth={1.85}
              style={{ color: "var(--spark-ok-ink)" }}
              aria-hidden="true"
            />
            <span className="font-semibold text-spark-text">All queues clear</span>
            {scope ? <span className="text-spark-meta">{scope}</span> : null}
          </div>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <ActiveRequestsMetaLink />
            </Suspense>
          </ErrorBoundary>
        </section>
      ) : (
        <section
          data-testid="admin-work-queue"
          aria-label={title}
          className="spark-card p-0 rounded-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-5 py-3">
            <div className="min-w-0 flex-1 basis-72">
              <h2 className="spark-section-title" data-fold-title>
                {title}
                {collapsed ? (
                  <span className="ml-2 text-sm font-medium tab-num text-spark-meta">
                    {total.toLocaleString("en-US")}
                  </span>
                ) : null}
              </h2>
              {scope ? (
                <p
                  data-testid="work-queue-scope"
                  className="spark-section-note"
                >
                  {scope}
                </p>
              ) : null}
              {someSourceFailed ? (
                <p role="status" className="text-xs m-0 mt-0.5 text-spark-secondary">
                  Part of this did not load. Trying again shortly.
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
              <div className="max-sm:basis-full empty:hidden">
                <ErrorBoundary fallback={null}>
                  <Suspense fallback={null}>
                    <ActiveRequestsMetaLink />
                  </Suspense>
                </ErrorBoundary>
              </div>
              {collapsed ? null : (
                <>
                  {brandOptions.length > 1 ? (
                    <select
                      aria-label="Filter by brand"
                      data-testid="work-queue-brand-filter"
                      value={effectiveBrandFilter}
                      onChange={(e) => {
                        setBrandFilter(e.target.value);
                        setExpanded(false);
                      }}
                      className="dash-btn h-8 rounded-md px-2.5 text-xs font-medium cursor-pointer min-w-0 max-sm:grow max-sm:basis-36 sm:max-w-[220px] bg-spark-surface-2 text-spark-text border border-spark-border"
                    >
                      <option value="all">All brands ({total})</option>
                      {brandOptions.map((option) => (
                        <option key={option.key} value={option.key}>
                          {option.label} ({option.count})
                        </option>
                      ))}
                    </select>
                  ) : null}

                  <div ref={menuWrapRef} className="relative">
                    <button
                      type="button"
                      data-testid="work-queue-actions-btn"
                      aria-label="Queue actions"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setMenuOpen((prev) => !prev)}
                      className="dash-btn is-icon h-8 w-8 rounded-md inline-flex items-center justify-center cursor-pointer transition-colors bg-spark-surface-2 text-spark-secondary border border-spark-border hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                      title="Queue actions"
                    >
                      <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden="true" />
                    </button>

                    {menuOpen ? (
                      <div
                        role="menu"
                        aria-label="Queue actions"
                        className="absolute left-0 sm:left-auto sm:right-0 top-9 z-30 min-w-[240px] rounded-md p-1 bg-spark-surface border border-spark-border"
                        style={{ boxShadow: "var(--spark-card-shadow)" }}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="work-queue-discard-visible"
                          disabled={discarding || discardCount === 0}
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirmDiscardOpen(true);
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-md text-xs font-medium cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed hover:bg-[rgba(var(--spark-ink-rgb),0.06)] bg-transparent border-0 text-spark-text"
                        >
                          Discard {discardCount} visible{" "}
                          {discardCount === 1 ? "notice" : "notices"}…
                        </button>
                        <p className="hidden sm:block text-xs m-0 px-2.5 py-2 text-spark-meta">
                          In the list: arrow keys move, Enter opens, D discards.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
              {collapsible && !inFold ? (
                <button
                  type="button"
                  data-testid="work-queue-collapse"
                  aria-expanded={!collapsed}
                  onClick={() => {
                    setHidden(!collapsed);
                    writeCollapsed(!collapsed);
                  }}
                  className="dash-btn h-8 max-sm:h-11 px-2.5 rounded-md inline-flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors bg-spark-surface-2 text-spark-text border border-spark-border hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                >
                  {collapsed ? "Show" : "Hide"}
                  <ChevronDown
                    size={13}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={`transition-transform motion-reduce:transition-none ${collapsed ? "" : "rotate-180"}`}
                  />
                </button>
              ) : null}
            </div>
          </div>

          {collapsed ? null : (
          <>
          {shortStages ? (
            <div className="px-4 sm:px-5 pb-3 border-b border-spark-border">
              <div
                role="group"
                aria-label="Work by stage"
                data-testid="work-queue-stages"
                className="pill-group flex-wrap !gap-y-1"
              >
                {arranged.waiting.length > 0 ? (
                  <ShortStageButton
                    label="All"
                    count={countWork(brandItems)}
                    line="Most urgent first"
                    active={effectiveStage === "all"}
                    onSelect={() => chooseStage("all")}
                  />
                ) : null}
                {arranged.waiting.map((s) => (
                  <ShortStageButton
                    key={s.key}
                    label={s.label}
                    count={s.count ?? 0}
                    line={s.line}
                    overdue={s.overdue}
                    active={effectiveStage === s.key}
                    onSelect={() => chooseStage(s.key)}
                  />
                ))}
              </div>
              {arranged.waiting.length > 0 ? (
                <p className="text-xs m-0 mt-2 text-spark-meta">Most urgent first</p>
              ) : null}
              {arranged.notLoaded.length > 0 ? (
                <p
                  data-testid="work-queue-not-loaded"
                  className="text-xs m-0 mt-2"
                  style={{ color: "var(--spark-flag-ink)" }}
                >
                  Did not load: {stageNames(arranged.notLoaded)}
                </p>
              ) : null}
              {arranged.clear.length > 0 ? (
                <p data-testid="work-queue-clear-stages" className="text-xs m-0 mt-1 text-spark-meta">
                  Clear: {stageNames(arranged.clear)}
                </p>
              ) : null}
            </div>
          ) : (
          <div
            role="group"
            aria-label="Work by stage"
            data-testid="work-queue-stages"
            className="flex flex-wrap gap-px border-y border-spark-border bg-[var(--spark-border)]"
          >
            <StageButton
              label="All"
              count={countWork(brandItems)}
              line="Most urgent first"
              active={effectiveStage === "all"}
              onSelect={() => chooseStage("all")}
            />
            {stages.map((s) => (
              <StageButton
                key={s.key}
                label={s.label}
                count={s.count}
                line={s.line}
                overdue={s.overdue}
                active={effectiveStage === s.key}
                onSelect={() => chooseStage(s.key)}
              />
            ))}
          </div>
          )}

          <div className="px-4 sm:px-5 py-2 space-y-2">
          {banner ? (
            <div
              role="status"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <span>{banner}</span>
              <button
                type="button"
                aria-label="Dismiss status message"
                onClick={() => setBanner(null)}
                className="p-0.5 rounded-md cursor-pointer"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--spark-text-meta)",
                }}
              >
                <X size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <div
              className="py-5 px-3 rounded-md flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              <span>
                {allItems.length === 0
                  ? "Nothing to show from what loaded."
                  : "No items match the current filter."}
              </span>
              {allItems.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setBrandFilter("all");
                  setStage("all");
                }}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                style={{
                  background: "var(--spark-surface)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Reset filters
              </button>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-hidden">
              <ul
                aria-label="Work queue items"
                onKeyDown={onListKeyDown}
                // The gap for a discard button is only kept while some row has one.
                className="divide-y m-0 p-0 list-none [&:not(:has([data-discard]))_[data-discard-gap]]:hidden"
              >
                {rows.map((row, index) => (
                  <li
                    key={row.key}
                    data-work-queue-row=""
                    ref={(el) => {
                      rowRefs.current[index] = el;
                    }}
                    tabIndex={index === focusIndex ? 0 : -1}
                    onFocus={() => setFocusIndex(index)}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button, a")) return;
                      if (row.kind === "group") toggleGroup(row.key);
                      else openRowDetail(row.item);
                    }}
                    className={`group py-2.5 px-2 -mx-2 rounded-md outline-none cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.04)] focus-visible:ring-1 focus-visible:ring-[var(--spark-lime)] ${
                      row.kind === "item" && row.nested ? "!pl-6" : ""
                    }`.trim()}
                    style={{ borderColor: "var(--spark-border)" }}
                  >
                    {row.kind === "group" ? (
                      <GroupRow row={row} onToggle={() => toggleGroup(row.key)} />
                    ) : (
                      <ItemRow
                        item={row.item}
                        busy={discarding}
                        onAction={() => runItemAction(row.item)}
                        onDiscard={() => handleDiscardItems([row.item])}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {hiddenCount > 0 || (expanded && entries.length > initialRows) ? (
            <button
              type="button"
              data-testid="work-queue-show-all"
              onClick={() => setExpanded((prev) => !prev)}
              className="dash-btn px-2.5 py-1 mb-1 rounded-md text-xs font-medium cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.06)] bg-transparent text-spark-secondary border border-spark-border"
            >
              {expanded ? `Show first ${initialRows}` : `Show all ${entries.length}`}
            </button>
          ) : null}
          </div>
          </>
          )}
        </section>
      )}

      {confirmDiscardOpen ? (
        <SparkConfirm
          kicker="Confirm discard"
          title={`Discard ${discardCount} visible ${discardCount === 1 ? "notice" : "notices"}?`}
          body={`This hides ${discardCount === 1 ? "this notice" : `these ${discardCount} notices`} for every admin.`}
          confirmLabel={`Discard ${discardCount} ${discardCount === 1 ? "notice" : "notices"}`}
          busy={discarding}
          onConfirm={() => handleDiscardItems(discardableVisible)}
          onCancel={() => setConfirmDiscardOpen(false)}
        />
      ) : null}

      {peekEventUuid !== null ? (
        <Suspense fallback={null}>
          <EventQuickPeekSheet
            open={peekEventUuid !== null}
            onOpenChange={(next) => {
              if (!next) setPeekEventUuid(null);
            }}
            shift={peekShift}
            eventUuid={peekEventUuid}
            onNudgeBa={(uuid, name) => setNudgeTarget({ uuid, name })}
            onAssignBa={(detail) => {
              setPeekEventUuid(null);
              setAssignTarget(detail);
            }}
          />
        </Suspense>
      ) : null}

      {assignTarget ? (
        <Suspense fallback={null}>
          <InviteBAModal
            eventId={assignTarget.id}
            eventDate={assignTarget.date}
            eventAddress={assignTarget.address}
            onClose={() => setAssignTarget(null)}
            onInvited={() => {
              invalidateEventPeekCache(assignTarget.uuid);
              setLocalLiveKey((k) => k + 1);
            }}
          />
        </Suspense>
      ) : null}

      {nudgeTarget ? (
        <Suspense fallback={null}>
          <BAProfileModal
            ambassadorUuid={nudgeTarget.uuid}
            fallbackName={nudgeTarget.name}
            autoOpenDm
            onClose={() => setNudgeTarget(null)}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export const AdminWorkQueue: React.FC<AdminWorkQueueProps> = (props) => {
  const user = useAuthStore((s) => s.user);
  const tenantUuid = useAuthStore((s) => s.tenantUuid);
  const { isClient } = useSparkRole();
  if (!user || isClient) return null;
  return (
    <ErrorBoundary fallback={null}>
      <AdminWorkQueueInner key={tenantUuid ?? ""} {...props} />
    </ErrorBoundary>
  );
};

export default AdminWorkQueue;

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
  MoreHorizontal,
  X,
} from "lucide-react";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { TodayAttentionQueueQuery } from "@/api/queries/RoiPacingQueries";
import { DiscardTodayAttentionItemsMutation } from "@/api/mutations/RoiPacingMutations";
import type { RoiPacingQueriesTodayAttentionQueueQuery as QueueQueryType } from "@/api/queries/__generated__/RoiPacingQueriesTodayAttentionQueueQuery.graphql";
import type { RoiPacingMutationsDiscardTodayAttentionItemsMutation as DiscardMutationType } from "@/api/mutations/__generated__/RoiPacingMutationsDiscardTodayAttentionItemsMutation.graphql";
import { useRequestAttentionCounts } from "@/components/pages/dashboard-event/AttentionEngine";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSparkRole from "@/hooks/useSparkRole";
import useSidebarCounts from "@/hooks/useSidebarCounts";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { apiOrigin, authHeader } from "@/api/httpClient";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import SparkConfirm from "@/shared/SparkConfirm";
import type { OpsTriagePayload } from "./CrossTenantOpsTriageStrip";
import { fetchEventPeekDetail, type EventPeekDetail } from "./eventPeekClient";
import type { BoardShift } from "./todayAttention";
import {
  nextFocusIndex,
  type AttentionStripItem,
} from "./todayAttentionStripHelpers";
import {
  buildAdminWorkQueue,
  discardableVisibleItems,
  extractBrandOptions,
  extractTypeFilterOptions,
  filterQueueItems,
  type AdminWorkQueueItem,
  type QueueItemType,
} from "./adminWorkQueueModel";

const BAProfileModal = lazy(
  () => import("@/components/pages/talent/BAProfileModal"),
);
const InviteBAModal = lazy(() => import("@/requests/InviteBAModal"));
const EventQuickPeekSheet = lazy(() => import("./EventQuickPeekSheet"));

const INITIAL_VISIBLE_ROWS = 15;

interface LiveShiftsState {
  today: BoardShift[];
  yesterday: BoardShift[];
  loaded: boolean;
}

interface RequestCountsState {
  stale: number;
  unscheduled: number;
  loaded: boolean;
}

interface AttentionNoticesState {
  items: AttentionStripItem[];
  loaded: boolean;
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

async function fetchOpsTriage(): Promise<OpsTriagePayload | null> {
  const url = `${apiOrigin()}/api/admin/ops-triage?limit=20`;
  const resp = await fetch(url, {
    method: "GET",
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

const SourceSettledFallback: React.FC<{ onSettled: () => void }> = ({
  onSettled,
}) => {
  useEffect(() => {
    onSettled();
  }, [onSettled]);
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
  const fetchPolicy = fetchKey > 0 ? "network-only" : "store-and-network";
  const todayData = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    { tenantId },
    { fetchPolicy, fetchKey },
  );
  const yesterdayData = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    { tenantId, date: yesterday },
    { fetchPolicy, fetchKey },
  );

  useEffect(() => {
    onChange({
      today: toBoardShifts(todayData),
      yesterday: toBoardShifts(yesterdayData),
      loaded: true,
    });
  }, [todayData, yesterdayData, onChange]);

  return null;
};

const RequestCountsLoader: React.FC<{
  tenantId: string | null;
  onChange: (next: RequestCountsState) => void;
}> = ({ tenantId, onChange }) => {
  const counts = useRequestAttentionCounts(tenantId);
  useEffect(() => {
    onChange({
      stale: counts.stale,
      unscheduled: counts.unscheduled,
      loaded: true,
    });
  }, [counts.stale, counts.unscheduled, onChange]);
  return null;
};

const AttentionNoticesLoader: React.FC<{
  fetchKey: number;
  onChange: (next: AttentionNoticesState) => void;
}> = ({ fetchKey, onChange }) => {
  const fetchPolicy = fetchKey > 0 ? "network-only" : "store-and-network";
  const data = useLazyLoadQuery<QueueQueryType>(
    TodayAttentionQueueQuery,
    {},
    { fetchPolicy, fetchKey },
  );
  useEffect(() => {
    onChange({
      items: toNoticeItems(data?.todayAttentionQueue ?? null),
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
      className="text-xs font-medium tab-num inline-flex items-center gap-1 no-underline hover:underline shrink-0"
      style={{ color: "var(--spark-text-meta)" }}
      title="View all active requests in Master Tracker"
    >
      <span>Active requests: {counts.tracker.toLocaleString()}</span>
      <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
};

export interface AdminWorkQueueProps {
  refreshTick?: number;
}

const AdminWorkQueueInner: React.FC<AdminWorkQueueProps> = ({
  refreshTick = 0,
}) => {
  const user = useAuthStore((s) => s.user);
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantUuid = useAuthStore((s) => s.tenantUuid);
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

  const [localLiveKey, setLocalLiveKey] = useState(0);
  const [localNoticeKey, setLocalNoticeKey] = useState(0);

  const [brandFilter, setBrandFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<QueueItemType | "all">("all");
  const [expanded, setExpanded] = useState(false);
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
  const noticeFetchKey = refreshTick + localNoticeKey;

  const markLiveSettled = useCallback(() => {
    setLiveShifts((prev) => (prev.loaded ? prev : { ...prev, loaded: true }));
  }, []);
  const markRequestsSettled = useCallback(() => {
    setRequestCounts((prev) => (prev.loaded ? prev : { ...prev, loaded: true }));
  }, []);
  const markNoticesSettled = useCallback(() => {
    setNotices((prev) => (prev.loaded ? prev : { ...prev, loaded: true }));
  }, []);

  useEffect(() => {
    if (!user || isClient || !isAdmin) {
      setOpsLoaded(true);
      return;
    }
    let cancelled = false;
    void fetchOpsTriage()
      .then((payload) => {
        if (!cancelled) setOpsTriage(payload);
      })
      .catch(() => {
        // Non-blocking cross-brand convenience queue; keep other sources visible.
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
        opsTriage: isAdmin ? opsTriage : null,
        activeTenantUuid: tenantUuid || null,
      }),
    [
      liveShifts.today,
      liveShifts.yesterday,
      requestCounts.stale,
      requestCounts.unscheduled,
      notices.items,
      isAdmin,
      opsTriage,
      tenantUuid,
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

  const typeOptions = useMemo(
    () => extractTypeFilterOptions(allItems, effectiveBrandFilter),
    [allItems, effectiveBrandFilter],
  );
  const effectiveTypeFilter = useMemo(
    () =>
      typeFilter !== "all" && typeOptions.some((t) => t.type === typeFilter)
        ? typeFilter
        : "all",
    [typeFilter, typeOptions],
  );

  const filteredItems = useMemo(
    () =>
      filterQueueItems(allItems, {
        brandFilter: effectiveBrandFilter,
        typeFilter: effectiveTypeFilter,
      }),
    [allItems, effectiveBrandFilter, effectiveTypeFilter],
  );

  const renderedItems = useMemo(
    () =>
      expanded ? filteredItems : filteredItems.slice(0, INITIAL_VISIBLE_ROWS),
    [expanded, filteredItems],
  );

  const discardableVisible = useMemo(
    () => discardableVisibleItems(renderedItems),
    [renderedItems],
  );

  const allSourcesLoaded =
    liveShifts.loaded && requestCounts.loaded && notices.loaded && opsLoaded;
  const anySourceLoaded =
    liveShifts.loaded || requestCounts.loaded || notices.loaded || opsLoaded;

  useEffect(() => {
    setFocusIndex((prev) =>
      renderedItems.length === 0 ? 0 : Math.min(prev, renderedItems.length - 1),
    );
    rowRefs.current = rowRefs.current.slice(0, renderedItems.length);
  }, [renderedItems.length]);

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
    if (renderedItems.length === 0) return;
    const target = e.target as HTMLElement | null;
    const inRow = Boolean(target?.closest("[data-work-queue-row]"));
    if (e.key === "ArrowDown" || e.key === "j") {
      e.preventDefault();
      focusRow(inRow ? nextFocusIndex(focusIndex, 1, renderedItems.length) : 0);
      return;
    }
    if (e.key === "ArrowUp" || e.key === "k") {
      e.preventDefault();
      focusRow(
        inRow
          ? nextFocusIndex(focusIndex, -1, renderedItems.length)
          : renderedItems.length - 1,
      );
      return;
    }
    if (!inRow || target?.closest("a, button, select, input")) return;
    const item = renderedItems[Math.max(0, focusIndex)] ?? renderedItems[0];
    if (!item) return;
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

  const hiddenCount = filteredItems.length - renderedItems.length;
  const discardCount = discardableVisible.length;

  return (
    <>
      {/* Isolated source readers keep each query independent and non-blocking. */}
      <ErrorBoundary fallback={<SourceSettledFallback onSettled={markLiveSettled} />}>
        <Suspense fallback={null}>
          <LiveShiftsLoader
            tenantId={tenantId || null}
            fetchKey={liveFetchKey}
            onChange={setLiveShifts}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={<SourceSettledFallback onSettled={markRequestsSettled} />}>
        <Suspense fallback={null}>
          <RequestCountsLoader
            key={refreshTick}
            tenantId={tenantId || null}
            onChange={setRequestCounts}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={<SourceSettledFallback onSettled={markNoticesSettled} />}>
        <Suspense fallback={null}>
          <AttentionNoticesLoader
            fetchKey={noticeFetchKey}
            onChange={setNotices}
          />
        </Suspense>
      </ErrorBoundary>

      {!anySourceLoaded && !allSourcesLoaded ? (
        <section
          data-testid="admin-work-queue-skeleton"
          aria-busy="true"
          aria-label="Loading work queue"
          className="spark-card p-4 sm:p-5 space-y-3 rounded-[14px]"
        >
          <div className="skeleton-block" style={{ height: 18, width: 140 }} />
          <div className="skeleton-block" style={{ height: 34, width: "100%" }} />
          <div className="skeleton-block" style={{ height: 34, width: "100%" }} />
        </section>
      ) : allSourcesLoaded && allItems.length === 0 ? (
        <section
          data-testid="work-queue-clear"
          aria-label="Work queue"
          className="spark-card px-4 py-3 rounded-[14px] flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 text-xs min-w-0">
            <CheckCircle2
              size={15}
              strokeWidth={1.85}
              style={{ color: "var(--spark-ok-ink)" }}
              aria-hidden="true"
            />
            <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
              All queues clear
            </span>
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
          aria-label="Work queue"
          className="spark-card p-4 sm:p-5 space-y-3 rounded-[14px]"
        >
          {/* Header: title + count + quiet Active requests link */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h2
                className="text-base font-semibold m-0 leading-tight"
                style={{ color: "var(--spark-text)" }}
              >
                Work queue
              </h2>
              <span
                className="text-sm font-medium tabular-nums"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {allItems.length}
              </span>
              {!allSourcesLoaded ? (
                <span
                  className="text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Syncing…
                </span>
              ) : null}
            </div>
            <ErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <ActiveRequestsMetaLink />
              </Suspense>
            </ErrorBoundary>
          </div>

          {/* Controls: Brand select + Queue actions menu + Type filter chips */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <label className="sr-only" htmlFor="work-queue-brand-filter">
                  Filter by brand
                </label>
                <select
                  id="work-queue-brand-filter"
                  data-testid="work-queue-brand-filter"
                  value={effectiveBrandFilter}
                  onChange={(e) => {
                    setBrandFilter(e.target.value);
                    setExpanded(false);
                  }}
                  className="h-8 rounded-[8px] px-2.5 text-xs font-medium cursor-pointer max-w-[220px]"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <option value="all">
                    All brands ({allItems.length})
                  </option>
                  {brandOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label} ({option.count})
                    </option>
                  ))}
                </select>

                <div ref={menuWrapRef} className="relative">
                  <button
                    type="button"
                    data-testid="work-queue-actions-btn"
                    aria-label="Queue actions"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((prev) => !prev)}
                    className="h-8 w-8 rounded-[8px] inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                    style={{
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }}
                    title="Queue actions"
                  >
                    <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden="true" />
                  </button>

                  {menuOpen ? (
                    <div
                      role="menu"
                      aria-label="Queue actions"
                      className="absolute left-0 top-9 z-30 min-w-[240px] rounded-[8px] p-1"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        boxShadow: "var(--spark-card-shadow)",
                      }}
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
                        className="w-full text-left px-2.5 py-2 rounded-[6px] text-xs font-medium cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "var(--spark-text)",
                        }}
                      >
                        Discard {discardCount} visible{" "}
                        {discardCount === 1 ? "notice" : "notices"}…
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              <span
                className="hidden sm:inline text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                ↑↓ / j k move · Enter open · d discard
              </span>
            </div>

            {typeOptions.length > 0 ? (
              <div
                role="group"
                aria-label="Filter queue by type"
                className="flex flex-wrap items-center gap-1.5"
              >
                <button
                  type="button"
                  aria-pressed={effectiveTypeFilter === "all"}
                  onClick={() => {
                    setTypeFilter("all");
                    setExpanded(false);
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                  style={{
                    background:
                      effectiveTypeFilter === "all"
                        ? "var(--spark-surface-2)"
                        : "transparent",
                    color:
                      effectiveTypeFilter === "all"
                        ? "var(--spark-text)"
                        : "var(--spark-text-meta)",
                    border:
                      effectiveTypeFilter === "all"
                        ? "1px solid var(--spark-text-secondary)"
                        : "1px solid var(--spark-border)",
                  }}
                >
                  All
                  <span className="ml-1 tabular-nums opacity-80">
                    {typeOptions.reduce((sum, t) => sum + t.count, 0)}
                  </span>
                </button>
                {typeOptions.map((option) => {
                  const active = effectiveTypeFilter === option.type;
                  return (
                    <button
                      key={option.type}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setTypeFilter(option.type);
                        setExpanded(false);
                      }}
                      className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                      style={{
                        background: active
                          ? "var(--spark-surface-2)"
                          : "transparent",
                        color: active
                          ? "var(--spark-text)"
                          : "var(--spark-text-meta)",
                        border: active
                          ? "1px solid var(--spark-text-secondary)"
                          : "1px solid var(--spark-border)",
                      }}
                    >
                      {option.label}
                      <span className="ml-1 tabular-nums opacity-80">
                        {option.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {banner ? (
            <div
              role="status"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] text-xs"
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
                className="p-0.5 rounded-[6px] cursor-pointer"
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

          {renderedItems.length === 0 ? (
            <div
              className="py-5 px-3 rounded-[8px] flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              <span>No items match the current filter.</span>
              <button
                type="button"
                onClick={() => {
                  setBrandFilter("all");
                  setTypeFilter("all");
                }}
                className="px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer"
                style={{
                  background: "var(--spark-surface)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-hidden">
              <ul
                aria-label="Work queue items"
                onKeyDown={onListKeyDown}
                className="divide-y m-0 p-0 list-none"
                style={{
                  borderTop: "1px solid var(--spark-border)",
                }}
              >
                {renderedItems.map((item, index) => {
                  const urgent = item.tier === 0;
                  const brandDisplay = item.brandName || "Workspace";
                  return (
                    <li
                      key={item.key}
                      data-work-queue-row=""
                      ref={(el) => {
                        rowRefs.current[index] = el;
                      }}
                      tabIndex={index === focusIndex ? 0 : -1}
                      onFocus={() => setFocusIndex(index)}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("button, a")) {
                          return;
                        }
                        openRowDetail(item);
                      }}
                      className="group py-2.5 px-2 -mx-2 rounded-[8px] outline-none cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.04)] focus-visible:ring-1 focus-visible:ring-[var(--spark-lime)]"
                      style={{ borderColor: "var(--spark-border)" }}
                    >
                      {/* Mobile: crisp 2-line wrap, no horizontal scroll */}
                      <div className="flex flex-col gap-1.5 md:hidden min-w-0">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{
                                background: urgent
                                  ? "var(--spark-orange)"
                                  : "var(--spark-border)",
                              }}
                              aria-hidden="true"
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {brandDisplay}
                            </span>
                            {item.store ? (
                              <span
                                className="text-xs truncate"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                · {item.store}
                              </span>
                            ) : null}
                          </div>
                          {item.ageLabel ? (
                            <span
                              className="text-xs font-medium tabular-nums shrink-0"
                              style={{
                                color: urgent
                                  ? "var(--spark-orange)"
                                  : "var(--spark-text-meta)",
                              }}
                            >
                              {item.ageLabel}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center justify-between gap-2 min-w-0 pl-3.5">
                          <span
                            className="text-xs leading-snug break-words min-w-0 flex-1"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {item.issue}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => runItemAction(item)}
                              tabIndex={-1}
                              className="px-2.5 py-1 rounded-[8px] text-xs font-semibold whitespace-nowrap cursor-pointer"
                              style={{
                                background: "var(--spark-surface-2)",
                                color: urgent
                                  ? "var(--spark-orange)"
                                  : "var(--spark-text)",
                                border: urgent
                                  ? "1px solid color-mix(in srgb, var(--spark-orange) 40%, transparent)"
                                  : "1px solid var(--spark-border)",
                              }}
                            >
                              {item.actionLabel}
                            </button>
                            {item.discardable ? (
                              <button
                                type="button"
                                disabled={discarding}
                                tabIndex={-1}
                                aria-label="Discard for all admins"
                                title="Discard for all admins"
                                onClick={() => handleDiscardItems([item])}
                                className="h-7 w-7 rounded-[8px] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  color: "var(--spark-text-meta)",
                                }}
                              >
                                <X size={13} strokeWidth={2} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Desktop: Brand · Issue + Store · Age · One action */}
                      <div className="hidden md:flex items-center gap-3 min-w-0">
                        <div className="flex items-center gap-2 w-[144px] shrink-0 min-w-0">
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{
                              background: urgent
                                ? "var(--spark-orange)"
                                : "var(--spark-border)",
                            }}
                            aria-hidden="true"
                          />
                          <span
                            className="text-xs font-semibold truncate"
                            style={{ color: "var(--spark-text)" }}
                            title={brandDisplay}
                          >
                            {brandDisplay}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 flex items-baseline gap-x-2">
                          <span
                            className="text-xs leading-snug truncate"
                            style={{ color: "var(--spark-text)" }}
                            title={item.issue}
                          >
                            {item.issue}
                          </span>
                          {item.store ? (
                            <span
                              className="text-xs truncate shrink-0 max-w-[180px]"
                              style={{ color: "var(--spark-text-meta)" }}
                              title={item.store}
                            >
                              · {item.store}
                            </span>
                          ) : null}
                        </div>

                        <span
                          className="text-xs font-medium tabular-nums w-[34px] text-right shrink-0"
                          style={{
                            color: urgent
                              ? "var(--spark-orange)"
                              : "var(--spark-text-meta)",
                          }}
                        >
                          {item.ageLabel ?? ""}
                        </span>

                        <div className="flex items-center justify-end gap-1 w-[106px] shrink-0">
                          <button
                            type="button"
                            onClick={() => runItemAction(item)}
                            tabIndex={-1}
                            title={
                              item.actionKind === "ops_switch"
                                ? `Switch to ${brandDisplay} and open`
                                : undefined
                            }
                            className="px-2.5 py-1 rounded-[8px] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors hover:opacity-90"
                            style={{
                              background: "var(--spark-surface-2)",
                              color: urgent
                                ? "var(--spark-orange)"
                                : "var(--spark-text)",
                              border: urgent
                                ? "1px solid color-mix(in srgb, var(--spark-orange) 40%, transparent)"
                                : "1px solid var(--spark-border)",
                            }}
                          >
                            {item.actionLabel}
                          </button>
                          {item.discardable ? (
                            <button
                              type="button"
                              disabled={discarding}
                              tabIndex={-1}
                              aria-label="Discard for all admins"
                              title="Discard for all admins"
                              onClick={() => handleDiscardItems([item])}
                              className="h-7 w-7 rounded-[8px] inline-flex items-center justify-center shrink-0 cursor-pointer transition-opacity disabled:opacity-40 opacity-100 [@media(hover:hover)]:opacity-40 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-[rgba(var(--spark-ink-rgb),0.08)]"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: "var(--spark-text-meta)",
                              }}
                            >
                              <X size={13} strokeWidth={2} aria-hidden="true" />
                            </button>
                          ) : (
                            <span className="h-7 w-7 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {hiddenCount > 0 || (expanded && filteredItems.length > INITIAL_VISIBLE_ROWS) ? (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {expanded
                  ? `Show first ${INITIAL_VISIBLE_ROWS}`
                  : `Show all ${filteredItems.length} items`}
              </button>
            </div>
          ) : null}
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

export const AdminWorkQueue: React.FC<AdminWorkQueueProps> = ({
  refreshTick = 0,
}) => {
  const user = useAuthStore((s) => s.user);
  const { isClient } = useSparkRole();
  if (!user || isClient) return null;
  return (
    <ErrorBoundary fallback={null}>
      <AdminWorkQueueInner refreshTick={refreshTick} />
    </ErrorBoundary>
  );
};

export default AdminWorkQueue;

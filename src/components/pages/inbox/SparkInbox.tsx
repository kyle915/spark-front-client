import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  fetchQuery,
  useLazyLoadQuery,
  useRelayEnvironment,
} from "react-relay/hooks";
import {
  commitLocalUpdate,
  commitMutation,
  type IEnvironment,
} from "relay-runtime";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  ArrowRight,
  Check,
  CheckCheck,
  Copy,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { COMMUNICATION_HUB_TABS } from "@/shared/sparkHubNav";
import SparkGhostButton from "@/shared/SparkGhostButton";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import type { ActionPhase } from "@/motion/opsMotion";
import { useAuthStore } from "@/store/authStore";
import { apiOrigin, authHeader } from "@/api/httpClient";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import useSparkRole from "@/hooks/useSparkRole";
import {
  refreshSidebarCounts,
  useSidebarCounts,
} from "@/hooks/useSidebarCounts";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
} from "@/requests/requestApprovalSync";
import {
  buildAlertReadKey,
  isAlertUnread,
  loadAlertReadState,
  markAlertKeysRead,
  markAllAlertsReadForTenant,
  subscribeAlertsReadChanged,
} from "@/components/pages/alerts/alertsReadSync";
import LinkedSheetChip from "@/components/inputs/LinkedSheetChip";
const RequestQuickPeekSheet = lazy(
  () => import("@/requests/RequestQuickPeekSheet"),
);
import {
  stepQuickPeekIndex,
  type QuickPeekItem,
} from "@/requests/quickPeekNav";
import {
  approvableSelectedUuids,
  countInboxQuickFilters,
  filterInboxByQuickFilter,
  filterInboxItems,
  formatInboxTimeRange,
  INBOX_KIND_META,
  INBOX_PAGE_SIZE,
  inboxEndCursor,
  inboxHasMore,
  isInboxItemActionable,
  mergeInboxByUuid,
  parseInboxHubStream,
  resolveNextInboxActiveUuid,
  stepInboxFocusIndex,
  type InboxFilterTab,
  type InboxHubStream,
  type InboxQuickFilter,
} from "./inboxListFilters";
import type { InboxActionItem } from "./InboxDetailPane";

const LazyRecentActivityStream = lazy(() =>
  import("./InboxActivityStreams").then((m) => ({
    default: m.RecentActivityStream,
  })),
);
const LazyClientFeedbackStream = lazy(() =>
  import("./InboxActivityStreams").then((m) => ({
    default: m.ClientFeedbackStream,
  })),
);
const InboxDetailPane = lazy(() => import("./InboxDetailPane"));

const LazyCrossTenantOpsTriageStrip = lazy(
  () => import("@/components/dashboard/CrossTenantOpsTriageStrip"),
);

function commitApproveRequest(
  environment: IEnvironment,
  id: string,
): Promise<{ success: boolean; message: string }> {
  return new Promise((resolve) => {
    commitMutation<ApproveRequestMutationType>(environment, {
      mutation: ApproveRequestMutation,
      variables: { input: { id } },
      onCompleted: (res) => {
        const payload = res.approveRequest;
        resolve({
          success: Boolean(payload?.success),
          message: payload?.message ?? "",
        });
      },
      onError: (err) => {
        resolve({
          success: false,
          message: err?.message || "Couldn't approve request.",
        });
      },
    });
  });
}

function commitDeclineRequest(
  environment: IEnvironment,
  id: string,
  declineReason?: string,
): Promise<{ success: boolean; message: string }> {
  return new Promise((resolve) => {
    commitMutation<DeclineRequestMutationType>(environment, {
      mutation: DeclineRequestMutation,
      variables: {
        input: {
          id,
          declineReason: declineReason?.trim() || null,
        },
      },
      onCompleted: (res) => {
        const payload = res.declineRequest;
        resolve({
          success: Boolean(payload?.success),
          message: payload?.message ?? "",
        });
      },
      onError: (err) => {
        resolve({
          success: false,
          message: err?.message || "Couldn't decline request.",
        });
      },
    });
  });
}

type RawActionItem = Omit<InboxActionItem, "alertReadKey" | "unread"> & {
  eventDateYmd?: string | null;
};

type ScopedInboxItem = InboxActionItem & {
  eventDateYmd?: string | null;
};

type InboxSortKey = "urgency" | "soonest" | "newest";

const reqLabelFromId = (globalId: string): string => {
  try {
    const decoded = atob(globalId);
    const m = decoded.match(/:(\d+)$/);
    if (m) return `REQ-${m[1]}`;
  } catch {
    /* ignore */
  }
  return `REQ-${globalId.slice(-4).toUpperCase()}`;
};

const fmtAgo = (iso: string): string => {
  try {
    const normalized = iso.replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T");
    const then = new Date(normalized).getTime();
    if (!Number.isFinite(then)) return iso;
    const diff = Date.now() - then;
    if (diff < 60_000) return "just now";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    if (diff < 7 * 86_400_000)
      return `${Math.floor(diff / 86_400_000)}d ago`;
    return new Date(then).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
};

type RequestNode = NonNullable<
  NonNullable<
    NonNullable<RequestsQueryType["response"]["requests"]>["edges"]
  >[number]
>["node"];

const toActionItems = (
  nodes: Array<NonNullable<RequestNode>>,
  kinds: ReadonlyArray<"pending" | "declined">,
): RawActionItem[] => {
  const cutoff72 = Date.now() - 72 * 60 * 60 * 1000;
  const cutoff7d = Date.now() - 7 * 86_400_000;
  const out: RawActionItem[] = [];
  const wantPending = kinds.includes("pending");
  const wantDeclined = kinds.includes("declined");

  for (const r of nodes) {
    const slug = (r.status?.slug ?? r.status?.name ?? "")
      .toString()
      .toLowerCase();
    const created = r.createdAt ? new Date(r.createdAt).getTime() : NaN;
    const updated = r.updatedAt ? new Date(r.updatedAt).getTime() : NaN;
    const id = String(r.id);
    const reqId = reqLabelFromId(id);
    const venue = r.retailer?.name ?? r.name ?? "—";
    const market =
      r.market || r.retailer?.location?.name || r.location?.name || "—";
    const stateCode =
      r.state?.code ?? r.retailer?.location?.state?.code ?? null;
    const address = r.address ?? null;
    const dateLabel = r.date
      ? new Date(r.date).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "Date TBD";
    const timeLabel = formatInboxTimeRange(r.startTime, r.endTime) || null;
    const statusLabel = r.status?.name ?? "Pending";
    const requester = r.client?.name ?? r.distributor?.name ?? "—";
    const products = (r.products ?? [])
      .map((p) => p?.name?.trim())
      .filter((name): name is string => Boolean(name));
    const openShiftsOpen = (r.openShifts ?? []).filter(
      (s) => s && (s.status ?? "").toLowerCase() === "open",
    ).length;

    const base = {
      id,
      uuid: String(r.uuid),
      reqId,
      venue,
      requestName: r.name ?? null,
      market,
      stateCode,
      address,
      dateLabel,
      eventDateYmd: r.date ? String(r.date).slice(0, 10) : null,
      timeLabel,
      requestType: r.requestType?.name ?? null,
      schedulingStatus: r.schedulingStatus ?? null,
      products,
      requester,
      eventId: r.event?.id ?? null,
      eventUuid: r.event?.uuid ?? null,
      assignedBaCount: r.event?.assignedAmbassadorsCount ?? 0,
      confirmedBaCount: r.event?.confirmedAmbassadorsCount ?? 0,
      openShiftsOpen,
      recapsFiledCount: r.recapsFiledCount ?? 0,
      createdAt: r.createdAt ?? "",
      updatedAt: r.updatedAt ?? "",
    };

    if (wantPending && slug === "pending") {
      const isBreach = Number.isFinite(created) && created <= cutoff72;
      out.push({
        ...base,
        statusSlug: slug || "pending",
        statusLabel,
        whenIso: r.createdAt ?? "",
        kind: isBreach ? "sla" : "pending",
      });
    } else if (
      wantDeclined &&
      slug === "declined" &&
      Number.isFinite(updated) &&
      updated >= cutoff7d
    ) {
      out.push({
        ...base,
        statusSlug: "declined",
        statusLabel: r.status?.name ?? "Declined",
        whenIso: r.updatedAt ?? "",
        kind: "declined",
      });
    }
  }
  return out;
};

const nodesFromQuery = (
  data: RequestsQueryType["response"] | null | undefined,
): Array<NonNullable<RequestNode>> =>
  data?.requests?.edges
    ?.map((e) => e?.node)
    ?.filter((n): n is NonNullable<RequestNode> => Boolean(n)) ?? [];

function useIsDesktopSplit(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 1024px)").matches
      : true,
  );
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (ev: MediaQueryListEvent) => setIsDesktop(ev.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

const DoneMarkSvg: React.FC = () => (
  <svg
    className="spark-done-mark mx-auto mb-3"
    width="36"
    height="36"
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
  >
    <circle cx="18" cy="18" r="15" />
    <path d="M11.5 18.5 16 23l8.5-9.5" />
  </svg>
);

const InboxSkeleton: React.FC = () => (
  <div
    className="space-y-5 w-full"
    aria-busy="true"
    aria-label="Loading Inbox & Activity"
  >
    <div className="space-y-2">
      <div className="skeleton-block" style={{ height: 11, width: 160 }} />
      <div className="skeleton-block" style={{ height: 32, width: 260 }} />
    </div>
    <div className="spark-card px-3 py-2.5 flex items-center justify-between gap-2.5 flex-wrap">
      <div className="flex items-center gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton-block" style={{ height: 24, width: 112 }} />
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton-block" style={{ height: 24, width: 78 }} />
        ))}
      </div>
    </div>
    <div className="flex flex-col lg:flex-row gap-4">
      <div className="w-full lg:w-[400px] xl:w-[440px] lg:shrink-0 spark-card p-4 space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton-block" style={{ height: 64 }} />
        ))}
      </div>
      <div className="hidden lg:block flex-1 spark-card p-5 space-y-4">
        <div className="skeleton-block" style={{ height: 24, width: 240 }} />
        <div className="skeleton-block" style={{ height: 42 }} />
        <div className="skeleton-block" style={{ height: 160 }} />
      </div>
    </div>
  </div>
);

const StreamFallback: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="spark-card p-5 space-y-3"
    aria-busy="true"
    aria-label={label}
  >
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="skeleton-block" style={{ height: 58 }} />
    ))}
  </div>
);

const SidebarUnreadSync: React.FC<{ onUnread: (n: number) => void }> = ({
  onUnread,
}) => {
  const counts = useSidebarCounts();
  useEffect(() => {
    onUnread(counts.alertsUnread);
  }, [counts.alertsUnread, onUnread]);
  return null;
};

const Inner: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantId } = useAuthStore();
  const { isClient, isAdmin } = useSparkRole();
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const isDesktopSplit = useIsDesktopSplit();
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const activeStream = parseInboxHubStream(searchParams.get("tab"));
  const setActiveStream = useCallback(
    (next: InboxHubStream) => {
      const copy = new URLSearchParams(searchParams);
      if (next === "needs_you") copy.delete("tab");
      else copy.set("tab", next);
      setSearchParams(copy, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // Server-filtered pages (not silent first:500). Pending + recent
  // declined each get their own cursor window; Load more walks pending.
  const declinedVars = useMemo(
    () => ({
      first: INBOX_PAGE_SIZE,
      filters: tenantId
        ? { tenantId, statusSlug: "declined", dateSort: "desc", ...territoryArgs }
        : null,
    }),
    [tenantId, territoryArgs],
  );
  const pendingData = useLazyLoadQuery<RequestsQueryType>(
    RequestsQuery,
    {
      first: INBOX_PAGE_SIZE,
      filters: tenantId
        ? { tenantId, statusSlugs: ["pending", "queue"], ...territoryArgs }
        : null,
    },
    { fetchPolicy: "store-or-network" },
  );
  const declinedData = useLazyLoadQuery<RequestsQueryType>(
    RequestsQuery,
    declinedVars,
    { fetchPolicy: "store-or-network" },
  );

  const [readEpoch, setReadEpoch] = useState(0);
  useEffect(
    () => subscribeAlertsReadChanged(() => setReadEpoch((e) => e + 1)),
    [],
  );

  const [sidebarUnread, setSidebarUnread] = useState(0);
  const [activitySummary, setActivitySummary] = useState<{
    total: number;
    unread: number;
    markAll: (() => void) | null;
  }>({ total: 0, unread: 0, markAll: null });
  const [feedbackSummary, setFeedbackSummary] = useState<{
    total: number;
    open: number;
  }>({ total: 0, open: 0 });

  const handleActivitySummary = useCallback(
    (summary: { total: number; unread: number; markAll: () => void }) => {
      setActivitySummary(summary);
    },
    [],
  );
  const handleFeedbackCount = useCallback(
    (summary: { total: number; open: number }) => {
      setFeedbackSummary(summary);
    },
    [],
  );

  const [actingOn, setActingOn] = useState<{
    uuid: string;
    verb: "approve" | "decline";
  } | null>(null);
  const [rowPhases, setRowPhases] = useState<Record<string, ActionPhase>>({});
  const [exitingUuids, setExitingUuids] = useState<Set<string>>(new Set());
  const [bulkPhase, setBulkPhase] = useState<ActionPhase>("idle");

  const [activeTab, setActiveTab] = useState<InboxFilterTab>("all");
  const [quickFilter, setQuickFilter] = useState<InboxQuickFilter>("all");
  const [sortBy, setSortBy] = useState<InboxSortKey>("urgency");
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [bulkDeclineOpen, setBulkDeclineOpen] = useState(false);
  const [bulkDeclineReason, setBulkDeclineReason] = useState("");
  const [briefCopied, setBriefCopied] = useState(false);
  const [selectedUuids, setSelectedUuids] = useState<Set<string>>(new Set());
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const [activeUuid, setActiveUuid] = useState<string | null>(null);

  const [declineFor, setDeclineFor] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [peekIndex, setPeekIndex] = useState<number | null>(null);
  const [optimisticallyResolved, setOptimisticallyResolved] = useState<
    Set<string>
  >(new Set());
  const [extraPending, setExtraPending] = useState<RawActionItem[]>([]);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);
  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());

  useEffect(() => {
    if (isDesktopSplit) {
      setPeekIndex(null);
    }
  }, [isDesktopSplit]);

  // Undo state for 4.5-second dismiss recovery.
  const [undoBanner, setUndoBanner] = useState<{
    uuids: string[];
    label: string;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem("@spark.inbox.dismissed");
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  });

  const persistDismissed = (next: Set<string>) => {
    try {
      localStorage.setItem(
        "@spark.inbox.dismissed",
        JSON.stringify([...next]),
      );
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    return () => {
      if (undoTimerRef.current != null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const page1Pending = useMemo(
    () => toActionItems(nodesFromQuery(pendingData), ["pending"]),
    [pendingData],
  );
  const page1Declined = useMemo(
    () => toActionItems(nodesFromQuery(declinedData), ["declined"]),
    [declinedData],
  );

  const pendingRosterKey = [
    tenantId ?? "",
    inboxEndCursor(pendingData?.requests?.pageInfo) ?? "",
    String(Boolean(pendingData?.requests?.pageInfo?.hasNextPage)),
    String(page1Pending.length),
  ].join("|");

  useEffect(() => {
    setExtraPending([]);
    setEndCursor(inboxEndCursor(pendingData?.requests?.pageInfo));
    setHasMore(inboxHasMore(pendingData?.requests?.pageInfo));
    setLoadMoreError(null);
    loadingMoreRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roster key
  }, [pendingRosterKey]);

  const pendingItems = useMemo(
    () => mergeInboxByUuid(page1Pending, extraPending),
    [page1Pending, extraPending],
  );

  const allItems: ScopedInboxItem[] = useMemo(() => {
    void readEpoch;
    const { readKeys, clearedAtMs } = loadAlertReadState(tenantId);
    const rank: Record<InboxActionItem["kind"], number> = {
      sla: 0,
      pending: 1,
      declined: 2,
    };
    return [...pendingItems, ...page1Declined]
      .filter(
        (i) =>
          !dismissed.has(i.uuid) && !optimisticallyResolved.has(i.uuid),
      )
      .map((item) => {
        const alertKind = item.kind === "declined" ? "decline" : "request";
        const alertReadKey = buildAlertReadKey(
          alertKind,
          item.id,
          item.whenIso,
        );
        const unread = isAlertUnread({
          kind: alertKind,
          id: item.id,
          timestamp: item.whenIso,
          readKeys,
          clearedAtMs,
        });
        return {
          ...item,
          alertReadKey,
          unread,
        };
      })
      .sort((a, b) => {
        if (rank[a.kind] !== rank[b.kind]) return rank[a.kind] - rank[b.kind];
        if (a.kind !== "declined") {
          return (
            new Date(a.whenIso).getTime() - new Date(b.whenIso).getTime()
          );
        }
        return new Date(b.whenIso).getTime() - new Date(a.whenIso).getTime();
      });
  }, [
    pendingItems,
    page1Declined,
    dismissed,
    optimisticallyResolved,
    tenantId,
    readEpoch,
  ]);

  const itemByUuid = useMemo(() => {
    const map = new Map<string, ScopedInboxItem>();
    for (const item of allItems) map.set(item.uuid, item);
    return map;
  }, [allItems]);

  const counts = useMemo(
    () => ({
      all: allItems.length,
      sla: allItems.filter((i) => i.kind === "sla").length,
      pending: allItems.filter((i) => i.kind === "pending").length,
      declined: allItems.filter((i) => i.kind === "declined").length,
    }),
    [allItems],
  );

  const tabFilteredItems = useMemo(
    () => filterInboxItems(allItems, activeTab),
    [allItems, activeTab],
  );

  const quickCounts = useMemo(
    () => countInboxQuickFilters(tabFilteredItems),
    [tabFilteredItems],
  );

  const items = useMemo(() => {
    const byQuick = filterInboxByQuickFilter(
      tabFilteredItems,
      quickFilter,
    ) as ScopedInboxItem[];
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? byQuick.filter((it) =>
          [
            it.reqId,
            it.venue,
            it.market,
            it.stateCode ?? "",
            it.requester,
            it.requestType ?? "",
            it.dateLabel,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : byQuick;
    if (sortBy === "urgency") return matched;
    return [...matched].sort((a, b) => {
      if (sortBy === "soonest") {
        const da = a.eventDateYmd ?? "9999-12-31";
        const db = b.eventDateYmd ?? "9999-12-31";
        const cmp = da.localeCompare(db);
        if (cmp !== 0) return cmp;
      }
      return new Date(b.whenIso).getTime() - new Date(a.whenIso).getTime();
    });
  }, [tabFilteredItems, quickFilter, searchQuery, sortBy]);

  const effectiveActiveIndex = useMemo(() => {
    if (items.length === 0) return -1;
    if (activeUuid) {
      const idx = items.findIndex((it) => it.uuid === activeUuid);
      if (idx >= 0) return idx;
    }
    return Math.max(0, Math.min(focusedIndex, items.length - 1));
  }, [items, activeUuid, focusedIndex]);

  const activeItem =
    effectiveActiveIndex >= 0 ? items[effectiveActiveIndex] : null;
  const nextItem =
    effectiveActiveIndex >= 0 && effectiveActiveIndex + 1 < items.length
      ? items[effectiveActiveIndex + 1]
      : null;

  useEffect(() => {
    setFocusedIndex((cur) =>
      items.length === 0 ? 0 : Math.min(cur, items.length - 1),
    );
  }, [items.length]);

  const effectiveActivityUnread =
    activeStream === "activity"
      ? activitySummary.unread
      : Math.max(sidebarUnread, activitySummary.unread);

  const streamTabs: readonly LeafTabOption<InboxHubStream>[] = useMemo(
    () => [
      { key: "needs_you", label: `Needs You · ${counts.all}` },
      {
        key: "activity",
        label:
          effectiveActivityUnread > 0
            ? `Recent Activity · ${effectiveActivityUnread} unread`
            : "Recent Activity",
      },
      {
        key: "feedback",
        label:
          feedbackSummary.open > 0
            ? `Client Feedback · ${feedbackSummary.open} open`
            : "Client Feedback",
      },
    ],
    [counts.all, effectiveActivityUnread, feedbackSummary.open],
  );

  const loadMorePending = useCallback(async () => {
    if (!tenantId || !endCursor || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const next = await fetchQuery<RequestsQueryType>(
        environment,
        RequestsQuery,
        {
          first: INBOX_PAGE_SIZE,
          after: endCursor,
          filters: { tenantId, statusSlugs: ["pending", "queue"], ...territoryArgs },
        },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const mapped = toActionItems(nodesFromQuery(next), ["pending"]);
      setExtraPending((prev) => mergeInboxByUuid(prev, mapped));
      setEndCursor(inboxEndCursor(next?.requests?.pageInfo));
      setHasMore(inboxHasMore(next?.requests?.pageInfo));
    } catch (e) {
      setLoadMoreError(
        e instanceof Error ? e.message : "Could not load more inbox items.",
      );
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [tenantId, endCursor, hasMore, environment, territoryArgs]);

  const animateOutAndCommit = useCallback(
    (uuids: string[], commit: () => void) => {
      if (uuids.length === 0) return;
      const removedSet = new Set(uuids);
      const nextActiveUuid = resolveNextInboxActiveUuid(
        items,
        removedSet,
        activeItem?.uuid ?? null,
      );
      setExitingUuids((prev) => {
        const next = new Set(prev);
        for (const u of uuids) next.add(u);
        return next;
      });
      window.setTimeout(() => {
        commit();
        setActiveUuid(nextActiveUuid);
        if (nextActiveUuid) {
          const nextRemaining = items.filter((it) => !removedSet.has(it.uuid));
          const nextIdx = nextRemaining.findIndex(
            (it) => it.uuid === nextActiveUuid,
          );
          if (nextIdx >= 0) setFocusedIndex(nextIdx);
        } else {
          setFocusedIndex(0);
        }
        setDeclineFor((cur) => (cur && removedSet.has(cur) ? null : cur));
        setExitingUuids((prev) => {
          const next = new Set(prev);
          for (const u of uuids) next.delete(u);
          return next;
        });
        setSelectedUuids((prev) => {
          if (prev.size === 0) return prev;
          const next = new Set(prev);
          for (const u of uuids) next.delete(u);
          return next;
        });
      }, 200);
    },
    [items, activeItem?.uuid],
  );

  const stageUndo = useCallback((uuids: string[], label: string) => {
    if (undoTimerRef.current != null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoBanner({ uuids, label });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoBanner(null);
      undoTimerRef.current = null;
    }, 4500);
  }, []);

  const handleUndoDismiss = useCallback(() => {
    if (!undoBanner) return;
    const restore = undoBanner.uuids;
    if (undoTimerRef.current != null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoBanner(null);
    setDismissed((prev) => {
      const next = new Set(prev);
      for (const u of restore) next.delete(u);
      persistDismissed(next);
      return next;
    });
  }, [undoBanner]);

  const dismissMany = useCallback(
    (uuids: string[], customLabel?: string) => {
      if (uuids.length === 0) return;
      const alertKeys: string[] = [];
      for (const u of uuids) {
        const row = itemByUuid.get(u);
        if (row) {
          alertKeys.push(row.alertReadKey);
        }
      }
      if (alertKeys.length > 0) {
        markAlertKeysRead(alertKeys);
      }
      animateOutAndCommit(uuids, () => {
        setDismissed((prev) => {
          const next = new Set(prev);
          for (const u of uuids) next.add(u);
          persistDismissed(next);
          return next;
        });
        stageUndo(
          uuids,
          customLabel ??
            (uuids.length === 1
              ? "Dismissed 1 item from your inbox."
              : `Dismissed ${uuids.length} items from your inbox.`),
        );
      });
    },
    [animateOutAndCommit, itemByUuid, stageUndo],
  );

  const dismissOne = useCallback(
    (uuid: string) => {
      if (exitingUuids.has(uuid)) return;
      dismissMany([uuid]);
    },
    [dismissMany, exitingUuids],
  );

  const dismissAll = () => {
    const targets = items.map((i) => i.uuid);
    dismissMany(targets, `Dismissed ${targets.length} items from view.`);
  };

  const handleMarkItemRead = useCallback((item: InboxActionItem) => {
    markAlertKeysRead([item.alertReadKey]);
  }, []);

  const syncDecisionToStores = useCallback(
    (
      decidedItems: InboxActionItem[],
      decision: "approved" | "declined",
      reason?: string | null,
    ) => {
      if (decidedItems.length === 0) return;
      const ids = decidedItems.map((i) => i.id);
      const uuids = decidedItems.map((i) => i.uuid);
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, ids, decision, {
          declineReason: reason,
        }),
      );
      notifyRequestApprovalChanged({
        ids,
        uuids,
        decision,
        source: "inbox",
      });
      markAlertKeysRead(decidedItems.map((i) => i.alertReadKey));
      void refreshSidebarCounts(environment, tenantId);
    },
    [environment, tenantId],
  );

  const handleApprove = useCallback(
    async (uuid: string) => {
      if (actingOn || bulkPhase !== "idle" || exitingUuids.has(uuid)) return;
      const target = itemByUuid.get(uuid);
      if (!target) return;
      setActingOn({ uuid, verb: "approve" });
      setRowPhases((prev) => ({ ...prev, [uuid]: "pending" }));
      try {
        const result = await commitApproveRequest(environment, target.id);
        if (result.success) {
          setRowPhases((prev) => ({ ...prev, [uuid]: "success" }));
          syncDecisionToStores([target], "approved");
          showAlert(result.message || "Request approved.", "success");
          window.setTimeout(() => {
            animateOutAndCommit([uuid], () => {
              setOptimisticallyResolved((prev) => {
                const next = new Set(prev);
                next.add(uuid);
                return next;
              });
              setRowPhases((prev) => {
                const next = { ...prev };
                delete next[uuid];
                return next;
              });
            });
          }, 260);
        } else {
          setRowPhases((prev) => ({ ...prev, [uuid]: "idle" }));
          showAlert(result.message || "Couldn't approve.", "error");
        }
      } finally {
        setActingOn(null);
      }
    },
    [
      actingOn,
      bulkPhase,
      exitingUuids,
      itemByUuid,
      environment,
      syncDecisionToStores,
      showAlert,
      animateOutAndCommit,
    ],
  );

  const handleBulkApprove = async () => {
    const uuids = approvableSelectedUuids(allItems, selectedUuids);
    if (uuids.length === 0 || bulkPhase !== "idle" || actingOn) return;
    setBulkPhase("pending");
    const outcomes = await Promise.all(
      uuids.map(async (uuid) => {
        const row = itemByUuid.get(uuid);
        if (!row)
          return { uuid, row: null, ok: false, message: "Missing item" };
        const r = await commitApproveRequest(environment, row.id);
        return { uuid, row, ok: r.success, message: r.message };
      }),
    );
    const succeededRows = outcomes
      .filter(
        (
          o,
        ): o is {
          uuid: string;
          row: InboxActionItem;
          ok: true;
          message: string;
        } => Boolean(o.ok && o.row),
      )
      .map((o) => o.row);
    const succeeded = succeededRows.map((r) => r.uuid);
    const failed = outcomes.length - succeeded.length;
    if (succeeded.length > 0) {
      setBulkPhase("success");
      syncDecisionToStores(succeededRows, "approved");
      showAlert(
        failed === 0
          ? `Approved ${succeeded.length} ${
              succeeded.length === 1 ? "request" : "requests"
            }.`
          : `Approved ${succeeded.length} of ${outcomes.length} requests (${failed} failed).`,
        failed === 0 ? "success" : "warning",
      );
      window.setTimeout(() => {
        animateOutAndCommit(succeeded, () => {
          setOptimisticallyResolved((prev) => {
            const next = new Set(prev);
            for (const u of succeeded) next.add(u);
            return next;
          });
        });
        setBulkPhase("idle");
      }, 320);
    } else {
      setBulkPhase("idle");
      showAlert(
        outcomes[0]?.message || "Couldn't approve selected requests.",
        "error",
      );
    }
  };

  const handleBulkDecline = async () => {
    const uuids = approvableSelectedUuids(allItems, selectedUuids);
    if (uuids.length === 0 || bulkPhase !== "idle" || actingOn) return;
    const reason = bulkDeclineReason.trim();
    setBulkPhase("pending");
    const outcomes = await Promise.all(
      uuids.map(async (uuid) => {
        const row = itemByUuid.get(uuid);
        if (!row)
          return { uuid, row: null, ok: false, message: "Missing item" };
        const r = await commitDeclineRequest(environment, row.id, reason);
        return { uuid, row, ok: r.success, message: r.message };
      }),
    );
    const succeededRows = outcomes
      .filter(
        (
          o,
        ): o is {
          uuid: string;
          row: ScopedInboxItem;
          ok: true;
          message: string;
        } => Boolean(o.ok && o.row),
      )
      .map((o) => o.row);
    const succeeded = succeededRows.map((r) => r.uuid);
    const failed = outcomes.length - succeeded.length;
    setBulkDeclineOpen(false);
    setBulkDeclineReason("");
    if (succeeded.length > 0) {
      setBulkPhase("success");
      syncDecisionToStores(succeededRows, "declined", reason || null);
      showAlert(
        failed === 0
          ? `Declined ${succeeded.length} ${succeeded.length === 1 ? "request" : "requests"}.`
          : `Declined ${succeeded.length} of ${outcomes.length} requests (${failed} failed).`,
        failed === 0 ? "success" : "warning",
      );
      window.setTimeout(() => {
        animateOutAndCommit(succeeded, () => {
          setOptimisticallyResolved((prev) => {
            const next = new Set(prev);
            for (const u of succeeded) next.add(u);
            return next;
          });
        });
        setBulkPhase("idle");
      }, 320);
    } else {
      setBulkPhase("idle");
      showAlert(
        outcomes[0]?.message || "Couldn't decline selected requests.",
        "error",
      );
    }
  };

  const handleCopyTriageBrief = async () => {
    const scopeSuffix =
      scope.active && scope.summaryLabel ? ` (${scope.summaryLabel})` : "";
    const lines = [
      `Inbox Triage Brief${scopeSuffix} — ${items.length} shown (${counts.sla} waiting 3d+ · ${counts.pending} pending · ${counts.declined} declined 7d)`,
      "",
      ...items.slice(0, 25).map(
        (it) =>
          `• [${INBOX_KIND_META[it.kind].shortLabel}] ${it.reqId} · ${it.venue} (${it.market}) · ${it.dateLabel} · ${it.requester}`,
      ),
    ];
    if (items.length > 25) {
      lines.push(`…and ${items.length - 25} more.`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setBriefCopied(true);
      showAlert(`Copied ${items.length} inbox triage items to clipboard.`, "success");
      window.setTimeout(() => setBriefCopied(false), 2000);
    } catch {
      showAlert("Could not copy triage brief to clipboard.", "error");
    }
  };

  const handleDecline = useCallback(
    async (uuid: string, reason: string) => {
      if (actingOn) return;
      const target = itemByUuid.get(uuid);
      if (!target) return;
      setActingOn({ uuid, verb: "decline" });
      try {
        const result = await commitDeclineRequest(
          environment,
          target.id,
          reason,
        );
        if (result.success) {
          syncDecisionToStores([target], "declined", reason.trim() || null);
          showAlert(result.message || "Request declined.", "success");
          setDeclineFor(null);
          setDeclineReason("");
          animateOutAndCommit([uuid], () => {
            setOptimisticallyResolved((prev) => {
              const next = new Set(prev);
              next.add(uuid);
              return next;
            });
          });
        } else {
          showAlert(result.message || "Couldn't decline.", "error");
        }
      } finally {
        setActingOn(null);
      }
    },
    [
      actingOn,
      itemByUuid,
      environment,
      syncDecisionToStores,
      showAlert,
      animateOutAndCommit,
    ],
  );

  const toggleSelectOne = useCallback((uuid: string) => {
    setSelectedUuids((prev) => {
      const next = new Set(prev);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  }, []);

  const allVisibleSelected =
    items.length > 0 && items.every((i) => selectedUuids.has(i.uuid));
  const toggleSelectAllVisible = () => {
    setSelectedUuids((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const i of items) next.delete(i.uuid);
      } else {
        for (const i of items) next.add(i.uuid);
      }
      return next;
    });
  };

  const stepActiveItem = useCallback(
    (delta: -1 | 1) => {
      if (items.length === 0) return;
      const start = effectiveActiveIndex < 0 ? 0 : effectiveActiveIndex;
      const next = stepInboxFocusIndex(start, items.length, delta);
      const target = items[next];
      if (!target) return;
      setFocusedIndex(next);
      setActiveUuid(target.uuid);
      setDeclineFor((cur) => (cur && cur !== target.uuid ? null : cur));
      rowRefs.current.get(target.uuid)?.scrollIntoView({ block: "nearest" });
    },
    [items, effectiveActiveIndex],
  );

  const selectQueueRow = useCallback(
    (index: number) => {
      const target = items[index];
      if (!target) return;
      setFocusedIndex(index);
      setActiveUuid(target.uuid);
      setDeclineFor((cur) => (cur && cur !== target.uuid ? null : cur));
      if (!isDesktopSplit) {
        setPeekIndex(index);
      }
    },
    [items, isDesktopSplit],
  );

  const handleOpenStore = useCallback((item: InboxActionItem) => {
    useStoreSheetStore.getState().openStoreSheet({
      requestId: item.id,
      storeName: item.venue,
      address: item.address ?? undefined,
      fallbackTitle: item.venue,
    });
  }, []);

  // Global "/" shortcut focuses instant inbox search across all 3 streams.
  useEffect(() => {
    const onSlashKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onSlashKey);
    return () => window.removeEventListener("keydown", onSlashKey);
  }, []);

  // Superhuman / Plane keyboard triage on Needs You when mobile Quick-Peek is closed.
  useEffect(() => {
    if (
      activeStream !== "needs_you" ||
      peekIndex !== null ||
      items.length === 0
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        stepActiveItem(1);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        stepActiveItem(-1);
      } else if (e.key === "x") {
        if (activeItem) {
          e.preventDefault();
          toggleSelectOne(activeItem.uuid);
        }
      } else if (e.key === "a") {
        if (activeItem && isInboxItemActionable(activeItem)) {
          e.preventDefault();
          void handleApprove(activeItem.uuid);
        }
      } else if (e.key === "d") {
        if (activeItem && isInboxItemActionable(activeItem)) {
          e.preventDefault();
          setDeclineFor((cur) =>
            cur === activeItem.uuid ? null : activeItem.uuid,
          );
          setDeclineReason("");
        }
      } else if (e.key === "e") {
        if (activeItem) {
          e.preventDefault();
          dismissOne(activeItem.uuid);
        }
      } else if (
        e.key === "Enter" &&
        target?.tagName !== "BUTTON" &&
        target?.tagName !== "A"
      ) {
        if (activeItem) {
          e.preventDefault();
          if (isDesktopSplit) {
            navigate(`/request/view/${activeItem.uuid}`, {
              state: { from: "/inbox" },
            });
          } else {
            setPeekIndex(effectiveActiveIndex);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeStream,
    peekIndex,
    items.length,
    activeItem,
    effectiveActiveIndex,
    isDesktopSplit,
    stepActiveItem,
    toggleSelectOne,
    handleApprove,
    dismissOne,
    navigate,
  ]);

  const bulkApprovableCount = useMemo(
    () => approvableSelectedUuids(allItems, selectedUuids).length,
    [allItems, selectedUuids],
  );

  const handleMarkEverythingRead = () => {
    if (activitySummary.markAll) {
      activitySummary.markAll();
    }
    markAllAlertsReadForTenant(
      tenantId,
      allItems.map((i) => i.alertReadKey),
      Date.now(),
    );
    showAlert("Marked inbox and recent activity as read.", "success");
  };

  const [crossBrandTriageCount, setCrossBrandTriageCount] = useState(0);

  useEffect(() => {
    if (isClient || !isAdmin || counts.all > 0) return;
    let active = true;
    const url = `${apiOrigin()}/api/admin/ops-triage?limit=1`;
    void fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...authHeader(),
      },
    })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((body: { ok?: boolean; totals?: { totalActionable?: number } } | null) => {
        if (!active || !body?.ok) return;
        const total = Number(body.totals?.totalActionable ?? 0);
        setCrossBrandTriageCount(Number.isFinite(total) && total > 0 ? total : 0);
      })
      .catch(() => {
        // Non-blocking reconciliation hint.
      });
    return () => {
      active = false;
    };
  }, [isClient, isAdmin, counts.all]);

  const approvalsRoute = isClient ? "/my-approvals" : "/approvals";
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(shortcutsOpen, () => setShortcutsOpen(false), shortcutsRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  const hasActiveFilter =
    activeTab !== "all" || quickFilter !== "all" || searchQuery.trim().length > 0;

  const quickFilterPills: ReadonlyArray<{
    key: InboxQuickFilter;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "All", count: quickCounts.all },
    { key: "unread", label: "Unread", count: quickCounts.unread },
    {
      key: "needs_action",
      label: "Needs Action",
      count: quickCounts.needsAction,
    },
  ];

  const toQuickPeekItem = (
    item: InboxActionItem | null | undefined,
  ): QuickPeekItem | null =>
    item
      ? {
          uuid: item.uuid,
          id: item.id,
          reqLabel: item.reqId,
          venue: item.venue,
          market: item.market !== "—" ? item.market : null,
          address: item.address,
          dateLabel: item.dateLabel,
          timeLabel: item.timeLabel,
          statusLabel: item.statusLabel,
          statusSlug: item.statusSlug,
          type: item.requestType,
          skus: item.products,
          requester: item.requester !== "—" ? item.requester : null,
          statusNote: INBOX_KIND_META[item.kind].label,
          schedulingStatusLabel: item.schedulingStatus,
          eventId: item.eventId,
          eventUuid: item.eventUuid,
          assignedBaCount: item.assignedBaCount,
          confirmedBaCount: item.confirmedBaCount,
          openShiftsOpen: item.openShiftsOpen,
          fullHref: `/request/view/${item.uuid}`,
          canApprove: isInboxItemActionable(item),
          isApprovedOptimistic: optimisticallyResolved.has(item.uuid),
        }
      : null;

  return (
    <div
      className={`space-y-5 w-full spark-fade-in ${
        selectedUuids.size > 0 || undoBanner
          ? "pb-[calc(6rem+env(safe-area-inset-bottom,0px))]"
          : ""
      }`.trim()}
    >
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SidebarUnreadSync onUnread={setSidebarUnread} />
        </Suspense>
      </ErrorBoundary>
      {!isClient ? (
        <SparkHubTabs
          tabs={COMMUNICATION_HUB_TABS}
          ariaLabel="Inbox sections"
        />
      ) : null}
      <SparkPageHeader
        eyebrow={
          effectiveActivityUnread > 0
            ? `${effectiveActivityUnread} unread · ${counts.all} awaiting action`
            : counts.all > 0
              ? `${counts.all} awaiting action · unified workspace feed`
              : "Unified workspace feed"
        }
        title="Inbox & Activity"
        support="Actionable approvals, recent workspace updates, and client recap feedback in one feed."
        infoTip="Use j/k to step through the split-pane queue, x to select, a to approve, d to decline, e to dismiss (with Undo), and Enter to open the full request."
        action={
          <>
            <LinkedSheetChip />
            <SparkGhostButton onClick={() => void handleCopyTriageBrief()}>
              <span className="inline-flex items-center gap-1.5">
                {briefCopied ? <Check size={14} /> : <Copy size={14} />}
                {briefCopied ? "Brief copied" : "Copy Triage Brief"}
              </span>
            </SparkGhostButton>
            <SparkGhostButton onClick={handleMarkEverythingRead}>
              <span className="inline-flex items-center gap-1.5">
                <CheckCheck size={14} />
                Mark all read
              </span>
            </SparkGhostButton>
            {activeStream === "needs_you" && items.length > 0 ? (
              <SparkGhostButton onClick={dismissAll}>
                Dismiss visible
              </SparkGhostButton>
            ) : null}
            <Link
              to={approvalsRoute}
              className="spark-btn-ghost text-xs px-3 py-2 rounded-lg no-underline inline-flex items-center gap-1.5"
            >
              Approvals triage
              <ArrowRight size={13} />
            </Link>
          </>
        }
      />

      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => setTerritoryMode("national")}
      />

      {!isClient ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <LazyCrossTenantOpsTriageStrip compact />
          </Suspense>
        </ErrorBoundary>
      ) : null}

      {/* Unified Inbox stream + urgency/quick-filter command bar */}
      <div className="spark-card divide-y divide-[var(--spark-hairline,var(--spark-border))]">
        <div className="px-3 py-2 flex items-center justify-between gap-2.5 flex-wrap">
          <LeafTabs
            options={streamTabs}
            value={activeStream}
            onChange={setActiveStream}
            ariaLabel="Inbox & Activity streams"
          />
          <div className="flex items-center gap-2 flex-wrap ml-auto">
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search inbox… ( / )"
              aria-label="Search inbox and activity"
              className="rounded-lg px-3 py-1.5 text-xs min-w-[190px]"
              style={{
                background: "var(--spark-field-bg, var(--spark-surface))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
            {activeStream === "needs_you" && counts.all > 0 ? (
              <div ref={shortcutsRef} className="relative">
                <button
                  type="button"
                  data-testid="inbox-shortcuts-trigger"
                  aria-haspopup="dialog"
                  aria-expanded={shortcutsOpen}
                  aria-label="Keyboard shortcuts"
                  title="Keyboard shortcuts"
                  onClick={() => setShortcutsOpen((v) => !v)}
                  className="mono text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer"
                  style={{
                    background: shortcutsOpen
                      ? "var(--spark-selected-bg)"
                      : "rgba(var(--spark-ink-rgb),0.04)",
                    border:
                      "1px solid var(--spark-hairline, rgba(var(--spark-ink-rgb),0.08))",
                    color: shortcutsOpen
                      ? "var(--spark-selected-ink)"
                      : "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                  }}
                >
                  ?
                </button>
                {shortcutsOpen ? (
                  <div
                    role="dialog"
                    aria-label="Inbox keyboard shortcuts"
                    data-testid="inbox-shortcuts-popover"
                    className="spark-row-overflow-menu absolute right-0 top-full mt-1.5 z-30 min-w-[230px] p-3 space-y-2"
                  >
                    <p
                      className="label-mini m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Keyboard shortcuts
                    </p>
                    <dl className="m-0 space-y-1.5 text-xs">
                      {(
                        [
                          ["/", "Focus search"],
                          ["j / k", "Next / previous item"],
                          ["x", "Toggle select"],
                          ["a", "Approve active"],
                          ["d", "Decline active"],
                          ["e", "Dismiss active"],
                          ["Enter", "Open full request"],
                        ] as const
                      ).map(([keys, desc]) => (
                        <div
                          key={keys}
                          className="flex items-center justify-between gap-3"
                        >
                          <dt style={{ color: "var(--spark-text-secondary)" }}>
                            {desc}
                          </dt>
                          <dd className="m-0">
                            <kbd
                              className="mono text-xs px-1.5 py-0.5 rounded"
                              style={{
                                background: "var(--spark-surface-2)",
                                border: "1px solid var(--spark-border)",
                                color: "var(--spark-text)",
                              }}
                            >
                              {keys}
                            </kbd>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {activeStream === "needs_you" && counts.all > 0 ? (
          <div
            data-testid="inbox-fused-urgency-strip"
            className="px-3 py-1.5 flex items-center gap-2 flex-wrap rounded-b-xl"
            style={{ background: "var(--spark-surface-2)" }}
          >
            <div
              role="group"
              aria-label="Filter inbox by urgency"
              className="flex items-center gap-1 flex-wrap"
            >
              {(
                [
                  {
                    key: "sla" as const,
                    label: "Waiting 3d+",
                    hint: "Oldest requests needing a decision",
                    count: counts.sla,
                    dot: "var(--spark-orange)",
                    color: "var(--spark-flag-ink)",
                  },
                  {
                    key: "pending" as const,
                    label: "Awaiting approval",
                    hint: "Incoming requests under 72 hours",
                    count: counts.pending,
                    dot: "var(--spark-warn-ink)",
                    color: "var(--spark-warn-badge-ink)",
                  },
                  {
                    key: "declined" as const,
                    label: "Declined (7d)",
                    hint: "Recent declines to re-route or follow up",
                    count: counts.declined,
                    dot: "var(--spark-sky)",
                    color: "var(--spark-info-ink)",
                  },
                ] as const
              ).map((card) => {
                const active = activeTab === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    aria-pressed={active}
                    title={card.hint}
                    onClick={() => {
                      const nextTab = activeTab === card.key ? "all" : card.key;
                      setActiveTab(nextTab);
                      if (
                        nextTab === "declined" &&
                        quickFilter === "needs_action"
                      ) {
                        setQuickFilter("all");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition cursor-pointer"
                    style={{
                      background: active
                        ? "var(--spark-selected-bg)"
                        : "transparent",
                      color: active ? "var(--spark-selected-ink)" : card.color,
                      border: active
                        ? "1px solid var(--spark-border)"
                        : "1px solid transparent",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: card.dot }}
                      aria-hidden="true"
                    />
                    <span>{card.label}</span>
                    <span
                      className="tab-num text-xs font-bold px-1.5 py-0.5 rounded-full leading-none"
                      style={{
                        background: active
                          ? "var(--spark-surface)"
                          : "rgba(var(--spark-ink-rgb), 0.06)",
                        color: active
                          ? "var(--spark-selected-ink)"
                          : "var(--spark-text)",
                      }}
                    >
                      {card.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <span
              aria-hidden="true"
              className="hidden md:block h-4 w-px shrink-0"
              style={{ background: "var(--spark-border)" }}
            />

            <div className="flex items-center gap-1.5 flex-wrap md:ml-auto">
              <div
                role="group"
                aria-label="Quick filter inbox queue"
                className="pill-group"
              >
                {quickFilterPills.map((pill) => {
                  const active = quickFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setQuickFilter(pill.key)}
                      className={`pill-btn inline-flex items-center gap-1.5 !py-1 !px-2.5 !text-xs ${active ? "on" : ""}`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className="tab-num text-xs leading-none"
                        style={{
                          color: active
                            ? "var(--spark-text)"
                            : "var(--spark-text-meta)",
                        }}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>
              {hasActiveFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("all");
                    setQuickFilter("all");
                    setSearchQuery("");
                  }}
                  className="text-xs underline cursor-pointer bg-transparent border-0 px-1"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Reset
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {activeStream === "activity" ? (
        <ErrorBoundary
          fallback={
            <div
              className="spark-card p-6 text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Could not load recent activity.
            </div>
          }
        >
          <Suspense
            fallback={<StreamFallback label="Loading recent activity" />}
          >
            <LazyRecentActivityStream
              searchQuery={searchQuery}
              scope={scope}
              onSummaryChange={handleActivitySummary}
            />
          </Suspense>
        </ErrorBoundary>
      ) : activeStream === "feedback" ? (
        <ErrorBoundary
          fallback={
            <div
              className="spark-card p-6 text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Could not load client feedback.
            </div>
          }
        >
          <Suspense
            fallback={<StreamFallback label="Loading client feedback" />}
          >
            <LazyClientFeedbackStream
              searchQuery={searchQuery}
              scope={scope}
              onCountChange={handleFeedbackCount}
            />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <>
          {/* Inbox Zero vs Desktop Split-Pane Master-Detail Workbench */}
          {counts.all === 0 ? (
            <div
              className="spark-card p-10 text-center"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <SparkIllustration kind="inbox-zero" size="md" className="mx-auto mb-3" />
              <p
                className="text-xs font-semibold mb-1.5"
                style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
              >
                {crossBrandTriageCount > 0 ? "Direct inbox clear" : "All clear"}
              </p>
              <p
                className="text-sm font-medium"
                style={{ color: "var(--spark-text)" }}
              >
                {crossBrandTriageCount > 0
                  ? "Your direct inbox is clear."
                  : "Inbox zero."}
              </p>
              <p className="text-xs mt-1">
                {crossBrandTriageCount > 0
                  ? `No personal action items — see Morning Ops Triage above (${crossBrandTriageCount} cross-brand item${crossBrandTriageCount === 1 ? "" : "s"}).`
                  : "Nothing in your action queue needs a decision right now."}
              </p>
            </div>
          ) : (
            <div
              data-inbox-workbench="split-pane"
              className="flex flex-col lg:flex-row lg:items-start gap-4 w-full"
            >
              {/* Left Pane: Queue Rail (compact select + sort bar + rows) */}
              <div className="w-full lg:w-[400px] xl:w-[440px] lg:shrink-0 spark-card overflow-hidden flex flex-col">
                <div
                  className="px-3.5 py-2 flex items-center justify-between gap-2 flex-wrap"
                  style={{
                    borderBottom: "1px solid var(--spark-border)",
                    background: "var(--spark-surface-2)",
                  }}
                >
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      disabled={items.length === 0}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all visible inbox items"
                      style={{ accentColor: "var(--spark-lime)" }}
                    />
                    <span
                      className="tab-num"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {selectedUuids.size > 0
                        ? `${selectedUuids.size} selected`
                        : `Select visible (${items.length})`}
                    </span>
                  </label>

                  <div
                    role="group"
                    aria-label="Sort inbox queue"
                    className="flex items-center gap-1 flex-wrap text-xs"
                  >
                    {(
                      [
                        ["urgency", "Urgency / SLA"],
                        ["soonest", "Soonest Event"],
                        ["newest", "Newest"],
                      ] as ReadonlyArray<[InboxSortKey, string]>
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setSortBy(k)}
                        className="px-2 py-0.5 rounded-md cursor-pointer transition"
                        style={{
                          background:
                            sortBy === k ? "var(--spark-selected-bg)" : "transparent",
                          color:
                            sortBy === k
                              ? "var(--spark-selected-ink)"
                              : "var(--spark-text-secondary)",
                          fontWeight: sortBy === k ? 600 : 500,
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Scrollable queue list or quiet filtered-empty state */}
                {items.length === 0 ? (
                  <div
                    className="p-8 text-center space-y-2"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    <DoneMarkSvg />
                    <p
                      className="text-xs font-semibold m-0"
                      style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
                    >
                      Filter clear
                    </p>
                    <p
                      className="text-sm font-medium m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {quickFilter === "unread"
                        ? "No unread items in this view."
                        : quickFilter === "needs_action"
                          ? "No items awaiting a decision in this view."
                          : `No ${activeTab === "sla" ? "3d+ waiting" : activeTab} items right now.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("all");
                        setQuickFilter("all");
                        setSearchQuery("");
                      }}
                      className="text-xs underline cursor-pointer"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Show all {counts.all} inbox items
                    </button>
                  </div>
                ) : (
                  <div className="lg:max-h-[calc(100dvh-270px)] lg:overflow-y-auto">
                    <ul className="m-0 p-0 list-none">
                      {items.map((it, i) => {
                        const meta = INBOX_KIND_META[it.kind];
                        const isSelected = selectedUuids.has(it.uuid);
                        const isActiveRow = i === effectiveActiveIndex;
                        const isExiting = exitingUuids.has(it.uuid);
                        const rowPhase = rowPhases[it.uuid] ?? "idle";
                        const actionable = isInboxItemActionable(it);
                        const unreadDotColor =
                          it.kind === "sla"
                            ? "var(--spark-orange)"
                            : "var(--spark-ok-ink, var(--spark-lime))";
                        const target =
                          it.kind === "declined"
                            ? `/request/view/${it.uuid}`
                            : approvalsRoute;
                        const navOpts =
                          it.kind === "declined"
                            ? ({ state: { from: "/inbox" } } as const)
                            : undefined;

                        return (
                          <li
                            key={it.uuid}
                            ref={(el) => {
                              if (el) rowRefs.current.set(it.uuid, el);
                              else rowRefs.current.delete(it.uuid);
                            }}
                            data-active-row={isActiveRow ? "true" : "false"}
                            data-unread={it.unread ? "true" : "false"}
                            className="px-3.5 py-3 transition"
                            style={{
                              borderBottom:
                                i < items.length - 1
                                  ? "1px solid var(--spark-border)"
                                  : "none",
                              background: isActiveRow
                                ? "var(--spark-selected-bg)"
                                : isSelected
                                  ? "rgba(var(--spark-ink-rgb), 0.05)"
                                  : "transparent",
                              boxShadow: isActiveRow
                                ? "inset 3px 0 0 var(--spark-text)"
                                : undefined,
                              opacity: isExiting ? 0 : 1,
                              transform: isExiting
                                ? "translateX(14px)"
                                : "none",
                              transition:
                                "opacity 190ms cubic-bezier(0.22, 1, 0.36, 1), transform 190ms cubic-bezier(0.22, 1, 0.36, 1), background-color 120ms ease",
                            }}
                          >
                            <div className="flex items-start gap-2.5">
                              {/* Checkbox + unread dot column */}
                              <div className="pt-1 flex items-center gap-2 shrink-0">
                                <label
                                  className="flex items-center cursor-pointer"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleSelectOne(it.uuid)}
                                    aria-label={`Select ${it.venue} (${it.reqId})`}
                                    style={{ accentColor: "var(--spark-lime)" }}
                                  />
                                </label>
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    background: it.unread
                                      ? unreadDotColor
                                      : "transparent",
                                  }}
                                  aria-label={it.unread ? "Unread" : undefined}
                                  aria-hidden={it.unread ? undefined : true}
                                />
                              </div>

                              {/* Queue row body */}
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => selectQueueRow(i)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    selectQueueRow(i);
                                  }
                                }}
                                className="flex-1 min-w-0 cursor-pointer text-left"
                                title="Click to inspect and triage (j / k to step, a to approve)"
                              >
                                <div className="flex items-baseline justify-between gap-2">
                                  <p
                                    className="text-sm font-semibold truncate m-0"
                                    style={{
                                      color: isActiveRow
                                        ? "var(--spark-selected-ink)"
                                        : "var(--spark-text)",
                                    }}
                                  >
                                    {it.venue}
                                  </p>
                                  <span
                                    className="text-xs tab-num shrink-0"
                                    style={{ color: "var(--spark-text-meta)" }}
                                  >
                                    {fmtAgo(it.whenIso)}
                                  </span>
                                </div>

                                <p
                                  className="text-xs mt-0.5 truncate m-0"
                                  style={{
                                    color: it.unread
                                      ? "var(--spark-text-secondary)"
                                      : "var(--spark-text-meta)",
                                  }}
                                >
                                  {it.requester} · {it.market} · {it.dateLabel}
                                </p>

                                <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold"
                                    style={{
                                      background: meta.badgeBg,
                                      color: meta.tone,
                                    }}
                                  >
                                    {meta.shortLabel}
                                  </span>
                                  <span
                                    className="text-xs tab-num"
                                    style={{ color: "var(--spark-text-meta)" }}
                                  >
                                    {it.reqId}
                                    {it.timeLabel ? ` · ${it.timeLabel}` : ""}
                                  </span>
                                </div>
                              </div>

                              {/* Mobile-only compact quick actions (< lg) */}
                              <div className="flex lg:hidden flex-col gap-1.5 shrink-0 items-end">
                                {actionable ? (
                                  <div className="flex items-center gap-1.5">
                                    <ActionMorphButton
                                      phase={rowPhase}
                                      pendingLabel="Approving…"
                                      successLabel="Approved"
                                      disabled={
                                        Boolean(
                                          actingOn &&
                                            actingOn.uuid !== it.uuid,
                                        ) || bulkPhase !== "idle"
                                      }
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleApprove(it.uuid);
                                      }}
                                      className="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer"
                                      style={{
                                        background: "var(--spark-lime)",
                                        color: "var(--spark-on-accent)",
                                      }}
                                      title="Approve this request now (a)"
                                    >
                                      Approve
                                    </ActionMorphButton>
                                    <button
                                      type="button"
                                      disabled={actingOn?.uuid === it.uuid}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDeclineFor(
                                          declineFor === it.uuid
                                            ? null
                                            : it.uuid,
                                        );
                                        setDeclineReason("");
                                      }}
                                      className="px-2 py-1 rounded-lg text-xs font-medium transition cursor-pointer"
                                      style={{
                                        background: "transparent",
                                        color: "var(--spark-text-secondary)",
                                        border: "1px solid var(--spark-border)",
                                        opacity:
                                          actingOn?.uuid === it.uuid ? 0.5 : 1,
                                      }}
                                    >
                                      {actingOn?.uuid === it.uuid &&
                                      actingOn?.verb === "decline"
                                        ? "Declining…"
                                        : "Decline"}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigate(target, navOpts);
                                    }}
                                    className="text-xs font-semibold hover:underline cursor-pointer"
                                    style={{ color: meta.tone }}
                                  >
                                    {meta.cta}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    dismissOne(it.uuid);
                                  }}
                                  className="text-xs hover:underline cursor-pointer"
                                  title="Hide this item from your inbox (e)"
                                  style={{ color: "var(--spark-text-meta)" }}
                                >
                                  Dismiss
                                </button>
                              </div>
                            </div>

                            {/* Mobile-only inline decline reason (< lg) */}
                            {declineFor === it.uuid ? (
                              <div
                                className="lg:hidden mt-3 ml-7 flex items-center gap-2 flex-wrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  autoFocus={
                                    typeof window !== "undefined" &&
                                    Boolean(window.matchMedia?.("(pointer: fine)")?.matches)
                                  }
                                  value={declineReason}
                                  onChange={(e) =>
                                    setDeclineReason(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (
                                      e.key === "Enter" &&
                                      actingOn?.uuid !== it.uuid
                                    ) {
                                      e.preventDefault();
                                      void handleDecline(
                                        it.uuid,
                                        declineReason,
                                      );
                                    } else if (e.key === "Escape") {
                                      e.preventDefault();
                                      setDeclineFor(null);
                                      setDeclineReason("");
                                    }
                                  }}
                                  placeholder="Reason (optional) — sent to the requester"
                                  className="flex-1 min-w-[200px] rounded-lg text-sm"
                                  style={{
                                    background:
                                      "var(--spark-field-bg, var(--spark-bg))",
                                    border: "1px solid var(--spark-border)",
                                    color: "var(--spark-text)",
                                    padding: "0.45rem 0.7rem",
                                  }}
                                />
                                <button
                                  type="button"
                                  disabled={actingOn?.uuid === it.uuid}
                                  onClick={() =>
                                    void handleDecline(it.uuid, declineReason)
                                  }
                                  className="px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                                  style={{
                                    background: "var(--spark-badge-alert-bg)",
                                    color: "var(--spark-badge-alert-ink)",
                                    border: "none",
                                    opacity:
                                      actingOn?.uuid === it.uuid ? 0.5 : 1,
                                  }}
                                >
                                  Confirm decline
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeclineFor(null);
                                    setDeclineReason("");
                                  }}
                                  className="text-xs cursor-pointer"
                                  style={{ color: "var(--spark-text-meta)" }}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {(hasMore || loadMoreError) && (
                  <div
                    className="px-3.5 py-3 flex flex-wrap items-center gap-3"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <button
                      type="button"
                      disabled={loadingMore || !hasMore}
                      aria-busy={loadingMore}
                      onClick={() => void loadMorePending()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{
                        background: "rgba(var(--spark-ink-rgb),0.06)",
                        color: "var(--spark-text)",
                        border: "1px solid var(--spark-border)",
                        opacity: loadingMore || !hasMore ? 0.55 : 1,
                      }}
                    >
                      {loadingMore ? (
                        <>
                          <Loader2
                            size={13}
                            strokeWidth={2}
                            className="animate-spin"
                            aria-hidden="true"
                          />
                          <span>Loading more pending</span>
                        </>
                      ) : (
                        `Load more pending · ${pendingItems.length} shown`
                      )}
                    </button>
                    {loadMoreError ? (
                      <span
                        className="text-xs"
                        style={{ color: "var(--spark-flag-ink)" }}
                      >
                        {loadMoreError}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Right Pane: Sticky Desktop Triage Workbench (>= lg) */}
              <div className="hidden lg:block flex-1 min-w-0 sticky top-4">
                {isDesktopSplit ? (
                  <Suspense fallback={<StreamFallback label="Loading detail pane" />}>
                    <InboxDetailPane
                      item={activeItem}
                  nextItem={nextItem}
                  index={effectiveActiveIndex >= 0 ? effectiveActiveIndex : 0}
                  total={items.length}
                  isClient={isClient}
                  actingDisabled={
                    Boolean(
                      actingOn &&
                        activeItem &&
                        actingOn.uuid !== activeItem.uuid,
                    ) || bulkPhase !== "idle"
                  }
                  declining={Boolean(
                    activeItem &&
                      actingOn?.uuid === activeItem.uuid &&
                      actingOn?.verb === "decline",
                  )}
                  approvePhase={
                    activeItem ? (rowPhases[activeItem.uuid] ?? "idle") : "idle"
                  }
                  declineOpen={Boolean(
                    activeItem && declineFor === activeItem.uuid,
                  )}
                  declineReason={declineReason}
                  onDeclineOpenChange={(open) => {
                    if (!activeItem) return;
                    setDeclineFor(open ? activeItem.uuid : null);
                    if (!open) setDeclineReason("");
                  }}
                  onDeclineReasonChange={setDeclineReason}
                  onApprove={(it) => void handleApprove(it.uuid)}
                  onConfirmDecline={(it, reason) =>
                    void handleDecline(it.uuid, reason)
                  }
                  onDismiss={(it) => dismissOne(it.uuid)}
                  onMarkRead={handleMarkItemRead}
                  onOpenStore={handleOpenStore}
                  onStep={stepActiveItem}
                />
                  </Suspense>
                ) : null}
              </div>
            </div>
          )}

          {/* Floating Bulk Action Bar */}
          {selectedUuids.size > 0 ? (
            <div
              role="region"
              aria-label="Bulk inbox actions"
              className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
            >
              <div className="spark-floating-bulk-pill">
                <span className="spark-floating-bulk-count tab-num">
                  {selectedUuids.size} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedUuids(new Set())}
                  disabled={bulkPhase !== "idle"}
                  aria-label="Clear selection"
                  title="Clear selection"
                  className="spark-floating-bulk-clear"
                >
                  <X size={13} strokeWidth={2} aria-hidden />
                </button>
                <span className="spark-floating-bulk-divider" aria-hidden="true" />
                {bulkDeclineOpen ? (
                  <>
                    <input
                      type="text"
                      value={bulkDeclineReason}
                      onChange={(e) => setBulkDeclineReason(e.target.value)}
                      placeholder="Shared decline note (optional)…"
                      aria-label="Bulk decline reason"
                      className="rounded-lg px-2.5 py-1 text-xs min-w-[180px]"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                    <button
                      type="button"
                      disabled={bulkPhase !== "idle"}
                      onClick={() => void handleBulkDecline()}
                      className="spark-floating-bulk-danger"
                      style={{
                        background: "var(--spark-badge-alert-bg, #c2410c)",
                        borderColor: "var(--spark-badge-alert-bg, #c2410c)",
                        color: "#ffffff",
                      }}
                    >
                      Confirm decline {bulkApprovableCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkDeclineOpen(false);
                        setBulkDeclineReason("");
                      }}
                      className="spark-floating-bulk-secondary"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    {bulkApprovableCount > 0 ? (
                      <>
                        <ActionMorphButton
                          phase={bulkPhase}
                          pendingLabel={`Approving ${bulkApprovableCount}…`}
                          successLabel="Approved"
                          onClick={() => void handleBulkApprove()}
                          className="spark-floating-bulk-primary"
                        >
                          Approve {bulkApprovableCount}
                        </ActionMorphButton>
                        <button
                          type="button"
                          disabled={bulkPhase !== "idle"}
                          onClick={() => setBulkDeclineOpen(true)}
                          className="spark-floating-bulk-danger"
                        >
                          Decline {bulkApprovableCount}
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => dismissMany([...selectedUuids])}
                      className="spark-floating-bulk-secondary"
                    >
                      Dismiss {selectedUuids.size}
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : undoBanner ? (
            <div
              role="status"
              aria-live="polite"
              className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
            >
              <div className="spark-floating-bulk-pill">
                <span className="spark-floating-bulk-count">
                  {undoBanner.label}
                </span>
                <span className="spark-floating-bulk-divider" aria-hidden="true" />
                <button
                  type="button"
                  onClick={handleUndoDismiss}
                  className="spark-floating-bulk-primary"
                >
                  <RotateCcw size={12} strokeWidth={2.2} aria-hidden />
                  <span>Undo</span>
                </button>
              </div>
            </div>
          ) : null}

          {/* Narrow-screen (< lg) Quick-Peek Sheet fallback */}
          {(() => {
            const clampedIdx =
              peekIndex != null && items.length > 0
                ? Math.min(peekIndex, items.length - 1)
                : null;
            const active = clampedIdx != null ? items[clampedIdx] : null;
            const nextPeek =
              clampedIdx != null && clampedIdx + 1 < items.length
                ? items[clampedIdx + 1]
                : null;
            const peekItem = toQuickPeekItem(active);
            const nextPeekItem = toQuickPeekItem(nextPeek);

            if (isDesktopSplit || peekItem === null) return null;

            return (
              <Suspense fallback={null}>
                <RequestQuickPeekSheet
                  open={!isDesktopSplit && peekItem !== null}
                onOpenChange={(next) => {
                  if (!next) {
                    setPeekIndex(null);
                    setDeclineFor(null);
                  }
                }}
                item={peekItem}
                nextItem={nextPeekItem}
                index={clampedIdx ?? 0}
                total={items.length}
                onStep={(delta) =>
                  setPeekIndex((cur) =>
                    cur == null
                      ? null
                      : stepQuickPeekIndex(cur, items.length, delta),
                  )
                }
                onOpenFull={(it) => {
                  setPeekIndex(null);
                  navigate(it.fullHref, { state: { from: "/inbox" } });
                }}
                approving={Boolean(active && actingOn?.uuid === active.uuid)}
                onApprove={
                  active && isInboxItemActionable(active)
                    ? (it) => void handleApprove(it.uuid)
                    : undefined
                }
                onDecline={
                  active && isInboxItemActionable(active)
                    ? (it) => {
                        setDeclineFor(it.uuid);
                        setDeclineReason("");
                      }
                    : undefined
                }
                extraContent={
                  active && declineFor === active.uuid ? (
                    <div
                      className="rounded-xl p-3 space-y-2"
                      style={{
                        border: "1px solid var(--spark-border)",
                        background: "var(--spark-surface-2)",
                      }}
                    >
                      <p
                        className="text-xs font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        Decline reason (optional — sent to requester)
                      </p>
                      <input
                        autoFocus={
                          typeof window !== "undefined" &&
                          Boolean(window.matchMedia?.("(pointer: fine)")?.matches)
                        }
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder="e.g., Store requested next Saturday instead"
                        className="w-full rounded-lg px-3 py-2 text-xs"
                        style={{
                          background:
                            "var(--spark-field-bg, var(--spark-surface))",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={actingOn?.uuid === active.uuid}
                          onClick={() =>
                            void handleDecline(active.uuid, declineReason)
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          style={{
                            background: "var(--spark-badge-alert-bg)",
                            color: "var(--spark-badge-alert-ink)",
                          }}
                        >
                          Confirm decline
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeclineFor(null);
                            setDeclineReason("");
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null
                }
                />
              </Suspense>
            );
          })()}
        </>
      )}
    </div>
  );
};

export default function SparkInbox() {
  return (
    <Layout>
      <Suspense fallback={<InboxSkeleton />}>
        <Inner />
      </Suspense>
    </Layout>
  );
}

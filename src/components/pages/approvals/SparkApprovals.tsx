import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { fetchQuery, useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { commitLocalUpdate, graphql, type IEnvironment } from "relay-runtime";
import type { SparkApprovalsPageQuery as SparkApprovalsPageQueryType } from "./__generated__/SparkApprovalsPageQuery.graphql";
import { useLocation, useNavigate } from "react-router";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AdminApprovalsOverviewQuery } from "@/api/queries/AdminApprovalsOverviewQuery";
import type { AdminApprovalsOverviewQuery as AdminApprovalsOverviewQueryType } from "@api/queries/__generated__/AdminApprovalsOverviewQuery.graphql";
import { ApprovalsListQuery } from "@/api/queries/ApprovalsListQuery";
import type {
  ApprovalsListQuery as ApprovalsListQueryType,
  ApprovalsListQuery$variables,
} from "@api/queries/__generated__/ApprovalsListQuery.graphql";
import { OpsCleanRecapQueueQuery } from "@/api/queries/OpsCleanRecapQueueQuery";
import type { OpsCleanRecapQueueQuery as OpsCleanRecapQueueQueryType } from "@api/queries/__generated__/OpsCleanRecapQueueQuery.graphql";
import { BulkApproveCleanRecapsMutation } from "@/api/mutations/RecapOpsQaMutations";
import type { RecapOpsQaMutationsBulkApproveCleanMutation as BulkApproveCleanMutationType } from "@api/mutations/__generated__/RecapOpsQaMutationsBulkApproveCleanMutation.graphql";
import { executeAuthenticatedGraphQL, resetRelayStore } from "@/api/relay/environment";
import { fetchSwitchableTenants } from "@/hooks/useAdoptRecordTenant";
import { findSwitchableTenant } from "@/lib/tenantDeepLink";
import { switchWorkspace } from "@/layout/workspaceSwitch";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { UNDO_WINDOW_MS, useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
  subscribeRequestApprovalChanged,
} from "@/requests/requestApprovalSync";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkHubTabs from "@/shared/SparkHubTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { isTorchTenant } from "@/field/torch";
import { requestsHubTabsFor } from "@/shared/sparkHubNav";
import StatusChip from "@/shared/StatusChip";
import KeyboardShortcutsSheet, { type ShortcutLegendItem } from "@/shared/KeyboardShortcutsSheet";
import { useOpsQueueKeyboard } from "@/shared/useOpsQueueKeyboard";
import { LAYER_PRIORITY } from "@/hooks/useEscapeClose";
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  PanelRight,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { escapeCsvCell } from "@/lib/sparkChart";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import { type QuickPeekItem } from "@/requests/quickPeekNav";
import { CountReel } from "@/motion/CountReel";
import { LeafTabs } from "@/motion/LeafTabs";
import type { TriagePaneItem } from "./ApprovalStoreTriagePane";

const SparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const SparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
const RequestQuickPeekSheet = lazy(
  () => import("@/requests/RequestQuickPeekSheet"),
);
const ApprovalStoreTriagePane = lazy(() => import("./ApprovalStoreTriagePane"));
import {
  REQUEST_DECLINE_QUICK_REASONS,
  resolveQuickReasonShortcut,
  runBoundedConcurrentApprovals,
} from "./clientApprovalTriage";
import { decodeReqLabel } from "./decodeReqLabel";

/**
 * Spark v2 — Approvals.
 * Wireframe: spark-demo/index.html lines 987-1026 + approvalRow helper.
 */

const formatDate = (raw: string | null | undefined) => {
  if (!raw) return "";
  const ymdMatch = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  try {
    const d = ymdMatch
      ? new Date(
          Number(ymdMatch[1]),
          Number(ymdMatch[2]) - 1,
          Number(ymdMatch[3]),
        )
      : new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return raw;
  }
};

const localTodayYmd = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

type Row = {
  id: string;
  uuid: string;
  tenantId: string | null;
  reqId: string;
  venue: string;
  address: string | null;
  coordinates: readonly (number | string | null | undefined)[] | null;
  locationDate: string;
  dateLabel: string;
  timeLabel: string | null;
  eventDateYmd: string | null;
  requester: string;
  type: string;
  products: readonly string[];
  source: "external" | "internal";
  statusNote: string;
  /** Hours the request has been sitting in pending. */
  pendingHours: number | null;
};

async function callApprovalMutation(
  mutation: "approveRequest" | "declineRequest",
  variables: Record<string, unknown>,
): Promise<{ success: boolean; message: string }> {
  const inputType =
    mutation === "approveRequest" ? "ApproveRequestInput" : "DeclineRequestInput";
  const query = `
    mutation Run($input: ${inputType}!) {
      ${mutation}(input: $input) {
        success
        message
      }
    }
  `;
  const json = await executeAuthenticatedGraphQL<
    Record<string, { success?: boolean; message?: string | null } | undefined>
  >(query, variables, {
    operationName: mutation,
    operationKind: "mutation",
  });
  if (json.errors?.length) {
    return {
      success: false,
      message: json.errors.map((e) => e.message).join("; "),
    };
  }
  const r = json?.data?.[mutation] ?? { success: false, message: "Unknown error." };
  return { success: !!r.success, message: r.message ?? "" };
}

/* ─────────────────── row ─────────────────── */

const ApprovalRow: React.FC<{
  row: Row;
  rowRef?: (el: HTMLDivElement | null) => void;
  onView: () => void;
  onApprove: () => void;
  onDecline: () => void;
  onToggleSelect: () => void;
  onFocus: () => void;
  selected: boolean;
  focused: boolean;
  busy: boolean;
  zebra: boolean;
}> = ({
  row,
  rowRef,
  onView,
  onApprove,
  onDecline,
  onToggleSelect,
  onFocus,
  selected,
  focused,
  busy,
  zebra,
}) => {
  // Age chip — friendly relative label, colored by SLA breach.
  // <24h = subtle, 24–72h = gold, >72h = orange. None when we can't
  // tell (no createdAt).
  const ageChip = (() => {
    const h = row.pendingHours;
    if (h === null) return null;
    let label: string;
    if (h < 1) label = "JUST IN";
    else if (h < 24) label = `${h}h OLD`;
    else if (h < 72) label = `${Math.floor(h / 24)}d OLD`;
    else label = `${Math.floor(h / 24)}d OLD · SLA BREACH`;
    const tone = h >= 72 ? "attention" : h >= 24 ? "progress" : "neutral";
    return (
      <StatusChip tone={tone} small>
        {label}
      </StatusChip>
    );
  })();
  const rowPad = "0.4rem 0.75rem";
  const actionPad = "px-2.5 py-1 text-xs";
  return (
    <div
      ref={rowRef}
      className={
        selected
          ? "spark-row-selected transition-colors"
          : focused
            ? "transition-colors"
            : zebra
              ? "transition-colors spark-zebra spark-row-hover"
              : "transition-colors spark-row-hover"
      }
      style={{
        borderColor: "var(--spark-border)",
        background: selected
          ? "rgba(239,90,42,0.05)"
          : focused
            ? "rgba(var(--spark-ink-rgb),0.035)"
            : undefined,
        boxShadow: focused
          ? "inset 2.5px 0 0 var(--spark-text)"
          : selected
            ? "inset 2.5px 0 0 var(--spark-orange)"
            : undefined,
        padding: rowPad,
      }}
    >
      <div className="flex items-center gap-3 min-w-0 flex-wrap">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
          aria-label={`Select ${row.reqId}`}
        />
        <button
          type="button"
          onClick={onFocus}
          aria-pressed={focused}
          aria-label={`Inspect ${row.reqId} ${row.venue}`}
          className="label-mini shrink-0 text-spark-meta hover:text-spark-text bg-transparent border-0 p-0 cursor-pointer"
        >
          {row.reqId}
        </button>
        <p className="font-semibold truncate min-w-0 text-sm flex-[1_1_140px]">
          {row.venue && row.venue !== "—" ? (
            <button
              type="button"
              onClick={() => {
                useStoreSheetStore.getState().openStoreSheet({
                  requestId: row.id,
                  storeName: row.venue,
                  fallbackTitle: row.venue,
                });
              }}
              title={`Open store profile for ${row.venue}`}
              className="font-semibold text-sm text-left truncate max-w-full hover:underline underline-offset-2 cursor-pointer text-inherit bg-transparent border-0 p-0"
            >
              {row.venue}
            </button>
          ) : (
            <button
              type="button"
              onClick={onFocus}
              className="font-semibold text-sm text-left truncate max-w-full cursor-pointer text-inherit bg-transparent border-0 p-0"
            >
              {row.venue}
            </button>
          )}
        </p>
        <button
          type="button"
          onClick={onFocus}
          aria-label={`Focus request ${row.reqId}`}
          className={`${ageChip ? "inline-flex" : "hidden md:inline-flex"} items-center gap-3 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer`}
        >
          <span className="text-xs truncate hidden md:inline text-spark-meta max-w-[220px]">
            {row.locationDate}
          </span>
          <span className="text-xs shrink-0 hidden lg:inline text-spark-meta">
            {row.type}
          </span>
          {ageChip}
        </button>
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            onClick={onApprove}
            disabled={busy}
            className={`${actionPad} rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer`}
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid rgba(var(--spark-accent-rgb),0.45)",
              opacity: busy ? 0.5 : 1,
            }}
          >
            <Check size={13} strokeWidth={1.75} />
            Approve
          </button>
          <button
            type="button"
            onClick={onDecline}
            disabled={busy}
            className={`${actionPad} rounded-lg transition inline-flex items-center gap-1 cursor-pointer`}
            style={{
              background: "transparent",
              color: "var(--spark-orange)",
              border: "1px solid rgba(239,90,42,0.4)",
              opacity: busy ? 0.5 : 1,
            }}
          >
            <X size={13} strokeWidth={1.75} />
            Decline
          </button>
          <button
            type="button"
            onClick={onView}
            className={`${actionPad} rounded-lg transition bg-transparent text-spark-text border border-spark-border cursor-pointer`}
          >
            View
          </button>
        </div>
      </div>
    </div>
  );
};

/* ─────────────────── data ─────────────────── */

/** "queue" is Queue for Ignite: also awaiting approval (the sidebar badge counts both). */
const AWAITING_SLUGS = ["pending", "queue"];

const isAwaiting = (status: { slug?: string | null; name?: string | null } | null | undefined): boolean =>
  AWAITING_SLUGS.includes((status?.slug ?? status?.name ?? "").toLowerCase());

const APPROVALS_SHORTCUTS: ReadonlyArray<ShortcutLegendItem> = [
  ["j / ↓", "Next request"],
  ["k / ↑", "Previous request"],
  ["a", "Approve focused (instant, 6s undo)"],
  ["d", "Decline focused (1–5 quick reasons)"],
  ["z", "Undo last approval"],
  ["space", "Quick peek focused"],
  ["x", "Toggle bulk-select"],
  ["enter", "Open full view"],
  ["/", "Focus search"],
  ["esc", "Clear selection / drop focus"],
  ["?", "This help"],
];

const SparkApprovalsPageQuery = graphql`
  query SparkApprovalsPageQuery(
    $first: Int
    $after: String
    $filters: RequestFiltersInput
  ) {
    requests(first: $first, after: $after, filters: $filters) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          id
          uuid
          tenantId
          name
          address
          coordinates
          date
          startTime
          endTime
          productNames
          createdAt
          updatedAt
          status {
            id
            name
            slug
          }
          market
          location {
            id
            name
          }
          state {
            id
            code
          }
          retailer {
            id
            name
            location {
              id
              name
              state {
                id
                code
              }
            }
          }
          client {
            id
            name
          }
          distributor {
            id
            name
          }
          requestType {
            id
            name
          }
        }
      }
    }
  }
`;

const APPROVALS_PAGE_SIZE = 300;
const APPROVALS_NEXT_PAGE_SIZE = 200;

/**
 * The queue gets its own fetch: sharing one capped, furthest-date-first page
 * with approved/declined rows let a long upcoming schedule push pending
 * requests off the end.
 */
const queueVariables = (tenantId: string | null | undefined): ApprovalsListQuery$variables => ({
  first: APPROVALS_PAGE_SIZE,
  filters: tenantId ? { tenantId, statusSlugs: AWAITING_SLUGS } : { statusSlugs: AWAITING_SLUGS },
});

const decidedVariables = (tenantId: string | null | undefined): ApprovalsListQuery$variables => ({
  first: APPROVALS_PAGE_SIZE,
  filters: tenantId
    ? { tenantId, statusSlugs: ["approved", "declined"] }
    : { statusSlugs: ["approved", "declined"] },
});

function refreshAfterDecision(
  environment: IEnvironment,
  tenantId: string | null | undefined,
): void {
  for (const variables of [
    queueVariables(tenantId),
    decidedVariables(tenantId),
  ]) {
    fetchQuery<ApprovalsListQueryType>(
      environment,
      ApprovalsListQuery,
      variables,
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .catch(() => undefined);
  }
  void refreshSidebarCounts(environment, tenantId);
}

const QUEUE_SORT_OPTIONS = [
  { key: "sla" as const, label: "SLA Age" },
  { key: "soonest" as const, label: "Soonest Event" },
  { key: "venue" as const, label: "Venue" },
  { key: "requester" as const, label: "Requester" },
] as const;

const isInteractiveSpaceTarget = (el: EventTarget | null): boolean => {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "button" || tag === "a" || tag === "input" || tag === "textarea" || tag === "select") {
    return true;
  }
  return Boolean(el.closest("button, a, [role='button'], [role='tab'], [role='checkbox']"));
};

type QueueSortKey = "sla" | "soonest" | "venue" | "requester";

function buildOpsApprovalsCsv(rows: readonly Row[]): string {
  const headers = [
    "Request ID",
    "Venue",
    "Location / Date",
    "Event Date",
    "Time",
    "Type",
    "Requester",
    "Pending Hours",
    "Source",
  ];
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.reqId,
        r.venue,
        r.locationDate,
        r.eventDateYmd ?? "",
        r.timeLabel ?? "",
        r.type,
        r.requester,
        r.pendingHours ?? "",
        r.source,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

function buildOpsApprovalsBrief(rows: readonly Row[], filterLabel: string): string {
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const breaches = rows.filter((r) => (r.pendingHours ?? 0) >= 72).length;
  const lines = [
    `*Pending approvals — ${today}* (${rows.length} shown${filterLabel ? ` · ${filterLabel}` : ""}${breaches > 0 ? ` · ${breaches} over 72h SLA` : ""})`,
    "",
  ];
  for (const r of rows.slice(0, 50)) {
    const age =
      typeof r.pendingHours === "number"
        ? r.pendingHours >= 24
          ? `${Math.floor(r.pendingHours / 24)}d`
          : `${r.pendingHours}h`
        : "";
    lines.push(
      `• ${r.reqId} · ${r.venue}${r.locationDate ? ` (${r.locationDate})` : ""}${r.requester ? ` · ${r.requester}` : ""}${age ? ` · ${age} waiting` : ""}`,
    );
  }
  if (rows.length > 50) {
    lines.push(`…and ${rows.length - 50} more`);
  }
  return lines.join("\n");
}

/* ─────────────────── inner ─────────────────── */

const ApprovalsInner: React.FC<{
  onRegisterActions?: (
    actions: { copyBrief: () => Promise<void>; exportCsv: () => void; count: number } | null,
  ) => void;
}> = ({ onRegisterActions }) => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const environment = useRelayEnvironment();
  const [refreshKey, setRefreshKey] = useState(0);
  type ApprovalPageNode = NonNullable<
    NonNullable<
      NonNullable<SparkApprovalsPageQueryType["response"]["requests"]>["edges"][number]
    >["node"]
  >;
  type PaginationExtraState = {
    key: string;
    nodes: ApprovalPageNode[];
    hasNextPage: boolean;
    endCursor: string | null;
    totalCount: number | null;
  };
  const queueFetchKey = `approvals-queue:${tenantId ?? ""}:${refreshKey}`;
  const decidedFetchKey = `approvals-decided:${tenantId ?? ""}:${refreshKey}`;

  const queueData = useLazyLoadQuery<SparkApprovalsPageQueryType>(
    SparkApprovalsPageQuery,
    queueVariables(tenantId),
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: queueFetchKey,
    },
  );
  const decidedData = useLazyLoadQuery<SparkApprovalsPageQueryType>(
    SparkApprovalsPageQuery,
    decidedVariables(tenantId),
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: decidedFetchKey,
    },
  );

  const [queueExtra, setQueueExtra] = useState<PaginationExtraState | null>(null);
  const [decidedExtra, setDecidedExtra] = useState<PaginationExtraState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const activeQueueExtra = queueExtra?.key === queueFetchKey ? queueExtra : null;
  const activeDecidedExtra = decidedExtra?.key === decidedFetchKey ? decidedExtra : null;

  const queueHasNextPage = activeQueueExtra
    ? activeQueueExtra.hasNextPage
    : Boolean(queueData?.requests?.pageInfo?.hasNextPage);
  const queueEndCursor = activeQueueExtra
    ? activeQueueExtra.endCursor
    : (queueData?.requests?.pageInfo?.endCursor ?? null);
  const queueTotalCount =
    activeQueueExtra?.totalCount ?? queueData?.requests?.totalCount ?? null;

  const decidedHasNextPage = activeDecidedExtra
    ? activeDecidedExtra.hasNextPage
    : Boolean(decidedData?.requests?.pageInfo?.hasNextPage);
  const decidedEndCursor = activeDecidedExtra
    ? activeDecidedExtra.endCursor
    : (decidedData?.requests?.pageInfo?.endCursor ?? null);
  const decidedTotalCount =
    activeDecidedExtra?.totalCount ?? decidedData?.requests?.totalCount ?? null;

  const fetchNextApprovalsPage = async (
    bucket: "queue" | "decided",
    loadAll: boolean,
  ) => {
    const fetchKey = bucket === "queue" ? queueFetchKey : decidedFetchKey;
    const filters =
      bucket === "queue"
        ? queueVariables(tenantId).filters
        : decidedVariables(tenantId).filters;
    const currentExtra = bucket === "queue" ? activeQueueExtra : activeDecidedExtra;
    const baseData = bucket === "queue" ? queueData : decidedData;
    const setter = bucket === "queue" ? setQueueExtra : setDecidedExtra;

    let cursor = currentExtra
      ? currentExtra.endCursor
      : (baseData?.requests?.pageInfo?.endCursor ?? null);
    let hasNext = currentExtra
      ? currentExtra.hasNextPage
      : Boolean(baseData?.requests?.pageInfo?.hasNextPage);
    let totalCount =
      currentExtra?.totalCount ?? baseData?.requests?.totalCount ?? null;
    const accumulated: ApprovalPageNode[] = currentExtra
      ? [...currentExtra.nodes]
      : [];

    if (!hasNext || !cursor) return;
    setLoadingMore(true);
    try {
      const maxPages = loadAll ? 25 : 1;
      for (let i = 0; i < maxPages && hasNext && cursor; i += 1) {
        const page: SparkApprovalsPageQueryType["response"] | undefined =
          await fetchQuery<SparkApprovalsPageQueryType>(
            environment,
            SparkApprovalsPageQuery,
            {
              first: APPROVALS_NEXT_PAGE_SIZE,
              after: cursor,
              filters,
            },
            { fetchPolicy: "network-only" },
          ).toPromise();
        const conn: SparkApprovalsPageQueryType["response"]["requests"] | undefined =
          page?.requests;
        if (!conn) break;
        for (const edge of conn.edges ?? []) {
          if (edge?.node) accumulated.push(edge.node);
        }
        hasNext = Boolean(conn.pageInfo?.hasNextPage);
        cursor = conn.pageInfo?.endCursor ?? null;
        if (typeof conn.totalCount === "number") {
          totalCount = conn.totalCount;
        }
        setter({
          key: fetchKey,
          nodes: [...accumulated],
          hasNextPage: hasNext,
          endCursor: cursor,
          totalCount,
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const { pendingRows, recentlyDecided, stats } = useMemo(() => {
    const seen = new Set<string>();
    const allNodes = [
      ...(queueData?.requests?.edges ?? []).map((e) => e?.node),
      ...(activeQueueExtra?.nodes ?? []),
      ...(decidedData?.requests?.edges ?? []).map((e) => e?.node),
      ...(activeDecidedExtra?.nodes ?? []),
    ].filter((n): n is NonNullable<typeof n> => {
      if (!n || seen.has(n.id)) return false;
      seen.add(n.id);
      return true;
    });

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let pending = 0;
    let approvedLast30 = 0;
    let declinedLast30 = 0;
    let withinSlaCount = 0;
    let decidedCount = 0;
    const slaMs = 24 * 60 * 60 * 1000; // 24h decision SLA

    const pendingNodes = [] as typeof allNodes;
    const decidedRecent: { n: (typeof allNodes)[number]; slug: string; updated: number }[] = [];

    for (const n of allNodes) {
      const slug = (n.status?.slug ?? n.status?.name ?? "").toLowerCase();
      if (isAwaiting(n.status)) {
        pending += 1;
        pendingNodes.push(n);
        continue;
      }
      const updated = n.updatedAt ? new Date(n.updatedAt).getTime() : NaN;
      const created = n.createdAt ? new Date(n.createdAt).getTime() : NaN;
      const recent = Number.isFinite(updated) && updated >= thirtyDaysAgo;
      if (slug === "approved") {
        if (recent) approvedLast30 += 1;
        if (Number.isFinite(updated) && Number.isFinite(created)) {
          decidedCount += 1;
          if (updated - created <= slaMs) withinSlaCount += 1;
        }
        if (
          Number.isFinite(updated) &&
          Number.isFinite(created) &&
          updated >= sevenDaysAgo &&
          updated - created > 5_000 // skip auto-approves
        ) {
          decidedRecent.push({ n, slug, updated });
        }
      } else if (slug === "declined") {
        if (recent) declinedLast30 += 1;
        if (Number.isFinite(updated) && Number.isFinite(created)) {
          decidedCount += 1;
          if (updated - created <= slaMs) withinSlaCount += 1;
        }
        if (Number.isFinite(updated) && updated >= sevenDaysAgo) {
          decidedRecent.push({ n, slug, updated });
        }
      }
    }

    const slaPct =
      decidedCount > 0 ? Math.round((withinSlaCount / decidedCount) * 100) : null;

    const formatTimeRange = (
      start: string | null | undefined,
      end: string | null | undefined,
    ): string | null => {
      const fmtOne = (raw: string | null | undefined) => {
        if (!raw) return "";
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) return "";
        return d.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        });
      };
      const a = fmtOne(start);
      const b = fmtOne(end);
      if (a && b) return `${a} – ${b}`;
      return a || b || null;
    };

    const toRow = (n: (typeof allNodes)[number]): Row => {
      const market = n.market ?? "—";
      const date = formatDate(n.date);
      const createdMs = n.createdAt
        ? new Date(n.createdAt).getTime()
        : Number.NaN;
      const pendingHours = Number.isFinite(createdMs)
        ? Math.max(0, Math.round((Date.now() - createdMs) / 3_600_000))
        : null;
      const eventDateMatch = n.date ? String(n.date).match(/^(\d{4}-\d{2}-\d{2})/) : null;
      return {
        id: String(n.id),
        uuid: String(n.uuid),
        tenantId: n.tenantId ? String(n.tenantId) : null,
        reqId: decodeReqLabel(String(n.id)),
        venue: n.retailer?.name ?? n.name ?? "—",
        address: n.address ?? null,
        coordinates: n.coordinates ?? null,
        locationDate: `${market} · ${date}`,
        dateLabel: date || "—",
        timeLabel: formatTimeRange(n.startTime, n.endTime),
        eventDateYmd: eventDateMatch ? eventDateMatch[1] : null,
        requester: n.client?.name ?? n.distributor?.name ?? "—",
        type: n.requestType?.name ?? "Activation",
        products: (n.productNames ?? []).filter((p): p is string => Boolean(p)),
        source: "external" as const,
        statusNote: `Awaiting review · ${n.status?.name ?? "Pending"}`,
        pendingHours,
      };
    };

    const pendingRows: Row[] = pendingNodes.map(toRow);

    decidedRecent.sort((a, b) => b.updated - a.updated);
    const recentlyDecided = decidedRecent.slice(0, 12).map((d) => ({
      row: toRow(d.n),
      slug: d.slug,
      updated: d.updated,
    }));

    return {
      pendingRows,
      recentlyDecided,
      stats: {
        pending,
        approvedLast30,
        declinedLast30,
        slaPct,
      },
    };
  }, [queueData, decidedData, activeQueueExtra, activeDecidedExtra]);

  // Quick-filter the pending queue by venue / requester / req-id.
  const [search, setSearch] = useState("");
  // SLA-only filter — when ON, show only requests pending >72h.
  // Defaults OFF so the queue isn't hidden when there are no breaches.
  const [slaOnly, setSlaOnly] = useState(false);
  const [horizonTab, setHorizonTab] = useState<"all" | "upcoming" | "past_due">("all");
  const [sortBy, setSortBy] = useState<QueueSortKey>("sla");
  const todayIso = useMemo(() => localTodayYmd(), []);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Index of the keyboard-focused row (j/k navigation). -1 = no focus.
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const queueLoadedCount =
    (queueData?.requests?.edges?.length ?? 0) + (activeQueueExtra?.nodes.length ?? 0);
  const decidedLoadedCount =
    (decidedData?.requests?.edges?.length ?? 0) + (activeDecidedExtra?.nodes.length ?? 0);
  const queueHitCap = queueHasNextPage && Boolean(queueEndCursor);
  const decidedHitCap = decidedHasNextPage && Boolean(decidedEndCursor);
  const hitQueryCap = queueHitCap || decidedHitCap;
  const [peekOpen, setPeekOpen] = useState(false);
  const [splitInspect, setSplitInspect] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const matchesSearch = (r: Row, q: string) => {
    if (!q) return true;
    const needle = q.toLowerCase();
    return (
      r.venue.toLowerCase().includes(needle) ||
      r.requester.toLowerCase().includes(needle) ||
      r.reqId.toLowerCase().includes(needle) ||
      r.locationDate.toLowerCase().includes(needle)
    );
  };

  // Local removal so we don't have to round-trip the page after each
  // decision — the row simply disappears with a tiny fade.
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    return subscribeRequestApprovalChanged(
      () => {
        setRemovedIds(new Set());
        setRefreshKey((k) => k + 1);
      },
      { ignoreSource: "approvals-queue" },
    );
  }, []);
  const activePendingRows = useMemo(
    () => pendingRows.filter((r) => !removedIds.has(r.id)),
    [pendingRows, removedIds],
  );
  const horizonCounts = useMemo(() => {
    let upcoming = 0;
    let pastDue = 0;
    for (const r of activePendingRows) {
      if (r.eventDateYmd && r.eventDateYmd < todayIso) pastDue += 1;
      else upcoming += 1;
    }
    return { upcoming, pastDue, all: activePendingRows.length };
  }, [activePendingRows, todayIso]);

  const rows = useMemo(() => {
    const filtered = activePendingRows
      .filter((r) => {
        const isPast = Boolean(r.eventDateYmd && r.eventDateYmd < todayIso);
        if (horizonTab === "upcoming") return !isPast;
        if (horizonTab === "past_due") return isPast;
        return true;
      })
      .filter((r) => matchesSearch(r, search))
      .filter((r) => {
        if (!slaOnly) return true;
        return typeof r.pendingHours === "number" && r.pendingHours >= 72;
      });
    return [...filtered].sort((a, b) => {
      if (sortBy === "soonest") {
        const da = a.eventDateYmd ?? "9999-12-31";
        const db = b.eventDateYmd ?? "9999-12-31";
        const cmp = da.localeCompare(db);
        if (cmp !== 0) return cmp;
      } else if (sortBy === "venue") {
        const cmp = a.venue.localeCompare(b.venue);
        if (cmp !== 0) return cmp;
      } else if (sortBy === "requester") {
        const cmp = a.requester.localeCompare(b.requester);
        if (cmp !== 0) return cmp;
      }
      return (b.pendingHours ?? -1) - (a.pendingHours ?? -1);
    });
  }, [activePendingRows, horizonTab, todayIso, search, slaOnly, sortBy]);

  const showAlert = useAlertStore((s) => s.showAlert);

  useEffect(() => {
    if (!onRegisterActions) return;
    const filterParts = [
      horizonTab !== "all" ? horizonTab.replace("_", "-") : null,
      slaOnly ? "72h+ SLA" : null,
      search.trim() ? `search "${search.trim()}"` : null,
    ].filter(Boolean);
    const filterLabel = filterParts.join(", ");
    onRegisterActions({
      count: rows.length,
      copyBrief: async () => {
        if (rows.length === 0) {
          showAlert("No pending requests in this view to copy.", "info");
          return;
        }
        try {
          await navigator.clipboard.writeText(
            buildOpsApprovalsBrief(rows, filterLabel),
          );
          showAlert(
            `Copied ${rows.length} filtered pending request${rows.length === 1 ? "" : "s"} to clipboard.`,
            "success",
          );
        } catch (e) {
          showAlert(`Couldn't copy: ${(e as Error).message}`, "error");
        }
      },
      exportCsv: () => {
        if (rows.length === 0) {
          showAlert("No pending requests in this view to export.", "info");
          return;
        }
        downloadCsvFile(
          `spark-approvals-${todayIso}.csv`,
          buildOpsApprovalsCsv(rows),
        );
      },
    });
    return () => onRegisterActions(null);
  }, [onRegisterActions, rows, horizonTab, slaOnly, search, showAlert, todayIso]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Row | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const mountedRef = useRef(true);
  const pendingApprovalsRef = useRef<
    Map<string, { alertId: number; flush: () => void }>
  >(new Map());
  const undoOrderRef = useRef<number[]>([]);

  // Bulk-select state. Selected IDs are tracked separately from the
  // displayed rows so a search-filtered list doesn't deselect.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  // Separate modal state for bulk decline since it needs a shared
  // reason input, unlike bulk approve which is one-click.
  const [bulkDeclineOpen, setBulkDeclineOpen] = useState(false);
  const [bulkDeclineReason, setBulkDeclineReason] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSilent, setBulkSilent] = useState(false);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const selectedCount = rows.filter((r) => selectedIds.has(r.id)).length;
  const allVisibleSelected =
    rows.length > 0 && rows.every((r) => selectedIds.has(r.id));
  const someVisibleSelected = !allVisibleSelected && selectedCount > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // "Select all visible" only operates on the currently-filtered view —
  // safer than blast-selecting hidden rows.
  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = rows.every((r) => next.has(r.id));
      if (allSelected) {
        for (const r of rows) next.delete(r.id);
      } else {
        for (const r of rows) next.add(r.id);
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const confirmBulkApprove = async () => {
    const targets = rows.filter((r) => selectedIds.has(r.id));
    if (targets.length === 0) {
      setBulkConfirm(false);
      return;
    }
    setBulkBusy(true);
    const okIds: string[] = [];
    const okUuids: string[] = [];
    const failures: string[] = [];
    const silentMode = isAdmin && bulkSilent;
    await runBoundedConcurrentApprovals(
      targets,
      async (r) => {
        try {
          const result = await callApprovalMutation("approveRequest", {
            input: { id: r.id, ...(silentMode ? { silent: true } : {}) },
          });
          if (result.success) {
            okIds.push(r.id);
            if (r.uuid) okUuids.push(r.uuid);
            setRemovedIds((prev) => {
              const next = new Set(prev);
              next.add(r.id);
              return next;
            });
            return true;
          }
          failures.push(`${r.reqId}: ${result.message || "rejected"}`);
          return false;
        } catch (e) {
          failures.push(`${r.reqId}: ${(e as Error).message}`);
          return false;
        }
      },
      4,
    );
    const okCount = okIds.length;
    if (okCount > 0) {
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, okIds, "approved"),
      );
      notifyRequestApprovalChanged({
        ids: okIds,
        uuids: okUuids,
        decision: "approved",
        source: "approvals-queue",
      });
      refreshAfterDecision(environment, tenantId);
    }
    setBulkBusy(false);
    setBulkConfirm(false);
    setBulkSilent(false);
    clearSelection();
    if (failures.length === 0) {
      showAlert(
        silentMode
          ? `Approved ${okCount} request${okCount === 1 ? "" : "s"} quietly — no emails sent.`
          : `Approved ${okCount} request${okCount === 1 ? "" : "s"} — events queued for staffing.`,
        "success",
      );
    } else if (okCount > 0) {
      showAlert(
        `Approved ${okCount}, failed ${failures.length}: ${failures.slice(0, 2).join("; ")}${failures.length > 2 ? "…" : ""}`,
        "warning",
      );
    } else {
      showAlert(
        `All ${failures.length} approves failed. First: ${failures[0]}`,
        "error",
      );
    }
  };

  // Bulk decline — same shared reason for every selected row. Each
  // requestor still gets a personalised email via the branded
  // request_declined template; only the reason text is shared.
  const confirmBulkDecline = async () => {
    const targets = rows.filter((r) => selectedIds.has(r.id));
    if (targets.length === 0) {
      setBulkDeclineOpen(false);
      return;
    }
    const silentMode = isAdmin && bulkSilent;
    const trimmedReason = bulkDeclineReason.trim();
    if (!silentMode && trimmedReason.length < 8) {
      showAlert(
        "Tell the requestors at least a sentence about why — they need that context.",
        "warning",
      );
      return;
    }
    const reason = trimmedReason || "Cleared in quiet backlog cleanup";
    setBulkBusy(true);
    const okIds: string[] = [];
    const okUuids: string[] = [];
    const failures: string[] = [];
    await runBoundedConcurrentApprovals(
      targets,
      async (r) => {
        try {
          const result = await callApprovalMutation("declineRequest", {
            input: {
              id: r.id,
              declineReason: reason,
              ...(silentMode ? { silent: true } : {}),
            },
          });
          if (result.success) {
            okIds.push(r.id);
            if (r.uuid) okUuids.push(r.uuid);
            setRemovedIds((prev) => {
              const next = new Set(prev);
              next.add(r.id);
              return next;
            });
            return true;
          }
          failures.push(`${r.reqId}: ${result.message || "rejected"}`);
          return false;
        } catch (e) {
          failures.push(`${r.reqId}: ${(e as Error).message}`);
          return false;
        }
      },
      4,
    );
    const okCount = okIds.length;
    if (okCount > 0) {
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, okIds, "declined", {
          declineReason: reason,
        }),
      );
      notifyRequestApprovalChanged({
        ids: okIds,
        uuids: okUuids,
        decision: "declined",
        source: "approvals-queue",
      });
      refreshAfterDecision(environment, tenantId);
    }
    setBulkBusy(false);
    setBulkDeclineOpen(false);
    setBulkDeclineReason("");
    setBulkSilent(false);
    clearSelection();
    if (failures.length === 0) {
      showAlert(
        silentMode
          ? `Declined ${okCount} request${okCount === 1 ? "" : "s"} quietly — no emails sent.`
          : `Declined ${okCount} request${okCount === 1 ? "" : "s"} — requestors notified.`,
        "success",
      );
    } else if (okCount > 0) {
      showAlert(
        `Declined ${okCount}, failed ${failures.length}: ${failures.slice(0, 2).join("; ")}${failures.length > 2 ? "…" : ""}`,
        "warning",
      );
    } else {
      showAlert(
        `All ${failures.length} declines failed. First: ${failures[0]}`,
        "error",
      );
    }
  };

  const flushPendingApprovals = () => {
    const entries = [...pendingApprovalsRef.current.values()];
    pendingApprovalsRef.current.clear();
    undoOrderRef.current = [];
    for (const entry of entries) {
      entry.flush();
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    const onPageHide = () => flushPendingApprovals();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("pagehide", onPageHide);
      flushPendingApprovals();
    };
  }, []);

  const undoLastPendingApproval = (): boolean => {
    while (undoOrderRef.current.length > 0) {
      const nextId = undoOrderRef.current.pop();
      if (nextId != null && useAlertStore.getState().undo(nextId)) {
        return true;
      }
    }
    return false;
  };

  const approveRowOptimistic = (r: Row) => {
    if (busyId === r.id || pendingApprovalsRef.current.has(r.id)) return;
    setRemovedIds((prev) => {
      const next = new Set(prev);
      next.add(r.id);
      return next;
    });
    setSelectedIds((prev) => {
      if (!prev.has(r.id)) return prev;
      const next = new Set(prev);
      next.delete(r.id);
      return next;
    });

    let settled = false;
    let flushing = false;
    let alertId = -1;

    const cleanupTracking = () => {
      pendingApprovalsRef.current.delete(r.id);
      if (alertId !== -1) {
        undoOrderRef.current = undoOrderRef.current.filter((id) => id !== alertId);
      }
    };

    const restoreRow = () => {
      if (!mountedRef.current) return;
      setRemovedIds((prev) => {
        if (!prev.has(r.id)) return prev;
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
    };

    const commitNow = () => {
      if (settled) return;
      settled = true;
      cleanupTracking();
      void callApprovalMutation("approveRequest", {
        input: { id: r.id },
      })
        .then((result) => {
          if (!result.success) {
            throw new Error(result.message || "Approve failed.");
          }
          commitLocalUpdate(environment, (store) =>
            applyRequestDecisionToStore(store, [r.id], "approved"),
          );
          notifyRequestApprovalChanged({
            ids: [r.id],
            uuids: r.uuid ? [r.uuid] : [],
            decision: "approved",
            source: "approvals-queue",
          });
          refreshAfterDecision(environment, tenantId);
        })
        .catch((e) => {
          restoreRow();
          useAlertStore
            .getState()
            .showAlert(`Couldn't approve ${r.reqId}: ${(e as Error).message}`, "error");
        });
    };

    alertId = useAlertStore.getState().showUndoable(
      `Approved ${r.reqId} (${r.venue}) — Undo (Z)`,
      commitNow,
      {
        durationMs: UNDO_WINDOW_MS,
        onUndo: () => {
          if (flushing || settled) return;
          settled = true;
          cleanupTracking();
          restoreRow();
        },
      },
    );

    undoOrderRef.current.push(alertId);
    pendingApprovalsRef.current.set(r.id, {
      alertId,
      flush: () => {
        if (settled) return;
        flushing = true;
        useAlertStore.getState().undo(alertId);
        commitNow();
      },
    });
  };

  const submitDecline = async () => {
    if (!declining) return;
    if (declineReason.trim().length < 8) {
      showAlert(
        "Tell the requestor at least a sentence about why — they need that context to revise.",
        "warning",
      );
      return;
    }
    setBusyId(declining.id);
    try {
      const reason = declineReason.trim();
      const result = await callApprovalMutation("declineRequest", {
        input: { id: declining.id, declineReason: reason },
      });
      if (!result.success) throw new Error(result.message || "Decline failed.");
      showAlert(`Declined ${declining.reqId} — requestor notified.`, "success");
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.add(declining.id);
        return next;
      });
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, [declining.id], "declined", {
          declineReason: reason,
        }),
      );
      notifyRequestApprovalChanged({
        ids: [declining.id],
        uuids: declining.uuid ? [declining.uuid] : [],
        decision: "declined",
        source: "approvals-queue",
      });
      refreshAfterDecision(environment, tenantId);
      setDeclining(null);
      setDeclineReason("");
    } catch (e) {
      showAlert(`Couldn't decline: ${(e as Error).message}`, "error");
    } finally {
      setBusyId(null);
    }
  };

  const slaLabel = stats.slaPct === null ? "—" : `${stats.slaPct}%`;

  const activeTriageIdx =
    focusedIdx >= 0 && focusedIdx < rows.length
      ? focusedIdx
      : rows.length > 0
        ? 0
        : -1;

  // Keep the focused index in range as rows change (removed/filtered).
  useEffect(() => {
    if (rows.length === 0) {
      if (focusedIdx !== -1) setFocusedIdx(-1);
      return;
    }
    if (focusedIdx >= rows.length) setFocusedIdx(rows.length - 1);
  }, [rows.length, focusedIdx]);

  // 1-5 quick-reason shortcuts & Cmd/Ctrl+Enter submit while Decline composer is open.
  useEffect(() => {
    if (!declining && !bulkDeclineOpen) return;
    const onComposerKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        if (e.key === "Enter") {
          e.preventDefault();
          if (declining && busyId === null && declineReason.trim().length >= 8) {
            void submitDecline();
          } else if (
            bulkDeclineOpen &&
            !bulkBusy &&
            ((bulkSilent && isAdmin) || bulkDeclineReason.trim().length >= 8)
          ) {
            void confirmBulkDecline();
          }
        }
        return;
      }
      if (e.altKey) return;
      const preset = resolveQuickReasonShortcut(e.key, REQUEST_DECLINE_QUICK_REASONS);
      if (!preset) return;
      const target = e.target;
      const inField =
        target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
      const currentVal = declining ? declineReason : bulkDeclineReason;
      if (inField && currentVal.trim().length > 0) return;
      e.preventDefault();
      if (declining) setDeclineReason(preset.text);
      else setBulkDeclineReason(preset.text);
    };
    document.addEventListener("keydown", onComposerKey);
    return () => document.removeEventListener("keydown", onComposerKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [declining, bulkDeclineOpen, declineReason, bulkDeclineReason, busyId, bulkBusy, bulkSilent, isAdmin]);

  // Keyboard shortcuts. Skip when a modal is open or the user is typing
  // into an input/textarea (so 'a' in the decline reason field doesn't
  // approve the row).
  useEffect(() => {
    const onEscSearch = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const el = e.target as HTMLElement | null;
      const tag = (el?.tagName ?? "").toLowerCase();
      if (
        (tag === "input" || tag === "textarea" || tag === "select" || el?.isContentEditable) &&
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur();
      }
    };
    document.addEventListener("keydown", onEscSearch);
    return () => document.removeEventListener("keydown", onEscSearch);
  }, []);

  useOpsQueueKeyboard({
    itemCount: rows.length,
    focusedIndex: focusedIdx,
    enabled: !declining && !bulkConfirm && !bulkDeclineOpen && !showHelp,
    onFocusIndex: (nextIdx) => {
      setFocusedIdx(nextIdx);
      rowRefs.current[nextIdx]?.scrollIntoView({ block: "nearest" });
    },
    onFocusSearch: () => searchRef.current?.focus(),
    onToggleHelp: () => setShowHelp(true),
    onEnter: (_idx, e) => {
      const focused = activeTriageIdx >= 0 ? rows[activeTriageIdx] : null;
      if (focused) {
        e.preventDefault();
        navigate(`/request/view/${focused.uuid}`);
      }
    },
    onSpace: (_idx, e) => {
      const focused = activeTriageIdx >= 0 ? rows[activeTriageIdx] : null;
      if (focused && !isInteractiveSpaceTarget(e.target)) {
        if (typeof window !== "undefined" && window.innerWidth >= 1024) {
          setSplitInspect((v) => !v);
        } else {
          setPeekOpen((v) => !v);
        }
      }
    },
    onToggleSelect: () => {
      const focused = activeTriageIdx >= 0 ? rows[activeTriageIdx] : null;
      if (focused) toggleSelected(focused.id);
    },
    onEscape: () => {
      if (peekOpen) {
        setPeekOpen(false);
      } else if (selectedIds.size > 0) {
        clearSelection();
      } else if (focusedIdx !== -1) {
        setFocusedIdx(-1);
      }
    },
    onAction: (lower) => {
      if (lower === "z") {
        return undoLastPendingApproval();
      }
      const focused = activeTriageIdx >= 0 ? rows[activeTriageIdx] : null;
      if (!focused) return false;
      if (lower === "a") {
        approveRowOptimistic(focused);
        return true;
      }
      if (lower === "d") {
        setDeclineReason("");
        setDeclining(focused);
        return true;
      }
      return false;
    },
  });

  const StatsGrid = (
    <div className="spark-kpi-band">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-spark-hairline">
        <div className="px-4 py-3.5 bg-spark-surface">
          <p className="label-mini">Pending</p>
          <p className="tab-num text-3xl font-bold mt-1 text-spark-text">
            <CountReel value={stats.pending} />
          </p>
        </div>
        <div className="px-4 py-3.5 bg-spark-surface">
          <p className="label-mini">Approved · 30d</p>
          <p className="tab-num text-3xl font-bold mt-1 text-spark-text">
            <CountReel value={stats.approvedLast30} />
          </p>
        </div>
        <div className="px-4 py-3.5 bg-spark-surface">
          <p className="label-mini">Declined · 30d</p>
          <p className="tab-num text-3xl font-bold mt-1 text-spark-text">
            <CountReel value={stats.declinedLast30} />
          </p>
        </div>
        <div className="px-4 py-3.5 bg-spark-surface">
          <p className="label-mini">Decided &lt; 24h</p>
          <p
            className={`tab-num text-3xl font-bold mt-1 ${
              stats.slaPct === null
                ? "text-spark-meta"
                : stats.slaPct < 80
                  ? "text-spark-orange"
                  : "text-spark-text"
            }`}
          >
            {slaLabel}
          </p>
        </div>
      </div>
    </div>
  );

  // Count of pending rows that have breached the 72h SLA — used to
  // surface the filter only when it's actually useful (no fire = no
  // distraction).
  const slaBreachCount = useMemo(
    () =>
      pendingRows.filter(
        (r) => !removedIds.has(r.id) && typeof r.pendingHours === "number" && r.pendingHours >= 72,
      ).length,
    [pendingRows, removedIds],
  );

  const SearchBar = (
    <div className="spark-card px-4 py-3 flex items-center gap-3 flex-wrap">
      {horizonCounts.pastDue > 0 && (
        <LeafTabs
          ariaLabel="Approval horizon filter"
          value={horizonTab}
          onChange={setHorizonTab}
          options={[
            { key: "all", label: `All (${horizonCounts.all})` },
            { key: "upcoming", label: `Upcoming (${horizonCounts.upcoming})` },
            { key: "past_due", label: `Past-due (${horizonCounts.pastDue})` },
          ]}
        />
      )}
      <input
        ref={searchRef}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search pending queue — venue, requester, REQ-id…  ( / to focus )"
        className="flex-1 min-w-[200px] bg-transparent text-sm text-spark-text focus:outline-none"
      />
      {horizonTab === "past_due" && rows.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setSelectedIds(new Set(rows.map((r) => r.id)));
            setBulkDeclineReason(
              "Event date has already passed without confirmation — please submit a new request if you'd like to reschedule.",
            );
            setBulkSilent(isAdmin);
            setBulkDeclineOpen(true);
          }}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold transition"
          style={{
            background: "rgba(239,90,42,0.12)",
            border: "1px solid var(--spark-orange)",
            color: "var(--spark-flag-ink)",
          }}
        >
          Decline all {rows.length} past-due…
        </button>
      )}
      {/* SLA-breach quick-filter — only renders when there's actually
          something to filter. Toggles between "show only >72h pending"
          and the full queue. */}
      {slaBreachCount > 0 && (
        <button
          type="button"
          onClick={() => setSlaOnly((v) => !v)}
          className="text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition"
          title={
            slaOnly
              ? "Show the full pending queue again"
              : `Filter to only the ${slaBreachCount} request${slaBreachCount === 1 ? "" : "s"} pending >72h`
          }
          style={{
            background: slaOnly
              ? "var(--spark-badge-alert-bg, #c2410c)"
              : "rgba(239,90,42,0.12)",
            border: `1px solid ${
              slaOnly
                ? "var(--spark-badge-alert-bg, #c2410c)"
                : "rgba(239,90,42,0.4)"
            }`,
            color: slaOnly ? "#ffffff" : "var(--spark-orange)",
            fontWeight: slaOnly ? 600 : 500,
          }}
        >
          {slaOnly ? (
            <Check size={13} strokeWidth={1.75} />
          ) : (
            <AlertTriangle size={13} strokeWidth={1.75} />
          )}
          SLA breach · {slaBreachCount}
        </button>
      )}
      <LeafTabs
        size="sm"
        ariaLabel="Sort pending approvals"
        value={sortBy}
        onChange={setSortBy}
        options={QUEUE_SORT_OPTIONS}
      />
      <button
        type="button"
        data-testid="approvals-split-inspect-toggle"
        onClick={() => setSplitInspect((v) => !v)}
        aria-pressed={splitInspect}
        aria-label="Split inspect pane"
        title="Dock full Request Inspector side-by-side"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
        style={{
          background: splitInspect
            ? "var(--spark-selected-bg)"
            : "var(--spark-surface)",
          color: splitInspect
            ? "var(--spark-selected-ink)"
            : "var(--spark-text-secondary)",
          border: splitInspect
            ? "1px solid transparent"
            : "1px solid var(--spark-border)",
        }}
      >
        <PanelRight size={13} strokeWidth={1.85} aria-hidden="true" />
        <span>Split</span>
      </button>
      <button
        type="button"
        onClick={() => setShowHelp(true)}
        className="mono text-xs px-2 py-1 rounded-md cursor-pointer"
        title="Keyboard shortcuts"
        style={{
          background: "rgba(var(--spark-ink-rgb),0.04)",
          border: "1px solid var(--spark-hairline, rgba(var(--spark-ink-rgb),0.08))",
          color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
        }}
      >
        ?
      </button>
    </div>
  );

  const RecentlyDecided = recentlyDecided.length === 0 ? null : (
    <div className="spark-card overflow-hidden">
      <div className="px-5 py-3 flex items-center justify-between border-b border-spark-border">
        <p className="text-xs font-medium text-spark-meta">
          Recently decided · Last 7d
        </p>
        <span className="text-xs text-spark-meta">
          {recentlyDecided.length} {recentlyDecided.length === 1 ? "item" : "items"}
        </span>
      </div>
      <ul>
        {recentlyDecided.map((d, i) => {
          const isApproved = d.slug === "approved";
          const badgeStyle = isApproved
            ? {
                background: "var(--spark-ok-bg)",
                border: "1px solid var(--spark-ok-border)",
                color: "var(--spark-ok-ink)",
              }
            : {
                background: "rgba(239,90,42,0.12)",
                border: "1px solid rgba(239,90,42,0.35)",
                color: "var(--spark-orange)",
              };
          const label = isApproved ? "Approved" : "Declined";
          const when = (() => {
            const diffMs = Date.now() - d.updated;
            const mins = Math.floor(diffMs / 60_000);
            if (mins < 60) return `${Math.max(1, mins)}m ago`;
            const hrs = Math.floor(mins / 60);
            if (hrs < 24) return `${hrs}h ago`;
            const days = Math.floor(hrs / 24);
            return `${days}d ago`;
          })();
          return (
            <li
              key={d.row.uuid}
              onClick={() =>
                navigate(`/request/view/${d.row.uuid}`, {
                  state: { from: "/approvals" },
                })
              }
              className="px-5 py-3 cursor-pointer transition"
              style={{
                borderBottom:
                  i < recentlyDecided.length - 1
                    ? "1px solid var(--spark-border)"
                    : "none",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = "rgba(var(--spark-ink-rgb),0.03)")
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = "transparent")
              }
            >
              <div className="flex items-center gap-3 flex-wrap">
                <span
                  className="text-xs font-medium px-2 py-0.5 rounded-md inline-flex items-center gap-1"
                  style={badgeStyle}
                >
                  {isApproved ? (
                    <Check size={12} strokeWidth={1.75} />
                  ) : (
                    <X size={12} strokeWidth={1.75} />
                  )}
                  {label}
                </span>
                <span
                  className="label-mini"
                  style={{
                    color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                  }}
                >
                  {d.row.reqId}
                </span>
                <span className="text-sm font-semibold flex-1 min-w-0 truncate">
                  {d.row.venue && d.row.venue !== "—" ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        useStoreSheetStore.getState().openStoreSheet({
                          requestId: d.row.id,
                          storeName: d.row.venue,
                          fallbackTitle: d.row.venue,
                        });
                      }}
                      title={`Open store profile for ${d.row.venue}`}
                      className="font-semibold text-sm text-left truncate max-w-full hover:underline underline-offset-2 cursor-pointer"
                      style={{ color: "inherit", background: "none", border: 0, padding: 0 }}
                    >
                      {d.row.venue}
                    </button>
                  ) : (
                    d.row.venue
                  )}
                </span>
                <span
                  className="label-mini"
                  style={{
                    color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))",
                  }}
                >
                  {when.toUpperCase()}
                </span>
              </div>
              <p
                className="text-xs mt-1"
                style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
              >
                {d.row.locationDate} · {d.row.requester}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const hasActiveFilters = Boolean(
    search.trim() || slaOnly || horizonTab !== "all",
  );
  const resetFilters = () => {
    setSearch("");
    setSlaOnly(false);
    setHorizonTab("all");
  };

  const CapBanner = !hitQueryCap ? null : (
    <div
      data-testid="approvals-cap-banner"
      role="status"
      className="spark-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
      style={{
        borderColor: "rgba(239,90,42,0.35)",
        background: "rgba(239,90,42,0.06)",
      }}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle
          size={15}
          strokeWidth={1.75}
          className="shrink-0 mt-0.5"
          style={{ color: "var(--spark-orange)" }}
          aria-hidden="true"
        />
        <p className="m-0 leading-relaxed" style={{ color: "var(--spark-text-secondary)" }}>
          <strong className="font-semibold text-spark-text tab-num">
            {queueHitCap
              ? `Loaded ${queueLoadedCount}${queueTotalCount ? ` of ${queueTotalCount}` : ""} pending requests.`
              : `Loaded ${decidedLoadedCount}${decidedTotalCount ? ` of ${decidedTotalCount}` : ""} recently decided requests.`}
          </strong>{" "}
          Load the next page or pull remaining records so counts and exports cover everything.
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => {
            if (queueHitCap) void fetchNextApprovalsPage("queue", false);
            else if (decidedHitCap) void fetchNextApprovalsPage("decided", false);
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-85 disabled:opacity-50"
          style={{
            background: "var(--spark-surface)",
            color: "var(--spark-text)",
            border: "1px solid var(--spark-border)",
          }}
        >
          {loadingMore ? "Loading…" : "Load more"}
        </button>
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => {
            void (async () => {
              if (queueHitCap) await fetchNextApprovalsPage("queue", true);
              if (decidedHitCap) await fetchNextApprovalsPage("decided", true);
            })();
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-85 disabled:opacity-50"
          style={{
            background: "var(--spark-text)",
            color: "var(--spark-bg)",
            border: "1px solid transparent",
          }}
        >
          {loadingMore ? "Loading…" : "Load remaining"}
        </button>
        <button
          type="button"
          onClick={() => navigate("/requests/list")}
          className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
        >
          Open all requests
        </button>
      </div>
    </div>
  );

  if (rows.length === 0) {
    const showFilteredEmpty =
      activePendingRows.length > 0 || (pendingRows.length > 0 && hasActiveFilters);
    const filteredTitle = search.trim()
      ? `No pending requests match "${search.trim()}".`
      : slaOnly
        ? "No pending requests breach the 72h SLA in this view."
        : horizonTab === "past_due"
          ? "No past-due pending requests."
          : horizonTab === "upcoming"
            ? "No upcoming pending requests."
            : "No pending requests match your current filters.";
    return (
      <div className="space-y-6">
        {StatsGrid}
        {CapBanner}
        {pendingRows.length > 0 && SearchBar}
        {showFilteredEmpty ? (
          <SparkEmptyState
            illustration="inbox-zero"
            title={filteredTitle}
            body="Adjust your search, horizon, or SLA filter — or reset filters to see the full pending queue."
            action={
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Reset filters
              </button>
            }
          />
        ) : (
          <SparkEmptyState
            done
            illustration="inbox-zero"
            title="Nothing in the approval queue."
            body="Nice work."
          />
        )}
        {RecentlyDecided}
      </div>
    );
  }

  const BulkBar = selectedCount === 0 ? null : (
    <div
      className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
      role="region"
      aria-label="Bulk actions for selected approvals"
    >
      <div className="spark-floating-bulk-pill">
        <span className="spark-floating-bulk-count tab-num">
          {selectedCount} selected
        </span>
        <button
          type="button"
          onClick={clearSelection}
          disabled={bulkBusy}
          aria-label="Clear selection"
          title="Clear selection (Esc)"
          className="spark-floating-bulk-clear"
        >
          <X size={13} strokeWidth={2} aria-hidden />
        </button>
        <span className="spark-floating-bulk-divider" aria-hidden="true" />
        <button
          type="button"
          onClick={() => setBulkDeclineOpen(true)}
          disabled={bulkBusy}
          className="spark-floating-bulk-danger"
        >
          <X size={14} strokeWidth={1.75} aria-hidden />
          <span className="tab-num">Decline {selectedCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setBulkConfirm(true)}
          disabled={bulkBusy}
          className="spark-floating-bulk-primary"
        >
          <Check size={14} strokeWidth={1.75} aria-hidden />
          <span className="tab-num">Approve {selectedCount}</span>
        </button>
      </div>
    </div>
  );

  const focusedRow = activeTriageIdx >= 0 ? rows[activeTriageIdx] : null;
  const triageItem: TriagePaneItem | null = focusedRow
    ? {
        kind: "request",
        tenantId: focusedRow.tenantId,
        id: focusedRow.id,
        uuid: focusedRow.uuid,
        codeLabel: focusedRow.reqId,
        title: focusedRow.venue,
        venue: focusedRow.venue,
        where: focusedRow.locationDate,
        address: focusedRow.address,
        coordinates: focusedRow.coordinates,
        dateLabel: focusedRow.dateLabel,
        timeLabel: focusedRow.timeLabel,
        typeLabel: focusedRow.type,
        requester: focusedRow.requester,
        products: focusedRow.products,
      }
    : null;
  const peekItem: QuickPeekItem | null = focusedRow
    ? {
        uuid: focusedRow.uuid,
        id: focusedRow.id,
        reqLabel: focusedRow.reqId,
        venue: focusedRow.venue,
        dateLabel: focusedRow.locationDate,
        statusLabel: "Pending review",
        statusSlug: "pending",
        type: focusedRow.type,
        requester: focusedRow.requester,
        statusNote: focusedRow.statusNote,
        fullHref: `/request/view/${focusedRow.uuid}`,
        editHref: `/request/edit/${focusedRow.uuid}`,
        canApprove: true,
      }
    : null;

  return (
    <div className="space-y-6">
      {StatsGrid}
      {CapBanner}
      {/* Always show the filter/search toolbar whenever pending rows exist. */}
      {pendingRows.length > 0 && SearchBar}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)] xl:grid-cols-[minmax(0,1.12fr)_minmax(420px,0.88fr)] gap-6 items-start">
        <div className="min-w-0">
        <div className="spark-card overflow-hidden">
          <div className="spark-queue-header">
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAllVisible}
              className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
              aria-label={
                allVisibleSelected
                  ? "Deselect all visible pending requests"
                  : "Select all visible pending requests"
              }
            />
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="font-medium text-left bg-transparent border-0 p-0 text-spark-secondary cursor-pointer"
            >
              {allVisibleSelected ? "Deselect all visible" : "Select all visible"}
            </button>
            <span className="tab-num ml-auto">
              {selectedCount > 0
                ? `${selectedCount} of ${rows.length} selected`
                : `${rows.length} pending`}
            </span>
          </div>
          <div className="divide-y divide-spark-border">
            {rows.map((r, idx) => (
              <ApprovalRow
                key={r.uuid}
                row={r}
                rowRef={(el) => {
                  rowRefs.current[idx] = el;
                }}
                zebra={idx % 2 === 1}
                busy={busyId === r.id}
                selected={selectedIds.has(r.id)}
                focused={activeTriageIdx === idx}
                onFocus={() => {
                  setFocusedIdx(idx);
                  if (typeof window !== "undefined" && window.innerWidth < 1024) {
                    setPeekOpen(true);
                  }
                }}
                onToggleSelect={() => toggleSelected(r.id)}
                onApprove={() => approveRowOptimistic(r)}
                onDecline={() => {
                  setDeclineReason("");
                  setDeclining(r);
                }}
                onView={() =>
                  navigate(`/request/view/${r.uuid}`, {
                    state: { from: "/approvals" },
                  })
                }
              />
            ))}
          </div>
        </div>
        {rows.length > 0 ? (
          <div
            data-testid="approvals-keyboard-triage-footer"
            className="hidden md:flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-spark-border bg-spark-surface/80 text-xs text-spark-secondary mt-3"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-[11px] font-medium text-spark-text">
                  J / K
                </kbd>
                <span>step</span>
              </span>
              <span className="text-spark-meta" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-[11px] font-medium text-spark-text">
                  Space
                </kbd>
                <span>quick peek</span>
              </span>
              <span className="text-spark-meta" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-[11px] font-medium text-spark-text">
                  A
                </kbd>
                <span>approve</span>
              </span>
              <span className="text-spark-meta" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-[11px] font-medium text-spark-text">
                  D
                </kbd>
                <span>decline</span>
              </span>
            </div>
            <span className="tab-num text-spark-meta shrink-0">
              Item {Math.min(Math.max(activeTriageIdx, 0) + 1, rows.length)} of {rows.length}
            </span>
          </div>
        ) : null}
        </div>

        {splitInspect && Boolean(peekItem) ? (
          <Suspense fallback={null}>
            <RequestQuickPeekSheet
              mode="docked"
              open
              onOpenChange={(next) => {
                if (!next && busyId) return;
                setSplitInspect(next);
              }}
              item={peekItem}
              index={activeTriageIdx}
              total={rows.length}
              enableHotkeys={false}
              approving={Boolean(focusedRow && busyId === focusedRow.id)}
              onStep={(delta) =>
                setFocusedIdx((i) =>
                  Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + delta)),
                )
              }
              onOpenFull={(item) =>
                navigate(item.fullHref, { state: { from: "/approvals" } })
              }
              onEdit={(item) => {
                if (!item.editHref) return;
                navigate(item.editHref, { state: { from: "/approvals" } });
              }}
              onApprove={() => {
                if (focusedRow) approveRowOptimistic(focusedRow);
              }}
              onDecline={() => {
                if (focusedRow) {
                  setDeclineReason("");
                  setDeclining(focusedRow);
                }
              }}
            />
          </Suspense>
        ) : (
          <Suspense fallback={null}>
            <ApprovalStoreTriagePane
              item={triageItem}
              index={activeTriageIdx}
              total={rows.length}
              isClient={false}
              onStep={(delta) =>
                setFocusedIdx((i) =>
                  Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + delta)),
                )
              }
              onQuickPeek={() => {
                if (activeTriageIdx >= 0) {
                  setFocusedIdx(activeTriageIdx);
                  if (typeof window !== "undefined" && window.innerWidth >= 1024) {
                    setSplitInspect(true);
                  } else {
                    setPeekOpen(true);
                  }
                }
              }}
            />
          </Suspense>
        )}
      </div>
      {BulkBar}

      {peekOpen && Boolean(peekItem) ? (
        <Suspense fallback={null}>
          <RequestQuickPeekSheet
            open={peekOpen && Boolean(peekItem)}
            onOpenChange={(next) => {
              if (!next && busyId) return;
              setPeekOpen(next);
            }}
            item={peekItem}
            index={activeTriageIdx}
            total={rows.length}
            enableHotkeys={false}
            approving={Boolean(focusedRow && busyId === focusedRow.id)}
            onStep={(delta) =>
              setFocusedIdx((i) =>
                Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + delta)),
              )
            }
            onOpenFull={(item) => {
              setPeekOpen(false);
              navigate(item.fullHref, { state: { from: "/approvals" } });
            }}
            onEdit={(item) => {
              if (!item.editHref) return;
              setPeekOpen(false);
              navigate(item.editHref, { state: { from: "/approvals" } });
            }}
            onApprove={() => {
              if (focusedRow) approveRowOptimistic(focusedRow);
            }}
            onDecline={() => {
              if (focusedRow) {
                setDeclineReason("");
                setDeclining(focusedRow);
              }
            }}
          />
        </Suspense>
      ) : null}

      {RecentlyDecided}

      {/* Keyboard shortcuts help — appears on '?' key or '?' button click.
          Lifted from the Gmail/Linear playbook: power users want these,
          mouse users never see them. */}
      <KeyboardShortcutsSheet
        open={showHelp}
        onClose={() => setShowHelp(false)}
        items={APPROVALS_SHORTCUTS}
      />

      {/* Bulk approve confirmation. Selected rows get approved sequentially
          so backend errors don't blast all at once and the user gets a
          clean success/fail count. */}
      {bulkConfirm ? (
        <Suspense fallback={null}>
          <SparkOverlay
            open={bulkConfirm}
            onClose={() => {
              if (bulkBusy) return;
              setBulkConfirm(false);
              setBulkSilent(false);
            }}
            priority={LAYER_PRIORITY.TOP}
            saving={bulkBusy}
            size="md"
            label={`Approve ${selectedCount} requests`}
          >
        <p
          className="label-mini mb-1"
          style={{
            color: "var(--spark-ok-ink)",
          }}
        >
          BULK APPROVE
        </p>
        <h2
          className="display text-2xl font-bold"
          style={{ letterSpacing: "-0.03em" }}
        >
          Approve {selectedCount} request{selectedCount === 1 ? "" : "s"}?
        </h2>
        <p
          className="text-sm mt-2"
          style={{ color: "var(--spark-text-secondary)", lineHeight: 1.55 }}
        >
          {bulkSilent && isAdmin
            ? "Quiet mode updates status to Approved in the database without sending emails, pushes, or creating new calendar invites. Ideal for clearing old backlogs."
            : "Each one creates an Event row and triggers the branded approval email to its requestor. Failures (if any) get surfaced in the toast — successes are removed from the queue."}
        </p>
        {isAdmin && (
          <label
            className="mt-4 flex items-start gap-2.5 rounded-xl p-3 text-xs cursor-pointer"
            style={{
              background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <input
              type="checkbox"
              checked={bulkSilent}
              onChange={(e) => setBulkSilent(e.target.checked)}
              disabled={bulkBusy}
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--spark-lime)]"
            />
            <span>
              <strong className="font-semibold">Quiet mode</strong> — update
              status without emailing requestors or RMMs
            </span>
          </label>
        )}
        <div
          className="mt-4 p-4 rounded-xl text-xs max-h-48 overflow-y-auto"
          style={{
            background: "rgba(var(--spark-accent-rgb),0.06)",
            border: "1px solid rgba(var(--spark-accent-rgb),0.18)",
            color: "var(--spark-text-secondary)",
            lineHeight: 1.5,
          }}
        >
          {rows
            .filter((r) => selectedIds.has(r.id))
            .slice(0, 20)
            .map((r) => (
              <div key={r.id}>
                <span
                  className="label-mini"
                  style={{
                    color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                  }}
                >
                  {r.reqId}
                </span>{" "}
                · {r.venue}
              </div>
            ))}
          {selectedCount > 20 && (
            <div
              className="label-mini mt-1"
              style={{
                color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
              }}
            >
              …and {selectedCount - 20} more
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => {
              if (bulkBusy) return;
              setBulkConfirm(false);
              setBulkSilent(false);
            }}
            className="label-mini px-3 cursor-pointer disabled:opacity-50"
            style={{
              color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
            }}
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={confirmBulkApprove}
            disabled={bulkBusy}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              opacity: bulkBusy ? 0.5 : 1,
            }}
          >
            {bulkBusy
              ? `Approving… (${selectedCount})`
              : bulkSilent && isAdmin
                ? `Approve ${selectedCount} quietly`
                : `Approve ${selectedCount} & notify`}
          </button>
        </div>
          </SparkOverlay>
        </Suspense>
      ) : null}

      {/* Bulk decline modal. Shared reason for the whole batch — each
          requestor still gets a personalised email via the branded
          template, only the reason text is shared. ≥8 chars enforced
          per the single-row decline pattern unless Quiet Mode is on. */}
      {bulkDeclineOpen ? (
        <Suspense fallback={null}>
          <SparkOverlay
            open={bulkDeclineOpen}
            onClose={() => {
              if (bulkBusy) return;
              setBulkDeclineOpen(false);
              setBulkSilent(false);
            }}
            priority={LAYER_PRIORITY.TOP}
            saving={bulkBusy}
            size="md"
            label={`Decline ${selectedCount} requests`}
          >
        <p
          className="label-mini mb-1"
          style={{
            color: "var(--spark-orange)",
          }}
        >
          BULK DECLINE
        </p>
        <h2
          className="display text-2xl font-bold"
          style={{ letterSpacing: "-0.03em" }}
        >
          Decline {selectedCount} request{selectedCount === 1 ? "" : "s"}?
        </h2>
        <p
          className="text-sm mt-2"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {bulkSilent && isAdmin
            ? "Quiet mode marks these requests declined without emailing requestors or RMMs."
            : "One reason for the whole batch. Each requestor gets their own branded email with this note."}
        </p>
        {isAdmin && (
          <label
            className="mt-4 flex items-start gap-2.5 rounded-xl p-3 text-xs cursor-pointer"
            style={{
              background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <input
              type="checkbox"
              checked={bulkSilent}
              onChange={(e) => setBulkSilent(e.target.checked)}
              disabled={bulkBusy}
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--spark-lime)]"
            />
            <span>
              <strong className="font-semibold">Quiet mode</strong> — update
              status without emailing requestors or RMMs
            </span>
          </label>
        )}
        {/* 1–5 keyed quick-reason pills */}
        <div className="flex flex-wrap gap-1.5 mt-4" role="group" aria-label="Quick decline reasons">
          {REQUEST_DECLINE_QUICK_REASONS.map((preset) => {
            const active = bulkDeclineReason.trim() === preset.text;
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => setBulkDeclineReason(preset.text)}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                style={{
                  background: active
                    ? "rgba(239,90,42,0.16)"
                    : "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                  border: active
                    ? "1px solid var(--spark-orange)"
                    : "1px solid var(--spark-border)",
                  color: active ? "var(--spark-text)" : "var(--spark-text-secondary)",
                }}
              >
                <kbd
                  className="mono text-[11px] px-1 py-0.2 rounded"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  {preset.key}
                </kbd>
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
        <textarea
          autoFocus
          value={bulkDeclineReason}
          onChange={(e) => setBulkDeclineReason(e.target.value)}
          rows={4}
          placeholder={
            bulkSilent && isAdmin
              ? "Optional internal note for the activity log…"
              : "e.g., We don't have inventory in these markets until Q3."
          }
          className="w-full mt-3 rounded-xl px-3 py-2 text-sm"
          style={{
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        />
        <p
          className="label-mini mt-1.5"
          style={{
            color:
              !(bulkSilent && isAdmin) && bulkDeclineReason.trim().length < 8
                ? "var(--spark-orange)"
                : "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
          }}
        >
          {bulkSilent && isAdmin
            ? "QUIET MODE · NO EMAILS WILL BE SENT"
            : bulkDeclineReason.trim().length < 8
              ? "AT LEAST A SENTENCE — REQUIRED"
              : `${bulkDeclineReason.trim().length} CHARS · WILL SEND TO ${selectedCount} REQUESTORS`}
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => {
              if (bulkBusy) return;
              setBulkDeclineOpen(false);
              setBulkDeclineReason("");
              setBulkSilent(false);
            }}
            className="label-mini px-3 cursor-pointer disabled:opacity-50"
            style={{
              color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
            }}
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={confirmBulkDecline}
            disabled={
              bulkBusy ||
              (!(bulkSilent && isAdmin) && bulkDeclineReason.trim().length < 8)
            }
            className="px-5 py-2.5 rounded-xl text-sm font-semibold"
            style={{
              background: "var(--spark-orange)",
              color: "var(--spark-on-accent)",
              opacity:
                bulkBusy ||
                (!(bulkSilent && isAdmin) && bulkDeclineReason.trim().length < 8)
                  ? 0.5
                  : 1,
            }}
          >
            {bulkBusy
              ? `Declining… (${selectedCount})`
              : bulkSilent && isAdmin
                ? `Decline ${selectedCount} quietly`
                : `Decline ${selectedCount} & send note`}
          </button>
        </div>
          </SparkOverlay>
        </Suspense>
      ) : null}

      {/* Decline modal — requires a comment per Kyle's spec. The
          comment goes back to the requestor in the branded decline
          email so they can revise/resubmit. */}
      {declining && (
        <Suspense fallback={null}>
          <SparkOverlay
            onClose={() => !busyId && setDeclining(null)}
            priority={LAYER_PRIORITY.TOP}
            saving={Boolean(busyId)}
            size="md"
            label={`Decline ${declining.reqId}?`}
          >
          <p
            className="label-mini mb-1"
            style={{
              color: "var(--spark-orange)",
            }}
          >
            DECLINE REQUEST
          </p>
          <h2
            className="display text-2xl font-bold"
            style={{ letterSpacing: "-0.03em" }}
          >
            Why are you declining {declining.reqId}?
          </h2>
          <p
            className="text-sm mt-2"
            style={{ color: "var(--spark-text-secondary)", lineHeight: 1.55 }}
          >
            This goes to <strong>{declining.requester}</strong> in the
            decline email so they can revise and resubmit. Press{" "}
            <kbd className="mono text-[11px]">1</kbd>–<kbd className="mono text-[11px]">5</kbd>{" "}
            for a quick reason or type a custom note.
          </p>
          <div className="flex flex-wrap gap-1.5 mt-4" role="group" aria-label="Quick decline reasons">
            {REQUEST_DECLINE_QUICK_REASONS.map((preset) => {
              const active = declineReason.trim() === preset.text;
              return (
                <button
                  key={preset.key}
                  type="button"
                  data-testid={`decline-quick-reason-${preset.key}`}
                  onClick={() => setDeclineReason(preset.text)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                  style={{
                    background: active
                      ? "rgba(239,90,42,0.16)"
                      : "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                    border: active
                      ? "1px solid var(--spark-orange)"
                      : "1px solid var(--spark-border)",
                    color: active ? "var(--spark-text)" : "var(--spark-text-secondary)",
                  }}
                >
                  <kbd
                    className="mono text-[11px] px-1 py-0.2 rounded"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    {preset.key}
                  </kbd>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
          <textarea
            autoFocus
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            rows={4}
            placeholder="e.g., We don't have inventory in this market until Q3, please push the date."
            className="w-full mt-3 rounded-xl px-3 py-2 text-sm bg-spark-bg border border-spark-border text-spark-text"
          />
          <p
            className="label-mini mt-1.5"
            style={{
              color:
                declineReason.trim().length < 8
                  ? "var(--spark-orange)"
                  : "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
            }}
          >
            {declineReason.trim().length < 8
              ? "AT LEAST A SENTENCE — REQUIRED"
              : `${declineReason.trim().length} CHARS`}
          </p>
          <div className="flex justify-end gap-2 mt-5">
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => {
                if (busyId) return;
                setDeclining(null);
                setDeclineReason("");
              }}
              className="label-mini px-3 cursor-pointer disabled:opacity-50"
              style={{
                color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
              }}
            >
              CANCEL
            </button>
            <button
              type="button"
              onClick={submitDecline}
              disabled={
                busyId !== null || declineReason.trim().length < 8
              }
              className="px-5 py-2.5 rounded-xl text-sm font-semibold"
              style={{
                background: "var(--spark-orange)",
                color: "var(--spark-on-accent)",
                opacity:
                  busyId !== null || declineReason.trim().length < 8
                    ? 0.5
                    : 1,
              }}
            >
              {busyId ? "Sending…" : "Decline + send comment"}
            </button>
          </div>
          </SparkOverlay>
        </Suspense>
      )}
    </div>
  );
};

/**
 * Per-tenant linked Google Sheet shortcut. Reads the same
 * @spark.linkedSheet.url/{tenantId} localStorage key the Master
 * Tracker writes, so the chip auto-appears once it's set.
 */
const LinkedSheetChip: React.FC = () => {
  const { tenantId } = useAuthStore();
  const url = (() => {
    if (!tenantId) return "";
    try {
      return localStorage.getItem(`@spark.linkedSheet.url/${tenantId}`) ?? "";
    } catch {
      return "";
    }
  })();
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="px-3 py-2 rounded-xl text-sm font-semibold transition inline-flex items-center gap-2"
      style={{
        background: "rgba(95,184,239,0.10)",
        color: "var(--spark-sky)",
        border: "1px solid rgba(95,184,239,0.35)",
        textDecoration: "none",
      }}
      title="Open the brand's linked Google Sheet"
    >
      Sheet
      <ArrowUpRight size={14} strokeWidth={1.75} />
    </a>
  );
};

/* ─────────────────── cross-brand ops clean recap queue ─────────────────── */

interface OpsCleanQueueBrand {
  tenantId: string;
  tenantName: string;
  cleanCount: number;
  needsEyesCount: number;
  totalPendingCount: number;
  oldestPendingDays: number;
}

const OpsCleanQueueInner: React.FC = () => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const environment = useRelayEnvironment();
  const navigate = useNavigate();
  const location = useLocation();
  const { tenantId: activeTenantId, user } = useAuthStore();
  const [refreshKey, setRefreshKey] = useState(0);
  const [confirmBrand, setConfirmBrand] = useState<OpsCleanQueueBrand | null>(
    null,
  );
  const [approvingTenantId, setApprovingTenantId] = useState<string | null>(
    null,
  );
  const [switchingTenantId, setSwitchingTenantId] = useState<string | null>(
    null,
  );
  const [brandSearch, setBrandSearch] = useState("");
  const [cleanSortKey, setCleanSortKey] = useState<
    "brand" | "clean" | "needsEyes" | "oldest"
  >("oldest");
  const [cleanSortDir, setCleanSortDir] = useState<"asc" | "desc">("desc");
  const [commitBulkApproveClean] = useMutation<BulkApproveCleanMutationType>(
    BulkApproveCleanRecapsMutation,
  );

  const data = useLazyLoadQuery<OpsCleanRecapQueueQueryType>(
    OpsCleanRecapQueueQuery,
    { perTenantLimit: 50, maxTenants: 50 },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `ops-clean-queue:${refreshKey}`,
    },
  );

  const cleanQueue = data?.opsCleanRecapQueue;
  const brands = useMemo<OpsCleanQueueBrand[]>(
    () =>
      (cleanQueue ?? [])
        .filter((g) => g.totalPendingCount > 0)
        .map((g) => ({
          tenantId: g.tenantId,
          tenantName: g.tenantName,
          cleanCount: g.cleanCount,
          needsEyesCount: g.needsEyesCount,
          totalPendingCount: g.totalPendingCount,
          oldestPendingDays: g.oldestPendingDays,
        })),
    [cleanQueue],
  );

  const visibleBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    const filtered = q
      ? brands.filter((b) => b.tenantName.toLowerCase().includes(q))
      : brands;
    const dir = cleanSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (cleanSortKey === "brand") {
        cmp = a.tenantName.localeCompare(b.tenantName);
      } else if (cleanSortKey === "clean") {
        cmp = a.cleanCount - b.cleanCount;
      } else if (cleanSortKey === "needsEyes") {
        cmp = a.needsEyesCount - b.needsEyesCount;
      } else {
        cmp = a.oldestPendingDays - b.oldestPendingDays;
      }
      return cmp !== 0 ? cmp * dir : a.tenantName.localeCompare(b.tenantName);
    });
  }, [brands, brandSearch, cleanSortKey, cleanSortDir]);

  const toggleCleanSort = (key: "brand" | "clean" | "needsEyes" | "oldest") => {
    if (cleanSortKey === key) {
      setCleanSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setCleanSortKey(key);
      setCleanSortDir(key === "brand" ? "asc" : "desc");
    }
  };

  const totals = useMemo(() => {
    let clean = 0;
    let needsEyes = 0;
    let totalPending = 0;
    let over24h = 0;
    let over72h = 0;
    for (const b of visibleBrands) {
      clean += b.cleanCount;
      needsEyes += b.needsEyesCount;
      totalPending += b.totalPendingCount;
      if (b.oldestPendingDays >= 1) over24h += 1;
      if (b.oldestPendingDays >= 3) over72h += 1;
    }
    return { clean, needsEyes, totalPending, over24h, over72h };
  }, [visibleBrands]);

  if (brands.length === 0) return null;

  const openBrandNeedsReview = async (brand: OpsCleanQueueBrand) => {
    const targetPath = "/recaps/list?status=needs_review";
    if (activeTenantId && activeTenantId === brand.tenantId) {
      navigate(targetPath);
      return;
    }
    setSwitchingTenantId(brand.tenantId);
    try {
      const tenants = await fetchSwitchableTenants(environment, user?.uuid);
      const match = findSwitchableTenant(
        { id: brand.tenantId, uuid: brand.tenantId },
        tenants,
      );
      if (match) {
        switchWorkspace(match, {
          pathname: location.pathname,
          search: location.search,
          hash: location.hash,
          targetPath,
          replace: false,
          navigate,
        });
      } else {
        useAuthStore.getState().setTenantId(brand.tenantId);
        resetRelayStore();
        navigate(targetPath);
      }
    } catch {
      useAuthStore.getState().setTenantId(brand.tenantId);
      resetRelayStore();
      navigate(targetPath);
    } finally {
      setSwitchingTenantId(null);
    }
  };

  const firstNeedsEyesBrand =
    visibleBrands.find((b) => b.tenantId === activeTenantId && b.needsEyesCount > 0) ??
    visibleBrands.find((b) => b.needsEyesCount > 0) ??
    null;

  const executeBrandBulkApprove = (brand: OpsCleanQueueBrand) => {
    setApprovingTenantId(brand.tenantId);
    commitBulkApproveClean({
      variables: {
        input: {
          tenantId: brand.tenantId,
          limit: 50,
        },
      },
      onCompleted: (res, errors) => {
        setApprovingTenantId(null);
        setConfirmBrand(null);
        const payload = res?.bulkApproveCleanRecaps;
        if (errors?.length || !payload?.success) {
          showAlert(
            payload?.message ||
              errors?.[0]?.message ||
              `Could not approve clean recaps for ${brand.tenantName}.`,
            "error",
          );
          return;
        }
        const updated = payload.updatedCount ?? 0;
        const skipped = payload.skippedCount ?? 0;
        showAlert(
          `${brand.tenantName}: approved ${updated} clean ${updated === 1 ? "recap" : "recaps"}${skipped > 0 ? ` (${skipped} left for manual review)` : ""}.`,
          "success",
        );
        setRefreshKey((k) => k + 1);
        void refreshSidebarCounts(environment, activeTenantId);
      },
      onError: (err) => {
        setApprovingTenantId(null);
        setConfirmBrand(null);
        showAlert(
          err.message ||
            `Could not approve clean recaps for ${brand.tenantName}.`,
          "error",
        );
      },
    });
  };

  return (
    <section
      aria-label="Ops Clean Queue across all brands"
      className="spark-card p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="inline-flex items-center justify-center w-8 h-8 rounded-xl shrink-0"
            style={{
              background: "var(--spark-ok-bg)",
              border: "1px solid var(--spark-ok-border)",
              color: "var(--spark-ok-ink)",
            }}
            aria-hidden="true"
          >
            <ShieldCheck size={16} strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="display text-sm sm:text-base font-bold m-0">
                Ops Clean Queue (All Brands)
              </h2>
              <span
                className="label-mini px-2 py-0.5 rounded-md tab-num"
                style={{
                  background: "var(--spark-ok-bg)",
                  color: "var(--spark-ok-ink)",
                  border: "1px solid var(--spark-ok-border)",
                }}
              >
                {totals.clean} CLEAN
              </span>
              {totals.needsEyes > 0 && firstNeedsEyesBrand ? (
                <a
                  href={`/recaps/list?status=needs_review&t=${encodeURIComponent(firstNeedsEyesBrand.tenantId)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    void openBrandNeedsReview(firstNeedsEyesBrand);
                  }}
                  title={`Switch to ${firstNeedsEyesBrand.tenantName} and review flagged recaps`}
                  className="label-mini px-2 py-0.5 rounded-md tab-num inline-flex items-center gap-1 no-underline transition hover:opacity-85"
                  style={{
                    background: "rgba(239,90,42,0.14)",
                    color: "var(--spark-orange)",
                    border: "1px solid rgba(239,90,42,0.35)",
                  }}
                >
                  <span>{totals.needsEyes} NEEDS EYES</span>
                  <ArrowUpRight size={10.5} strokeWidth={2} aria-hidden="true" />
                </a>
              ) : null}
            </div>
            <p
              className="text-xs m-0 mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Cross-brand pending recaps grouped by brand. Per-brand Approve Clean only releases zero-flag recaps for that single brand.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="search"
            value={brandSearch}
            onChange={(e) => setBrandSearch(e.target.value)}
            placeholder="Filter brands…"
            aria-label="Filter Ops Clean Queue brands"
            className="rounded-lg px-2.5 py-1.5 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              minWidth: 160,
            }}
          />
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={approvingTenantId !== null}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-85 disabled:opacity-50"
            style={{
              background: "transparent",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <RefreshCw size={12.5} strokeWidth={1.85} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div
        className="rounded-xl overflow-hidden"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <div className="overflow-x-auto max-h-[360px]">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr
                className="label-mini"
                style={{
                  color: "var(--spark-text-meta)",
                  background: "var(--spark-surface-2)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <th
                  className="text-left py-2 px-3 font-semibold"
                  aria-sort={
                    cleanSortKey === "brand"
                      ? cleanSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleCleanSort("brand")}
                    className="inline-flex items-center gap-1 cursor-pointer uppercase"
                  >
                    Brand <ArrowUpDown size={10} />
                  </button>
                </th>
                <th
                  className="text-right py-2 px-3 font-semibold"
                  aria-sort={
                    cleanSortKey === "clean"
                      ? cleanSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleCleanSort("clean")}
                    className="inline-flex items-center gap-1 cursor-pointer uppercase ml-auto"
                  >
                    Clean <ArrowUpDown size={10} />
                  </button>
                </th>
                <th
                  className="text-right py-2 px-3 font-semibold"
                  aria-sort={
                    cleanSortKey === "needsEyes"
                      ? cleanSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleCleanSort("needsEyes")}
                    className="inline-flex items-center gap-1 cursor-pointer uppercase ml-auto"
                  >
                    Needs Eyes <ArrowUpDown size={10} />
                  </button>
                </th>
                <th
                  className="text-right py-2 px-3 font-semibold"
                  aria-sort={
                    cleanSortKey === "oldest"
                      ? cleanSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleCleanSort("oldest")}
                    className="inline-flex items-center gap-1 cursor-pointer uppercase ml-auto"
                  >
                    Oldest Pending <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="text-right py-2 px-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleBrands.map((brand, idx) => {
                const isBusy = approvingTenantId === brand.tenantId;
                const ageTone =
                  brand.oldestPendingDays >= 3
                    ? {
                        color: "var(--spark-orange)",
                        bg: "rgba(239,90,42,0.14)",
                        border: "rgba(239,90,42,0.38)",
                      }
                    : brand.oldestPendingDays >= 1
                      ? {
                          color: "var(--spark-gold)",
                          bg: "rgba(214,196,95,0.12)",
                          border: "rgba(214,196,95,0.34)",
                        }
                      : {
                          color: "var(--spark-text-meta)",
                          bg: "transparent",
                          border: "var(--spark-border)",
                        };
                return (
                  <tr
                    key={brand.tenantId}
                    className={idx % 2 === 1 ? "spark-zebra" : undefined}
                    style={
                      idx > 0
                        ? { borderTop: "1px solid var(--spark-border)" }
                        : undefined
                    }
                  >
                    <td className="py-2.5 px-3 font-semibold">
                      {brand.tenantName}
                      <span
                        className="ml-2 mono text-[10.5px] font-normal tab-num"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        ({brand.totalPendingCount} pending)
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right mono tab-num font-semibold">
                      <span
                        style={{
                          color:
                            brand.cleanCount > 0
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        {brand.cleanCount}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right mono tab-num font-semibold">
                      {brand.needsEyesCount > 0 ? (
                        <a
                          href={`/recaps/list?status=needs_review&t=${encodeURIComponent(brand.tenantId)}`}
                          data-testid={`ops-clean-queue-needs-eyes-${brand.tenantId}`}
                          onClick={(e) => {
                            e.preventDefault();
                            void openBrandNeedsReview(brand);
                          }}
                          aria-disabled={switchingTenantId === brand.tenantId}
                          title={`Switch workspace to ${brand.tenantName} and review ${brand.needsEyesCount} flagged ${brand.needsEyesCount === 1 ? "recap" : "recaps"}`}
                          className="inline-flex items-center justify-end gap-1 px-2 py-0.5 rounded-md text-xs font-semibold no-underline transition hover:opacity-85"
                          style={{
                            color: "var(--spark-orange)",
                            background: "rgba(239,90,42,0.12)",
                            border: "1px solid rgba(239,90,42,0.34)",
                            opacity: switchingTenantId === brand.tenantId ? 0.55 : 1,
                          }}
                        >
                          <span>{brand.needsEyesCount}</span>
                          <ArrowUpRight size={11} strokeWidth={2} aria-hidden="true" />
                        </a>
                      ) : (
                        <span style={{ color: "var(--spark-text-meta)" }}>0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right mono tab-num">
                      <span
                        className="inline-block px-2 py-0.5 rounded-md text-[11px]"
                        style={{
                          color: ageTone.color,
                          background: ageTone.bg,
                          border: `1px solid ${ageTone.border}`,
                        }}
                      >
                        {brand.oldestPendingDays === 0
                          ? "Today"
                          : `${brand.oldestPendingDays}d`}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {brand.cleanCount > 0 ? (
                        <button
                          type="button"
                          disabled={approvingTenantId !== null}
                          onClick={() => setConfirmBrand(brand)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                            border: "1px solid var(--spark-ok-border)",
                          }}
                        >
                          <CheckCircle2 size={13} strokeWidth={1.9} aria-hidden="true" />
                          <span className="tab-num">
                            {isBusy
                              ? "Approving…"
                              : brand.cleanCount > 50
                                ? "Approve next 50"
                                : `Approve clean (${brand.cleanCount})`}
                          </span>
                        </button>
                      ) : brand.needsEyesCount > 0 ? (
                        <a
                          href={`/recaps/list?status=needs_review&t=${encodeURIComponent(brand.tenantId)}`}
                          onClick={(e) => {
                            e.preventDefault();
                            void openBrandNeedsReview(brand);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold no-underline transition hover:opacity-85"
                          style={{
                            color: "var(--spark-orange)",
                            background: "rgba(239,90,42,0.1)",
                            border: "1px solid rgba(239,90,42,0.32)",
                          }}
                        >
                          <span>Needs review</span>
                          <ArrowUpRight size={12} strokeWidth={2} aria-hidden="true" />
                        </a>
                      ) : (
                        <span
                          className="mono text-[11px]"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          Needs review only
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot
              className="sticky bottom-0"
              style={{
                background: "var(--spark-surface-2)",
                borderTop: "1px solid var(--spark-border)",
              }}
            >
              <tr className="text-xs font-semibold">
                <td className="py-2 px-3">
                  {visibleBrands.length}{" "}
                  {visibleBrands.length === 1 ? "brand" : "brands"} ·{" "}
                  {totals.totalPending} pending
                </td>
                <td className="py-2 px-3 text-right mono tab-num">
                  {totals.clean}
                </td>
                <td className="py-2 px-3 text-right mono tab-num">
                  {totals.needsEyes}
                </td>
                <td
                  className="py-2 px-3 text-right mono tab-num text-[11px]"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {totals.over24h} ≥24h · {totals.over72h} ≥72h
                </td>
                <td className="py-2 px-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {confirmBrand ? (
        <Suspense fallback={null}>
          <SparkConfirm
            kicker="Confidence-gated recap approval"
            title={
              confirmBrand.cleanCount > 50
                ? `Approve next 50 of ${confirmBrand.cleanCount} clean recaps for ${confirmBrand.tenantName}?`
                : `Approve ${confirmBrand.cleanCount} clean ${confirmBrand.cleanCount === 1 ? "recap" : "recaps"} for ${confirmBrand.tenantName}?`
            }
            body={
              <p className="m-0">
                Only zero-flag clean recaps belonging to{" "}
                <strong>{confirmBrand.tenantName}</strong> will be approved and
                released per this brand&apos;s client notification rules.
                {confirmBrand.cleanCount > 50
                  ? ` Bulk approve runs in batches of 50; the remaining ${confirmBrand.cleanCount - 50} clean recap${confirmBrand.cleanCount - 50 === 1 ? "" : "s"} can be approved next.`
                  : ""}
                {confirmBrand.needsEyesCount > 0
                  ? ` ${confirmBrand.needsEyesCount} recap${confirmBrand.needsEyesCount === 1 ? "" : "s"} needing eyes will stay unapproved for manual QA.`
                  : ""}
              </p>
            }
            confirmLabel={
              confirmBrand.cleanCount > 50
                ? "Approve next 50"
                : `Approve clean (${confirmBrand.cleanCount})`
            }
            busy={approvingTenantId === confirmBrand.tenantId}
            onConfirm={() => executeBrandBulkApprove(confirmBrand)}
            onCancel={() => setConfirmBrand(null)}
          />
        </Suspense>
      ) : null}
    </section>
  );
};

/* ─────────────────── page ─────────────────── */

/**
 * Layout-less body of the Approvals page. Lets the client dashboard
 * embed the queue as a tab without nesting `<Layout>` twice (which
 * would render the sidebar/topbar in the dashboard content area).
 *
 * The default export below wraps this in `<Layout>` for the
 * standalone `/approvals` route.
 */
const ApprovalsQueueSkeleton: React.FC = () => (
  <div
    data-testid="admin-approvals-queue-skeleton"
    aria-busy="true"
    aria-label="Loading approvals"
    className="space-y-6"
  >
    <div className="spark-kpi-band">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-spark-hairline">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="px-4 py-3.5 bg-spark-surface space-y-2">
            <div className="skeleton-block h-2.5 w-20" />
            <div className="skeleton-block h-7 w-14" />
          </div>
        ))}
      </div>
    </div>
    <div className="spark-card px-4 py-3 flex items-center justify-between gap-3">
      <div className="skeleton-block h-5 w-64" />
      <div className="flex items-center gap-2">
        <div className="skeleton-block h-7 w-40 rounded-lg" />
        <div className="skeleton-block h-7 w-16 rounded-lg" />
      </div>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)] xl:grid-cols-[minmax(0,1.12fr)_minmax(420px,0.88fr)] gap-6 items-start">
      <div className="spark-card overflow-hidden divide-y divide-spark-border">
        {Array.from({ length: 5 }, (_, idx) => (
          <div key={idx} className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="skeleton-block h-4 w-[52%]" />
              <div className="skeleton-block h-3 w-[34%]" />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="skeleton-block h-7 w-16 rounded-lg" />
              <div className="skeleton-block h-7 w-16 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
      <div className="spark-card p-4 space-y-4">
        <div className="space-y-2 pb-3 border-b border-spark-border">
          <div className="skeleton-block h-3 w-24" />
          <div className="skeleton-block h-5 w-[64%]" />
        </div>
        <div className="skeleton-block w-full aspect-[16/10] rounded-xl" />
        <div className="space-y-2">
          <div className="skeleton-block h-3.5 w-[80%]" />
          <div className="skeleton-block h-3.5 w-[62%]" />
        </div>
      </div>
    </div>
  </div>
);

/**
 * Single composite GraphQL hydrator for Admin Approvals (`/approvals`) so
 * pending queue requests, decided requests, and (for staff only) the cross-brand
 * Ops Clean Recap Queue settle in 1 HTTP POST.
 */
const AdminApprovalsOverviewHydrator: React.FC<{
  tenantId: string | null | undefined;
  includeOpsCleanQueue: boolean;
  children: ReactNode;
}> = ({ tenantId, includeOpsCleanQueue, children }) => {
  const variables = useMemo(
    () =>
      ({
        first: 300,
        queueFilters: queueVariables(tenantId).filters ?? null,
        decidedFilters: decidedVariables(tenantId).filters ?? null,
        includeOpsCleanQueue,
        perTenantLimit: 50,
        maxTenants: 50,
      }) as AdminApprovalsOverviewQueryType["variables"],
    [tenantId, includeOpsCleanQueue],
  );

  useLazyLoadQuery<AdminApprovalsOverviewQueryType>(
    AdminApprovalsOverviewQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );

  return <>{children}</>;
};

export const ApprovalsBody: React.FC = () => {
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const [queueActions, setQueueActions] = useState<{
    copyBrief: () => Promise<void>;
    exportCsv: () => void;
    count: number;
  } | null>(null);

  const approvalsContent = (
    <>
      {isAdmin ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <OpsCleanQueueInner />
          </Suspense>
        </ErrorBoundary>
      ) : null}

      {/* Queue (stats live inside ApprovalsInner so they share the data fetch).
          ApprovalsErrorBoundary catches the case where ApprovalsInner's
          RequestsQuery throws — historically (until the public /approve/<token>
          flow shipped) clients clicking the email link landed here without
          admin tenant access, the query 403'd, and the whole page
          blank-screened. The boundary now renders a useful message
          instead and points them to the email reply path. */}
      {isAdmin ? (
        <div className="flex items-baseline justify-between gap-2 flex-wrap pt-1">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="display text-base font-bold m-0">
              Request Approvals
            </h2>
            <span
              className="text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Requests only — recap QA is in the queue above.
            </span>
          </div>
        </div>
      ) : null}

      <ApprovalsErrorBoundary>
        <Suspense fallback={<ApprovalsQueueSkeleton />}>
          <ApprovalsInner onRegisterActions={setQueueActions} />
        </Suspense>
      </ApprovalsErrorBoundary>
    </>
  );

  return (
    <div className="space-y-6 w-full max-w-[1600px] spark-fade-in spark-scale">
        <SparkHubTabs
          tabs={requestsHubTabsFor(torch)}
          ariaLabel="Requests sections"
        />
        <SparkPageHeader
          eyebrow="Pending approvals"
          title="Review & approve"
          infoTip="Approval routing: external requests email the mapped client with Approve/Decline links; internal submissions auto-approve with an admin FYI."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <LinkedSheetChip />
              {queueActions ? (
                <>
                  <button
                    type="button"
                    onClick={() => void queueActions.copyBrief()}
                    className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5 cursor-pointer bg-transparent text-spark-text border border-spark-border"
                    title="Copy the currently filtered approvals queue as a Slack-ready brief"
                  >
                    <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Copy Filtered Ops Brief ({queueActions.count})</span>
                  </button>
                  <button
                    type="button"
                    onClick={queueActions.exportCsv}
                    className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5 cursor-pointer bg-transparent text-spark-text border border-spark-border"
                    title="Export the currently filtered pending approvals to CSV"
                  >
                    <Download size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>
                </>
              ) : null}
            </div>
          }
        />

        <ErrorBoundary
          key={`${tenantId ?? ""}|${isAdmin ? "1" : "0"}`}
          fallback={approvalsContent}
        >
          <Suspense fallback={<ApprovalsQueueSkeleton />}>
            <AdminApprovalsOverviewHydrator
              tenantId={tenantId}
              includeOpsCleanQueue={isAdmin}
            >
              {approvalsContent}
            </AdminApprovalsOverviewHydrator>
          </Suspense>
        </ErrorBoundary>
    </div>
  );
};

// Standalone `/approvals` route — wraps the body in the admin shell.
// `AdminOnly` already gates this route in AppRoutes.tsx; the body
// itself is reusable from the client dashboard's Approvals tab where
// the outer Layout already exists.
export default function SparkApprovals() {
  return (
    <Layout>
      <ApprovalsBody />
    </Layout>
  );
}

/**
 * Last-line-of-defense boundary around ApprovalsInner. Relay's
 * `useLazyLoadQuery` throws on permission errors (e.g. a client user
 * landing here from an old `/approvals?request=...` email link without
 * admin tenant access). Without a boundary, that throw escapes Suspense
 * and the parent unmounts → blank screen. With it, the user sees a
 * friendly message instead and we log the underlying error to the
 * console for debugging.
 */
class ApprovalsErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[SparkApprovals] query threw:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="spark-card p-8 border-spark-orange/30">
        <p className="label-mini text-spark-orange">
          COULDN'T LOAD APPROVALS
        </p>
        <h2 className="display text-xl font-bold mt-2">
          We hit a snag opening this page.
        </h2>
        <p className="mt-2 text-sm text-spark-secondary">
          If you got here from an approval email, try clicking the button
          again — links sent after this fix lands open a no-login approval
          page directly. Otherwise, reach out to{" "}
          <a
            href="mailto:staffing@igniteproductions.co"
            className="text-spark-lime underline underline-offset-2"
          >
            staffing@igniteproductions.co
          </a>
          .
        </p>
        <p className="text-xs font-mono mt-4 text-spark-meta">
          {this.state.error.message?.slice(0, 200)}
        </p>
      </div>
    );
  }
}

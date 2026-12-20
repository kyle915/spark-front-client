import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { createPortal } from "react-dom";
import type { TrackerViewSnapshot } from "./TrackerSavedViews";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import { commitLocalUpdate, commitMutation, fetchQuery, type IEnvironment } from "relay-runtime";
import { Link, useNavigate, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { MasterTrackerOverviewQuery } from "@/api/queries/MasterTrackerOverviewQuery";
import type { MasterTrackerOverviewQuery as MasterTrackerOverviewQueryType } from "@api/queries/__generated__/MasterTrackerOverviewQuery.graphql";
import { TrackerListQuery } from "@/api/queries/TrackerListQuery";
import type { TrackerListQuery as TrackerListQueryType } from "@api/queries/__generated__/TrackerListQuery.graphql";
import { TrackerStatusCountsQuery } from "@/api/queries/TrackerStatusCountsQuery";
import type { TrackerStatusCountsQuery as TrackerStatusCountsQueryType } from "@api/queries/__generated__/TrackerStatusCountsQuery.graphql";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@api/queries/__generated__/RmmClientsQuery.graphql";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import useSparkRole from "@/hooks/useSparkRole";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import useLinkedSheetUrl from "@/hooks/useLinkedSheetUrl";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
  subscribeRequestApprovalChanged,
} from "./requestApprovalSync";
import { ActivationPlansQuery } from "@/api/queries/ActivationPlansQuery";
import type { ActivationPlansQuery as ActivationPlansQueryType } from "@api/queries/__generated__/ActivationPlansQuery.graphql";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkFilterBar from "@/shared/SparkFilterBar";
import SparkEmptyState from "@/shared/SparkEmptyState";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  Copy,
  FileText,
  MapPin,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  PanelRightOpen,
  Pencil,
  Store,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { trackerRowDestination } from "./trackerRowDestination";
import { prefetchRequestQuickPeekDetail } from "./requestQuickPeekPrefetch";
import { stepQuickPeekIndex, type QuickPeekItem } from "./quickPeekNav";
import CopyMicroButton from "@/shared/CopyMicroButton";
import { pickHourMinute } from "@/utils/venueTimezone";
import { TRACKER_EXPORT_CSV_EVENT } from "./trackerExportSignal";
import type { TrackerQuickEditPatch } from "./trackerQuickEditSubmit";
import {
  isEditableElement,
  resolveTrackerKeyAction,
  stepTrackerFocusIndex,
  type AnchorRectLike,
} from "./trackerKeyboardNav";
import "./masterTrackerNav.css";

function commitApproveRequest(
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
import { CountReel } from "@/motion/CountReel";
import { LeafTabs } from "@/motion/LeafTabs";
import {
  buildTrackerUrlParams,
  parseTrackerUrlParams,
  trackerDateRangeToServer,
  trackerExportMatching,
  DEFAULT_TRACKER_STATUS,
  trackerExportScope,
  trackerSortToServer,
  trackerStatusCount,
  trackerStatusToServer,
  trackerTerritoryKey,
  VALID_TRACKER_DATE_RANGES,
  type TrackerCustomRange,
  type TrackerDateRange,
} from "@/requests/masterTrackerFilters";
const InternalNotesPanel = lazy(() => import("./InternalNotesPanel"));
const BulkCloneModal = lazy(() => import("./BulkCloneModal"));
const InviteBAModal = lazy(() => import("./InviteBAModal"));
const PostToBoardModal = lazy(() => import("./PostToBoardModal"));
const DeleteRequestModal = lazy(() => import("./DeleteRequestModal"));
const CancelDemoDialog = lazy(() => import("./CancelDemoDialog"));
const loadRequestQuickPeekSheet = () => import("./RequestQuickPeekSheet");
const RequestQuickPeekSheet = lazy(loadRequestQuickPeekSheet);
const loadTrackerQuickEditPopover = () => import("./TrackerQuickEditPopover");
const TrackerQuickEditPopover = lazy(loadTrackerQuickEditPopover);
const TrackerBulkBar = lazy(() => import("./TrackerBulkBar"));
const TrackerPlanAttachBar = lazy(() => import("@/plans/TrackerPlanAttachBar"));
const TrackerSavedViews = lazy(() => import("./TrackerSavedViews"));
const DuplicateEventsButton = lazy(() => import("./DuplicateEventsButton"));
const loadTrackerFilterPopover = () => import("./TrackerFilterPopover");
const TrackerFilterPopover = lazy(loadTrackerFilterPopover);
const TrackerDeclineModal = lazy(() => import("./TrackerDeclineModal"));
const loadSparkOverlay = () => import("@/shared/SparkOverlay");
const SparkOverlay = lazy(loadSparkOverlay);
import {
  LAYER_PRIORITY,
  useDismissableLayer,
  useEscapeClose,
} from "@/hooks/useEscapeClose";
import ProgramSwitch from "@/field/ProgramSwitch";
import { isTorchTenant } from "@/field/torch";
import { isRecapDue } from "../lib/recapDue";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  computeTrackerSliceSummary,
  formatTrackerDispatchBrief,
  formatTrackerFilterContextLabel,
  VALID_TRACKER_RECAP_FILTERS,
  type TrackerRecapFilter,
} from "./trackerDispatchBrief";

/**
 * Spark v2 — Master Tracker
 *
 * Wireframe: spark-demo/index.html lines 912-984 + 3861-3878.
 *
 *   ALL EVENTS · ONE TABLE
 *   Master tracker.            [⤴ Bulk upload] [↗ Export CSV] [+ Log event]
 *   Every event, every status, every recap link.
 *
 *   [STATUS] All·N | Pending·N | Queue·N | Approved·N | Scheduled·N | Done·N    [Search…]
 *
 *   [SCHEDULED] [CONSUMERS] [FIRST-TIME] [PRODUCTS PURCHASED]
 *
 *   | DATE | REQUESTED | STATUS | MARKET | VENUE | TYPE | CONSUMERS | 1ST-TIME | RECAP |
 *   ...
 *
 * DATE is the venue calendar day. REQUESTED is Request.startTime–endTime
 * (the demo/event window the client asked for) — not BA shift clock times.
 */

// The STAFFING select carries two kinds of value: the request's own
// scheduling status, and whether its event has an ambassador on it.
const STAFFING_UNSTAFFED = "__unstaffed";
const STAFFING_STAFFED = "__staffed";
const isSchedulingStatus = (v: string) => v !== "all" && !v.startsWith("__");
const staffingFlag = (v: string): boolean | null =>
  v === STAFFING_UNSTAFFED ? true : v === STAFFING_STAFFED ? false : null;

const STATUS_DOT_COLOR: Record<string, string> = {
  done: "var(--spark-ok-ink)",
  scheduled: "var(--spark-sky)",
  approved: "var(--spark-purple)",
  queue: "var(--spark-amber)",
  pending: "var(--spark-orange)",
  declined: "var(--spark-text-meta)",
};

const STATUS_LABEL: Record<string, string> = {
  done: "Done",
  scheduled: "Scheduled",
  approved: "Approved",
  queue: "Queue for Ignite",
  pending: "Pending",
  declined: "Declined",
};

const QUIET_OK_BADGE_STYLE: React.CSSProperties = {
  display: "inline-flex",
  color: "var(--spark-ok-ink)",
  background: "var(--spark-ok-bg)",
  borderColor: "var(--spark-ok-border)",
};

const QUIET_NEUTRAL_BADGE_STYLE: React.CSSProperties = {
  display: "inline-flex",
  color: "var(--spark-text-secondary)",
  background: "transparent",
  borderColor: "var(--spark-border)",
};

function TrackerStatusBadge({
  slug,
  label,
}: {
  slug: string;
  label: string;
}) {
  const isException = slug === "pending";
  const dotColor = STATUS_DOT_COLOR[slug] ?? "var(--spark-text-meta)";
  return (
    <span
      className={isException ? "chip chip-orange chip-sm" : "chip chip-muted chip-sm"}
      style={isException ? { display: "inline-flex" } : QUIET_NEUTRAL_BADGE_STYLE}
    >
      <span
        aria-hidden="true"
        className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
        style={{ background: dotColor }}
      />
      <span>{label}</span>
    </span>
  );
}

// Friendly export labels for the two-value schedulingStatus metadata.
const SCHEDULING_LABEL: Record<string, string> = {
  already_scheduled: "Already scheduled with the account",
  needs_scheduling: "Needs scheduling by Ignite",
};

// "Active" = anything not yet completed. Default landing for admins.
// Status slugs sent server-side via masterTrackerFilters.ts.

const STATUS_FILTERS: { key: string; label: string; dotColor?: string }[] = [
  { key: "active", label: "Active" },
  { key: "pending", label: "Pending", dotColor: "var(--spark-orange)" },
  { key: "queue", label: "Queue", dotColor: "var(--spark-amber)" },
  { key: "approved", label: "Approved", dotColor: "var(--spark-purple)" },
  { key: "scheduled", label: "Scheduled", dotColor: "var(--spark-sky)" },
  { key: "done", label: "Done", dotColor: "var(--spark-ok-ink)" },
  { key: "all", label: "All" },
];

type RecapStatus = "submitted" | "due" | "none";

type TrackerHeaderSortMode =
  | "date-desc"
  | "date-asc"
  | "venue"
  | "venue-desc"
  | "status"
  | "status-desc";

function toServerSortMode(
  mode: TrackerHeaderSortMode,
): "date-desc" | "date-asc" | "venue" | "status" {
  if (mode === "venue-desc") return "venue";
  if (mode === "status-desc") return "status";
  return mode;
}

type PlanOption = {
  id: string;
  uuid: string;
  name: string;
  requestCount: number;
};

type Row = {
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

const parseCalendarDate = (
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

const pickIsoDate = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : raw.trim() || null;
};

const fmtDateLabel = (raw: string | null | undefined) => {
  if (!raw) return "—";
  const d = parseCalendarDate(raw);
  if (!d) return raw;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const fmtTimeRange = (
  start: string | null | undefined,
  end: string | null | undefined,
) => {
  // Backend returns a full naive ISO ("2026-05-30T14:30:00") in the
  // venue's local timezone. The previous version of this helper did
  // `raw.split(":")` expecting bare "14:30", which on a full ISO put
  // the whole "2026-05-30T14" into the hours slot — parseInt happily
  // returned 2026, and every row in the tracker ended up rendering as
  // "10:30p" (10 = (2026+11)%12+1). Extract HH:MM by regex instead so
  // the same call works whether the backend sends time-only or a full
  // datetime.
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

/* ─────────────────────────── TABLE ────────────────────────────── */

type Mentionable = { id: string; name: string; email: string };

// Fallback roster used only when the live admin lookup hasn't loaded
// yet or returns nothing. Real admins come from the UsersQuery below.
const ADMIN_ROSTER_FALLBACK: Mentionable[] = [
  { id: "kyle", name: "Kyle Christiansen", email: "kyle@igniteproductions.co" },
];

const RMM_ROSTER_PAGE_SIZE = 100;

const adminsFromUsersPage = (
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

const AdminMentionablesLoader: React.FC<{
  tenantId: string;
  onLoaded: (admins: Mentionable[]) => void;
}> = ({ tenantId, onLoaded }) => {
  const environment = useRelayEnvironment();
  // Server role=SPARK + page size 100 (People pattern) — no silent first:500.
  const data = useLazyLoadQuery<UsersQueryType>(
    UsersQuery,
    {
      filters: tenantId ? { tenantId, role: "SPARK" } : null,
      first: RMM_ROSTER_PAGE_SIZE,
    },
    { fetchPolicy: "store-or-network" },
  );
  const [extra, setExtra] = useState<Mentionable[]>([]);
  const fetchedKey = useRef<string>("");

  useEffect(() => {
    let cancelled = false;
    const page1 = adminsFromUsersPage(data);
    setExtra([]);
    onLoaded(page1);

    const walk = async () => {
      let cursor =
        typeof data?.users?.pageInfo?.endCursor === "string"
          ? data.users.pageInfo.endCursor
          : null;
      let hasNext = Boolean(data?.users?.pageInfo?.hasNextPage) && Boolean(cursor);
      const key = `${tenantId}|${cursor ?? ""}|${page1.length}`;
      if (fetchedKey.current === key) return;
      fetchedKey.current = key;
      const collected: Mentionable[] = [];
      while (hasNext && cursor && !cancelled) {
        const next = await fetchQuery<UsersQueryType>(
          environment,
          UsersQuery,
          {
            filters: { tenantId, role: "SPARK" },
            first: RMM_ROSTER_PAGE_SIZE,
            after: cursor,
          },
          { fetchPolicy: "network-only" },
        ).toPromise();
        collected.push(...adminsFromUsersPage(next));
        cursor =
          typeof next?.users?.pageInfo?.endCursor === "string"
            ? next.users.pageInfo.endCursor
            : null;
        hasNext = Boolean(next?.users?.pageInfo?.hasNextPage) && Boolean(cursor);
        if (!cancelled && collected.length > 0) {
          setExtra([...collected]);
        }
      }
    };
    void walk().catch(() => {
      /* keep page-1 admins on cursor failure */
    });
    return () => {
      cancelled = true;
    };
  }, [data, environment, onLoaded, tenantId]);

  useEffect(() => {
    onLoaded([...adminsFromUsersPage(data), ...extra]);
  }, [data, extra, onLoaded]);

  return null;
};

const fmtGroupHeading = (raw: string): string => {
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

type TrackerGroupBy = "none" | "date" | "rmm";

const UNASSIGNED_RMM_LABEL = "Unassigned RMM";

const rmmGroupKey = (r: Row): string => r.rmmId ?? "";
const rmmGroupHeading = (r: Row): string =>
  r.rmmLabel.trim() || UNASSIGNED_RMM_LABEL;

export interface TrackerRowOverflowMenuProps {
  row: Pick<Row, "uuid" | "id" | "venue" | "address" | "eventId" | "statusSlug">;
  reqCode?: string;
  anchorRect: AnchorRectLike;
  anchorEl: HTMLElement | null;
  isClient: boolean;
  isExpanded: boolean;
  onClose: () => void;
  onQuickEdit: () => void;
  onPeek: () => void;
  onOpen: () => void;
  onOpenStore?: () => void;
  onApprove?: () => void;
  onDecline?: () => void;
  onCopyCode?: () => void;
  onCopyAddress?: () => void;
  onToggleNotes: () => void;
  onReport: () => void;
  onClone?: () => void;
  onAssignBa?: () => void;
  onPostBoard?: () => void;
  onDelete?: () => void;
}

export const TrackerRowOverflowMenu: React.FC<TrackerRowOverflowMenuProps> = ({
  row,
  reqCode,
  anchorRect,
  anchorEl,
  isClient,
  isExpanded,
  onClose,
  onQuickEdit,
  onPeek,
  onOpen,
  onOpenStore,
  onApprove,
  onDecline,
  onCopyCode,
  onCopyAddress,
  onToggleNotes,
  onReport,
  onClone,
  onAssignBa,
  onPostBoard,
  onDelete,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [liveRect, setLiveRect] = useState<AnchorRectLike>(anchorRect);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  useEffect(() => {
    setLiveRect(anchorRect);
  }, [anchorRect]);

  useLayoutEffect(() => {
    const h = menuRef.current?.offsetHeight;
    if (h && h > 0) setMeasuredHeight(h);
  }, [isClient, row.uuid, onApprove, onDecline, onOpenStore, onCopyAddress]);

  useDismissableLayer(true, onClose, menuRef, {
    priority: LAYER_PRIORITY.MENU,
    ignoreElements: anchorEl ? [anchorEl] : undefined,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    let rafId: number | null = null;
    const syncPositionOrClose = () => {
      if (rafId != null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (!anchorEl || !anchorEl.isConnected) {
          onClose();
          return;
        }
        const next = anchorEl.getBoundingClientRect();
        if (
          next.bottom < 48 ||
          next.top > window.innerHeight - 16 ||
          next.right < 16 ||
          next.left > window.innerWidth - 16
        ) {
          onClose();
          return;
        }
        setLiveRect(next);
      });
    };
    const scroller =
      anchorEl?.closest<HTMLElement>(".spark-main-scroll") ??
      document.querySelector<HTMLElement>(".spark-main-scroll");
    const onContainerScroll = () => onClose();
    scroller?.addEventListener("scroll", onContainerScroll, { passive: true });
    window.addEventListener("resize", syncPositionOrClose, { passive: true });
    return () => {
      if (rafId != null) window.cancelAnimationFrame(rafId);
      scroller?.removeEventListener("scroll", onContainerScroll);
      window.removeEventListener("resize", syncPositionOrClose);
    };
  }, [anchorEl, onClose]);

  const menuWidth = 216;
  const fallbackHeight = isClient ? 220 : 380;
  const menuHeight = measuredHeight ?? fallbackHeight;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const left = Math.max(12, Math.min(liveRect.right - menuWidth, vw - menuWidth - 12));
  const openUpward =
    liveRect.bottom + menuHeight + 12 > vh && liveRect.top > menuHeight + 12;
  const top = openUpward
    ? Math.max(12, liveRect.top - menuHeight - 6)
    : Math.max(12, Math.min(vh - menuHeight - 12, liveRect.bottom + 6));

  const menuNode = (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${row.venue}`}
      className="spark-row-overflow-menu fixed z-[90]"
      style={{ top, left, width: menuWidth }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!isClient ? (
        <button
          type="button"
          role="menuitem"
          aria-label="Quick edit"
          className="spark-row-overflow-item"
          onClick={() => {
            onClose();
            onQuickEdit();
          }}
        >
          <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>Quick edit</span>
        </button>
      ) : null}
      <button
        type="button"
        role="menuitem"
        className="spark-row-overflow-item"
        onClick={() => {
          onClose();
          onPeek();
        }}
      >
        <PanelRightOpen size={13} strokeWidth={1.75} aria-hidden="true" />
        <span>Peek</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="spark-row-overflow-item"
        onClick={() => {
          onClose();
          onOpen();
        }}
      >
        <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
        <span>Open</span>
      </button>
      {onOpenStore ? (
        <button
          type="button"
          role="menuitem"
          className="spark-row-overflow-item"
          onClick={() => {
            onClose();
            onOpenStore();
          }}
        >
          <Store size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>Store profile</span>
        </button>
      ) : null}
      {onApprove ? (
        <button
          type="button"
          role="menuitem"
          className="spark-row-overflow-item"
          onClick={() => {
            onClose();
            onApprove();
          }}
        >
          <Check size={13} strokeWidth={2} aria-hidden="true" />
          <span>Approve request</span>
        </button>
      ) : null}
      {onDecline ? (
        <button
          type="button"
          role="menuitem"
          className="spark-row-overflow-item spark-row-overflow-item--danger"
          onClick={() => {
            onClose();
            onDecline();
          }}
        >
          <X size={13} strokeWidth={2} aria-hidden="true" />
          <span>Decline request</span>
        </button>
      ) : null}
      {onCopyCode || onCopyAddress ? (
        <>
          <div className="spark-row-overflow-divider" role="separator" />
          {onCopyCode ? (
            <button
              type="button"
              role="menuitem"
              className="spark-row-overflow-item"
              onClick={() => {
                onClose();
                onCopyCode();
              }}
            >
              <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>{reqCode ? `Copy ${reqCode}` : "Copy request code"}</span>
            </button>
          ) : null}
          {onCopyAddress ? (
            <button
              type="button"
              role="menuitem"
              className="spark-row-overflow-item"
              onClick={() => {
                onClose();
                onCopyAddress();
              }}
            >
              <MapPin size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Copy address</span>
            </button>
          ) : null}
        </>
      ) : null}
      {!isClient ? (
        <>
          <div className="spark-row-overflow-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="spark-row-overflow-item"
            onClick={() => {
              onClose();
              onToggleNotes();
            }}
          >
            <MessageSquare size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>{isExpanded ? "Close notes" : "Notes"}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="spark-row-overflow-item"
            onClick={() => {
              onClose();
              onReport();
            }}
          >
            <FileText size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Report</span>
          </button>
          {onClone ? (
            <button
              type="button"
              role="menuitem"
              className="spark-row-overflow-item"
              onClick={() => {
                onClose();
                onClone();
              }}
            >
              <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Clone</span>
            </button>
          ) : null}
          {onAssignBa && row.eventId ? (
            <button
              type="button"
              role="menuitem"
              className="spark-row-overflow-item"
              onClick={() => {
                onClose();
                onAssignBa();
              }}
            >
              <UserPlus size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Assign BA</span>
            </button>
          ) : null}
          {onPostBoard && row.eventId ? (
            <button
              type="button"
              role="menuitem"
              className="spark-row-overflow-item"
              onClick={() => {
                onClose();
                onPostBoard();
              }}
            >
              <Megaphone size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Post to board</span>
            </button>
          ) : null}
          {onDelete ? (
            <>
              <div className="spark-row-overflow-divider" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="spark-row-overflow-item is-danger"
                onClick={() => {
                  onClose();
                  onDelete();
                }}
              >
                <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Delete</span>
              </button>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(menuNode, document.body);
  }
  return menuNode;
};

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

const TrackerTableSkeleton: React.FC<{ selectionEnabled?: boolean }> = ({
  selectionEnabled = false,
}) => (
  <div
    className="spark-card spark-tracker-shell overflow-hidden"
    aria-busy="true"
    aria-label="Loading schedule"
    data-testid="tracker-table-skeleton"
  >
    <div className="md:hidden divide-y" style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}>
      {SKELETON_ROWS.slice(0, 6).map((idx) => (
        <div key={idx} className="px-3 py-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="spark-skeleton h-3.5 w-28 rounded" />
            <div className="spark-skeleton h-5 w-20 rounded-full" />
          </div>
          <div className="spark-skeleton h-4 w-52 rounded" />
          <div className="spark-skeleton h-3 w-40 rounded" />
        </div>
      ))}
    </div>
    <div className="hidden md:block overflow-auto max-h-[75vh] spark-table-scroll">
      <table
        className="table table-sm table-pin-rows spark-tracker-table w-full"
        style={{ minWidth: 860 }}
      >
        <thead className="spark-sticky-thead">
          <tr className="text-left mono">
            {selectionEnabled ? (
              <th className="w-10 spark-table-sticky-select" aria-label="Select" />
            ) : null}
            <th
              className={
                selectionEnabled
                  ? "spark-table-sticky-date spark-table-sticky-date--with-select"
                  : "spark-table-sticky-date"
              }
            >
              When
            </th>
            <th className="spark-table-sticky-bg">Venue</th>
            <th className="spark-table-sticky-bg">Status</th>
            <th className="spark-table-sticky-bg">Recap</th>
            <th className="spark-table-sticky-actions" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {SKELETON_ROWS.map((idx) => (
            <tr key={idx} className={idx % 2 === 1 ? "spark-zebra" : undefined}>
              {selectionEnabled ? (
                <td className="align-top spark-table-sticky-select">
                  <div className="spark-skeleton h-4 w-4 rounded" />
                </td>
              ) : null}
              <td
                className={`align-top whitespace-nowrap ${
                  selectionEnabled
                    ? "spark-table-sticky-date spark-table-sticky-date--with-select"
                    : "spark-table-sticky-date"
                }`}
              >
                <div className="spark-skeleton h-3.5 w-24 rounded" />
                <div className="spark-skeleton h-3 w-16 rounded mt-1.5" />
              </td>
              <td>
                <div className="flex items-center gap-2">
                  <div className="spark-skeleton h-4 w-48 rounded" />
                  <div className="spark-skeleton h-4 w-20 rounded" />
                </div>
                <div className="spark-skeleton h-3 w-64 rounded mt-1.5" />
              </td>
              <td className="align-top">
                <div className="spark-skeleton h-5 w-20 rounded-full" />
                <div className="spark-skeleton h-3 w-28 rounded mt-1.5" />
              </td>
              <td className="whitespace-nowrap">
                <div className="spark-skeleton h-5 w-16 rounded-full" />
              </td>
              <td className="align-top whitespace-nowrap spark-table-sticky-actions">
                <div className="spark-skeleton h-7 w-7 rounded-md ml-auto" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const TrackerTable: React.FC<{
  rows: Row[];
  mentionables: Mentionable[];
  groupBy: TrackerGroupBy;
  sortMode: TrackerHeaderSortMode;
  onSortColumn?: (col: "when" | "venue" | "status") => void;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAllVisible?: () => void;
  selectionEnabled?: boolean;
  blockingOverlayOpen?: boolean;
  kbdHintsOpen?: boolean;
  hasActiveFilters?: boolean;
  onRowPatched?: (uuid: string, patch: TrackerQuickEditPatch) => void;
  onClone?: (row: Row) => void;
  onAssignBa?: (row: Row) => void;
  onPostBoard?: (row: Row) => void;
  onDelete?: (row: Row) => void;
  onNotesOpened?: () => void;
}> = ({
  rows,
  mentionables,
  groupBy,
  sortMode,
  onSortColumn,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllVisible,
  selectionEnabled,
  blockingOverlayOpen = false,
  kbdHintsOpen = false,
  hasActiveFilters = false,
  onRowPatched,
  onClone,
  onAssignBa,
  onPostBoard,
  onDelete,
  onNotesOpened,
}) => {
  const navigate = useNavigate();
  const { isClient } = useSparkRole();
  const { tenantId } = useAuthStore();
  const environment = useRelayEnvironment();
  const [commitDecline] = useMutation<DeclineRequestMutationType>(DeclineRequestMutation);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [declinedIds, setDeclinedIds] = useState<Set<string>>(new Set());
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<{
    row: Row;
    reason: string;
  } | null>(null);
  const [peekUuid, setPeekUuid] = useState<string | null>(null);
  const [peekMounted, setPeekMounted] = useState(false);
  useEffect(() => {
    if (peekUuid) setPeekMounted(true);
  }, [peekUuid]);
  const [focusedUuid, setFocusedUuid] = useState<string | null>(null);
  const [quickEdit, setQuickEdit] = useState<{
    row: Row;
    anchorRect: AnchorRectLike;
    anchorEl: HTMLElement | null;
  } | null>(null);
  const [rowMenu, setRowMenu] = useState<{
    row: Row;
    anchorRect: AnchorRectLike;
    anchorEl: HTMLElement | null;
  } | null>(null);
  useEffect(() => {
    if (!rowMenu) return;
    void loadTrackerQuickEditPopover().catch(() => {});
    void loadRequestQuickPeekSheet().catch(() => {});
  }, [rowMenu]);
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const scrollFocusIntoViewRef = useRef(false);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const closeRowMenu = useCallback(() => setRowMenu(null), []);
  const colCount = selectionEnabled ? 6 : 5;
  const allVisibleSelected =
    rows.length > 0 && rows.every((r) => Boolean(selectedIds?.has(r.id)));
  const someVisibleSelected =
    !allVisibleSelected && rows.some((r) => Boolean(selectedIds?.has(r.id)));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  // Inline request approval from the Tracker (clients + admins). Backend
  // `approveRequest` enforces tenant membership + blocks BAs (same as the
  // emailed link), so it's safe for clients. Uses typed Relay mutation so
  // the normalized store stays consistent across views.
  const approveRow = async (row: Row) => {
    setApprovingId(row.uuid);
    try {
      const outcome = await commitApproveRequest(environment, row.id);
      if (outcome.success) {
        setApprovedIds((prev) => new Set(prev).add(row.uuid));
        commitLocalUpdate(environment, (store) =>
          applyRequestDecisionToStore(store, [row.id], "approved"),
        );
        notifyRequestApprovalChanged({
          ids: [row.id],
          uuids: row.uuid ? [row.uuid] : [],
          decision: "approved",
          source: "tracker-inline",
        });
        void refreshSidebarCounts(environment, tenantId);
      } else {
        useAlertStore
          .getState()
          .showAlert(
            outcome.message || "Couldn't approve — please try again.",
            "error",
          );
      }
    } finally {
      setApprovingId(null);
    }
  };

  const submitDeclineRow = (row: Row, rawReason: string) => {
    const declineReason = rawReason.trim() || "Declined from My requests";
    setDecliningId(row.uuid);
    commitDecline({
      variables: { input: { id: row.id, declineReason } },
      onCompleted: (response, errors) => {
        setDecliningId(null);
        const payload = response?.declineRequest;
        if (!errors?.length && payload?.success) {
          setDeclinedIds((prev) => new Set(prev).add(row.uuid));
          setDeclineTarget(null);
          commitLocalUpdate(environment, (store) =>
            applyRequestDecisionToStore(store, [row.id], "declined", {
              declineReason,
            }),
          );
          notifyRequestApprovalChanged({
            ids: [row.id],
            uuids: row.uuid ? [row.uuid] : [],
            decision: "declined",
            source: "tracker-inline",
          });
          void refreshSidebarCounts(environment, tenantId);
          useAlertStore
            .getState()
            .showAlert(`Declined ${row.venue || "request"}.`, "success");
        } else {
          useAlertStore
            .getState()
            .showAlert(
              errors?.[0]?.message ||
                payload?.message ||
                "Couldn't decline — please try again.",
              "error",
            );
        }
      },
      onError: () => {
        setDecliningId(null);
        useAlertStore
          .getState()
          .showAlert("Couldn't decline — please try again.", "error");
      },
    });
  };
  // Progressive row rendering — large tenants can hit 1,000+ tracker rows
  // and mounting them all at once janks the tab for seconds. Render the
  // first viewport-plus chunk immediately, then grow during idle frames
  // until everything is in the DOM. Filter/sort changes swap the `rows`
  // array identity, which resets the window. Everything BELOW the table
  // (counts, export) still reads the full `rows`.
  // DOM window — mount only the first N filtered rows; grow on scroll.
  const TRACKER_DOM_WINDOW = 120;
  const [visibleCount, setVisibleCount] = useState(TRACKER_DOM_WINDOW);
  useEffect(() => {
    setVisibleCount(120);
  }, [rows]);
  useEffect(() => {
    if (visibleCount >= rows.length) return;
    const grow = () => setVisibleCount((c) => Math.min(rows.length, c + 240));
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(grow, { timeout: 200 });
      return () => window.cancelIdleCallback(id);
    } else {
      const id = setTimeout(grow, 40);
      return () => clearTimeout(id);
    }
  }, [visibleCount, rows]);
  const visibleRows = rows.slice(0, visibleCount);
  const focusedIndex = useMemo(
    () => (focusedUuid ? rows.findIndex((r) => r.uuid === focusedUuid) : -1),
    [focusedUuid, rows],
  );

  useEffect(() => {
    if (focusedUuid && !rows.some((r) => r.uuid === focusedUuid)) {
      setFocusedUuid(null);
    }
  }, [focusedUuid, rows]);

  useEffect(() => {
    if (!focusedUuid || !scrollFocusIntoViewRef.current) return;
    scrollFocusIntoViewRef.current = false;
    const rowEl = rowRefs.current.get(focusedUuid);
    if (rowEl && typeof rowEl.scrollIntoView === "function") {
      rowEl.scrollIntoView({ block: "nearest" });
    }
  }, [focusedUuid]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = resolveTrackerKeyAction(e, {
        selectionEnabled: Boolean(selectionEnabled && onToggleSelect),
        blockingOverlayOpen: Boolean(
          blockingOverlayOpen ||
            peekUuid != null ||
            quickEdit != null ||
            rowMenu != null ||
            declineTarget != null,
        ),
        rowCount: rows.length,
      });
      if (!action) return;

      if (action === "next" || action === "prev") {
        const nextIdx = stepTrackerFocusIndex(
          focusedIndex,
          rows.length,
          action === "next" ? 1 : -1,
        );
        if (nextIdx < 0 || !rows[nextIdx]) return;
        e.preventDefault();
        if (nextIdx >= visibleCount) {
          setVisibleCount((c) => Math.max(c, nextIdx + 24));
        }
        scrollFocusIntoViewRef.current = true;
        setFocusedUuid(rows[nextIdx].uuid);
        void loadRequestQuickPeekSheet().catch(() => {});
        return;
      }

      const activeRow = focusedIndex >= 0 ? rows[focusedIndex] : null;
      if (!activeRow) return;

      if (action === "peek") {
        e.preventDefault();
        onNotesOpened?.();
        setPeekUuid(activeRow.uuid);
      } else if (action === "toggle_select" && onToggleSelect) {
        e.preventDefault();
        onToggleSelect(activeRow.id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    blockingOverlayOpen,
    declineTarget,
    focusedIndex,
    onNotesOpened,
    onToggleSelect,
    peekUuid,
    quickEdit,
    rowMenu,
    rows,
    selectionEnabled,
    visibleCount,
  ]);

  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const openRow = (r: Row) => {
    navigate(trackerRowDestination(r), { state: { from: "/requests/list" } });
  };
  const hoverPrefetchTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (hoverPrefetchTimerRef.current != null) {
        window.clearTimeout(hoverPrefetchTimerRef.current);
      }
    };
  }, []);

  const buildPeekItemForRow = useCallback(
    (targetRow: Row | null | undefined): QuickPeekItem | null => {
      if (!targetRow) return null;
      const slug = targetRow.statusSlug.toLowerCase();
      const staffingSummary =
        targetRow.assignedBa > 0
          ? targetRow.confirmedBa >= targetRow.assignedBa
            ? `${targetRow.assignedBa} BA confirmed`
            : `${targetRow.confirmedBa}/${targetRow.assignedBa} BA confirmed`
          : slug === "scheduled" || slug === "approved"
            ? "No BA assigned yet"
            : null;
      const recapSummary =
        targetRow.recapStatus === "submitted"
          ? `${targetRow.recapCount} recap${targetRow.recapCount === 1 ? "" : "s"}`
          : targetRow.recapStatus === "due"
            ? "Recap due"
            : null;
      const canEdit =
        !isClient &&
        (slug === "pending" ||
          slug === "queue" ||
          slug === "approved" ||
          slug === "scheduled");
      return {
        uuid: targetRow.uuid,
        id: targetRow.id,
        reqLabel: `REQ-${reqCodeOf(targetRow.id)}`,
        venue: targetRow.venue,
        market: targetRow.market,
        address: targetRow.address || targetRow.eventAddress,
        dateLabel: targetRow.dateLabel,
        timeLabel: targetRow.timeLabel || null,
        statusLabel: declinedIds.has(targetRow.uuid)
          ? "Declined"
          : (STATUS_LABEL[slug] ?? targetRow.statusSlug),
        statusSlug: declinedIds.has(targetRow.uuid) ? "declined" : slug,
        type: targetRow.type,
        skus: targetRow.skus,
        requester: targetRow.rmmLabel || null,
        staffingSummary,
        recapSummary,
        statusNote: targetRow.planName
          ? `Activation plan: ${targetRow.planName}`
          : null,
        schedulingStatusLabel: targetRow.schedulingStatus
          ? (SCHEDULING_LABEL[targetRow.schedulingStatus] ?? null)
          : null,
        eventId: targetRow.eventId,
        eventUuid: targetRow.eventUuid,
        recapEventUuid: targetRow.recapEventUuid,
        recapCount: targetRow.recapCount,
        assignedBaCount: targetRow.assignedBa,
        confirmedBaCount: targetRow.confirmedBa,
        openShiftsOpen: targetRow.openShiftsOpen,
        reportHref: !isClient ? `/report-view/${targetRow.uuid}` : null,
        fullHref: trackerRowDestination(targetRow),
        editHref: canEdit ? `/request/edit/${targetRow.uuid}` : null,
        canApprove:
          (slug === "pending" || slug === "queue") &&
          !declinedIds.has(targetRow.uuid),
        isApprovedOptimistic: approvedIds.has(targetRow.uuid),
      };
    },
    [isClient, approvedIds, declinedIds],
  );

  const peekIndex = useMemo(
    () => (peekUuid ? rows.findIndex((r) => r.uuid === peekUuid) : -1),
    [peekUuid, rows],
  );
  const peekRow = peekIndex >= 0 ? rows[peekIndex] : null;
  const nextPeekRow =
    peekIndex >= 0 && peekIndex < rows.length - 1 ? rows[peekIndex + 1] : null;
  const peekItem = useMemo<QuickPeekItem | null>(
    () => buildPeekItemForRow(peekRow),
    [buildPeekItemForRow, peekRow],
  );
  const nextPeekItem = useMemo<QuickPeekItem | null>(
    () => buildPeekItemForRow(nextPeekRow),
    [buildPeekItemForRow, nextPeekRow],
  );

  return (
    <div className="spark-card spark-tracker-shell overflow-hidden">
      <div className="md:hidden">
        {rows.length === 0 ? (
          <SparkEmptyState
            illustration="calendar"
            className="border-0 rounded-none"
            title={hasActiveFilters ? "No events match" : "No scheduled requests yet"}
            body={
              hasActiveFilters
                ? "Try clearing status, when, or market filters."
                : "No scheduled requests yet in this workspace. Walk-ups live under Walk-ups."
            }
            action={
              !hasActiveFilters ? (
                <Link to="/walkups" className="spark-btn-ghost !px-3.5 !py-1.5 !text-xs font-semibold no-underline">
                  Open Walk-ups
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y" style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}>
            {visibleRows.map((r, rowIdx) => {
              const slug = r.statusSlug.toLowerCase();
              const label = STATUS_LABEL[slug] ?? r.statusSlug;
              const prev = rowIdx > 0 ? visibleRows[rowIdx - 1] : null;
              const thisDate = r.date.slice(0, 10);
              const showDateHeader =
                groupBy === "date" && thisDate !== (prev?.date.slice(0, 10) ?? "");
              const showRmmHeader =
                groupBy === "rmm" &&
                rmmGroupKey(r) !== (prev ? rmmGroupKey(prev) : null);
              const groupHeading = showDateHeader
                ? fmtGroupHeading(thisDate)
                : showRmmHeader
                  ? rmmGroupHeading(r)
                  : null;
              return (
                <li key={r.uuid}>
                  {groupHeading ? (
                    <div
                      className="px-3 py-1.5 mono spark-tracker-group"
                    >
                      {groupHeading}
                    </div>
                  ) : null}
                  <div className="px-3 py-2.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      {selectionEnabled && onToggleSelect ? (
                        <input
                          type="checkbox"
                          checked={selectedIds?.has(r.id) ?? false}
                          onChange={() => onToggleSelect(r.id)}
                          aria-label={`Select ${r.venue}`}
                          className="mt-1 h-4 w-4 rounded border border-spark-border accent-[var(--spark-lime)] cursor-pointer shrink-0"
                        />
                      ) : null}
                      <button
                        type="button"
                        className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => {
                          onNotesOpened?.();
                          setFocusedUuid(r.uuid);
                          setPeekUuid(r.uuid);
                        }}
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="text-sm" style={{ color: "var(--spark-text)" }}>
                            {r.dateLabel}
                            {r.timeLabel ? (
                              <span
                                className="mono block text-xs mt-0.5 tracking-[0.08em] tab-num"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {r.timeLabel}
                              </span>
                            ) : null}
                          </span>
                          <TrackerStatusBadge slug={slug} label={label} />
                        </span>
                        <span className="block text-sm font-semibold mt-1 truncate">
                          {r.venue}
                        </span>
                        <span
                          className="block text-xs mt-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.market}
                          {r.assignedBa > 0
                            ? ` · ${r.assignedBa} BA${r.assignedBa === 1 ? "" : "s"}`
                            : " · No BA"}
                          {r.type && r.type !== "—" ? ` · ${r.type}` : ""}
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openRow(r)}
                          className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
                        >
                          <span>Open</span>
                          <ArrowUpRight size={12} strokeWidth={1.85} aria-hidden="true" />
                        </button>
                        {r.venue && r.venue !== "—" ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openStoreSheet({
                                requestId: r.id,
                                storeName: r.venue,
                                address: r.address,
                                fallbackTitle: r.venue,
                              });
                            }}
                            className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
                          >
                            <Store size={12} strokeWidth={1.85} aria-hidden="true" />
                            <span>Store</span>
                          </button>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(slug === "pending" || slug === "queue") &&
                        !approvedIds.has(r.uuid) &&
                        !declinedIds.has(r.uuid) ? (
                          <>
                            <button
                              type="button"
                              className="spark-row-overflow-btn"
                              disabled={
                                approvingId === r.uuid || decliningId === r.uuid
                              }
                              aria-label={`Approve ${r.venue}`}
                              title="Approve request"
                              style={{
                                color: "var(--spark-ok-ink)",
                                borderColor: "rgba(var(--spark-ok-rgb), 0.4)",
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                void approveRow(r);
                              }}
                            >
                              <Check
                                size={14}
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              className="spark-row-overflow-btn"
                              disabled={
                                approvingId === r.uuid || decliningId === r.uuid
                              }
                              aria-label={`Decline ${r.venue}`}
                              title="Decline request"
                              style={{
                                color: "var(--spark-flag-ink)",
                                borderColor: "rgba(210, 72, 27, 0.35)",
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeclineTarget({ row: r, reason: "" });
                              }}
                            >
                              <X size={14} strokeWidth={2} aria-hidden="true" />
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="spark-row-overflow-btn"
                          aria-label={`More actions for ${r.venue}`}
                          aria-haspopup="menu"
                          aria-expanded={rowMenu?.row.uuid === r.uuid}
                          title="Row actions"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFocusedUuid(r.uuid);
                            if (rowMenu?.row.uuid === r.uuid) {
                              setRowMenu(null);
                              return;
                            }
                            const anchorEl = e.currentTarget;
                            setRowMenu({
                              row: r,
                              anchorRect: anchorEl.getBoundingClientRect(),
                              anchorEl,
                            });
                          }}
                        >
                          <MoreHorizontal
                            size={15}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {kbdHintsOpen ? (
        <div
          id="tracker-kbd-shortcuts"
          className="spark-tracker-kbd-bar hidden md:flex"
          aria-label="Keyboard shortcuts"
        >
          <div className="spark-tracker-kbd-hints">
            <span className="spark-tracker-kbd-item">
              <kbd>/</kbd>
              <span>search</span>
            </span>
            <span className="spark-tracker-kbd-item">
              <kbd>j</kbd>
              <kbd>k</kbd>
              <span>move</span>
            </span>
            <span className="spark-tracker-kbd-item">
              <kbd>Space</kbd>
              <span>/</span>
              <kbd>Enter</kbd>
              <span>peek</span>
            </span>
            {selectionEnabled ? (
              <span className="spark-tracker-kbd-item">
                <kbd>x</kbd>
                <span>select</span>
              </span>
            ) : null}
          </div>
          {focusedIndex >= 0 ? (
            <span className="mono text-xs tab-num">
              Row {focusedIndex + 1} of {rows.length}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="hidden md:block overflow-auto max-h-[75vh] spark-table-scroll">
        {/* Daisy table APIs only (table / table-sm / table-pin-rows) —
            Tabler density + hairlines live in .spark-tracker-table CSS. */}
        <table
          className="table table-sm table-pin-rows spark-tracker-table w-full"
          style={{ minWidth: 860 }}
        >
          <thead className="spark-sticky-thead">
            <tr className="text-left mono">
              {selectionEnabled ? (
                <th className="w-10 spark-table-sticky-select" aria-label="Select">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    disabled={rows.length === 0 || !onToggleSelectAllVisible}
                    onChange={() => onToggleSelectAllVisible?.()}
                    aria-label={
                      allVisibleSelected
                        ? "Deselect all visible requests"
                        : "Select all visible requests"
                    }
                    className="h-4 w-4 rounded border border-spark-border accent-[var(--spark-orange)] cursor-pointer align-middle"
                  />
                </th>
              ) : null}
              <th
                className={
                  selectionEnabled
                    ? "spark-table-sticky-date spark-table-sticky-date--with-select"
                    : "spark-table-sticky-date"
                }
                title="Event date and requested hours"
                aria-sort={
                  sortMode === "date-asc"
                    ? "ascending"
                    : sortMode === "date-desc"
                      ? "descending"
                      : "none"
                }
              >
                <button
                  type="button"
                  onClick={() => onSortColumn?.("when")}
                  className="inline-flex items-center gap-1 font-inherit uppercase tracking-inherit text-inherit bg-transparent border-0 p-0 cursor-pointer hover:opacity-80"
                >
                  <span>When</span>
                  {sortMode === "date-asc" ? (
                    <ArrowUp size={11} strokeWidth={2} aria-hidden="true" />
                  ) : sortMode === "date-desc" ? (
                    <ArrowDown size={11} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <ArrowUpDown size={11} strokeWidth={1.75} className="opacity-45" aria-hidden="true" />
                  )}
                </button>
              </th>
              <th
                className="spark-table-sticky-bg"
                aria-sort={
                  sortMode === "venue"
                    ? "ascending"
                    : sortMode === "venue-desc"
                      ? "descending"
                      : "none"
                }
              >
                <button
                  type="button"
                  onClick={() => onSortColumn?.("venue")}
                  className="inline-flex items-center gap-1 font-inherit uppercase tracking-inherit text-inherit bg-transparent border-0 p-0 cursor-pointer hover:opacity-80"
                >
                  <span>Venue</span>
                  {sortMode === "venue" ? (
                    <ArrowUp size={11} strokeWidth={2} aria-hidden="true" />
                  ) : sortMode === "venue-desc" ? (
                    <ArrowDown size={11} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <ArrowUpDown size={11} strokeWidth={1.75} className="opacity-45" aria-hidden="true" />
                  )}
                </button>
              </th>
              <th
                className="spark-table-sticky-bg"
                aria-sort={
                  sortMode === "status"
                    ? "ascending"
                    : sortMode === "status-desc"
                      ? "descending"
                      : "none"
                }
              >
                <button
                  type="button"
                  onClick={() => onSortColumn?.("status")}
                  className="inline-flex items-center gap-1 font-inherit uppercase tracking-inherit text-inherit bg-transparent border-0 p-0 cursor-pointer hover:opacity-80"
                >
                  <span>Status</span>
                  {sortMode === "status" ? (
                    <ArrowUp size={11} strokeWidth={2} aria-hidden="true" />
                  ) : sortMode === "status-desc" ? (
                    <ArrowDown size={11} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <ArrowUpDown size={11} strokeWidth={1.75} className="opacity-45" aria-hidden="true" />
                  )}
                </button>
              </th>
              <th className="spark-table-sticky-bg">Recap</th>
              <th className="spark-table-sticky-actions" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={colCount} className="p-0">
                  <SparkEmptyState
                    illustration="calendar"
                    className="border-0 rounded-none"
                    title={hasActiveFilters ? "No events match" : "No scheduled requests yet"}
                    body={
                      hasActiveFilters
                        ? "Try clearing status, when, or market filters."
                        : "No scheduled requests yet in this workspace. Walk-ups live under Walk-ups."
                    }
                    action={
                      !hasActiveFilters ? (
                        <Link to="/walkups" className="spark-btn-ghost !px-3.5 !py-1.5 !text-xs font-semibold no-underline">
                          Open Walk-ups
                        </Link>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            )}
            {visibleRows.map((r, rowIdx) => {
              // Group headers — insert when the active group key changes
              // vs the previous row. Date grouping relies on date sort;
              // RMM grouping sorts by label in MasterTrackerInner.
              const prev = rowIdx > 0 ? visibleRows[rowIdx - 1] : null;
              const thisDate = r.date.slice(0, 10);
              const showDateHeader =
                groupBy === "date" && thisDate !== (prev?.date.slice(0, 10) ?? "");
              const showRmmHeader =
                groupBy === "rmm" &&
                rmmGroupKey(r) !== (prev ? rmmGroupKey(prev) : null);
              const showGroupHeader = showDateHeader || showRmmHeader;
              const groupHeading = showDateHeader
                ? fmtGroupHeading(thisDate)
                : showRmmHeader
                  ? rmmGroupHeading(r)
                  : "";
              const headerEl = showGroupHeader ? (
                <tr key={`hdr-${rowIdx}`} className="spark-tracker-group-row">
                  <td colSpan={colCount} className="mono spark-tracker-group">
                    {groupHeading}
                  </td>
                </tr>
              ) : null;
              const slug = r.statusSlug.toLowerCase();
              const label = STATUS_LABEL[slug] ?? r.statusSlug;
              const venueMetaParts = [
                r.schedulingStatus === "already_scheduled"
                  ? "Scheduled with account"
                  : null,
                r.isNonActiveProductRequired === true
                  ? "Non-active required"
                  : r.isNonActiveProductRequired === false
                    ? "No non-active"
                    : null,
                r.openShiftsOpen === 0 && r.openShiftsTotal > 0
                  ? "Swapped"
                  : null,
              ].filter((part): part is string => Boolean(part));
              const isExpanded = expanded.has(r.uuid);
              // Click target by row state:
              //   has recap        → the event that HOLDS the recap
              //                      (recapEventUuid), so a "N RECAP" row
              //                      lands on a page that shows it — the
              //                      list counts recaps across all events
              //                      but `event` is the lowest-id one,
              //                      which may be recap-less.
              //   done + has event → event detail
              //   done, no event   → recap list
              //   has event row    → event detail
              //   pending / queue  → Spark v2 request DETAIL (not
              //                      the edit form — kyle wants to
              //                      see context first, then edit
              //                      via the Edit button there).
              // Every navigation off the Master Tracker stamps
              // `from: "/requests/list"` so the destination's Back link
              // returns HERE, not the legacy "All Events" view.
              const onClick = () => {
                onNotesOpened?.();
                setFocusedUuid(r.uuid);
                setPeekUuid(r.uuid);
              };
              const selected = Boolean(selectedIds?.has(r.id));
              const isPeeking = peekUuid === r.uuid;
              const isFocused = focusedUuid === r.uuid;
              const zebra = rowIdx % 2 === 1;
              const rowClassName = [
                "group cursor-pointer transition-colors",
                rowIdx >= 16 ? "spark-cv-row" : "",
                selected || isPeeking
                  ? "spark-row-selected"
                  : zebra
                    ? "spark-zebra spark-row-hover"
                    : "spark-row-hover",
                isFocused ? "spark-row-focused" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <React.Fragment key={r.uuid}>
                {headerEl}
                <tr
                  ref={(el) => {
                    if (el) rowRefs.current.set(r.uuid, el);
                    else rowRefs.current.delete(r.uuid);
                  }}
                  data-focused={isFocused ? "true" : undefined}
                  aria-current={isFocused ? "true" : undefined}
                  className={rowClassName}
                  onPointerEnter={() => {
                    if (hoverPrefetchTimerRef.current != null) {
                      window.clearTimeout(hoverPrefetchTimerRef.current);
                    }
                    hoverPrefetchTimerRef.current = window.setTimeout(() => {
                      hoverPrefetchTimerRef.current = null;
                      void loadRequestQuickPeekSheet().catch(() => {});
                      prefetchRequestQuickPeekDetail({
                        uuid: r.uuid,
                        eventId: r.eventId,
                        venue: r.venue,
                      });
                    }, 120);
                  }}
                  onPointerLeave={() => {
                    if (hoverPrefetchTimerRef.current != null) {
                      window.clearTimeout(hoverPrefetchTimerRef.current);
                      hoverPrefetchTimerRef.current = null;
                    }
                  }}
                  onClick={onClick}
                >
                  {selectionEnabled && onToggleSelect ? (
                    <td
                      className="align-top spark-table-sticky-select"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds?.has(r.id) ?? false}
                        onChange={() => onToggleSelect(r.id)}
                        aria-label={`Select ${r.venue}`}
                        className="h-4 w-4 rounded border border-spark-border accent-[var(--spark-orange)] cursor-pointer align-middle"
                      />
                    </td>
                  ) : null}
                  <td
                    className={`align-top whitespace-nowrap ${
                      selectionEnabled
                        ? "spark-table-sticky-date spark-table-sticky-date--with-select"
                        : "spark-table-sticky-date"
                    }`}
                  >
                    <p className="text-[13px] leading-tight spark-tracker-cell-primary">
                      {r.dateLabel}
                    </p>
                    {r.timeLabel ? (
                      <p
                        className="text-[12px] leading-tight mt-0.5 spark-tracker-cell-muted tab-num"
                        title="Requested start–end"
                      >
                        {r.timeLabel}
                      </p>
                    ) : null}
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {r.venue && r.venue !== "—" ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openStoreSheet({
                              requestId: r.id,
                              storeName: r.venue,
                              address: r.address,
                              fallbackTitle: r.venue,
                            });
                          }}
                          title={`Open store profile for ${r.venue}`}
                          className="font-semibold text-[13px] leading-tight spark-tracker-cell-primary text-left hover:underline underline-offset-2 cursor-pointer truncate max-w-[300px]"
                          style={{ background: "none", border: 0, padding: 0 }}
                        >
                          {r.venue}
                        </button>
                      ) : (
                        <span className="font-semibold text-[13px] leading-tight spark-tracker-cell-primary">
                          {r.venue}
                        </span>
                      )}
                      {r.planName ? (
                        <span
                          className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium truncate max-w-[160px] spark-tracker-cell-muted"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title={`Plan: ${r.planName}`}
                        >
                          {r.planName}
                        </span>
                      ) : null}
                      {r.schedulingStatus === "needs_scheduling" ? (
                        <span
                          className="chip chip-orange chip-sm !text-xs"
                          style={{ display: "inline-flex" }}
                          title="Ignite still needs to schedule this with the account"
                        >
                          Needs scheduling
                        </span>
                      ) : null}
                      {r.openShiftsOpen > 0 ? (
                        <span
                          className="chip chip-orange chip-sm !text-xs"
                          style={{ display: "inline-flex" }}
                          title={r.openShiftsTooltip || "A booked shift was dropped and is open to claim"}
                        >
                          {r.openShiftsOpen} open shift{r.openShiftsOpen > 1 ? "s" : ""}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className="flex items-center gap-1.5 text-xs mt-0.5 spark-tracker-cell-muted max-w-[460px]"
                      title={
                        [
                          r.market && r.market !== "—" ? r.market : "",
                          r.address,
                          ...venueMetaParts,
                          r.openShiftsTotal > 0 && r.openShiftsTooltip
                            ? r.openShiftsTooltip
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || undefined
                      }
                    >
                      <span className="truncate">
                        {[
                          r.market && r.market !== "—" ? r.market : r.address || "",
                          ...venueMetaParts,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </span>
                      {r.address ? (
                        <CopyMicroButton
                          value={r.address}
                          label="Copy venue address"
                        />
                      ) : null}
                      <span aria-hidden="true" className="opacity-50">·</span>
                      <span
                        className="inline-flex items-center gap-1 mono text-xs shrink-0 tracking-wide"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                        title="Request number — search the tracker by this (e.g. REQ-925)"
                      >
                        <span>REQ-{reqCodeOf(r.id)}</span>
                        <CopyMicroButton
                          value={`REQ-${reqCodeOf(r.id)}`}
                          label="Copy request code"
                        />
                      </span>
                    </div>
                  </td>
                  <td className="align-top">
                    <div className="flex flex-col items-start gap-0.5">
                      <TrackerStatusBadge slug={slug} label={label} />
                      {r.type ? (
                        <span className="text-[12px] spark-tracker-cell-muted">{r.type}</span>
                      ) : null}
                      {r.skus.length > 0 ? (
                        <span
                          className="text-[12px] line-clamp-1 max-w-[220px] spark-tracker-cell-muted"
                          title={r.skus.join(", ")}
                        >
                          {r.skus.join(", ")}
                        </span>
                      ) : null}
                      {r.assignedBa > 0 ? (
                        <span
                          className="chip chip-muted chip-sm"
                          style={
                            r.confirmedBa > 0
                              ? QUIET_OK_BADGE_STYLE
                              : QUIET_NEUTRAL_BADGE_STYLE
                          }
                          title={`${r.confirmedBa} confirmed of ${r.assignedBa} assigned`}
                        >
                          {r.confirmedBa > 0 ? (
                            <span
                              aria-hidden="true"
                              className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: "var(--spark-ok-ink)" }}
                            />
                          ) : null}
                          <span>
                            {r.confirmedBa >= r.assignedBa
                              ? `${r.assignedBa} confirmed`
                              : `${r.confirmedBa} of ${r.assignedBa} confirmed`}
                          </span>
                        </span>
                      ) : null}
                      {(r.statusSlug === "pending" ||
                        r.statusSlug === "queue") &&
                        (approvedIds.has(r.uuid) ? (
                          <span className="chip chip-muted chip-sm" style={QUIET_OK_BADGE_STYLE}>
                            <span
                              aria-hidden="true"
                              className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: "var(--spark-ok-ink)" }}
                            />
                            <span>Approved</span>
                          </span>
                        ) : declinedIds.has(r.uuid) ? (
                          <span className="chip chip-orange chip-sm">
                            Declined
                          </span>
                        ) : null)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    {r.recapStatus === "submitted" ? (
                      <span
                        className="chip chip-muted chip-sm"
                        style={QUIET_OK_BADGE_STYLE}
                        title={`${r.recapCount} recap${r.recapCount === 1 ? "" : "s"} submitted`}
                      >
                        <span
                          aria-hidden="true"
                          className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ background: "var(--spark-ok-ink)" }}
                        />
                        <span>
                          {r.recapCount} recap{r.recapCount === 1 ? "" : "s"}
                        </span>
                      </span>
                    ) : r.recapStatus === "due" ? (
                      <span className="chip chip-orange chip-sm" title="Activation scheduled, no recap filed yet">
                        Recap due
                      </span>
                    ) : (
                      <span className="mono text-xs tracking-[0.14em] spark-tracker-cell-muted">
                        —
                      </span>
                    )}
                  </td>
                  <td
                    className="align-top whitespace-nowrap spark-table-sticky-actions"
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-1">
                      {(r.statusSlug === "pending" || r.statusSlug === "queue") &&
                      !approvedIds.has(r.uuid) &&
                      !declinedIds.has(r.uuid) ? (
                        <>
                          <button
                            type="button"
                            className="spark-row-overflow-btn"
                            disabled={
                              approvingId === r.uuid || decliningId === r.uuid
                            }
                            aria-label={`Approve ${r.venue}`}
                            title="Approve request"
                            style={{
                              color: "var(--spark-ok-ink)",
                              borderColor: "rgba(var(--spark-ok-rgb), 0.4)",
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              void approveRow(r);
                            }}
                          >
                            <Check
                              size={14}
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            className="spark-row-overflow-btn"
                            disabled={
                              approvingId === r.uuid || decliningId === r.uuid
                            }
                            aria-label={`Decline ${r.venue}`}
                            title="Decline request"
                            style={{
                              color: "var(--spark-flag-ink)",
                              borderColor: "rgba(210, 72, 27, 0.35)",
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeclineTarget({ row: r, reason: "" });
                            }}
                          >
                            <X size={14} strokeWidth={2} aria-hidden="true" />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="spark-row-overflow-btn"
                        aria-label={`More actions for ${r.venue}`}
                        aria-haspopup="menu"
                        aria-expanded={rowMenu?.row.uuid === r.uuid}
                        title="Row actions"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFocusedUuid(r.uuid);
                          if (rowMenu?.row.uuid === r.uuid) {
                            setRowMenu(null);
                            return;
                          }
                          const anchorEl = e.currentTarget;
                          setRowMenu({
                            row: r,
                            anchorRect: anchorEl.getBoundingClientRect(),
                            anchorEl,
                          });
                        }}
                      >
                        <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
                {isExpanded && !isClient && (
                  <tr>
                    <td colSpan={colCount} className="!py-2 !px-3">
                      <Suspense fallback={null}>
                        <InternalNotesPanel
                          requestUuid={r.uuid}
                          requestLabel={`${r.venue} · ${r.market}`}
                          mentionables={mentionables}
                        />
                      </Suspense>
                    </td>
                  </tr>
                )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {peekMounted || peekItem ? (
        <Suspense fallback={null}>
          <RequestQuickPeekSheet
            open={Boolean(peekItem)}
            onOpenChange={(open) => {
              if (!open && !approvingId) setPeekUuid(null);
            }}
            item={peekItem}
            nextItem={nextPeekItem}
            index={peekIndex}
            total={rows.length}
            onStep={(delta) => {
              const nextIdx = stepQuickPeekIndex(peekIndex, rows.length, delta);
              if (nextIdx >= 0 && rows[nextIdx]) {
                if (nextIdx >= visibleCount) {
                  setVisibleCount((c) => Math.max(c, nextIdx + 24));
                }
                setPeekUuid(rows[nextIdx].uuid);
                setFocusedUuid(rows[nextIdx].uuid);
              }
            }}
            onOpenFull={(item) => {
              setPeekUuid(null);
              navigate(item.fullHref, { state: { from: "/requests/list" } });
            }}
            onEdit={(item) => {
              if (!item.editHref) return;
              setPeekUuid(null);
              navigate(item.editHref, { state: { from: "/requests/list" } });
            }}
            onApprove={(item) => {
              const target = rows.find((row) => row.uuid === item.uuid);
              if (target) void approveRow(target);
            }}
            onDecline={
              peekRow &&
              (peekRow.statusSlug === "pending" || peekRow.statusSlug === "queue") &&
              !approvedIds.has(peekRow.uuid) &&
              !declinedIds.has(peekRow.uuid)
                ? (item) => {
                    const target = rows.find((row) => row.uuid === item.uuid);
                    if (target) setDeclineTarget({ row: target, reason: "" });
                  }
                : undefined
            }
            onInviteBa={
              onAssignBa
                ? (item) => {
                    const target = rows.find((row) => row.uuid === item.uuid);
                    if (!target?.eventId) return;
                    setPeekUuid(null);
                    onAssignBa(target);
                  }
                : undefined
            }
            onPostBoard={
              onPostBoard
                ? (item) => {
                    const target = rows.find((row) => row.uuid === item.uuid);
                    if (!target?.eventId) return;
                    setPeekUuid(null);
                    onPostBoard(target);
                  }
                : undefined
            }
            approving={Boolean(peekItem && approvingId === peekItem.uuid)}
            extraContent={
              !isClient && peekRow ? (
                <Suspense fallback={null}>
                  <InternalNotesPanel
                    requestUuid={peekRow.uuid}
                    requestLabel={`${peekRow.venue} · ${peekRow.market}`}
                    mentionables={mentionables}
                  />
                </Suspense>
              ) : null
            }
          />
        </Suspense>
      ) : null}
      {rowMenu ? (
        <TrackerRowOverflowMenu
          row={rowMenu.row}
          reqCode={`REQ-${reqCodeOf(rowMenu.row.id)}`}
          anchorRect={rowMenu.anchorRect}
          anchorEl={rowMenu.anchorEl}
          isClient={isClient}
          isExpanded={expanded.has(rowMenu.row.uuid)}
          onClose={closeRowMenu}
          onQuickEdit={() => {
            setQuickEdit({
              row: rowMenu.row,
              anchorRect: rowMenu.anchorRect,
              anchorEl: rowMenu.anchorEl,
            });
          }}
          onPeek={() => {
            onNotesOpened?.();
            setFocusedUuid(rowMenu.row.uuid);
            setPeekUuid(rowMenu.row.uuid);
          }}
          onOpen={() => openRow(rowMenu.row)}
          onOpenStore={
            rowMenu.row.venue && rowMenu.row.venue !== "—"
              ? () =>
                  openStoreSheet({
                    requestId: rowMenu.row.id,
                    storeName: rowMenu.row.venue,
                    address: rowMenu.row.address,
                    fallbackTitle: rowMenu.row.venue,
                  })
              : undefined
          }
          onApprove={
            (rowMenu.row.statusSlug === "pending" ||
              rowMenu.row.statusSlug === "queue") &&
            !approvedIds.has(rowMenu.row.uuid) &&
            !declinedIds.has(rowMenu.row.uuid)
              ? () => {
                  void approveRow(rowMenu.row);
                }
              : undefined
          }
          onDecline={
            (rowMenu.row.statusSlug === "pending" ||
              rowMenu.row.statusSlug === "queue") &&
            !approvedIds.has(rowMenu.row.uuid) &&
            !declinedIds.has(rowMenu.row.uuid)
              ? () => {
                  setDeclineTarget({ row: rowMenu.row, reason: "" });
                }
              : undefined
          }
          onCopyCode={() => {
            const code = `REQ-${reqCodeOf(rowMenu.row.id)}`;
            if (typeof navigator !== "undefined" && navigator.clipboard) {
              void navigator.clipboard.writeText(code).then(
                () => useAlertStore.getState().showAlert(`Copied ${code}`, "success"),
                () => useAlertStore.getState().showAlert("Couldn't copy code", "error"),
              );
            }
          }}
          onCopyAddress={
            rowMenu.row.address
              ? () => {
                  const addr = rowMenu.row.address;
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    void navigator.clipboard.writeText(addr).then(
                      () => useAlertStore.getState().showAlert("Copied venue address", "success"),
                      () => useAlertStore.getState().showAlert("Couldn't copy address", "error"),
                    );
                  }
                }
              : undefined
          }
          onToggleNotes={() => {
            const targetUuid = rowMenu.row.uuid;
            setExpanded((prev) => {
              const next = new Set(prev);
              if (next.has(targetUuid)) next.delete(targetUuid);
              else {
                next.add(targetUuid);
                onNotesOpened?.();
              }
              return next;
            });
          }}
          onReport={() => navigate(`/report-view/${rowMenu.row.uuid}`)}
          onClone={onClone ? () => onClone(rowMenu.row) : undefined}
          onAssignBa={onAssignBa ? () => onAssignBa(rowMenu.row) : undefined}
          onPostBoard={onPostBoard ? () => onPostBoard(rowMenu.row) : undefined}
          onDelete={onDelete ? () => onDelete(rowMenu.row) : undefined}
        />
      ) : null}
      {quickEdit ? (
        <Suspense fallback={null}>
          <TrackerQuickEditPopover
            row={quickEdit.row}
            anchorRect={quickEdit.anchorRect}
            anchorEl={quickEdit.anchorEl}
            formatDateLabel={fmtDateLabel}
            onClose={() => setQuickEdit(null)}
            onPatched={(uuid, patch) => {
              onRowPatched?.(uuid, patch);
            }}
          />
        </Suspense>
      ) : null}
      {declineTarget ? (
        <Suspense fallback={null}>
          <TrackerDeclineModal
            venue={declineTarget.row.venue}
            dateLabel={declineTarget.row.dateLabel}
            reason={declineTarget.reason}
            declining={Boolean(decliningId)}
            onReasonChange={(reason) =>
              setDeclineTarget((cur) => (cur ? { ...cur, reason } : null))
            }
            onClose={() => setDeclineTarget(null)}
            onConfirm={() =>
              void submitDeclineRow(declineTarget.row, declineTarget.reason)
            }
          />
        </Suspense>
      ) : null}
    </div>
  );
};

/* ─────────────────────────── INNER (queries) ────────────────────── */

/**
 * The human-facing request number shown in the request view + approval
 * emails: "REQ-" + the last 4 chars of the request id, uppercased. Kept in
 * one place so the tracker's search + row label match SparkRequestView
 * (`REQ-${String(request.id).slice(-4).toUpperCase()}`) exactly.
 */
const reqCodeOf = (id: string): string => id.slice(-4).toUpperCase();

const TRACKER_PAGE_SIZE = 50;

const parseReqNeedle = (search: string): string | null => {
  const m = search.trim().match(/^req[-\s]*([a-z0-9]{1,4})$/i);
  return m ? m[1].toUpperCase() : null;
};

const buildTrackerCountsFilters = ({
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

const buildTrackerListFilters = ({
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
  const sortBounds = reqNeedle ? {} : trackerSortToServer(toServerSortMode(sortMode));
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

/**
 * Single composite GraphQL hydrator for `/requests` (`MasterTracker`).
 * Hydrates both `requests` (page 1) and `trackerStatusCounts` in 1 network
 * round-trip so `TrackerStatusCountsLoader` and `MasterTrackerInner` read
 * synchronously from Relay's normalized store via `store-or-network`.
 */
const MasterTrackerOverviewHydrator: React.FC<{
  tenantId: string;
  activeStatus: string;
  search: string;
  rmmFilter: string;
  dateRange: TrackerDateRange;
  customRange: TrackerCustomRange | null;
  sortMode: TrackerHeaderSortMode;
  marketFilter: string;
  schedulingFilter: string;
  planId: string | null;
  territoryScope: ActiveTerritoryScope;
  refreshKey: number;
  children: React.ReactNode;
}> = ({
  tenantId,
  activeStatus,
  search,
  rmmFilter,
  dateRange,
  customRange,
  sortMode,
  marketFilter,
  schedulingFilter,
  planId,
  territoryScope,
  refreshKey,
  children,
}) => {
  const reqNeedle = useMemo(() => parseReqNeedle(search), [search]);
  const territoryArgs = useMemo(
    () => territoryFilterArgs(territoryScope),
    [territoryScope],
  );
  const territoryKey = useMemo(
    () => trackerTerritoryKey(territoryArgs.states, territoryArgs.chains),
    [territoryArgs],
  );

  const listFilters = useMemo(
    () =>
      buildTrackerListFilters({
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
      }),
    [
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
    ],
  );

  const countsFilters = useMemo(
    () =>
      buildTrackerCountsFilters({
        tenantId,
        rmmFilter,
        dateRange,
        customRange,
        territoryArgs,
        schedulingFilter,
        marketFilter,
        planId,
        reqNeedle,
      }),
    [
      tenantId,
      rmmFilter,
      dateRange,
      customRange,
      territoryArgs,
      schedulingFilter,
      marketFilter,
      planId,
      reqNeedle,
    ],
  );

  const overviewKey = useMemo(
    () =>
      [
        tenantId,
        rmmFilter,
        dateRange,
        customRange?.startDate ?? "",
        customRange?.endDate ?? "",
        activeStatus,
        sortMode,
        schedulingFilter,
        marketFilter,
        planId ?? "",
        search,
        territoryKey,
        refreshKey,
      ].join("|"),
    [
      tenantId,
      rmmFilter,
      dateRange,
      customRange,
      activeStatus,
      sortMode,
      schedulingFilter,
      marketFilter,
      planId,
      search,
      territoryKey,
      refreshKey,
    ],
  );

  useLazyLoadQuery<MasterTrackerOverviewQueryType>(
    MasterTrackerOverviewQuery,
    {
      first: TRACKER_PAGE_SIZE,
      after: null,
      q: reqNeedle ? null : search || null,
      listFilters,
      countsFilters,
    },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: overviewKey,
    },
  );

  return <>{children}</>;
};

/**
 * Server status-chip + market totals. Independent of the paged rows query
 * so chips stay accurate past page 1 and while a status filter is active.
 */
const TrackerStatusCountsLoader: React.FC<{
  tenantId: string;
  search: string;
  rmmFilter: string;
  dateRange: TrackerDateRange;
  customRange: TrackerCustomRange | null;
  marketFilter: string;
  schedulingFilter: string;
  planId: string | null;
  territoryScope: ActiveTerritoryScope;
  refreshKey?: number;
  onCounts: (counts: Record<string, number>, total: number) => void;
  onMarkets: (markets: string[]) => void;
}> = ({
  tenantId,
  search,
  rmmFilter,
  dateRange,
  customRange,
  marketFilter,
  schedulingFilter,
  planId,
  territoryScope,
  refreshKey = 0,
  onCounts,
  onMarkets,
}) => {
  const reqNeedle = useMemo(() => parseReqNeedle(search), [search]);

  const territoryArgs = useMemo(
    () => territoryFilterArgs(territoryScope),
    [territoryScope],
  );
  const territoryKey = useMemo(
    () => trackerTerritoryKey(territoryArgs.states, territoryArgs.chains),
    [territoryArgs],
  );

  const filters = useMemo(
    () =>
      buildTrackerCountsFilters({
        tenantId,
        rmmFilter,
        dateRange,
        customRange,
        territoryArgs,
        schedulingFilter,
        marketFilter,
        planId,
        reqNeedle,
      }),
    [
      tenantId,
      rmmFilter,
      dateRange,
      customRange,
      territoryArgs,
      schedulingFilter,
      marketFilter,
      planId,
      reqNeedle,
    ],
  );

  const filterKey = useMemo(
    () =>
      [
        tenantId,
        rmmFilter,
        dateRange,
        customRange?.startDate ?? "",
        customRange?.endDate ?? "",
        schedulingFilter,
        marketFilter,
        planId ?? "",
        search,
        territoryKey,
        refreshKey,
      ].join("|"),
    [
      tenantId,
      rmmFilter,
      dateRange,
      customRange,
      schedulingFilter,
      marketFilter,
      planId,
      search,
      territoryKey,
      refreshKey,
    ],
  );

  const data = useLazyLoadQuery<TrackerStatusCountsQueryType>(
    TrackerStatusCountsQuery,
    {
      filters,
      q: reqNeedle ? null : search || null,
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: filterKey,
    },
  );

  useEffect(() => {
    const buckets = data?.trackerStatusCounts?.buckets ?? [];
    const next: Record<string, number> = {};
    for (const b of buckets) {
      if (!b?.slug) continue;
      const slug = b.slug.toLowerCase();
      next[slug] = (next[slug] ?? 0) + (b.count ?? 0);
    }
    onCounts(next, data?.trackerStatusCounts?.total ?? 0);
    onMarkets(
      (data?.trackerStatusCounts?.marketCodes ?? []).filter(
        (c): c is string => Boolean(c),
      ),
    );
  }, [data, onCounts, onMarkets]);

  return null;
};

const MasterTrackerInner: React.FC<{
  activeStatus: string;
  search: string;
  rmmFilter: string;
  typeFilter: string;
  groupBy: TrackerGroupBy;
  dateRange: TrackerDateRange;
  customRange: TrackerCustomRange | null;
  sortMode: TrackerHeaderSortMode;
  onSortColumn?: (col: "when" | "venue" | "status") => void;
  marketFilter: string;
  schedulingFilter: string;
  recapFilter: TrackerRecapFilter;
  planId: string | null;
  territoryScope: ActiveTerritoryScope;
  mentionables: Mentionable[];
  listRefreshKey: number;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAllVisible?: () => void;
  selectionEnabled?: boolean;
  blockingOverlayOpen?: boolean;
  hasActiveFilters?: boolean;
  rowEdits?: Record<string, TrackerQuickEditPatch>;
  onRowPatched?: (uuid: string, patch: TrackerQuickEditPatch) => void;
  onNotesOpened?: () => void;
  onVisibleRowsChange?: (rows: Row[]) => void;
  onTypesChange?: (types: string[]) => void;
  onClone?: (row: Row) => void;
  onAssignBa?: (row: Row) => void;
  onPostBoard?: (row: Row) => void;
  onDelete?: (row: Row) => void;
  kbdHintsOpen?: boolean;
}> = ({
  activeStatus,
  search,
  rmmFilter,
  typeFilter,
  groupBy,
  dateRange,
  customRange,
  sortMode,
  onSortColumn,
  marketFilter,
  schedulingFilter,
  recapFilter,
  planId,
  territoryScope,
  mentionables,
  listRefreshKey,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllVisible,
  selectionEnabled,
  blockingOverlayOpen = false,
  hasActiveFilters = false,
  rowEdits,
  onRowPatched,
  onNotesOpened,
  onVisibleRowsChange,
  onTypesChange,
  onClone,
  onAssignBa,
  onPostBoard,
  onDelete,
  kbdHintsOpen = false,
}) => {
  const { tenantId } = useAuthStore();
  const environment = useRelayEnvironment();

  const reqNeedle = useMemo(() => parseReqNeedle(search), [search]);

  const territoryArgs = useMemo(
    () => territoryFilterArgs(territoryScope),
    [territoryScope],
  );
  const territoryKey = useMemo(
    () => trackerTerritoryKey(territoryArgs.states, territoryArgs.chains),
    [territoryArgs],
  );

  const serverFilters = useMemo(
    () =>
      buildTrackerListFilters({
        tenantId: tenantId ?? null,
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
      }),
    [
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
    ],
  );

  const filterKey = useMemo(
    () =>
      [
        tenantId,
        rmmFilter,
        dateRange,
        customRange?.startDate ?? "",
        customRange?.endDate ?? "",
        activeStatus,
        sortMode,
        schedulingFilter,
        marketFilter,
        planId ?? "",
        search,
        territoryKey,
        listRefreshKey,
      ].join("|"),
    [
      tenantId,
      rmmFilter,
      dateRange,
      customRange,
      activeStatus,
      sortMode,
      schedulingFilter,
      marketFilter,
      planId,
      search,
      territoryKey,
      listRefreshKey,
    ],
  );

  const data = useLazyLoadQuery<TrackerListQueryType>(
    TrackerListQuery,
    {
      first: TRACKER_PAGE_SIZE,
      after: null,
      q: reqNeedle ? null : search || null,
      filters: serverFilters,
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: filterKey,
    },
  );

  type RequestNode = NonNullable<
    NonNullable<
      NonNullable<TrackerListQueryType["response"]["requests"]>["edges"]
    >[number]
  >["node"];

  const mapNodeToRow = useCallback((n: RequestNode | null | undefined): Row | null => {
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
        planName: n.activationPlan?.name
          ? String(n.activationPlan.name)
          : null,
        rmmId: n.rmmAsigned?.id ? String(n.rmmAsigned.id) : null,
        rmmLabel: n.rmmAsigned
          ? [n.rmmAsigned.firstName, n.rmmAsigned.lastName]
              .filter(Boolean)
              .join(" ")
              .trim() || UNASSIGNED_RMM_LABEL
          : UNASSIGNED_RMM_LABEL,
      };
  }, []);

  const page1Rows: Row[] = useMemo(() => {
    return (
      data?.requests?.edges
        ?.map((e) => mapNodeToRow(e?.node ?? null))
        ?.filter((r): r is Row => Boolean(r)) ?? []
    );
  }, [data, mapNodeToRow]);

  const [extraRows, setExtraRows] = useState<Row[]>([]);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    setExtraRows([]);
    setEndCursor(data?.requests?.pageInfo?.endCursor ?? null);
    setHasMore(Boolean(data?.requests?.pageInfo?.hasNextPage));
  }, [filterKey, data?.requests?.pageInfo?.endCursor, data?.requests?.pageInfo?.hasNextPage]);

  const allRows = useMemo(
    () => [...page1Rows, ...extraRows],
    [page1Rows, extraRows],
  );

  const loadMore = useCallback(async () => {
    if (!endCursor || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = await fetchQuery<TrackerListQueryType>(
        environment,
        TrackerListQuery,
        {
          first: TRACKER_PAGE_SIZE,
          after: endCursor,
          q: reqNeedle ? null : search || null,
          filters: serverFilters,
        },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const edges = next?.requests?.edges ?? [];
      const mapped = edges
        .map((e) => mapNodeToRow(e?.node ?? null))
        .filter((r): r is Row => Boolean(r));
      setExtraRows((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...mapped.filter((r) => !seen.has(r.id))];
      });
      setEndCursor(next?.requests?.pageInfo?.endCursor ?? null);
      setHasMore(Boolean(next?.requests?.pageInfo?.hasNextPage));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [
    endCursor,
    environment,
    hasMore,
    mapNodeToRow,
    reqNeedle,
    search,
    serverFilters,
  ]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { rootMargin: "200px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadMore, filterKey]);

  useEffect(() => {
    if (!onTypesChange) return;
    const set = new Set<string>();
    for (const r of allRows) {
      const t = r.type?.trim();
      if (t && t !== "—") set.add(t);
    }
    onTypesChange([...set].sort((a, b) => a.localeCompare(b)));
  }, [allRows, onTypesChange]);

  // REQ-number search, activation-type, and recap-status filters apply over loaded rows.
  const rows = useMemo(() => {
    const byReq = reqNeedle
      ? allRows.filter((r) => reqCodeOf(r.id).includes(reqNeedle))
      : allRows;
    const byType =
      typeFilter !== "all"
        ? byReq.filter((r) => r.type === typeFilter)
        : byReq;
    const base =
      recapFilter !== "all"
        ? byType.filter((r) => r.recapStatus === recapFilter)
        : byType;
    const out = [...base];
    if (reqNeedle) return out;
    switch (sortMode) {
      case "date-desc":
        out.sort(
          (a, b) =>
            (parseCalendarDate(b.date)?.getTime() ?? 0) -
            (parseCalendarDate(a.date)?.getTime() ?? 0),
        );
        break;
      case "date-asc":
        out.sort(
          (a, b) =>
            (parseCalendarDate(a.date)?.getTime() ?? 0) -
            (parseCalendarDate(b.date)?.getTime() ?? 0),
        );
        break;
      case "venue":
        out.sort((a, b) => (a.venue ?? "").localeCompare(b.venue ?? ""));
        break;
      case "venue-desc":
        out.sort((a, b) => (b.venue ?? "").localeCompare(a.venue ?? ""));
        break;
      case "status":
      case "status-desc": {
        const rank: Record<string, number> = {
          pending: 0,
          queue: 1,
          approved: 2,
          scheduled: 3,
          done: 4,
          completed: 4,
          declined: 5,
          cancelled: 6,
          canceled: 6,
        };
        const dir = sortMode === "status-desc" ? -1 : 1;
        out.sort(
          (a, b) =>
            ((rank[a.statusSlug] ?? 99) - (rank[b.statusSlug] ?? 99)) * dir,
        );
        break;
      }
    }
    // Contiguous RMM sections for group headers; keep prior sort as
    // the within-group order via stable secondary compare.
    if (groupBy === "rmm") {
      out.sort((a, b) => {
        const byLabel = rmmGroupHeading(a).localeCompare(rmmGroupHeading(b));
        if (byLabel !== 0) return byLabel;
        return 0;
      });
    }
    return out;
  }, [allRows, sortMode, reqNeedle, groupBy, typeFilter, recapFilter]);

  const patchedRows = useMemo(() => {
    if (!rowEdits || Object.keys(rowEdits).length === 0) return rows;
    return rows.map((r) => {
      const patch = rowEdits[r.uuid];
      return patch ? { ...r, ...patch } : r;
    });
  }, [rows, rowEdits]);

  useEffect(() => {
    if (onVisibleRowsChange) onVisibleRowsChange(patchedRows);
  }, [patchedRows, onVisibleRowsChange]);

  return (
    <div className="space-y-2">
      <TrackerTable
        rows={patchedRows}
        mentionables={mentionables}
        groupBy={groupBy}
        sortMode={sortMode}
        onSortColumn={onSortColumn}
        selectedIds={selectedIds}
        onToggleSelect={onToggleSelect}
        onToggleSelectAllVisible={onToggleSelectAllVisible}
        selectionEnabled={selectionEnabled}
        blockingOverlayOpen={blockingOverlayOpen}
        kbdHintsOpen={kbdHintsOpen}
        hasActiveFilters={hasActiveFilters}
        onRowPatched={onRowPatched}
        onClone={onClone}
        onAssignBa={onAssignBa}
        onPostBoard={onPostBoard}
        onDelete={onDelete}
        onNotesOpened={onNotesOpened}
      />
      {hasMore && (
        <div ref={loadMoreRef} className="py-3 text-center">
          <p
            className="mono text-xs"
            style={{ letterSpacing: "0.16em", color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))" }}
          >
            {loadingMore ? "Loading more…" : "Scroll for more"}
          </p>
        </div>
      )}
    </div>
  );
};

/* ─────────────────────────── PAGE ────────────────────────────── */

const RmmRosterLoader: React.FC<{
  tenantId: string;
  onRmms: (rmms: Mentionable[]) => void;
}> = ({ tenantId, onRmms }) => {
  const data = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const rmms = useMemo(
    () => (data?.rmmClients ?? []).filter(Boolean),
    [data],
  );
  useEffect(() => {
    onRmms(
      rmms.map((r) => ({
        id: String(r!.id),
        name:
          [r!.firstName, r!.lastName].filter(Boolean).join(" ") ||
          r!.username ||
          "RMM",
        email: r!.username ?? "rmm@spark.app",
      })),
    );
  }, [rmms, onRmms]);

  return null;
};

const PlanRosterLoader: React.FC<{
  tenantId: string;
  onPlans: (plans: PlanOption[]) => void;
}> = ({ tenantId, onPlans }) => {
  const data = useLazyLoadQuery<ActivationPlansQueryType>(
    ActivationPlansQuery,
    { tenantId, first: 200 },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    const next: PlanOption[] = (data.activationPlans ?? [])
      .filter(Boolean)
      .map((p) => ({
        id: String(p.id),
        uuid: String(p.uuid),
        name: p.name,
        requestCount: p.requestCount ?? 0,
      }));
    onPlans(next);
  }, [data, onPlans]);

  return null;
};

export default function MasterTracker() {
  const navigate = useNavigate();
  const environment = useRelayEnvironment();
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const torchProgram = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const { isClient, isAdmin } = useSparkRole();
  const territoryScope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialUrlState = parseTrackerUrlParams(searchParams);
  const initialQ = (searchParams.get("q") ?? "").trim();
  const [activeStatus, setActiveStatus] = useState<string>(
    initialUrlState.status,
  );
  const [groupBy, setGroupBy] = useState<TrackerGroupBy>("none");
  const [search, setSearch] = useState<string>(initialQ);
  const [searchInput, setSearchInput] = useState<string>(initialQ);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [isFilterPending, startFilterTransition] = useTransition();
  const [cancelDemoOpen, setCancelDemoOpen] = useState(false);
  const [rmmFilter, setRmmFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [availableTypes, setAvailableTypes] = useState<string[]>([]);
  const [rmmList, setRmmList] = useState<Mentionable[]>([]);
  const [planList, setPlanList] = useState<PlanOption[]>([]);
  const [adminList, setAdminList] = useState<Mentionable[]>([]);
  // Defer UsersQuery, RmmClientsQuery, and ActivationPlansQuery until the user
  // opens the relevant filter popover, Notes/@-mention panel, or plan-attach
  // bulk bar — or when an active URL/filter parameter needs label lookup.
  const [needAdminRoster, setNeedAdminRoster] = useState(false);
  const [needRmmRoster, setNeedRmmRoster] = useState(false);
  const [needPlanRoster, setNeedPlanRoster] = useState(false);
  const [visibleRows, setVisibleRows] = useState<Row[]>([]);
  const [rowsReady, setRowsReady] = useState(false);
  const [rowEdits, setRowEdits] = useState<Record<string, TrackerQuickEditPatch>>(
    {},
  );
  useEffect(() => {
    setRowEdits({});
    setRowsReady(false);
  }, [tenantId]);
  const handleVisibleRowsChange = useCallback((nextRows: Row[]) => {
    setVisibleRows(nextRows);
    setRowsReady(true);
  }, []);
  const handleRowPatched = useCallback(
    (uuid: string, patch: TrackerQuickEditPatch) => {
      setRowEdits((prev) => ({
        ...prev,
        [uuid]: { ...(prev[uuid] ?? {}), ...patch },
      }));
    },
    [],
  );
  // Date-range / scheduling filters are applied server-side via
  // RequestFiltersInput (see masterTrackerFilters.ts + trackerStatusCounts).
  const [dateRange, setDateRange] = useState<TrackerDateRange>(
    initialUrlState.dateRange,
  );
  const [customRange, setCustomRange] =
    useState<TrackerCustomRange | null>(initialUrlState.customRange);
  // Client-side sort for venue / status urgency; date sort is server-side.
  const [sortMode, setSortMode] = useState<TrackerHeaderSortMode>("date-desc");
  const handleSortColumn = useCallback(
    (col: "when" | "venue" | "status") => {
      startFilterTransition(() => {
        setSortMode((prev) => {
          if (col === "when") return prev === "date-desc" ? "date-asc" : "date-desc";
          if (col === "venue") return prev === "venue" ? "venue-desc" : "venue";
          return prev === "status" ? "status-desc" : "status";
        });
      });
    },
    [],
  );
  // Market filter — options come from trackerStatusCounts.marketCodes.
  // `?market=CA` from Insights geo drill pre-selects a state.
  // `?plan=<id>` from Activation Plan detail scopes rows to that plan.
  const [marketFilter, setMarketFilter] = useState<string>(
    initialUrlState.market,
  );
  const [planId, setPlanId] = useState<string | null>(initialUrlState.planId);

  const statusParam = searchParams.get("status");
  const whenParam = searchParams.get("when");
  const marketParam = searchParams.get("market");
  const planParam = searchParams.get("plan");
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const qParam = searchParams.get("q");
  useEffect(() => {
    const parsed = parseTrackerUrlParams(searchParams);
    setActiveStatus(parsed.status);
    setDateRange(parsed.dateRange);
    setCustomRange(parsed.customRange);
    setMarketFilter(parsed.market);
    setPlanId(parsed.planId);
    if (qParam != null) {
      const cleaned = qParam.trim();
      setSearch(cleaned);
      setSearchInput(cleaned);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusParam, whenParam, marketParam, planParam, fromParam, toParam, qParam]);

  const [markets, setMarkets] = useState<string[]>([]);
  // Scheduling-status filter — server-side via schedulingStatus.
  const [schedulingFilter, setSchedulingFilter] = useState<string>("all");
  // Recap-status filter — client-side over loaded rows (due / submitted / none).
  const [recapFilter, setRecapFilter] = useState<TrackerRecapFilter>("all");
  const [kbdHintsOpen, setKbdHintsOpen] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);
  const briefCopiedTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (briefCopiedTimerRef.current != null) {
        window.clearTimeout(briefCopiedTimerRef.current);
      }
    };
  }, []);

  const updateStatusFilter = (nextStatus: string) => {
    startFilterTransition(() => {
      setActiveStatus(nextStatus);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, { status: nextStatus }),
      { replace: true },
    );
  };
  const updateDateRangeFilter = (nextRange: TrackerDateRange) => {
    startFilterTransition(() => {
      setDateRange(nextRange);
      if (nextRange !== "custom") setCustomRange(null);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, { dateRange: nextRange }),
      { replace: true },
    );
  };
  const updateMarketFilter = (nextMarket: string) => {
    startFilterTransition(() => {
      setMarketFilter(nextMarket);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, { market: nextMarket }),
      { replace: true },
    );
  };
  const clearPlanFilter = () => {
    startFilterTransition(() => {
      setPlanId(null);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, { planId: null }),
      { replace: true },
    );
  };
  const setPlanFilter = (nextPlanId: string | null) => {
    startFilterTransition(() => {
      setPlanId(nextPlanId);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, { planId: nextPlanId }),
      { replace: true },
    );
  };

  // Global `/` shortcut focuses the Tracker search input unless typing in an input/modal.
  useEffect(() => {
    const onSlashFocus = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableElement(e.target)) return;
      if (typeof document !== "undefined" && document.querySelector("[data-vaul-drawer], [role='dialog']")) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener("keydown", onSlashFocus);
    return () => window.removeEventListener("keydown", onSlashFocus);
  }, []);

  // Saved views — everything a "view" captures, and how to re-apply one.
  // Unknown/missing keys fall back to each filter's default so an old
  // saved view survives future filter additions.
  const viewSnapshot = useMemo<TrackerViewSnapshot>(
    () => ({
      activeStatus,
      groupBy,
      search,
      rmmFilter,
      dateRange,
      sortMode,
      marketFilter,
      schedulingFilter,
      recapFilter,
    }),
    [
      activeStatus,
      groupBy,
      search,
      rmmFilter,
      dateRange,
      sortMode,
      marketFilter,
      schedulingFilter,
      recapFilter,
    ],
  );
  const applyView = (v: TrackerViewSnapshot) => {
    const nextStatus = v.activeStatus ?? DEFAULT_TRACKER_STATUS;
    const foundRange =
      VALID_TRACKER_DATE_RANGES.find((d) => d === v.dateRange) ?? "all";
    // Saved views don't capture custom from/to bounds, so a stored
    // "custom" would have no range to apply — fall back to all dates.
    const nextRange = foundRange === "custom" ? "all" : foundRange;
    const nextMarket = v.marketFilter ?? "all";
    const nextRecap =
      VALID_TRACKER_RECAP_FILTERS.find((r) => r === v.recapFilter) ?? "all";
    setSearchInput(v.search ?? "");
    startFilterTransition(() => {
      setActiveStatus(nextStatus);
      setGroupBy(
        v.groupBy === "date" || v.groupBy === "rmm" ? v.groupBy : "none",
      );
      setSearch(v.search ?? "");
      setRmmFilter(v.rmmFilter ?? "all");
      setDateRange(nextRange);
      setSortMode(
        ([
          "date-desc",
          "date-asc",
          "venue",
          "venue-desc",
          "status",
          "status-desc",
        ] as const).find((m) => m === v.sortMode) ?? "date-desc",
      );
      setMarketFilter(nextMarket);
      setCustomRange(null);
      setSchedulingFilter(v.schedulingFilter ?? "all");
      setRecapFilter(nextRecap);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, {
        status: nextStatus,
        dateRange: nextRange,
        market: nextMarket,
      }),
      { replace: true },
    );
  };
  // Source row for the "⎘ Clone ×N" modal. null = closed.
  const [cloneSource, setCloneSource] = useState<{
    id: string;
    label: string;
  } | null>(null);
  // Source event for the "✚ Assign BA" modal (InviteBAModal). null = closed.
  const [assignBaSource, setAssignBaSource] = useState<{
    eventId: string;
    eventDate: string | null;
    eventAddress: string | null;
  } | null>(null);
  // Source event for the "📣 Post to board" modal (PostToBoardModal). null = closed.
  const [postBoardSource, setPostBoardSource] = useState<{
    eventId: string;
    eventName: string | null;
  } | null>(null);
  // Source request for the "🗑 Delete" confirm modal (DeleteRequestModal).
  // Holds the request's Relay id (deleteRequest resolves it to a PK) + a
  // friendly label for the confirm copy. null = closed.
  const [deleteSource, setDeleteSource] = useState<{
    id: string;
    label: string;
  } | null>(null);
  // Bump to force MasterTrackerInner + TrackerStatusCounts to refetch after a
  // clone, inline/bulk approval, or request decision in another view/tab.
  const [refetchTick, setRefetchTick] = useState(0);
  const bumpRefetch = useCallback(() => {
    startFilterTransition(() => {
      setRefetchTick((t) => t + 1);
    });
  }, []);
  useEffect(() => {
    return subscribeRequestApprovalChanged(
      (detail) => {
        if (detail?.source === "tracker-quick-edit") return;
        bumpRefetch();
      },
      { ignoreSource: "tracker-bulk" },
    );
  }, [bumpRefetch]);
  // Multi-select for bulk actions + Add/Remove from plan.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setSelectedIds(new Set());
  }, [
    planId,
    activeStatus,
    search,
    rmmFilter,
    typeFilter,
    dateRange,
    marketFilter,
    schedulingFilter,
    recapFilter,
  ]);
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const toggleSelectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected =
        visibleRows.length > 0 && visibleRows.every((r) => next.has(r.id));
      if (allSelected) {
        for (const r of visibleRows) next.delete(r.id);
      } else {
        for (const r of visibleRows) next.add(r.id);
      }
      return next;
    });
  }, [visibleRows]);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  // CSV export of the currently-visible tracker rows. Quotes any field
  // containing commas/quotes/newlines. Filename includes the status
  // filter + date so kyle gets a self-describing download.
  const exportCsv = () => {
    if (visibleRows.length === 0) {
      useAlertStore.getState().showAlert("Nothing to export.", "info");
      return;
    }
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
    for (const r of visibleRows) {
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
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const today = new Date().toISOString().slice(0, 10);
    a.download = `spark-tracker-${activeStatus}-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportCsvRef = useRef(exportCsv);
  exportCsvRef.current = exportCsv;
  const [pendingExport, setPendingExport] = useState(false);
  const exportParam = searchParams.get("export");

  useEffect(() => {
    const onExport = () => exportCsvRef.current();
    window.addEventListener(TRACKER_EXPORT_CSV_EVENT, onExport);
    return () => window.removeEventListener(TRACKER_EXPORT_CSV_EVENT, onExport);
  }, []);

  useEffect(() => {
    if (exportParam !== "csv") return;
    setPendingExport(true);
    const next = new URLSearchParams(searchParams);
    next.delete("export");
    setSearchParams(next, { replace: true });
  }, [exportParam, searchParams, setSearchParams]);

  useEffect(() => {
    if (!pendingExport || !rowsReady) return;
    setPendingExport(false);
    exportCsvRef.current();
  }, [pendingExport, rowsReady, visibleRows]);

  // Copy the currently-visible rows to clipboard as TSV (tab-
  // separated). Pasted directly into a Google Sheet cell, Sheets
  // parses the tabs as column boundaries and lays the rows out
  // correctly — no Import dialog needed. Fast path to keep the
  // linked sheet in sync with the live tracker.
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied">(
    "idle",
  );
  const copyForSheets = async () => {
    if (visibleRows.length === 0 || copyState !== "idle") return;
    setCopyState("copying");
    const headers = [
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
    const sanitize = (raw: string) =>
      (raw ?? "").toString().replace(/\t/g, " ").replace(/\r?\n/g, " ");
    const rows = [headers.join("\t")];
    for (const r of visibleRows) {
      rows.push(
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
          .map(sanitize)
          .join("\t"),
      );
    }
    try {
      await navigator.clipboard.writeText(rows.join("\n"));
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2000);
    } catch {
      setCopyState("idle");
      useAlertStore
        .getState()
        .showAlert(
          "Couldn't access the clipboard. Try the CSV download instead.",
          "warning",
        );
    }
  };
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState<number>(0);

  const handleCounts = useMemo(
    () =>
      (next: Record<string, number>, nextTotal: number) => {
        setCounts(next);
        setTotal(nextTotal);
      },
    [],
  );

  const hasClientSideNarrowing = typeFilter !== "all" || recapFilter !== "all";
  const exportMatching = trackerExportMatching(
    search,
    visibleRows.length,
    trackerStatusCount(activeStatus, counts, total),
    hasClientSideNarrowing,
  );
  const exportScope = trackerExportScope(visibleRows.length, exportMatching);
  const sliceSummary = useMemo(
    () => computeTrackerSliceSummary(visibleRows),
    [visibleRows],
  );
  const trackerBrandName = useMemo(
    () => tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || "Brand",
    [tenantMeta?.requestUrlName, tenantSlug],
  );
  const activePlanName = useMemo(
    () => (planId ? (planList.find((p) => p.id === planId)?.name ?? null) : null),
    [planId, planList],
  );
  const activeRmmName = useMemo(
    () =>
      rmmFilter !== "all"
        ? (rmmList.find((r) => r.id === rmmFilter)?.name ?? null)
        : null,
    [rmmFilter, rmmList],
  );
  const sliceScopeText = useMemo(() => {
    if (visibleRows.length === 0) return "0 rows";
    if (!hasClientSideNarrowing && exportMatching > visibleRows.length) {
      return `${visibleRows.length.toLocaleString("en-US")} of ${exportMatching.toLocaleString("en-US")} loaded`;
    }
    return `${visibleRows.length.toLocaleString("en-US")} ${visibleRows.length === 1 ? "row" : "rows"}`;
  }, [visibleRows.length, hasClientSideNarrowing, exportMatching]);
  const copyDispatchBrief = useCallback(async () => {
    if (visibleRows.length === 0) {
      useAlertStore.getState().showAlert("Nothing loaded to brief.", "info");
      return;
    }
    const filterLabel = formatTrackerFilterContextLabel({
      activeStatus,
      dateRange,
      customRange,
      marketFilter,
      schedulingFilter,
      recapFilter,
      rmmLabel: activeRmmName,
      typeFilter,
      planName: activePlanName,
      search,
      isClient,
    });
    const brief = formatTrackerDispatchBrief({
      brandName: trackerBrandName,
      filterLabel,
      rows: visibleRows,
      matchingCount: hasClientSideNarrowing ? undefined : exportMatching,
      isClient,
    });
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      if (briefCopiedTimerRef.current != null) {
        window.clearTimeout(briefCopiedTimerRef.current);
      }
      briefCopiedTimerRef.current = window.setTimeout(
        () => setBriefCopied(false),
        2000,
      );
      useAlertStore
        .getState()
        .showAlert(
          isClient
            ? "Schedule & recap brief copied."
            : "Staffing & dispatch brief copied.",
          "success",
        );
    } catch {
      useAlertStore
        .getState()
        .showAlert(
          "Couldn't access the clipboard. Please copy from a secure browser tab.",
          "warning",
        );
    }
  }, [
    visibleRows,
    activeStatus,
    dateRange,
    customRange,
    marketFilter,
    schedulingFilter,
    recapFilter,
    activeRmmName,
    typeFilter,
    activePlanName,
    search,
    isClient,
    trackerBrandName,
    hasClientSideNarrowing,
    exportMatching,
  ]);
  const exportTitle =
    visibleRows.length === 0
      ? "Nothing to export"
      : exportMatching > visibleRows.length
        ? `Downloads the ${visibleRows.length.toLocaleString("en-US")} requests loaded in this view, not all ${exportMatching.toLocaleString("en-US")}. Scroll to load more if the file should include the rest.`
        : `Download ${visibleRows.length.toLocaleString("en-US")} requests as CSV`;

  // Per-tenant linked Google Sheet — kyle's brief: "Link the master
  // tracker to a living breathing google sheet file. Per-client."
  // Stored in localStorage keyed by tenantId so each brand can point
  // at its own sheet (e.g. the Liquid Death sheet kyle shared). Real
  // Backend-backed via useLinkedSheetUrl — tenant.linkedSheetUrl
  // replaces the per-device localStorage that lived here. The hook
  // handles the one-time migration when a tenant has a localStorage
  // value but no backend value yet.
  const { url: linkedSheetUrl, setUrl: persistLinkedSheet } =
    useLinkedSheetUrl();
  const [editingSheet, setEditingSheet] = useState(false);
  const [editingSheetMounted, setEditingSheetMounted] = useState(false);
  useEffect(() => {
    if (editingSheet) setEditingSheetMounted(true);
  }, [editingSheet]);
  const [savingSheet, setSavingSheet] = useState(false);
  const [sheetMenuOpen, setSheetMenuOpen] = useState(false);
  const [batchApproving, setBatchApproving] = useState(false);
  const sheetMenuRef = useRef<HTMLDivElement | null>(null);
  const pendingRowsInView = useMemo(
    () =>
      visibleRows.filter(
        (r) => r.statusSlug === "pending" || r.statusSlug === "queue",
      ),
    [visibleRows],
  );
  const approveAllPending = async () => {
    if (pendingRowsInView.length === 0 || batchApproving) return;
    setBatchApproving(true);
    const approvedIdsOk: string[] = [];
    const approvedUuidsOk: string[] = [];
    let failedCount = 0;
    try {
      const BATCH_SIZE = 8;
      for (let i = 0; i < pendingRowsInView.length; i += BATCH_SIZE) {
        const chunk = pendingRowsInView.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          chunk.map(async (row) => {
            const outcome = await commitApproveRequest(environment, row.id);
            if (outcome.success) {
              return { ok: true as const, id: row.id, uuid: row.uuid };
            }
            return { ok: false as const };
          }),
        );
        for (const r of results) {
          if (r.ok) {
            approvedIdsOk.push(r.id);
            if (r.uuid) approvedUuidsOk.push(r.uuid);
          } else {
            failedCount += 1;
          }
        }
      }
      if (approvedIdsOk.length > 0) {
        commitLocalUpdate(environment, (store) =>
          applyRequestDecisionToStore(store, approvedIdsOk, "approved"),
        );
        notifyRequestApprovalChanged({
          ids: approvedIdsOk,
          uuids: approvedUuidsOk,
          decision: "approved",
          source: "tracker-batch",
        });
        void refreshSidebarCounts(environment, tenantId);
      }
      if (failedCount === 0 && approvedIdsOk.length > 0) {
        useAlertStore
          .getState()
          .showAlert(
            `Approved ${approvedIdsOk.length} pending ${approvedIdsOk.length === 1 ? "request" : "requests"}.`,
            "success",
          );
      } else if (approvedIdsOk.length > 0) {
        useAlertStore
          .getState()
          .showAlert(
            `Approved ${approvedIdsOk.length} requests; ${failedCount} couldn't be approved.`,
            "warning",
          );
      } else {
        useAlertStore
          .getState()
          .showAlert("Couldn't approve pending requests — please try again.", "error");
      }
    } finally {
      setBatchApproving(false);
    }
  };
  // Secondary filters (when / market / plan / staffing / sort, grouping,
  // RMM, duplicates) sit behind "More filters" so the tracker opens on one
  // filter row instead of a three-row stack. Opens itself when a refine
  // filter is already narrowing the list (e.g. a shared URL).
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const refineActiveCount = [
    dateRange !== "all" || customRange !== null,
    marketFilter !== "all",
    schedulingFilter !== "all",
    recapFilter !== "all",
    sortMode !== "date-desc",
    Boolean(planId),
    rmmFilter !== "all",
    typeFilter !== "all",
    groupBy !== "none",
  ].filter(Boolean).length;
  const refineOpen = moreFiltersOpen || refineActiveCount > 0;
  const [refineMounted, setRefineMounted] = useState(refineOpen);
  useEffect(() => {
    if (refineOpen) setRefineMounted(true);
  }, [refineOpen]);
  const clearRefineFilters = () => {
    startFilterTransition(() => {
      setDateRange("all");
      setCustomRange(null);
      setMarketFilter("all");
      setSchedulingFilter("all");
      setRecapFilter("all");
      setRmmFilter("all");
      setTypeFilter("all");
      setSortMode("date-desc");
      setGroupBy("none");
      setPlanId(null);
    });
    setSearchParams(
      buildTrackerUrlParams(searchParams, {
        dateRange: "all",
        market: "all",
        planId: null,
      }),
      { replace: true },
    );
  };
  useDismissableLayer(sheetMenuOpen, () => setSheetMenuOpen(false), sheetMenuRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  useEscapeClose(
    moreFiltersOpen && refineActiveCount === 0,
    () => setMoreFiltersOpen(false),
    { priority: LAYER_PRIORITY.FILTER },
  );
  const [sheetDraft, setSheetDraft] = useState(linkedSheetUrl);
  useEffect(() => {
    setSheetDraft(linkedSheetUrl);
  }, [linkedSheetUrl]);

  const saveLinkedSheet = async (raw: string): Promise<boolean> => {
    setSavingSheet(true);
    try {
      const res = await persistLinkedSheet(raw);
      if (!res.ok && res.message) {
        useAlertStore.getState().showAlert(res.message, "error");
      }
      return res.ok;
    } finally {
      setSavingSheet(false);
    }
  };

  return (
    <Layout>
      <div className="spark-page spark-page-wide spark-tracker-page spark-fade-in spark-scale">
        <SparkPageHeader
          className="spark-tracker-header"
          title={isClient ? "My requests" : "Master tracker"}
          support={
            <span
              className="inline-flex items-center gap-1.5 tab-num"
              title="Master Tracker requests, the same number as All. Not the rows loaded on this page, and not Insights events."
            >
              <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                <CountReel value={total} />
              </span>
              <span>{total === 1 ? "request" : "requests"}</span>
              {visibleRows.length > 0 && exportMatching > visibleRows.length ? (
                <span>
                  · {visibleRows.length.toLocaleString("en-US")} of{" "}
                  {exportMatching.toLocaleString("en-US")} loaded
                </span>
              ) : null}
            </span>
          }
          action={
            <>
            <div ref={sheetMenuRef} className="relative">
              <SparkGhostButton
                onClick={() => setSheetMenuOpen((open) => !open)}
                aria-expanded={sheetMenuOpen}
                aria-haspopup="menu"
              >
                Actions{sheetMenuOpen ? " ▴" : " ▾"}
              </SparkGhostButton>
              {sheetMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Page actions"
                  className="absolute right-0 mt-2 z-40 w-72 flex flex-col gap-0.5 p-2 rounded-2xl"
                  style={{
                    background: "var(--spark-surface, var(--spark-bg))",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.28))",
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={pendingRowsInView.length === 0 || batchApproving}
                    className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    style={{ color: "var(--spark-ok-ink)", background: "transparent" }}
                    onClick={() => {
                      setSheetMenuOpen(false);
                      void approveAllPending();
                    }}
                  >
                    {batchApproving
                      ? "Approving pending…"
                      : `Approve all pending (${pendingRowsInView.length})`}
                  </button>
                  {!isClient ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover cursor-pointer"
                        style={{ color: "var(--spark-flag-ink)", background: "transparent" }}
                        onClick={() => {
                          setSheetMenuOpen(false);
                          setCancelDemoOpen(true);
                        }}
                      >
                        Cancel event
                      </button>

                      <div
                        role="separator"
                        className="my-1"
                        style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                      />
                    </>
                  ) : null}

                  {linkedSheetUrl ? (
                    <a
                      href={linkedSheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover"
                      style={{ color: "var(--spark-text)" }}
                      title="Open the brand's linked Google Sheet in a new tab"
                      onClick={() => setSheetMenuOpen(false)}
                    >
                      Linked sheet
                    </a>
                  ) : null}
                  {!isClient ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover cursor-pointer"
                        style={{ color: "var(--spark-text)", background: "transparent" }}
                        title="Link this brand to a Google Sheet for tracking"
                        onClick={() => {
                          setSheetDraft(linkedSheetUrl);
                          setEditingSheet(true);
                          setSheetMenuOpen(false);
                        }}
                      >
                        {linkedSheetUrl ? "Edit sheet link" : "Link sheet"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover cursor-pointer"
                        style={{ color: "var(--spark-text)", background: "transparent" }}
                        onClick={() => {
                          setSheetMenuOpen(false);
                          navigate("/requests/bulk-upload");
                        }}
                      >
                        Bulk upload
                      </button>
                    </>
                  ) : null}

                  <div
                    role="separator"
                    className="my-1"
                    style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                  />

                  <p
                    className="px-3 py-1 text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {exportScope
                      ? `Export scope: ${exportScope}. Not the full tracker unless every matching row is loaded.`
                      : "Nothing loaded to export."}
                  </p>
                  <button
                    type="button"
                    role="menuitem"
                    className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover disabled:opacity-50 cursor-pointer"
                    style={{ color: "var(--spark-text)", background: "transparent" }}
                    disabled={visibleRows.length === 0}
                    title={
                      isClient
                        ? "Copy a paste-ready schedule and recap status summary for this filtered view"
                        : "Copy a paste-ready staffing, 72h coverage, and overdue recap brief for ops or RMM threads"
                    }
                    onClick={() => {
                      void copyDispatchBrief();
                      setSheetMenuOpen(false);
                    }}
                  >
                    {briefCopied
                      ? "Brief copied"
                      : isClient
                        ? "Copy Schedule Brief"
                        : "Copy Dispatch Brief"}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover disabled:opacity-50 cursor-pointer"
                    style={{ color: "var(--spark-text)", background: "transparent" }}
                    disabled={visibleRows.length === 0 || copyState === "copying"}
                    title={
                      visibleRows.length === 0
                        ? "Nothing to copy"
                        : exportMatching > visibleRows.length
                          ? `Copies the ${visibleRows.length.toLocaleString("en-US")} loaded rows, not all ${exportMatching.toLocaleString("en-US")}.`
                          : `Copy ${visibleRows.length.toLocaleString("en-US")} rows as TSV — paste straight into Google Sheets`
                    }
                    onClick={() => {
                      void copyForSheets();
                      setSheetMenuOpen(false);
                    }}
                  >
                    {copyState === "copied"
                      ? `Copied (${exportScope})`
                      : copyState === "copying"
                        ? "Copying…"
                        : `Copy for Sheets${exportScope ? ` (${exportScope})` : ""}`}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="px-3 py-2 rounded-xl text-sm font-semibold text-left spark-row-hover disabled:opacity-50 cursor-pointer"
                    style={{ color: "var(--spark-text)", background: "transparent" }}
                    disabled={visibleRows.length === 0}
                    title={exportTitle}
                    onClick={() => {
                      exportCsv();
                      setSheetMenuOpen(false);
                    }}
                  >
                    Export CSV{exportScope ? ` (${exportScope})` : ""}
                  </button>
                </div>
              ) : null}
            </div>
            {/* The topbar already carries Create Request on every page; the
                page only adds its own button when it can pre-fill a plan. */}
            {planId ? (
              <SparkPrimaryButton
                onClick={() =>
                  navigate(
                    `/requests/create?plan=${encodeURIComponent(planId)}`,
                  )
                }
              >
                Add request to plan
              </SparkPrimaryButton>
            ) : null}
            </>
          }
        />

        {territoryScope.active ? (
          <TerritoryScopeBadge
            scope={territoryScope}
            onResetToNational={() => setTerritoryMode("national")}
            className="mb-3"
          />
        ) : null}

        {torchProgram ? <ProgramSwitch active="retail" /> : null}

        <div className="sticky top-0 z-20 flex flex-col spark-sticky-filters spark-tracker-filters">
        <SparkFilterBar
          label="Status"
          search={
            <div className="relative flex items-center">
              <input
                ref={searchInputRef}
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  startFilterTransition(() => {
                    setSearch(val);
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    if (searchInput) {
                      e.stopPropagation();
                      setSearchInput("");
                      startFilterTransition(() => setSearch(""));
                    } else {
                      e.currentTarget.blur();
                    }
                  }
                }}
                placeholder="Search venue, address, market, or REQ-…"
                className="spark-filter-search pr-7"
              />
              {searchInput ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput("");
                    startFilterTransition(() => setSearch(""));
                    searchInputRef.current?.focus();
                  }}
                  className="inline-flex items-center justify-center w-5 h-5 rounded absolute right-1.5 cursor-pointer border-0 bg-transparent transition hover:opacity-80"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <X size={12} strokeWidth={2} aria-hidden />
                </button>
              ) : (
                  <kbd
                    aria-hidden
                    className="pointer-events-none hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono absolute right-2"
                  style={{
                    color: "var(--spark-text-meta)",
                    border: "1px solid var(--spark-hairline, var(--spark-border))",
                    background: "var(--spark-surface-2)",
                  }}
                >
                  /
                </kbd>
              )}
            </div>
          }
          trailing={
            <>
              <Suspense
                fallback={
                  <button
                    type="button"
                    disabled
                    className="pill-btn inline-flex items-center gap-1.5"
                    title="Saved filter views"
                  >
                    <span>Views</span>
                  </button>
                }
              >
                <TrackerSavedViews snapshot={viewSnapshot} onApply={applyView} />
              </Suspense>
              <button
                type="button"
                onPointerEnter={() => {
                  void loadTrackerFilterPopover().catch(() => {});
                }}
                onFocus={() => {
                  void loadTrackerFilterPopover().catch(() => {});
                }}
                onClick={() => setMoreFiltersOpen((v) => !v)}
                aria-expanded={refineOpen}
                aria-controls="tracker-more-filters"
                className="pill-btn tab-num"
                style={
                  refineActiveCount > 0
                    ? {
                        color: "var(--spark-text)",
                        background: "var(--spark-selected-bg)",
                        border: "1px solid var(--spark-text)",
                      }
                    : undefined
                }
              >
                More filters
                {refineActiveCount > 0 ? ` · ${refineActiveCount}` : ""}
                <span aria-hidden>{refineOpen ? " ▴" : " ▾"}</span>
              </button>
              <button
                type="button"
                onClick={() => setKbdHintsOpen((v) => !v)}
                aria-label="Keyboard shortcuts"
                aria-expanded={kbdHintsOpen}
                aria-controls="tracker-kbd-shortcuts"
                title="Keyboard shortcuts"
                className="hidden md:inline-flex items-center justify-center rounded-[8px] mono text-xs font-semibold cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)]"
                style={{
                  width: 26,
                  height: 26,
                  border: kbdHintsOpen
                    ? "1px solid var(--spark-text)"
                    : "1px solid var(--spark-border)",
                  background: kbdHintsOpen
                    ? "var(--spark-selected-bg)"
                    : "transparent",
                  color: kbdHintsOpen
                    ? "var(--spark-text)"
                    : "var(--spark-text-meta)",
                }}
              >
                ?
              </button>
            </>
          }
        >
          <div
            className="flex w-full min-w-0 items-center gap-1.5 max-w-full overflow-x-auto spark-scroll-fade py-0.5"
            role="group"
            aria-label="Status filters"
          >
            {STATUS_FILTERS.map((f) => {
              const n = trackerStatusCount(f.key, counts, total);
              const active = f.key === activeStatus;
              const isPendingFilter = f.key === "pending";
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateStatusFilter(f.key)}
                  className={
                    isPendingFilter && active
                      ? "chip chip-orange !text-xs whitespace-nowrap shrink-0 tab-num cursor-pointer"
                      : "chip chip-muted !text-xs whitespace-nowrap shrink-0 tab-num cursor-pointer"
                  }
                  style={
                    active
                      ? isPendingFilter
                        ? {
                            borderColor: "var(--spark-orange)",
                            color: "var(--spark-orange)",
                            background: "color-mix(in srgb, var(--spark-orange) 12%, transparent)",
                          }
                        : {
                            borderColor: "var(--spark-text)",
                            color: "var(--spark-text)",
                            background: "var(--spark-selected-bg)",
                          }
                      : {
                          borderColor: "var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                          background: "transparent",
                        }
                  }
                >
                  {f.dotColor ? (
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: f.dotColor }}
                    />
                  ) : null}
                  <span>
                    {f.label} · {n}
                  </span>
                </button>
              );
            })}
          </div>
        </SparkFilterBar>

        {/* Single compact row of inline popover filter triggers (HubSpot + Deputy pattern). */}
        <div
          id="tracker-more-filters"
          hidden={!refineOpen}
          className="spark-inline-filter-row"
          role="toolbar"
          aria-label="Refine filters"
        >
          {refineMounted || refineOpen ? (
            <Suspense fallback={null}>
              <TrackerFilterPopover
                label="When"
                value={dateRange}
                onChange={(v) => updateDateRangeFilter(v as TrackerDateRange)}
                options={[
                  { value: "all", label: "All dates" },
                  { value: "next7", label: "Next 7 days" },
                  { value: "next30", label: "Next 30 days" },
                  { value: "next90", label: "Next 90 days" },
                  { value: "month", label: "This month" },
                  { value: "past7", label: "Past 7 days" },
                  { value: "past30", label: "Past 30 days" },
                  ...(dateRange === "custom" && customRange
                    ? [
                        {
                          value: "custom",
                          label: `Custom · ${customRange.startDate} → ${customRange.endDate}`,
                        },
                      ]
                    : []),
                ]}
              />
              <TrackerFilterPopover
                label="Market"
                value={marketFilter}
                searchable
                onChange={updateMarketFilter}
                options={[
                  { value: "all", label: "All markets" },
                  ...markets.map((m) => ({ value: m, label: m })),
                ]}
              />
              {tenantId ? (
                <div
                  onPointerDown={() => setNeedPlanRoster(true)}
                  onFocusCapture={() => setNeedPlanRoster(true)}
                >
                  <TrackerFilterPopover
                    label="Plan"
                    value={planId ?? "all"}
                    searchable
                    onChange={(v) => setPlanFilter(v === "all" ? null : v)}
                    options={[
                      { value: "all", label: "All plans" },
                      ...planList.map((p) => ({
                        value: p.id,
                        label: p.name,
                        count: p.requestCount,
                      })),
                    ]}
                    footer={
                      planId ? (
                        <Link
                          to={`/plans/${planList.find((p) => p.id === planId)?.uuid ?? ""}`}
                          className="font-semibold hover:underline"
                          style={{ color: "var(--spark-lime)" }}
                        >
                          Open selected plan ↗
                        </Link>
                      ) : (
                        <Link
                          to={torchProgram ? "/field-marketing" : "/plans"}
                          className="hover:underline"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          Manage plans ↗
                        </Link>
                      )
                    }
                  />
                </div>
              ) : null}
              <TrackerFilterPopover
                label="Staffing"
                value={schedulingFilter}
                onChange={setSchedulingFilter}
                options={[
                  { value: "all", label: "All staffing" },
                  { value: "already_scheduled", label: "Already scheduled" },
                  { value: "needs_scheduling", label: "Needs scheduling" },
                  { value: STAFFING_UNSTAFFED, label: "No ambassador assigned" },
                  { value: STAFFING_STAFFED, label: "Ambassador assigned" },
                ]}
              />
              <TrackerFilterPopover
                label="Recap"
                value={recapFilter}
                onChange={(v) =>
                  startFilterTransition(() =>
                    setRecapFilter(v as TrackerRecapFilter),
                  )
                }
                options={[
                  { value: "all", label: "All recaps" },
                  { value: "due", label: "Recap due" },
                  { value: "submitted", label: "Recap submitted" },
                  { value: "none", label: "No recap owed yet" },
                ]}
              />
              {tenantId ? (
                <div
                  onPointerDown={() => setNeedRmmRoster(true)}
                  onFocusCapture={() => setNeedRmmRoster(true)}
                >
                  <TrackerFilterPopover
                    label="RMM"
                    value={rmmFilter}
                    searchable
                    onChange={setRmmFilter}
                    options={[
                      { value: "all", label: "All RMMs" },
                      ...rmmList.map((r) => ({ value: r.id, label: r.name })),
                    ]}
                  />
                </div>
              ) : null}
              <TrackerFilterPopover
                label="Type"
                value={typeFilter}
                searchable
                onChange={setTypeFilter}
                options={[
                  { value: "all", label: "All types" },
                  ...availableTypes.map((t) => ({ value: t, label: t })),
                ]}
              />
              <TrackerFilterPopover
                label="Sort"
                value={sortMode}
                defaultValue="date-desc"
                onChange={(v) =>
                  startFilterTransition(() =>
                    setSortMode(v as TrackerHeaderSortMode),
                  )
                }
                options={[
                  { value: "date-desc", label: "Date · newest" },
                  { value: "date-asc", label: "Date · oldest" },
                  { value: "venue", label: "Venue · A → Z" },
                  { value: "venue-desc", label: "Venue · Z → A" },
                  { value: "status", label: "Status · urgency" },
                  { value: "status-desc", label: "Status · completed first" },
                ]}
              />
              <LeafTabs
                ariaLabel="Group tracker rows"
                value={groupBy}
                onChange={setGroupBy}
                options={[
                  { key: "none", label: "Flat" },
                  { key: "date", label: "By date" },
                  { key: "rmm", label: "By RMM" },
                ]}
              />
              <DuplicateEventsButton />
              {refineActiveCount > 0 ? (
                <button
                  type="button"
                  onClick={clearRefineFilters}
                  className="spark-inline-filter-trigger"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <X size={12} strokeWidth={2} aria-hidden="true" />
                  <span>Clear</span>
                  <span className="spark-inline-filter-badge tab-num">
                    {refineActiveCount}
                  </span>
                </button>
              ) : null}
            </Suspense>
          ) : null}
        </div>
        {isFilterPending ? (
          <div className="spark-transition-hairline mt-1" aria-hidden />
        ) : null}
        </div>

        {planId ? (
          <div
            className="spark-card px-4 py-3 flex flex-wrap items-center justify-between gap-2"
            style={{
              borderColor: "rgba(var(--spark-accent-rgb),0.35)",
              background: "rgba(var(--spark-accent-rgb),0.06)",
            }}
          >
            <p
              className="mono text-xs"
              style={{
                letterSpacing: "0.14em",
                color: "var(--spark-ok-ink)",
              }}
            >
              PLAN FILTER · SHOWING REQUESTS ON THIS ACTIVATION PLAN
            </p>
            <div className="flex gap-2">
              <Link
                to={torchProgram ? "/field-marketing" : "/plans"}
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                }}
              >
                {torchProgram ? "Plans" : "All plans"}
              </Link>
              <button
                type="button"
                onClick={clearPlanFilter}
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                }}
              >
                × CLEAR
              </button>
            </div>
          </div>
        ) : null}

        {/* Deferred catalog loaders: mount ONLY when the filter popover, Notes
            @-mention panel, or bulk plan-attach bar is open, or when an active
            URL/filter parameter (`rmm`, `plan`, `assignee`) needs label lookup. */}
        {(() => {
          const hasRmmParam = Boolean(searchParams.get("rmm"));
          const hasAssigneeParam = Boolean(searchParams.get("assignee"));
          const shouldLoadRmmRoster =
            Boolean(tenantId) &&
            (moreFiltersOpen ||
              needRmmRoster ||
              rmmFilter !== "all" ||
              needAdminRoster ||
              hasRmmParam ||
              hasAssigneeParam);
          const shouldLoadPlanRoster =
            Boolean(tenantId) &&
            (moreFiltersOpen ||
              needPlanRoster ||
              Boolean(planId) ||
              (isAdmin && selectedIds.size > 0));
          const shouldLoadAdminRoster =
            Boolean(tenantId) && (needAdminRoster || hasAssigneeParam);

          return (
            <>
              {shouldLoadRmmRoster && tenantId ? (
                <ErrorBoundary fallback={null}>
                  <Suspense fallback={null}>
                    <RmmRosterLoader tenantId={tenantId} onRmms={setRmmList} />
                  </Suspense>
                </ErrorBoundary>
              ) : null}
              {shouldLoadPlanRoster && tenantId ? (
                <ErrorBoundary fallback={null}>
                  <Suspense fallback={null}>
                    <PlanRosterLoader tenantId={tenantId} onPlans={setPlanList} />
                  </Suspense>
                </ErrorBoundary>
              ) : null}
              {shouldLoadAdminRoster && tenantId ? (
                <ErrorBoundary fallback={null}>
                  <Suspense fallback={null}>
                    <AdminMentionablesLoader
                      tenantId={tenantId}
                      onLoaded={setAdminList}
                    />
                  </Suspense>
                </ErrorBoundary>
              ) : null}
            </>
          );
        })()}

        {(() => {
          const trackerDataSection = (
            <>
              {tenantId && (
                <Suspense fallback={null}>
                  <TrackerStatusCountsLoader
                    tenantId={tenantId}
                    search={search}
                    rmmFilter={rmmFilter}
                    dateRange={dateRange}
                    customRange={customRange}
                    marketFilter={marketFilter}
                    schedulingFilter={schedulingFilter}
                    planId={planId}
                    territoryScope={territoryScope}
                    refreshKey={refetchTick}
                    onCounts={handleCounts}
                    onMarkets={setMarkets}
                  />
                </Suspense>
              )}

              {rowsReady &&
              (visibleRows.length > 0 ||
                recapFilter !== "all" ||
                schedulingFilter === STAFFING_UNSTAFFED) ? (
                <div
                  data-testid="tracker-slice-summary-strip"
                  role="region"
                  aria-label="Filtered schedule summary"
                  className="spark-tracker-slice-bar"
                >
                  <div className="spark-tracker-slice-metrics">
                    <span
                      className="mono text-xs uppercase tracking-[0.14em]"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Slice · {sliceScopeText}
                    </span>
                    <span className="spark-tracker-slice-sep" aria-hidden="true" />
                    <span
                      data-testid="tracker-slice-booked-pending"
                      className="inline-flex flex-wrap items-center gap-1.5"
                    >
                      <span>
                        <strong
                          className="tab-num font-semibold"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {sliceSummary.bookedCount.toLocaleString("en-US")}
                        </strong>{" "}
                        booked
                      </span>
                      <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
                        ·
                      </span>
                      <span>
                        <strong
                          className="tab-num font-semibold"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {sliceSummary.pendingCount.toLocaleString("en-US")}
                        </strong>{" "}
                        pending
                      </span>
                      {sliceSummary.completedCount > 0 ? (
                        <>
                          <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
                            ·
                          </span>
                          <span>
                            <strong
                              className="tab-num font-semibold"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {sliceSummary.completedCount.toLocaleString("en-US")}
                            </strong>{" "}
                            done
                          </span>
                        </>
                      ) : null}
                    </span>
                    <span className="spark-tracker-slice-sep" aria-hidden="true" />
                    <button
                      type="button"
                      data-testid="tracker-slice-unstaffed-btn"
                      aria-pressed={schedulingFilter === STAFFING_UNSTAFFED}
                      onClick={() =>
                        startFilterTransition(() =>
                          setSchedulingFilter((prev) =>
                            prev === STAFFING_UNSTAFFED ? "all" : STAFFING_UNSTAFFED,
                          ),
                        )
                      }
                      title={
                        schedulingFilter === STAFFING_UNSTAFFED
                          ? "Show all staffing states"
                          : "Filter tracker to shifts with no ambassador assigned"
                      }
                      className={[
                        "spark-tracker-slice-pill",
                        schedulingFilter === STAFFING_UNSTAFFED
                          ? "is-active"
                          : sliceSummary.unstaffed72hCount > 0
                            ? "is-alert"
                            : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <strong className="tab-num font-semibold">
                        {sliceSummary.unstaffed72hCount.toLocaleString("en-US")}
                      </strong>
                      <span>
                        {isClient
                          ? "awaiting staffing ≤72h"
                          : "unstaffed ≤72h"}
                        {!isClient &&
                        sliceSummary.unstaffedUpcomingCount >
                          sliceSummary.unstaffed72hCount
                          ? ` (${sliceSummary.unstaffedUpcomingCount.toLocaleString("en-US")} upcoming)`
                          : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="tracker-slice-recap-due-btn"
                      aria-pressed={recapFilter === "due"}
                      onClick={() =>
                        startFilterTransition(() =>
                          setRecapFilter((prev) => (prev === "due" ? "all" : "due")),
                        )
                      }
                      title={
                        recapFilter === "due"
                          ? "Show all recap states"
                          : "Filter loaded slice to past activations with an overdue recap"
                      }
                      className={[
                        "spark-tracker-slice-pill",
                        recapFilter === "due"
                          ? "is-active"
                          : sliceSummary.overdueRecapsCount > 0
                            ? "is-alert"
                            : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <strong className="tab-num font-semibold">
                        {sliceSummary.overdueRecapsCount.toLocaleString("en-US")}
                      </strong>
                      <span>
                        {sliceSummary.overdueRecapsCount === 1
                          ? "overdue recap"
                          : "overdue recaps"}
                      </span>
                    </button>
                  </div>
                  <button
                    type="button"
                    data-testid="tracker-copy-dispatch-brief-btn"
                    disabled={visibleRows.length === 0}
                    onClick={() => void copyDispatchBrief()}
                    title={
                      isClient
                        ? "Copy a paste-ready schedule and recap status summary for this filtered view"
                        : "Copy a paste-ready staffing, 72h coverage, and overdue recap brief for ops or RMM threads"
                    }
                    className="spark-tracker-slice-brief-btn"
                  >
                    {briefCopied ? (
                      <Check size={12.5} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={12.5} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    <span>
                      {briefCopied
                        ? "Brief copied"
                        : isClient
                          ? "Copy Schedule Brief"
                          : "Copy Dispatch Brief"}
                    </span>
                  </button>
                </div>
              ) : null}

              {/* Table */}
              <Suspense
                fallback={<TrackerTableSkeleton selectionEnabled={isAdmin} />}
              >
                <div
                  className={
                    isFilterPending
                      ? "spark-pending-dim opacity-75 transition-opacity"
                      : "transition-opacity"
                  }
                >
                <MasterTrackerInner
                  listRefreshKey={refetchTick}
                  activeStatus={activeStatus}
                  search={search}
                  rmmFilter={rmmFilter}
                  typeFilter={typeFilter}
                  groupBy={groupBy}
                  dateRange={dateRange}
                  customRange={customRange}
                  sortMode={sortMode}
                  onSortColumn={handleSortColumn}
                  marketFilter={marketFilter}
                  schedulingFilter={schedulingFilter}
                  recapFilter={recapFilter}
                  planId={planId}
                  territoryScope={territoryScope}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                  onToggleSelectAllVisible={toggleSelectAllVisible}
                  selectionEnabled={isAdmin}
                  kbdHintsOpen={kbdHintsOpen}
                  hasActiveFilters={
                    activeStatus !== "all" ||
                    Boolean(search.trim()) ||
                    refineActiveCount > 0
                  }
                  blockingOverlayOpen={
                    sheetMenuOpen ||
                    editingSheet ||
                    cancelDemoOpen ||
                    Boolean(
                      cloneSource || assignBaSource || postBoardSource || deleteSource,
                    )
                  }
                  rowEdits={rowEdits}
                  onRowPatched={handleRowPatched}
                  mentionables={[
                    ...rmmList,
                    ...(adminList.length > 0 ? adminList : ADMIN_ROSTER_FALLBACK),
                  ]}
                  onNotesOpened={() => setNeedAdminRoster(true)}
                  onVisibleRowsChange={handleVisibleRowsChange}
                  onTypesChange={setAvailableTypes}
                  onClone={(row) =>
                    setCloneSource({
                      id: row.uuid,
                      label: `${row.venue || "Request"} · ${row.dateLabel}`,
                    })
                  }
                  onAssignBa={(row) => {
                    if (row.eventId)
                      setAssignBaSource({
                        eventId: row.eventId,
                        eventDate: row.eventDate,
                        eventAddress: row.eventAddress,
                      });
                  }}
                  onPostBoard={(row) => {
                    if (row.eventId)
                      setPostBoardSource({
                        eventId: row.eventId,
                        eventName: row.venue ?? null,
                      });
                  }}
                  onDelete={(row) =>
                    setDeleteSource({
                      id: row.id,
                      label: `${row.venue || "Request"} · ${row.dateLabel}`,
                    })
                  }
                />
                </div>
              </Suspense>
            </>
          );

          if (!tenantId) return trackerDataSection;
          return (
            <ErrorBoundary key={tenantId} fallback={trackerDataSection}>
              <Suspense
                fallback={<TrackerTableSkeleton selectionEnabled={isAdmin} />}
              >
                <MasterTrackerOverviewHydrator
                  tenantId={tenantId}
                  activeStatus={activeStatus}
                  search={search}
                  rmmFilter={rmmFilter}
                  dateRange={dateRange}
                  customRange={customRange}
                  sortMode={sortMode}
                  marketFilter={marketFilter}
                  schedulingFilter={schedulingFilter}
                  planId={planId}
                  territoryScope={territoryScope}
                  refreshKey={refetchTick}
                >
                  {trackerDataSection}
                </MasterTrackerOverviewHydrator>
              </Suspense>
            </ErrorBoundary>
          );
        })()}

        {/* Unified bottom-centered floating selection pill (zero layout shift) */}
        {isAdmin && selectedIds.size > 0 ? (
          <Suspense
            fallback={
              <div
                className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
                role="region"
                aria-label="Bulk actions for selected events"
              >
                <div className="spark-floating-bulk-pill">
                  <span className="spark-floating-bulk-count tab-num">
                    {selectedIds.size} selected
                  </span>
                </div>
              </div>
            }
          >
            <TrackerBulkBar
              rows={visibleRows
                .filter((r) => selectedIds.has(r.id))
                .map((r) => ({ id: r.id, statusSlug: r.statusSlug, eventId: r.eventId }))}
              onClear={clearSelection}
              onDone={() => {
                clearSelection();
                bumpRefetch();
              }}
              planSlot={
                tenantId ? (
                  <Suspense fallback={null}>
                    <TrackerPlanAttachBar
                      embedded
                      tenantId={tenantId}
                      planId={planId}
                      selectedIds={[...selectedIds]}
                      onClear={clearSelection}
                      onDone={() => {
                        clearSelection();
                        bumpRefetch();
                      }}
                    />
                  </Suspense>
                ) : null
              }
            />
          </Suspense>
        ) : null}
      </div>

      {/* Bulk-clone modal — triggered by the ⎘ CLONE row action.
          Reuses the source request's venue / BAs / RMM / type and
          stamps N new requests with the dates the user enters. */}
      {cloneSource && (
        <Suspense fallback={null}>
          <BulkCloneModal
            sourceRequestId={cloneSource.id}
            sourceLabel={cloneSource.label}
            onClose={() => setCloneSource(null)}
            onCloned={() => {
              setCloneSource(null);
              bumpRefetch();
            }}
          />
        </Suspense>
      )}

      {/* Assign-BA modal — triggered by the ✚ ASSIGN BA row action.
          Reuses the shared InviteBAModal so the admin can pick a BA
          and fire a shift offer for this row's event. */}
      {assignBaSource && (
        // InviteBAModal loads the BA list via useLazyLoadQuery (it suspends).
        // Without a Suspense boundary here the whole page blanks while it
        // loads; the boundary keeps the suspension local to the modal.
        <Suspense
          fallback={
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center"
              style={{
                background: "rgba(var(--spark-bg-rgb),0.7)",
                backdropFilter: "blur(8px)",
              }}
            >
              <span
                className="mono text-xs"
                style={{ letterSpacing: "0.16em", color: "var(--spark-text-secondary)" }}
              >
                LOADING BAs…
              </span>
            </div>
          }
        >
          <InviteBAModal
            eventId={assignBaSource.eventId}
            eventDate={assignBaSource.eventDate}
            eventAddress={assignBaSource.eventAddress}
            onClose={() => setAssignBaSource(null)}
            onInvited={() => {
              setAssignBaSource(null);
              // Refetch so the row shows the newly assigned BA.
              bumpRefetch();
            }}
          />
        </Suspense>
      )}

      {/* Post-to-board modal — triggered by the 📣 POST TO BOARD row
          action. Posts this row's event job to the public BA board via
          the postEventToBoard mutation so any eligible BA can apply. */}
      {postBoardSource && (
        <Suspense fallback={null}>
          <PostToBoardModal
            eventId={postBoardSource.eventId}
            eventName={postBoardSource.eventName}
            onClose={() => setPostBoardSource(null)}
            onPosted={() => {
              setPostBoardSource(null);
              bumpRefetch();
            }}
          />
        </Suspense>
      )}

      {/* Delete-gig confirm modal — triggered by the 🗑 DELETE row action.
          Soft-deletes the request via deleteRequest, then refetches so the
          row drops off the tracker immediately. */}
      {deleteSource && (
        <Suspense fallback={null}>
          <DeleteRequestModal
            requestId={deleteSource.id}
            label={deleteSource.label}
            onClose={() => setDeleteSource(null)}
            onDeleted={() => {
              setDeleteSource(null);
              bumpRefetch();
            }}
          />
        </Suspense>
      )}

      {/* Linked-sheet config modal. URL persists per-tenant in
          localStorage. Backend round-trip lands when the sheets-
          sync integration ships. */}
      {editingSheetMounted || editingSheet ? (
        <Suspense fallback={null}>
          <SparkOverlay
            open={editingSheet}
            onClose={() => setEditingSheet(false)}
            saving={savingSheet}
            size="md"
            label="Linked Google Sheet"
          >
            <p className="label-mini mb-1">Linked Google Sheet</p>
            <h2
              className="display text-xl font-semibold"
              style={{ letterSpacing: "-0.025em" }}
            >
              Tie this brand to a Sheet
            </h2>
            <p
              className="text-sm mt-2"
              style={{ color: "var(--spark-text-secondary)", lineHeight: 1.55 }}
            >
              Paste the full Google Sheets URL for this brand's
              tracker. The whole team will see the deep-link in the
              tracker header. To push fresh data to the sheet, use{" "}
              <strong>Export CSV</strong> and File → Import in Sheets.
              Auto-append status (last sync, errors) lives in{" "}
              <Link to="/settings" className="underline" style={{ color: "var(--spark-lime)" }}>
                Settings
              </Link>
              .
            </p>
            <input
              autoFocus
              type="url"
              value={sheetDraft}
              onChange={(e) => setSheetDraft(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/.../edit"
              className="spark-input w-full mt-4 px-3 py-2 text-sm"
              style={{
                borderRadius: "var(--spark-radius-control, 8px)",
              }}
            />
            {sheetDraft && !sheetDraft.includes("docs.google.com") && (
              <p
                className="text-xs mt-2"
                style={{
                  color: "var(--spark-orange)",
                }}
              >
                That doesn't look like a Google Sheets URL.
              </p>
            )}
            <div className="flex justify-between gap-2 mt-5 flex-wrap">
              {linkedSheetUrl && (
                <SparkGhostButton
                  disabled={savingSheet}
                  onClick={() => {
                    void saveLinkedSheet("").then((ok) => {
                      if (ok) {
                        setSheetDraft("");
                        setEditingSheet(false);
                      }
                    });
                  }}
                  style={{ color: "var(--spark-orange)" }}
                >
                  Remove link
                </SparkGhostButton>
              )}
              <div className="flex gap-2 ml-auto">
                <SparkGhostButton
                  disabled={savingSheet}
                  onClick={() => setEditingSheet(false)}
                >
                  Cancel
                </SparkGhostButton>
                <SparkPrimaryButton
                  disabled={savingSheet}
                  onClick={() => {
                    void saveLinkedSheet(sheetDraft).then((ok) => {
                      if (ok) setEditingSheet(false);
                    });
                  }}
                >
                  {savingSheet ? "Saving…" : "Save link"}
                </SparkPrimaryButton>
              </div>
            </div>
          </SparkOverlay>
        </Suspense>
      ) : null}
      {cancelDemoOpen && (
        <Suspense fallback={null}>
          <CancelDemoDialog
            open={cancelDemoOpen}
            onClose={() => setCancelDemoOpen(false)}
            onSent={bumpRefetch}
          />
        </Suspense>
      )}
    </Layout>
  );
}

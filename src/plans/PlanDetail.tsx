/**
 * Multi-Channel Activation Plan detail — central campaign hub:
 * inline stage switcher, tidy primary action bar + More menu, FusedKpiHeaderBand,
 * channel-aware pipeline & health, slide-over PlanFormSheet edit drawer,
 * 3-mode AddPlanActivationSheet, actionable Roster (with inline Case Drop Ship /
 * Deliver + tracking numbers & instant Approve), Calendar, Map, and Results & Proof.
 */

import React, {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toSafeExternalHref, toSafeHref } from "@/utils/safeUrl";
import {
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import {
  ArrowUpDown,
  BarChart3,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileBarChart2,
  Image as ImageIcon,
  Link2,
  List,
  Map as MapIcon,
  MoreHorizontal,
  PackageCheck,
  Pencil,
  Plus,
  QrCode,
  Trash2,
  Truck,
  Users,
} from "lucide-react";
import Layout from "@/layout/Layout";
const SparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import { caseDropPublicUrl } from "@/utils/publicHosts";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import { ActivationPlanQuery } from "@/api/queries/ActivationPlanQuery";
import type { ActivationPlanQuery as ActivationPlanQueryType } from "@api/queries/__generated__/ActivationPlanQuery.graphql";
import { PlanRequestsQuery } from "@/api/queries/PlanRequestsQuery";
import type { PlanRequestsQuery as PlanRequestsQueryType } from "@api/queries/__generated__/PlanRequestsQuery.graphql";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import { UpdateActivationPlanMutation } from "@/api/mutations/UpdateActivationPlanMutation";
import type { UpdateActivationPlanMutation as UpdateActivationPlanMutationType } from "@api/mutations/__generated__/UpdateActivationPlanMutation.graphql";
import { DeleteActivationPlanMutation } from "@/api/mutations/DeleteActivationPlanMutation";
import type { DeleteActivationPlanMutation as DeleteActivationPlanMutationType } from "@api/mutations/__generated__/DeleteActivationPlanMutation.graphql";
import { AttachRequestsToPlanMutation } from "@/api/mutations/AttachRequestsToPlanMutation";
import type { AttachRequestsToPlanMutation as AttachRequestsToPlanMutationType } from "@api/mutations/__generated__/AttachRequestsToPlanMutation.graphql";
import { DetachRequestsFromPlanMutation } from "@/api/mutations/DetachRequestsFromPlanMutation";
import type { DetachRequestsFromPlanMutation as DetachRequestsFromPlanMutationType } from "@api/mutations/__generated__/DetachRequestsFromPlanMutation.graphql";
import { ApprovePlanPendingRequestsMutation } from "@/api/mutations/ApprovePlanPendingRequestsMutation";
import type { ApprovePlanPendingRequestsMutation as ApprovePlanPendingRequestsMutationType } from "@api/mutations/__generated__/ApprovePlanPendingRequestsMutation.graphql";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import { UpdatePlanStopMutation } from "@/api/mutations/UpdatePlanStopMutation";
import type { UpdatePlanStopMutation as UpdatePlanStopMutationType } from "@api/mutations/__generated__/UpdatePlanStopMutation.graphql";
import ActivationPlanPipelineStrip from "@/plans/ActivationPlanPipelineStrip";
import type { PlanScheduleRow } from "@/plans/PlanCalendarAndMap";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  PLAN_STAGES,
  classifyRequestChannelClient,
  computePlanRunRateCallout,
  extractTrackingNote,
  normalizeStageKey,
  parseCasesCount,
  targetUnitLabelForChannels,
  type PlanChannelKey,
  type PlanStageKey,
} from "@/plans/planChannels";
import {
  formatShiftWindowLabel,
  parsePlanStaffingBrief,
} from "@/plans/planFormTypes";
import {
  formatPlanWindow,
  isPureCaseDropChannels,
  planHealthForChannels,
  planWindowKind,
} from "@/plans/planHealth";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import type { FusedKpiTabItem } from "@/components/charts/fusedKpiTabs";
import { LeafTabs } from "@/motion/LeafTabs";
import { requestDateKey } from "@/lib/requestDateKey";
import {
  stepQuickPeekIndex,
  type QuickPeekItem,
} from "@/requests/quickPeekNav";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { SparkIllustration } from "@/shared/SparkIllustration";
import SparkPrimaryButton, {
  SparkPrimaryLink,
} from "@/shared/SparkPrimaryButton";
import { SparkGhostButton } from "@/shared/SparkGhostButton";
import {
  buildPlanBriefText,
  buildPlanStopsCsv,
  type PlanStopBriefRow,
} from "@/plans/planDetailBriefHelpers";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import {
  US_STATE_CODES,
  extractStateCodeFromAddress,
} from "@/shared/usStates";
import "@/plans/plans.css";

const BuyerProofPackSheet = lazy(
  () => import("@/components/pages/reports/BuyerProofPackSheet"),
);
const SparkSheet = lazy(() => import("@/shared/SparkSheet"));
const LazyQrCodeCanvas = lazy(() => import("@/shared/LazyQrCodeCanvas"));
const AddPlanActivationSheet = lazy(
  () => import("@/plans/AddPlanActivationSheet"),
);
const PlanFormSheet = lazy(() => import("@/plans/PlanFormSheet"));
const PlanCalendarView = lazy(() =>
  import("@/plans/PlanCalendarAndMap").then((m) => ({
    default: m.PlanCalendarView,
  })),
);
const PlanCoverageMapView = lazy(() =>
  import("@/plans/PlanCalendarAndMap").then((m) => ({
    default: m.PlanCoverageMapView,
  })),
);
const PlanResultsTab = lazy(() => import("@/plans/PlanResultsTab"));
const RequestQuickPeekSheet = lazy(
  () => import("@/requests/RequestQuickPeekSheet"),
);

type PlanRequestNode = NonNullable<
  NonNullable<
    NonNullable<PlanRequestsQueryType["response"]["requests"]>["edges"]
  >[number]
>["node"];

const PLAN_STOPS_PAGE_SIZE = 200;
const PLAN_STOPS_AUTO_EXTRA_PAGES = 10;
const PLAN_OWNERS_MAX_PAGES = 10;

const PLAN_REQUESTS_CURSOR_PROBE_GQL = `
  query PlanRequestsCursorProbe($first: Int, $filters: RequestFiltersInput) {
    requests(first: $first, filters: $filters) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const PLAN_REQUESTS_PAGE_GQL = `
  query PlanRequestsCursorPage(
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
        node {
          id
          uuid
          name
          date
          startTime
          endTime
          address
          coordinates
          casesToBeShipped
          onsitePoc
          baCount
          loadInTime
          eventAssetsNeeded
          additionalTeamDetails
          notes
          caseDropProofToken
          carrierTrackingUrl
          caseDropDeliveryProof {
            confirmedAt
            recipientName
            note
            photoUrl
          }
          retailerName
          productNames
          schedulingStatus
          recapEventUuid
          timezone {
            code
          }
          status {
            id
            name
            slug
          }
          retailer {
            id
            name
          }
          location {
            id
            name
          }
          state {
            id
            code
          }
          requestType {
            id
            name
          }
          event {
            id
            date
            assignedAmbassadorsCount
            confirmedAmbassadorsCount
          }
          recapsFiledCount
        }
      }
    }
  }
`;

type PlanRequestsCursorProbePayload = {
  requests?: {
    totalCount?: number | null;
    pageInfo?: {
      hasNextPage?: boolean | null;
      endCursor?: string | null;
    } | null;
  } | null;
};

type PlanRequestsCursorPagePayload = {
  requests?: {
    totalCount?: number | null;
    pageInfo?: {
      hasNextPage?: boolean | null;
      endCursor?: string | null;
    } | null;
    edges?: ReadonlyArray<{
      readonly node?: NonNullable<PlanRequestNode> | null;
    } | null> | null;
  } | null;
};

type DetailTab = "schedule" | "results";
type ScheduleViewMode = "roster" | "calendar" | "map";
type ChannelFilter = "all" | PlanChannelKey;
type StatusFilter = "all" | "pending" | "approved" | "scheduled" | "done";

/**
 * Extracts deduplicated 2-letter US state codes from activation plan market labels
 * (e.g. `"Phoenix, AZ"` -> `"AZ"`, `"TX"` -> `"TX"`, `"NY / NJ"` -> `["NY", "NJ"]`).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function extractPlanMarketStateCodes(
  markets: readonly (string | null | undefined)[] | null | undefined,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const pushCode = (code: string) => {
    if (US_STATE_CODES.has(code) && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  };
  for (const raw of markets ?? []) {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) continue;
    const direct = trimmed.toUpperCase();
    if (/^[A-Z]{2}$/.test(direct)) {
      pushCode(direct);
      continue;
    }
    const fromAddr = extractStateCodeFromAddress(trimmed);
    if (fromAddr) {
      pushCode(fromAddr);
      continue;
    }
    for (const seg of trimmed.split(/[,/|()-]+/)) {
      const clean = seg.trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(clean)) {
        pushCode(clean);
      }
    }
  }
  return out;
}

export interface PlanWaveHrefInput {
  planId?: string | null;
  planUuid?: string | null;
  remainingCount: number;
  focusRetailers?: readonly (string | null | undefined)[] | null;
  markets?: readonly (string | null | undefined)[] | null;
}

/**
 * Builds the scoped Account Map Wave URL for scheduling remaining plan stops,
 * carrying plan context, wave count, focus retailers, and market state codes.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildPlanWaveHref(input: PlanWaveHrefInput): string {
  const count = Math.max(
    1,
    Math.min(50, Math.round(input.remainingCount || 1)),
  );
  const planKey = (input.planId || input.planUuid || "").trim();
  const params: string[] = [
    `planId=${encodeURIComponent(planKey)}`,
    `waveCount=${count}`,
    "openSheet=1",
    "planWave=1",
    `count=${count}`,
  ];
  const retailers = (input.focusRetailers ?? [])
    .map((r) => (r ?? "").trim())
    .filter(Boolean);
  if (retailers.length > 0) {
    params.push(`retailers=${encodeURIComponent(retailers.join(","))}`);
    if (retailers.length === 1) {
      params.push(`retailer=${encodeURIComponent(retailers[0])}`);
    }
  }
  const states = extractPlanMarketStateCodes(input.markets);
  if (states.length > 0) {
    params.push(`states=${encodeURIComponent(states.join(","))}`);
  }
  return `/account-map?${params.join("&")}`;
}

const PlanScheduleSkeleton: React.FC = () => (
  <div
    className="space-y-4"
    aria-busy="true"
    aria-label="Loading schedule"
    data-testid="plan-schedule-skeleton"
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="spark-skeleton skeleton-block h-8 w-44 rounded-lg" />
        <div className="spark-skeleton skeleton-block h-8 w-24 rounded-full" />
        <div className="spark-skeleton skeleton-block h-8 w-24 rounded-full" />
      </div>
      <div className="spark-skeleton skeleton-block h-8 w-36 rounded-lg" />
    </div>
    <div className="space-y-2.5">
      {[0, 1, 2, 3, 4].map((idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 py-3"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="spark-skeleton skeleton-block h-4 w-56 max-w-full rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-36 rounded" />
          </div>
          <div className="spark-skeleton skeleton-block h-5 w-20 rounded-full shrink-0" />
          <div className="spark-skeleton skeleton-block h-4 w-24 rounded shrink-0 hidden sm:block" />
        </div>
      ))}
    </div>
  </div>
);

const PlanResultsFallbackSkeleton: React.FC = () => (
  <div
    className="space-y-6"
    aria-busy="true"
    aria-label="Loading campaign results"
    data-testid="plan-results-skeleton"
  >
    <div className="spark-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1.5">
          <div className="spark-skeleton skeleton-block h-4 w-44 rounded" />
          <div className="spark-skeleton skeleton-block h-3 w-64 rounded" />
        </div>
        <div className="flex items-center gap-2">
          <div className="spark-skeleton skeleton-block h-8 w-36 rounded-lg" />
          <div className="spark-skeleton skeleton-block h-8 w-28 rounded-lg" />
        </div>
      </div>
    </div>
    <div className="spark-card overflow-hidden">
      <div
        className="grid grid-cols-2 lg:grid-cols-5 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3.5 space-y-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
            <div className="spark-skeleton skeleton-block h-7 w-20 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-32 rounded" />
          </div>
        ))}
      </div>
    </div>
    <div className="grid lg:grid-cols-2 gap-5">
      {[0, 1].map((col) => (
        <div key={col} className="spark-card p-5 sm:p-6 space-y-3">
          <div className="spark-skeleton skeleton-block h-4 w-40 rounded" />
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-3 py-2"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <div className="spark-skeleton skeleton-block h-3.5 w-36 rounded" />
              <div className="spark-skeleton skeleton-block h-3.5 w-20 rounded" />
            </div>
          ))}
        </div>
      ))}
    </div>
  </div>
);

const PlanDetailSkeleton: React.FC = () => (
  <div
    className="plans-shell space-y-6"
    aria-busy="true"
    aria-label="Loading plan"
    data-testid="plan-detail-skeleton"
  >
    <div className="space-y-3">
      <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
      <div className="spark-skeleton skeleton-block h-8 w-72 max-w-full rounded" />
      <div className="spark-skeleton skeleton-block h-4 w-96 max-w-full rounded" />
      <div className="flex flex-wrap gap-2 pt-1">
        <div className="spark-skeleton skeleton-block h-9 w-36 rounded-lg" />
        <div className="spark-skeleton skeleton-block h-9 w-24 rounded-lg" />
        <div className="spark-skeleton skeleton-block h-9 w-28 rounded-lg" />
      </div>
    </div>
    <div className="spark-card overflow-hidden">
      <div
        className="grid grid-cols-2 lg:grid-cols-5 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3.5 space-y-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-20 rounded" />
            <div className="spark-skeleton skeleton-block h-7 w-16 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-28 rounded" />
          </div>
        ))}
      </div>
      <div className="p-5 sm:p-6 space-y-3">
        <div className="spark-skeleton skeleton-block h-3 w-full rounded-full" />
        <div className="spark-skeleton skeleton-block h-12 w-full rounded-xl" />
      </div>
    </div>
    <div className="spark-card p-5 sm:p-6">
      <PlanScheduleSkeleton />
    </div>
  </div>
);

const STAGE_ORDER: readonly PlanStageKey[] = [
  "draft",
  "proposed",
  "active",
  "completed",
];

const WINDOW_LABEL: Record<string, string> = {
  upcoming: "Upcoming",
  active: "Active",
  past: "Past",
  undated: "No dates",
};

function venueLabel(r: NonNullable<PlanRequestNode>): string {
  return (
    r.retailer?.name ||
    r.retailerName ||
    r.location?.name ||
    r.name ||
    r.address ||
    "—"
  );
}

function statusDisplayForRow(
  slug: string,
  rawName: string | null | undefined,
  isDrop: boolean,
): { label: string; color: string; bg: string } {
  const s = slug.toLowerCase();
  if (s === "done") {
    return {
      label: isDrop ? "Delivered" : rawName || "Done",
      color: "var(--spark-ok-ink)",
      bg: "var(--spark-ok-bg)",
    };
  }
  if (s === "scheduled") {
    return {
      label: isDrop ? "Shipped" : rawName || "Scheduled",
      color: "var(--spark-info-ink)",
      bg: "var(--spark-info-bg)",
    };
  }
  if (s === "approved") {
    return {
      label: isDrop ? "Ready to ship" : rawName || "Approved",
      color: "var(--spark-ok-ink)",
      bg: "var(--spark-ok-bg)",
    };
  }
  if (s === "pending" || s === "queue") {
    return {
      label: rawName || "Pending",
      color: "var(--spark-flag-ink)",
      bg: "rgba(239, 90, 42, 0.13)",
    };
  }
  if (s === "declined") {
    return {
      label: rawName || "Declined",
      color: "var(--spark-danger-ink)",
      bg: "var(--spark-danger-bg)",
    };
  }
  return {
    label: rawName || slug || "—",
    color: "var(--plan-muted)",
    bg: "rgba(var(--spark-ink-rgb), 0.06)",
  };
}

function extractLocalHHMM(raw?: string | null): string {
  if (!raw) return "";
  const m = raw.match(/T(\d{2}:\d{2})/);
  return m ? m[1] : "";
}

function toQuickPeekItem(
  r: NonNullable<PlanRequestNode>,
  canApprove: boolean,
): QuickPeekItem {
  const slug = (r.status?.slug ?? "pending").toLowerCase();
  const market = [r.location?.name, r.state?.code].filter(Boolean).join(", ");
  const dateLabel = requestDateKey(r.event?.date ?? r.date) ?? "Unscheduled";
  const timeLabel =
    formatShiftWindowLabel(
      extractLocalHHMM(r.startTime),
      extractLocalHHMM(r.endTime),
    ) || null;
  const cases = parseCasesCount(r.casesToBeShipped);
  const statusNote = [
    r.baCount != null
      ? r.baCount > 0
        ? `${r.baCount} BA${r.baCount === 1 ? "" : "s"}`
        : "No Ignite BAs"
      : null,
    r.loadInTime ? `Load-in: ${r.loadInTime}` : null,
    r.eventAssetsNeeded ? `Gear: ${r.eventAssetsNeeded}` : null,
    r.additionalTeamDetails ? `BA brief: ${r.additionalTeamDetails}` : null,
    cases > 0 ? `${cases} cases` : null,
    r.onsitePoc ? `POC: ${r.onsitePoc}` : null,
    r.notes,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    uuid: r.uuid,
    id: r.id,
    reqLabel: `REQ-${r.uuid.slice(0, 4).toUpperCase()}`,
    venue: venueLabel(r),
    market: market || null,
    address: r.address || null,
    dateLabel,
    timeLabel,
    statusLabel: r.status?.name ?? (slug || "Pending"),
    statusSlug: slug,
    type: r.requestType?.name ?? null,
    skus: r.productNames ?? [],
    statusNote: statusNote || null,
    schedulingStatusLabel: r.schedulingStatus ?? null,
    eventId: r.event?.id ?? null,
    recapEventUuid: r.recapEventUuid ?? null,
    recapCount: r.recapsFiledCount ?? 0,
    assignedBaCount: r.event?.assignedAmbassadorsCount ?? 0,
    confirmedBaCount: r.event?.confirmedAmbassadorsCount ?? 0,
    fullHref: `/request/view/${r.uuid}`,
    editHref: `/request/edit/${r.uuid}`,
    canApprove: canApprove && (slug === "pending" || slug === "queue"),
  };
}

const StatusMixBar: React.FC<{
  rows: NonNullable<PlanRequestNode>[];
  pureDrop: boolean;
}> = ({ rows, pureDrop }) => {
  const segments = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const slug = (r.status?.slug ?? "pending").toLowerCase();
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
    const defs = [
      { slug: "pending", label: "Pending", color: "var(--spark-orange)" },
      { slug: "queue", label: "Queue", color: "var(--spark-amber)" },
      {
        slug: "approved",
        label: pureDrop ? "Ready to ship" : "Approved",
        color: "var(--spark-sky)",
      },
      {
        slug: "scheduled",
        label: pureDrop ? "Shipped" : "Scheduled",
        color: "var(--spark-info-ink)",
      },
      {
        slug: "done",
        label: pureDrop ? "Delivered" : "Done",
        color: "var(--spark-ok-ink)",
      },
      { slug: "declined", label: "Declined", color: "var(--spark-danger)" },
    ];
    const list = defs
      .map((d) => ({ ...d, count: counts.get(d.slug) ?? 0 }))
      .filter((d) => d.count > 0);
    const known = list.reduce((acc, s) => acc + s.count, 0);
    if (rows.length > known) {
      list.push({
        slug: "other",
        label: "Other",
        color: "var(--spark-text-meta)",
        count: rows.length - known,
      });
    }
    return list;
  }, [rows, pureDrop]);

  if (rows.length === 0) return null;

  return (
    <div className="pt-1">
      <div className="plans-status-mix" role="img" aria-label="Stop status mix">
        {segments.map((s) => (
          <div
            key={s.slug}
            className="plans-status-mix-seg"
            style={{
              flexGrow: s.count,
              background: s.color,
            }}
            title={`${s.label}: ${s.count}`}
          />
        ))}
      </div>
      <div className="plans-status-mix-legend">
        {segments.map((s) => (
          <span key={s.slug}>
            <i
              className="plans-status-mix-dot"
              style={{ background: s.color }}
              aria-hidden
            />
            {s.label} · {s.count}
          </span>
        ))}
      </div>
    </div>
  );
};

const PlanScheduleSection: React.FC<{
  planId: string;
  planUuid: string;
  startDate?: string | null;
  endDate?: string | null;
  tenantId: string;
  refreshKey: number;
  canEdit: boolean;
  pureDrop: boolean;
  primaryChannel: PlanChannelKey;
  onOpenAdd: (defaultDate?: string) => void;
  onChanged: () => void;
  onStatusRows?: (rows: NonNullable<PlanRequestNode>[]) => void;
  planName?: string;
  stageLabel?: string;
}> = ({
  planId,
  planUuid,
  planName = "Activation Plan",
  stageLabel,
  startDate,
  endDate,
  tenantId,
  refreshKey,
  canEdit,
  pureDrop,
  primaryChannel,
  onOpenAdd,
  onChanged,
  onStatusRows,
}) => {
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("roster");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchText, setSearchText] = useState("");
  const [sortKey, setSortKey] = useState<
    "date" | "venue" | "channel" | "bas" | "cases" | "status" | "recaps"
  >("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [briefCopied, setBriefCopied] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingDetach, setPendingDetach] = useState<{
    ids: string[];
    label?: string;
  } | null>(null);
  const [peekIndex, setPeekIndex] = useState<number>(-1);
  const [peekSheetMounted, setPeekSheetMounted] = useState(false);
  const [shippingRowId, setShippingRowId] = useState<string | null>(null);
  const [trackingDraft, setTrackingDraft] = useState("");
  const [trackingOnlyEdit, setTrackingOnlyEdit] = useState(false);
  const [updatingRowId, setUpdatingRowId] = useState<string | null>(null);
  const [bulkDelivering, setBulkDelivering] = useState(false);
  const [qrTarget, setQrTarget] = useState<{
    venue: string;
    address: string;
    cases: number;
    token: string;
    tracking: string | null;
    trackingUrl: string | null;
  } | null>(null);
  const [qrSheetMounted, setQrSheetMounted] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement | null>(null);

  const [staffingEditRow, setStaffingEditRow] = useState<NonNullable<PlanRequestNode> | null>(
    null,
  );
  const [staffingSheetMounted, setStaffingSheetMounted] = useState(false);
  const [editNeedsBas, setEditNeedsBas] = useState(true);
  const [editBaCount, setEditBaCount] = useState("1");
  const [editDate, setEditDate] = useState("");
  const [editStartTime, setEditStartTime] = useState("12:00");
  const [editEndTime, setEditEndTime] = useState("16:00");
  const [editLoadIn, setEditLoadIn] = useState("");
  const [editAssets, setEditAssets] = useState("");
  const [editTeamDetails, setEditTeamDetails] = useState("");
  const [editPoc, setEditPoc] = useState("");
  const [savingStaffingEdit, setSavingStaffingEdit] = useState(false);

  useEffect(() => {
    if (!openRowMenuId) return;
    const onPointerDown = () => setOpenRowMenuId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenRowMenuId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openRowMenuId]);

  const [detachCommit, detaching] =
    useMutation<DetachRequestsFromPlanMutationType>(
      DetachRequestsFromPlanMutation,
    );
  const [approveOneCommit, approvingOne] =
    useMutation<ApproveRequestMutationType>(ApproveRequestMutation);
  const [updateStopCommit] = useMutation<UpdatePlanStopMutationType>(
    UpdatePlanStopMutation,
  );

  const data = useLazyLoadQuery<PlanRequestsQueryType>(
    PlanRequestsQuery,
    {
      first: PLAN_STOPS_PAGE_SIZE,
      filters: {
        tenantId,
        activationPlanId: planId,
        dateSort: "asc",
      },
    },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `plan-reqs|${planId}|${refreshKey}`,
    },
  );

  const initialRows = useMemo(
    () =>
      data.requests?.edges
        ?.map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [],
    [data.requests?.edges],
  );

  const [extraRows, setExtraRows] = useState<NonNullable<PlanRequestNode>[]>(
    [],
  );
  const [loadingMoreStops, setLoadingMoreStops] = useState(false);
  const [hasMoreStops, setHasMoreStops] = useState(false);
  const [nextStopsCursor, setNextStopsCursor] = useState<string | null>(null);
  const [totalStopsCount, setTotalStopsCount] = useState<number | null>(null);

  // Follow cursor pages automatically whenever a national plan exceeds the
  // 200-row initial page cap so Roster, Calendar, Map & exports stay complete.
  useEffect(() => {
    let cancelled = false;
    setExtraRows([]);
    setHasMoreStops(false);
    setNextStopsCursor(null);
    setTotalStopsCount(null);

    if (initialRows.length < PLAN_STOPS_PAGE_SIZE) {
      setLoadingMoreStops(false);
      return;
    }

    setLoadingMoreStops(true);
    const filters = {
      tenantId,
      activationPlanId: planId,
      dateSort: "asc",
    };

    (async () => {
      const probe =
        await executeAuthenticatedGraphQL<PlanRequestsCursorProbePayload>(
          PLAN_REQUESTS_CURSOR_PROBE_GQL,
          { first: PLAN_STOPS_PAGE_SIZE, filters },
        );
      if (cancelled) return;
      const probeConn = probe.data?.requests;
      if (typeof probeConn?.totalCount === "number") {
        setTotalStopsCount(probeConn.totalCount);
      }
      let cursor = probeConn?.pageInfo?.hasNextPage
        ? probeConn.pageInfo.endCursor ?? null
        : null;
      let more = Boolean(cursor);
      const accumulated: NonNullable<PlanRequestNode>[] = [];

      for (let page = 0; cursor && page < PLAN_STOPS_AUTO_EXTRA_PAGES; page += 1) {
        const res =
          await executeAuthenticatedGraphQL<PlanRequestsCursorPagePayload>(
            PLAN_REQUESTS_PAGE_GQL,
            { first: PLAN_STOPS_PAGE_SIZE, after: cursor, filters },
          );
        if (cancelled) return;
        const conn = res.data?.requests;
        if (typeof conn?.totalCount === "number") {
          setTotalStopsCount(conn.totalCount);
        }
        const pageNodes =
          conn?.edges
            ?.map((e) => e?.node)
            .filter((n): n is NonNullable<PlanRequestNode> => Boolean(n)) ?? [];
        accumulated.push(...pageNodes);
        const pageInfo = conn?.pageInfo;
        cursor =
          pageNodes.length > 0 && pageInfo?.hasNextPage && pageInfo.endCursor
            ? pageInfo.endCursor
            : null;
        more = Boolean(cursor);
        if ((page + 1) % 3 === 0 || !more) {
          const snapshot = [...accumulated];
          startTransition(() => {
            setExtraRows(snapshot);
          });
        }
      }

      if (!cancelled) {
        const finalRows = [...accumulated];
        startTransition(() => {
          setExtraRows(finalRows);
          setHasMoreStops(more);
          setNextStopsCursor(cursor);
          setLoadingMoreStops(false);
        });
      }
    })().catch(() => {
      if (!cancelled) {
        setLoadingMoreStops(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [planId, tenantId, refreshKey, initialRows.length]);

  const loadMoreStops = useCallback(async () => {
    if (!nextStopsCursor || loadingMoreStops) return;
    setLoadingMoreStops(true);
    try {
      const res =
        await executeAuthenticatedGraphQL<PlanRequestsCursorPagePayload>(
          PLAN_REQUESTS_PAGE_GQL,
          {
            first: PLAN_STOPS_PAGE_SIZE,
            after: nextStopsCursor,
            filters: {
              tenantId,
              activationPlanId: planId,
              dateSort: "asc",
            },
          },
        );
      const conn = res.data?.requests;
      if (typeof conn?.totalCount === "number") {
        setTotalStopsCount(conn.totalCount);
      }
      const pageNodes =
        conn?.edges
          ?.map((e) => e?.node)
          .filter((n): n is NonNullable<PlanRequestNode> => Boolean(n)) ?? [];
      const pageInfo = conn?.pageInfo;
      const nextCur =
        pageNodes.length > 0 && pageInfo?.hasNextPage && pageInfo.endCursor
          ? pageInfo.endCursor
          : null;
      startTransition(() => {
        setExtraRows((prev) => [...prev, ...pageNodes]);
        setNextStopsCursor(nextCur);
        setHasMoreStops(Boolean(nextCur));
        setLoadingMoreStops(false);
      });
    } catch {
      setLoadingMoreStops(false);
    }
  }, [nextStopsCursor, loadingMoreStops, tenantId, planId]);

  const rows = useMemo(() => {
    if (extraRows.length === 0) return initialRows;
    const seen = new Set<string>();
    const merged: NonNullable<PlanRequestNode>[] = [];
    for (const r of [...initialRows, ...extraRows]) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      merged.push(r);
    }
    return merged;
  }, [initialRows, extraRows]);

  const statusSig = rows
    .map((r) => `${r.id}:${(r.status?.slug ?? "").toLowerCase()}`)
    .join("|");
  const statusSigRef = useRef("");
  useEffect(() => {
    if (statusSig === statusSigRef.current) return;
    statusSigRef.current = statusSig;
    onStatusRows?.(rows);
  }, [statusSig, rows, onStatusRows]);

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return rows.filter((r) => {
      if (channelFilter !== "all") {
        const ch = classifyRequestChannelClient(
          r.requestType?.name,
          r.casesToBeShipped,
        );
        if (ch !== channelFilter) return false;
      }
      if (statusFilter !== "all") {
        const slug = (r.status?.slug ?? "pending").toLowerCase();
        if (statusFilter === "pending") {
          if (slug !== "pending" && slug !== "queue") return false;
        } else if (slug !== statusFilter) {
          return false;
        }
      }
      if (q) {
        const hay = [
          venueLabel(r),
          r.address ?? "",
          r.location?.name ?? "",
          r.state?.code ?? "",
          r.onsitePoc ?? "",
          r.loadInTime ?? "",
          r.eventAssetsNeeded ?? "",
          r.additionalTeamDetails ?? "",
          r.notes ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, channelFilter, statusFilter, searchText]);

  const sortedRosterRows = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      switch (sortKey) {
        case "venue":
          return venueLabel(a).localeCompare(venueLabel(b)) * dir;
        case "channel": {
          const ac = classifyRequestChannelClient(
            a.requestType?.name,
            a.casesToBeShipped,
          );
          const bc = classifyRequestChannelClient(
            b.requestType?.name,
            b.casesToBeShipped,
          );
          return ac.localeCompare(bc) * dir;
        }
        case "bas": {
          const ab =
            a.baCount ??
            (classifyRequestChannelClient(a.requestType?.name, a.casesToBeShipped) ===
            "product_seeding"
              ? 0
              : 1);
          const bb =
            b.baCount ??
            (classifyRequestChannelClient(b.requestType?.name, b.casesToBeShipped) ===
            "product_seeding"
              ? 0
              : 1);
          return (ab - bb) * dir;
        }
        case "cases":
          return (
            (parseCasesCount(a.casesToBeShipped) -
              parseCasesCount(b.casesToBeShipped)) *
            dir
          );
        case "status":
          return (
            (a.status?.slug ?? "").localeCompare(b.status?.slug ?? "") * dir
          );
        case "recaps":
          return ((a.recapsFiledCount ?? 0) - (b.recapsFiledCount ?? 0)) * dir;
        case "date":
        default: {
          const ad = requestDateKey(a.event?.date ?? a.date) ?? "9999-12-31";
          const bd = requestDateKey(b.event?.date ?? b.date) ?? "9999-12-31";
          return ad.localeCompare(bd) * dir;
        }
      }
    });
  }, [filteredRows, sortKey, sortDir]);

  const rosterTotals = useMemo(() => {
    let bas = 0;
    let cases = 0;
    let recaps = 0;
    for (const r of sortedRosterRows) {
      const ch = classifyRequestChannelClient(
        r.requestType?.name,
        r.casesToBeShipped,
      );
      const isDrop = ch === "product_seeding";
      bas += r.baCount ?? (isDrop ? 0 : 1);
      cases += parseCasesCount(r.casesToBeShipped);
      if (!isDrop) recaps += r.recapsFiledCount ?? 0;
    }
    return { bas, cases, recaps };
  }, [sortedRosterRows]);

  const channelCounts = useMemo(() => {
    const counts: Record<PlanChannelKey, number> = {
      retail: 0,
      event_activation: 0,
      field_sampling: 0,
      product_seeding: 0,
    };
    for (const r of rows) {
      const ch = classifyRequestChannelClient(
        r.requestType?.name,
        r.casesToBeShipped,
      );
      counts[ch] += 1;
    }
    return counts;
  }, [rows]);

  const hasAnyCases = useMemo(
    () =>
      filteredRows.some(
        (r) =>
          parseCasesCount(r.casesToBeShipped) > 0 ||
          classifyRequestChannelClient(
            r.requestType?.name,
            r.casesToBeShipped,
          ) === "product_seeding",
      ),
    [filteredRows],
  );

  const showStaffingCol = useMemo(
    () =>
      !pureDrop ||
      filteredRows.some(
        (r) =>
          (r.baCount ?? 0) > 0 ||
          Boolean(
            r.loadInTime || r.eventAssetsNeeded || r.additionalTeamDetails,
          ),
      ),
    [pureDrop, filteredRows],
  );

  const openStaffingEditor = (row: NonNullable<PlanRequestNode>) => {
    const ch = classifyRequestChannelClient(
      row.requestType?.name,
      row.casesToBeShipped,
    );
    const hasBas =
      row.baCount != null ? row.baCount > 0 : ch !== "product_seeding";
    setStaffingSheetMounted(true);
    setStaffingEditRow(row);
    setEditNeedsBas(hasBas);
    setEditBaCount(
      hasBas ? String(Math.max(1, row.baCount ?? 1)) : "0",
    );
    setEditDate(requestDateKey(row.event?.date ?? row.date) ?? "");
    setEditStartTime(extractLocalHHMM(row.startTime) || "12:00");
    setEditEndTime(extractLocalHHMM(row.endTime) || "16:00");
    setEditLoadIn(row.loadInTime ?? "");
    setEditAssets(row.eventAssetsNeeded ?? "");
    setEditTeamDetails(row.additionalTeamDetails ?? "");
    setEditPoc(row.onsitePoc ?? "");
  };

  const handleSaveStaffingEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffingEditRow) return;
    const nextBaCount = editNeedsBas
      ? Math.max(1, Math.round(Number(editBaCount.trim()) || 1))
      : 0;
    setSavingStaffingEdit(true);
    updateStopCommit({
      variables: {
        input: {
          requestId: staffingEditRow.id,
          date: editDate || null,
          startTime: editNeedsBas ? editStartTime : null,
          endTime: editNeedsBas ? editEndTime : null,
          baCount: nextBaCount,
          loadInTime: editNeedsBas ? editLoadIn.trim() : "",
          eventAssetsNeeded: editNeedsBas ? editAssets.trim() : "",
          additionalTeamDetails: editNeedsBas ? editTeamDetails.trim() : "",
          onsitePoc: editPoc.trim(),
        },
      },
      onCompleted: (resp) => {
        setSavingStaffingEdit(false);
        const res = resp.updatePlanStop;
        if (!res?.success) {
          showAlert(res?.message || "Could not update BA details.", "error");
          return;
        }
        showAlert(
          `Saved BA staffing for ${venueLabel(staffingEditRow)}.`,
          "success",
        );
        setStaffingEditRow(null);
        onChanged();
      },
      onError: (err) => {
        setSavingStaffingEdit(false);
        showAlert(err.message || "Could not update BA details.", "error");
      },
    });
  };

  const peekItems = useMemo(
    () => filteredRows.map((r) => toQuickPeekItem(r, canEdit)),
    [filteredRows, canEdit],
  );

  const activePeekItem =
    peekIndex >= 0 && peekIndex < peekItems.length
      ? peekItems[peekIndex]
      : null;
  const nextPeekItem =
    peekIndex >= 0 && peekIndex + 1 < peekItems.length
      ? peekItems[peekIndex + 1]
      : null;

  const openPeekForRow = (row: PlanScheduleRow) => {
    const idx = filteredRows.findIndex((r) => r.id === row.id);
    if (idx >= 0) {
      setPeekSheetMounted(true);
      setPeekIndex(idx);
    }
  };

  const handleApprovePeekItem = (item: QuickPeekItem) => {
    approveOneCommit({
      variables: { input: { id: item.id } },
      onCompleted: (resp) => {
        if (!resp.approveRequest?.success) {
          showAlert(resp.approveRequest?.message || "Approval failed", "error");
          return;
        }
        showAlert(`Approved ${item.venue}`, "success");
        onChanged();
      },
      onError: (err) => showAlert(err.message || "Approval failed", "error"),
    });
  };

  const runStopStatusUpdate = (
    requestId: string,
    fulfillmentStatus: "approved" | "shipped" | "delivered" | undefined,
    label: string,
    trackingNote?: string,
  ) => {
    setUpdatingRowId(requestId);
    updateStopCommit({
      variables: {
        input: {
          requestId,
          ...(fulfillmentStatus ? { fulfillmentStatus } : {}),
          ...(trackingNote !== undefined ? { trackingNote } : {}),
        },
      },
      onCompleted: (resp) => {
        setUpdatingRowId(null);
        const res = resp.updatePlanStop;
        if (!res?.success) {
          showAlert(res?.message || "Could not update stop.", "error");
          return;
        }
        setShippingRowId(null);
        setTrackingDraft("");
        setTrackingOnlyEdit(false);
        showAlert(label, "success");
        onChanged();
      },
      onError: (err) => {
        setUpdatingRowId(null);
        showAlert(err.message || "Could not update stop.", "error");
      },
    });
  };

  const selectedDeliverableDrops = useMemo(() => {
    return filteredRows.filter((r) => {
      if (!selected.has(r.id)) return false;
      const ch = classifyRequestChannelClient(
        r.requestType?.name,
        r.casesToBeShipped,
      );
      const slug = (r.status?.slug ?? "").toLowerCase();
      return ch === "product_seeding" && slug !== "done";
    });
  }, [filteredRows, selected]);

  const handleBulkMarkDelivered = async () => {
    if (selectedDeliverableDrops.length === 0) return;
    setBulkDelivering(true);
    let ok = 0;
    for (const r of selectedDeliverableDrops) {
      await new Promise<void>((resolve) => {
        updateStopCommit({
          variables: {
            input: {
              requestId: r.id,
              fulfillmentStatus: "delivered",
            },
          },
          onCompleted: (resp) => {
            if (resp.updatePlanStop?.success) ok += 1;
            resolve();
          },
          onError: () => resolve(),
        });
      });
    }
    setBulkDelivering(false);
    setSelected(new Set());
    if (ok > 0) {
      showAlert(
        `Marked ${ok} case drop${ok === 1 ? "" : "s"} delivered.`,
        "success",
      );
      onChanged();
    } else {
      showAlert("Could not update selected drops.", "error");
    }
  };

  const allSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selected.has(r.id));

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(filteredRows.map((r) => r.id)));
  };

  const detachIds = (ids: string[], label?: string) => {
    if (ids.length === 0) return;
    setPendingDetach({ ids, label });
  };

  const executeDetach = () => {
    if (!pendingDetach) return;
    const { ids } = pendingDetach;
    setPendingDetach(null);
    detachCommit({
      variables: { input: { requestIds: ids } },
      onCompleted: (resp) => {
        if (!resp.detachRequestsFromPlan?.success) {
          showAlert(
            resp.detachRequestsFromPlan?.message || "Detach failed",
            "error",
          );
          return;
        }
        showAlert(
          ids.length === 1 ? "Detached from plan" : `Detached ${ids.length}`,
          "success",
        );
        setSelected(new Set());
        onChanged();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Search + Channel/Status filters + Roster|Calendar|Map */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          {rows.length > 0 ? (
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter stops, city, POC, tracking…"
              className="plans-input"
              style={{ maxWidth: 250, minWidth: 160, padding: "0.42rem 0.75rem" }}
            />
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setChannelFilter("all")}
              className={`plans-chip text-xs ${channelFilter === "all" ? "plans-chip-on" : ""}`}
            >
              All ({rows.length})
            </button>
            {PLAN_CHANNEL_ORDER.map((ch) => {
              const count = channelCounts[ch];
              if (count === 0 && channelFilter !== ch) return null;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`plans-chip text-xs ${channelFilter === ch ? "plans-chip-on" : ""}`}
                >
                  {PLAN_CHANNELS[ch].shortLabel} ({count})
                </button>
              );
            })}
          </div>

          {rows.length > 0 ? (
            <select
              aria-label="Filter by stop status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="plans-chip text-xs"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">
                {pureDrop ? "Ready to ship" : "Approved"}
              </option>
              <option value="scheduled">
                {pureDrop ? "Shipped" : "Scheduled"}
              </option>
              <option value="done">
                {pureDrop ? "Delivered" : "Done"}
              </option>
            </select>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filteredRows.length > 0 ? (
            <>
              <button
                type="button"
                data-testid="plan-copy-brief-btn"
                onClick={async () => {
                  const briefRows: PlanStopBriefRow[] = sortedRosterRows.map((r) => {
                    const ch = classifyRequestChannelClient(
                      r.requestType?.name,
                      r.casesToBeShipped,
                    );
                    const isDrop = ch === "product_seeding";
                    return {
                      date: requestDateKey(r.event?.date ?? r.date) ?? "TBD",
                      venue: venueLabel(r),
                      market: [r.location?.name, r.state?.code]
                        .filter(Boolean)
                        .join(", "),
                      channel: PLAN_CHANNELS[ch].shortLabel,
                      baCount: r.baCount ?? (isDrop ? 0 : 1),
                      cases: parseCasesCount(r.casesToBeShipped),
                      status: statusDisplayForRow(
                        (r.status?.slug ?? "pending").toLowerCase(),
                        r.status?.name,
                        isDrop,
                      ).label,
                      recaps: isDrop ? 0 : r.recapsFiledCount ?? 0,
                    };
                  });
                  const text = buildPlanBriefText({
                    planName,
                    windowLabel: formatPlanWindow(startDate, endDate),
                    stageLabel,
                    rows: briefRows,
                  });
                  try {
                    await navigator.clipboard.writeText(text);
                    setBriefCopied(true);
                    window.setTimeout(() => setBriefCopied(false), 1800);
                    showAlert("Plan brief copied.", "success");
                  } catch {
                    showAlert("Could not copy plan brief.", "warning");
                  }
                }}
                className="plans-chip text-xs cursor-pointer inline-flex items-center gap-1"
              >
                {briefCopied ? (
                  <>
                    <Check size={12} aria-hidden="true" />
                    <span>Copied brief</span>
                  </>
                ) : (
                  <>
                    <Copy size={12} aria-hidden="true" />
                    <span>Copy Plan Brief</span>
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="plan-export-csv-btn"
                onClick={() => {
                  const briefRows: PlanStopBriefRow[] = sortedRosterRows.map((r) => {
                    const ch = classifyRequestChannelClient(
                      r.requestType?.name,
                      r.casesToBeShipped,
                    );
                    const isDrop = ch === "product_seeding";
                    return {
                      date: requestDateKey(r.event?.date ?? r.date) ?? "TBD",
                      venue: venueLabel(r),
                      market: [r.location?.name, r.state?.code]
                        .filter(Boolean)
                        .join(", "),
                      channel: PLAN_CHANNELS[ch].shortLabel,
                      baCount: r.baCount ?? (isDrop ? 0 : 1),
                      cases: parseCasesCount(r.casesToBeShipped),
                      status: statusDisplayForRow(
                        (r.status?.slug ?? "pending").toLowerCase(),
                        r.status?.name,
                        isDrop,
                      ).label,
                      recaps: isDrop ? 0 : r.recapsFiledCount ?? 0,
                    };
                  });
                  const csv = buildPlanStopsCsv(briefRows);
                  const blob = new Blob([csv], {
                    type: "text/csv;charset=utf-8;",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  const slugName = planName
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-|-$/g, "");
                  a.download = `${slugName || "plan"}-slate.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="plans-chip text-xs cursor-pointer inline-flex items-center gap-1"
              >
                <Download size={12} aria-hidden="true" />
                <span>Export Slate CSV</span>
              </button>
            </>
          ) : null}
          <LeafTabs
            ariaLabel="Schedule view"
            value={viewMode}
            onChange={setViewMode}
            options={[
              {
                key: "roster",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <List size={13} aria-hidden="true" />
                    Roster
                  </span>
                ),
              },
              {
                key: "calendar",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={13} aria-hidden="true" />
                    Calendar
                  </span>
                ),
              },
              {
                key: "map",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <MapIcon size={13} aria-hidden="true" />
                    Map
                  </span>
                ),
              },
            ]}
          />
        </div>
      </div>

      {viewMode === "calendar" ? (
        <Suspense
          fallback={
            <div
              className="spark-card min-h-[360px] p-6 animate-pulse"
              aria-busy="true"
              aria-label="Loading calendar view"
            />
          }
        >
          <PlanCalendarView
            rows={filteredRows}
            startDate={startDate}
            endDate={endDate}
            canEdit={canEdit}
            onSelectRow={openPeekForRow}
            onAddForWeek={(weekMondayIso) => onOpenAdd(weekMondayIso)}
          />
        </Suspense>
      ) : viewMode === "map" ? (
        <Suspense
          fallback={
            <div
              className="spark-card min-h-[420px] p-6 animate-pulse"
              aria-busy="true"
              aria-label="Loading map view"
            />
          }
        >
          <PlanCoverageMapView
            rows={filteredRows}
            scopeKey={`${planUuid}|${channelFilter}|${statusFilter}`}
            onSelectRow={openPeekForRow}
          />
        </Suspense>
      ) : filteredRows.length === 0 ? (
        <SparkEmptyState
          illustration={
            channelFilter !== "all"
              ? PLAN_CHANNELS[channelFilter].illustration
              : PLAN_CHANNELS[primaryChannel].illustration
          }
          illustrationSize="sm"
          title={
            rows.length === 0
              ? "No stops or case drops yet"
              : "No stops match those filters"
          }
          body={
            rows.length === 0
              ? "Add a single stop, pick stores from your Account Map, or paste a spreadsheet list."
              : "Reset your channel, status, or search filters to view every stop on this plan."
          }
          action={
            canEdit && rows.length === 0 ? (
              <SparkPrimaryButton onClick={() => onOpenAdd()}>
                <Plus size={15} aria-hidden="true" />
                Add stops / drops
              </SparkPrimaryButton>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {canEdit && selected.size > 0 ? (
            <div
              className="flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <span className="text-xs font-semibold mr-1">
                {selected.size} selected
              </span>
              {selectedDeliverableDrops.length > 0 ? (
                <SparkPrimaryButton
                  disabled={bulkDelivering}
                  onClick={handleBulkMarkDelivered}
                >
                  <PackageCheck size={14} aria-hidden="true" />
                  {bulkDelivering
                    ? "Updating…"
                    : `Mark ${selectedDeliverableDrops.length} delivered`}
                </SparkPrimaryButton>
              ) : null}
              <SparkGhostButton
                disabled={detaching || bulkDelivering}
                onClick={() => detachIds([...selected])}
              >
                Detach {selected.size}
              </SparkGhostButton>
              <SparkGhostButton onClick={() => setSelected(new Set())}>
                Clear
              </SparkGhostButton>
            </div>
          ) : null}

          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-left">
              <thead>
                <tr
                  className="text-xs"
                  style={{
                    color: "var(--plan-faint)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  {canEdit ? (
                    <th className="px-2 py-2.5 w-10">
                      <input
                        type="checkbox"
                        className="plans-roster-check"
                        checked={allSelected}
                        onChange={toggleAll}
                        aria-label="Select all stops"
                      />
                    </th>
                  ) : null}
                  {(
                    [
                      ["date", "Date", "text-left", true],
                      ["venue", "Venue / Account", "text-left", true],
                      ["channel", "Channel", "text-left", true],
                      ["bas", "BAs / Staffing", "text-left", showStaffingCol],
                      ["cases", "Cases", "text-right", hasAnyCases],
                      ["status", "Status", "text-left", true],
                      ["recaps", "Recaps", "text-right", !pureDrop],
                    ] as const
                  )
                    .filter(([, , , visible]) => visible)
                    .map(([key, label, align]) => (
                      <th
                        key={key}
                        className={`px-2 py-2.5 font-medium ${align}`}
                        aria-sort={
                          sortKey === key
                            ? sortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (sortKey === key) {
                              setSortDir((d) => (d === "asc" ? "desc" : "asc"));
                            } else {
                              setSortKey(key);
                              setSortDir(
                                key === "cases" || key === "recaps" || key === "bas"
                                  ? "desc"
                                  : "asc",
                              );
                            }
                          }}
                          className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-medium cursor-pointer ${
                            align === "text-right" ? "justify-end ml-auto" : ""
                          }`}
                          style={{
                            color:
                              sortKey === key
                                ? "var(--spark-text)"
                                : "var(--plan-faint)",
                          }}
                        >
                          <span>{label}</span>
                          <ArrowUpDown size={11} aria-hidden="true" />
                        </button>
                      </th>
                    ))}
                  <th className="px-2 py-2.5 font-medium text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedRosterRows.map((r, rowIdx) => {
                  const slug = (r.status?.slug ?? "pending").toLowerCase();
                  const dateLabel =
                    requestDateKey(r.event?.date ?? r.date) ?? "—";
                  const venue = venueLabel(r);
                  const ch = classifyRequestChannelClient(
                    r.requestType?.name,
                    r.casesToBeShipped,
                  );
                  const isDrop = ch === "product_seeding";
                  const chMeta = PLAN_CHANNELS[ch];
                  const cases = parseCasesCount(r.casesToBeShipped);
                  const tracking = extractTrackingNote(r.notes);
                  const statusBadge = statusDisplayForRow(
                    slug,
                    r.status?.name,
                    isDrop,
                  );
                  const on = selected.has(r.id);
                  const busy = updatingRowId === r.id;
                  const showShipPopover = shippingRowId === r.id;

                  return (
                    <tr
                      key={r.id}
                      style={{
                        borderBottom: "1px solid var(--spark-border)",
                        background: on
                          ? "rgba(var(--spark-accent-rgb),0.05)"
                          : undefined,
                      }}
                    >
                      {canEdit ? (
                        <td className="px-2 py-3 align-top">
                          <input
                            type="checkbox"
                            className="plans-roster-check mt-0.5"
                            checked={on}
                            onChange={() => toggle(r.id)}
                            aria-label={`Select ${venue}`}
                          />
                        </td>
                      ) : null}
                      <td
                        className="px-2 py-3 text-sm whitespace-nowrap tab-num align-top"
                        style={{ color: "var(--plan-muted)" }}
                      >
                        {dateLabel}
                      </td>
                      <td className="px-2 py-3 text-sm align-top">
                        <button
                          type="button"
                          onClick={() => {
                            setPeekSheetMounted(true);
                            setPeekIndex(rowIdx);
                          }}
                          className="text-left hover:underline font-medium cursor-pointer"
                        >
                          {venue}
                        </button>
                        {r.location?.name || r.state?.code || r.onsitePoc ? (
                          <span
                            className="block text-xs mt-0.5"
                            style={{ color: "var(--plan-faint)" }}
                          >
                            {[
                              [r.location?.name, r.state?.code]
                                .filter(Boolean)
                                .join(", "),
                              r.onsitePoc ? `POC: ${r.onsitePoc}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                        {r.loadInTime ||
                        r.eventAssetsNeeded ||
                        r.additionalTeamDetails ? (
                          <span
                            className="block text-[11px] mt-1 leading-snug line-clamp-2"
                            style={{ color: "var(--plan-muted)" }}
                          >
                            {[
                              r.loadInTime ? `Load-in: ${r.loadInTime}` : null,
                              r.eventAssetsNeeded
                                ? `Gear: ${r.eventAssetsNeeded}`
                                : null,
                              r.additionalTeamDetails
                                ? r.additionalTeamDetails
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                        {tracking ? (
                          toSafeExternalHref(r.carrierTrackingUrl) ? (
                            <a
                              href={toSafeExternalHref(r.carrierTrackingUrl) ?? undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 mt-1 text-[11px] font-medium mono px-2 py-0.5 rounded-md no-underline hover:underline"
                              style={{
                                background: "var(--spark-info-bg)",
                                color: "var(--spark-info-ink)",
                              }}
                              title="Open carrier tracking"
                            >
                              <Truck size={11} aria-hidden="true" />
                              {tracking}
                              <ExternalLink size={10} aria-hidden="true" />
                            </a>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 mt-1 text-[11px] font-medium mono px-2 py-0.5 rounded-md"
                              style={{
                                background: "var(--spark-info-bg)",
                                color: "var(--spark-info-ink)",
                              }}
                            >
                              <Truck size={11} aria-hidden="true" />
                              {tracking}
                            </span>
                          )
                        ) : null}
                        {r.caseDropDeliveryProof ? (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md"
                              style={{
                                background: "var(--spark-ok-bg)",
                                color: "var(--spark-ok-ink)",
                              }}
                            >
                              <PackageCheck size={11} aria-hidden="true" />
                              Confirmed
                              {r.caseDropDeliveryProof.recipientName
                                ? ` · ${r.caseDropDeliveryProof.recipientName}`
                                : ""}
                            </span>
                            {toSafeHref(r.caseDropDeliveryProof.photoUrl) ? (
                              <a
                                href={toSafeHref(r.caseDropDeliveryProof.photoUrl) ?? undefined}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium underline underline-offset-2"
                                style={{ color: "var(--spark-text-secondary)" }}
                              >
                                <ImageIcon size={11} aria-hidden="true" />
                                Proof photo
                              </a>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2 py-3 align-top">
                        <span
                          className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                          style={{
                            background: chMeta.badgeBg,
                            color: chMeta.badgeText,
                          }}
                        >
                          {chMeta.shortLabel}
                        </span>
                      </td>
                      {showStaffingCol ? (
                        <td className="px-2 py-3 align-top whitespace-nowrap">
                          {(() => {
                            const reqBas = r.baCount;
                            const assigned =
                              r.event?.assignedAmbassadorsCount ?? 0;
                            if (reqBas != null && reqBas > 0) {
                              return (
                                <div className="space-y-0.5">
                                  <span
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full tab-num"
                                    style={{
                                      background: "rgba(0, 121, 92, 0.1)",
                                      color: "var(--spark-ok-ink, #00795c)",
                                    }}
                                  >
                                    <Users size={10} strokeWidth={2.2} />
                                    {reqBas} BA{reqBas === 1 ? "" : "s"}
                                  </span>
                                  {r.event ? (
                                    <span
                                      className="block text-[11px] tab-num"
                                      style={{ color: "var(--plan-faint)" }}
                                    >
                                      {assigned}/{reqBas} filled
                                    </span>
                                  ) : null}
                                </div>
                              );
                            }
                            if (reqBas === 0) {
                              return (
                                <span
                                  className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full"
                                  style={{
                                    background: "rgba(var(--spark-ink-rgb), 0.06)",
                                    color: "var(--plan-faint)",
                                  }}
                                >
                                  {isDrop ? "Drop-only" : "No BAs"}
                                </span>
                              );
                            }
                            return (
                              <span
                                className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full"
                                style={{
                                  background: isDrop
                                    ? "rgba(var(--spark-ink-rgb), 0.06)"
                                    : "rgba(0, 121, 92, 0.08)",
                                  color: isDrop
                                    ? "var(--plan-faint)"
                                    : "var(--spark-ok-ink, #00795c)",
                                }}
                              >
                                {isDrop ? "Drop-only" : "1 BA (std)"}
                              </span>
                            );
                          })()}
                        </td>
                      ) : null}
                      {hasAnyCases ? (
                        <td className="px-2 py-3 text-right tab-num text-sm align-top whitespace-nowrap">
                          {cases > 0 ? `${cases} cs` : "—"}
                        </td>
                      ) : null}
                      <td className="px-2 py-3 align-top">
                        <span
                          className="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                          style={{
                            background: statusBadge.bg,
                            color: statusBadge.color,
                          }}
                        >
                          {statusBadge.label}
                        </span>
                      </td>
                      {!pureDrop ? (
                        <td className="px-2 py-3 text-right tab-num text-sm align-top">
                          {isDrop ? "—" : r.recapsFiledCount ?? 0}
                        </td>
                      ) : null}
                      <td className="px-2 py-3 text-right align-top whitespace-nowrap">
                        {showShipPopover ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              className="plans-input text-xs"
                              style={{ width: 155, padding: "0.28rem 0.55rem" }}
                              placeholder="Tracking # (opt.)"
                              value={trackingDraft}
                              onChange={(e) => setTrackingDraft(e.target.value)}
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                runStopStatusUpdate(
                                  r.id,
                                  trackingOnlyEdit ? undefined : "shipped",
                                  trackingOnlyEdit
                                    ? `Saved tracking for ${venue}.`
                                    : `Marked ${venue} shipped.`,
                                  trackingDraft,
                                )
                              }
                              className="plans-chip plans-chip-on text-[11px]"
                              style={{ padding: "0.25rem 0.65rem" }}
                            >
                              {busy ? "…" : "Save"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setShippingRowId(null);
                                setTrackingDraft("");
                                setTrackingOnlyEdit(false);
                              }}
                              className="plans-chip text-[11px]"
                              style={{ padding: "0.25rem 0.55rem" }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canEdit && (slug === "pending" || slug === "queue") ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runStopStatusUpdate(
                                    r.id,
                                    "approved",
                                    `Approved ${venue}.`,
                                  )
                                }
                                className="plans-chip text-[11px]"
                                style={{
                                  padding: "0.22rem 0.6rem",
                                  color: "var(--spark-ok-ink, #00795c)",
                                  borderColor: "rgba(0, 121, 92, 0.35)",
                                }}
                              >
                                <Check size={11} />
                                {busy ? "…" : "Approve"}
                              </button>
                            ) : canEdit && isDrop && slug === "approved" ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setShippingRowId(r.id);
                                  setTrackingDraft(tracking ?? "");
                                  setTrackingOnlyEdit(false);
                                }}
                                className="plans-chip text-[11px]"
                                style={{ padding: "0.22rem 0.6rem" }}
                              >
                                <Truck size={11} />
                                Mark shipped
                              </button>
                            ) : canEdit && isDrop && slug === "scheduled" ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runStopStatusUpdate(
                                    r.id,
                                    "delivered",
                                    `Marked ${venue} delivered.`,
                                  )
                                }
                                className="plans-chip text-[11px]"
                                style={{
                                  padding: "0.22rem 0.6rem",
                                  color: "var(--spark-ok-ink, #00795c)",
                                  borderColor: "rgba(0, 121, 92, 0.35)",
                                }}
                              >
                                <PackageCheck size={11} />
                                {busy ? "…" : "Mark delivered"}
                              </button>
                            ) : canEdit ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openStaffingEditor(r)}
                                className="plans-chip text-[11px]"
                                style={{ padding: "0.22rem 0.6rem" }}
                                title="Edit Brand Ambassador headcount, load-in time, gear, and team brief"
                              >
                                <Users size={11} />
                                Edit
                              </button>
                            ) : (
                              <Link
                                to={`/request/view/${r.uuid}`}
                                className="plans-chip text-[11px] no-underline"
                                style={{ padding: "0.22rem 0.6rem" }}
                              >
                                Open
                              </Link>
                            )}

                            <div
                              className="relative"
                              onMouseDown={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                aria-haspopup="menu"
                                aria-expanded={openRowMenuId === r.id}
                                aria-label={`More actions for ${venue}`}
                                onClick={() =>
                                  setOpenRowMenuId((cur) =>
                                    cur === r.id ? null : r.id,
                                  )
                                }
                                className="plans-chip text-[11px] cursor-pointer"
                                style={{ padding: "0.22rem 0.45rem" }}
                              >
                                <MoreHorizontal size={13} aria-hidden="true" />
                              </button>
                              {openRowMenuId === r.id ? (
                                <div
                                  role="menu"
                                  aria-label={`Actions for ${venue}`}
                                  className="absolute right-0 top-full mt-1 w-44 rounded-xl p-1 z-30 space-y-0.5 text-left"
                                  style={{
                                    background: "var(--spark-surface)",
                                    border: "1px solid var(--spark-border)",
                                    boxShadow: "0 12px 28px rgba(0,0,0,0.16)",
                                  }}
                                >
                                  {canEdit ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        openStaffingEditor(r);
                                      }}
                                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-transparent border-0 cursor-pointer hover:bg-[var(--spark-surface-2)]"
                                      style={{ color: "var(--spark-text)" }}
                                    >
                                      <Users size={12} aria-hidden="true" />
                                      <span>Edit BA &amp; logistics</span>
                                    </button>
                                  ) : null}
                                  {canEdit && isDrop && slug === "approved" ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        runStopStatusUpdate(
                                          r.id,
                                          "delivered",
                                          `Marked ${venue} delivered.`,
                                        );
                                      }}
                                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-transparent border-0 cursor-pointer hover:bg-[var(--spark-surface-2)]"
                                      style={{ color: "var(--spark-ok-ink)" }}
                                    >
                                      <PackageCheck size={12} aria-hidden="true" />
                                      <span>Mark delivered</span>
                                    </button>
                                  ) : null}
                                  {canEdit && isDrop && slug === "scheduled" ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        setShippingRowId(r.id);
                                        setTrackingDraft(tracking ?? "");
                                        setTrackingOnlyEdit(true);
                                      }}
                                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-transparent border-0 cursor-pointer hover:bg-[var(--spark-surface-2)]"
                                      style={{ color: "var(--spark-text)" }}
                                    >
                                      <Truck size={12} aria-hidden="true" />
                                      <span>
                                        {tracking ? "Edit tracking" : "Add tracking"}
                                      </span>
                                    </button>
                                  ) : null}
                                  {isDrop && r.caseDropProofToken ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        setQrSheetMounted(true);
                                        setQrTarget({
                                          venue,
                                          address: r.address || "",
                                          cases,
                                          token: r.caseDropProofToken!,
                                          tracking,
                                          trackingUrl: r.carrierTrackingUrl ?? null,
                                        });
                                      }}
                                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-transparent border-0 cursor-pointer hover:bg-[var(--spark-surface-2)]"
                                      style={{ color: "var(--spark-text)" }}
                                    >
                                      <QrCode size={12} aria-hidden="true" />
                                      <span>QR proof link</span>
                                    </button>
                                  ) : null}
                                  <Link
                                    to={`/request/view/${r.uuid}`}
                                    role="menuitem"
                                    onClick={() => setOpenRowMenuId(null)}
                                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium no-underline hover:bg-[var(--spark-surface-2)]"
                                    style={{ color: "var(--spark-text)" }}
                                  >
                                    <ExternalLink size={12} aria-hidden="true" />
                                    <span>Open full request</span>
                                  </Link>
                                  {canEdit ? (
                                    <>
                                      <div
                                        className="my-1"
                                        style={{
                                          borderTop:
                                            "1px solid var(--spark-hairline, var(--spark-border))",
                                        }}
                                      />
                                      <button
                                        type="button"
                                        role="menuitem"
                                        disabled={detaching}
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          detachIds([r.id], venue);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-transparent border-0 cursor-pointer hover:bg-[var(--spark-surface-2)]"
                                        style={{ color: "var(--spark-danger, var(--spark-orange))" }}
                                      >
                                        <Trash2 size={12} aria-hidden="true" />
                                        <span>Detach from plan</span>
                                      </button>
                                    </>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot
                className="sticky bottom-0"
                style={{
                  background: "var(--spark-surface)",
                  borderTop: "1px solid var(--spark-border-strong, var(--spark-border))",
                }}
              >
                <tr className="text-xs font-semibold">
                  {canEdit ? <td className="px-2 py-2.5" /> : null}
                  <td className="px-2 py-2.5 whitespace-nowrap">
                    Total ({sortedRosterRows.length}{" "}
                    {sortedRosterRows.length === 1 ? "stop" : "stops"})
                  </td>
                  <td className="px-2 py-2.5" style={{ color: "var(--plan-faint)" }}>
                    —
                  </td>
                  <td className="px-2 py-2.5" style={{ color: "var(--plan-faint)" }}>
                    —
                  </td>
                  {showStaffingCol ? (
                    <td className="px-2 py-2.5 tab-num whitespace-nowrap">
                      {rosterTotals.bas.toLocaleString("en-US")} BAs
                    </td>
                  ) : null}
                  {hasAnyCases ? (
                    <td className="px-2 py-2.5 text-right tab-num whitespace-nowrap">
                      {rosterTotals.cases > 0 ? `${rosterTotals.cases} cs` : "—"}
                    </td>
                  ) : null}
                  <td className="px-2 py-2.5" style={{ color: "var(--plan-faint)" }}>
                    —
                  </td>
                  {!pureDrop ? (
                    <td className="px-2 py-2.5 text-right tab-num">
                      {rosterTotals.recaps.toLocaleString("en-US")}
                    </td>
                  ) : null}
                  <td className="px-2 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {loadingMoreStops || hasMoreStops ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <span className="tab-num">
            {loadingMoreStops
              ? `Loading remaining plan stops… (${rows.length.toLocaleString("en-US")}${totalStopsCount ? ` of ${totalStopsCount.toLocaleString("en-US")}` : ""} loaded)`
              : `Showing ${rows.length.toLocaleString("en-US")}${totalStopsCount ? ` of ${totalStopsCount.toLocaleString("en-US")}` : ""} stops`}
          </span>
          {hasMoreStops && !loadingMoreStops ? (
            <SparkGhostButton onClick={() => void loadMoreStops()}>
              Load more stops
            </SparkGhostButton>
          ) : null}
        </div>
      ) : null}

      {staffingEditRow !== null || staffingSheetMounted ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={staffingEditRow !== null}
            onOpenChange={(open) => {
              if (!open && !savingStaffingEdit) setStaffingEditRow(null);
            }}
            dismissDisabled={savingStaffingEdit}
            side="right"
            size="md"
            eyebrow="Stop BA Staffing & Logistics"
            title={staffingEditRow ? venueLabel(staffingEditRow) : "Edit BA details"}
        footer={
          <div className="flex items-center justify-end gap-2">
            <SparkGhostButton
              disabled={savingStaffingEdit}
              onClick={() => setStaffingEditRow(null)}
            >
              Cancel
            </SparkGhostButton>
            <SparkPrimaryButton
              type="submit"
              form="plan-stop-staffing-form"
              disabled={savingStaffingEdit}
            >
              {savingStaffingEdit ? "Saving…" : "Save BA details"}
            </SparkPrimaryButton>
          </div>
        }
      >
        {staffingEditRow ? (
          <form
            id="plan-stop-staffing-form"
            onSubmit={handleSaveStaffingEdit}
            className="space-y-4 pb-2"
          >
            <div
              className="rounded-xl p-3.5 space-y-2"
              style={{
                background: editNeedsBas
                  ? "rgba(0, 121, 92, 0.06)"
                  : "var(--spark-surface-2)",
                border: editNeedsBas
                  ? "1px solid rgba(0, 121, 92, 0.22)"
                  : "1px solid var(--spark-border)",
              }}
            >
              <span
                className="block text-[11px] font-semibold uppercase tracking-[0.06em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Ignite Brand Ambassadors (BAs)
              </span>
              <div
                className="flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-label="Requires Ignite BAs for this stop"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={editNeedsBas}
                  onClick={() => {
                    setEditNeedsBas(true);
                    if (!editBaCount.trim() || editBaCount.trim() === "0") {
                      setEditBaCount("1");
                    }
                  }}
                  className={`plans-chip text-xs ${editNeedsBas ? "plans-chip-on" : ""}`}
                >
                  Requires Ignite BAs
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!editNeedsBas}
                  onClick={() => setEditNeedsBas(false)}
                  className={`plans-chip text-xs ${!editNeedsBas ? "plans-chip-on" : ""}`}
                >
                  No Ignite BAs (client-run / drop-only)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-sm">
                <span
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Date
                </span>
                <input
                  type="date"
                  className="plans-input cursor-pointer"
                  value={editDate}
                  onClick={(e) =>
                    (e.currentTarget as HTMLInputElement).showPicker?.()
                  }
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </label>
              {editNeedsBas ? (
                <>
                  <label className="block text-sm">
                    <span
                      className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Shift start
                    </span>
                    <TimeSlotSelect
                      value={editStartTime}
                      onChange={setEditStartTime}
                      className="plans-input"
                      aria-label="Stop shift start"
                    />
                  </label>
                  <label className="block text-sm">
                    <span
                      className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Shift end
                    </span>
                    <TimeSlotSelect
                      value={editEndTime}
                      onChange={setEditEndTime}
                      className="plans-input"
                      aria-label="Stop shift end"
                    />
                  </label>
                </>
              ) : null}
            </div>

            {editNeedsBas ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-sm">
                    <span
                      className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Brand Ambassadors needed
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      step={1}
                      className="plans-input tab-num"
                      value={editBaCount}
                      onChange={(e) => setEditBaCount(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm">
                    <span
                      className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Load-in / arrival
                    </span>
                    <input
                      className="plans-input"
                      placeholder="e.g. 30 min prior or 10:30 AM"
                      value={editLoadIn}
                      onChange={(e) => setEditLoadIn(e.target.value)}
                    />
                  </label>
                </div>

                <label className="block text-sm">
                  <span
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Gear &amp; event assets needed
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. 10x10 tent, 6ft folding table, cooler + ice, sample cups"
                    value={editAssets}
                    onChange={(e) => setEditAssets(e.target.value)}
                  />
                </label>

                <label className="block text-sm">
                  <span
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    BA role, dress code &amp; team details
                  </span>
                  <textarea
                    className="plans-input min-h-[76px] resize-y"
                    placeholder="Dress code, TIPS / food-handler cards, talking points, check-in protocol…"
                    value={editTeamDetails}
                    onChange={(e) => setEditTeamDetails(e.target.value)}
                  />
                </label>
              </>
            ) : null}

            <label className="block text-sm">
              <span
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                On-site POC
              </span>
              <input
                className="plans-input"
                placeholder="Name, title, or phone"
                value={editPoc}
                onChange={(e) => setEditPoc(e.target.value)}
              />
            </label>
          </form>
        ) : null}
          </SparkSheet>
        </Suspense>
      ) : null}

      {qrTarget !== null || qrSheetMounted ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={qrTarget !== null}
            onOpenChange={(open) => {
              if (!open) setQrTarget(null);
            }}
            side="right"
            size="md"
            eyebrow="Case Drop Delivery Proof"
            title={qrTarget?.venue || "QR Delivery Card"}
          >
            {qrTarget ? (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed" style={{ color: "var(--spark-text-secondary)" }}>
                  Print on the box slip or text this link to the store buyer or
                  receiver. One tap confirms <strong>Box Received + Photo</strong>{" "}
                  with no login or BA shift required.
                </p>
                <div
                  ref={qrWrapRef}
                  className="rounded-2xl p-5 flex flex-col items-center gap-3 text-center"
                  style={{
                    background: "#ffffff",
                    border: "1px solid var(--spark-border)",
                    color: "#14160f",
                  }}
                >
                  <Suspense
                    fallback={
                      <div
                        className="rounded-xl animate-pulse"
                        style={{
                          width: 210,
                          height: 210,
                          background: "var(--spark-surface-2)",
                        }}
                        aria-hidden="true"
                      />
                    }
                  >
                    <LazyQrCodeCanvas
                      value={caseDropPublicUrl(qrTarget.token)}
                      size={210}
                      level="M"
                      includeMargin
                    />
                  </Suspense>
              <div>
                <p className="text-sm font-bold m-0">{qrTarget.venue}</p>
                {qrTarget.cases > 0 ? (
                  <p className="text-xs m-0 mt-0.5" style={{ color: "#5c6154" }}>
                    {qrTarget.cases}{" "}
                    {qrTarget.cases === 1 ? "case" : "cases"} · Scan to confirm
                    delivery
                  </p>
                ) : (
                  <p className="text-xs m-0 mt-0.5" style={{ color: "#5c6154" }}>
                    Scan on arrival to confirm box received
                  </p>
                )}
              </div>
            </div>
            {qrTarget.tracking ? (
              <div
                className="rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <span className="mono truncate">{qrTarget.tracking}</span>
                {toSafeExternalHref(qrTarget.trackingUrl) ? (
                  <a
                    href={toSafeExternalHref(qrTarget.trackingUrl) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold shrink-0 underline"
                  >
                    Track
                    <ExternalLink size={11} />
                  </a>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const url = caseDropPublicUrl(qrTarget.token);
                  try {
                    await navigator.clipboard.writeText(url);
                    showAlert("Delivery proof link copied.", "success");
                  } catch {
                    showAlert("Copy failed — use Open card.", "warning");
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                <Copy size={13} />
                Copy link
              </button>
              <button
                type="button"
                onClick={() => {
                  const canvas = qrWrapRef.current?.querySelector("canvas");
                  if (!canvas) return;
                  const a = document.createElement("a");
                  a.href = canvas.toDataURL("image/png");
                  a.download = `case-drop-qr-${qrTarget.venue.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
                  a.click();
                }}
                className="spark-btn-ghost !py-2 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={13} />
                Download PNG
              </button>
              <a
                href={caseDropPublicUrl(qrTarget.token)}
                target="_blank"
                rel="noopener noreferrer"
                className="spark-btn-ghost !py-2 !px-3 !text-xs inline-flex items-center gap-1.5 no-underline"
              >
                Open card
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        ) : null}
          </SparkSheet>
        </Suspense>
      ) : null}

      {activePeekItem !== null || peekSheetMounted ? (
        <Suspense fallback={null}>
          <RequestQuickPeekSheet
            open={activePeekItem !== null}
            onOpenChange={(open) => {
              if (!open) setPeekIndex(-1);
            }}
            item={activePeekItem}
            nextItem={nextPeekItem}
            index={peekIndex}
            total={peekItems.length}
            onStep={(delta) =>
              setPeekIndex((cur) => stepQuickPeekIndex(cur, peekItems.length, delta))
            }
            onOpenFull={(item) => {
              setPeekIndex(-1);
              navigate(item.fullHref);
            }}
            onApprove={canEdit ? handleApprovePeekItem : undefined}
            approving={approvingOne}
          />
        </Suspense>
      ) : null}

      {pendingDetach ? (
        <Suspense fallback={null}>
          <SparkConfirm
            tone="danger"
            kicker="Activation plan"
            title={
              pendingDetach.ids.length === 1
                ? `Detach "${pendingDetach.label ?? "this stop"}"?`
                : `Detach ${pendingDetach.ids.length} stops from this plan?`
            }
            body="The stops remain in the Master Tracker as unplanned."
            confirmLabel="Detach"
            busy={detaching}
            onConfirm={executeDetach}
            onCancel={() => setPendingDetach(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

const AttachUnplannedPanel: React.FC<{
  planId: string;
  tenantId: string;
  refreshKey: number;
  createHref: string;
  onAttached: () => void;
  onClose: () => void;
}> = ({ planId, tenantId, refreshKey, createHref, onAttached, onClose }) => {
  const { showAlert } = useAlertStore();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [commit, inFlight] =
    useMutation<AttachRequestsToPlanMutationType>(AttachRequestsToPlanMutation);

  useEscapeClose(true, onClose, {
    priority: LAYER_PRIORITY.FILTER,
    saving: inFlight,
  });

  const data = useLazyLoadQuery<PlanRequestsQueryType>(
    PlanRequestsQuery,
    {
      first: 100,
      q: q.trim() || null,
      filters: {
        tenantId,
        hasActivationPlan: false,
        dateSort: "asc",
        statusSlugs: ["pending", "queue", "approved", "scheduled"],
      },
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: `unplanned|${tenantId}|${q}|${refreshKey}`,
    },
  );
  const candidates =
    data.requests?.edges
      ?.map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [];

  const allSelected =
    candidates.length > 0 && selected.size === candidates.length;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(candidates.map((r) => r.id)));
  };

  const attach = () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    commit({
      variables: {
        input: { activationPlanId: planId, requestIds: ids },
      },
      onCompleted: (resp) => {
        if (!resp.attachRequestsToPlan?.success) {
          showAlert(
            resp.attachRequestsToPlan?.message || "Attach failed",
            "error",
          );
          return;
        }
        showAlert(
          `Attached ${resp.attachRequestsToPlan.updatedCount} request(s)`,
          "success",
        );
        setSelected(new Set());
        onAttached();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="space-y-3 plans-slide-down">
      <div className="flex flex-wrap gap-2 items-center">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search unplanned requests…"
          className="plans-input"
          style={{ flex: 1, minWidth: 180 }}
        />
        {candidates.length > 0 ? (
          <SparkGhostButton onClick={toggleAll}>
            {allSelected ? "Clear all" : "Select all"}
          </SparkGhostButton>
        ) : null}
        <SparkPrimaryButton
          disabled={inFlight || selected.size === 0}
          onClick={attach}
        >
          {inFlight
            ? "Attaching…"
            : selected.size
              ? `Attach ${selected.size}`
              : "Attach"}
        </SparkPrimaryButton>
      </div>
      {candidates.length === 0 ? (
        <div className="text-center py-6 px-3">
          <p className="spark-support mx-auto">
            Nothing unplanned — create a new request or add stops directly on
            this plan.
          </p>
          <SparkPrimaryLink to={createHref} className="mt-4 inline-flex">
            Add request
          </SparkPrimaryLink>
        </div>
      ) : (
        <ul className="space-y-1.5 max-h-64 overflow-y-auto">
          {candidates.map((r) => {
            const venue = venueLabel(r);
            const dateLabel = requestDateKey(r.date) ?? "";
            const on = selected.has(r.id);
            return (
              <li key={r.id}>
                <label
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer"
                  style={{
                    background: on
                      ? "rgba(var(--spark-accent-rgb),0.08)"
                      : "transparent",
                    border: `1px solid ${
                      on
                        ? "rgba(var(--spark-accent-rgb),0.35)"
                        : "var(--spark-border)"
                    }`,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(r.id)}
                    className="plans-roster-check"
                  />
                  <span className="text-sm flex-1 truncate">{venue}</span>
                  <span
                    className="text-xs shrink-0"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    {dateLabel}
                    {r.status?.slug
                      ? ` · ${r.status.name ?? r.status.slug}`
                      : ""}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const PlanDetailInner: React.FC<{ uuid: string }> = ({ uuid }) => {
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const { tenantId } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const canEditPlan = isAdmin || isClient;
  const environment = useRelayEnvironment();

  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<DetailTab>("schedule");
  const [rosterRows, setRosterRows] = useState<NonNullable<PlanRequestNode>[]>(
    [],
  );
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [editSheetMounted, setEditSheetMounted] = useState(false);
  const openEditDrawer = () => {
    setEditSheetMounted(true);
    setEditSheetOpen(true);
  };
  const [showAttach, setShowAttach] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addSheetMounted, setAddSheetMounted] = useState(false);
  const [addSheetDate, setAddSheetDate] = useState<string | null>(null);
  const [buyerPackOpen, setBuyerPackOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmDeletePlan, setConfirmDeletePlan] = useState(false);
  const [confirmApproveAll, setConfirmApproveAll] = useState(false);
  const [ownerOptions, setOwnerOptions] = useState<
    Array<{ id: string; label: string }>
  >([]);

  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const data = useLazyLoadQuery<ActivationPlanQueryType>(
    ActivationPlanQuery,
    { uuid },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `plan|${uuid}|${refreshKey}`,
    },
  );
  const plan = data.activationPlan;

  const [commitUpdate, updatingStage] =
    useMutation<UpdateActivationPlanMutationType>(UpdateActivationPlanMutation);
  const [commitDelete, deleting] =
    useMutation<DeleteActivationPlanMutationType>(DeleteActivationPlanMutation);
  const [commitApproveAll, approvingAll] =
    useMutation<ApprovePlanPendingRequestsMutationType>(
      ApprovePlanPendingRequestsMutation,
    );

  // Close More menu on outside click / Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreMenuOpen]);

  // Lazily load Spark owners when an admin opens the Edit Plan drawer
  // (follows cursor pages so orgs with >200 staff never silently drop owners).
  useEffect(() => {
    if (!editSheetOpen || !isAdmin || !tenantId || ownerOptions.length > 0) {
      return;
    }
    let cancelled = false;
    (async () => {
      const byId = new Map<string, { id: string; label: string }>();
      let after: string | null = null;
      for (let page = 0; page < PLAN_OWNERS_MAX_PAGES; page += 1) {
        const resp: UsersQueryType["response"] | undefined =
          await fetchQuery<UsersQueryType>(
            environment,
            UsersQuery,
            { filters: { tenantId, role: "SPARK" }, first: 200, after },
            { fetchPolicy: page === 0 ? "store-or-network" : "network-only" },
          ).toPromise();
        if (cancelled) return;
        const edges = resp?.users?.edges ?? [];
        for (const edge of edges) {
          const u = edge?.node;
          if (!u || byId.has(u.id)) continue;
          byId.set(u.id, {
            id: u.id,
            label:
              [u.firstName, u.lastName].filter(Boolean).join(" ") ||
              u.email ||
              "User",
          });
        }
        const pageInfo:
          | { readonly hasNextPage?: boolean | null; readonly endCursor?: string | null }
          | null
          | undefined = resp?.users?.pageInfo;
        if (!pageInfo?.hasNextPage || !pageInfo.endCursor || edges.length === 0) {
          break;
        }
        after = pageInfo.endCursor;
      }
      if (!cancelled) {
        const opts = [...byId.values()].sort((a, b) =>
          a.label.localeCompare(b.label),
        );
        setOwnerOptions(opts);
      }
    })().catch(() => {
      // Owner dropdown is optional
    });
    return () => {
      cancelled = true;
    };
  }, [editSheetOpen, isAdmin, tenantId, environment, ownerOptions.length]);

  const planChannels = useMemo(() => {
    if (!plan) return [];
    const activeTypes = plan.activationTypes ?? [];
    const outcomeChs = plan.outcomes?.channelCounts ?? [];
    return PLAN_CHANNEL_ORDER.filter(
      (ch) =>
        activeTypes.includes(ch) || outcomeChs.some((c) => c.channel === ch),
    );
  }, [plan]);

  const editInitialValues = useMemo(
    () =>
      plan
        ? {
            name: plan.name,
            conceptBrief: plan.conceptBrief,
            startDate: plan.startDate ?? undefined,
            endDate: plan.endDate ?? undefined,
            markets: plan.markets,
            activationTypes: plan.activationTypes,
            stage: plan.stage,
            targetCount: plan.targetCount,
            targetSamples: plan.targetSamples,
            targetUnitsSold: plan.targetUnitsSold,
            targetCases: plan.targetCases,
            budgetDollars: plan.budgetDollars,
            focusRetailers: plan.focusRetailers,
            focusSkus: plan.focusSkus,
            ownerId: plan.ownerId,
          }
        : undefined,
    [plan],
  );

  const pureDrop = isPureCaseDropChannels(planChannels);
  const primaryChannel: PlanChannelKey = planChannels[0] ?? "retail";
  const parsedBrief = useMemo(
    () => parsePlanStaffingBrief(plan?.conceptBrief),
    [plan?.conceptBrief],
  );
  const planStaffing = parsedBrief.staffing;

  const detailKpis = useMemo<FusedKpiTabItem[]>(() => {
    if (!plan) return [];
    const unitLabel = targetUnitLabelForChannels(planChannels);
    const sampled = plan.outcomes?.consumersSampled ?? 0;
    const sold = plan.outcomes?.unitsSold ?? 0;
    const cases = plan.outcomes?.casesCommitted ?? 0;
    const actualSpend = plan.outcomes?.actualSpend ?? 0;
    const bookedPct =
      plan.targetCount && plan.targetCount > 0
        ? Math.min(
            100,
            Math.round((plan.pipeline.planned / plan.targetCount) * 100),
          )
        : null;

    if (pureDrop) {
      return [
        {
          key: "planned",
          label: "Planned drops",
          figure: plan.pipeline.planned.toLocaleString("en-US"),
          note: plan.targetCount
            ? `${bookedPct}% of ${plan.targetCount} ${unitLabel} goal`
            : `${plan.pipeline.approved} approved`,
        },
        {
          key: "delivered",
          label: "Delivered",
          figure: plan.pipeline.verified.toLocaleString("en-US"),
          note:
            plan.pipeline.planned > 0
              ? `${Math.round((plan.pipeline.verified / plan.pipeline.planned) * 100)}% completed`
              : "Awaiting drops",
        },
        {
          key: "cases",
          label: "Cases committed",
          figure: cases.toLocaleString("en-US"),
          note: plan.targetCases
            ? `Goal: ${plan.targetCases.toLocaleString("en-US")} cases`
            : "Allocated across drops",
        },
        {
          key: "budget",
          label: "Budget & spend",
          figure:
            plan.budgetDollars != null
              ? `$${plan.budgetDollars.toLocaleString("en-US")}`
              : actualSpend > 0
                ? `$${actualSpend.toLocaleString("en-US")}`
                : "—",
          note:
            actualSpend > 0
              ? `$${actualSpend.toLocaleString("en-US")} logged spend`
              : plan.budgetDollars != null
                ? "Allocated campaign budget"
                : "No budget set",
        },
      ];
    }

    return [
      {
        key: "planned",
        label: "Planned stops",
        figure: plan.pipeline.planned.toLocaleString("en-US"),
        note: plan.targetCount
          ? `${bookedPct}% of ${plan.targetCount} ${unitLabel} goal`
          : `${plan.pipeline.verified} verified`,
      },
      {
        key: "sampled",
        label: "Consumers sampled",
        figure: sampled.toLocaleString("en-US"),
        note: plan.targetSamples
          ? `Goal: ${plan.targetSamples.toLocaleString("en-US")}`
          : "Across verified recaps",
      },
      {
        key: "sold",
        label: "Units sold",
        figure: sold.toLocaleString("en-US"),
        note:
          plan.outcomes?.conversionPct != null
            ? `${plan.outcomes.conversionPct}% sample-to-sale`
            : plan.targetUnitsSold
              ? `Goal: ${plan.targetUnitsSold.toLocaleString("en-US")}`
              : "Retail velocity",
      },
      {
        key: "cases",
        label: "Cases dropped",
        figure: cases.toLocaleString("en-US"),
        note: plan.targetCases
          ? `Goal: ${plan.targetCases.toLocaleString("en-US")} cases`
          : "Seeded & allocated",
      },
      {
        key: "budget",
        label: "Budget & spend",
        figure:
          plan.budgetDollars != null
            ? `$${plan.budgetDollars.toLocaleString("en-US")}`
            : actualSpend > 0
              ? `$${actualSpend.toLocaleString("en-US")}`
              : "—",
        note:
          actualSpend > 0
            ? `$${actualSpend.toLocaleString("en-US")} logged spend`
            : plan.budgetDollars != null
              ? "Campaign budget"
              : "Add budget in Edit",
      },
    ];
  }, [plan, planChannels, pureDrop]);

  const bump = () => {
    if (!plan) {
      setRefreshKey((k) => k + 1);
      return;
    }
    fetchQuery(environment, ActivationPlanQuery, { uuid }).subscribe({
      complete: () => setRefreshKey((k) => k + 1),
      error: () => setRefreshKey((k) => k + 1),
    });
  };

  if (!plan) {
    return (
      <div className="spark-card p-10 text-center">
        Plan not found.{" "}
        <Link to="/plans" className="underline">
          Back to plans
        </Link>
      </div>
    );
  }

  const trackerHref = `/requests/list?plan=${encodeURIComponent(plan.id)}`;
  const createHref = `/requests/create?plan=${encodeURIComponent(plan.id)}`;
  const aiWaveHref = `/requests/create?plan=${encodeURIComponent(plan.id)}&mode=wave`;
  const remainingToSchedule =
    plan.targetCount && plan.targetCount > plan.pipeline.planned
      ? plan.targetCount - plan.pipeline.planned
      : 0;
  const waveCount = Math.max(
    1,
    Math.min(50, remainingToSchedule > 0 ? remainingToSchedule : 10),
  );
  const mapWaveHref = buildPlanWaveHref({
    planId: plan.id,
    planUuid: plan.uuid,
    remainingCount: waveCount,
    focusRetailers: plan.focusRetailers,
    markets: plan.markets,
  });

  const health = planHealthForChannels(plan.pipeline, planChannels, plan.stage);
  const windowKind = planWindowKind(plan.startDate, plan.endDate);
  const ownerLabel = plan.ownerName || plan.ownerEmail || null;
  const stageKey = normalizeStageKey(plan.stage);
  const stageMeta = PLAN_STAGES[stageKey];
  const unitLabel = targetUnitLabelForChannels(planChannels);
  const pendingApprovalCount = plan.outcomes?.pendingApprovalCount ?? 0;

  const runRate = computePlanRunRateCallout({
    planned: plan.pipeline.planned,
    verified: plan.pipeline.verified,
    targetCount: plan.targetCount,
    startDate: plan.startDate,
    endDate: plan.endDate,
    unitLabel,
  });

  const handleQuickStageChange = (nextStage: PlanStageKey) => {
    if (nextStage === stageKey || updatingStage) return;
    commitUpdate({
      variables: {
        input: {
          id: plan.id,
          stage: nextStage,
        },
      },
      onCompleted: (resp) => {
        if (!resp.updateActivationPlan?.success) {
          showAlert(
            resp.updateActivationPlan?.message || "Could not change stage",
            "error",
          );
          return;
        }
        showAlert(`Stage set to ${PLAN_STAGES[nextStage].label}`, "success");
        bump();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const executeApproveAll = () => {
    setConfirmApproveAll(false);
    commitApproveAll({
      variables: { input: { activationPlanId: plan.id } },
      onCompleted: (resp) => {
        const res = resp.approvePlanPendingRequests;
        if (!res?.success) {
          showAlert(res?.message || "Could not approve pending stops", "error");
          return;
        }
        showAlert(res.message || "Approved all pending activations", "success");
        bump();
      },
      onError: (err) =>
        showAlert(err.message || "Could not approve pending stops", "error"),
    });
  };

  const executeRemovePlan = () => {
    setConfirmDeletePlan(false);
    commitDelete({
      variables: { input: { id: plan.id } },
      onCompleted: (resp) => {
        if (!resp.deleteActivationPlan?.success) {
          showAlert(
            resp.deleteActivationPlan?.message || "Delete failed",
            "error",
          );
          return;
        }
        showAlert("Plan deleted", "success");
        navigate("/plans");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const openAddDrawer = (seededDate?: string) => {
    setAddSheetDate(seededDate ?? plan.startDate ?? null);
    setAddSheetMounted(true);
    setAddSheetOpen(true);
  };

  const defaultState =
    plan.markets.find((m) => /^[A-Za-z]{2}$/.test(m.trim()))?.toUpperCase() ??
    null;

  return (
    <div className="plans-shell spark-fade-in">
      {/* 1. Header, Inline Stage Switcher & Multi-Channel Brief */}
      <div>
        <Link to="/plans" className="plans-back">
          ← All plans
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {canEditPlan ? (
              <div
                className="inline-flex items-center rounded-full p-0.5"
                role="radiogroup"
                aria-label="Plan lifecycle stage"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {STAGE_ORDER.map((s) => {
                  const active = s === stageKey;
                  const meta = PLAN_STAGES[s];
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={updatingStage}
                      onClick={() => handleQuickStageChange(s)}
                      className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full transition cursor-pointer"
                      style={{
                        background: active ? meta.bg : "transparent",
                        color: active ? meta.color : "var(--spark-text-meta)",
                      }}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span
                className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                style={{ background: stageMeta.bg, color: stageMeta.color }}
              >
                {stageMeta.label}
              </span>
            )}

            {planChannels.map((ch) => {
              const meta = PLAN_CHANNELS[ch];
              return (
                <span
                  key={ch}
                  className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                  style={{ background: meta.badgeBg, color: meta.badgeText }}
                >
                  {meta.label}
                </span>
              );
            })}
          </div>
        </div>

        <SparkPageHeader
          className="mt-2"
          title={plan.name}
          support={
            <>
              {WINDOW_LABEL[windowKind] ?? windowKind} ·{" "}
              {formatPlanWindow(plan.startDate, plan.endDate)}
              {plan.markets.length > 0 ? ` · ${plan.markets.join(", ")}` : ""}
              {ownerLabel ? ` · ${ownerLabel}` : ""}
            </>
          }
          action={
            <div className="flex items-center gap-3 shrink-0">
              <SparkIllustration
                kind={PLAN_CHANNELS[primaryChannel].illustration}
                size="xs"
                className="hidden sm:block shrink-0"
              />
              <span
                className="plans-health shrink-0"
                style={{ color: health.color }}
              >
                {health.label}
              </span>
            </div>
          }
        />

        {parsedBrief.brief ? (
          <p
            className="mt-2.5 max-w-3xl text-sm leading-relaxed"
            style={{ color: "var(--plan-muted)" }}
          >
            {parsedBrief.brief}
          </p>
        ) : null}

        {planStaffing ? (
          <div
            className="mt-3 rounded-xl px-4 py-3 space-y-2"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-xs font-semibold inline-flex items-center gap-1.5"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <Users size={12} strokeWidth={1.75} aria-hidden="true" />
                  BA staffing brief
                </span>
                {planStaffing.needsBas ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full tab-num"
                    style={{
                      background: "rgba(0, 121, 92, 0.12)",
                      color: "var(--spark-ok-ink, #00795c)",
                    }}
                  >
                    {planStaffing.basPerActivation
                      ? `${planStaffing.basPerActivation} Ignite BA${planStaffing.basPerActivation === 1 ? "" : "s"} / stop`
                      : "Ignite BAs required"}
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center text-[11px] font-medium px-2.5 py-0.5 rounded-full"
                    style={{
                      background: "rgba(var(--spark-ink-rgb), 0.06)",
                      color: "var(--plan-muted)",
                    }}
                  >
                    No Ignite BAs (client-run / drop-only)
                  </span>
                )}
                {planStaffing.needsBas &&
                (planStaffing.defaultStartTime || planStaffing.defaultEndTime) ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs tab-num"
                    style={{ color: "var(--plan-muted)" }}
                  >
                    <Clock size={12} strokeWidth={2} aria-hidden="true" />
                    {formatShiftWindowLabel(
                      planStaffing.defaultStartTime,
                      planStaffing.defaultEndTime,
                    )}
                  </span>
                ) : null}
                {planStaffing.needsBas && planStaffing.loadInTime ? (
                  <span
                    className="text-xs"
                    style={{ color: "var(--plan-muted)" }}
                  >
                    · Load-in:{" "}
                    <strong style={{ color: "var(--spark-text)" }}>
                      {planStaffing.loadInTime}
                    </strong>
                  </span>
                ) : null}
              </div>
              {canEditPlan ? (
                <button
                  type="button"
                  onClick={openEditDrawer}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    color: "var(--spark-ok-ink, #00795c)",
                  }}
                >
                  Edit staffing
                </button>
              ) : null}
            </div>
            {planStaffing.needsBas &&
            (planStaffing.attireAndRequirements ||
              planStaffing.assetsAndGear ||
              planStaffing.staffingScope) ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs pt-1">
                {planStaffing.attireAndRequirements ? (
                  <div>
                    <span
                      className="block text-[11px] font-medium"
                      style={{ color: "var(--plan-faint)" }}
                    >
                      Dress code &amp; requirements
                    </span>
                    <span style={{ color: "var(--spark-text)" }}>
                      {planStaffing.attireAndRequirements}
                    </span>
                  </div>
                ) : null}
                {planStaffing.assetsAndGear ? (
                  <div>
                    <span
                      className="block text-[11px] font-medium"
                      style={{ color: "var(--plan-faint)" }}
                    >
                      Gear &amp; event assets
                    </span>
                    <span style={{ color: "var(--spark-text)" }}>
                      {planStaffing.assetsAndGear}
                    </span>
                  </div>
                ) : null}
                {planStaffing.staffingScope ? (
                  <div>
                    <span
                      className="block text-[11px] font-medium"
                      style={{ color: "var(--plan-faint)" }}
                    >
                      BA role &amp; scope
                    </span>
                    <span style={{ color: "var(--spark-text)" }}>
                      {planStaffing.staffingScope}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : canEditPlan && !pureDrop ? (
          <div
            className="mt-3 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              background: "var(--spark-surface)",
              border: "1px dashed var(--spark-border)",
              color: "var(--plan-muted)",
            }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Users size={13} strokeWidth={2} aria-hidden="true" />
              Need Ignite Brand Ambassadors on this plan? Add default BA
              headcount, shift window, attire, and field gear.
            </span>
            <button
              type="button"
              onClick={openEditDrawer}
              className="font-semibold hover:underline cursor-pointer"
              style={{
                background: "transparent",
                border: "none",
                padding: 0,
                color: "var(--spark-ok-ink, #00795c)",
              }}
            >
              Add BA details →
            </button>
          </div>
        ) : null}

        {plan.focusRetailers.length > 0 || plan.focusSkus.length > 0 ? (
          <div className="flex flex-wrap gap-2 mt-3 text-xs">
            {plan.focusRetailers.map((r) => (
              <span
                key={`ret-${r}`}
                className="px-2.5 py-1 rounded-full"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--plan-muted)",
                }}
              >
                Account:{" "}
                <strong style={{ color: "var(--spark-text)" }}>{r}</strong>
              </span>
            ))}
            {plan.focusSkus.map((s) => (
              <span
                key={`sku-${s}`}
                className="px-2.5 py-1 rounded-full"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--plan-muted)",
                }}
              >
                SKU: <strong style={{ color: "var(--spark-text)" }}>{s}</strong>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* 2. Clean Primary Action Bar + Overflow More Menu */}
      <div className="flex flex-wrap gap-2 items-center">
        {canEditPlan ? (
          <SparkPrimaryButton onClick={() => openAddDrawer()}>
            <Plus size={15} aria-hidden="true" />
            {pureDrop ? "Add case drops" : "Add stops / drops"}
          </SparkPrimaryButton>
        ) : null}

        {canEditPlan && pendingApprovalCount > 0 ? (
          <button
            type="button"
            disabled={approvingAll}
            onClick={() => setConfirmApproveAll(true)}
            className="plans-btn-primary"
            style={{
              background: "var(--spark-orange, #c8501a)",
              color: "#fff",
            }}
          >
            <CheckCheck size={15} aria-hidden="true" />
            {approvingAll
              ? "Approving…"
              : `Approve pending (${pendingApprovalCount})`}
          </button>
        ) : null}

        {canEditPlan ? (
          <SparkGhostButton onClick={openEditDrawer}>
            <span className="inline-flex items-center gap-1.5">
              <Pencil size={13} aria-hidden="true" />
              Edit plan
            </span>
          </SparkGhostButton>
        ) : null}

        <SparkGhostButton onClick={() => setBuyerPackOpen(true)}>
          <span className="inline-flex items-center gap-1.5">
            <FileBarChart2 size={14} aria-hidden="true" />
            Buyer readout
          </span>
        </SparkGhostButton>

        {/* Overflow More menu */}
        <div className="relative" ref={moreMenuRef}>
          <SparkGhostButton
            onClick={() => setMoreMenuOpen((v) => !v)}
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
          >
            <span className="inline-flex items-center gap-1.5">
              <MoreHorizontal size={14} aria-hidden="true" />
              More
              <ChevronDown size={13} aria-hidden="true" />
            </span>
          </SparkGhostButton>
          {moreMenuOpen ? (
            <div
              role="menu"
              className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-60 rounded-xl shadow-lg p-1.5 z-40"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {canEditPlan ? (
                <>
                  <Link
                    to={mapWaveHref}
                    role="menuitem"
                    onClick={() => setMoreMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm spark-row-hover no-underline"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <MapIcon size={14} aria-hidden="true" />
                    Build wave on Account Map
                  </Link>
                  <Link
                    to={aiWaveHref}
                    role="menuitem"
                    onClick={() => setMoreMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm spark-row-hover no-underline"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <CalendarRange size={14} strokeWidth={1.65} aria-hidden="true" />
                    AI / Paste wave builder
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAttach((v) => !v);
                      setMoreMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm spark-row-hover cursor-pointer text-left"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Link2 size={14} aria-hidden="true" />
                    {showAttach ? "Hide attach existing" : "Attach existing requests"}
                  </button>
                </>
              ) : null}

              <Link
                to={trackerHref}
                role="menuitem"
                onClick={() => setMoreMenuOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm spark-row-hover no-underline"
                style={{ color: "var(--spark-text)" }}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Open in Master Tracker
              </Link>

              {isAdmin ? (
                <>
                  <div
                    className="my-1"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={deleting}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setConfirmDeletePlan(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm spark-row-hover cursor-pointer text-left"
                    style={{ color: "var(--spark-danger)" }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete plan
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* 3. Campaign Pacing, Targets & Outcomes Card */}
      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          items={detailKpis}
          ariaLabel="Campaign plan KPIs"
        />
        <div className="p-5 sm:p-6 space-y-4">
          <ActivationPlanPipelineStrip
            pipeline={plan.pipeline}
            channels={planChannels}
          />

          {runRate ? (
            <div
              className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2"
              style={{
                background:
                  runRate.tone === "warn"
                    ? "rgba(200, 80, 26, 0.08)"
                    : runRate.tone === "ok"
                      ? "rgba(0, 121, 92, 0.08)"
                      : "var(--spark-surface-2)",
                border:
                  runRate.tone === "warn"
                    ? "1px solid rgba(200, 80, 26, 0.25)"
                    : runRate.tone === "ok"
                      ? "1px solid rgba(0, 121, 92, 0.25)"
                      : "1px solid var(--spark-border)",
              }}
            >
              <div>
                <p className="text-sm font-semibold">{runRate.headline}</p>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--plan-muted)" }}
                >
                  {runRate.detail}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {plan.targetCount ? (
                  <span className="text-sm font-semibold tab-num">
                    {Math.min(
                      100,
                      Math.round(
                        (plan.pipeline.planned / plan.targetCount) * 100,
                      ),
                    )}
                    % booked
                  </span>
                ) : null}
                {canEditPlan && remainingToSchedule > 0 ? (
                  <Link
                    to={mapWaveHref}
                    data-testid="plan-pacing-schedule-wave-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold no-underline transition hover:opacity-90 active:scale-[0.98]"
                    style={{
                      background: "var(--spark-lime)",
                      color: "var(--spark-on-accent)",
                      border: "1px solid var(--spark-lime)",
                    }}
                  >
                    <MapIcon size={13} strokeWidth={2} aria-hidden="true" />
                    <span>
                      Schedule remaining {remainingToSchedule}{" "}
                      {remainingToSchedule === 1 ? "stop" : "stops"} as Wave
                    </span>
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          <StatusMixBar rows={rosterRows} pureDrop={pureDrop} />
        </div>
      </div>

      {/* 4. Attach Unplanned Requests Panel (when toggled from More menu) */}
      {showAttach && canEditPlan && tenantId ? (
        <div className="spark-card p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="spark-title text-lg font-semibold">
                Attach existing requests
              </h2>
              <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
                Pull unplanned Master Tracker stops onto this campaign plan.
              </p>
            </div>
            <SparkGhostButton onClick={() => setShowAttach(false)}>
              Close
            </SparkGhostButton>
          </div>
          <Suspense
            fallback={
              <div
                className="space-y-2.5 py-2"
                aria-busy="true"
                aria-label="Loading unplanned requests"
              >
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="spark-skeleton skeleton-block h-10 w-full rounded-lg"
                  />
                ))}
              </div>
            }
          >
            <AttachUnplannedPanel
              planId={plan.id}
              tenantId={tenantId}
              refreshKey={refreshKey}
              createHref={createHref}
              onAttached={bump}
              onClose={() => setShowAttach(false)}
            />
          </Suspense>
        </div>
      ) : null}

      {/* 5. Primary Hub Tabs: Schedule & Slate | Results & Proof */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LeafTabs
          ariaLabel="Plan sections"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            {
              key: "schedule",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays size={14} aria-hidden="true" />
                  {pureDrop
                    ? `Drop Slate (${plan.requestCount})`
                    : `Schedule & Slate (${plan.requestCount})`}
                </span>
              ),
            },
            {
              key: "results",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <BarChart3 size={14} aria-hidden="true" />
                  Results &amp; Proof
                </span>
              ),
            },
          ]}
        />
        <Link
          to={trackerHref}
          className="text-sm font-medium hover:underline"
          style={{ color: "var(--spark-ok-ink, #00795c)" }}
        >
          Full Tracker →
        </Link>
      </div>

      {activeTab === "schedule" ? (
        <div className="spark-card p-5 sm:p-6">
          {tenantId ? (
            <Suspense fallback={<PlanScheduleSkeleton />}>
              <PlanScheduleSection
                planId={plan.id}
                planUuid={plan.uuid}
                planName={plan.name}
                stageLabel={stageMeta.label}
                startDate={plan.startDate}
                endDate={plan.endDate}
                tenantId={tenantId}
                refreshKey={refreshKey}
                canEdit={canEditPlan}
                pureDrop={pureDrop}
                primaryChannel={primaryChannel}
                onOpenAdd={openAddDrawer}
                onChanged={bump}
                onStatusRows={setRosterRows}
              />
            </Suspense>
          ) : null}
        </div>
      ) : (
        <Suspense fallback={<PlanResultsFallbackSkeleton />}>
          <PlanResultsTab
            planUuid={plan.uuid}
            refreshKey={refreshKey}
            targets={{
              name: plan.name,
              channels: planChannels,
              targetCount: plan.targetCount,
              targetSamples: plan.targetSamples,
              targetUnitsSold: plan.targetUnitsSold,
              targetCases: plan.targetCases,
              budgetDollars: plan.budgetDollars,
            }}
          />
        </Suspense>
      )}

      {/* 6. Drawers & Confirm Dialogs */}
      {editSheetOpen || editSheetMounted ? (
        <Suspense fallback={null}>
          <PlanFormSheet
            open={editSheetOpen}
            onOpenChange={setEditSheetOpen}
            mode="edit"
            planId={plan.id}
            tenantId={tenantId}
            isAdmin={isAdmin}
            ownerOptions={ownerOptions}
            initialValues={editInitialValues}
            onSaved={() => bump()}
          />
        </Suspense>
      ) : null}

      {addSheetOpen || addSheetMounted ? (
        <Suspense fallback={null}>
          <AddPlanActivationSheet
            open={addSheetOpen}
            onOpenChange={setAddSheetOpen}
            planId={plan.id}
            planName={plan.name}
            tenantId={tenantId}
            planChannels={planChannels}
            planMarkets={plan.markets}
            planStartDate={plan.startDate}
            planEndDate={plan.endDate}
            defaultDate={addSheetDate}
            defaultStateCode={defaultState}
            defaultStaffing={planStaffing}
            focusSkus={plan.focusSkus}
            onAdded={bump}
          />
        </Suspense>
      ) : null}

      {buyerPackOpen ? (
        <Suspense fallback={null}>
          <BuyerProofPackSheet
            open={buyerPackOpen}
            onOpenChange={setBuyerPackOpen}
            tenantId={tenantId ? String(tenantId) : null}
            brandName={plan.name}
            initialStartDate={plan.startDate ?? undefined}
            initialEndDate={plan.endDate ?? undefined}
            initialRetailer={plan.focusRetailers[0] ?? ""}
            initialMarket={plan.markets[0] ?? ""}
            knownRetailers={plan.focusRetailers}
            knownMarkets={plan.markets}
          />
        </Suspense>
      ) : null}

      {confirmApproveAll ? (
        <Suspense fallback={null}>
          <SparkConfirm
            kicker="Co-approval"
            title={`Approve all ${pendingApprovalCount} pending ${
              pureDrop ? "case drop" : "activation"
            }${pendingApprovalCount === 1 ? "" : "s"}?`}
            body={
              pureDrop
                ? "This moves every pending case drop on this plan to Ready to ship and activates the plan."
                : "This moves every pending stop on this plan to Approved, creates staffing events for staffed stops, and activates the plan."
            }
            confirmLabel={`Approve ${pendingApprovalCount}`}
            busy={approvingAll}
            onConfirm={executeApproveAll}
            onCancel={() => setConfirmApproveAll(false)}
          />
        </Suspense>
      ) : null}

      {confirmDeletePlan ? (
        <Suspense fallback={null}>
          <SparkConfirm
            tone="danger"
            kicker="Delete plan"
            title={`Delete plan "${plan.name}"?`}
            body="Requests stay in the Master Tracker; they are only detached from this plan."
            confirmLabel="Delete plan"
            busy={deleting}
            onConfirm={executeRemovePlan}
            onCancel={() => setConfirmDeletePlan(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default function PlanDetail() {
  const { uuid } = useParams<{ uuid: string }>();

  return (
    <Layout>
      {!uuid ? (
        <p style={{ color: "var(--plan-muted)" }}>Missing plan id.</p>
      ) : (
        <Suspense fallback={<PlanDetailSkeleton />}>
          <PlanDetailInner uuid={uuid} />
        </Suspense>
      )}
    </Layout>
  );
}

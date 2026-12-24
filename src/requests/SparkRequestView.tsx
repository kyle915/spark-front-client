import RequestActivityTimeline from "./RequestActivityTimeline";
import { useViewOnly } from "@/hooks/useViewOnly";
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  MapPin,
  MoreHorizontal,
  Package,
  Pencil,
  Printer,
  RotateCw,
  Store,
  UserPlus,
  X,
} from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useAdoptRecordTenant } from "@/hooks/useAdoptRecordTenant";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import { UpsertRequestReviewedMutation } from "@/api/mutations/UpsertRequestReviewedMutation";
import type { UpsertRequestReviewedMutation as UpsertRequestReviewedMutationType } from "@api/mutations/__generated__/UpsertRequestReviewedMutation.graphql";
import { UpdateRequestStoreManagerMutation } from "@/api/mutations/UpdateRequestStoreManagerMutation";
import type { UpdateRequestStoreManagerMutation as UpdateRequestStoreManagerMutationType } from "@api/mutations/__generated__/UpdateRequestStoreManagerMutation.graphql";
import { REQUEST_DECLINE_QUICK_REASONS } from "@/components/pages/approvals/clientApprovalTriage";
import { commitLocalUpdate, fetchQuery } from "relay-runtime";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import Layout from "@/layout/Layout";
import AskAiButton from "@/components/ai/AskAiButton";
import LeafTabs, { type LeafTabOption } from "@/motion/LeafTabs";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import useSparkRole from "@/hooks/useSparkRole";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import environment, { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
  subscribeRequestApprovalChanged,
} from "./requestApprovalSync";
import { RequestUuidQuery } from "@api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";
import { RequestFieldReportsQuery } from "@api/queries/RequestFieldReportsQuery";
import type { RequestFieldReportsQuery as RequestFieldReportsQueryType } from "@api/queries/__generated__/RequestFieldReportsQuery.graphql";
import { UsersQuery } from "@api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import InternalNotesPanel from "./InternalNotesPanel";
import EventAttendanceTable from "./EventAttendanceTable";
import EventMileagePanel from "./EventMileagePanel";
import WalkupCodePanel from "./WalkupCodePanel";
import EventRosterPanel from "./EventRosterPanel";
import SmartStaffingPanel from "./SmartStaffingPanel";
import { pickHeroImage } from "@/utils/recapFileUrl";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { displayBaCount } from "@/public/form/eventActivationSchedule";
import { recapTypeForRow, type RecapTypeKey } from "@/lib/activationBucket";
import { sumConversionBases } from "@/shared/sparkStat";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import {
  buildGoogleCalendarUrl,
  downloadShiftsIcs,
  type BookedShiftCalendarData,
} from "@/public/jobs/shiftCalendar";
import {
  ianaForVenueTz,
  pickHourMinute,
  pickYmd,
  venueLocalToUtcIso,
} from "@/utils/venueTimezone";
import { CanEdit } from "@/shared/ViewOnly";

const LocationMap = lazy(() => import("@shared/LocationMap"));
const ShiftReplayPanel = lazy(() => import("./ShiftReplayPanel"));
const InviteBAModal = lazy(() => import("./InviteBAModal"));
const CancelDemoDialog = lazy(() => import("./CancelDemoDialog"));
const SparkOverlay = lazy(() => import("@/shared/SparkOverlay"));

type Mentionable = { id: string; name: string; email: string };

export type LifecycleStepKey =
  | "requested"
  | "approved"
  | "staffed"
  | "shift_complete"
  | "recap_approved";

export type LifecycleStepState = "done" | "current" | "upcoming" | "halted";

export interface RequestLifecycleStep {
  key: LifecycleStepKey;
  label: string;
  state: LifecycleStepState;
  detail?: string;
}

export interface RequestLifecycleEventLike {
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  statusSlug?: string | null;
  hasAmbassadors?: boolean;
  recapCount?: number;
  approvedRecapCount?: number;
}

export interface RequestLifecycleInput {
  statusSlug?: string | null;
  hasApprovedBy?: boolean;
  events?: ReadonlyArray<RequestLifecycleEventLike | null> | null;
  requestDate?: string | null;
  requestEndTime?: string | null;
  nowMs?: number;
}

const HALTED_SLUGS = new Set(["declined", "cancelled", "canceled", "suspended"]);
const STAFFED_EVENT_SLUGS = new Set([
  "scheduled",
  "staffed",
  "booked",
  "confirmed",
  "active",
  "in_progress",
  "done",
  "completed",
  "complete",
  "finished",
]);
const COMPLETE_EVENT_SLUGS = new Set([
  "done",
  "completed",
  "complete",
  "finished",
]);

function isPastTimestamp(
  endIso: string | null | undefined,
  dateIso: string | null | undefined,
  nowMs: number,
): boolean {
  if (endIso) {
    const parsed = Date.parse(endIso);
    if (Number.isFinite(parsed)) {
      return parsed < nowMs;
    }
  }
  const ymd = pickYmd(dateIso);
  if (ymd) {
    const d = new Date(nowMs);
    const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return ymd < todayYmd;
  }
  return false;
}

/**
 * Pure 5-step Activation Lifecycle derivation from fields already queried on
 * `RequestUuidQuery` (zero extra backend fields required).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function computeRequestLifecycleSteps(
  input: RequestLifecycleInput,
): RequestLifecycleStep[] {
  const slug = (input.statusSlug ?? "").trim().toLowerCase();
  const events = (input.events ?? []).filter(
    (e): e is RequestLifecycleEventLike => Boolean(e),
  );
  const nowMs = input.nowMs ?? Date.now();

  if (HALTED_SLUGS.has(slug)) {
    const haltedLabel =
      slug === "declined"
        ? "Declined"
        : slug === "suspended"
          ? "Suspended"
          : "Cancelled";
    return [
      { key: "requested", label: "Requested", state: "done" },
      { key: "approved", label: "Approved", state: "halted", detail: haltedLabel },
      { key: "staffed", label: "Staffed", state: "upcoming" },
      { key: "shift_complete", label: "Shift Complete", state: "upcoming" },
      { key: "recap_approved", label: "Recap Approved", state: "upcoming" },
    ];
  }

  const totalApprovedRecaps = events.reduce(
    (sum, ev) => sum + (ev.approvedRecapCount ?? 0),
    0,
  );
  const totalFiledRecaps = events.reduce(
    (sum, ev) => sum + (ev.recapCount ?? 0),
    0,
  );

  const isRecapApproved = totalApprovedRecaps > 0;
  const hasAnyRecap = totalFiledRecaps > 0 || isRecapApproved;

  const isExplicitlyApproved =
    slug === "approved" ||
    slug === "scheduled" ||
    slug === "done" ||
    slug === "completed" ||
    Boolean(input.hasApprovedBy) ||
    events.length > 0;

  const eventMarkedComplete = events.some((ev) =>
    COMPLETE_EVENT_SLUGS.has((ev.statusSlug ?? "").trim().toLowerCase()),
  );
  const eventPastWindow =
    isExplicitlyApproved &&
    (events.length > 0
      ? events.some((ev) =>
          isPastTimestamp(ev.endTime ?? ev.startTime, ev.date, nowMs),
        )
      : isPastTimestamp(input.requestEndTime, input.requestDate, nowMs));

  const isShiftComplete =
    isRecapApproved ||
    hasAnyRecap ||
    slug === "done" ||
    slug === "completed" ||
    eventMarkedComplete ||
    eventPastWindow;

  const isStaffed =
    isShiftComplete ||
    slug === "scheduled" ||
    events.some(
      (ev) =>
        Boolean(ev.hasAmbassadors) ||
        STAFFED_EVENT_SLUGS.has((ev.statusSlug ?? "").trim().toLowerCase()),
    );

  const isApproved = isStaffed || isExplicitlyApproved;

  const steps: RequestLifecycleStep[] = [
    { key: "requested", label: "Requested", state: "done" },
    {
      key: "approved",
      label: "Approved",
      state: isApproved ? "done" : "current",
      detail: isApproved ? undefined : "Awaiting approval",
    },
    {
      key: "staffed",
      label: "Staffed",
      state: isStaffed ? "done" : isApproved ? "current" : "upcoming",
      detail: !isStaffed && isApproved ? "Scheduling crew" : undefined,
    },
    {
      key: "shift_complete",
      label: "Shift Complete",
      state: isShiftComplete ? "done" : isStaffed ? "current" : "upcoming",
      detail: !isShiftComplete && isStaffed ? "Scheduled" : undefined,
    },
    {
      key: "recap_approved",
      label: "Recap Approved",
      state: isRecapApproved
        ? "done"
        : isShiftComplete
          ? "current"
          : "upcoming",
      detail:
        !isRecapApproved && isShiftComplete
          ? hasAnyRecap
            ? "In review"
            : "Awaiting recap"
          : undefined,
    },
  ];

  return steps;
}

// A recap can be a legacy `Recap` or a custom-template `CustomRecap`. They
// share the Master Tracker chip but differ in shape, so the Field Reports
// panel normalizes each into this one card model and renders a single grid.
type RecapCard = {
  uuid: string;
  // Detail route — legacy and custom recaps live on different pages.
  viewPath: string;
  name: string | null;
  approved: boolean;
  totalEngagements: number | null;
  productsSold: number | null;
  consumersSampled: number | null;
  isDryDemo: boolean;
  peopleEngaged: number | null;
  recapType: RecapTypeKey;
  // 3rd-party / agency recap: listed, but kept out of every total.
  excludeFromAggregates: boolean;
  baName: string | null;
  hero: string | null;
  fileCount: number;
};

type FieldReportsEvent = NonNullable<
  NonNullable<RequestFieldReportsQueryType["response"]["request"]>["events"]
>[number];
type LegacyRecap = NonNullable<
  NonNullable<FieldReportsEvent>["recaps"]
>[number];
type CustomRecap = NonNullable<
  NonNullable<FieldReportsEvent>["customRecaps"]
>[number];

const baNameFrom = (
  user: { firstName?: string | null; lastName?: string | null } | null | undefined,
): string | null =>
  [user?.firstName, user?.lastName].filter(Boolean).join(" ") || null;

const normalizeLegacyRecap = (recap: NonNullable<LegacyRecap>): RecapCard => ({
  uuid: String(recap.uuid),
  viewPath: `/recap/view/${recap.uuid}`,
  name: recap.name ?? null,
  approved: Boolean(recap.approved),
  totalEngagements: recap.totalEngagements ?? null,
  productsSold: recap.productsSold ?? null,
  consumersSampled: null,
  isDryDemo: false,
  peopleEngaged: null,
  recapType: recapTypeForRow(recap.recapType, null),
  excludeFromAggregates: false,
  baName: baNameFrom(recap.ambassador?.user),
  hero: pickHeroImage(recap.recapFiles ?? []),
  fileCount: (recap.recapFiles ?? []).filter(
    (f) => f && (f.file?.toString() || "").length > 0,
  ).length,
});

const normalizeCustomRecap = (recap: NonNullable<CustomRecap>): RecapCard => ({
  uuid: String(recap.uuid),
  // Custom recaps render on their own detail page (RecapCustomView).
  viewPath: `/recap/view-custom/${recap.uuid}`,
  name: recap.name ?? null,
  approved: Boolean(recap.approved),
  totalEngagements: recap.totalEngagements ?? null,
  // CustomRecap exposes a single soldUnits count rather than productsSold.
  productsSold: recap.soldUnits ?? null,
  consumersSampled: recap.consumersSampled ?? null,
  isDryDemo: Boolean(recap.isDryDemo),
  peopleEngaged: recap.peopleEngaged ?? null,
  recapType: recapTypeForRow(recap.recapType, null),
  excludeFromAggregates: Boolean(recap.excludeFromAggregates),
  baName: baNameFrom(recap.ambassador?.user),
  // CustomRecap precomputes a browser-renderable hero URL server-side; the
  // file list isn't fetched here, just its count.
  hero: recap.heroImageUrl ?? null,
  fileCount: recap.customRecapFilesCount ?? 0,
});

function readLinkedSheetUrl(tenantId: string | null | undefined): string {
  if (!tenantId) return "";
  try {
    return localStorage.getItem(`@spark.linkedSheet.url/${tenantId}`) ?? "";
  } catch {
    return "";
  }
}

const MENTION_ROSTER_PAGE_SIZE = 100;

function extractAdminMentionables(
  edges: ReadonlyArray<
    NonNullable<NonNullable<UsersQueryType["response"]["users"]>["edges"]>[number]
  >,
): Mentionable[] {
  const seen = new Set<string>();
  return edges
    .map((e) => e?.node)
    .filter((n): n is NonNullable<typeof n> => Boolean(n))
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
    .filter((m) => {
      if (!m.email || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
}

/**
 * Zero-waterfall NotesLoader:
 * - Client users NEVER query `UsersQuery` (eliminates 21-page client waterfall).
 * - Admin users lazy-fetch `@mention` candidates only when the note composer is
 *   focused or `@` is typed.
 */
const NotesLoader: React.FC<{
  requestUuid: string;
  requestLabel: string;
  isAdmin: boolean;
}> = ({ requestUuid, requestLabel, isAdmin }) => {
  const { tenantId } = useAuthStore();
  const filters = useMemo(() => (tenantId ? { tenantId } : null), [tenantId]);
  const [mentionables, setMentionables] = useState<Mentionable[]>([]);
  const loadSeqRef = useRef(0);
  const loadedTenantRef = useRef<string | null>(null);
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
    };
  }, []);

  // Reset cached mentionables when switching tenants or dropping out of admin mode.
  useEffect(() => {
    loadSeqRef.current += 1;
    loadedTenantRef.current = null;
    loadingRef.current = false;
    setMentionables((prev) => (prev.length > 0 ? [] : prev));
  }, [tenantId, isAdmin]);

  const triggerMentionLoad = useCallback(() => {
    if (!isAdmin) return;
    const tenantKey = tenantId ? String(tenantId) : "__all__";
    if (loadingRef.current || loadedTenantRef.current === tenantKey) return;

    loadingRef.current = true;
    const seq = ++loadSeqRef.current;

    const walk = async () => {
      type Edge = NonNullable<
        NonNullable<UsersQueryType["response"]["users"]>["edges"]
      >[number];
      const collected: Edge[] = [];
      try {
        const firstPage = await fetchQuery<UsersQueryType>(
          environment,
          UsersQuery,
          { filters, first: MENTION_ROSTER_PAGE_SIZE },
          { fetchPolicy: "store-or-network" },
        ).toPromise();
        if (!mountedRef.current || loadSeqRef.current !== seq) return;
        for (const edge of firstPage?.users?.edges ?? []) {
          collected.push(edge);
        }
        setMentionables(extractAdminMentionables(collected));

        let after = firstPage?.users?.pageInfo?.endCursor ?? null;
        let hasNext = Boolean(firstPage?.users?.pageInfo?.hasNextPage && after);
        let pages = 0;
        while (hasNext && after && pages < 20) {
          pages += 1;
          const next = await fetchQuery<UsersQueryType>(
            environment,
            UsersQuery,
            { filters, first: MENTION_ROSTER_PAGE_SIZE, after },
            { fetchPolicy: "network-only" },
          ).toPromise();
          if (!mountedRef.current || loadSeqRef.current !== seq) return;
          for (const edge of next?.users?.edges ?? []) {
            collected.push(edge);
          }
          setMentionables(extractAdminMentionables(collected));
          after = next?.users?.pageInfo?.endCursor ?? null;
          hasNext = Boolean(next?.users?.pageInfo?.hasNextPage && after);
        }
        if (mountedRef.current && loadSeqRef.current === seq) {
          loadedTenantRef.current = tenantKey;
        }
      } catch {
        /* non-blocking: note composer still works without mention directory */
      } finally {
        if (loadSeqRef.current === seq) {
          loadingRef.current = false;
        }
      }
    };

    void walk();
  }, [isAdmin, tenantId, filters]);

  return (
    <div
      onFocusCapture={(e) => {
        if (!isAdmin) return;
        if (e.target instanceof HTMLTextAreaElement) {
          triggerMentionLoad();
        }
      }}
      onKeyDownCapture={(e) => {
        if (!isAdmin) return;
        if (e.key === "@") {
          triggerMentionLoad();
        }
      }}
    >
      <InternalNotesPanel
        requestUuid={requestUuid}
        requestLabel={requestLabel}
        mentionables={isAdmin ? mentionables : []}
      />
    </div>
  );
};

const KNOWN_ACRONYMS = new Set([
  "BP",
  "KSP",
  "LLC",
  "USA",
  "IGA",
  "HEB",
  "ABC",
  "THC",
  "CBD",
]);

const cleanVenueTitle = (raw: string | null | undefined): string => {
  const stripped = (raw ?? "")
    .trim()
    .replace(/\s*[·•-]\s*\d{4}-\d{2}-\d{2}(?:\s*\(\d+\/\d+\))?\s*$/, "")
    .trim();
  if (!stripped) return "";
  return stripped
    .split(/(\s+)/)
    .map((token) => {
      if (/^\s+$/.test(token)) return token;
      const core = token.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");
      if (core && KNOWN_ACRONYMS.has(core.toUpperCase())) {
        return token.replace(core, core.toUpperCase());
      }
      if (token === token.toLowerCase() && /[a-z]/.test(token)) {
        return token.replace(/[a-z]/, (c) => c.toUpperCase());
      }
      return token;
    })
    .join("");
};

const cleanDisplayNotes = (raw: string | null | undefined): string =>
  (raw ?? "")
    .replace(/(?:^|\n)\s*BA count:\s*\d+\s*(?=\n|$)/gi, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const parseCalendarDate = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
  const d = parseCalendarDate(raw);
  if (!d) return raw;
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const fmtTime = (raw: string | null | undefined) => {
  if (!raw) return "";
  const m = raw.match(/(?:^|T)(\d{2}):(\d{2})/);
  if (!m) return raw;
  const h = parseInt(m[1], 10);
  if (!Number.isFinite(h)) return raw;
  const meridiem = h >= 12 ? "PM" : "AM";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${m[2]} ${meridiem}`;
};

const STATUS_CHIP: Record<string, string> = {
  pending: "chip chip-orange",
  queue: "chip chip-gold",
  approved: "chip chip-lime",
  scheduled: "chip chip-sky",
  done: "chip chip-lime",
  declined: "chip chip-muted",
  cancelled: "chip chip-muted",
  canceled: "chip chip-muted",
};

type Request = NonNullable<RequestUuidQueryType["response"]["request"]>;

async function callApprovalMutation(
  mutation: "approveRequest" | "declineRequest",
  variables: Record<string, unknown>,
): Promise<{ success: boolean; message: string }> {
  const inputType =
    mutation === "approveRequest" ? "ApproveRequestInput" : "DeclineRequestInput";
  // Names the brand on screen, which a login with several brands needs.
  const json = await executeAuthenticatedGraphQL<
    Record<string, { success: boolean; message: string } | null>
  >(
    `
      mutation Run($input: ${inputType}!) {
        ${mutation}(input: $input) {
          success
          message
        }
      }
    `,
    variables,
    { operationKind: "mutation" },
  );
  if (json.errors?.length) {
    return {
      success: false,
      message: json.errors.map((e) => e.message).join("; "),
    };
  }
  const r = json?.data?.[mutation];
  return {
    success: Boolean(r?.success),
    message: r?.message ?? "",
  };
}

const HAIRLINE = "1px solid var(--spark-hairline, var(--spark-border))";

type OpsTabKey = "staffing" | "attendance" | "field_ops" | "notes" | "activity";

const LifecycleStepper: React.FC<{ steps: RequestLifecycleStep[] }> = ({
  steps,
}) => (
  <section
    data-testid="request-lifecycle-stepper"
    aria-label="Activation lifecycle"
    className="spark-card px-4 py-3.5"
  >
    <ol className="m-0 p-0 list-none grid grid-cols-2 sm:grid-cols-5 gap-3">
      {steps.map((step, idx) => {
        const isDone = step.state === "done";
        const isCurrent = step.state === "current";
        const isHalted = step.state === "halted";
        const isLast = idx === steps.length - 1;
        return (
          <li
            key={step.key}
            aria-current={isCurrent ? "step" : undefined}
            className="relative flex items-start gap-2.5 min-w-0"
          >
            {!isLast ? (
              <span
                aria-hidden="true"
                className="hidden sm:block absolute left-6 right-0 top-[11px] h-px"
                style={{
                  background: isDone
                    ? "var(--spark-ok-border, var(--spark-border))"
                    : "var(--spark-hairline, var(--spark-border))",
                }}
              />
            ) : null}
            <span
              aria-hidden="true"
              className="relative z-10 w-[22px] h-[22px] rounded-md grid place-items-center shrink-0 text-xs font-semibold tab-num"
              style={
                isDone
                  ? {
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }
                  : isCurrent
                    ? {
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                        border: "1px solid var(--spark-lime)",
                      }
                    : isHalted
                      ? {
                          background: "rgba(239, 90, 42, 0.14)",
                          color: "var(--spark-flag-ink)",
                          border: "1px solid rgba(239, 90, 42, 0.4)",
                        }
                      : {
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-meta)",
                          border: "1px solid var(--spark-border)",
                        }
              }
            >
              {isDone ? (
                <Check size={12} strokeWidth={2.4} />
              ) : isHalted ? (
                <X size={12} strokeWidth={2.4} />
              ) : (
                idx + 1
              )}
            </span>
            <div className="min-w-0 pt-0.5">
              <p
                className="text-xs font-semibold m-0 leading-tight truncate"
                style={{
                  color:
                    isDone || isCurrent
                      ? "var(--spark-text)"
                      : isHalted
                        ? "var(--spark-orange)"
                        : "var(--spark-text-meta)",
                }}
              >
                {step.label}
              </p>
              {step.detail ? (
                <p
                  className="text-xs m-0 mt-0.5 leading-tight truncate"
                  style={{
                    color: isHalted
                      ? "var(--spark-orange)"
                      : "var(--spark-text-meta)",
                  }}
                >
                  {step.detail}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  </section>
);

const Inner: React.FC<{ uuid: string; from: string }> = ({ uuid, from }) => {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { tenantId, tenantSlug } = useAuthStore();
  const role = useSparkRole();
  const viewOnly = useViewOnly();
  const [refreshKey, setRefreshKey] = useState(0);
  const load = () => setRefreshKey((k) => k + 1);
  // Who is booked is not part of the request, so it is read again on its own:
  // the page stays as it is while the counts and the roster change.
  const [staffingKey, setStaffingKey] = useState(0);
  const refreshStaffing = useCallback(() => setStaffingKey((k) => k + 1), []);
  useEffect(() => {
    return subscribeRequestApprovalChanged(
      () => setRefreshKey((k) => k + 1),
      { matchUuid: uuid, ignoreSource: "request-detail" },
    );
  }, [uuid]);
  const data = useLazyLoadQuery<RequestUuidQueryType>(
    RequestUuidQuery,
    { uuid },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );
  const request = data.request as Request | null;
  // Deep link opened under another client → switch to the request's own.
  useAdoptRecordTenant(data.request?.tenant, "request");

  const [busy, setBusy] = useState(false);
  const [commitDecline] = useMutation<DeclineRequestMutationType>(DeclineRequestMutation);
  const [commitReviewed, isSavingReviewed] =
    useMutation<UpsertRequestReviewedMutationType>(UpsertRequestReviewedMutation);
  const [commitStoreManager, isSavingStoreManager] =
    useMutation<UpdateRequestStoreManagerMutationType>(UpdateRequestStoreManagerMutation);
  const [decliningOpen, setDecliningOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [editingStoreManager, setEditingStoreManager] = useState(false);
  const [smNameDraft, setSmNameDraft] = useState("");
  const [smPhoneDraft, setSmPhoneDraft] = useState("");
  const [approveOpen, setApproveOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [calendarMenuOpen, setCalendarMenuOpen] = useState(false);
  const moreActionsRef = useRef<HTMLDivElement | null>(null);
  const calendarMenuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(
    moreActionsOpen,
    () => setMoreActionsOpen(false),
    moreActionsRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  useDismissableLayer(
    calendarMenuOpen,
    () => setCalendarMenuOpen(false),
    calendarMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  const spawnedEvents = useMemo(
    () =>
      (request?.events ?? []).filter((e): e is NonNullable<typeof e> =>
        Boolean(e?.uuid),
      ),
    [request?.events],
  );

  const opsTabOptions = useMemo<LeafTabOption<OpsTabKey>[]>(() => {
    if (role.isClient) return [];
    const tabs: LeafTabOption<OpsTabKey>[] = [];
    if (role.isAdmin && spawnedEvents.length > 0) {
      tabs.push({ key: "staffing", label: "Staffing & Roster" });
    }
    if (spawnedEvents.length > 0) {
      tabs.push({ key: "attendance", label: "Attendance & Replay" });
    }
    if (role.isAdmin && spawnedEvents.length > 0) {
      tabs.push({ key: "field_ops", label: "Mileage & Walk-up" });
    }
    tabs.push({ key: "notes", label: "Internal Notes" });
    if (role.isAdmin) {
      tabs.push({ key: "activity", label: "Activity" });
    }
    return tabs;
  }, [role.isClient, role.isAdmin, spawnedEvents.length]);

  const [opsTab, setOpsTab] = useState<OpsTabKey>("staffing");
  const effectiveOpsTab: OpsTabKey = useMemo(() => {
    if (opsTabOptions.some((t) => t.key === opsTab)) return opsTab;
    return opsTabOptions[0]?.key ?? "notes";
  }, [opsTab, opsTabOptions]);

  const firstEvent = (request?.events ?? []).find(
    (e): e is NonNullable<typeof e> => Boolean(e),
  );
  const eventForInvite = (firstEvent?.id as string | undefined) ?? null;
  const eventForInviteDate =
    (firstEvent?.date as string | undefined | null) ?? null;
  const eventForInviteAddress =
    (firstEvent?.address as string | undefined | null) ?? null;

  if (!request) {
    return (
      <div
        className="spark-card p-10 text-center max-w-3xl"
        style={{ color: "var(--spark-text-meta)" }}
      >
        Request not found.
      </div>
    );
  }

  const slug = (request.status?.slug ?? request.status?.name ?? "")
    .toString()
    .toLowerCase();
  const statusLabel =
    request.status?.name?.trim() ||
    (slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : "Request");
  const chipClass = STATUS_CHIP[slug] ?? "chip chip-muted";
  const reqId = `REQ-${String(request.id).slice(-4).toUpperCase()}`;
  const venue =
    cleanVenueTitle(
      request.retailer?.name || request.retailerName || request.name,
    ) || "—";
  const market = request.market?.trim() || null;
  const fullAddress = (() => {
    const street = (
      request.address ||
      request.retailerAddress ||
      request.retailer?.address ||
      ""
    ).trim();
    if (street && /\b\d{5}\b/.test(street)) return street;
    const tail = (request.market ?? "").split(", ").filter(
      (p) => p && !street.toLowerCase().includes(p.toLowerCase()),
    );
    return [street, ...tail].filter(Boolean).join(", ");
  })();
  const requestorName =
    request.client?.name?.trim() ||
    request.clientName?.trim() ||
    [request.createdBy?.firstName, request.createdBy?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    request.requestorEmail ||
    request.clientEmail ||
    "—";
  const requestorEmail =
    request.requestorEmail?.trim() ||
    request.clientEmail?.trim() ||
    request.client?.email?.trim() ||
    request.createdBy?.email?.trim() ||
    null;
  const approverName =
    [request.approvedBy?.firstName, request.approvedBy?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    request.approvedBy?.email?.trim() ||
    null;
  const approverEmail = request.approvedBy?.email?.trim() || null;
  const rmmName = request.rmmAsigned
    ? [request.rmmAsigned.firstName, request.rmmAsigned.lastName]
        .filter(Boolean)
        .join(" ")
        .trim()
    : "";
  const rmmEmail = request.rmmAsigned?.email?.trim() || null;

  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
  const samePerson = (
    nameA: string | null | undefined,
    emailA: string | null | undefined,
    nameB: string | null | undefined,
    emailB: string | null | undefined,
  ): boolean => {
    if (emailA && emailB && norm(emailA) === norm(emailB)) return true;
    if (
      nameA &&
      nameB &&
      nameA !== "—" &&
      nameB !== "—" &&
      norm(nameA) === norm(nameB)
    )
      return true;
    return false;
  };
  const rmmSameAsRequestor = samePerson(
    requestorName,
    requestorEmail,
    rmmName,
    rmmEmail,
  );
  const approverSameAsRequestor = samePerson(
    requestorName,
    requestorEmail,
    approverName,
    approverEmail,
  );
  const approverSameAsRmm =
    !rmmSameAsRequestor &&
    samePerson(rmmName, rmmEmail, approverName, approverEmail);

  const distributorName =
    request.distributor?.name?.trim() ||
    request.distributorName?.trim() ||
    null;
  const distributorEmail =
    request.distributor?.email?.trim() ||
    request.distributorEmail?.trim() ||
    null;
  const firstStoreManager = (request.storeManagers ?? [])[0] ?? null;
  const storeManagerName =
    request.storeManagerName?.trim() ||
    firstStoreManager?.name?.trim() ||
    null;
  const storeManagerPhone =
    request.storeManagerPhone?.trim() ||
    firstStoreManager?.phone?.trim() ||
    request.retailer?.storeContact?.trim() ||
    request.retailerStoreContact?.trim() ||
    null;
  const hasStoreManager = Boolean(storeManagerName || storeManagerPhone);
  const rawNotes = request.notes?.trim() || "";
  const baCount = displayBaCount(request.baCount, rawNotes);
  const notesText = cleanDisplayNotes(rawNotes);
  const primaryDateIso = request.startTime ?? request.date ?? null;
  const primaryDateLabel = fmtDate(primaryDateIso);
  const timeRangeLabel =
    request.startTime && request.endTime
      ? `${fmtTime(request.startTime)} – ${fmtTime(request.endTime)}`
      : request.startTime
        ? fmtTime(request.startTime)
        : null;
  const scope = request.retailer?.isNational ? "National" : "Local";
  const mapsHref = fullAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`
    : null;
  const linkedSheetUrl = readLinkedSheetUrl(tenantId);

  const brandName =
    request.billingEntity?.name?.trim() ||
    (tenantSlug ? cleanVenueTitle(tenantSlug.replace(/-/g, " ")) : null);

  const hasApprovedRecap = (request.events ?? []).some(
    (ev) =>
      (ev?.recaps ?? []).some((r) => r?.approved) ||
      (ev?.customRecaps ?? []).some((r) => r?.approved),
  );
  const hasAnyFiledRecap = (request.events ?? []).some(
    (ev) =>
      (ev?.recaps?.length ?? 0) > 0 || (ev?.customRecaps?.length ?? 0) > 0,
  );

  const lifecycleSteps = computeRequestLifecycleSteps({
    statusSlug: slug,
    hasApprovedBy: Boolean(request.approvedBy),
    requestDate: request.date,
    requestEndTime: request.endTime,
    events: spawnedEvents.map((ev) => {
      const legacy = (ev.recaps ?? []).filter(Boolean);
      const custom = (ev.customRecaps ?? []).filter(Boolean);
      const approvedCount =
        legacy.filter((r) => r?.approved).length +
        custom.filter((r) => r?.approved).length;
      return {
        date: ev.date,
        startTime: ev.startTime,
        endTime: ev.endTime,
        statusSlug: ev.status?.slug ?? ev.status?.name ?? null,
        recapCount: legacy.length + custom.length,
        approvedRecapCount: approvedCount,
      };
    }),
  });

  const isCompletedOrRecapped =
    slug === "done" ||
    slug === "completed" ||
    hasAnyFiledRecap ||
    lifecycleSteps.some(
      (s) => s.key === "shift_complete" && s.state === "done",
    );

  const canApprove = !viewOnly && slug === "pending";
  const canDecline = canApprove;
  const isCancelledOrDeclined = [
    "declined",
    "cancelled",
    "canceled",
    "suspended",
    "done",
  ].includes(slug);
  const canCancelEvent =
    !viewOnly && !isCancelledOrDeclined && !hasApprovedRecap;

  const repeatDemoHref = buildRepeatDemoHref({
    isAuthenticated: true,
    storeName: venue !== "—" ? venue : null,
    address: fullAddress || request.address || null,
    state: request.retailer?.location?.state?.code ?? null,
    skuNames: (request.products ?? [])
      .map((p) => p?.name)
      .filter((n): n is string => Boolean(n)),
    productIds: (request.products ?? [])
      .map((p) => (p?.id ? String(p.id) : null))
      .filter((id): id is string => Boolean(id)),
    sourceLabel: `request ${reqId}`,
  });

  const showRepeatPrimary = Boolean(
    !viewOnly &&
      !canApprove &&
      repeatDemoHref &&
      (slug === "approved" ||
        slug === "scheduled" ||
        slug === "done" ||
        slug === "completed" ||
        hasApprovedRecap),
  );

  // Build RFC 5545 / Google Calendar shift payload using venue-local tz.
  const calendarShiftData: BookedShiftCalendarData | null = (() => {
    const ymd = pickYmd(request.date ?? request.startTime);
    if (!ymd) return null;
    const iana = ianaForVenueTz(request.timezone);
    const startHm = request.startTime ? pickHourMinute(request.startTime) : "12:00";
    const endHm = request.endTime ? pickHourMinute(request.endTime) : null;
    const startsAt = venueLocalToUtcIso(ymd, startHm, iana);
    const endsAt = endHm ? venueLocalToUtcIso(ymd, endHm, iana) : undefined;
    return {
      id: String(request.uuid || request.id),
      title: `${brandName ? `${brandName} · ` : ""}${venue !== "—" ? venue : reqId}`,
      brandLabel: brandName ?? undefined,
      typeLabel: request.requestType?.name ?? undefined,
      venue: venue !== "—" ? venue : reqId,
      address: fullAddress || undefined,
      startsAt,
      endsAt,
      timezone: iana ?? request.timezone?.name ?? undefined,
      brief: notesText || undefined,
    };
  })();

  const propertyRows: { key: string; label: string; value: React.ReactNode }[] = [];
  if (primaryDateLabel !== "—") {
    propertyRows.push({
      key: "date",
      label: "Date",
      value: <span className="tab-num font-medium">{primaryDateLabel}</span>,
    });
  }
  if (timeRangeLabel) {
    propertyRows.push({
      key: "time",
      label: "Time",
      value: (
        <span className="tab-num font-medium">
          {timeRangeLabel}
          {request.timezone?.code ? ` ${request.timezone.code}` : ""}
        </span>
      ),
    });
  }
  if (market) {
    propertyRows.push({ key: "market", label: "Market", value: market });
  }
  if (fullAddress) {
    propertyRows.push({
      key: "address",
      label: "Address",
      value: (
        <span className="break-words">
          {fullAddress}
          {mapsHref ? (
            <>
              {" "}
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-xs underline underline-offset-2"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Maps
                <ExternalLink size={11} strokeWidth={1.85} aria-hidden="true" />
              </a>
            </>
          ) : null}
        </span>
      ),
    });
  }
  if (request.storeNumber?.trim()) {
    propertyRows.push({
      key: "store",
      label: "Store #",
      value: <span className="tab-num">{request.storeNumber.trim()}</span>,
    });
  }
  if (distributorName) {
    propertyRows.push({
      key: "distributor",
      label: "Distributor",
      value: distributorName,
    });
  }
  if (request.billingEntity?.name?.trim()) {
    propertyRows.push({
      key: "billing",
      label: "Billing entity",
      value: request.billingEntity.name.trim(),
    });
  }
  if (request.timezone?.name) {
    propertyRows.push({
      key: "tz",
      label: "Timezone",
      value: `${request.timezone.name}${request.timezone.code ? ` · ${request.timezone.code}` : ""}`,
    });
  }
  if (baCount) {
    propertyRows.push({
      key: "ba",
      label: "BA count",
      value: <span className="tab-num">{baCount}</span>,
    });
  }
  if (request.isNonActiveProductRequired != null) {
    propertyRows.push({
      key: "nonactive",
      label: "Non-active SKU",
      value: request.isNonActiveProductRequired ? "Required" : "No",
    });
  }
  if (request.casesToBeShipped?.trim()) {
    propertyRows.push({
      key: "cases",
      label: "Cases to ship",
      value: <span className="tab-num">{request.casesToBeShipped.trim()}</span>,
    });
  }
  if (request.accountSpendAmount?.trim()) {
    propertyRows.push({
      key: "spend",
      label: "Account spend",
      value: <span className="tab-num">{request.accountSpendAmount.trim()}</span>,
    });
  }
  if (request.loadInTime?.trim()) {
    propertyRows.push({
      key: "loadin",
      label: "Load-in",
      value: request.loadInTime.trim(),
    });
  }
  if (request.onsitePoc?.trim()) {
    propertyRows.push({
      key: "poc",
      label: "Onsite POC",
      value: request.onsitePoc.trim(),
    });
  }
  if (spawnedEvents.length > 0) {
    propertyRows.push({
      key: "events",
      label: spawnedEvents.length === 1 ? "Event" : `Events (${spawnedEvents.length})`,
      value: (
        <div className="flex flex-col gap-1">
          {spawnedEvents.map((ev, idx) => {
            const evLabel =
              cleanVenueTitle(ev.name) ||
              (ev.startTime ?? ev.date ? fmtDate(ev.startTime ?? ev.date) : null) ||
              (spawnedEvents.length === 1 ? "View event" : `Event ${idx + 1}`);
            return (
              <Link
                key={String(ev.uuid)}
                to={`/event/view/${ev.uuid}`}
                state={{ from: `/request/view/${request.uuid}` }}
                className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
                style={{ color: "var(--spark-text)" }}
              >
                <span className="truncate">{evLabel}</span>
                <ArrowUpRight size={12} strokeWidth={1.85} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      ),
    });
  }
  if (linkedSheetUrl) {
    propertyRows.push({
      key: "sheet",
      label: "Linked sheet",
      value: (
        <a
          href={linkedSheetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
          style={{ color: "var(--spark-text)" }}
        >
          <span>Open Google Sheet</span>
          <ExternalLink size={12} strokeWidth={1.85} aria-hidden="true" />
        </a>
      ),
    });
  }

  const contactLines: {
    key: string;
    role: string;
    name: string;
    detail: string | null;
  }[] = [];
  if ((requestorName && requestorName !== "—") || requestorEmail) {
    const roles = [
      "Requestor",
      rmmSameAsRequestor ? "RMM" : null,
      approverSameAsRequestor ? "Auto-approved" : null,
    ].filter((r): r is string => Boolean(r));
    contactLines.push({
      key: "requestor",
      role: roles.join(" · "),
      name: requestorName !== "—" ? requestorName : (requestorEmail ?? "—"),
      detail:
        requestorEmail && requestorEmail !== requestorName
          ? requestorEmail
          : null,
    });
  }
  if (!rmmSameAsRequestor && (rmmName || rmmEmail)) {
    contactLines.push({
      key: "rmm",
      role: approverSameAsRmm ? "Assigned RMM · Approved" : "Assigned RMM",
      name: rmmName || rmmEmail || "—",
      detail: rmmEmail && rmmEmail !== rmmName ? rmmEmail : null,
    });
  }
  if (approverName && !approverSameAsRequestor && !approverSameAsRmm) {
    contactLines.push({
      key: "approver",
      role: "Approved by",
      name: approverName,
      detail:
        approverEmail && approverEmail !== approverName ? approverEmail : null,
    });
  }
  if (hasStoreManager) {
    contactLines.push({
      key: "store-manager",
      role: "Store manager",
      name: storeManagerName || storeManagerPhone || "Store manager",
      detail:
        storeManagerPhone && storeManagerPhone !== storeManagerName
          ? storeManagerPhone
          : null,
    });
  }
  if (distributorEmail) {
    contactLines.push({
      key: "distributor-contact",
      role: "Distributor",
      name: distributorEmail,
      detail: null,
    });
  }
  const approverShownInContacts = Boolean(
    approverName &&
      (approverSameAsRequestor ||
        approverSameAsRmm ||
        contactLines.some((c) => c.key === "approver")),
  );

  const hasValidCoordinates = Boolean(
    request.coordinates &&
      request.coordinates.length === 2 &&
      Number.isFinite(Number(request.coordinates[0])) &&
      Number.isFinite(Number(request.coordinates[1])),
  );

  const handleDuplicateRequest = () => {
    const params = new URLSearchParams();
    if (venue && venue !== "—") params.set("venue", venue);
    if (request.address) params.set("address", request.address);
    if (request.startTime) {
      const m = request.startTime.match(/(?:^|T)(\d{2}):(\d{2})/);
      if (m) {
        params.set("startTime", `${m[1]}:${m[2]}`);
      } else {
        try {
          const d = new Date(request.startTime);
          params.set(
            "startTime",
            `${String(d.getHours()).padStart(2, "0")}:${String(
              d.getMinutes(),
            ).padStart(2, "0")}`,
          );
        } catch {
          /* fall through */
        }
      }
    }
    if (request.endTime) {
      const m = request.endTime.match(/(?:^|T)(\d{2}):(\d{2})/);
      if (m) {
        params.set("endTime", `${m[1]}:${m[2]}`);
      } else {
        try {
          const d = new Date(request.endTime);
          params.set(
            "endTime",
            `${String(d.getHours()).padStart(2, "0")}:${String(
              d.getMinutes(),
            ).padStart(2, "0")}`,
          );
        } catch {
          /* fall through */
        }
      }
    }
    if (request.requestType?.id)
      params.set("requestTypeId", String(request.requestType.id));
    if (request.timezone?.id)
      params.set("timezoneId", String(request.timezone.id));
    if (request.distributor?.id)
      params.set("distributorId", String(request.distributor.id));
    if (request.schedulingStatus)
      params.set("schedulingStatus", request.schedulingStatus);
    if (request.isNonActiveProductRequired != null)
      params.set(
        "isNonActiveProductRequired",
        request.isNonActiveProductRequired ? "yes" : "no",
      );
    if (request.casesToBeShipped)
      params.set("casesToBeShipped", request.casesToBeShipped);
    if (request.accountSpendAmount)
      params.set("accountSpendAmount", request.accountSpendAmount);
    if (request.eventAssetsNeeded)
      params.set("eventAssetsNeeded", request.eventAssetsNeeded);
    if (request.loadInTime) params.set("loadInTime", request.loadInTime);
    if (request.onsitePoc) params.set("onsitePoc", request.onsitePoc);
    if (request.additionalTeamDetails)
      params.set("additionalTeamDetails", request.additionalTeamDetails);
    if (notesText) params.set("notes", notesText);
    const productIds = (request.products ?? [])
      .map((p) => (p ? String(p.id) : ""))
      .filter(Boolean)
      .join(",");
    if (productIds) params.set("productIds", productIds);
    navigate(`/requests/create?${params.toString()}`);
  };

  const confirmApprove = async () => {
    setBusy(true);
    try {
      const result = await callApprovalMutation("approveRequest", {
        input: { id: request.id },
      });
      if (!result.success) throw new Error(result.message || "Approve failed.");
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, [request.id], "approved"),
      );
      notifyRequestApprovalChanged({
        ids: [request.id],
        uuids: uuid ? [uuid] : [],
        decision: "approved",
        source: "request-detail",
      });
      void refreshSidebarCounts(environment, tenantId);
      showAlert(`Approved ${reqId} — event queued for staffing.`, "success");
      setApproveOpen(false);
      load();
    } catch (e) {
      showAlert(`Couldn't approve: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleReviewed = () => {
    const nextReviewed = !request.reviewed;
    commitReviewed({
      variables: { input: { id: request.id, reviewed: nextReviewed } },
      onCompleted: (resp, errors) => {
        if (errors?.length || !resp.upsertRequestReviewed?.success) {
          showAlert(
            errors?.[0]?.message ||
              resp.upsertRequestReviewed?.message ||
              "Could not update review status.",
            "error",
          );
          return;
        }
        showAlert(
          nextReviewed ? "Marked request as reviewed." : "Marked request unreviewed.",
          "success",
        );
      },
      onError: () => {
        showAlert("Could not update review status.", "error");
      },
    });
  };

  const saveStoreManager = () => {
    if (!firstStoreManager?.id) return;
    const trimmedName = smNameDraft.trim();
    const trimmedPhone = smPhoneDraft.trim();
    if (!trimmedName && !trimmedPhone) {
      showAlert("Enter a store manager name or phone number.", "warning");
      return;
    }
    commitStoreManager({
      variables: {
        input: {
          id: firstStoreManager.id,
          name: trimmedName,
          phone: trimmedPhone,
          requestId: request.id,
          tenantId: request.tenantId ?? tenantId ?? null,
        },
      },
      onCompleted: (resp, errors) => {
        if (errors?.length || !resp.updateRequestStoreManager?.success) {
          showAlert(
            errors?.[0]?.message ||
              resp.updateRequestStoreManager?.message ||
              "Could not update store manager.",
            "error",
          );
          return;
        }
        setEditingStoreManager(false);
        showAlert("Store manager updated.", "success");
        load();
      },
      onError: () => {
        showAlert("Could not update store manager.", "error");
      },
    });
  };

  const submitDecline = () => {
    if (declineReason.trim().length < 8) {
      showAlert(
        "Tell the requestor at least a sentence about why.",
        "warning",
      );
      return;
    }
    setBusy(true);
    const reason = declineReason.trim();
    commitDecline({
      variables: { input: { id: request.id, declineReason: reason } },
      onCompleted: (resp, errors) => {
        setBusy(false);
        const payload = resp?.declineRequest;
        if (errors?.length || !payload?.success) {
          showAlert(
            `Couldn't decline: ${errors?.[0]?.message || payload?.message || "Decline failed."}`,
            "error",
          );
          return;
        }
        commitLocalUpdate(environment, (store) =>
          applyRequestDecisionToStore(store, [request.id], "declined", {
            declineReason: reason,
          }),
        );
        notifyRequestApprovalChanged({
          ids: [request.id],
          uuids: uuid ? [uuid] : [],
          decision: "declined",
          source: "request-detail",
        });
        void refreshSidebarCounts(environment, tenantId);
        showAlert(`Declined ${reqId} — requestor notified.`, "success");
        setDecliningOpen(false);
        setDeclineReason("");
        load();
      },
      onError: (err) => {
        setBusy(false);
        showAlert(`Couldn't decline: ${err.message}`, "error");
      },
    });
  };

  const fieldReportsBlock = (
    <Suspense
      fallback={
        <div
          className="spark-card p-5 text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Loading field reports…
        </div>
      }
    >
      <FieldReportsLoader requestUuid={String(request.uuid)} />
    </Suspense>
  );

  const hasBriefSection = Boolean(
    notesText ||
      request.eventAssetsNeeded?.trim() ||
      request.additionalTeamDetails?.trim(),
  );

  return (
    <div className="spark-page spark-fade-in spark-scale w-full max-w-[1440px] space-y-5">
      {/* Studio masthead */}
      <header
        className="pb-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4"
        style={{ borderBottom: HAIRLINE }}
      >
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => navigate(from)}
              className="spark-btn-ghost !py-1 !px-2 !text-xs"
            >
              <ArrowLeft size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Back</span>
            </button>
            <span
              className="mono text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {reqId}
            </span>
            <span className={chipClass}>{statusLabel}</span>
            {request.requestType?.name ? (
              <span className="chip chip-muted">{request.requestType.name}</span>
            ) : null}
            <span className="chip chip-muted inline-flex items-center gap-1">
              {scope === "National" ? (
                <Globe size={11.5} strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <MapPin size={11.5} strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>{scope}</span>
            </span>
            {request.schedulingStatus === "already_scheduled" ? (
              <span className="chip chip-lime inline-flex items-center gap-1">
                <CalendarCheck size={11.5} strokeWidth={1.9} aria-hidden="true" />
                <span>Scheduled with account</span>
              </span>
            ) : request.schedulingStatus === "needs_scheduling" ? (
              <span className="chip chip-gold inline-flex items-center gap-1">
                <Clock size={11.5} strokeWidth={1.9} aria-hidden="true" />
                <span>Needs scheduling</span>
              </span>
            ) : null}
            {!role.isClient ? (
              <button
                type="button"
                disabled={isSavingReviewed}
                onClick={toggleReviewed}
                className={
                  request.reviewed
                    ? "chip chip-lime inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    : "chip chip-muted inline-flex items-center gap-1 cursor-pointer hover:opacity-80 disabled:opacity-50"
                }
                title="Toggle internal ops review flag"
              >
                <Check size={11.5} strokeWidth={2} aria-hidden="true" />
                <span>{request.reviewed ? "Reviewed" : "Mark reviewed"}</span>
              </button>
            ) : null}
          </div>

          <h1
            className="text-xl sm:text-2xl font-semibold tracking-tight m-0"
            style={{ color: "var(--spark-text)" }}
          >
            {venue}
          </h1>

          <p
            className="text-sm m-0 flex flex-wrap items-center gap-x-2 gap-y-1 tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {[
              primaryDateLabel !== "—" ? primaryDateLabel : null,
              timeRangeLabel,
              market,
            ]
              .filter(Boolean)
              .join(" · ") || "Activation details"}
          </p>
        </div>

        {/* Disciplined action cluster */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canApprove ? (
            <button
              type="button"
              onClick={() => setApproveOpen(true)}
              disabled={busy}
              className="spark-btn-primary !py-2 !px-3.5 !text-xs disabled:opacity-50"
            >
              <Check size={14} strokeWidth={2.1} aria-hidden="true" />
              <span>Approve</span>
            </button>
          ) : showRepeatPrimary && repeatDemoHref ? (
            <button
              type="button"
              onClick={() => navigate(repeatDemoHref)}
              className="spark-btn-primary !py-2 !px-3.5 !text-xs"
            >
              <RotateCw size={13.5} strokeWidth={1.95} aria-hidden="true" />
              <span>Repeat Demo</span>
            </button>
          ) : null}

          {canDecline ? (
            <button
              type="button"
              onClick={() => setDecliningOpen(true)}
              disabled={busy}
              className="spark-btn-ghost !py-2 !px-3 !text-xs disabled:opacity-50"
              style={{
                color: "var(--spark-orange)",
                borderColor: "rgba(239,90,42,0.4)",
              }}
            >
              <X size={13.5} strokeWidth={2} aria-hidden="true" />
              <span>Decline</span>
            </button>
          ) : null}

          {calendarShiftData ? (
            <div ref={calendarMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCalendarMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={calendarMenuOpen}
                className="spark-btn-ghost !py-2 !px-3 !text-xs"
              >
                <CalendarPlus size={13.5} strokeWidth={1.85} aria-hidden="true" />
                <span>Calendar</span>
              </button>
              {calendarMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Add activation to calendar"
                  className="absolute right-0 top-full mt-1.5 w-48 rounded-xl p-1.5 z-30 flex flex-col gap-0.5"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2, 0 12px 28px rgba(0,0,0,0.16))",
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCalendarMenuOpen(false);
                      downloadShiftsIcs([calendarShiftData]);
                      showAlert("Calendar invite (.ics) downloaded.", "success");
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Download size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>Download .ics</span>
                  </button>
                  <a
                    role="menuitem"
                    href={buildGoogleCalendarUrl(calendarShiftData)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setCalendarMenuOpen(false)}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium no-underline spark-row-hover"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Calendar size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>Google Calendar ↗</span>
                  </a>
                </div>
              ) : null}
            </div>
          ) : null}

          {venue && venue !== "—" ? (
            <button
              type="button"
              onClick={() => {
                useStoreSheetStore.getState().openStoreSheet({
                  requestId: request.id,
                  storeName: venue,
                  address: fullAddress || request.address || undefined,
                  state: request.retailer?.location?.state?.code ?? undefined,
                  fallbackTitle: venue,
                });
              }}
              className="spark-btn-ghost !py-2 !px-3 !text-xs"
            >
              <Store size={13.5} strokeWidth={1.85} aria-hidden="true" />
              <span>Store details</span>
            </button>
          ) : null}

          <div ref={moreActionsRef} className="relative">
            <button
              type="button"
              data-testid="request-more-actions-btn"
              onClick={() => setMoreActionsOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={moreActionsOpen}
              className="spark-btn-ghost !py-2 !px-3 !text-xs"
            >
              <MoreHorizontal size={14} strokeWidth={1.85} aria-hidden="true" />
              <span>More</span>
            </button>
            {moreActionsOpen ? (
              <div
                role="menu"
                aria-label="More request actions"
                className="absolute right-0 top-full mt-1.5 w-52 rounded-xl p-1.5 z-30 flex flex-col gap-0.5"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 12px 28px rgba(0,0,0,0.16))",
                }}
              >
                <CanEdit>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreActionsOpen(false);
                    navigate(`/request/edit/${request.uuid}`);
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Pencil size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>Edit request</span>
                </button>
                </CanEdit>
                {role.isAdmin && eventForInvite ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreActionsOpen(false);
                      setInviteOpen(true);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <UserPlus size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>Invite BA</span>
                  </button>
                ) : null}
                <CanEdit>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreActionsOpen(false);
                    handleDuplicateRequest();
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Copy size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>Duplicate request</span>
                </button>
                </CanEdit>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreActionsOpen(false);
                    navigate(`/report-view/${request.uuid}`);
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <FileText size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>Open campaign report</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreActionsOpen(false);
                    window.print();
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Printer size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>Print brief</span>
                </button>
                {canCancelEvent ? (
                  <>
                    <div className="my-1" style={{ borderTop: HAIRLINE }} />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreActionsOpen(false);
                        setCancelOpen(true);
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-left spark-row-hover cursor-pointer"
                      style={{ color: "var(--spark-orange)" }}
                    >
                      <X size={13} strokeWidth={2} aria-hidden="true" />
                      <span>Cancel event</span>
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* 2-Column Linear/Stripe Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* Left Main Column */}
        <div className="min-w-0 space-y-5">
          {/* Decline / cancellation reason banner */}
          {(slug === "declined" || slug === "cancelled" || slug === "canceled") &&
            request.declineReason && (
              <div
                className="spark-card p-4 space-y-1.5"
                style={{
                  borderColor: "rgba(239,90,42,0.4)",
                  background: "rgba(239,90,42,0.06)",
                }}
              >
                <p
                  className="text-xs font-semibold m-0"
                  style={{ color: "var(--spark-orange)" }}
                >
                  {slug === "declined" ? "Decline reason" : "Cancellation reason"}
                </p>
                <p
                  className="text-sm m-0"
                  style={{ color: "var(--spark-text)", lineHeight: 1.55 }}
                >
                  “{request.declineReason}”
                </p>
                {approverName ? (
                  <p
                    className="text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    — {approverName}
                  </p>
                ) : null}
              </div>
            )}

          {/* 5-step Activation Lifecycle Stepper */}
          <LifecycleStepper steps={lifecycleSteps} />

          {/* Hoisted Field Reports right beneath lifecycle stepper when completed or recapped */}
          {isCompletedOrRecapped ? fieldReportsBlock : null}

          {/* Activation Brief / Notes */}
          {hasBriefSection ? (
            <section className="spark-card p-5 space-y-4" aria-label="Activation brief">
              <h2
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Activation brief
              </h2>
              {notesText ? (
                <p
                  className="text-sm whitespace-pre-wrap m-0"
                  style={{ color: "var(--spark-text)", lineHeight: 1.6 }}
                >
                  {notesText}
                </p>
              ) : null}
              {request.eventAssetsNeeded?.trim() ? (
                <div className="pt-3" style={{ borderTop: HAIRLINE }}>
                  <p
                    className="text-xs font-medium m-0 mb-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Assets needed
                  </p>
                  <p
                    className="text-sm whitespace-pre-wrap m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {request.eventAssetsNeeded.trim()}
                  </p>
                </div>
              ) : null}
              {request.additionalTeamDetails?.trim() ? (
                <div className="pt-3" style={{ borderTop: HAIRLINE }}>
                  <p
                    className="text-xs font-medium m-0 mb-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Additional team details
                  </p>
                  <p
                    className="text-sm whitespace-pre-wrap m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {request.additionalTeamDetails.trim()}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Products & Multi-Brand */}
          {((request.products && request.products.length > 0) ||
            (request.coBrands && request.coBrands.length > 0)) ? (
            <section className="spark-card p-5 space-y-4" aria-label="Products">
              {request.products && request.products.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className="text-sm font-semibold m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Products
                    </h2>
                    <span
                      className="text-xs tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {request.products.length}{" "}
                      {request.products.length === 1 ? "SKU" : "SKUs"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {request.products.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl overflow-hidden"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        {p.image ? (
                          <img
                            src={p.image}
                            alt={p.name ?? ""}
                            loading="lazy"
                            decoding="async"
                            className="w-full aspect-square object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <div
                            className="w-full aspect-square grid place-items-center"
                            style={{
                              background: "rgba(var(--spark-ink-rgb),0.03)",
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            <Package size={20} strokeWidth={1.55} aria-hidden="true" />
                          </div>
                        )}
                        <div className="p-2.5">
                          <p
                            className="text-xs font-semibold leading-tight truncate m-0"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {p.name ?? "—"}
                          </p>
                          {p.productType?.name ? (
                            <p
                              className="text-xs mt-0.5 truncate m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {p.productType.name}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {request.coBrands && request.coBrands.length > 0 ? (
                <div
                  className={
                    request.products && request.products.length > 0
                      ? "pt-4 space-y-2"
                      : "space-y-2"
                  }
                  style={
                    request.products && request.products.length > 0
                      ? { borderTop: HAIRLINE }
                      : undefined
                  }
                >
                  <h3
                    className="text-sm font-semibold m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    Multi-brand activation ({request.coBrands.length + 1} brands)
                  </h3>
                  <ul className="m-0 p-0 list-none space-y-1.5">
                    {request.coBrands.map((cb) => (
                      <li key={cb.tenantPk} className="text-sm">
                        <span className="font-semibold">{cb.tenantName}</span>
                        <span style={{ color: "var(--spark-text-meta)" }}>
                          {" · "}
                          {cb.products
                            .map((p) => p.name)
                            .filter(Boolean)
                            .join(", ") || "No SKUs"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Field Reports for upcoming/pending requests */}
          {!isCompletedOrRecapped ? fieldReportsBlock : null}

          {/* Staff / Admin Ops Workspace grouped cleanly with LeafTabs */}
          {!role.isClient ? (
            <section className="spark-card p-5 space-y-4" aria-label="Operations tools">
              <div
                className="flex flex-wrap items-center justify-between gap-3 pb-3"
                style={{ borderBottom: HAIRLINE }}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <h2
                    className="text-sm font-semibold m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    Operations
                  </h2>
                  {opsTabOptions.length > 1 ? (
                    <LeafTabs
                      ariaLabel="Request operations tools"
                      value={effectiveOpsTab}
                      onChange={setOpsTab}
                      options={opsTabOptions}
                    />
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  {role.isAdmin && eventForInvite ? (
                    <button
                      type="button"
                      onClick={() => setInviteOpen(true)}
                      className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs"
                      title="Invite a brand ambassador to this shift"
                    >
                      <UserPlus size={13} strokeWidth={1.85} aria-hidden="true" />
                      <span>Invite BA</span>
                    </button>
                  ) : null}
                  {role.isAdmin && request.tenantId
                    ? (request.events ?? [])
                        .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev?.id))
                        .slice(0, 1)
                        .map((ev) => (
                          <AskAiButton
                            key={String(ev.id)}
                            tenantId={String(request.tenant?.id ?? request.tenantId)}
                            scope="event"
                            eventId={String(ev.id)}
                            subjectLabel={ev.name || "this event"}
                          />
                        ))
                    : null}
                </div>
              </div>

              {effectiveOpsTab === "staffing" && role.isAdmin ? (
                <div className="space-y-4">
                  {spawnedEvents.map((ev) => (
                    <Fragment key={`staffing-${String(ev.uuid)}`}>
                      <SmartStaffingPanel
                        eventId={String(ev.id)}
                        eventLabel={String(ev.name ?? ev.uuid ?? "shift")}
                        eventDate={(ev.date as string | null | undefined) ?? null}
                        refreshKey={staffingKey}
                        onAssigned={refreshStaffing}
                      />
                      <EventRosterPanel
                        eventId={String(ev.id)}
                        eventLabel={String(ev.name ?? ev.uuid ?? "shift")}
                        refreshKey={staffingKey}
                      />
                    </Fragment>
                  ))}
                </div>
              ) : effectiveOpsTab === "attendance" ? (
                <div className="space-y-4">
                  {spawnedEvents.map((ev) => (
                    <div key={`attendance-${String(ev.uuid)}`} className="space-y-4">
                      <Suspense fallback={null}>
                        <ShiftReplayPanel eventUuid={String(ev.uuid)} />
                      </Suspense>
                      <EventAttendanceTable eventUuid={String(ev.uuid)} />
                    </div>
                  ))}
                </div>
              ) : effectiveOpsTab === "field_ops" && role.isAdmin ? (
                <div className="space-y-4">
                  {spawnedEvents.map((ev) => (
                    <div key={`fieldops-${String(ev.uuid)}`} className="space-y-4">
                      <EventMileagePanel eventUuid={String(ev.uuid)} />
                      <WalkupCodePanel eventUuid={String(ev.uuid)} />
                    </div>
                  ))}
                </div>
              ) : effectiveOpsTab === "activity" && role.isAdmin ? (
                <RequestActivityTimeline requestUuid={uuid} />
              ) : (
                <NotesLoader
                  requestUuid={String(request.uuid)}
                  requestLabel={reqId}
                  isAdmin={role.isAdmin}
                />
              )}
            </section>
          ) : (
            <CanEdit>
            <NotesLoader
              requestUuid={String(request.uuid)}
              requestLabel={reqId}
              isAdmin={false}
            />
            </CanEdit>
          )}
        </div>

        {/* Sticky Right Rail (340px) */}
        <aside
          className="min-w-0 space-y-4 xl:sticky xl:top-4"
          aria-label="Request properties and context"
        >
          {/* Account & venue */}
          {propertyRows.length > 0 ? (
            <section className="spark-card p-4 space-y-2" aria-label="Account & venue">
              <h2
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Account &amp; venue
              </h2>
              <dl className="m-0 text-xs" style={{ borderTop: HAIRLINE }}>
                {propertyRows.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 py-2 items-start"
                    style={{ borderBottom: HAIRLINE }}
                  >
                    <dt
                      className="font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {row.label}
                    </dt>
                    <dd
                      className="min-w-0 m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {/* Compact 180px Map preview */}
          {hasValidCoordinates ? (
            <section className="spark-card overflow-hidden" aria-label="Venue map">
              <div style={{ height: 180 }}>
                <Suspense
                  fallback={
                    <div
                      className="w-full h-full spark-skeleton-bar"
                    />
                  }
                >
                  <LocationMap
                    coordinates={request.coordinates as readonly number[]}
                    label={venue}
                    address={request.address ?? undefined}
                    zoom={15}
                  />
                </Suspense>
              </div>
              {mapsHref ? (
                <div
                  className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                  style={{ borderTop: HAIRLINE }}
                >
                  <span
                    className="truncate"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {fullAddress || venue}
                  </span>
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium underline shrink-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <span>Maps</span>
                    <ExternalLink size={11} strokeWidth={1.85} aria-hidden="true" />
                  </a>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Store / Client Contacts */}
          {contactLines.length > 0 ? (
            <section className="spark-card p-4 space-y-2" aria-label="Contacts">
              <h2
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Contacts
              </h2>
              <ul
                className="m-0 p-0 list-none divide-y"
                style={{
                  borderTop: HAIRLINE,
                  borderColor: "var(--spark-hairline, var(--spark-border))",
                }}
              >
                {contactLines.map((line) => (
                  <li key={line.key} className="py-2 last:pb-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className="text-xs font-medium m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {line.role}
                      </p>
                      {line.key === "store-manager" && !role.isClient && firstStoreManager?.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSmNameDraft(storeManagerName ?? "");
                            setSmPhoneDraft(storeManagerPhone ?? "");
                            setEditingStoreManager((prev) => !prev);
                          }}
                          className="text-xs font-medium underline bg-transparent border-0 p-0 cursor-pointer"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {editingStoreManager ? "Cancel" : "Edit"}
                        </button>
                      ) : null}
                    </div>
                    {line.key === "store-manager" && editingStoreManager ? (
                      <div className="pt-1 space-y-1.5">
                        <input
                          type="text"
                          value={smNameDraft}
                          onChange={(e) => setSmNameDraft(e.target.value)}
                          placeholder="Manager name"
                          aria-label="Store manager name"
                          className="w-full rounded-lg px-2.5 py-1.5 text-xs spark-input"
                          style={{
                            background: "var(--spark-bg)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        />
                        <input
                          type="tel"
                          value={smPhoneDraft}
                          onChange={(e) => setSmPhoneDraft(e.target.value)}
                          placeholder="Manager phone"
                          aria-label="Store manager phone"
                          className="w-full rounded-lg px-2.5 py-1.5 text-xs spark-input"
                          style={{
                            background: "var(--spark-bg)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        />
                        <button
                          type="button"
                          disabled={isSavingStoreManager}
                          onClick={saveStoreManager}
                          className="spark-btn-primary !py-1.5 !px-3 !text-xs disabled:opacity-50"
                        >
                          {isSavingStoreManager ? "Saving…" : "Save contact"}
                        </button>
                      </div>
                    ) : (
                      <>
                        <p
                          className="text-sm font-medium m-0 truncate"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {line.name}
                        </p>
                        {line.detail ? (
                          <p
                            className="text-xs m-0 truncate"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {line.detail}
                          </p>
                        ) : null}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Audit Timestamps */}
          <section className="spark-card p-4 space-y-2" aria-label="Audit history">
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              History
            </h2>
            <dl className="m-0 text-xs" style={{ borderTop: HAIRLINE }}>
              <div
                className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 py-2 items-start"
                style={{ borderBottom: HAIRLINE }}
              >
                <dt
                  className="font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Created
                </dt>
                <dd
                  className="min-w-0 m-0 tab-num"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {fmtDate(request.createdAt)}
                </dd>
              </div>
              {slug === "approved" && !approverShownInContacts && approverName ? (
                <div
                  className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 py-2 items-start"
                  style={{ borderBottom: HAIRLINE }}
                >
                  <dt
                    className="font-medium"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    Approved
                  </dt>
                  <dd
                    className="min-w-0 m-0 tab-num"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {fmtDate(request.updatedAt)} by {approverName}
                  </dd>
                </div>
              ) : null}
              {(slug === "declined" ||
                slug === "cancelled" ||
                slug === "canceled") ? (
                <div
                  className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 py-2 items-start"
                  style={{ borderBottom: HAIRLINE }}
                >
                  <dt
                    className="font-medium"
                    style={{ color: "var(--spark-orange)" }}
                  >
                    {slug === "declined" ? "Declined" : "Cancelled"}
                  </dt>
                  <dd
                    className="min-w-0 m-0 tab-num"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {fmtDate(request.updatedAt)}
                    {approverName && !approverShownInContacts
                      ? ` by ${approverName}`
                      : ""}
                  </dd>
                </div>
              ) : null}
              <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 pt-2 items-start">
                <dt
                  className="font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Updated
                </dt>
                <dd
                  className="min-w-0 m-0 tab-num"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {fmtDate(request.updatedAt)}
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

      {inviteOpen && eventForInvite ? (
        <Suspense fallback={null}>
          <InviteBAModal
            eventId={eventForInvite}
            eventDate={eventForInviteDate}
            eventAddress={eventForInviteAddress}
            onClose={() => setInviteOpen(false)}
            onInvited={() => {
              setInviteOpen(false);
              refreshStaffing();
            }}
          />
        </Suspense>
      ) : null}

      {/* Approve confirm modal */}
      {approveOpen ? (
        <Suspense fallback={null}>
          <SparkOverlay
            open={approveOpen}
            onClose={() => !busy && setApproveOpen(false)}
            saving={busy}
            size="md"
            label={`Approve ${reqId}`}
          >
            <h2 className="text-xl font-semibold tracking-tight m-0">
              Approve {reqId}?
            </h2>
            <p
              className="text-xs font-medium mt-1"
              style={{ color: "var(--spark-ok-ink)" }}
            >
              Approve request
            </p>
            <p
              className="text-sm mt-2"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <strong>{venue}</strong>
              {market ? ` · ${market}` : ""}
              {primaryDateLabel !== "—" ? ` · ${primaryDateLabel}` : ""}
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                disabled={busy}
                onClick={() => !busy && setApproveOpen(false)}
                className="spark-btn-ghost !py-2 !px-3.5 !text-xs disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmApprove}
                disabled={busy}
                className="spark-btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
              >
                {busy ? "Approving…" : "Approve + notify"}
              </button>
            </div>
          </SparkOverlay>
        </Suspense>
      ) : null}

      {/* Decline modal */}
      {decliningOpen ? (
        <Suspense fallback={null}>
          <SparkOverlay
            open={decliningOpen}
            onClose={() => !busy && setDecliningOpen(false)}
            saving={busy}
            size="md"
            label={`Decline ${reqId}`}
          >
            <h2 className="text-xl font-semibold tracking-tight m-0">
              Why are you declining {reqId}?
            </h2>
            <p
              className="text-xs font-medium mt-1"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Decline request
            </p>
            <p
              className="text-sm mt-2"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              This goes to <strong>{requestorName}</strong> in the decline
              email so they can revise.
            </p>
            <div
              className="flex flex-wrap gap-1.5 mt-4"
              role="group"
              aria-label="Quick decline reasons"
            >
              {REQUEST_DECLINE_QUICK_REASONS.map((preset) => {
                const active = declineReason.trim() === preset.text;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setDeclineReason(preset.text)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition"
                    style={{
                      background: active
                        ? "rgba(239, 90, 42, 0.16)"
                        : "var(--spark-surface-2)",
                      color: active
                        ? "var(--spark-flag-ink, var(--spark-orange))"
                        : "var(--spark-text-secondary)",
                      border: active
                        ? "1px solid rgba(239, 90, 42, 0.45)"
                        : "1px solid var(--spark-border)",
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <textarea
              autoFocus
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              rows={4}
              placeholder="e.g., We don't have inventory in this market until Q3."
              className="w-full mt-3 rounded-xl px-3 py-2 text-sm spark-input"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
            <p
              className="text-xs mt-1.5"
              style={{
                color:
                  declineReason.trim().length < 8
                    ? "var(--spark-orange)"
                    : "var(--spark-text-meta)",
              }}
            >
              {declineReason.trim().length < 8
                ? "At least a sentence is required"
                : `${declineReason.trim().length} characters`}
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                disabled={busy}
                onClick={() => !busy && setDecliningOpen(false)}
                className="spark-btn-ghost !py-2 !px-3.5 !text-xs disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitDecline}
                disabled={busy || declineReason.trim().length < 8}
                className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--spark-orange)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {busy ? "Sending…" : "Decline + send comment"}
              </button>
            </div>
          </SparkOverlay>
        </Suspense>
      ) : null}

      {/* Cancel event modal */}
      {cancelOpen ? (
        <Suspense fallback={null}>
          <CancelDemoDialog
            open={cancelOpen}
            onClose={() => setCancelOpen(false)}
            requestId={String(request.id || request.uuid)}
            storeName={venue !== "—" ? venue : null}
            dateLabel={primaryDateLabel !== "—" ? primaryDateLabel : null}
            brandName={brandName}
            onSent={() => load()}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

// Field Reports — every recap submitted against the events on this
// request. Fetched by a separate lazy query (RequestFieldReportsQuery)
// so the fat recap/recapFiles tree never blocks the request header.
type FieldReportsRequest = NonNullable<
  RequestFieldReportsQueryType["response"]["request"]
>;

const FieldReportsLoader: React.FC<{ requestUuid: string }> = ({
  requestUuid,
}) => {
  const data = useLazyLoadQuery<RequestFieldReportsQueryType>(
    RequestFieldReportsQuery,
    { uuid: requestUuid },
    { fetchPolicy: "store-or-network" },
  );
  if (!data.request) return null;
  return <FieldReportsPanel request={data.request} />;
};

const FieldReportsPanel: React.FC<{ request: FieldReportsRequest }> = ({
  request,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const events = (request.events ?? []).filter(
    (e): e is NonNullable<typeof e> => Boolean(e),
  );

  type Row = {
    eventName: string | null;
    eventDate: string | null;
    recap: RecapCard;
  };
  const rows: Row[] = [];
  const awaiting: { uuid: string; name: string; date: string | null }[] = [];
  for (const ev of events) {
    const legacy = (ev.recaps ?? []).filter(
      (r): r is NonNullable<typeof r> => Boolean(r),
    );
    const custom = (ev.customRecaps ?? []).filter(
      (r): r is NonNullable<typeof r> => Boolean(r),
    );
    if (legacy.length === 0 && custom.length === 0) {
      awaiting.push({
        uuid: String(ev.uuid),
        name: cleanVenueTitle(ev.name) || "Untitled event",
        date: ev.startTime ?? ev.date ?? null,
      });
      continue;
    }
    for (const r of legacy) {
      rows.push({
        eventName: cleanVenueTitle(ev.name) || null,
        eventDate: ev.startTime ?? ev.date ?? null,
        recap: normalizeLegacyRecap(r),
      });
    }
    for (const r of custom) {
      rows.push({
        eventName: cleanVenueTitle(ev.name) || null,
        eventDate: ev.startTime ?? ev.date ?? null,
        recap: normalizeCustomRecap(r),
      });
    }
  }

  if (rows.length === 0) {
    return (
      <div className="spark-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2
            className="text-sm font-semibold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            Field reports
          </h2>
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            No recap filed on this request yet.
          </p>
        </div>
        {awaiting.length > 0 ? (
          <Link
            to={`/event/view/${awaiting[0].uuid}`}
            state={{ from: `/request/view/${request.uuid}` }}
            className="text-xs font-medium inline-flex items-center gap-1 underline underline-offset-2"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <span>
              {awaiting.length === 1
                ? `Open event (${awaiting[0].name})`
                : `Open first of ${awaiting.length} events awaiting recap`}
            </span>
            <ArrowUpRight size={12} strokeWidth={1.85} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    );
  }

  const counted = rows.filter((r) => !r.recap.excludeFromAggregates);
  const totalEngagements = counted.reduce(
    (s, r) => s + (r.recap.totalEngagements ?? 0),
    0,
  );
  const totalSold = counted.reduce(
    (s, r) => s + (r.recap.productsSold ?? 0),
    0,
  );
  const conversion = sumConversionBases(
    counted.map(({ recap }) => ({
      requestType: null,
      recapType: recap.recapType,
      engagements: recap.totalEngagements,
      consumersSampled: recap.consumersSampled,
      productsSold: recap.productsSold,
      isDryDemo: recap.isDryDemo,
      peopleEngaged: recap.peopleEngaged,
    })),
  );
  const convBase = conversion.engagements;
  const convSold = conversion.sold;
  const fmt = (d: string | null) => {
    if (!d) return "";
    const parsed = parseCalendarDate(d);
    if (!parsed) return d;
    return parsed.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <section className="spark-card p-5 space-y-4" aria-label="Field reports">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2
            className="text-sm font-semibold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            Field reports ({rows.length})
          </h2>
          <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
            {`${rows.length} recap${rows.length === 1 ? "" : "s"} submitted`}
          </p>
        </div>
        <div className="flex items-center gap-5 text-xs">
          <div>
            <p
              className="tab-num font-semibold text-base m-0"
              style={{ color: "var(--spark-ok-ink)" }}
            >
              {totalEngagements.toLocaleString()}
            </p>
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              Consumers
            </p>
          </div>
          <div>
            <p
              className="tab-num font-semibold text-base m-0"
              style={{ color: "var(--spark-text)" }}
            >
              {totalSold.toLocaleString()}
            </p>
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              Sold
            </p>
          </div>
          <div>
            <p
              className="tab-num font-semibold text-base m-0"
              style={{ color: "var(--spark-ok-ink)" }}
            >
              {convBase > 0
                ? `${Math.round((convSold / convBase) * 100)}%`
                : "—"}
            </p>
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              Conversion
            </p>
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {rows.map(({ recap, eventName, eventDate }) => {
          const { hero, baName, fileCount } = recap;
          return (
            <button
              key={recap.uuid}
              type="button"
              onClick={() =>
                navigate(recap.viewPath, {
                  state: {
                    from: `${location.pathname}${location.search}`,
                    fromLabel: "Request",
                  },
                })
              }
              className="text-left rounded-xl border border-[var(--spark-border)] bg-[var(--spark-surface)] hover:border-[rgba(var(--spark-ink-rgb),0.24)] transition overflow-hidden cursor-pointer block w-full p-0"
            >
              <div
                className="h-32 relative overflow-hidden"
                style={{ background: "var(--spark-surface-2)" }}
              >
                {hero ? (
                  <RecapPhotoImg
                    displayUrl={hero}
                    rawUrl={hero}
                    width={400}
                    alt={cleanVenueTitle(recap.name) || eventName || "Recap photo"}
                    className="absolute inset-0 w-full h-full"
                  />
                ) : (
                  <div className="absolute inset-0 grid place-items-center">
                    <span
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      No photo
                    </span>
                  </div>
                )}
                <span
                  className={`absolute top-2 right-2 chip ${recap.approved ? "chip-lime" : "chip-orange"}`}
                >
                  {recap.approved ? "Approved" : "In review"}
                </span>
                {fileCount > 0 ? (
                  <span
                    className="absolute bottom-2 left-2 text-xs font-medium tab-num"
                    style={{
                      padding: "2px 7px",
                      borderRadius: "var(--spark-radius-control)",
                      background: "rgba(23, 26, 28, 0.72)",
                      color: "#ffffff",
                      border: "1px solid rgba(255,255,255,0.22)",
                    }}
                  >
                    {fileCount} {fileCount === 1 ? "photo" : "photos"}
                  </span>
                ) : null}
              </div>
              <div className="p-3.5">
                <p
                  className="font-semibold text-sm truncate m-0"
                  style={{ color: "var(--spark-text)" }}
                  title={cleanVenueTitle(recap.name) || eventName || "Recap"}
                >
                  {cleanVenueTitle(recap.name) || eventName || "Recap"}
                </p>
                <p
                  className="text-xs mt-1 truncate m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {baName ? `${baName} · ` : ""}
                  {fmt(eventDate)}
                </p>
                <div
                  className="mt-3 pt-2.5 grid grid-cols-2 gap-2"
                  style={{ borderTop: HAIRLINE }}
                >
                  <div>
                    <p
                      className="tab-num text-sm font-semibold m-0"
                      style={{ color: "var(--spark-ok-ink)" }}
                    >
                      {recap.totalEngagements != null
                        ? recap.totalEngagements.toLocaleString()
                        : "—"}
                    </p>
                    <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                      Engagements
                    </p>
                  </div>
                  <div>
                    <p
                      className="tab-num text-sm font-semibold m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {recap.productsSold != null
                        ? recap.productsSold.toLocaleString()
                        : "—"}
                    </p>
                    <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                      Sold
                    </p>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {awaiting.length > 0 ? (
        <div
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-3"
          style={{ borderTop: HAIRLINE }}
        >
          <span
            className="text-xs font-semibold"
            style={{ color: "var(--spark-orange)" }}
          >
            Awaiting recap ({awaiting.length})
          </span>
          {awaiting.map((ev) => (
            <Link
              key={ev.uuid}
              to={`/event/view/${ev.uuid}`}
              state={{ from: `/request/view/${request.uuid}` }}
              className="text-xs inline-flex items-center gap-0.5 underline underline-offset-2"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <span>
                {ev.name}
                {ev.date ? ` (${fmt(ev.date)})` : ""}
              </span>
              <ArrowUpRight size={11} strokeWidth={1.85} aria-hidden="true" />
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
};

export default function SparkRequestView() {
  const { uuid } = useParams<{ uuid: string }>();
  const location = useLocation();
  const from =
    (location.state as { from?: string })?.from ?? "/requests/list";
  if (!uuid) {
    return (
      <Layout>
        <div
          className="spark-card p-10 text-center max-w-3xl"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Request not found.
        </div>
      </Layout>
    );
  }
  return (
    <Layout>
      <Suspense
        fallback={
          <div
            className="spark-card p-8 text-center text-sm max-w-3xl"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Loading request…
          </div>
        }
      >
        <Inner uuid={uuid} from={from} />
      </Suspense>
    </Layout>
  );
}

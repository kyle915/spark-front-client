import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Calendar, Check, Copy, Download, PanelRight, X } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { formatEventDate } from "@/utils/eventLabel";
import { escapeCsvCell } from "@/lib/sparkChart";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { commitLocalUpdate, commitMutation } from "relay-runtime";
import environment from "@/api/relay/environment";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import {
  applyRecapApprovalToStore,
  notifyRecapApprovalChanged,
  subscribeRecapApprovalChanged,
} from "@/recap/recapApprovalSync";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
  subscribeRequestApprovalChanged,
  type RequestDecision,
} from "@/requests/requestApprovalSync";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LeafTabs } from "@/motion/LeafTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import type { RecapQuickPeekItem } from "@/recap/RecapQuickPeekSheet";
import { stepQuickPeekIndex, type QuickPeekItem } from "@/requests/quickPeekNav";

const LazyRecapQuickPeekSheet = lazy(() =>
  import("@/recap/RecapQuickPeekSheet").then((m) => ({
    default: m.RecapQuickPeekSheet,
  })),
);
const LazyRequestQuickPeekSheet = lazy(
  () => import("@/requests/RequestQuickPeekSheet"),
);
import { useAuthStore } from "@/store/authStore";
import { UNDO_WINDOW_MS, useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useViewOnly } from "@/hooks/useViewOnly";
import { CanEdit, ViewOnlyNote } from "@/shared/ViewOnly";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { ClientApprovalsOverviewQuery } from "@/api/queries/ClientApprovalsOverviewQuery";
import type { ClientApprovalsOverviewQuery as ClientApprovalsOverviewQueryType } from "@api/queries/__generated__/ClientApprovalsOverviewQuery.graphql";
import { RecapsListQuery } from "@/api/queries/RecapsListQuery";
import type { RecapsListQuery as RecapsListQueryType } from "@api/queries/__generated__/RecapsListQuery.graphql";
import { CustomRecapsListQuery } from "@/api/queries/CustomRecapsListQuery";
import type { CustomRecapsListQuery as CustomRecapsListQueryType } from "@api/queries/__generated__/CustomRecapsListQuery.graphql";
import { RecapListKindsQuery } from "@/api/queries/RecapListKindsQuery";
import type { RecapListKindsQuery as RecapListKindsQueryType } from "@api/queries/__generated__/RecapListKindsQuery.graphql";
import { APPROVALS_FIRST } from "./recapsToReview";

const EMPTY_LEGACY_PAGE: RecapsListQueryType["response"] = {
  recaps: {
    totalCount: 0,
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
    edges: [],
  },
};

const EMPTY_CUSTOM_PAGE: CustomRecapsListQueryType["response"] = {
  customRecaps: {
    totalCount: 0,
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
    edges: [],
  },
};
import { RecapClientSignoffMutation } from "@/api/mutations/RecapClientSignoffMutation";
import type { RecapClientSignoffMutation as RecapClientSignoffMutationType } from "@api/mutations/__generated__/RecapClientSignoffMutation.graphql";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import { approvalNumberParts, type ApprovalNumbers } from "./approvalNumbers";
import {
  RECAP_FEEDBACK_QUICK_REASONS,
  REQUEST_DECLINE_QUICK_REASONS,
  resolveApprovalListKey,
  resolveQuickReasonShortcut,
  runBoundedConcurrentApprovals,
  selectWithPhotosKeys,
} from "./clientApprovalTriage";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import { useAllConnectionPages } from "@/hooks/useAllConnectionPages";

import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import { recapFileUrl } from "@/utils/recapFileUrl";
import { thumbUrl } from "@/utils/thumb";
import {
  ApprovalStoreTriagePane,
  type TriagePaneItem,
} from "./ApprovalStoreTriagePane";

type PendingRequestNode = NonNullable<
  NonNullable<RequestsQueryType["response"]["requests"]["edges"][number]>["node"]
>;

/**
 * Spark v2 — Client Approvals (/my-approvals).
 *
 * The clean, brand-stakeholder counterpart to the admin `/approvals`
 * ops queue. Where the admin page is the RMM request-approval workload
 * (bulk approve/decline, decline-reason emails to requestors, SLA
 * tracking, "copy queue for Slack"), this page answers one question for
 * a client: "what recaps are still waiting on me?"
 *
 * It lists ops-approved recaps for the client's brand that still await
 * client sign-off (`approved: true, hasClientFeedback: false`), each with
 * the event/recap summary, Quick Peek, and a "Review" link to the recap
 * detail. No admin ops controls.
 *
 * DATA SCOPE — safe. Both `recaps` and `customRecaps` are tenant-scoped
 * server-side (`recaps/queries.py` forces `approved=True` and filters
 * `event__tenant_id=tenant_id`), and `hasClientFeedback: false` returns
 * only recaps with no client sign-off yet (`client_signoff_status == ""`).
 *
 * CLIENT SIGN-OFF & FEEDBACK — all row, bulk, and Quick Peek actions call
 * `submitRecapClientSignoff` (`looks_good` for sign-off, `has_feedback`
 * with a comment for requesting changes) so Ops approval (`approveRecap` /
 * `approveCustomRecap`) stays strictly Ops-admin-only while clients close
 * the feedback loop inline.
 */

type PendingRecap = {
  kind: "legacy" | "custom";
  id: string;
  uuid: string;
  name: string;
  /** YYYY-MM-DD or ISO; "" when neither event date nor createdAt exist. */
  date: string;
  venue: string | null;
  /** "Venue · City, ST" — best-effort, "—" when unknown. */
  where: string;
  address?: string | null;
  /** "Event Activation" / template name / null. */
  typeLabel: string | null;
  /** Sort key — event date (ms), falling back to createdAt, then 0. */
  sortMs: number;
  heroImage: string | null;
  fileCount: number;
  /** Headline numbers the recap reported; absent on legacy recaps. */
  numbers: ApprovalNumbers;
};

const fmtDate = (raw: string | null | undefined): string =>
  formatEventDate(raw) || "—";

const toMs = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
};

const joinWhere = (venue: string | null, city: string | null, st: string | null): string => {
  const place = [city, st].filter(Boolean).join(", ");
  const parts = [venue, place].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
};

const hasFinePointer = (): boolean =>
  typeof window !== "undefined" &&
  Boolean(window.matchMedia?.("(pointer: fine)")?.matches);

const isInteractiveSpaceTarget = (el: EventTarget | null): boolean => {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "button" || tag === "a" || tag === "input" || tag === "textarea" || tag === "select") {
    return true;
  }
  return Boolean(el.closest("button, a, [role='button'], [role='tab'], [role='checkbox']"));
};

/** Keys that look rather than decide. */
const VIEW_ONLY_KEYS = new Set(["next", "prev", "open_peek"]);

const ApprovalsKeyboardTriageFooter: React.FC<{
  activeIndex: number;
  total: number;
  mode: "requests" | "recaps";
}> = ({ activeIndex, total, mode }) => {
  const viewOnly = useViewOnly();
  if (total <= 0) return null;
  return (
    <div
      data-testid="approvals-keyboard-triage-footer"
      className="hidden md:flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-spark-border bg-spark-surface/80 text-xs text-spark-secondary mt-3"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-xs font-medium text-spark-text">
            J / K
          </kbd>
          <span>step</span>
        </span>
        <span className="text-spark-meta" aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-xs font-medium text-spark-text">
            Space
          </kbd>
          <span>quick peek</span>
        </span>
        {viewOnly ? null : (
          <>
        <span className="text-spark-meta" aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-xs font-medium text-spark-text">
            A
          </kbd>
          <span>approve</span>
        </span>
        <span className="text-spark-meta" aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="mono-code px-1.5 py-0.5 rounded border border-spark-border bg-spark-surface-2 text-xs font-medium text-spark-text">
            {mode === "recaps" ? "F / D" : "D"}
          </kbd>
          <span>{mode === "recaps" ? "request changes" : "decline"}</span>
        </span>
          </>
        )}
      </div>
      <span className="tab-num text-spark-meta shrink-0">
        Item {Math.min(activeIndex + 1, total)} of {total}
      </span>
    </div>
  );
};

/** The list with the store beside it. In a side panel there is only room for one column. */
const queueGridClass = (embedded: boolean): string =>
  embedded
    ? "grid grid-cols-1 gap-6 items-start"
    : "grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)] xl:grid-cols-[minmax(0,1.12fr)_minmax(420px,0.88fr)] gap-6 items-start";

/* ─────────────────── row ─────────────────── */

const ApprovalRow: React.FC<{
  row: PendingRecap;
  onApproved: (key: string) => void;
  onApproveOptimistic: (row: PendingRecap) => void;
  selected: boolean;
  focused?: boolean;
  feedbackOpen: boolean;
  onToggleFeedback: () => void;
  onSelect?: () => void;
  onToggleSelected: (key: string) => void;
  onQuickPeek: () => void;
}> = ({
  row,
  onApproved,
  onApproveOptimistic,
  selected,
  focused = false,
  feedbackOpen,
  onToggleFeedback,
  onSelect,
  onToggleSelected,
  onQuickPeek,
}) => {
  const location = useLocation();
  const returnState = {
    from: `${location.pathname}${location.search}`,
    fromLabel: "Approvals",
  };
  const reviewTo =
    row.kind === "custom"
      ? `/recap/view-custom/${row.uuid}`
      : `/recap/view/${row.uuid}`;

  const [commitSignoff, inFlight] =
    useMutation<RecapClientSignoffMutationType>(RecapClientSignoffMutation);

  const [feedbackNote, setFeedbackNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEscapeClose(feedbackOpen, () => {
    onToggleFeedback();
  }, {
    priority: LAYER_PRIORITY.MENU,
    saving: inFlight,
  });
  const viewOnly = useViewOnly();
  const hasPhotos = Boolean(row.heroImage) || row.fileCount > 0;
  const numberParts = approvalNumberParts(row.numbers);
  // Under the note box while it is open, so the reason is next to where it is fixed.
  const errorLine = error ? (
    <p
      id={`client-feedback-error-${row.kind}-${row.id}`}
      className="text-xs m-0"
      style={{ color: "var(--spark-danger, var(--spark-flag-ink))" }}
      role="alert"
    >
      {error}
    </p>
  ) : null;

  const submitFeedback = useCallback(
    (comment: string) => {
      setError(null);
      const key = `${row.kind}:${row.id}`;
      const fail = (msg?: string | null) =>
        setError(msg ?? "Couldn't save your feedback. Please try again.");
      commitSignoff({
        variables: {
          input:
            row.kind === "custom"
              ? {
                  customRecapId: row.id,
                  status: "has_feedback",
                  comment,
                }
              : {
                  recapId: row.id,
                  status: "has_feedback",
                  comment,
                },
        },
        onCompleted: (res) => {
          if (res.submitRecapClientSignoff?.success) {
            setFeedbackNote("");
            onToggleFeedback();
            onApproved(key);
          } else {
            fail(res.submitRecapClientSignoff?.message);
          }
        },
        onError: () => fail(),
      });
    },
    [row.kind, row.id, commitSignoff, onApproved, onToggleFeedback],
  );

  const sendFeedback = useCallback(() => {
    const trimmed = feedbackNote.trim();
    if (!trimmed) {
      setError("Add a short note so Ignite Ops knows what to follow up on.");
      return;
    }
    submitFeedback(trimmed);
  }, [feedbackNote, submitFeedback]);

  useEffect(() => {
    if (!feedbackOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        if (e.key === "Enter" && !inFlight) {
          e.preventDefault();
          sendFeedback();
        }
        return;
      }
      if (e.altKey) return;
      const preset = resolveQuickReasonShortcut(e.key, RECAP_FEEDBACK_QUICK_REASONS);
      if (!preset) return;
      const target = e.target;
      const inField =
        target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
      if (inField && feedbackNote.trim().length > 0) return;
      e.preventDefault();
      setFeedbackNote(preset.text);
      if (error) setError(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [feedbackOpen, feedbackNote, error, inFlight, sendFeedback]);

  return (
    <li
      onClick={() => onSelect?.()}
      className="px-4 py-3.5 flex flex-col gap-3 transition-colors cursor-pointer spark-row-hover"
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
      }}
    >
      <div className="flex items-start gap-3 min-w-0">
      <CanEdit>
      <input
        type="checkbox"
        checked={selected}
        onClick={(e) => e.stopPropagation()}
        onChange={() => onToggleSelected(`${row.kind}:${row.id}`)}
        aria-label={`Select ${row.name} for sign-off`}
        className="w-4 h-4 shrink-0 mt-1"
        style={{ accentColor: "var(--spark-lime)" }}
      />
      </CanEdit>
      {row.heroImage ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickPeek();
          }}
          className="shrink-0 rounded-lg overflow-hidden cursor-pointer"
          aria-label={`Quick peek ${row.name}`}
          title="Quick peek (j / k to step)"
        >
          <RecapPhotoImg
            displayUrl={row.heroImage}
            alt=""
            className="w-16 h-16 rounded-lg object-cover block"
          />
        </button>
      ) : (
        <div
          className="w-16 h-16 rounded-lg shrink-0 flex items-center justify-center text-xs text-center px-1"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.04)",
            border: "1px dashed rgba(var(--spark-ink-rgb),0.18)",
            color: "var(--spark-text-meta)",
          }}
        >
          {row.fileCount > 0 ? `${row.fileCount} photos` : "No photos"}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold truncate">{row.name}</span>
          {row.typeLabel && (
            <span
              className="text-xs font-medium px-2 py-0.5 rounded-md"
              style={{
                color: "var(--spark-text-secondary)",
                background: "rgba(var(--spark-ink-rgb),0.05)",
                border: "1px solid rgba(var(--spark-ink-rgb),0.12)",
              }}
            >
              {row.typeLabel}
            </span>
          )}
        </div>
        {row.date ? (
          <div className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-spark-secondary shrink-0 whitespace-nowrap tab-num">
            <Calendar
              size={12}
              strokeWidth={1.85}
              className="shrink-0 opacity-75"
              aria-hidden
            />
            <span className="shrink-0 whitespace-nowrap">{fmtDate(row.date)}</span>
          </div>
        ) : null}
        <p className="text-[13px] mt-1 truncate text-spark-meta">
          {row.venue ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  useStoreSheetStore.getState().openStoreSheet({
                    recapId: row.uuid,
                    storeName: row.venue,
                    fallbackTitle: row.venue,
                  });
                }}
                title={`Open store profile for ${row.venue}`}
                className="underline underline-offset-2 cursor-pointer text-spark-secondary bg-transparent border-0 p-0"
              >
                {row.venue}
              </button>
              {row.where.startsWith(`${row.venue} · `)
                ? row.where.slice(row.venue.length)
                : ""}
            </>
          ) : (
            row.where
          )}
        </p>
        {numberParts.length > 0 && (
          <p className="text-sm mt-1.5 flex items-center gap-4 flex-wrap">
            {numberParts.map((part) => (
              <span key={part.label}>
                <span className="font-semibold tabular-nums">{part.value}</span>{" "}
                <span className="text-spark-meta">{part.label}</span>
              </span>
            ))}
          </p>
        )}
        {feedbackOpen ? null : errorLine}
      </div>

      </div>

      <div
        className="flex items-center justify-end gap-2 flex-wrap pt-2 border-t border-spark-hairline"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onQuickPeek}
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer bg-transparent text-spark-secondary border border-spark-border hover:text-spark-text"
          title={
            viewOnly
              ? "Quick peek in side drawer (j / k to step)"
              : "Quick peek in side drawer (j / k to step, a to approve)"
          }
        >
          Quick peek
        </button>
        <Link
          to={reviewTo}
          state={returnState}
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.06)",
            color: "var(--spark-text)",
            textDecoration: "none",
            border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
          }}
          title="Open this recap to review the details"
        >
          {viewOnly ? "View" : "Review"}
        </Link>

        <CanEdit>
        <button
          type="button"
          onClick={() => {
            setError(null);
            onToggleFeedback();
          }}
          disabled={inFlight}
          className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer"
          style={{
            background: feedbackOpen ? "rgba(239, 90, 42, 0.1)" : "transparent",
            color: feedbackOpen ? "var(--spark-orange)" : "var(--spark-text-secondary)",
            border: `1px solid ${feedbackOpen ? "var(--spark-orange)" : "var(--spark-border)"}`,
            cursor: inFlight ? "default" : "pointer",
          }}
          title="Request changes or leave feedback for Ignite Ops (F)"
        >
          Request changes
        </button>
        </CanEdit>
        {viewOnly ? null : hasPhotos ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              if (feedbackOpen) onToggleFeedback();
              onApproveOptimistic(row);
            }}
            className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer"
            style={{
              background: "var(--spark-ok-bg, transparent)",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-ink)",
            }}
            title="Approve recap immediately (6s undo, shortcut A)"
          >
            Approve
          </button>
        ) : (
          <Link
            to={reviewTo}
            state={returnState}
            className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition"
            style={{
              background: "var(--spark-ok-bg, transparent)",
              color: "var(--spark-ok-ink)",
              textDecoration: "none",
              border: "1px solid var(--spark-ok-ink)",
            }}
            title="Open the recap — there are no photos on this row"
          >
            Review first
          </Link>
        )}
      </div>
      {feedbackOpen ? (
        <div
          className="w-full pt-3 mt-1 flex flex-col gap-2 border-t border-spark-border"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor={`client-feedback-${row.kind}-${row.id}`}
              className="text-xs font-medium text-spark-secondary"
            >
              Request changes or leave feedback for Ignite Ops
            </label>
            <span className="text-xs text-spark-meta">
              Press <kbd className="mono text-xs">1</kbd>–<kbd className="mono text-xs">5</kbd> for quick notes
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick recap feedback reasons">
            {RECAP_FEEDBACK_QUICK_REASONS.map((preset) => {
              const active = feedbackNote.trim() === preset.text;
              return (
                <button
                  key={preset.key}
                  type="button"
                  data-testid={`recap-feedback-quick-reason-${preset.key}`}
                  onClick={() => {
                    setFeedbackNote(preset.text);
                    if (error) setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-lg transition cursor-pointer"
                  style={{
                    background: active
                      ? "rgba(239,90,42,0.14)"
                      : "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                    border: active
                      ? "1px solid var(--spark-orange)"
                      : "1px solid var(--spark-border)",
                    color: active ? "var(--spark-text)" : "var(--spark-text-secondary)",
                  }}
                >
                  <kbd className="mono text-xs px-1 rounded bg-spark-surface border border-spark-border text-spark-meta">
                    {preset.key}
                  </kbd>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
          <textarea
            id={`client-feedback-${row.kind}-${row.id}`}
            autoFocus={hasFinePointer()}
            rows={2}
            value={feedbackNote}
            onChange={(e) => {
              setFeedbackNote(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Missing close-up of endcap display, or please double-check units sold…"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `client-feedback-error-${row.kind}-${row.id}` : undefined}
            className="w-full rounded-xl px-3 py-2 text-sm resize-y bg-spark-bg border border-spark-border text-spark-text"
          />
          {errorLine}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={inFlight}
              onClick={() => {
                onToggleFeedback();
                setError(null);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer bg-transparent text-spark-secondary border border-spark-border"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={inFlight}
              onClick={sendFeedback}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer bg-spark-orange text-white border-0"
            >
              {inFlight ? "Sending…" : "Send feedback"}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
};

/* ─────────────────── kind-gated dual fetch ─────────────────── */

const ApprovalsLegacyLive: React.FC<{
  variables: RecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchKey, children }) => {
  const data = useLazyLoadQuery<RecapsListQueryType>(
    RecapsListQuery,
    variables,
    { fetchPolicy: fetchKey === 0 ? "store-or-network" : "network-only", fetchKey },
  );
  return <>{children(data)}</>;
};

const ApprovalsLegacyGate: React.FC<{
  enabled: boolean;
  variables: RecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_LEGACY_PAGE)}</>;
  return (
    <ApprovalsLegacyLive variables={variables} fetchKey={fetchKey}>
      {children}
    </ApprovalsLegacyLive>
  );
};

const ApprovalsCustomLive: React.FC<{
  variables: CustomRecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchKey, children }) => {
  const data = useLazyLoadQuery<CustomRecapsListQueryType>(
    CustomRecapsListQuery,
    variables,
    { fetchPolicy: fetchKey === 0 ? "store-or-network" : "network-only", fetchKey },
  );
  return <>{children(data)}</>;
};

const ApprovalsCustomGate: React.FC<{
  enabled: boolean;
  variables: CustomRecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_CUSTOM_PAGE)}</>;
  return (
    <ApprovalsCustomLive variables={variables} fetchKey={fetchKey}>
      {children}
    </ApprovalsCustomLive>
  );
};

/* ─────────────────── inner ─────────────────── */

const ClientApprovalsInner: React.FC<{
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
  onCountChange?: (count: number) => void;
  embedded: boolean;
}> = ({ scope, onResetToNational, onCountChange, embedded }) => {
  const { tenantId } = useAuthStore();
  const [refreshKey, setRefreshKey] = useState(0);

  // Rows the client just signed off — hidden immediately for snappy feedback.
  // The approved=false queries also prune them on their next network refresh
  // (store-and-network), so this is belt-and-suspenders, not the only path.
  const [approvedKeys, setApprovedKeys] = useState<Set<string>>(
    () => new Set(),
  );
  useEffect(
    () =>
      subscribeRecapApprovalChanged(() => setRefreshKey((k) => k + 1), {
        ignoreSource: "client-approvals",
      }),
    [],
  );
  const handleHideKey = useCallback((key: string) => {
    setApprovedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const handleRestoreKey = useCallback((key: string) => {
    setApprovedKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const handleApproved = useCallback(
    (key: string) => {
      setApprovedKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      const sep = key.indexOf(":");
      const id = sep >= 0 ? key.slice(sep + 1) : key;
      if (id) {
        commitLocalUpdate(environment, (store) => {
          applyRecapApprovalToStore(store, [id], true);
        });
      }
      notifyRecapApprovalChanged({
        ids: id ? [id] : [],
        approved: true,
        source: "client-approvals",
      });
      void refreshSidebarCounts(environment, tenantId);
    },
    [tenantId],
  );

  // Kind gate (same as SparkRecapsList) — skip the unused GraphQL
  // pipeline when the tenant only has legacy or only custom rows.
  const kindsData = useLazyLoadQuery<RecapListKindsQueryType>(
    RecapListKindsQuery,
    { tenantId: tenantId ?? null },
    { fetchPolicy: "store-or-network" },
  );
  const hasLegacy = Boolean(kindsData.recapListKinds?.hasLegacy);
  const hasCustom = Boolean(kindsData.recapListKinds?.hasCustom);
  // Empty probe → still hit both so a brand mid-migration is not blank.
  const enableLegacy = hasLegacy || (!hasLegacy && !hasCustom);
  const enableCustom = hasCustom || (!hasLegacy && !hasCustom);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const listFilters = useMemo(
    () =>
      tenantId
        ? { tenantId, approved: true, hasClientFeedback: false, ...territoryArgs }
        : null,
    [tenantId, territoryArgs],
  );

  return (
    <ApprovalsLegacyGate
      enabled={enableLegacy}
      variables={{ first: APPROVALS_FIRST, filters: listFilters }}
      fetchKey={refreshKey}
    >
      {(data) => (
        <ApprovalsCustomGate
          enabled={enableCustom}
          variables={{ first: APPROVALS_FIRST, filters: listFilters }}
          fetchKey={refreshKey}
        >
          {(customData) => (
            <ClientApprovalsMerged
              data={data}
              customData={customData}
              approvedKeys={approvedKeys}
              onHideKey={handleHideKey}
              onRestoreKey={handleRestoreKey}
              onApproved={handleApproved}
              scope={scope}
              onResetToNational={onResetToNational}
              onCountChange={onCountChange}
              embedded={embedded}
            />
          )}
        </ApprovalsCustomGate>
      )}
    </ApprovalsLegacyGate>
  );
};

type RecapSortKey = "newest" | "oldest" | "most_sold" | "most_sampled";

const ClientApprovalsMerged: React.FC<{
  data: RecapsListQueryType["response"];
  customData: CustomRecapsListQueryType["response"];
  approvedKeys: Set<string>;
  onHideKey: (key: string) => void;
  onRestoreKey: (key: string) => void;
  onApproved: (key: string) => void;
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
  onCountChange?: (count: number) => void;
  embedded: boolean;
}> = ({
  data,
  customData,
  approvedKeys,
  onHideKey,
  onRestoreKey,
  onApproved,
  scope,
  onResetToNational,
  onCountChange,
  embedded,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [peekIndex, setPeekIndex] = useState<number | null>(null);
  const [peekApproving, setPeekApproving] = useState(false);
  const [splitInspect, setSplitInspect] = useState(false);
  const [feedbackRowKey, setFeedbackRowKey] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const pendingSignoffsRef = useRef<
    Map<string, { alertId: number; flush: () => void }>
  >(new Map());
  const undoSignoffOrderRef = useRef<number[]>([]);
  const rows: PendingRecap[] = useMemo(() => {
    const legacy: PendingRecap[] =
      data?.recaps?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
        ?.map((n) => {
          const venue = n.eventRetailer || null;
          const st = n.eventState || null;
          const date = n.eventDate ?? n.createdAt ?? "";
          return {
            kind: "legacy" as const,
            id: String(n.id),
            uuid: String(n.uuid),
            name: n.name ?? "Untitled recap",
            date,
            venue,
            where: joinWhere(venue, null, st),
            typeLabel: n.requestTypeName ?? null,
            sortMs: toMs(n.eventDate) || toMs(n.createdAt),
            heroImage: n.heroFile?.file
              ? thumbUrl(recapFileUrl(n.heroFile.file), 400)
              : null,
            fileCount: n.recapFilesCount ?? 0,
            numbers: {},
          };
        }) ?? [];

    const custom: PendingRecap[] =
      customData?.customRecaps?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
        ?.map((n) => {
          const date = n.eventDate ?? n.createdAt ?? "";
          return {
            kind: "custom" as const,
            id: String(n.id),
            uuid: String(n.uuid),
            name:
              n.name ??
              n.customRecapTemplate?.name ??
              "Custom recap",
            date,
            venue: n.eventRetailer || null,
            where: joinWhere(
              n.eventRetailer || null,
              n.eventRetailer ? null : (n.eventAddress ?? null),
              n.eventState || null,
            ),
            address: n.eventAddress ?? null,
            typeLabel: n.customRecapTemplate?.name ?? null,
            sortMs: toMs(n.eventDate) || toMs(n.createdAt),
            heroImage: n.heroImageUrl ? thumbUrl(n.heroImageUrl, 400) : null,
            fileCount: n.customRecapFilesCount ?? 0,
            numbers: {
              sampled: n.consumersSampled,
              sold: n.soldUnits,
              engaged: n.peopleEngaged ?? n.totalEngagements,
            },
          };
        }) ?? [];

    return [...legacy, ...custom].sort((a, b) => b.sortMs - a.sortMs);
  }, [data, customData]);

  const [photoFilter, setPhotoFilter] = useState<"all" | "with_photos" | "missing_photos">("all");
  const [recapSort, setRecapSort] = useState<RecapSortKey>("newest");
  const [searchQuery, setSearchQuery] = useState("");
  const [recapBriefCopied, setRecapBriefCopied] = useState(false);

  const visibleRows = useMemo(
    () => rows.filter((r) => !approvedKeys.has(`${r.kind}:${r.id}`)),
    [rows, approvedKeys],
  );

  useEffect(() => {
    onCountChange?.(visibleRows.length);
  }, [visibleRows.length, onCountChange]);

  const photoCounts = useMemo(() => {
    let withPhotos = 0;
    let missingPhotos = 0;
    for (const r of visibleRows) {
      if (Boolean(r.heroImage) || r.fileCount > 0) withPhotos += 1;
      else missingPhotos += 1;
    }
    return { withPhotos, missingPhotos };
  }, [visibleRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = visibleRows.filter((r) => {
      const hasPhotos = Boolean(r.heroImage) || r.fileCount > 0;
      if (photoFilter === "with_photos" && !hasPhotos) return false;
      if (photoFilter === "missing_photos" && hasPhotos) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.where.toLowerCase().includes(q) ||
        (r.typeLabel ?? "").toLowerCase().includes(q)
      );
    });
    return [...matched].sort((a, b) => {
      if (recapSort === "oldest") return a.sortMs - b.sortMs;
      if (recapSort === "most_sold") {
        const diff = (b.numbers.sold ?? -1) - (a.numbers.sold ?? -1);
        if (diff !== 0) return diff;
      } else if (recapSort === "most_sampled") {
        const diff = (b.numbers.sampled ?? -1) - (a.numbers.sampled ?? -1);
        if (diff !== 0) return diff;
      }
      return b.sortMs - a.sortMs;
    });
  }, [visibleRows, photoFilter, searchQuery, recapSort]);

  const recapSummary = useMemo(() => {
    let sampled = 0;
    let sold = 0;
    let withPhotos = 0;
    for (const r of filteredRows) {
      sampled += r.numbers.sampled ?? 0;
      sold += r.numbers.sold ?? 0;
      if (Boolean(r.heroImage) || r.fileCount > 0) withPhotos += 1;
    }
    return { count: filteredRows.length, sampled, sold, withPhotos };
  }, [filteredRows]);

  const exportRecapsCsv = () => {
    const headers = [
      "Recap",
      "Date",
      "Venue",
      "Location",
      "Type",
      "Sampled",
      "Sold",
      "Engaged",
      "Photos",
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const r of filteredRows) {
      lines.push(
        [
          r.name,
          r.date,
          r.venue ?? "",
          r.where,
          r.typeLabel ?? "",
          r.numbers.sampled ?? "",
          r.numbers.sold ?? "",
          r.numbers.engaged ?? "",
          r.fileCount,
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
    downloadCsvFile(
      `spark-client-recap-approvals.csv`,
      `\uFEFF${lines.join("\n")}\n`,
    );
  };

  const copyRecapsBrief = async () => {
    const lines = [
      `Recap Approval Brief (${recapSummary.count} pending · ${recapSummary.withPhotos} with photos · ${recapSummary.sampled.toLocaleString()} sampled · ${recapSummary.sold.toLocaleString()} sold)`,
      "",
      ...filteredRows.slice(0, 25).map(
        (r) =>
          `• ${r.date ? fmtDate(r.date) : "—"} — ${r.name} (${r.where})${r.numbers.sold ? ` · ${r.numbers.sold} sold` : ""}${r.numbers.sampled ? ` · ${r.numbers.sampled} sampled` : ""}`,
      ),
    ];
    if (filteredRows.length > 25) {
      lines.push(`…and ${filteredRows.length - 25} more.`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setRecapBriefCopied(true);
      window.setTimeout(() => setRecapBriefCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  // Bulk sign-off: tick rows, then confirm once. Each recap is signed off
  // with the same mutation the per-row button uses, one after another, so
  // a failure on one leaves the rest untouched and still selected.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const viewOnly = useViewOnly();
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  useEscapeClose(bulkConfirming, () => setBulkConfirming(false), {
    priority: LAYER_PRIORITY.MENU,
    saving: bulkBusy,
  });
  const toggleSelected = useCallback((key: string) => {
    setBulkNote(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const selectedRows = useMemo(
    () => filteredRows.filter((r) => selected.has(`${r.kind}:${r.id}`)),
    [filteredRows, selected],
  );
  const filteredWithPhotosKeys = useMemo(
    () => selectWithPhotosKeys(filteredRows),
    [filteredRows],
  );
  const allSelected =
    filteredRows.length > 0 && selectedRows.length === filteredRows.length;
  const allWithPhotosSelected =
    filteredWithPhotosKeys.size > 0 &&
    [...filteredWithPhotosKeys].every((k) => selected.has(k));

  const [focusedIdx, setFocusedIdx] = useState(0);
  useEffect(() => {
    setFocusedIdx((cur) =>
      filteredRows.length === 0 ? 0 : Math.min(cur, filteredRows.length - 1),
    );
  }, [filteredRows.length]);

  const signOffOne = useCallback(
    (row: PendingRecap) =>
      new Promise<boolean>((resolve) => {
        commitMutation<RecapClientSignoffMutationType>(environment, {
          mutation: RecapClientSignoffMutation,
          variables: {
            input:
              row.kind === "custom"
                ? { customRecapId: row.id, status: "looks_good", comment: null }
                : { recapId: row.id, status: "looks_good", comment: null },
          },
          onCompleted: (res) =>
            resolve(Boolean(res.submitRecapClientSignoff?.success)),
          onError: () => resolve(false),
        });
      }),
    [],
  );

  const flushPendingSignoffs = useCallback(() => {
    const entries = [...pendingSignoffsRef.current.values()];
    pendingSignoffsRef.current.clear();
    undoSignoffOrderRef.current = [];
    for (const entry of entries) {
      entry.flush();
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const onPageHide = () => flushPendingSignoffs();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("pagehide", onPageHide);
      flushPendingSignoffs();
    };
  }, [flushPendingSignoffs]);

  const undoLastPendingSignoff = useCallback((): boolean => {
    while (undoSignoffOrderRef.current.length > 0) {
      const nextId = undoSignoffOrderRef.current.pop();
      if (nextId != null && useAlertStore.getState().undo(nextId)) {
        return true;
      }
    }
    return false;
  }, []);

  const approveRecapOptimistic = useCallback(
    (row: PendingRecap) => {
      const key = `${row.kind}:${row.id}`;
      if (pendingSignoffsRef.current.has(key)) return;
      onHideKey(key);
      setSelected((prev) => {
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      setFeedbackRowKey((cur) => (cur === key ? null : cur));

      let settled = false;
      let flushing = false;
      let alertId = -1;

      const cleanupTracking = () => {
        pendingSignoffsRef.current.delete(key);
        if (alertId !== -1) {
          undoSignoffOrderRef.current = undoSignoffOrderRef.current.filter(
            (id) => id !== alertId,
          );
        }
      };

      const commitNow = () => {
        if (settled) return;
        settled = true;
        cleanupTracking();
        void signOffOne(row).then((ok) => {
          if (ok) {
            onApproved(key);
          } else {
            if (mountedRef.current) onRestoreKey(key);
            useAlertStore
              .getState()
              .showAlert(
                `Couldn't sign off ${row.name}. Please try again.`,
                "error",
              );
          }
        });
      };

      alertId = useAlertStore.getState().showUndoable(
        `Signed off ${row.name} — Undo (Z)`,
        commitNow,
        {
          durationMs: UNDO_WINDOW_MS,
          onUndo: () => {
            if (flushing || settled) return;
            settled = true;
            cleanupTracking();
            if (mountedRef.current) onRestoreKey(key);
          },
        },
      );

      undoSignoffOrderRef.current.push(alertId);
      pendingSignoffsRef.current.set(key, {
        alertId,
        flush: () => {
          if (settled) return;
          flushing = true;
          useAlertStore.getState().undo(alertId);
          commitNow();
        },
      });
    },
    [onApproved, onHideKey, onRestoreKey, signOffOne],
  );

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const overlayOpen =
        peekIndex != null || bulkConfirming || feedbackRowKey !== null;
      if (
        e.key === " " &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !overlayOpen &&
        filteredRows.length > 0 &&
        !isTypingTarget(e.target) &&
        !isInteractiveSpaceTarget(e.target)
      ) {
        e.preventDefault();
        setPeekIndex(Math.min(focusedIdx, filteredRows.length - 1));
        return;
      }
      const action = resolveApprovalListKey({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        isTypingTarget: isTypingTarget(e.target),
        hasRows: filteredRows.length > 0,
        overlayOpen,
        hasPendingUndo: undoSignoffOrderRef.current.length > 0,
      });
      if (!action) return;
      if (action === "undo") {
        if (undoLastPendingSignoff()) e.preventDefault();
        return;
      }
      if (viewOnly && !VIEW_ONLY_KEYS.has(action)) return;
      e.preventDefault();
      if (action === "next") {
        setFocusedIdx((cur) => stepQuickPeekIndex(cur, filteredRows.length, 1));
      } else if (action === "prev") {
        setFocusedIdx((cur) => stepQuickPeekIndex(cur, filteredRows.length, -1));
      } else {
        const active = filteredRows[Math.min(focusedIdx, filteredRows.length - 1)];
        if (!active) return;
        const activeKey = `${active.kind}:${active.id}`;
        if (action === "toggle_select") {
          toggleSelected(activeKey);
        } else if (action === "open_peek") {
          setPeekIndex(Math.min(focusedIdx, filteredRows.length - 1));
        } else if (action === "approve") {
          if (Boolean(active.heroImage) || active.fileCount > 0) {
            approveRecapOptimistic(active);
          } else {
            setPeekIndex(Math.min(focusedIdx, filteredRows.length - 1));
          }
        } else if (action === "feedback" || action === "decline") {
          setFeedbackRowKey((cur) => (cur === activeKey ? null : activeKey));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    approveRecapOptimistic,
    bulkConfirming,
    feedbackRowKey,
    filteredRows,
    focusedIdx,
    peekIndex,
    toggleSelected,
    undoLastPendingSignoff,
    viewOnly,
  ]);

  const runBulk = async () => {
    setBulkBusy(true);
    setBulkConfirming(false);
    const { succeeded, failed } = await runBoundedConcurrentApprovals(
      selectedRows,
      async (row) => {
        const key = `${row.kind}:${row.id}`;
        const ok = await signOffOne(row);
        if (ok) {
          onApproved(key);
          setSelected((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }
        return ok;
      },
      4,
    );
    setBulkBusy(false);
    setBulkNote(
      failed.length > 0
        ? `${failed.length} recap${failed.length === 1 ? "" : "s"} couldn't be signed off and ${failed.length === 1 ? "is" : "are"} still selected (${succeeded.length} approved).`
        : null,
    );
  };

  if (visibleRows.length === 0) {
    return (
      <SparkEmptyState
        done={!scope.active}
        illustration="inbox-zero"
        title={
          scope.active && scope.summaryLabel
            ? `No pending recaps in ${scope.summaryLabel}`
            : "You're all caught up."
        }
        body={
          scope.active
            ? "Switch to All National to review recaps outside your pinned territory."
            : "Nothing awaiting your approval."
        }
        action={
          scope.active ? (
            <button
              type="button"
              onClick={onResetToNational}
              className="spark-btn-ghost"
            >
              Switch to All National
            </button>
          ) : undefined
        }
      />
    );
  }

  const safeFocusedIdx =
    filteredRows.length > 0
      ? Math.min(focusedIdx, filteredRows.length - 1)
      : 0;
  const focusedRecap = filteredRows[safeFocusedIdx] ?? null;
  const focusedRecapTriage: TriagePaneItem | null = focusedRecap
    ? {
        kind: "recap",
        recapKind: focusedRecap.kind,
        id: focusedRecap.id,
        uuid: focusedRecap.uuid,
        title: focusedRecap.name,
        venue: focusedRecap.venue,
        where: focusedRecap.where,
        address: focusedRecap.address ?? null,
        dateLabel: focusedRecap.date ? fmtDate(focusedRecap.date) : null,
        typeLabel: focusedRecap.typeLabel,
        heroImage: focusedRecap.heroImage,
        fileCount: focusedRecap.fileCount,
        numbers: focusedRecap.numbers,
      }
    : null;

  return (
    <div className={queueGridClass(embedded)}>
      <div className="min-w-0">
      <div className="spark-card mb-3 px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs text-spark-secondary">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {visibleRows.length > 1 ? (
            <LeafTabs
              size="sm"
              ariaLabel="Filter pending recaps by photos"
              value={photoFilter}
              onChange={setPhotoFilter}
              options={[
                { key: "all", label: `All (${visibleRows.length})` },
                { key: "with_photos", label: `With photos (${photoCounts.withPhotos})` },
                { key: "missing_photos", label: `No photos (${photoCounts.missingPhotos})` },
              ]}
            />
          ) : (
            <span className="tabular-nums font-medium">
              {recapSummary.count} pending · {recapSummary.withPhotos} with photos
            </span>
          )}
          {recapSummary.sampled > 0 || recapSummary.sold > 0 ? (
            <span className="tabular-nums text-spark-meta">
              {[
                recapSummary.sampled > 0
                  ? `${recapSummary.sampled.toLocaleString()} sampled`
                  : null,
                recapSummary.sold > 0
                  ? `${recapSummary.sold.toLocaleString()} sold`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap ml-auto">
          {visibleRows.length > 1 ? (
            <>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter store, market, or program…"
                aria-label="Filter pending recaps"
                className="rounded-lg px-2.5 py-1 text-xs min-w-[175px] bg-[var(--spark-field-bg,var(--spark-bg))] border border-spark-border text-spark-text"
              />
              <select
                aria-label="Sort pending recaps"
                value={recapSort}
                onChange={(e) => setRecapSort(e.target.value as RecapSortKey)}
                className="rounded-lg px-2 py-1 text-xs cursor-pointer bg-[var(--spark-field-bg,var(--spark-bg))] border border-spark-border text-spark-text"
              >
                <option value="newest">Sort: Newest</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="most_sold">Sort: Most Sold</option>
                <option value="most_sampled">Sort: Most Sampled</option>
              </select>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => void copyRecapsBrief()}
            className="px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer border border-spark-border text-spark-text bg-transparent"
          >
            {recapBriefCopied ? <Check size={12} /> : <Copy size={12} />}
            {recapBriefCopied ? "Brief copied" : "Copy Approval Brief"}
          </button>
          <button
            type="button"
            onClick={exportRecapsCsv}
            className="px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer border border-spark-border text-spark-text bg-transparent"
          >
            <Download size={12} />
            Export CSV
          </button>
        </div>
      </div>
      {bulkNote ? (
        <p
          role="alert"
          className="text-xs font-medium mb-2.5 m-0 text-spark-orange"
        >
          {bulkNote}
        </p>
      ) : null}
      {filteredRows.length === 0 ? (
        <div className="spark-card p-6 text-center text-sm text-spark-meta">
          No pending recaps match your filter.{" "}
          <button
            type="button"
            onClick={() => {
              setPhotoFilter("all");
              setSearchQuery("");
            }}
            className="underline font-semibold text-spark-text bg-transparent border-0 cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="spark-card overflow-hidden">
          <div className="spark-queue-header flex-wrap">
            <CanEdit>
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-spark-secondary">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() =>
                  setSelected(
                    allSelected
                      ? new Set()
                      : new Set(filteredRows.map((r) => `${r.kind}:${r.id}`)),
                  )
                }
                className="w-4 h-4 cursor-pointer accent-[var(--spark-lime)]"
              />
              Select all ({filteredRows.length})
            </label>
            </CanEdit>
            {filteredWithPhotosKeys.size > 0 &&
            filteredWithPhotosKeys.size < filteredRows.length ? (
              <CanEdit>
              <button
                type="button"
                onClick={() => {
                  setBulkNote(null);
                  setSelected(
                    allWithPhotosSelected ? new Set() : new Set(filteredWithPhotosKeys),
                  );
                }}
                className={`px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer text-spark-text border border-spark-border ${allWithPhotosSelected ? "bg-spark-surface" : "bg-transparent"}`}
              >
                {allWithPhotosSelected
                  ? `Deselect with photos (${filteredWithPhotosKeys.size})`
                  : `With photos (${filteredWithPhotosKeys.size})`}
              </button>
              </CanEdit>
            ) : null}
            <div className="ml-auto flex items-center gap-2">
              <span className="tab-num text-xs">
                {selectedRows.length > 0
                  ? `${selectedRows.length} of ${filteredRows.length} selected`
                  : `${filteredRows.length} pending`}
              </span>
              <button
                type="button"
                data-testid="client-approvals-recaps-split-toggle"
                onClick={() => {
                  setSplitInspect((prev) => {
                    const next = !prev;
                    if (next) setPeekIndex(null);
                    return next;
                  });
                }}
                aria-pressed={splitInspect}
                aria-label="Split inspect recap pane"
                title="Toggle full docked recap inspector side-by-side"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition"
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
            </div>
          </div>
          <ul className="divide-y divide-spark-border m-0 p-0 list-none">
            {filteredRows.map((r, idx) => {
              const rowKey = `${r.kind}:${r.id}`;
              return (
                <ApprovalRow
                  key={rowKey}
                  row={r}
                  onApproved={onApproved}
                  onApproveOptimistic={approveRecapOptimistic}
                  selected={selected.has(rowKey)}
                  focused={idx === safeFocusedIdx}
                  feedbackOpen={feedbackRowKey === rowKey}
                  onToggleFeedback={() =>
                    setFeedbackRowKey((cur) => (cur === rowKey ? null : rowKey))
                  }
                  onSelect={() => setFocusedIdx(idx)}
                  onToggleSelected={toggleSelected}
                  onQuickPeek={() => {
                    setFocusedIdx(idx);
                    if (!splitInspect) setPeekIndex(idx);
                  }}
                />
              );
            })}
          </ul>
        </div>
      )}
      <ApprovalsKeyboardTriageFooter
        mode="recaps"
        activeIndex={safeFocusedIdx}
        total={filteredRows.length}
      />
      {selectedRows.length > 0 ? (
        <div
          className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
          role="region"
          aria-label="Bulk actions for selected recaps"
        >
          {bulkConfirming ? (
            <div className="spark-floating-bulk-popover space-y-2.5">
              <p className="text-xs leading-snug m-0" style={{ color: "var(--spark-text-secondary)" }}>
                Sign off{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {selectedRows.length} recap{selectedRows.length === 1 ? "" : "s"}
                </strong>
                ? Each one is recorded and emailed to your team.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkConfirming(false)}
                  disabled={bulkBusy}
                  className="spark-floating-bulk-secondary text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void runBulk()}
                  disabled={bulkBusy}
                  className="spark-floating-bulk-primary text-xs cursor-pointer"
                >
                  <Check size={13} strokeWidth={2} aria-hidden />
                  <span>{bulkBusy ? "Signing off…" : "Yes, sign off"}</span>
                </button>
              </div>
            </div>
          ) : null}
          <div className="spark-floating-bulk-pill">
            <span className="spark-floating-bulk-count tab-num">
              {selectedRows.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setBulkConfirming(false);
                setSelected(new Set());
              }}
              disabled={bulkBusy}
              aria-label="Clear selection"
              title="Clear selection"
              className="spark-floating-bulk-clear"
            >
              <X size={13} strokeWidth={2} aria-hidden />
            </button>
            <span className="spark-floating-bulk-divider" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setBulkConfirming((v) => !v)}
              disabled={bulkBusy}
              className="spark-floating-bulk-primary"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">
                {bulkBusy ? "Signing off…" : `Sign off ${selectedRows.length}`}
              </span>
            </button>
          </div>
        </div>
      ) : null}
      </div>

      {(() => {
        const clampedIdx =
          peekIndex != null && filteredRows.length > 0
            ? Math.min(peekIndex, filteredRows.length - 1)
            : null;
        const activeRow = clampedIdx != null ? filteredRows[clampedIdx] : null;
        const toPeekItem = (
          rowItem: PendingRecap | null | undefined,
        ): RecapQuickPeekItem | null =>
          rowItem
            ? {
                kind: rowItem.kind,
                id: rowItem.id,
                uuid: rowItem.uuid,
                name: rowItem.name,
                date: rowItem.date,
                retailerName: rowItem.venue || rowItem.where || rowItem.name,
                stateCode: null,
                approved: false,
                approvalMeta: null,
                heroImage: rowItem.heroImage,
                fileCount: rowItem.fileCount,
                engagements: rowItem.numbers.engaged ?? null,
                consumersSampled: rowItem.numbers.sampled ?? null,
                productsSold: rowItem.numbers.sold ?? null,
                isDryDemo: false,
                peopleEngaged: rowItem.numbers.engaged ?? null,
                cansSold: null,
                packsSold: null,
                accountSpendAmount: null,
                baName: "",
                isExternalBa: false,
                isThirdParty: false,
                excludeFromAggregates: false,
                sourceLabel: rowItem.typeLabel || "Recap",
                recapType: "retail",
                requestUuid: null,
                requestShortId: null,
                shareToken: null,
                sharedAt: null,
                archivedAt: null,
              }
            : null;

        const focusedPeekRecap = toPeekItem(focusedRecap);
        const nextFocusedPeekRecap =
          filteredRows.length > 1
            ? toPeekItem(
                filteredRows[
                  stepQuickPeekIndex(safeFocusedIdx, filteredRows.length, 1)
                ],
              )
            : null;

        const peekRecap = toPeekItem(activeRow);
        const nextPeekRecap =
          clampedIdx != null && filteredRows.length > 1
            ? toPeekItem(
                filteredRows[
                  stepQuickPeekIndex(clampedIdx, filteredRows.length, 1)
                ],
              )
            : null;

        const submitPeekSignoff = (
          item: RecapQuickPeekItem,
          status: "looks_good" | "has_feedback",
          comment: string | null,
        ) => {
          if (peekApproving) return;
          setPeekApproving(true);
          const key = `${item.kind}:${item.id}`;
          const done = (ok: boolean) => {
            setPeekApproving(false);
            if (ok) {
              onApproved(key);
              if (filteredRows.length <= 1) setPeekIndex(null);
            }
          };
          commitMutation<RecapClientSignoffMutationType>(environment, {
            mutation: RecapClientSignoffMutation,
            variables: {
              input:
                item.kind === "custom"
                  ? { customRecapId: item.id, status, comment }
                  : { recapId: item.id, status, comment },
            },
            onCompleted: (res) =>
              done(Boolean(res.submitRecapClientSignoff?.success)),
            onError: () => done(false),
          });
        };

        const approveFromPeek = (item: RecapQuickPeekItem) =>
          submitPeekSignoff(item, "looks_good", null);

        const requestChangesFromPeek = (
          item: RecapQuickPeekItem,
          comment: string,
        ) => submitPeekSignoff(item, "has_feedback", comment);

        const openRecapFull = (item: RecapQuickPeekItem) => {
          setPeekIndex(null);
          navigate(
            item.kind === "custom"
              ? `/recap/view-custom/${item.uuid}`
              : `/recap/view/${item.uuid}`,
            {
              state: {
                from: `${location.pathname}${location.search}`,
                fromLabel: "Approvals",
              },
            },
          );
        };

        return (
          <>
            {splitInspect && focusedPeekRecap ? (
              <Suspense fallback={null}>
                <LazyRecapQuickPeekSheet
                  mode="docked"
                  recap={focusedPeekRecap}
                  nextRecap={nextFocusedPeekRecap}
                  open
                  onOpenChange={(next) => {
                    if (!next && !peekApproving) setSplitInspect(false);
                  }}
                  index={safeFocusedIdx}
                  total={filteredRows.length}
                  onPrev={() =>
                    setFocusedIdx((cur) =>
                      stepQuickPeekIndex(cur, filteredRows.length, -1),
                    )
                  }
                  onNext={() =>
                    setFocusedIdx((cur) =>
                      stepQuickPeekIndex(cur, filteredRows.length, 1),
                    )
                  }
                  isClient
                  allowClientApprove
                  approving={peekApproving}
                  onApprove={approveFromPeek}
                  onApproveAndNext={approveFromPeek}
                  onRequestFeedback={requestChangesFromPeek}
                  onOpenFull={openRecapFull}
                />
              </Suspense>
            ) : (
              <ApprovalStoreTriagePane
                item={focusedRecapTriage}
                index={safeFocusedIdx}
                total={filteredRows.length}
                onStep={(delta) =>
                  setFocusedIdx((cur) =>
                    stepQuickPeekIndex(cur, filteredRows.length, delta),
                  )
                }
                onQuickPeek={
                  focusedRecap ? () => setSplitInspect(true) : undefined
                }
              />
            )}

            {!splitInspect ? (
              <Suspense fallback={null}>
                <LazyRecapQuickPeekSheet
                  recap={peekRecap}
                  nextRecap={nextPeekRecap}
                  open={peekRecap !== null}
                  onOpenChange={(next) => {
                    if (!next && !peekApproving) setPeekIndex(null);
                  }}
                  index={clampedIdx ?? 0}
                  total={filteredRows.length}
                  onPrev={() =>
                    setPeekIndex((cur) =>
                      cur == null
                        ? null
                        : stepQuickPeekIndex(cur, filteredRows.length, -1),
                    )
                  }
                  onNext={() =>
                    setPeekIndex((cur) =>
                      cur == null
                        ? null
                        : stepQuickPeekIndex(cur, filteredRows.length, 1),
                    )
                  }
                  isClient
                  allowClientApprove
                  approving={peekApproving}
                  onApprove={approveFromPeek}
                  onApproveAndNext={approveFromPeek}
                  onRequestFeedback={requestChangesFromPeek}
                  onOpenFull={openRecapFull}
                />
              </Suspense>
            ) : null}
          </>
        );
      })()}
    </div>
  );
};

/* ═══════════════ requests: pending-approval queue ═══════════════ */
/*
 * The request twin of the recap queue above. This is the surface that was
 * missing: a client RMM had NO in-app list of incoming requests awaiting
 * their approve/decline — the Master Tracker sorts by event date and buries
 * a fresh submission, so the confirmation email was the only reliable path
 * (the REQ-1481 / Liquid Death report). These rows are the same pending
 * requests the sidebar "Approvals" badge already counts, sorted NEWEST-
 * SUBMISSION-FIRST so a just-arrived request is always at the top.
 *
 * SAFE: `requests` is tenant-scoped server-side (resolve_tenant_id forces a
 * client to their own tenant), and approveRequest/declineRequest authorize
 * the caller against the request's tenant (a member may decide, an
 * ambassador may not) — so a client can only ever see + act on their own
 * tenant's requests.
 */

type PendingRequest = {
  id: string;
  uuid: string;
  reqLabel: string; // "REQ-1481"
  venue: string;
  where: string; // "Market, ST"
  address: string | null;
  coordinates: readonly (number | string | null | undefined)[] | null;
  date: string; // formatted event date, or ""
  eventDateYmd: string | null; // raw YYYY-MM-DD for sorting & 7d horizon filter
  timeLabel: string | null;
  requester: string;
  typeLabel: string;
  products: string[];
  createdMs: number; // submission time — the sort key
  pendingHours: number | null;
};

type ClientRequestSortKey = "soonest" | "waiting" | "venue" | "newest";
type ClientRequestHorizonFilter = "all" | "next7d" | "waiting72h";

const localIsoPlusDays = (deltaDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + deltaDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmtShiftTime = (raw: string | null | undefined): string => {
  if (!raw) return "";
  const m = String(raw).match(/(?:T|\s|^)(\d{1,2}):(\d{2})/);
  if (!m) return "";
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (Number.isNaN(hh)) return "";
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = ((hh + 11) % 12) + 1;
  return mm === 0 ? `${h12} ${ampm}` : `${h12}:${String(mm).padStart(2, "0")} ${ampm}`;
};

// Relay global ids are base64("TypeName:pk"); decode to the human REQ number
// so the row reads "REQ-1481" (matching the confirmation email). Falls back
// to a short slice when the id isn't a decodable global id.
const reqLabelFromGlobalId = (globalId: string): string => {
  try {
    const decoded = atob(globalId);
    const m = decoded.match(/:(\d+)$/);
    if (m) return `REQ-${m[1]}`;
  } catch {
    /* not base64 — fall through */
  }
  return `REQ-${String(globalId).slice(-4).toUpperCase()}`;
};

const ageLabel = (h: number | null): string | null => {
  if (h === null) return null;
  if (h < 1) return "Just submitted";
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return h >= 72 ? `${d}d waiting` : `${d}d ago`;
};

const RequestApprovalRow: React.FC<{
  row: PendingRequest;
  selected: boolean;
  focused?: boolean;
  declineOpen: boolean;
  onToggleDecline: () => void;
  onSelect?: () => void;
  onToggleSelected: (id: string) => void;
  onApproveOptimistic: (row: PendingRequest) => void;
  onDecided: (
    row: PendingRequest,
    decision: RequestDecision,
    declineReason?: string | null,
  ) => void;
}> = ({
  row,
  selected,
  focused = false,
  declineOpen,
  onToggleDecline,
  onSelect,
  onToggleSelected,
  onApproveOptimistic,
  onDecided,
}) => {
  const [commitDecline, declining] =
    useMutation<DeclineRequestMutationType>(DeclineRequestMutation);
  const inFlight = declining;

  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEscapeClose(
    declineOpen,
    () => {
      onToggleDecline();
      setReason("");
      setError(null);
    },
    { priority: LAYER_PRIORITY.MENU, saving: inFlight },
  );

  const fail = (msg?: string | null) =>
    setError(msg ?? "Something went wrong. Please try again.");

  const decline = useCallback(() => {
    setError(null);
    const trimmed = reason.trim() || null;
    commitDecline({
      variables: {
        input: { id: row.id, declineReason: trimmed },
      },
      onCompleted: (res) => {
        if (res.declineRequest?.success) {
          setReason("");
          onToggleDecline();
          onDecided(row, "declined", trimmed);
        } else {
          fail(res.declineRequest?.message);
        }
      },
      onError: () => fail(),
    });
  }, [commitDecline, row, reason, onDecided, onToggleDecline]);

  useEffect(() => {
    if (!declineOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        if (e.key === "Enter" && !inFlight) {
          e.preventDefault();
          decline();
        }
        return;
      }
      if (e.altKey) return;
      const preset = resolveQuickReasonShortcut(e.key, REQUEST_DECLINE_QUICK_REASONS);
      if (!preset) return;
      const target = e.target;
      const inField =
        target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
      if (inField && reason.trim().length > 0) return;
      e.preventDefault();
      setReason(preset.text);
      if (error) setError(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [declineOpen, reason, error, inFlight, decline]);

  const age = ageLabel(row.pendingHours);
  const breached = (row.pendingHours ?? 0) >= 72;
  const errorLine = error ? (
    <p
      className="text-xs m-0"
      style={{ color: "var(--spark-danger, var(--spark-flag-ink))" }}
      role="alert"
    >
      {error}
    </p>
  ) : null;

  return (
    <li
      onClick={() => onSelect?.()}
      className="px-4 py-3.5 transition-colors cursor-pointer spark-row-hover"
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
      }}
    >
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <CanEdit>
        <input
          type="checkbox"
          checked={selected}
          onClick={(e) => e.stopPropagation()}
          onChange={() => onToggleSelected(row.id)}
          aria-label={`Select ${row.reqLabel} (${row.venue}) for approval`}
          className="w-4 h-4 shrink-0 mt-1"
          style={{ accentColor: "var(--spark-lime)" }}
        />
        </CanEdit>
        {/* Wide enough to read: the buttons go below before it gets narrower. */}
        <div className="flex-1 min-w-[11rem]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="mono text-xs tab-num text-spark-meta">
              {row.reqLabel}
            </span>
            {age && (
              <>
                <span aria-hidden className="text-spark-meta opacity-50">
                  ·
                </span>
                <span
                  className={`text-xs tab-num ${breached ? "font-semibold" : "font-normal text-spark-meta"}`}
                  style={breached ? { color: "var(--spark-flag-ink)" } : undefined}
                >
                  {age}
                </span>
              </>
            )}
          </div>
          <p className="text-sm font-semibold mt-1 truncate">
            {row.venue && row.venue !== "—" ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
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
              row.venue
            )}
          </p>
          <div className="text-[13px] flex flex-wrap items-center gap-x-1.5 min-w-0 text-spark-meta">
            {row.where ? (
              <span className="min-w-0">
                {row.where}
                {row.date ? (
                  <span aria-hidden className="opacity-50">
                    {" ·"}
                  </span>
                ) : null}
              </span>
            ) : !row.date ? (
              <span>—</span>
            ) : null}
            {row.date ? (
              <span className="shrink-0 whitespace-nowrap font-medium tab-num">
                {row.date}
              </span>
            ) : null}
          </div>
          <p className="text-[12px] mt-0.5 text-spark-meta">
            {[row.typeLabel, row.requester].filter(Boolean).join(" · ")}
          </p>
          {declineOpen ? null : errorLine}
        </div>

        <div
          className="flex items-center gap-2 shrink-0 flex-wrap justify-end w-full sm:w-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <CanEdit>
          <button
            type="button"
            onClick={() => {
              setError(null);
              if (declineOpen) onToggleDecline();
              onApproveOptimistic(row);
            }}
            disabled={inFlight}
            className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "none",
            }}
            title="Approve immediately (6s undo, shortcut A)"
          >
            Approve
          </button>
          </CanEdit>
          <CanEdit>
          <button
            type="button"
            onClick={() => {
              setError(null);
              onToggleDecline();
            }}
            disabled={inFlight}
            className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition cursor-pointer disabled:opacity-50"
            style={{
              background: declineOpen ? "rgba(239, 90, 42, 0.1)" : "transparent",
              color: declineOpen ? "var(--spark-orange)" : "var(--spark-text-secondary)",
              border: `1px solid ${declineOpen ? "var(--spark-orange)" : "var(--spark-border)"}`,
            }}
            title="Decline with optional reason (D)"
          >
            Decline
          </button>
          </CanEdit>
          <Link
            to={`/request/view/${row.uuid}`}
            className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition"
            style={{
              background: "rgba(var(--spark-ink-rgb),0.05)",
              color: "var(--spark-text)",
              textDecoration: "none",
              border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
            }}
          >
            View
          </Link>
        </div>
      </div>
      {declineOpen ? (
        <div
          className="w-full pt-3 mt-3 flex flex-col gap-2 border-t border-spark-border"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor={`client-decline-${row.id}`}
              className="text-xs font-medium text-spark-secondary"
            >
              Reason for declining {row.reqLabel} (optional — emailed to the requestor)
            </label>
            <span className="text-xs text-spark-meta">
              Press <kbd className="mono text-xs">1</kbd>–<kbd className="mono text-xs">5</kbd> for quick reasons
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick decline reasons">
            {REQUEST_DECLINE_QUICK_REASONS.map((preset) => {
              const active = reason.trim() === preset.text;
              return (
                <button
                  key={preset.key}
                  type="button"
                  data-testid={`client-decline-quick-reason-${preset.key}`}
                  onClick={() => {
                    setReason(preset.text);
                    if (error) setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-lg transition cursor-pointer"
                  style={{
                    background: active
                      ? "rgba(239,90,42,0.14)"
                      : "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                    border: active
                      ? "1px solid var(--spark-orange)"
                      : "1px solid var(--spark-border)",
                    color: active ? "var(--spark-text)" : "var(--spark-text-secondary)",
                  }}
                >
                  <kbd className="mono text-xs px-1 rounded bg-spark-surface border border-spark-border text-spark-meta">
                    {preset.key}
                  </kbd>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
          <textarea
            id={`client-decline-${row.id}`}
            autoFocus={hasFinePointer()}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (optional — emailed to the requestor)"
            rows={2}
            className="w-full text-sm rounded-xl px-3 py-2 resize-y bg-spark-bg text-spark-text border border-spark-border"
          />
          {errorLine}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                onToggleDecline();
                setReason("");
                setError(null);
              }}
              disabled={inFlight}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer bg-transparent text-spark-secondary border border-spark-border"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={decline}
              disabled={inFlight}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 bg-spark-orange text-white border-0"
            >
              {inFlight ? "Declining…" : "Confirm decline"}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
};

const ClientRequestApprovalsInner: React.FC<{
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
  onCountChange?: (count: number) => void;
  /** Told when someone approves or declines, so the page stays on their tab. */
  onDecide: () => void;
  embedded: boolean;
}> = ({ scope, onResetToNational, onCountChange, onDecide, embedded }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenantId } = useAuthStore();
  const [refreshKey, setRefreshKey] = useState(0);
  const [decidedIds, setDecidedIds] = useState<Set<string>>(() => new Set());
  const [splitInspect, setSplitInspect] = useState(false);
  const [approvingPeekId, setApprovingPeekId] = useState<string | null>(null);
  const [decliningRowId, setDecliningRowId] = useState<string | null>(null);
  const reqMountedRef = useRef(true);
  const pendingReqApprovalsRef = useRef<
    Map<string, { alertId: number; flush: () => void }>
  >(new Map());
  const undoReqOrderRef = useRef<number[]>([]);
  useEffect(() => {
    return subscribeRequestApprovalChanged(
      () => {
        setDecidedIds(new Set());
        setRefreshKey((k) => k + 1);
      },
      { ignoreSource: "client-request-approvals" },
    );
  }, []);
  const handleDecided = useCallback(
    (
      row: PendingRequest,
      decision: RequestDecision,
      declineReason?: string | null,
    ) => {
      onDecide();
      setDecidedIds((prev) => {
        const next = new Set(prev);
        next.add(row.id);
        return next;
      });
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, [row.id], decision, {
          declineReason,
        }),
      );
      notifyRequestApprovalChanged({
        ids: [row.id],
        uuids: row.uuid ? [row.uuid] : [],
        decision,
        source: "client-request-approvals",
      });
      void refreshSidebarCounts(environment, tenantId);
    },
    [tenantId, onDecide],
  );

  // Only pending requests are listed, so ask the server for just those
  // (statusSlug) rather than the newest-dated 300 of everything. Brand users
  // get 200 rows a request; the hook walks the rest by cursor.
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const { nodes: pendingNodes } = useAllConnectionPages<
    RequestsQueryType,
    PendingRequestNode
  >(
    RequestsQuery,
    {
      first: 300,
      filters: {
        ...(tenantId ? { tenantId } : {}),
        statusSlug: "pending",
        ...territoryArgs,
      },
    },
    (response) => response.requests,
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );

  const rows: PendingRequest[] = useMemo(() => {
    return pendingNodes
      .filter(
        (n) =>
          (n.status?.slug ?? n.status?.name ?? "").toLowerCase() === "pending",
      )
      .map((n) => {
        const market = n.market ?? "";
        const createdMs = n.createdAt ? new Date(n.createdAt).getTime() : 0;
        const pendingHours = createdMs
          ? Math.max(0, Math.round((Date.now() - createdMs) / 3_600_000))
          : null;
        const startLabel = fmtShiftTime(n.startTime);
        const endLabel = fmtShiftTime(n.endTime);
        const timeLabel =
          startLabel && endLabel
            ? `${startLabel} – ${endLabel}`
            : startLabel || null;
        const products = (n.products ?? [])
          .map((p) => (p?.name ?? "").trim())
          .filter(Boolean);
        return {
          id: String(n.id),
          uuid: String(n.uuid),
          reqLabel: reqLabelFromGlobalId(String(n.id)),
          venue: n.retailer?.name ?? n.name ?? "—",
          where: market,
          address: n.address ?? null,
          coordinates: n.coordinates ?? null,
          date: n.date ? fmtDate(n.date) : "",
          eventDateYmd: n.date ? String(n.date).slice(0, 10) : null,
          timeLabel,
          requester: n.client?.name ?? n.distributor?.name ?? "",
          typeLabel: n.requestType?.name ?? "Activation",
          products,
          createdMs,
          pendingHours,
        };
      })
      .sort((a, b) => b.createdMs - a.createdMs); // newest submission first
  }, [pendingNodes]);

  const visible = useMemo(
    () => rows.filter((r) => !decidedIds.has(r.id)),
    [rows, decidedIds],
  );

  useEffect(() => {
    onCountChange?.(visible.length);
  }, [visible.length, onCountChange]);

  const [reqSearch, setReqSearch] = useState("");
  const [reqHorizon, setReqHorizon] = useState<ClientRequestHorizonFilter>("all");
  const [reqSort, setReqSort] = useState<ClientRequestSortKey>("newest");
  const [reqBriefCopied, setReqBriefCopied] = useState(false);

  const todayYmd = useMemo(() => localIsoPlusDays(0), []);
  const plus7Ymd = useMemo(() => localIsoPlusDays(7), []);

  const horizonCounts = useMemo(() => {
    let next7d = 0;
    let waiting72h = 0;
    for (const r of visible) {
      if (r.eventDateYmd && r.eventDateYmd >= todayYmd && r.eventDateYmd <= plus7Ymd) {
        next7d += 1;
      }
      if ((r.pendingHours ?? 0) >= 72) waiting72h += 1;
    }
    return { next7d, waiting72h };
  }, [visible, todayYmd, plus7Ymd]);

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    const matched = visible.filter((r) => {
      if (reqHorizon === "next7d") {
        if (!r.eventDateYmd || r.eventDateYmd < todayYmd || r.eventDateYmd > plus7Ymd) {
          return false;
        }
      } else if (reqHorizon === "waiting72h") {
        if ((r.pendingHours ?? 0) < 72) return false;
      }
      if (!q) return true;
      return (
        r.reqLabel.toLowerCase().includes(q) ||
        r.venue.toLowerCase().includes(q) ||
        r.where.toLowerCase().includes(q) ||
        r.requester.toLowerCase().includes(q) ||
        r.typeLabel.toLowerCase().includes(q)
      );
    });
    return [...matched].sort((a, b) => {
      if (reqSort === "soonest") {
        const da = a.eventDateYmd ?? "9999-12-31";
        const db = b.eventDateYmd ?? "9999-12-31";
        const cmp = da.localeCompare(db);
        if (cmp !== 0) return cmp;
      } else if (reqSort === "waiting") {
        const diff = (b.pendingHours ?? -1) - (a.pendingHours ?? -1);
        if (diff !== 0) return diff;
      } else if (reqSort === "venue") {
        const cmp = a.venue.localeCompare(b.venue);
        if (cmp !== 0) return cmp;
      }
      return b.createdMs - a.createdMs;
    });
  }, [visible, reqSearch, reqHorizon, reqSort, todayYmd, plus7Ymd]);

  const viewOnly = useViewOnly();
  const [selectedReqIds, setSelectedReqIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [reqBulkConfirming, setReqBulkConfirming] = useState<
    null | "approve" | "decline"
  >(null);
  const [reqBulkDeclineReason, setReqBulkDeclineReason] = useState("");
  const [reqBulkBusy, setReqBulkBusy] = useState(false);
  const [reqBulkNote, setReqBulkNote] = useState<string | null>(null);
  const [focusedReqIdx, setFocusedReqIdx] = useState(0);

  useEscapeClose(reqBulkConfirming !== null, () => setReqBulkConfirming(null), {
    priority: LAYER_PRIORITY.MENU,
    saving: reqBulkBusy,
  });

  useEffect(() => {
    setFocusedReqIdx((cur) =>
      filteredRequests.length === 0
        ? 0
        : Math.min(cur, filteredRequests.length - 1),
    );
  }, [filteredRequests.length]);

  const toggleSelectedReq = useCallback((id: string) => {
    setReqBulkNote(null);
    setSelectedReqIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectedRequestRows = useMemo(
    () => filteredRequests.filter((r) => selectedReqIds.has(r.id)),
    [filteredRequests, selectedReqIds],
  );
  const allRequestsSelected =
    filteredRequests.length > 0 &&
    selectedRequestRows.length === filteredRequests.length;

  const approveOneRequest = useCallback(
    (row: PendingRequest) =>
      new Promise<boolean>((resolve) => {
        commitMutation<ApproveRequestMutationType>(environment, {
          mutation: ApproveRequestMutation,
          variables: { input: { id: row.id } },
          onCompleted: (res) => resolve(Boolean(res.approveRequest?.success)),
          onError: () => resolve(false),
        });
      }),
    [],
  );

  const declineOneRequest = useCallback(
    (row: PendingRequest, declineReason: string | null) =>
      new Promise<boolean>((resolve) => {
        commitMutation<DeclineRequestMutationType>(environment, {
          mutation: DeclineRequestMutation,
          variables: { input: { id: row.id, declineReason } },
          onCompleted: (res) => resolve(Boolean(res.declineRequest?.success)),
          onError: () => resolve(false),
        });
      }),
    [],
  );

  const runRequestBulk = async () => {
    setReqBulkBusy(true);
    setReqBulkConfirming(null);
    const { succeeded, failed } = await runBoundedConcurrentApprovals(
      selectedRequestRows,
      async (row) => {
        const ok = await approveOneRequest(row);
        if (ok) {
          handleDecided(row, "approved");
          setSelectedReqIds((prev) => {
            const next = new Set(prev);
            next.delete(row.id);
            return next;
          });
        }
        return ok;
      },
      4,
    );
    setReqBulkBusy(false);
    setReqBulkNote(
      failed.length > 0
        ? `${failed.length} request${failed.length === 1 ? "" : "s"} couldn't be approved and ${failed.length === 1 ? "is" : "are"} still selected (${succeeded.length} approved).`
        : null,
    );
  };

  const runRequestBulkDecline = async () => {
    const trimmed = reqBulkDeclineReason.trim() || null;
    setReqBulkBusy(true);
    setReqBulkConfirming(null);
    const { succeeded, failed } = await runBoundedConcurrentApprovals(
      selectedRequestRows,
      async (row) => {
        const ok = await declineOneRequest(row, trimmed);
        if (ok) {
          handleDecided(row, "declined", trimmed);
          setSelectedReqIds((prev) => {
            const next = new Set(prev);
            next.delete(row.id);
            return next;
          });
        }
        return ok;
      },
      4,
    );
    setReqBulkBusy(false);
    setReqBulkDeclineReason("");
    setReqBulkNote(
      failed.length > 0
        ? `${failed.length} request${failed.length === 1 ? "" : "s"} couldn't be declined and ${failed.length === 1 ? "is" : "are"} still selected (${succeeded.length} declined).`
        : null,
    );
  };

  const exportRequestsCsv = () => {
    const headers = [
      "Request ID",
      "Venue",
      "Market",
      "Event Date",
      "Time",
      "Type",
      "Requester",
      "Waiting Hours",
      "Products",
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const r of filteredRequests) {
      lines.push(
        [
          r.reqLabel,
          r.venue,
          r.where,
          r.eventDateYmd ?? r.date,
          r.timeLabel ?? "",
          r.typeLabel,
          r.requester,
          r.pendingHours ?? "",
          r.products.join("; "),
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
    downloadCsvFile(
      `spark-client-request-approvals-${todayYmd}.csv`,
      `\uFEFF${lines.join("\n")}\n`,
    );
  };

  const copyRequestsBrief = async () => {
    const lines = [
      `Request Approval Brief (${filteredRequests.length} pending · ${horizonCounts.next7d} in next 7d · ${horizonCounts.waiting72h} waiting 72h+)`,
      "",
      ...filteredRequests.slice(0, 25).map(
        (r) =>
          `• ${r.reqLabel} · ${r.venue}${r.where ? ` (${r.where})` : ""}${r.date ? ` · ${r.date}` : ""}${r.requester ? ` · ${r.requester}` : ""}`,
      ),
    ];
    if (filteredRequests.length > 25) {
      lines.push(`…and ${filteredRequests.length - 25} more.`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setReqBriefCopied(true);
      window.setTimeout(() => setReqBriefCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const flushPendingReqApprovals = useCallback(() => {
    const entries = [...pendingReqApprovalsRef.current.values()];
    pendingReqApprovalsRef.current.clear();
    undoReqOrderRef.current = [];
    for (const entry of entries) {
      entry.flush();
    }
  }, []);

  useEffect(() => {
    reqMountedRef.current = true;
    const onPageHide = () => flushPendingReqApprovals();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      reqMountedRef.current = false;
      window.removeEventListener("pagehide", onPageHide);
      flushPendingReqApprovals();
    };
  }, [flushPendingReqApprovals]);

  const undoLastPendingReqApproval = useCallback((): boolean => {
    while (undoReqOrderRef.current.length > 0) {
      const nextId = undoReqOrderRef.current.pop();
      if (nextId != null && useAlertStore.getState().undo(nextId)) {
        return true;
      }
    }
    return false;
  }, []);

  const approveRequestOptimistic = useCallback(
    (row: PendingRequest) => {
      if (pendingReqApprovalsRef.current.has(row.id)) return;
      onDecide();
      setDecidedIds((prev) => {
        const next = new Set(prev);
        next.add(row.id);
        return next;
      });
      setSelectedReqIds((prev) => {
        if (!prev.has(row.id)) return prev;
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setDecliningRowId((cur) => (cur === row.id ? null : cur));

      let settled = false;
      let flushing = false;
      let alertId = -1;

      const cleanupTracking = () => {
        pendingReqApprovalsRef.current.delete(row.id);
        if (alertId !== -1) {
          undoReqOrderRef.current = undoReqOrderRef.current.filter(
            (id) => id !== alertId,
          );
        }
      };

      const restoreRow = () => {
        if (!reqMountedRef.current) return;
        setDecidedIds((prev) => {
          if (!prev.has(row.id)) return prev;
          const next = new Set(prev);
          next.delete(row.id);
          return next;
        });
      };

      const commitNow = () => {
        if (settled) return;
        settled = true;
        cleanupTracking();
        void approveOneRequest(row).then((ok) => {
          if (ok) {
            handleDecided(row, "approved");
          } else {
            restoreRow();
            useAlertStore
              .getState()
              .showAlert(
                `Couldn't approve ${row.reqLabel}. Please try again.`,
                "error",
              );
          }
        });
      };

      alertId = useAlertStore.getState().showUndoable(
        `Approved ${row.reqLabel} (${row.venue}) — Undo (Z)`,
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

      undoReqOrderRef.current.push(alertId);
      pendingReqApprovalsRef.current.set(row.id, {
        alertId,
        flush: () => {
          if (settled) return;
          flushing = true;
          useAlertStore.getState().undo(alertId);
          commitNow();
        },
      });
    },
    [approveOneRequest, handleDecided, onDecide],
  );

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const overlayOpen =
        reqBulkConfirming !== null || reqBulkBusy || decliningRowId !== null;
      if (
        e.key === " " &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !overlayOpen &&
        filteredRequests.length > 0 &&
        !isTypingTarget(e.target) &&
        !isInteractiveSpaceTarget(e.target)
      ) {
        e.preventDefault();
        setSplitInspect((prev) => !prev);
        return;
      }
      const action = resolveApprovalListKey({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        isTypingTarget: isTypingTarget(e.target),
        hasRows: filteredRequests.length > 0,
        overlayOpen,
        hasPendingUndo: undoReqOrderRef.current.length > 0,
      });
      if (!action) return;
      if (action === "undo") {
        if (undoLastPendingReqApproval()) e.preventDefault();
        return;
      }
      if (viewOnly && !VIEW_ONLY_KEYS.has(action)) return;
      e.preventDefault();
      if (action === "next") {
        setFocusedReqIdx((cur) =>
          stepQuickPeekIndex(cur, filteredRequests.length, 1),
        );
      } else if (action === "prev") {
        setFocusedReqIdx((cur) =>
          stepQuickPeekIndex(cur, filteredRequests.length, -1),
        );
      } else {
        const active =
          filteredRequests[Math.min(focusedReqIdx, filteredRequests.length - 1)];
        if (!active) return;
        if (action === "toggle_select") {
          toggleSelectedReq(active.id);
        } else if (action === "open_peek") {
          setSplitInspect(true);
        } else if (action === "approve") {
          approveRequestOptimistic(active);
        } else if (action === "decline") {
          setDecliningRowId((cur) => (cur === active.id ? null : active.id));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    approveRequestOptimistic,
    decliningRowId,
    filteredRequests,
    focusedReqIdx,
    reqBulkBusy,
    reqBulkConfirming,
    toggleSelectedReq,
    undoLastPendingReqApproval,
    viewOnly,
  ]);

  if (visible.length === 0) {
    return (
      <SparkEmptyState
        done={!scope.active}
        illustration="inbox-zero"
        title={
          scope.active && scope.summaryLabel
            ? `No pending requests in ${scope.summaryLabel}`
            : "You're all caught up."
        }
        body={
          scope.active
            ? "Switch to All National to review requests outside your pinned territory."
            : viewOnly
              ? "No requests waiting for approval."
              : "No requests awaiting your approval."
        }
        action={
          scope.active ? (
            <button
              type="button"
              onClick={onResetToNational}
              className="spark-btn-ghost"
            >
              Switch to All National
            </button>
          ) : undefined
        }
      />
    );
  }

  const safeFocusedReqIdx =
    filteredRequests.length > 0
      ? Math.min(focusedReqIdx, filteredRequests.length - 1)
      : 0;
  const focusedRequest = filteredRequests[safeFocusedReqIdx] ?? null;
  const focusedRequestTriage: TriagePaneItem | null = focusedRequest
    ? {
        kind: "request",
        id: focusedRequest.id,
        uuid: focusedRequest.uuid,
        codeLabel: focusedRequest.reqLabel,
        title: focusedRequest.venue,
        venue: focusedRequest.venue !== "—" ? focusedRequest.venue : null,
        where: focusedRequest.where,
        address: focusedRequest.address,
        coordinates: focusedRequest.coordinates,
        dateLabel: focusedRequest.date || null,
        timeLabel: focusedRequest.timeLabel,
        typeLabel: focusedRequest.typeLabel,
        requester: focusedRequest.requester || null,
        products: focusedRequest.products,
      }
    : null;
  const focusedRequestPeekItem: QuickPeekItem | null = focusedRequest
    ? {
        uuid: focusedRequest.uuid,
        id: focusedRequest.id,
        reqLabel: focusedRequest.reqLabel,
        venue: focusedRequest.venue,
        address: focusedRequest.address,
        dateLabel: [focusedRequest.date, focusedRequest.timeLabel]
          .filter(Boolean)
          .join(" · "),
        statusLabel: "Pending approval",
        statusSlug: "pending",
        type: focusedRequest.typeLabel || "Demo",
        requester: focusedRequest.requester || "",
        skus: focusedRequest.products,
        fullHref: `/request/view/${focusedRequest.uuid}`,
        canApprove: true,
      }
    : null;

  return (
    <div className={queueGridClass(embedded)}>
      <div className="space-y-3 min-w-0">
      <div className="spark-card px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
        <LeafTabs
          size="sm"
          ariaLabel="Filter pending requests by urgency"
          value={reqHorizon}
          onChange={setReqHorizon}
          options={[
            { key: "all", label: `All (${visible.length})` },
            { key: "next7d", label: `Next 7d (${horizonCounts.next7d})` },
            { key: "waiting72h", label: `Waiting 72h+ (${horizonCounts.waiting72h})` },
          ]}
        />

        <div className="flex items-center gap-1.5 flex-wrap ml-auto">
          {visible.length > 1 ? (
            <input
              type="search"
              value={reqSearch}
              onChange={(e) => setReqSearch(e.target.value)}
              placeholder="Filter store, REQ-#, or requester…"
              aria-label="Filter pending requests"
              className="rounded-lg px-2.5 py-1 text-xs min-w-[180px] bg-[var(--spark-field-bg,var(--spark-bg))] border border-spark-border text-spark-text"
            />
          ) : null}
          <select
            aria-label="Sort pending requests"
            value={reqSort}
            onChange={(e) => setReqSort(e.target.value as ClientRequestSortKey)}
            className="rounded-lg px-2 py-1 text-xs cursor-pointer bg-[var(--spark-field-bg,var(--spark-bg))] border border-spark-border text-spark-text"
          >
            <option value="newest">Sort: Newest</option>
            <option value="soonest">Sort: Soonest event</option>
            <option value="waiting">Sort: Longest Waiting</option>
            <option value="venue">Sort: Venue A–Z</option>
          </select>
          <button
            type="button"
            onClick={() => void copyRequestsBrief()}
            className="px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer border border-spark-border text-spark-text bg-transparent"
          >
            {reqBriefCopied ? <Check size={12} /> : <Copy size={12} />}
            {reqBriefCopied ? "Brief copied" : "Copy Approval Brief"}
          </button>
          <button
            type="button"
            onClick={exportRequestsCsv}
            className="px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer border border-spark-border text-spark-text bg-transparent"
          >
            <Download size={12} />
            Export CSV
          </button>
        </div>
      </div>

      {reqBulkNote ? (
        <p
          role="alert"
          className="text-xs font-medium m-0 text-spark-orange"
        >
          {reqBulkNote}
        </p>
      ) : null}
      {filteredRequests.length === 0 ? (
        <div className="spark-card p-6 text-center text-sm text-spark-meta">
          No pending requests match &ldquo;{reqSearch}&rdquo;.{" "}
          <button
            type="button"
            onClick={() => setReqSearch("")}
            className="underline font-semibold text-spark-text bg-transparent border-0 cursor-pointer"
          >
            Clear filter
          </button>
        </div>
      ) : (
        <div className="spark-card overflow-hidden">
          <div className="spark-queue-header flex-wrap">
            <CanEdit>
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-spark-secondary">
              <input
                type="checkbox"
                checked={allRequestsSelected}
                onChange={() => {
                  setReqBulkNote(null);
                  setSelectedReqIds(
                    allRequestsSelected
                      ? new Set()
                      : new Set(filteredRequests.map((r) => r.id)),
                  );
                }}
                className="w-4 h-4 cursor-pointer accent-[var(--spark-lime)]"
              />
              Select all ({filteredRequests.length})
            </label>
            </CanEdit>
            <div className="ml-auto flex items-center gap-2">
              <span className="tab-num text-xs">
                {selectedRequestRows.length > 0
                  ? `${selectedRequestRows.length} of ${filteredRequests.length} selected`
                  : `${filteredRequests.length} pending`}
              </span>
              <button
                type="button"
                data-testid="client-approvals-split-inspect-toggle"
                onClick={() => setSplitInspect((v) => !v)}
                aria-pressed={splitInspect}
                aria-label="Split inspect pane"
                title="Toggle full docked request inspector side-by-side"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition"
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
            </div>
          </div>
          <ul className="divide-y divide-spark-border m-0 p-0 list-none">
            {filteredRequests.map((r, idx) => (
              <RequestApprovalRow
                key={r.id}
                row={r}
                selected={selectedReqIds.has(r.id)}
                focused={idx === safeFocusedReqIdx}
                declineOpen={decliningRowId === r.id}
                onToggleDecline={() =>
                  setDecliningRowId((cur) => (cur === r.id ? null : r.id))
                }
                onSelect={() => setFocusedReqIdx(idx)}
                onToggleSelected={toggleSelectedReq}
                onApproveOptimistic={approveRequestOptimistic}
                onDecided={handleDecided}
              />
            ))}
          </ul>
        </div>
      )}
      <ApprovalsKeyboardTriageFooter
        mode="requests"
        activeIndex={safeFocusedReqIdx}
        total={filteredRequests.length}
      />
      {selectedRequestRows.length > 0 ? (
        <div
          className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
          role="region"
          aria-label="Bulk actions for selected requests"
        >
          {reqBulkConfirming === "approve" ? (
            <div className="spark-floating-bulk-popover space-y-2.5">
              <p className="text-xs leading-snug m-0" style={{ color: "var(--spark-text-secondary)" }}>
                Approve{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {selectedRequestRows.length} request
                  {selectedRequestRows.length === 1 ? "" : "s"}
                </strong>
                ? Each moves into scheduling immediately.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReqBulkConfirming(null)}
                  disabled={reqBulkBusy}
                  className="spark-floating-bulk-secondary text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void runRequestBulk()}
                  disabled={reqBulkBusy}
                  className="spark-floating-bulk-primary text-xs cursor-pointer"
                >
                  <Check size={13} strokeWidth={2} aria-hidden />
                  <span>{reqBulkBusy ? "Approving…" : "Yes, approve"}</span>
                </button>
              </div>
            </div>
          ) : reqBulkConfirming === "decline" ? (
            <div className="spark-floating-bulk-popover space-y-2.5">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Quick bulk decline reasons">
                {REQUEST_DECLINE_QUICK_REASONS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setReqBulkDeclineReason(preset.text)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium cursor-pointer"
                    style={{
                      background:
                        reqBulkDeclineReason.trim() === preset.text
                          ? "rgba(239,90,42,0.14)"
                          : "var(--spark-surface-2)",
                      border:
                        reqBulkDeclineReason.trim() === preset.text
                          ? "1px solid var(--spark-orange)"
                          : "1px solid var(--spark-border)",
                      color: "var(--spark-text-secondary)",
                    }}
                  >
                    <kbd className="mono text-xs">{preset.key}</kbd>
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
              <input
                type="text"
                autoFocus={hasFinePointer()}
                value={reqBulkDeclineReason}
                onChange={(e) => setReqBulkDeclineReason(e.target.value)}
                placeholder="Shared decline note (optional)…"
                aria-label="Bulk decline reason"
                className="w-full rounded-lg px-2.5 py-1.5 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReqBulkConfirming(null);
                    setReqBulkDeclineReason("");
                  }}
                  disabled={reqBulkBusy}
                  className="spark-floating-bulk-secondary text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void runRequestBulkDecline()}
                  disabled={reqBulkBusy}
                  className="spark-floating-bulk-danger text-xs cursor-pointer"
                >
                  <span>
                    {reqBulkBusy
                      ? "Declining…"
                      : `Confirm decline (${selectedRequestRows.length})`}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
          <div className="spark-floating-bulk-pill">
            <span className="spark-floating-bulk-count tab-num">
              {selectedRequestRows.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setReqBulkConfirming(null);
                setSelectedReqIds(new Set());
              }}
              disabled={reqBulkBusy}
              aria-label="Clear selection"
              title="Clear selection"
              className="spark-floating-bulk-clear"
            >
              <X size={13} strokeWidth={2} aria-hidden />
            </button>
            <span className="spark-floating-bulk-divider" aria-hidden="true" />
            <button
              type="button"
              onClick={() =>
                setReqBulkConfirming((cur) => (cur === "decline" ? null : "decline"))
              }
              disabled={reqBulkBusy}
              className="spark-floating-bulk-danger"
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">Decline {selectedRequestRows.length}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setReqBulkConfirming((cur) => (cur === "approve" ? null : "approve"))
              }
              disabled={reqBulkBusy}
              className="spark-floating-bulk-primary"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">
                {reqBulkBusy ? "Working…" : `Approve ${selectedRequestRows.length}`}
              </span>
            </button>
          </div>
        </div>
      ) : null}
      </div>

      {splitInspect && focusedRequest && focusedRequestPeekItem ? (
        <Suspense fallback={null}>
          <LazyRequestQuickPeekSheet
            mode="docked"
            open
            onOpenChange={(next) => {
              if (!next) setSplitInspect(false);
            }}
            item={focusedRequestPeekItem}
            index={safeFocusedReqIdx}
            total={filteredRequests.length}
            approving={approvingPeekId === focusedRequest.id}
            onStep={(delta) =>
              setFocusedReqIdx((cur) =>
                stepQuickPeekIndex(cur, filteredRequests.length, delta),
              )
            }
            onOpenFull={(item) =>
              navigate(item.fullHref, {
                state: {
                  from: `${location.pathname}${location.search}`,
                  fromLabel: "Approvals",
                },
              })
            }
            onApprove={async () => {
              if (approvingPeekId) return;
              setApprovingPeekId(focusedRequest.id);
              const ok = await approveOneRequest(focusedRequest);
              setApprovingPeekId(null);
              if (ok) {
                handleDecided(focusedRequest, "approved");
              } else {
                setReqBulkNote("Couldn't approve that request — try again.");
              }
            }}
          />
        </Suspense>
      ) : (
        <ApprovalStoreTriagePane
          item={focusedRequestTriage}
          index={safeFocusedReqIdx}
          total={filteredRequests.length}
          onStep={(delta) =>
            setFocusedReqIdx((cur) =>
              stepQuickPeekIndex(cur, filteredRequests.length, delta),
            )
          }
          onQuickPeek={() => setSplitInspect(true)}
        />
      )}
    </div>
  );
};

/* ─────────────────── page ─────────────────── */

/**
 * Layout-less body. Mirrors the AccountMapBody / ApprovalsBody pattern
 * so this view can be embedded elsewhere (e.g. a dashboard tab) without
 * nesting `<Layout>` twice. The default export wraps it in `<Layout>`
 * for the standalone `/my-approvals` route.
 */
const SidebarCountsSync: React.FC<{
  onSeedRequests: (requests: number) => void;
}> = ({ onSeedRequests }) => {
  const counts = useSidebarCounts();
  useEffect(() => {
    onSeedRequests(counts.approvals);
  }, [counts.approvals, onSeedRequests]);
  return null;
};

const ApprovalsQueueSkeleton: React.FC<{ embedded: boolean }> = ({ embedded }) => (
  <div
    data-testid="client-approvals-split-skeleton"
    aria-busy="true"
    aria-label="Loading your approvals"
    className={queueGridClass(embedded)}
  >
    <div className="min-w-0 space-y-3">
      <div className="spark-card px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="skeleton-block h-3.5 w-[190px]" />
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-[26px] w-[120px]" />
          <div className="skeleton-block h-[26px] w-[84px]" />
        </div>
      </div>
      {Array.from({ length: 4 }, (_, idx) => (
        <div key={idx} className="spark-card p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="skeleton-block shrink-0 w-12 h-12 rounded-md" />
            <div className="space-y-2 min-w-0 flex-1">
              <div className="skeleton-block h-[15px] w-[56%]" />
              <div className="skeleton-block h-3 w-[38%]" />
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="skeleton-block h-8 w-[78px] rounded-md" />
            <div className="skeleton-block h-8 w-[74px] rounded-md" />
          </div>
        </div>
      ))}
    </div>
    <div className="spark-card p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-spark-border">
        <div className="space-y-1.5 flex-1">
          <div className="skeleton-block h-[11px] w-[110px]" />
          <div className="skeleton-block h-[18px] w-[68%]" />
        </div>
        <div className="skeleton-block h-7 w-[72px] rounded-lg" />
      </div>
      <div className="skeleton-block w-full aspect-[16/10] rounded-xl" />
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="spark-card p-3 space-y-1.5">
            <div className="skeleton-block h-2.5 w-[55%]" />
            <div className="skeleton-block h-5 w-[70%]" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <div className="skeleton-block h-3.5 w-[84%]" />
        <div className="skeleton-block h-3.5 w-[66%]" />
      </div>
    </div>
  </div>
);

/**
 * Single composite GraphQL hydrator for Client Approvals (`/my-approvals` and
 * Client Home's embedded Approvals drawer) so `RecapListKindsQuery`,
 * `RecapsListQuery`, and `CustomRecapsListQuery` settle in 1 HTTP POST.
 */
const ClientApprovalsOverviewHydrator: React.FC<{
  scope: ActiveTerritoryScope;
  onRecapsCountSeed?: (count: number) => void;
  children: ReactNode;
}> = ({ scope, onRecapsCountSeed, children }) => {
  const { tenantId } = useAuthStore();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const variables = useMemo(() => {
    const listFilters = tenantId
      ? {
          tenantId,
          approved: true,
          hasClientFeedback: false,
          ...territoryArgs,
        }
      : null;
    return {
      tenantId: tenantId ?? null,
      first: APPROVALS_FIRST,
      recapFilters: listFilters,
      customRecapFilters: listFilters,
    } as ClientApprovalsOverviewQueryType["variables"];
  }, [tenantId, territoryArgs]);

  const overview = useLazyLoadQuery<ClientApprovalsOverviewQueryType>(
    ClientApprovalsOverviewQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );

  const clientSignoffRecapsCount = useMemo(() => {
    const hasLegacy = Boolean(overview.recapListKinds?.hasLegacy);
    const hasCustom = Boolean(overview.recapListKinds?.hasCustom);
    const includeLegacy = hasLegacy || (!hasLegacy && !hasCustom);
    const includeCustom = hasCustom || (!hasLegacy && !hasCustom);
    const seen = new Set<string>();
    if (includeLegacy) {
      for (const edge of overview.recaps?.edges ?? []) {
        const id = edge?.node?.id;
        if (id != null) seen.add(`legacy:${String(id)}`);
      }
    }
    if (includeCustom) {
      for (const edge of overview.customRecaps?.edges ?? []) {
        const id = edge?.node?.id;
        if (id != null) seen.add(`custom:${String(id)}`);
      }
    }
    return seen.size;
  }, [overview]);

  useEffect(() => {
    onRecapsCountSeed?.(clientSignoffRecapsCount);
  }, [clientSignoffRecapsCount, onRecapsCountSeed]);

  return <>{children}</>;
};

export const ClientApprovalsBody: React.FC<{ embedded?: boolean }> = ({
  embedded = false,
}) => {
  const { tenantId } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const scope = useActiveTerritoryScope();
  const scopeKey = `${tenantId ?? ""}|${scope.mode}|${scope.states.join(",")}|${scope.chains.join(",")}`;
  const rawTabParam = (searchParams.get("tab") ?? "").toLowerCase();
  const urlTab: "requests" | "recaps" | null =
    rawTabParam === "requests" || rawTabParam === "recaps" ? rawTabParam : null;
  const [tab, setTab] = useState<"requests" | "recaps">(urlTab ?? "requests");
  const [userPickedTab, setUserPickedTab] = useState(urlTab !== null);

  useEffect(() => {
    if (urlTab && urlTab !== tab) {
      setTab(urlTab);
      setUserPickedTab(true);
    }
  }, [urlTab, tab]);

  // Deciding something counts as picking the tab. Leaving it would send a
  // waiting approval at once, with no time left to undo it.
  const keepTab = useCallback(() => setUserPickedTab(true), []);

  const updateTab = useCallback(
    (next: "requests" | "recaps", userInitiated: boolean) => {
      if (userInitiated) setUserPickedTab(true);
      setTab(next);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          updated.set("tab", next);
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const [requestsCountState, setRequestsCountState] = useState<{
    key: string;
    count: number;
  } | null>(null);
  const [recapsCountState, setRecapsCountState] = useState<{
    key: string;
    count: number;
  } | null>(null);
  const requestsCount =
    requestsCountState?.key === scopeKey ? requestsCountState.count : null;
  const recapsCount =
    recapsCountState?.key === scopeKey ? recapsCountState.count : null;

  const setRequestsCount = useCallback(
    (count: number) => setRequestsCountState({ key: scopeKey, count }),
    [scopeKey],
  );
  const setRecapsCount = useCallback(
    (count: number) => setRecapsCountState({ key: scopeKey, count }),
    [scopeKey],
  );
  const handleSeedRequestsCount = useCallback(
    (reqN: number) => {
      setRequestsCountState((cur) =>
        cur && cur.key === scopeKey ? cur : { key: scopeKey, count: reqN },
      );
    },
    [scopeKey],
  );
  const handleSeedRecapsCount = useCallback(
    (recN: number) => {
      setRecapsCountState((cur) =>
        cur && cur.key === scopeKey ? cur : { key: scopeKey, count: recN },
      );
    },
    [scopeKey],
  );

  useEffect(() => {
    if (
      !userPickedTab &&
      tab === "requests" &&
      requestsCount === 0 &&
      recapsCount !== null &&
      recapsCount > 0
    ) {
      setTab("recaps");
    }
  }, [userPickedTab, tab, requestsCount, recapsCount]);

  const setMode = useTerritoryStore((s) => s.setMode);
  const resetToNational = useCallback(() => setMode("national"), [setMode]);
  const viewOnly = useViewOnly();
  const subtitle =
    tab === "requests"
      ? viewOnly
        ? "New activation requests waiting on the brand."
        : "New activation requests submitted for your brand. Approve to move into scheduling, or decline with a note."
      : viewOnly
        ? "Event recaps waiting on the brand's sign-off."
        : "Event recaps waiting on your sign-off.";

  const stageTabOptions = useMemo(
    () =>
      [
        {
          key: "requests" as const,
          label: (
            <span className="inline-flex items-center gap-1.5">
              <span>Requests</span>
              {requestsCount !== null ? (
                <span aria-hidden="true" className="tabular-nums text-xs opacity-80">
                  ({requestsCount})
                </span>
              ) : null}
            </span>
          ),
        },
        {
          key: "recaps" as const,
          label: (
            <span className="inline-flex items-center gap-1.5">
              <span>Recaps</span>
              {recapsCount !== null ? (
                <span aria-hidden="true" className="tabular-nums text-xs opacity-80">
                  ({recapsCount})
                </span>
              ) : null}
            </span>
          ),
        },
      ] as const,
    [requestsCount, recapsCount],
  );

  const tabChildren = (
    <Suspense fallback={<ApprovalsQueueSkeleton embedded={embedded} />}>
      {tab === "requests" ? (
        <ClientRequestApprovalsInner
          scope={scope}
          onResetToNational={resetToNational}
          onCountChange={setRequestsCount}
          onDecide={keepTab}
          embedded={embedded}
        />
      ) : (
        <ClientApprovalsInner
          scope={scope}
          onResetToNational={resetToNational}
          onCountChange={setRecapsCount}
          embedded={embedded}
        />
      )}
    </Suspense>
  );

  return (
    <div className="space-y-6 w-full">
      <Suspense fallback={null}>
        <SidebarCountsSync onSeedRequests={handleSeedRequestsCount} />
      </Suspense>
      {embedded ? (
        <p className="text-xs m-0 text-spark-secondary">
          {subtitle}
        </p>
      ) : (
        <SparkPageHeader
          title={viewOnly ? "Awaiting approval" : "Awaiting your approval"}
          support={subtitle}
        />
      )}
      <ViewOnlyNote />

      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={resetToNational}
      />

      {/* Stage toggle with live tab counts. */}
      <div className="flex items-center">
        <LeafTabs
          ariaLabel="Approval sections"
          value={tab}
          onChange={(next) => updateTab(next, true)}
          options={stageTabOptions}
        />
      </div>

      <ErrorBoundary
        key={scopeKey}
        fallback={tabChildren}
      >
        <Suspense fallback={<ApprovalsQueueSkeleton embedded={embedded} />}>
          <ClientApprovalsOverviewHydrator
            scope={scope}
            onRecapsCountSeed={handleSeedRecapsCount}
          >
            {tabChildren}
          </ClientApprovalsOverviewHydrator>
        </Suspense>
      </ErrorBoundary>
    </div>
  );
};

export default function SparkClientApprovals() {
  return (
    <Layout>
      <ClientApprovalsBody />
    </Layout>
  );
}

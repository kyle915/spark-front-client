import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  ArrowUpRight,
  Calendar,
  Check,
  Clock,
  Mail,
  MoreHorizontal,
  RotateCcw,
} from "lucide-react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import PreviewDataBadge from "@/shared/PreviewDataBadge";
import { isPreviewRecord } from "@/field/torch";
import ErrorBoundary from "@/components/ErrorBoundary";
import { parseLocaleNumber } from "@/utils";
import { ClientSignalCountsQuery } from "@/api/queries/ClientSignalCountsQuery";
import type { ClientSignalCountsQuery as ClientSignalCountsQueryType } from "@api/queries/__generated__/ClientSignalCountsQuery.graphql";
import { TenantStoreInsightsQuery } from "@/api/queries/TenantStoreInsightsQuery";
import type { TenantStoreInsightsQuery as TenantStoreInsightsQueryType } from "@api/queries/__generated__/TenantStoreInsightsQuery.graphql";
import { PilotMutationsCreateStoreActionMutation } from "@/api/mutations/PilotMutationsCreateStoreActionMutation";
import type { PilotMutationsCreateStoreActionMutation as CreateActionMutationType } from "@/api/mutations/__generated__/PilotMutationsCreateStoreActionMutation.graphql";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import {
  groupRecommendations,
  insightLabel,
  visibleInsights,
} from "@/lib/storeInsights";
import {
  storeActionLabel,
  type StoreActionTypeKind,
} from "@/pilot/pilotHelpers";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  buildRmmActionMailto,
  buildSingleDoorWaveHref,
  countActiveTriaged,
  isActionTriaged,
  markActionDone,
  readActionTriageState,
  restoreAction,
  snoozeAction,
  type ActionTriageEntry,
  type ActionTriageMap,
} from "./recommendedActionsTriage";

const ShelfOosRadarCard = lazy(
  () => import("@/components/reports/ShelfOosRadarCard"),
);
const FieldReorderLeadsCard = lazy(() => import("./FieldReorderLeadsCard"));
const SharedDeckEngagementStrip = lazy(
  () => import("./SharedDeckEngagementStrip"),
);

export type RecommendedActionTabKey =
  | "all"
  | "rebook"
  | "oos"
  | "reorder"
  | "decks";

export interface ClientRecommendedActionsWorkbenchProps {
  tenantId: string;
  brandName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  initialTab?: RecommendedActionTabKey;
}

type InsightsPayload = NonNullable<
  TenantStoreInsightsQueryType["response"]["tenantStoreInsights"]
>;
type RecommendationItem = InsightsPayload["recommendations"][number];
type AlertItem = InsightsPayload["alerts"][number];

type SignalCountsState = {
  oos: number | null;
  leads: number | null;
  decks: number | null;
};

type InsightsState = {
  loaded: boolean;
  recommendations: readonly RecommendationItem[];
  alerts: readonly AlertItem[];
};

const WEEKLY_CATEGORY_CODES = new Set([
  "msrp_price_drift",
  "market_stock_runway",
  "store_fatigue_rebook",
  "sku_retailer_mismatch",
  "rebate_budget_cap",
]);

const NON_STORE_SCOPE_PREFIXES = ["market:", "sku:", "rebate:", "cadence:"];
const VALID_SCOPE_STORE_KEY_RE = /^[se]\d{1,18}$/;

function isNonStoreInsight(scopeKey: string | null | undefined): boolean {
  const s = (scopeKey ?? "").trim().toLowerCase();
  return NON_STORE_SCOPE_PREFIXES.some((p) => s.startsWith(p));
}

function defaultLast30Start(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolvePrimaryStoreKey(item: RecommendationItem): string | null {
  const eligibleKey = (item.eligibleStores?.[0]?.storeKey ?? "").trim();
  if (eligibleKey) return eligibleKey;
  const scope = (item.scopeKey ?? "").trim();
  return VALID_SCOPE_STORE_KEY_RE.test(scope) ? scope : null;
}

const WorkbenchLoadingSkeleton: React.FC<{ label?: string }> = ({
  label = "Loading recommended next actions",
}) => (
  <div
    data-testid="workbench-loading-skeleton"
    aria-busy="true"
    aria-label={label}
    className="divide-y divide-spark-hairline"
  >
    {[0, 1, 2].map((idx) => (
      <div
        key={idx}
        className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="space-y-1.5 flex-1 min-w-[200px]">
          <div className="skeleton-block h-3.5 w-36 rounded" />
          <div className="skeleton-block h-3.5 w-3/4 rounded" />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="skeleton-block h-7 w-16 rounded-[8px]" />
          <div className="skeleton-block h-7 w-16 rounded-[8px]" />
        </div>
      </div>
    ))}
  </div>
);

const ProbeSettledFallback: React.FC<{ onSettled: () => void }> = ({
  onSettled,
}) => {
  useEffect(() => {
    onSettled();
  }, [onSettled]);
  return null;
};

const ClientSignalCountsProbe: React.FC<{
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  onCounts: (next: { oos: number; leads: number; decks: number }) => void;
}> = ({ tenantId, startDate, endDate, onCounts }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const effectiveStart = useMemo(
    () => startDate ?? defaultLast30Start(),
    [startDate],
  );
  const data = useLazyLoadQuery<ClientSignalCountsQueryType>(
    ClientSignalCountsQuery,
    {
      tenantId,
      startDate: effectiveStart,
      endDate: endDate ?? null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const counts = data.clientSignalCounts;
  const oos = counts?.oosCount ?? 0;
  const leads = counts?.leadsCount ?? 0;
  const decks = counts?.deckActivityCount ?? 0;

  useEffect(() => {
    onCounts({ oos, leads, decks });
  }, [oos, leads, decks, onCounts]);

  return null;
};

const StoreInsightsProbe: React.FC<{
  tenantId: string;
  fetchKey: number;
  onLoaded: (next: {
    recommendations: readonly RecommendationItem[];
    alerts: readonly AlertItem[];
  }) => void;
}> = ({ tenantId, fetchKey, onLoaded }) => {
  const data = useLazyLoadQuery<TenantStoreInsightsQueryType>(
    TenantStoreInsightsQuery,
    { tenantId },
    {
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const insights = data.tenantStoreInsights;

  useEffect(() => {
    const recommendations = insights
      ? visibleInsights(insights.recommendations, true)
      : [];
    const alerts = insights ? visibleInsights(insights.alerts, true) : [];
    onLoaded({ recommendations, alerts });
  }, [insights, onLoaded]);

  return null;
};

const InsightCategoryBadge: React.FC<{ code: string }> = ({ code }) => {
  if (!WEEKLY_CATEGORY_CODES.has(code)) return null;
  const isWarning =
    code === "msrp_price_drift" ||
    code === "market_stock_runway" ||
    code === "rebate_budget_cap";
  return (
    <span
      className={
        isWarning
          ? "inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold mr-1.5 mb-1 bg-[rgba(239,90,42,0.12)] text-[var(--spark-flag-ink,#a8340f)] border border-[rgba(239,90,42,0.28)]"
          : "inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold mr-1.5 mb-1 bg-spark-surface-2 text-spark-secondary border border-spark-border"
      }
    >
      {insightLabel(code)}
    </span>
  );
};

const SubjectStoreChip: React.FC<{
  subject: string | null | undefined;
  kind: string | null | undefined;
  scopeKey?: string | null;
}> = ({ subject, kind, scopeKey }) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const trimmed = (subject ?? "").trim();
  const isStoreSubject =
    Boolean(trimmed) &&
    !isNonStoreInsight(scopeKey) &&
    (kind === "store" || !kind || kind === "venue");
  if (!isStoreSubject) return null;
  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() =>
          openStoreSheet({
            storeName: trimmed,
            fallbackTitle: trimmed,
          })
        }
        className="chip chip-muted chip-sm cursor-pointer hover:underline inline-flex items-center gap-1"
        title={`Open store profile for ${trimmed}`}
      >
        {trimmed}
        <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
};

const WorkbenchActionDrawer: React.FC<{
  item: RecommendationItem;
  initialAction: StoreActionTypeKind;
  onClose: () => void;
  onSaved: () => void;
}> = ({ item, initialAction, onClose, onSaved }) => {
  const [actionType, setActionType] =
    useState<StoreActionTypeKind>(initialAction);
  const [selectedStoreKey, setSelectedStoreKey] = useState(
    item.eligibleStores?.[0]?.storeKey ?? "",
  );
  const [targetDate, setTargetDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [nextReviewDate, setNextReviewDate] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [idempotencyKey] = useState(
    () => `${item.id}:${initialAction}:${Date.now()}`,
  );

  const [commitCreate, inFlight] = useMutation<CreateActionMutationType>(
    PilotMutationsCreateStoreActionMutation,
  );

  const needsStoreChoice = (item.eligibleStores?.length ?? 0) > 1;
  const chosenStoreLabel =
    (item.eligibleStores ?? []).find((st) => st.storeKey === selectedStoreKey)
      ?.storeLabel || item.subject;
  const parsedBudget = parseLocaleNumber(budgetAmount);
  const rebookRequestHref = (() => {
    const params = new URLSearchParams();
    if (chosenStoreLabel?.trim()) params.set("venue", chosenStoreLabel.trim());
    if (targetDate) params.set("date", targetDate);
    const noteParts = [
      notes.trim() || item.text.trim(),
      targetDate ? `Target date: ${targetDate}` : "",
      budgetAmount.trim()
        ? `Approved budget: $${parsedBudget !== null ? parsedBudget : budgetAmount.trim()}`
        : "",
    ].filter(Boolean);
    if (noteParts.length > 0) {
      params.set("notes", noteParts.join(" · ").slice(0, 600));
    }
    return `/requests/create?${params.toString()}`;
  })();

  const fieldCls =
    "w-full px-3 py-2 rounded-xl border border-spark-border bg-[var(--spark-field-bg,var(--spark-surface))] text-spark-text";

  return (
    <form
      className="mt-3 p-4 rounded-xl space-y-3 text-xs border border-spark-border bg-spark-surface-2"
      onSubmit={(e) => {
        e.preventDefault();
        setErrorMsg(null);
        const budgetTrimmed = budgetAmount.trim();
        const normalizedBudget = budgetTrimmed ? parseLocaleNumber(budgetTrimmed) : null;
        if (budgetTrimmed && (normalizedBudget === null || normalizedBudget < 0)) {
          setErrorMsg("Enter a valid demo budget amount.");
          return;
        }
        commitCreate({
          variables: {
            findingId: String(item.id),
            actionType,
            selectedStoreKey: selectedStoreKey || null,
            idempotencyKey,
            providerUuid: null,
            ownerUserId: null,
            targetDate: targetDate || null,
            dueDate: dueDate || null,
            budgetAmount:
              normalizedBudget !== null ? normalizedBudget.toFixed(2) : null,
            holdReason: holdReason.trim(),
            nextReviewDate: nextReviewDate || null,
            notes: notes.trim(),
          },
          onCompleted: (r) => {
            if (r.createStoreInsightAction.ok) {
              onSaved();
            } else {
              setErrorMsg(
                r.createStoreInsightAction.error ?? "Unable to record action.",
              );
            }
          },
          onError: (err) => {
            setErrorMsg(err.message);
          },
        });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full p-0.5 border border-spark-border bg-spark-surface">
          {(["rebook", "hold", "restock"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActionType(t)}
              className={
                actionType === t
                  ? "px-3 py-1 rounded-full font-semibold transition cursor-pointer bg-spark-lime text-[var(--spark-on-accent)] border border-spark-lime"
                  : "px-3 py-1 rounded-full font-semibold transition cursor-pointer text-spark-meta bg-transparent border border-transparent hover:text-spark-text"
              }
            >
              {storeActionLabel(t)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2 py-1 rounded-lg font-medium text-spark-meta hover:text-spark-text cursor-pointer bg-transparent border-0"
        >
          Cancel
        </button>
      </div>

      {errorMsg ? (
        <div className="p-2.5 rounded-xl font-medium bg-[rgba(239,90,42,0.12)] text-[var(--spark-flag-ink,#ef5a2a)] border border-[rgba(239,90,42,0.28)]">
          {errorMsg}
        </div>
      ) : null}

      {needsStoreChoice ? (
        <label className="block space-y-1">
          <span className="text-spark-meta">
            Chain-level finding — choose target store in your workspace *
          </span>
          <select
            required
            value={selectedStoreKey}
            onChange={(e) => setSelectedStoreKey(e.target.value)}
            className={fieldCls}
          >
            <option value="">Select eligible store…</option>
            {(item.eligibleStores ?? []).map((st) => (
              <option key={st.storeKey} value={st.storeKey}>
                {st.storeLabel}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {actionType === "rebook" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-spark-meta">Target Return Date</span>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className={fieldCls}
            />
          </label>
          <label className="space-y-1">
            <span className="text-spark-meta">Approved Demo Budget ($)</span>
            <input
              type="text"
              inputMode="decimal"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              placeholder="250.00"
              className={`${fieldCls} mono`}
            />
          </label>
        </div>
      ) : null}

      {actionType === "hold" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-spark-meta">Hold Reason *</span>
            <input
              required
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              placeholder="Out of stock / low velocity"
              className={fieldCls}
            />
          </label>
          <label className="space-y-1">
            <span className="text-spark-meta">Next Review Date</span>
            <input
              type="date"
              value={nextReviewDate}
              onChange={(e) => setNextReviewDate(e.target.value)}
              className={fieldCls}
            />
          </label>
        </div>
      ) : null}

      {actionType === "restock" ? (
        <label className="block space-y-1">
          <span className="text-spark-meta">
            Follow-Up / Store Check Due Date
          </span>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className={fieldCls}
          />
        </label>
      ) : null}

      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Instructions or buyer context…"
        className={fieldCls}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={inFlight}
          className="px-4 py-2 rounded-xl font-bold transition active:scale-[0.99] cursor-pointer bg-spark-lime text-[var(--spark-on-accent)] border border-spark-lime disabled:opacity-60"
        >
          {inFlight
            ? "Saving decision…"
            : `Confirm ${storeActionLabel(actionType)}`}
        </button>
        {actionType === "rebook" ? (
          <Link
            to={rebookRequestHref}
            data-testid="rebook-schedule-request-link"
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl font-semibold transition hover:opacity-85 no-underline border border-spark-border bg-spark-surface text-spark-text"
          >
            Schedule demo request →
          </Link>
        ) : null}
      </div>
    </form>
  );
};

const WorkbenchRecommendationRow: React.FC<{
  item: RecommendationItem;
  brandName?: string | null;
  first: boolean;
  triageEntry?: ActionTriageEntry;
  triaged: boolean;
  onActionSaved: () => void;
  onMarkDone: (actionId: string) => void;
  onSnooze: (actionId: string) => void;
  onRestore: (actionId: string) => void;
}> = ({
  item,
  brandName,
  first,
  triageEntry,
  triaged,
  onActionSaved,
  onMarkDone,
  onSnooze,
  onRestore,
}) => {
  const [openAction, setOpenAction] = useState<StoreActionTypeKind | null>(
    null,
  );
  const nonStore = isNonStoreInsight(item.scopeKey);
  const primaryStoreKey = resolvePrimaryStoreKey(item);
  const primaryStoreLabel =
    item.eligibleStores?.[0]?.storeLabel?.trim() || item.subject;
  const waveHref = buildSingleDoorWaveHref(primaryStoreKey, primaryStoreLabel);
  const newRequestParams = new URLSearchParams();
  if (!nonStore && primaryStoreLabel) {
    newRequestParams.set("venue", primaryStoreLabel);
  }
  const requestNotes = [insightLabel(item.code), item.text]
    .filter(Boolean)
    .join(" — ")
    .slice(0, 400);
  if (requestNotes) {
    newRequestParams.set("notes", requestNotes);
  }
  const newRequestHref = `/requests/create?${newRequestParams.toString()}`;
  const mailtoHref = buildRmmActionMailto({
    brandName,
    storeLabel: nonStore ? null : primaryStoreLabel,
    categoryLabel: insightLabel(item.code),
    summary: item.text,
  });
  const retailerBanner = extractRetailerBannerName(item.subject);

  return (
    <li
      className={`py-3.5 first:pt-0 last:pb-0 ${first ? "" : "border-t border-spark-hairline"} ${triaged ? "opacity-75" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-1">
        <InsightCategoryBadge code={item.code} />
        <SubjectStoreChip
          subject={item.subject}
          kind={item.kind}
          scopeKey={item.scopeKey}
        />
        {isPreviewRecord(item.text) || isPreviewRecord(item.scopeKey) ? (
          <PreviewDataBadge className="mb-1" />
        ) : null}
        {triaged && triageEntry ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mb-1 bg-spark-surface-2 text-spark-meta border border-spark-border">
            {triageEntry.status === "done" ? "Done" : "Snoozed"}
          </span>
        ) : null}
      </div>

      <p className="text-sm leading-relaxed text-spark-text m-0">{item.text}</p>

      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-spark-meta">
        {item.visitCount != null ? (
          <span className="mono tab-num">{item.visitCount} visits</span>
        ) : null}
        {item.comparisonPeriod ? <span>· {item.comparisonPeriod}</span> : null}
        {item.supportedCost && Number(item.supportedCost) > 0 ? (
          <span className="mono tab-num">
            · Supported cost ${item.supportedCost}
          </span>
        ) : null}
        {item.adjustedPosUnits != null ? (
          <span className="mono tab-num">
            · Adjusted POS {item.adjustedPosUnits}u
          </span>
        ) : null}
      </div>

      {!item.isDraft ? (
        <div className="flex flex-wrap items-center gap-2 mt-2.5">
          {!nonStore && item.currentActionType ? (
            <Link
              to="/buyer-report"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold no-underline bg-[var(--spark-ok-bg)] text-[var(--spark-ok-ink)] border border-[var(--spark-ok-border)]"
            >
              {storeActionLabel(item.currentActionType as StoreActionTypeKind)}{" "}
              · {item.currentActionStatus}
            </Link>
          ) : (
            <>
              <Link
                to={newRequestHref}
                data-testid="action-row-new-request-link"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-[8px] text-xs font-semibold transition active:scale-[0.98] no-underline bg-spark-lime text-[var(--spark-on-accent)] border border-spark-lime"
              >
                <span>Open in New Request →</span>
              </Link>
              {!nonStore ? (
                <>
                  <button
                    type="button"
                    onClick={() => setOpenAction("rebook")}
                    className="px-2.5 py-1 rounded-[8px] text-xs font-semibold transition hover:bg-spark-surface-2 active:scale-[0.98] cursor-pointer bg-spark-surface text-spark-text border border-spark-border"
                  >
                    Rebook
                  </button>
                  <Link
                    to={waveHref}
                    data-testid="action-row-wave-link"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-xs font-semibold transition hover:bg-spark-surface-2 active:scale-[0.98] no-underline bg-spark-surface text-spark-text border border-spark-border"
                  >
                    <Calendar
                      size={12}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>+ Wave</span>
                  </Link>
                </>
              ) : null}

              {triaged ? (
                <button
                  type="button"
                  data-testid="action-row-restore-btn"
                  onClick={() => onRestore(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer bg-transparent text-spark-secondary border border-spark-hairline"
                >
                  <RotateCcw size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Restore</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="action-row-done-btn"
                  onClick={() => onMarkDone(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer bg-transparent text-spark-secondary border border-spark-hairline"
                >
                  <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Done</span>
                </button>
              )}

              <ActionRowOverflowMenu
                triaged={triaged}
                nonStore={nonStore}
                mailtoHref={mailtoHref}
                retailerBanner={retailerBanner}
                periodStart={item.periodStart}
                periodEnd={item.periodEnd}
                onSnooze={() => onSnooze(item.id)}
                onOpenAction={(action) => setOpenAction(action)}
              />
            </>
          )}
        </div>
      ) : null}

      {openAction && !item.isDraft ? (
        <WorkbenchActionDrawer
          item={item}
          initialAction={openAction}
          onClose={() => setOpenAction(null)}
          onSaved={() => {
            setOpenAction(null);
            onActionSaved();
          }}
        />
      ) : null}
    </li>
  );
};

type OverflowMenuPos = {
  top: number;
  left: number;
  openUp: boolean;
};

const OVERFLOW_MENU_WIDTH = 184;
const OVERFLOW_MENU_PAD = 12;
const OVERFLOW_MENU_EST_HEIGHT = 204;

function computeOverflowMenuPos(trigger: HTMLElement): OverflowMenuPos | null {
  if (typeof window === "undefined") return null;
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const clampedLeft = Math.max(
    OVERFLOW_MENU_PAD,
    Math.min(
      vw - OVERFLOW_MENU_PAD - OVERFLOW_MENU_WIDTH,
      rect.right - OVERFLOW_MENU_WIDTH,
    ),
  );
  const spaceBelow = vh - rect.bottom;
  const openUp = spaceBelow < OVERFLOW_MENU_EST_HEIGHT && rect.top > spaceBelow;
  const top = openUp ? rect.top - 6 : rect.bottom + 6;
  return { top, left: clampedLeft, openUp };
}

const ActionRowOverflowMenu: React.FC<{
  triaged: boolean;
  nonStore: boolean;
  mailtoHref: string;
  retailerBanner: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  onSnooze: () => void;
  onOpenAction: (action: "hold" | "restock") => void;
}> = ({
  triaged,
  nonStore,
  mailtoHref,
  retailerBanner,
  periodStart,
  periodEnd,
  onSnooze,
  onOpenAction,
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<OverflowMenuPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const syncPos = useCallback(() => {
    if (!triggerRef.current) return;
    setPos(computeOverflowMenuPos(triggerRef.current));
  }, []);

  const closeMenu = useCallback(() => setOpen(false), []);

  useDismissableLayer(open, closeMenu, menuRef, {
    priority: LAYER_PRIORITY.MENU,
    ignoreRefs: [triggerRef],
  });

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    syncPos();
    const onReflow = () => syncPos();
    window.addEventListener("scroll", onReflow, true);
    window.addEventListener("resize", onReflow);
    return () => {
      window.removeEventListener("scroll", onReflow, true);
      window.removeEventListener("resize", onReflow);
    };
  }, [open, syncPos]);

  const menuPanel = open ? (
    <div
      ref={menuRef}
      role="menu"
      aria-label="More store actions"
      className="spark-popover min-w-[184px] rounded-xl p-1 flex flex-col gap-0.5 bg-spark-surface border border-spark-border shadow-[var(--spark-elev-2)]"
      style={
        pos
          ? {
              position: "fixed",
              top: pos.top,
              left: pos.left,
              transform: pos.openUp ? "translateY(-100%)" : undefined,
              zIndex: 90,
            }
          : {
              position: "fixed",
              top: -9999,
              left: -9999,
              zIndex: 90,
            }
      }
    >
      {!triaged ? (
        <button
          type="button"
          role="menuitem"
          data-testid="action-row-snooze-btn"
          onClick={() => {
            closeMenu();
            onSnooze();
          }}
          className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-spark-surface-2 text-spark-text bg-transparent border-0"
        >
          <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
          <span>Snooze 7d</span>
        </button>
      ) : null}
      <a
        href={mailtoHref}
        role="menuitem"
        data-testid="action-row-rmm-email-link"
        onClick={closeMenu}
        className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 no-underline transition-colors hover:bg-spark-surface-2 text-spark-text"
      >
        <Mail size={12} strokeWidth={1.75} aria-hidden="true" />
        <span>Draft RMM email</span>
      </a>
      {!nonStore ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu();
              onOpenAction("hold");
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-spark-surface-2 text-spark-text bg-transparent border-0"
          >
            Hold
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu();
              onOpenAction("restock");
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-spark-surface-2 text-spark-text bg-transparent border-0"
          >
            Restock check
          </button>
          {retailerBanner ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu();
                useBuyerPackStore.getState().openBuyerPack({
                  retailer: retailerBanner,
                  startDate: periodStart ?? undefined,
                  endDate: periodEnd ?? undefined,
                  autoGenerate: true,
                });
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors hover:bg-spark-surface-2 text-spark-text bg-transparent border-0"
              title={`Build a 1-click Buyer Pitch Pack for ${retailerBanner}`}
            >
              Buyer Pack
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="relative" data-testid="action-row-overflow-menu">
      <button
        ref={triggerRef}
        type="button"
        aria-label="More store actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (open) {
            closeMenu();
          } else {
            syncPos();
            setOpen(true);
          }
        }}
        className="spark-btn-ghost !py-1.5 !px-2 cursor-pointer inline-flex items-center justify-center"
      >
        <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {menuPanel
        ? typeof document !== "undefined" && document.body
          ? createPortal(menuPanel, document.body)
          : menuPanel
        : null}
    </div>
  );
};

const RecommendationGroup: React.FC<{
  title: string;
  items: readonly RecommendationItem[];
  brandName?: string | null;
  triageState: ActionTriageMap;
  onActionSaved: () => void;
  onMarkDone: (actionId: string) => void;
  onSnooze: (actionId: string) => void;
  onRestore: (actionId: string) => void;
}> = ({
  title,
  items,
  brandName,
  triageState,
  onActionSaved,
  onMarkDone,
  onSnooze,
  onRestore,
}) =>
  items.length > 0 ? (
    <div>
      <h4 className="text-xs font-semibold mb-2 text-spark-meta m-0">
        {title}
      </h4>
      <ul className="m-0 p-0 list-none">
        {items.map((item, idx) => (
          <WorkbenchRecommendationRow
            key={item.id}
            item={item}
            brandName={brandName}
            first={idx === 0}
            triageEntry={triageState[item.id]}
            triaged={isActionTriaged(triageState, item.id)}
            onActionSaved={onActionSaved}
            onMarkDone={onMarkDone}
            onSnooze={onSnooze}
            onRestore={onRestore}
          />
        ))}
      </ul>
    </div>
  ) : null;

const WorkbenchInner: React.FC<ClientRecommendedActionsWorkbenchProps> = ({
  tenantId,
  brandName,
  startDate,
  endDate,
  initialTab = "all",
}) => {
  const [activeTab, setActiveTab] =
    useState<RecommendedActionTabKey>(initialTab);
  const [showTriaged, setShowTriaged] = useState(false);
  const [insightsFetchKey, setInsightsFetchKey] = useState(0);
  const [triageState, setTriageState] = useState<ActionTriageMap>(() =>
    readActionTriageState(tenantId),
  );
  const [signalCounts, setSignalCounts] = useState<SignalCountsState>({
    oos: null,
    leads: null,
    decks: null,
  });
  const [insightsState, setInsightsState] = useState<InsightsState>({
    loaded: false,
    recommendations: [],
    alerts: [],
  });

  const handleSignalCounts = useCallback(
    (next: { oos: number; leads: number; decks: number }) => {
      setSignalCounts((prev) =>
        prev.oos === next.oos &&
        prev.leads === next.leads &&
        prev.decks === next.decks
          ? prev
          : next,
      );
    },
    [],
  );

  const handleSignalCountsFallback = useCallback(() => {
    setSignalCounts((prev) =>
      prev.oos !== null && prev.leads !== null && prev.decks !== null
        ? prev
        : { oos: 0, leads: 0, decks: 0 },
    );
  }, []);

  const handleInsightsLoaded = useCallback(
    (next: {
      recommendations: readonly RecommendationItem[];
      alerts: readonly AlertItem[];
    }) => {
      setInsightsState({
        loaded: true,
        recommendations: next.recommendations,
        alerts: next.alerts,
      });
    },
    [],
  );

  const handleInsightsFallback = useCallback(() => {
    setInsightsState((prev) =>
      prev.loaded
        ? prev
        : { loaded: true, recommendations: [], alerts: [] },
    );
  }, []);

  const handleMarkDone = useCallback(
    (actionId: string) => {
      setTriageState(markActionDone(tenantId, actionId));
    },
    [tenantId],
  );

  const handleSnooze = useCallback(
    (actionId: string) => {
      setTriageState(snoozeAction(tenantId, actionId, 7));
    },
    [tenantId],
  );

  const handleRestore = useCallback(
    (actionId: string) => {
      setTriageState(restoreAction(tenantId, actionId));
    },
    [tenantId],
  );

  const handleActionSaved = useCallback(() => {
    setInsightsFetchKey((k) => k + 1);
  }, []);

  const activeRecommendations = useMemo(
    () =>
      insightsState.recommendations.filter(
        (item) => !isActionTriaged(triageState, item.id),
      ),
    [insightsState.recommendations, triageState],
  );

  const currentItemTriageMap = useMemo(() => {
    const subset: ActionTriageMap = {};
    for (const item of insightsState.recommendations) {
      const entry = triageState[item.id];
      if (entry) subset[item.id] = entry;
    }
    return subset;
  }, [insightsState.recommendations, triageState]);

  const triagedCount = useMemo(
    () => countActiveTriaged(currentItemTriageMap),
    [currentItemTriageMap],
  );

  const visibleRecommendations = useMemo(
    () =>
      showTriaged ? insightsState.recommendations : activeRecommendations,
    [showTriaged, insightsState.recommendations, activeRecommendations],
  );

  const { goBack, fix, other } = useMemo(() => {
    const grouped = groupRecommendations(visibleRecommendations);
    const seen = new Set<string>([
      ...grouped.goBack.map((i) => i.id),
      ...grouped.fix.map((i) => i.id),
    ]);
    const rest = visibleRecommendations.filter((i) => !seen.has(i.id));
    return { goBack: grouped.goBack, fix: grouped.fix, other: rest };
  }, [visibleRecommendations]);

  const goBackWaveDoors = useMemo(() => {
    const doors: Array<{ storeKey: string; storeLabel: string }> = [];
    const seenWaveKeys = new Set<string>();
    for (const item of goBack) {
      if (item.isDraft || isActionTriaged(triageState, item.id)) continue;
      const eligible = item.eligibleStores ?? [];
      if (eligible.length > 0) {
        for (const st of eligible) {
          const key = (st.storeKey ?? "").trim();
          if (!key || seenWaveKeys.has(key)) continue;
          seenWaveKeys.add(key);
          doors.push({
            storeKey: key,
            storeLabel: (st.storeLabel || item.subject || "").trim(),
          });
        }
      } else {
        const scope = (item.scopeKey ?? "").trim();
        if (VALID_SCOPE_STORE_KEY_RE.test(scope) && !seenWaveKeys.has(scope)) {
          seenWaveKeys.add(scope);
          doors.push({
            storeKey: scope,
            storeLabel: (item.subject || "").trim(),
          });
        }
      }
    }
    return doors;
  }, [goBack, triageState]);

  const bookWaveHref = useMemo(() => {
    if (goBackWaveDoors.length === 0) return null;
    const params = new URLSearchParams();
    params.set("wave", "1");
    params.set(
      "waveStores",
      goBackWaveDoors.map((d) => d.storeKey).join(","),
    );
    const names = goBackWaveDoors.map((d) => d.storeLabel).filter(Boolean);
    if (names.length > 0) {
      params.set("waveNames", names.join("|"));
    }
    return `/account-map?${params.toString()}`;
  }, [goBackWaveDoors]);

  const rebookCount = insightsState.loaded
    ? activeRecommendations.length + insightsState.alerts.length
    : null;

  const allCount =
    rebookCount !== null &&
    signalCounts.oos !== null &&
    signalCounts.leads !== null &&
    signalCounts.decks !== null
      ? rebookCount +
        signalCounts.oos +
        signalCounts.leads +
        signalCounts.decks
      : null;

  const tabOptions = useMemo<
    ReadonlyArray<LeafTabOption<RecommendedActionTabKey>>
  >(
    () => [
      { key: "all", label: "All", count: allCount },
      { key: "rebook", label: "Rebook", count: rebookCount },
      { key: "oos", label: "OOS Fix", count: signalCounts.oos },
      { key: "reorder", label: "Reorder", count: signalCounts.leads },
      { key: "decks", label: "Buyer Activity", count: signalCounts.decks },
    ],
    [allCount, rebookCount, signalCounts],
  );

  const signalsSettled =
    signalCounts.oos !== null &&
    signalCounts.leads !== null &&
    signalCounts.decks !== null;
  const hasOos = signalCounts.oos !== null && signalCounts.oos > 0;
  const hasLeads = signalCounts.leads !== null && signalCounts.leads > 0;
  const hasDecks = signalCounts.decks !== null && signalCounts.decks > 0;
  const hasAlerts = insightsState.alerts.length > 0;
  const hasRecommendations = visibleRecommendations.length > 0;
  const hasAnyAllSection =
    hasAlerts || hasRecommendations || hasOos || hasLeads || hasDecks;
  const isAllEmpty =
    insightsState.loaded && signalsSettled && !hasAnyAllSection;

  const renderAlertsBlock = () =>
    hasAlerts ? (
      <div
        aria-label="Program alerts"
        className="py-4 first:pt-0 last:pb-0 border-t border-spark-hairline first:border-t-0 space-y-2"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-semibold text-spark-meta m-0">
            Alerts
          </h3>
          <span className="text-xs text-spark-meta">From approved recaps</span>
        </div>
        <ul className="m-0 p-0 list-none space-y-2">
          {insightsState.alerts.map((item, idx) => (
            <li
              key={item.id}
              className={
                idx > 0 ? "pt-2 border-t border-spark-hairline" : undefined
              }
            >
              <div className="flex flex-wrap items-center gap-1">
                <InsightCategoryBadge code={item.code} />
                <SubjectStoreChip
                  subject={item.subject}
                  kind={item.kind}
                  scopeKey={item.scopeKey}
                />
              </div>
              <p className="text-xs sm:text-sm leading-snug text-spark-text m-0">
                {item.text}
              </p>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const renderRecommendationsBlock = () =>
    hasRecommendations ? (
      <div className="py-4 first:pt-0 last:pb-0 border-t border-spark-hairline first:border-t-0 space-y-3.5">
        <div className="flex items-center justify-between flex-wrap gap-x-4 gap-y-2">
          <h3 className="text-xs font-semibold text-spark-meta m-0">
            Where to go next
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-xs text-spark-meta">
            {bookWaveHref ? (
              <Link
                to={bookWaveHref}
                data-testid="where-next-book-wave-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold no-underline transition hover:opacity-90 active:scale-[0.98] bg-spark-lime text-[var(--spark-on-accent)] border border-spark-lime"
              >
                <Calendar size={12.5} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Book all &ldquo;Go back&rdquo; doors as Wave (
                  {goBackWaveDoors.length})
                </span>
              </Link>
            ) : null}
            <span>Last 90 days</span>
            <Link
              to="/buyer-report"
              className="underline underline-offset-2 text-spark-secondary hover:text-spark-text"
            >
              Weekly buyer table →
            </Link>
          </div>
        </div>
        <div className="flex flex-col gap-5 max-w-3xl">
          <RecommendationGroup
            title="Go back"
            items={goBack}
            brandName={brandName}
            triageState={triageState}
            onActionSaved={handleActionSaved}
            onMarkDone={handleMarkDone}
            onSnooze={handleSnooze}
            onRestore={handleRestore}
          />
          <RecommendationGroup
            title="Fix"
            items={fix}
            brandName={brandName}
            triageState={triageState}
            onActionSaved={handleActionSaved}
            onMarkDone={handleMarkDone}
            onSnooze={handleSnooze}
            onRestore={handleRestore}
          />
          <RecommendationGroup
            title="More actions"
            items={other}
            brandName={brandName}
            triageState={triageState}
            onActionSaved={handleActionSaved}
            onMarkDone={handleMarkDone}
            onSnooze={handleSnooze}
            onRestore={handleRestore}
          />
        </div>
        <p className="text-xs text-spark-meta m-0 pt-1">
          Worked out from approved recaps. Visits with no product are left out
          of conversion. Reviewed by the Ignite team.
        </p>
      </div>
    ) : null;

  return (
    <section
      data-testid="client-recommended-actions-workbench"
      aria-label="Recommended next actions"
      className="spark-card overflow-hidden"
    >
      <ErrorBoundary
        fallback={
          <ProbeSettledFallback onSettled={handleSignalCountsFallback} />
        }
      >
        <Suspense fallback={null}>
          <ClientSignalCountsProbe
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            onCounts={handleSignalCounts}
          />
        </Suspense>
      </ErrorBoundary>

      <ErrorBoundary
        fallback={<ProbeSettledFallback onSettled={handleInsightsFallback} />}
      >
        <Suspense fallback={null}>
          <StoreInsightsProbe
            tenantId={tenantId}
            fetchKey={insightsFetchKey}
            onLoaded={handleInsightsLoaded}
          />
        </Suspense>
      </ErrorBoundary>

      <div className="px-4 sm:px-5 py-3 border-b border-spark-border flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-sm font-semibold m-0 text-spark-text tracking-[-0.01em]">
            Recommended next actions
          </h2>
          {triagedCount > 0 ? (
            <button
              type="button"
              data-testid="recommended-actions-triaged-toggle"
              onClick={() => setShowTriaged((prev) => !prev)}
              className="text-xs font-medium tab-num px-2 py-0.5 rounded-full transition hover:bg-spark-surface-2 hover:text-spark-text cursor-pointer bg-transparent text-spark-meta border border-spark-hairline"
            >
              {triagedCount} done/snoozed · {showTriaged ? "Hide" : "Show"}
            </button>
          ) : null}
        </div>

        <div className="max-w-full overflow-x-auto spark-scroll-fade">
          <LeafTabs
            size="sm"
            ariaLabel="Recommended action filters"
            value={activeTab}
            onChange={setActiveTab}
            options={tabOptions}
          />
        </div>
      </div>

      <div
        data-testid="client-field-signals-ledger"
        className="p-4 sm:p-5"
      >
        {activeTab === "all" ? (
          isAllEmpty ? (
            <div
              data-testid="recommended-actions-empty"
              className="flex flex-wrap items-center justify-between gap-2 py-1"
            >
              <p className="text-xs text-spark-meta m-0">
                All caught up — no urgent store alerts, restock flags, or buyer
                follow-ups in this window.
              </p>
              {triagedCount > 0 && !showTriaged ? (
                <button
                  type="button"
                  onClick={() => setShowTriaged(true)}
                  className="text-xs font-medium text-spark-secondary hover:text-spark-text underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                >
                  Show {triagedCount} done/snoozed
                </button>
              ) : null}
            </div>
          ) : !hasAnyAllSection ? (
            <WorkbenchLoadingSkeleton label="Loading recommended next actions" />
          ) : (
            <div>
              {renderAlertsBlock()}
              {renderRecommendationsBlock()}

              {hasOos ? (
                <div className="py-4 first:pt-0 last:pb-0 border-t border-spark-hairline first:border-t-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-spark-meta m-0">
                      OOS Fix
                    </h3>
                  </div>
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={
                        <WorkbenchLoadingSkeleton label="Loading shelf stock alerts" />
                      }
                    >
                      <ShelfOosRadarCard
                        tenantId={tenantId}
                        brandName={brandName}
                        startDate={startDate}
                        endDate={endDate}
                        embedded
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              ) : null}

              {hasLeads ? (
                <div className="py-4 first:pt-0 last:pb-0 border-t border-spark-hairline first:border-t-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-spark-meta m-0">
                      Reorder &amp; promo leads
                    </h3>
                  </div>
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={
                        <WorkbenchLoadingSkeleton label="Loading reorder and promo leads" />
                      }
                    >
                      <FieldReorderLeadsCard
                        tenantId={tenantId}
                        brandName={brandName}
                        startDate={startDate}
                        endDate={endDate}
                        embedded
                        compactEmbedded
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              ) : null}

              {hasDecks ? (
                <div className="py-4 first:pt-0 last:pb-0 border-t border-spark-hairline first:border-t-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-spark-meta m-0">
                      Buyer activity
                    </h3>
                  </div>
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={
                        <WorkbenchLoadingSkeleton label="Loading buyer deck activity" />
                      }
                    >
                      <SharedDeckEngagementStrip
                        tenantId={tenantId}
                        embedded
                        compactEmbedded
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              ) : null}
            </div>
          )
        ) : activeTab === "rebook" ? (
          !insightsState.loaded ? (
            <WorkbenchLoadingSkeleton label="Loading store recommendations" />
          ) : !hasAlerts && !hasRecommendations ? (
            <div className="flex flex-wrap items-center justify-between gap-2 py-1">
              <p className="text-xs text-spark-meta m-0">
                {triagedCount > 0 && !showTriaged
                  ? "All store recommendations are marked done or snoozed."
                  : "No active store rebook recommendations or alerts in this window."}
              </p>
              {triagedCount > 0 && !showTriaged ? (
                <button
                  type="button"
                  onClick={() => setShowTriaged(true)}
                  className="text-xs font-medium text-spark-secondary hover:text-spark-text underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                >
                  Show {triagedCount} done/snoozed
                </button>
              ) : null}
            </div>
          ) : (
            <div>
              {renderAlertsBlock()}
              {renderRecommendationsBlock()}
            </div>
          )
        ) : activeTab === "oos" ? (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <WorkbenchLoadingSkeleton label="Loading shelf stock alerts" />
              }
            >
              <ShelfOosRadarCard
                tenantId={tenantId}
                brandName={brandName}
                startDate={startDate}
                endDate={endDate}
                embedded
              />
            </Suspense>
          </ErrorBoundary>
        ) : activeTab === "reorder" ? (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <WorkbenchLoadingSkeleton label="Loading reorder and promo leads" />
              }
            >
              <FieldReorderLeadsCard
                tenantId={tenantId}
                brandName={brandName}
                startDate={startDate}
                endDate={endDate}
                embedded
                compactEmbedded
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <WorkbenchLoadingSkeleton label="Loading buyer deck activity" />
              }
            >
              <SharedDeckEngagementStrip
                tenantId={tenantId}
                embedded
                compactEmbedded
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </section>
  );
};

export const ClientRecommendedActionsWorkbench: React.FC<
  ClientRecommendedActionsWorkbenchProps
> = (props) => {
  if (!props.tenantId) return null;
  return <WorkbenchInner key={props.tenantId} {...props} />;
};

export default ClientRecommendedActionsWorkbench;

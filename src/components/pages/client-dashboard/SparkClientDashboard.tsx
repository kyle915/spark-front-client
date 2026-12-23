/**
 * Client Home, at /client-dashboard (and /client): the shared results page with
 * the client's own decisions on top. Legacy /insights links land here too.
 */
import React, { lazy, Suspense, useEffect, useState, useTransition } from "react";
import { useNavigate } from "react-router";
import ErrorBoundary from "@/components/ErrorBoundary";
import { recapsToReviewText } from "@/components/pages/approvals/recapsToReview";
import { useRecapsToReview } from "@/components/pages/approvals/useRecapsToReview";
import {
  ProgramDashboard,
  type ProgramDashboardContext,
} from "@/components/pages/dashboard-event/ProgramDashboard";
import { useSidebarCounts, type SidebarCounts } from "@/hooks/useSidebarCounts";
import { useViewOnly } from "@/hooks/useViewOnly";
import Layout from "@/layout/Layout";
import { DashboardSkeleton, PanelSkeleton } from "@/layout/PageSkeletons";
import { CountReel } from "@/motion/CountReel";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { PhoneFold } from "@/shared/PhoneFold";
import { DidNotLoad } from "@/shared/RetryOnFailure";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useAuthStore } from "@/store/authStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import { canCreateRequests } from "./clientHomeInsights";
import RebookDecision from "./RebookDecision";

const loadClientApprovalsModule = () =>
  import("@/components/pages/approvals/SparkClientApprovals");
const loadSparkSheet = () => import("@/shared/SparkSheet");

const SparkSheet = lazy(loadSparkSheet);
const ClientApprovalsBody = lazy(() =>
  loadClientApprovalsModule().then((m) => ({ default: m.ClientApprovalsBody })),
);

const warmApprovals = () => {
  void loadSparkSheet().catch(() => {});
  void loadClientApprovalsModule().catch(() => {});
};

/** On a phone, what is waiting under the folded title. */
const DecisionNumber: React.FC<{ counts: SidebarCounts | null; recapsText: string | null }> = ({
  counts,
  recapsText,
}) => {
  const { approvals = 0, alertsUnread: unread = 0 } = counts ?? {};
  const waiting =
    approvals > 0
      ? `${approvals.toLocaleString("en-US")} ${approvals === 1 ? "approval" : "approvals"} waiting`
      : null;
  useFoldNumber(
    !counts
      ? "Approvals did not load"
      : // Two things to do, so two numbers. They are never added up.
        [waiting, recapsText].filter(Boolean).join(" · ") ||
          (unread > 0
            ? `${unread.toLocaleString("en-US")} unread ${unread === 1 ? "message" : "messages"}`
            : null),
  );
  return null;
};

/**
 * Approvals, recaps to review, unread messages and stores worth booking again.
 * Nothing when there is nothing to decide. `counts` is null when they did not load, and it says so.
 */
const DecisionBlock: React.FC<{
  context: ProgramDashboardContext;
  counts: SidebarCounts | null;
  onRetry: () => void;
}> = ({ context: { tenantId, window: dates }, counts, onRetry }) => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const viewOnly = useViewOnly();
  const title = viewOnly ? "Open items" : "Needs your decision";
  const approvals = counts?.approvals ?? 0;
  const unread = counts?.alertsUnread ?? 0;
  const scope = useActiveTerritoryScope();
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [approvalsMounted, setApprovalsMounted] = useState(false);
  useEffect(() => {
    if (approvalsOpen) setApprovalsMounted(true);
  }, [approvalsOpen]);
  const { recaps, retry: retryRecaps } = useRecapsToReview(tenantId);
  const recapsText = recapsToReviewText(recaps);
  const hasActions = approvals > 0 || unread > 0 || recapsText !== null;

  return (
    <>
      <PhoneFold title={title} note={viewOnly ? "Approvals and messages" : "Approvals and stores to rebook"} data-present-hide="true" eager>
        <DecisionNumber counts={counts} recapsText={recapsText} />
        <RebookDecision
        enabled={Boolean(tenantId) && canCreateRequests(user)}
        tenantId={tenantId}
        startDate={dates.startDate}
        endDate={dates.endDate}
        {...territoryFilterArgs(scope)}
        periodLabel={dates.heading}
      >
        {(rebook) =>
          hasActions || rebook || !counts || recaps === null ? (
            <section
              data-present-hide="true"
              data-testid="client-home-needs-decision"
              aria-label={title}
              className="spark-card px-4 py-3 sm:px-5 sm:py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 sm:gap-y-1"
            >
              <h2 className="spark-section-title" data-fold-title>
                {title}
              </h2>
              {counts ? null : <DidNotLoad what="Approvals and messages" onRetry={onRetry} />}
              {recaps === null ? (
                <DidNotLoad what="Recaps to review" onRetry={retryRecaps} />
              ) : null}
              {hasActions ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                  {approvals > 0 ? (
                    <button
                      type="button"
                      onPointerEnter={warmApprovals}
                      onFocus={warmApprovals}
                      onClick={() => setApprovalsOpen(true)}
                      className="group inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-[8px] cursor-pointer bg-transparent border border-spark-border text-left transition hover:bg-spark-surface-2"
                    >
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full shrink-0 bg-spark-orange"
                      />
                      <span className="font-semibold tab-num text-spark-text">
                        <CountReel value={approvals} />
                      </span>
                      <span className="text-spark-secondary">
                        approval{approvals === 1 ? "" : "s"} waiting
                      </span>
                      <span className="text-xs font-medium ml-1 underline underline-offset-4 decoration-spark-border group-hover:decoration-spark-text text-spark-text">
                        {viewOnly ? "View" : "Review"}
                      </span>
                    </button>
                  ) : null}
                  {recapsText ? (
                    <button
                      type="button"
                      onClick={() => navigate("/my-approvals?tab=recaps")}
                      className="group inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-[8px] cursor-pointer bg-transparent border border-spark-hairline text-left transition hover:bg-spark-surface-2"
                    >
                      <span className="tab-num text-spark-secondary">{recapsText}</span>
                      <span className="text-xs font-medium ml-1 underline underline-offset-4 decoration-spark-border group-hover:decoration-spark-text text-spark-text">
                        {viewOnly ? "View" : "Review"}
                      </span>
                    </button>
                  ) : null}
                  {unread > 0 ? (
                    <button
                      type="button"
                      onClick={() => navigate("/inbox")}
                      className="group inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-[8px] cursor-pointer bg-transparent border border-spark-hairline text-left transition hover:bg-spark-surface-2"
                    >
                      <span className="font-semibold tab-num text-spark-text">
                        <CountReel value={unread} />
                      </span>
                      <span className="text-spark-secondary">
                        unread message{unread === 1 ? "" : "s"}
                      </span>
                      <span className="text-xs font-medium ml-1 underline underline-offset-4 decoration-spark-border group-hover:decoration-spark-text text-spark-text">
                        Open
                      </span>
                    </button>
                  ) : null}
                </div>
              ) : null}
              {rebook}
            </section>
          ) : null
        }
        </RebookDecision>
      </PhoneFold>

      {approvalsMounted || approvalsOpen ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={approvalsOpen}
            onOpenChange={setApprovalsOpen}
            title="Approvals"
            eyebrow={viewOnly ? "View only" : "Needs you"}
            side="right"
            size="lg"
          >
            <div className="pb-8">
              <ErrorBoundary
                fallback={
                  <SparkEmptyState
                    title="Approvals couldn't load"
                    body="The rest of your dashboard still works."
                  />
                }
              >
                <Suspense fallback={<PanelSkeleton label="Loading approvals" />}>
                  <ClientApprovalsBody embedded />
                </Suspense>
              </ErrorBoundary>
            </div>
          </SparkSheet>
        </Suspense>
      ) : null}
    </>
  );
};

const LoadedDecisionBlock: React.FC<{
  context: ProgramDashboardContext;
  attempt: number;
  onRetry: () => void;
}> = ({ attempt, ...props }) => (
  <DecisionBlock {...props} counts={useSidebarCounts(attempt)} />
);

/** The decisions, which stay on the page with the rest of it when the counts do not load. */
const NeedsYourDecision: React.FC<{ context: ProgramDashboardContext }> = ({ context }) => {
  const [attempt, setAttempt] = useState(0);
  // In a transition, the page stays up while the counts are asked for again.
  const [, startTransition] = useTransition();
  const onRetry = () => startTransition(() => setAttempt((n) => n + 1));
  return (
    <ErrorBoundary
      key={`${context.tenantId}|${attempt}`}
      fallback={<DecisionBlock context={context} counts={null} onRetry={onRetry} />}
    >
      <LoadedDecisionBlock context={context} attempt={attempt} onRetry={onRetry} />
    </ErrorBoundary>
  );
};

/** What a client sees at Home, without the app frame. */
const ClientHome: React.FC = () => (
  <ProgramDashboard
    title="Dashboard"
    needsYou={(context) => <NeedsYourDecision context={context} />}
  />
);

export default function SparkClientDashboard() {
  return (
    <Layout>
      <Suspense fallback={<DashboardSkeleton />}>
        <ClientHome />
      </Suspense>
    </Layout>
  );
}

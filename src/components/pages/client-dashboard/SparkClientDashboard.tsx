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

/** One thing to decide. The whole of it is the button; what it does stands at the right. */
const DecisionRow: React.FC<{
  /** The first one on the card is the one to do first. */
  first: boolean;
  action: string;
  onClick: () => void;
  onWarm?: () => void;
  children: React.ReactNode;
}> = ({ first, action, onClick, onWarm, children }) => (
  <button
    type="button"
    onPointerEnter={onWarm}
    onFocus={onWarm}
    onClick={onClick}
    className="group spark-decision w-full justify-between gap-3 text-left text-sm bg-transparent border-0 border-solid cursor-pointer"
  >
    <span className="min-w-0">{children}</span>{" "}
    <span
      className={`${first ? "spark-btn-primary" : "spark-btn-ghost group-hover:border-[rgba(var(--spark-ink-rgb),0.24)]"} !py-1.5 !px-3 !text-sm shrink-0 min-w-[84px] ${first ? "" : "!text-spark-text"}`}
    >
      {action}
    </span>
  </button>
);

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
              // The rows are buttons, which paper leaves out. Without stores to name, only the title is left.
              className={`spark-card spark-decisions px-4 py-1.5 sm:px-5${rebook ? "" : " print:hidden"}`}
            >
              <div className="spark-decisions-line">
                <h2 className="spark-section-title" data-fold-title>
                  {title}
                </h2>
                <div className="spark-decisions-items">
                  {counts ? null : (
                    <div className="spark-decision">
                      <DidNotLoad what="Approvals and messages" onRetry={onRetry} />
                    </div>
                  )}
                  {recaps === null ? (
                    <div className="spark-decision">
                      <DidNotLoad what="Recaps to review" onRetry={retryRecaps} />
                    </div>
                  ) : null}
                  {approvals > 0 ? (
                    <DecisionRow
                      first
                      onWarm={warmApprovals}
                      onClick={() => setApprovalsOpen(true)}
                      action={viewOnly ? "View" : "Review"}
                    >
                      <span className="font-semibold tab-num text-spark-text">
                        <CountReel value={approvals} />
                      </span>{" "}
                      <span className="text-spark-secondary">
                        approval{approvals === 1 ? "" : "s"} waiting
                      </span>
                    </DecisionRow>
                  ) : null}
                  {recapsText ? (
                    <DecisionRow
                      first={approvals === 0}
                      onClick={() => navigate("/my-approvals?tab=recaps")}
                      action={viewOnly ? "View" : "Review"}
                    >
                      <span className="font-semibold tab-num text-spark-text">
                        {recapsText.split(" ", 1)[0]}
                      </span>
                      <span className="text-spark-secondary">
                        {recapsText.slice(recapsText.indexOf(" "))}
                      </span>
                    </DecisionRow>
                  ) : null}
                  {unread > 0 ? (
                    <DecisionRow
                      first={approvals === 0 && !recapsText}
                      onClick={() => navigate("/inbox")}
                      action="Open"
                    >
                      <span className="font-semibold tab-num text-spark-text">
                        <CountReel value={unread} />
                      </span>{" "}
                      <span className="text-spark-secondary">
                        unread message{unread === 1 ? "" : "s"}
                      </span>
                    </DecisionRow>
                  ) : null}
                </div>
              </div>
              {rebook ? <div className="spark-decisions-rebook">{rebook}</div> : null}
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

import React, { lazy, Suspense, type ReactNode } from "react";
import WeeklySummaryCard from "@/components/ai/WeeklySummaryCard";
import ErrorBoundary from "@/components/ErrorBoundary";
import { DeferredReportBand } from "@/components/pages/reports/DeferredReportBand";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { PhoneFold } from "@/shared/PhoneFold";
import { ActivationBreakdown } from "./ActivationBreakdown";
import MetroBreakdownCard from "./MetroBreakdownCard";
import type { ProgramDashboardContext } from "./ProgramDashboard";
import { ProgramTimeline } from "./ProgramTimeline";

const MentionTrends = lazy(() => import("@/components/charts/MentionTrends"));

const Panel: React.FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => (
  <ErrorBoundary
    fallback={<p className="text-sm m-0 text-spark-meta">This part could not load.</p>}
  >
    <Suspense fallback={<PanelSkeleton label={label} />}>{children}</Suspense>
  </ErrorBoundary>
);

/** Results for staff eyes only. Everything the full report already shows is left out. */
const StaffResults: React.FC<{ context: ProgramDashboardContext }> = ({
  context: { tenantId, window: dates },
}) => {
  const range = { tenantId, startDate: dates.startDate, endDate: dates.endDate };
  return (
    <section
      id="staff-only"
      aria-labelledby="staff-only-title"
      data-present-hide="true"
      className="spark-dash-anchor space-y-5 spark-chapter print:hidden"
    >
      <div>
        <h2 id="staff-only-title" className="spark-section-title spark-section-title--chapter">
          Staff only
        </h2>
        <p className="spark-section-note">
          Clients do not see this section.
        </p>
      </div>

      <DeferredReportBand minHeight={900}>
        <div className="space-y-5">
          <PhoneFold title="Weekly summary" note="The week in a few lines" eager>
            <WeeklySummaryCard tenantId={tenantId} />
          </PhoneFold>
          <PhoneFold title="What consumers mention" note="Topics in recent comments" eager>
            <div className="spark-card p-5 sm:p-6">
              <Panel label="Loading mention trends">
                <MentionTrends tenantId={tenantId} />
              </Panel>
            </div>
          </PhoneFold>
          <PhoneFold title="By metro area" note="Events by metro area" eager>
            <Panel label="Loading metro areas">
              <MetroBreakdownCard {...range} />
            </Panel>
          </PhoneFold>
          <PhoneFold title="By activation type" note="Events by activation type" eager>
            <Panel label="Loading activation types">
              <ActivationBreakdown {...range} rangeLabel={dates.heading} />
            </Panel>
          </PhoneFold>
          <PhoneFold title="Timeline" note="What happened, in order" eager>
            <Panel label="Loading timeline">
              <ProgramTimeline tenantId={tenantId} window={dates} />
            </Panel>
          </PhoneFold>
        </div>
      </DeferredReportBand>
    </section>
  );
};

export default StaffResults;

import React, { Suspense, useEffect, type ReactNode } from "react";
import { fetchQuery, useRelayEnvironment } from "react-relay";
import { StaffingBoardQuery } from "@/api/queries/StaffingBoardQuery";
import type { StaffingBoardQuery as StaffingBoardQueryType } from "@api/queries/__generated__/StaffingBoardQuery.graphql";
import ClockSummaryCard from "@/components/dashboard/ClockSummaryCard";
import { DemoCompletionCard } from "@/components/dashboard/DemoCompletionCard";
import StaffingGlanceCard from "@/components/dashboard/StaffingGlanceCard";
import { staffingGlanceVariables } from "@/components/dashboard/staffingGlanceHelpers";
import {
  OnTheSheets,
  StartsTodayPanel,
} from "@/components/dashboard/TodayAttentionPanels";
import TodayCardSkeleton from "@/components/dashboard/TodayCardSkeleton";
import { PhoneFold } from "@/shared/PhoneFold";
import { RetryOnFailure } from "@/shared/RetryOnFailure";

const Card: React.FC<{
  title: string;
  note: string;
  label: string;
  resetKey: string;
  children: (attempt: number) => ReactNode;
}> = ({ title, note, label, resetKey, children }) => (
  <PhoneFold title={title} note={note} eager>
    <RetryOnFailure what={title} resetKey={resetKey} className="spark-card is-quiet px-5 py-4">
      {(attempt) => (
        <Suspense fallback={<TodayCardSkeleton label={label} />}>{children(attempt)}</Suspense>
      )}
    </RetryOnFailure>
  </PhoneFold>
);

/**
 * The staffing strip is drawn at the foot of "Starts today", once that list is
 * in. Asked for here, at the same moment as the list, it is ready by then: the
 * strip's own read picks up this answer instead of sending a second request.
 */
const StaffingAskedEarly: React.FC<{ tenantId: string | null }> = ({ tenantId }) => {
  const environment = useRelayEnvironment();
  useEffect(() => {
    void fetchQuery<StaffingBoardQueryType>(
      environment,
      StaffingBoardQuery,
      staffingGlanceVariables(tenantId),
    )
      .toPromise()
      // The strip asks again when it is drawn, and says so if that fails too.
      .catch(() => {});
  }, [environment, tenantId]);
  return null;
};

/** Staff only: who starts today and what is staffed, whether demos finish, and hours this pay week. */
export const StaffToday: React.FC<{
  tenantId: string | null;
  refreshKey: number;
}> = ({ tenantId, refreshKey }) => (
  <section
    id="live-clock"
    aria-label="Today"
    data-present-hide="true"
    className="phone-fold-group spark-dash-anchor flex flex-col gap-4 print:hidden"
  >
    <StaffingAskedEarly tenantId={tenantId} />
    <div className="phone-fold-group spark-dash-today">
      <Card title="Starts today" note="Shifts starting today" label="Loading today's shifts" resetKey={tenantId ?? ""}>
        {() => (
          <StartsTodayPanel
            refreshKey={refreshKey}
            tenantId={tenantId}
            footer={
              <div id="ops-staffing" className="spark-dash-anchor empty:hidden">
                <RetryOnFailure
                  what="Staffing for the next 7 days"
                  resetKey={`${tenantId ?? ""}|${refreshKey}`}
                  className="px-5 py-3 border-t border-spark-hairline"
                >
                  {(attempt, waiting) => (
                    <Suspense fallback={waiting}>
                      <StaffingGlanceCard refreshKey={refreshKey} attempt={attempt} />
                    </Suspense>
                  )}
                </RetryOnFailure>
              </div>
            }
          />
        )}
      </Card>
      <Card
        title="Demo completion and reliability"
        note="Demos worked and recaps filed"
        label="Loading demo completion"
        resetKey={`${tenantId ?? ""}|${refreshKey}`}
      >
        {(attempt) => <DemoCompletionCard refreshKey={refreshKey} attempt={attempt} />}
      </Card>
      <Card title="Hours" note="Hours logged this pay week" label="Loading hours" resetKey={tenantId ?? ""}>
        {() => <ClockSummaryCard />}
      </Card>
    </div>
    <OnTheSheets refreshKey={refreshKey} tenantId={tenantId} />
  </section>
);

export default StaffToday;

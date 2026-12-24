import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ArrowUpRight } from "lucide-react";
import environment from "@/api/relay/environment";
import { clearGraphQLQueryCache } from "@/api/relay/queryResponseCache";
import { UpcomingLowStockShiftsQuery } from "@/api/queries/UpcomingLowStockShiftsQuery";
import type { UpcomingLowStockShiftsQuery as UpcomingLowStockShiftsQueryType } from "@api/queries/__generated__/UpcomingLowStockShiftsQuery.graphql";
import AdminWorkQueue from "@/components/dashboard/AdminWorkQueue";
import SetupChecklistCard from "@/components/dashboard/SetupChecklistCard";
import { isReportHash } from "@/components/pages/client-dashboard/clientDashboardNav";
import { DeferredReportBand } from "@/components/pages/reports/DeferredReportBand";
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import type { LowStockShiftItem } from "@/components/pages/today/lowStockGuardrail";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import useSparkRole from "@/hooks/useSparkRole";
import Layout from "@/layout/Layout";
import { DashboardSkeleton } from "@/layout/PageSkeletons";
import { PhoneFold } from "@/shared/PhoneFold";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import { useAuthStore } from "@/store/authStore";
import {
  readOpsAnalyticsCollapsed,
  writeOpsAnalyticsCollapsed,
} from "./opsCockpitHelpers";
import { ProgramDashboard } from "./ProgramDashboard";
import { StaffToday } from "./StaffToday";
import { useQuietRefresh } from "./useQuietRefresh";

/** Hidden while the page is presented, like the sections they lead to. */
const STAFF_LINKS = [
  { id: "ops-triage", label: "Needs you", staffOnly: true },
  { id: "what-next", label: "Next steps", staffOnly: true },
];

const StaffResults = lazy(() => import("./StaffResults"));
const WhatToDoNext = lazy(() => import("./WhatToDoNext"));

const OpsLowStockGuardrailSlot: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  attempt: number;
}> = ({ tenantId, refreshKey, attempt }) => {
  const lowStockData = useLazyLoadQuery<UpcomingLowStockShiftsQueryType>(
    UpcomingLowStockShiftsQuery,
    { tenantId, hours: 72 },
    {
      fetchPolicy:
        attempt > 0 ? "network-only" : refreshKey > 0 ? "store-and-network" : "store-or-network",
      fetchKey: `${refreshKey}:${attempt}`,
    },
  );
  const alerts = useMemo<LowStockShiftItem[]>(
    () =>
      (lowStockData?.upcomingLowStockShifts ?? []).map((a) => ({
        eventUuid: a.eventUuid,
        brandName: a.brandName,
        storeKey: a.storeKey,
        store: a.store,
        retailerName: a.retailerName,
        address: a.address,
        city: a.city,
        state: a.state,
        startTime: a.startTime,
        startLocal: a.startLocal,
        localDate: a.localDate,
        hoursUntilStart: a.hoursUntilStart,
        riskSource: a.riskSource,
        riskDetail: a.riskDetail,
        lastAuditDate: a.lastAuditDate,
        latestFacings: a.latestFacings,
        distributorName: a.distributorName,
      })),
    [lowStockData?.upcomingLowStockShifts],
  );
  if (alerts.length === 0) return null;
  return <LowStockGuardrailBanner alerts={alerts} />;
};

function readLinkedSheet(tenantId: string | null): string {
  if (!tenantId) return "";
  try {
    return localStorage.getItem(`@spark.linkedSheet.url/${tenantId}`) ?? "";
  } catch {
    return "";
  }
}

const pointsAtResults = (hash: string): boolean =>
  isReportHash(hash) || /^#(performance|staff-only)$/i.test(hash);

/** Results folded away or not, as this person last left them. A link into the results opens them for this visit. */
function useHiddenResults() {
  const [hidden, setHidden] = useState(
    () => readOpsAnalyticsCollapsed() && !pointsAtResults(window.location.hash),
  );
  useEffect(() => {
    const onHashChange = () => {
      if (pointsAtResults(window.location.hash)) setHidden(false);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return {
    hidden,
    setHidden: useCallback((next: boolean) => {
      setHidden(next);
      writeOpsAnalyticsCollapsed(next);
    }, []),
  };
}

/** Staff Dashboard: the same results page clients see, with the work queue, today and staff-only results added. */
const StaffDashboard: React.FC = () => {
  const { tenantId: rawTenantId } = useAuthStore();
  const tenantId = rawTenantId ? String(rawTenantId) : null;
  const results = useHiddenResults();
  const sheetUrl = readLinkedSheet(tenantId);

  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => {
    clearGraphQLQueryCache();
    void refreshSidebarCounts(environment, tenantId);
    React.startTransition(() => setRefreshKey((k) => k + 1));
  }, [tenantId]);
  useQuietRefresh(true, refresh);

  return (
    <ProgramDashboard
      staff
      title="Dashboard"
      linksBefore={STAFF_LINKS}
      results={results}
      controls={
        sheetUrl ? (
          <a
            href={sheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 no-underline"
            title="Open the brand's linked Google Sheet in a new tab"
          >
            Sheet
            <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
          </a>
        ) : null
      }
      needsYou={() => (
        // Lists every brand's open work, so it stays off a shared screen and off paper.
        <div
          id="ops-triage"
          data-present-hide="true"
          className="phone-fold-group spark-dash-anchor flex flex-col gap-4 print:hidden"
        >
          <PhoneFold title="Needs you" note="Work waiting on the team" eager>
            <AdminWorkQueue
              refreshTick={refreshKey}
              title="Needs you"
              initialRows={5}
              collapsible
              shortStages
            />
          </PhoneFold>
          <RetryOnFailure
            what="Low stock warnings"
            resetKey={`${tenantId ?? ""}|${refreshKey}`}
            className="spark-card px-5 py-4"
          >
            {(attempt, waiting) => (
              <Suspense fallback={waiting}>
                <OpsLowStockGuardrailSlot
                  tenantId={tenantId}
                  refreshKey={refreshKey}
                  attempt={attempt}
                />
              </Suspense>
            )}
          </RetryOnFailure>
          <PhoneFold title="Workspace setup" note="Steps to finish setting up" eager>
            <div data-testid="ops-setup-checklist-slot" className="empty:hidden">
              <RetryOnFailure
                key={tenantId ?? ""}
                what="Workspace setup"
                className="spark-card px-5 py-4"
              >
                {(attempt, waiting) => (
                  <Suspense fallback={waiting}>
                    <SetupChecklistCard attempt={attempt} />
                  </Suspense>
                )}
              </RetryOnFailure>
            </div>
          </PhoneFold>
        </div>
      )}
      today={() => <StaffToday tenantId={tenantId} refreshKey={refreshKey} />}
      whatNext={(context) =>
        tenantId ? (
          <PhoneFold
            key={tenantId}
            title="What to do next"
            note="Suggested next steps"
            id="what-next"
            data-present-hide="true"
            className="spark-dash-anchor print:hidden"
          >
            <DeferredReportBand minHeight={450}>
              <Suspense fallback={<div style={{ minHeight: 450 }} aria-hidden="true" />}>
                <WhatToDoNext context={context} />
              </Suspense>
            </DeferredReportBand>
          </PhoneFold>
        ) : null
      }
      staffOnly={(context) => (
        <Suspense fallback={null}>
          <StaffResults context={context} />
        </Suspense>
      )}
    />
  );
};

/**
 * Until we know who is signed in, show neither page: a client must never
 * load, or even briefly see, the staff one. The top bar sends a client on to
 * /client-dashboard, so building their page here would only draw it twice.
 */
const DashboardForRole: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { isClient } = useSparkRole();
  return !user || isClient ? <DashboardSkeleton /> : <StaffDashboard />;
};

export default function DashboardIndex() {
  return (
    <Layout>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardForRole />
      </Suspense>
    </Layout>
  );
}

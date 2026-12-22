import { FieldReliabilityCard } from "@/components/dashboard/FieldReliabilityCard";
import { DemoCompletionCard } from "@/components/dashboard/DemoCompletionCard";
import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import environment from "@/api/relay/environment";
import { clearGraphQLQueryCache } from "@/api/relay/queryResponseCache";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import ClockSummaryCard from "@/components/dashboard/ClockSummaryCard";
import TodayAttentionPanels, {
  OnTheSheets,
  StartsTodayPanel,
} from "@/components/dashboard/TodayAttentionPanels";
import AdminWorkQueue from "@/components/dashboard/AdminWorkQueue";
import StaffingGlanceCard from "@/components/dashboard/StaffingGlanceCard";
import SetupChecklistCard from "@/components/dashboard/SetupChecklistCard";
import { UpcomingLowStockShiftsQuery } from "@/api/queries/UpcomingLowStockShiftsQuery";
import type { UpcomingLowStockShiftsQuery as UpcomingLowStockShiftsQueryType } from "@api/queries/__generated__/UpcomingLowStockShiftsQuery.graphql";
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import type { LowStockShiftItem } from "@/components/pages/today/lowStockGuardrail";

const loadInsightsBody = () =>
  import("@/components/pages/insights/SparkInsights").then((m) => ({
    default: m.InsightsBody,
  }));
const LazyInsightsBody = lazy(loadInsightsBody);
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import { DashboardSkeleton, PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { InkSwitch } from "@/motion/InkSwitch";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { BrandViewSwitch } from "@/components/brandGroup/BrandViewSwitch";
import { useBrandView } from "@/components/brandGroup/useBrandView";

const LazyBrandComparePanel = lazy(
  () => import("@/components/brandGroup/BrandCompare"),
);
import {
  readOpsAnalyticsCollapsed,
  writeOpsAnalyticsCollapsed,
} from "./opsCockpitHelpers";
import { useQuietRefresh } from "./useQuietRefresh";

const CompactSkeletonStrip: React.FC<{ height: number; label: string }> = ({
  height,
  label,
}) => (
  <div
    className="spark-card p-3.5 space-y-2"
    style={{ minHeight: height }}
    aria-busy="true"
    aria-label={label}
  >
    <div className="skeleton-block" style={{ height: 10, width: 112 }} />
    <div
      className="skeleton-block"
      style={{ height: Math.max(24, height - 48), width: "100%" }}
    />
  </div>
);

const OpsLowStockGuardrailSlot: React.FC<{
  tenantId: string | null;
  refreshKey?: number;
}> = ({ tenantId, refreshKey = 0 }) => {
  const lowStockData = useLazyLoadQuery<UpcomingLowStockShiftsQueryType>(
    UpcomingLowStockShiftsQuery,
    { tenantId: tenantId || null, hours: 72 },
    {
      fetchPolicy: refreshKey > 0 ? "store-and-network" : "store-or-network",
      fetchKey: refreshKey,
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

/**
 * Ops home — due recaps, clock, what needs you, then program
 * performance (pace / KPIs / map) on the same page, with a compact header
 * Ops-only cockpit toggle for peak weekend dispatch.
 */
function DashboardInner() {
  const { user, tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const { program, choose } = useDashboardProgram(torch);
  const { isClient, isAdmin } = useSparkRole();
  const { view, choose: chooseView } = useBrandView();
  const comparing = view === "compare" && !!tenantId;

  const [opsRefreshKey, setOpsRefreshKey] = useState(0);
  const [analyticsCollapsed, setAnalyticsCollapsed] = useState<boolean>(() =>
    readOpsAnalyticsCollapsed(),
  );
  // Defer below-the-fold Program Analytics (6+ heavy Relay queries + Chart.js)
  // until `#performance` nears the viewport, the user clicks `Performance ↓` /
  // `Expand Program Analytics`, or initial Ops Triage + Live Clock settle.
  const [insightsUnlocked, setInsightsUnlocked] = useState<boolean>(
    () => isClient || typeof IntersectionObserver === "undefined",
  );
  const performanceGateRef = useRef<HTMLDivElement | null>(null);

  const setCollapsedPersisted = useCallback((next: boolean) => {
    setAnalyticsCollapsed(next);
    writeOpsAnalyticsCollapsed(next);
    if (!next) {
      setInsightsUnlocked(true);
      void loadInsightsBody().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (comparing || (!isClient && analyticsCollapsed) || insightsUnlocked) {
      return;
    }
    const unlock = () => {
      setInsightsUnlocked(true);
    };
    const node = performanceGateRef.current;
    let observer: IntersectionObserver | null = null;
    if (node && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            unlock();
            observer?.disconnect();
          }
        },
        { rootMargin: "350px 0px" },
      );
      observer.observe(node);
    }
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const idleId = window.requestIdleCallback(unlock, { timeout: 3500 });
      return () => {
        observer?.disconnect();
        window.cancelIdleCallback?.(idleId);
      };
    }
    const timer = globalThis.setTimeout(unlock, 2200);
    return () => {
      observer?.disconnect();
      globalThis.clearTimeout(timer);
    };
  }, [comparing, isClient, analyticsCollapsed, insightsUnlocked]);

  const jumpToPerformance = useCallback(() => {
    setInsightsUnlocked(true);
    void loadInsightsBody().catch(() => {});
    if (analyticsCollapsed) {
      setCollapsedPersisted(false);
      requestAnimationFrame(() => {
        document
          .getElementById("performance")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      return;
    }
    document
      .getElementById("performance")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [analyticsCollapsed, setCollapsedPersisted]);

  const linkedSheetUrl = tenantId
    ? (() => {
        try {
          return (
            localStorage.getItem(`@spark.linkedSheet.url/${tenantId}`) ?? ""
          );
        } catch {
          return "";
        }
      })()
    : "";

  const showOpsOnlySwitch = !comparing && !isClient && program !== "field";

  const refreshOps = useCallback(() => {
    clearGraphQLQueryCache();
    void refreshSidebarCounts(environment, tenantId);
    React.startTransition(() => setOpsRefreshKey((k) => k + 1));
  }, [tenantId]);
  useQuietRefresh(showOpsOnlySwitch, refreshOps);

  return (
    <div className="spark-dash spark-scale">
      <div className="spark-dash-top space-y-4 lg:space-y-5">
        <SparkPageHeader
          title="Dashboard"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <BrandViewSwitch
                tenantId={tenantId}
                view={view}
                onChange={chooseView}
              />
              {torch && !comparing ? (
                <DashboardProgramSwitch program={program} onChange={choose} />
              ) : null}
              {linkedSheetUrl ? (
                <a
                  href={linkedSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-[8px] text-sm font-semibold inline-flex items-center gap-1.5"
                  style={{
                    background: "rgba(95,184,239,0.10)",
                    color: "var(--spark-sky)",
                    border: "1px solid rgba(95,184,239,0.35)",
                    textDecoration: "none",
                  }}
                  title="Open the brand's linked Google Sheet in a new tab"
                >
                  Sheet
                  <ArrowUpRight size={14} strokeWidth={1.75} />
                </a>
              ) : null}
              {showOpsOnlySwitch ? (
                <InkSwitch
                  checked={analyticsCollapsed}
                  onChange={(next) => setCollapsedPersisted(next)}
                  label="Ops-only"
                  ariaLabel="Collapse program analytics for zero-scroll ops cockpit"
                  className="text-xs font-medium px-1"
                />
              ) : null}
              {comparing ? null : (
                <button
                  type="button"
                  onClick={jumpToPerformance}
                  className="px-3 py-1.5 rounded-[8px] text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  Performance
                  <ArrowDown size={14} strokeWidth={1.75} />
                </button>
              )}
            </div>
          }
        />

        {comparing && tenantId ? (
          <Suspense fallback={<PanelSkeleton label="Loading portfolio" />}>
            <LazyBrandComparePanel tenantId={tenantId} canManageAccess={isAdmin} />
          </Suspense>
        ) : (
          <>
            {program === "field" ? null : (
              <div
                id="ops-triage"
                className="space-y-3 lg:space-y-3.5"
                style={{ scrollMarginTop: 84 }}
              >
                {!isClient ? (
                  <AdminWorkQueue refreshTick={opsRefreshKey} />
                ) : (
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={<PanelSkeleton label="Loading today's attention" />}
                    >
                      <TodayAttentionPanels
                        key={opsRefreshKey}
                        staff={false}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {user && isAdmin && !isClient ? (
                  <ErrorBoundary fallback={null}>
                    <Suspense fallback={null}>
                      <OpsLowStockGuardrailSlot
                        tenantId={tenantId || null}
                        refreshKey={opsRefreshKey}
                      />
                    </Suspense>
                  </ErrorBoundary>
                ) : null}
              </div>
            )}

            {isAdmin ? (
              <div data-testid="ops-setup-checklist-slot">
                <Suspense
                  fallback={
                    <CompactSkeletonStrip
                      height={56}
                      label="Loading workspace setup status"
                    />
                  }
                >
                  <SetupChecklistCard key={String(tenantId ?? "")} />
                </Suspense>
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* Today's working detail. Below the panels on a laptop; a second
          column beside the whole page on a wide monitor, where the page
          used to leave the right third of the screen empty. */}
      {comparing || program === "field" || isClient ? null : (
        <div
          id="live-clock"
          className="spark-dash-rail space-y-4 lg:space-y-5"
          style={{ scrollMarginTop: 84 }}
        >
          {user && !isClient ? (
            <ErrorBoundary fallback={null}>
              <Suspense
                fallback={
                  <CompactSkeletonStrip
                    height={110}
                    label="Loading today's shifts"
                  />
                }
              >
                <StartsTodayPanel
                  refreshKey={opsRefreshKey}
                  tenantId={tenantId || null}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}
          {isAdmin ? (
            <ErrorBoundary fallback={null}>
              <Suspense
                fallback={
                  <CompactSkeletonStrip
                    height={110}
                    label="Loading live sheet status"
                  />
                }
              >
                <OnTheSheets
                  refreshKey={opsRefreshKey}
                  tenantId={tenantId || null}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}
          <div id="ops-staffing" className="empty:hidden flex flex-col gap-4 lg:gap-5" style={{ scrollMarginTop: 84 }}>
            <ErrorBoundary fallback={null}>
              <Suspense
                fallback={
                  <CompactSkeletonStrip
                    height={140}
                    label="Loading staffing coverage"
                  />
                }
              >
                <StaffingGlanceCard key={opsRefreshKey} />
              </Suspense>
            </ErrorBoundary>
            {isAdmin && !isClient ? (
              <ErrorBoundary fallback={null}>
                <Suspense
                  fallback={
                    <CompactSkeletonStrip height={132} label="Loading reliability" />
                  }
                >
                  <FieldReliabilityCard key={opsRefreshKey} />
                </Suspense>
              </ErrorBoundary>
            ) : null}
            {isAdmin && !isClient ? (
              <ErrorBoundary fallback={null}>
                <Suspense
                  fallback={
                    <CompactSkeletonStrip height={180} label="Loading demo completion" />
                  }
                >
                  <DemoCompletionCard key={opsRefreshKey} />
                </Suspense>
              </ErrorBoundary>
            ) : null}
          </div>
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <CompactSkeletonStrip height={132} label="Loading check-ins" />
              }
            >
              <ClockSummaryCard />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}

      {comparing ? null : (
        <div className="spark-dash-rest">
          {!isClient && analyticsCollapsed ? (
            <section
              id="performance"
              aria-label="Program analytics collapsed"
              className="spark-card px-5 py-4 flex items-center justify-between gap-3 flex-wrap"
              style={{ scrollMarginTop: 84 }}
            >
              <div>
                <p className="text-sm font-semibold">
                  Program analytics tucked · Ops-only cockpit active
                </p>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Keeps live shift triage, staffing coverage, and check-ins
                  zero-scroll during active dispatch.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollapsedPersisted(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                Expand Program Analytics
                <ArrowDown size={13} strokeWidth={2} />
              </button>
            </section>
          ) : insightsUnlocked ? (
            <Suspense fallback={<DashboardSkeleton />}>
              <LazyInsightsBody embedded />
            </Suspense>
          ) : (
            <div
              id="performance"
              ref={performanceGateRef}
              style={{ scrollMarginTop: 84 }}
            >
              <DashboardSkeleton />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function DashboardIndex() {
  return (
    <Layout>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardInner />
      </Suspense>
    </Layout>
  );
}

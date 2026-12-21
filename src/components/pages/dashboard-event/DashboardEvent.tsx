import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import environment from "@/api/relay/environment";
import { clearGraphQLQueryCache } from "@/api/relay/queryResponseCache";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import useSidebarCounts, { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import ClockSummaryCard from "@/components/dashboard/ClockSummaryCard";
import TodayAttentionPanels, {
  OnTheSheets,
} from "@/components/dashboard/TodayAttentionPanels";
import TodayAttentionStrip from "@/components/dashboard/TodayAttentionStrip";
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
const LazyCrossTenantOpsTriageStrip = lazy(
  () => import("@/components/dashboard/CrossTenantOpsTriageStrip"),
);
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import { DashboardSkeleton, PanelSkeleton } from "@/layout/PageSkeletons";
import { SparkKpiLockup } from "@/shared/SparkStatBlocks";
import { attentionSnapshotKpis } from "@/shared/sparkStat";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { InkSwitch } from "@/motion/InkSwitch";
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  RefreshCw,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router";
import { BrandViewSwitch } from "@/components/brandGroup/BrandViewSwitch";
import { useBrandView } from "@/components/brandGroup/useBrandView";

const LazyBrandComparePanel = lazy(
  () => import("@/components/brandGroup/BrandCompare"),
);
import {
  readOpsAnalyticsCollapsed,
  writeOpsAnalyticsCollapsed,
  type OpsJumpSectionId,
} from "./opsCockpitHelpers";

const FRESHNESS_TICK_MS = 30_000;

/**
 * Formats relative freshness copy for the Admin Ops live status strip:
 * `< 45s` -> "Updated just now", `60s` -> "Updated 1m ago", `300s` -> "Updated 5m ago".
 */
// eslint-disable-next-line react-refresh/only-export-components
export function formatOpsFreshnessLabel(elapsedSeconds: number): string {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 45) {
    return "Updated just now";
  }
  const mins = Math.max(1, Math.floor(elapsedSeconds / 60));
  if (mins < 60) {
    return `Updated ${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  return `Updated ${hours}h ago`;
}

type OpsStatusJumpTargetId = OpsJumpSectionId | "ops-staffing";

const OPS_STATUS_JUMPS: ReadonlyArray<{
  key: "triage" | "staffing" | "clock" | "analytics";
  label: string;
  targetId: OpsStatusJumpTargetId;
  icon: ComponentType<{
    size?: number;
    strokeWidth?: number;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
}> = [
  { key: "triage", label: "Triage", targetId: "ops-triage", icon: Activity },
  { key: "staffing", label: "Staffing", targetId: "ops-staffing", icon: Users },
  { key: "clock", label: "Clock", targetId: "live-clock", icon: Clock },
  { key: "analytics", label: "Analytics", targetId: "performance", icon: BarChart3 },
];

/**
 * Compact priority-glance card: pending approvals (SLA), recaps due,
 * upcoming 14d, unread alerts. Tremor lockups + CountReel; orange only
 * when attention-worthy. DashWind-ish band spacing.
 *
 * Sourced from useSidebarCounts so tracker / approvals / recaps-due
 * share the sidebar's server scalars — no extra 2,000-row fetch.
 */
const TodaysSnapshot: React.FC = () => {
  const navigate = useNavigate();
  const counts = useSidebarCounts();
  const { tenantSlug, tenantMeta } = useAuthStore();
  const showMissing = showsMissingRecaps(
    tenantSlug,
    tenantMeta?.requestUrlName,
  );
  const allTiles = attentionSnapshotKpis({
    ...counts,
    showMissingRecaps: showMissing,
  });
  const opsClear =
    counts.approvals === 0 &&
    counts.approvalsSlaBreach === 0 &&
    (!showMissing || counts.recapsDue === 0);
  const visibleTiles = opsClear
    ? allTiles.filter((t) => t.label !== "Recaps due")
    : allTiles;

  if (visibleTiles.length === 0 && !opsClear) return null;

  const activeRequestsMetaLink =
    counts.tracker > 0 ? (
      <button
        type="button"
        data-testid="ops-active-requests-meta"
        onClick={() => navigate("/requests/list")}
        className="text-xs font-medium tab-num inline-flex items-center gap-1 cursor-pointer transition-colors hover:underline"
        style={{
          color: "var(--spark-text-meta)",
          background: "transparent",
          border: "none",
          padding: 0,
        }}
        title="View all active requests in Master Tracker"
      >
        <span>Active requests: {counts.tracker.toLocaleString()}</span>
        <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
      </button>
    ) : null;

  if (opsClear && counts.upcoming === 0 && counts.alertsUnread === 0) {
    return (
      <div
        data-testid="ops-clear-inline-strip"
        className="flex flex-wrap items-center justify-between gap-2 py-0.5 text-xs"
      >
        <span
          className="inline-flex items-center gap-1.5 font-medium"
          style={{ color: "var(--spark-ok-ink)" }}
        >
          <CheckCircle2 size={13.5} strokeWidth={1.85} aria-hidden="true" />
          Recaps &amp; approvals clear
        </span>
        {activeRequestsMetaLink}
      </div>
    );
  }

  return (
    <div
      className="spark-card px-4 py-3.5"
      data-testid="needs-you-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="spark-kpi-label">Needs you</p>
          {opsClear ? (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              <CheckCircle2 size={13} strokeWidth={1.75} />
              Recaps &amp; approvals clear
            </span>
          ) : null}
        </div>
        {activeRequestsMetaLink}
      </div>
      <div className="spark-stat-band-grid">
        {visibleTiles.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => navigate(t.to)}
            className="text-left transition cursor-pointer"
            style={{ background: "transparent", border: "none", padding: 0 }}
          >
            <SparkKpiLockup {...t} />
          </button>
        ))}
      </div>
    </div>
  );
};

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
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(() => Date.now());
  const [freshnessNowMs, setFreshnessNowMs] = useState<number>(() => Date.now());
  const [refreshingOps, setRefreshingOps] = useState(false);
  const refreshSpinTimerRef = useRef<number | null>(null);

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

  useEffect(() => {
    if (!showOpsOnlySwitch) return;
    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      setFreshnessNowMs(Date.now());
    };
    const intervalId = window.setInterval(tick, FRESHNESS_TICK_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") setFreshnessNowMs(Date.now());
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [showOpsOnlySwitch]);

  useEffect(() => {
    return () => {
      if (refreshSpinTimerRef.current !== null) {
        window.clearTimeout(refreshSpinTimerRef.current);
      }
    };
  }, []);

  const handleOpsRefresh = useCallback(() => {
    const now = Date.now();
    clearGraphQLQueryCache();
    void refreshSidebarCounts(environment, tenantId);
    setRefreshingOps(true);
    React.startTransition(() => {
      setOpsRefreshKey((k) => k + 1);
      setLastUpdatedAt(now);
      setFreshnessNowMs(now);
    });
    if (refreshSpinTimerRef.current !== null) {
      window.clearTimeout(refreshSpinTimerRef.current);
    }
    refreshSpinTimerRef.current = window.setTimeout(() => {
      setRefreshingOps(false);
      refreshSpinTimerRef.current = null;
    }, 650);
  }, [tenantId]);

  const scrollToOpsSection = useCallback(
    (targetId: OpsStatusJumpTargetId) => {
      if (targetId === "performance") {
        jumpToPerformance();
        return;
      }
      document
        .getElementById(targetId)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [jumpToPerformance],
  );

  const freshnessLabel = formatOpsFreshnessLabel(
    Math.max(0, Math.floor((freshnessNowMs - lastUpdatedAt) / 1000)),
  );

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

        {showOpsOnlySwitch ? (
          <section
            data-testid="ops-live-freshness-bar"
            aria-label="Live ops status"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[10px]"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="spark-live-clock-dot" aria-hidden="true" />
              <span
                data-testid="ops-freshness-label"
                className="text-xs font-medium tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {freshnessLabel}
              </span>
              <button
                type="button"
                data-testid="ops-refresh-btn"
                onClick={handleOpsRefresh}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.06)] active:scale-[0.98]"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
                title="Refresh live ops triage, staffing, and clock without reloading"
              >
                <RefreshCw
                  size={12}
                  strokeWidth={1.9}
                  className={refreshingOps ? "animate-spin" : ""}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto sm:flex-wrap pb-0.5 sm:pb-0">
              {OPS_STATUS_JUMPS.map((jump) => {
                const Icon = jump.icon;
                return (
                  <button
                    key={jump.key}
                    type="button"
                    data-testid={`ops-jump-${jump.key}`}
                    onClick={() => scrollToOpsSection(jump.targetId)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.06)] active:scale-[0.98]"
                    style={{
                      background: "transparent",
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <Icon size={12} strokeWidth={1.85} aria-hidden="true" />
                    <span>{jump.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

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
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={
                        <div
                          data-testid="ops-triage-strip-skeleton"
                          className="skeleton-block h-[52px] w-full rounded-xl"
                          aria-busy="true"
                          aria-label="Loading ops triage"
                        />
                      }
                    >
                      <LazyCrossTenantOpsTriageStrip
                        refreshTick={opsRefreshKey}
                      />
                    </Suspense>
                  </ErrorBoundary>
                ) : null}
                <Suspense
                  fallback={
                    <CompactSkeletonStrip
                      height={92}
                      label="Loading priority counts"
                    />
                  }
                >
                  <TodaysSnapshot />
                </Suspense>

                {!isClient ? <TodayAttentionStrip /> : null}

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

                <ErrorBoundary fallback={null}>
                  <Suspense
                    fallback={<PanelSkeleton label="Loading today's attention" />}
                  >
                    <TodayAttentionPanels
                      key={opsRefreshKey}
                      staff={!isClient}
                    />
                  </Suspense>
                </ErrorBoundary>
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
                  key={opsRefreshKey}
                  tenantId={tenantId || null}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}
          <div id="ops-staffing" className="empty:hidden" style={{ scrollMarginTop: 84 }}>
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
          </div>
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <CompactSkeletonStrip height={132} label="Loading check-ins" />
              }
            >
              <ClockSummaryCard key={opsRefreshKey} />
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

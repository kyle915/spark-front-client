/**
 * Per-tenant client dashboard — focused view for brand stakeholders.
 *
 * Lives at /client-dashboard (and /client). Answers:
 *   1. What's happening ahead (7 / 30 / 90 days)?
 *   2. Approvals + account map
 *   3. Program performance (pace / KPIs) — Performance tab only
 *
 * Overview stays scannable: program last-30-days beside weekly summary,
 * then week-ahead and store cards. Performance embeds InsightsBody.
 * Approvals / map lazy-load. Legacy /insights redirects here (#performance).
 */

import ClientProgramSnapshot from "./ClientProgramSnapshot";
import ClientFieldProofStrip from "./ClientFieldProofStrip";
import ClientWelcomeBanner from "./ClientWelcomeBanner";
import HappeningTodayBanner from "./HappeningTodayBanner";
import ProgramPacingBar from "./ProgramPacingBar";
import ShelfOosRadarCard from "@/components/reports/ShelfOosRadarCard";
import {
  readClientDashboardTabFromHash,
  resolveClientDashboardLegacyHash,
  type ClientDashboardTabKey,
} from "./clientDashboardNav";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { fetchQuery, useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import environment from "@/api/relay/environment";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkSheet from "@/shared/SparkSheet";
import Layout from "@/layout/Layout";
import { DashboardSkeleton, PanelSkeleton } from "@/layout/PageSkeletons";
import { useAuthStore } from "@/store/authStore";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import { TenantRequestsRollupQuery } from "@/api/queries/TenantRequestsRollupQuery";
import type { TenantRequestsRollupQuery as TenantRequestsRollupQueryType } from "@api/queries/__generated__/TenantRequestsRollupQuery.graphql";

import WeeklySummaryCard from "@/components/ai/WeeklySummaryCard";
import StoreInsightsCards from "@/components/ai/StoreInsightsCards";
import { requestDateKey } from "@/lib/requestDateKey";
import type { RankedRetailer } from "@/components/pages/client-dashboard/topRetailers";
import ErrorBoundary from "@/components/ErrorBoundary";
import { buildTrackerUrlParams } from "@/requests/masterTrackerFilters";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { TerritoryScopeBadge } from "@/shared/TerritoryScopeBadge";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import {
  BrandComparePanel,
  BrandViewSwitch,
} from "@/components/brandGroup/BrandCompare";
import { useBrandView } from "@/components/brandGroup/useBrandView";
import { CountReel } from "@/motion/CountReel";
import { ConsumersPerWeekTrend } from "@/components/charts/ConsumerCharts";

const loadInsightsModule = () =>
  import("@/components/pages/insights/SparkInsights");
const loadClientApprovalsModule = () =>
  import("@/components/pages/approvals/SparkClientApprovals");

const InsightsBody = lazy(() =>
  loadInsightsModule().then((m) => ({
    default: m.InsightsBody,
  })),
);

const ClientApprovalsBody = lazy(() =>
  loadClientApprovalsModule().then((m) => ({
    default: m.ClientApprovalsBody,
  })),
);

type TabKey = ClientDashboardTabKey;
type AheadHorizon = 7 | 30 | 90;

const readTabFromHash = (): TabKey => readClientDashboardTabFromHash();

type DayBucket = {
  key: string; // YYYY-MM-DD
  label: string; // "Mon May 26"
  count: number;
  /** Inclusive YYYY-MM-DD bounds this bucket counts — tracker drill-down. */
  startDate: string;
  endDate: string;
};

// ────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const fmtDayLabel = (d: Date) =>
  d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

const dayKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const isoDay = (d: Date) => dayKey(d);

const WeekAheadPanel: React.FC<{
  tenantId: string | null;
  horizonDays: AheadHorizon;
  onHorizonDays: (days: AheadHorizon) => void;
  dateWindow: { startDate: string; endDate: string };
  torch: boolean;
}> = ({ tenantId, horizonDays, onHorizonDays, dateWindow }) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const rollupData = useLazyLoadQuery<TenantRequestsRollupQueryType>(
    TenantRequestsRollupQuery,
    {
      tenantId: tenantId || null,
      startDate: dateWindow.startDate,
      endDate: dateWindow.endDate,
      dateField: "date",
      ...territoryArgs,
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: `${tenantId ?? ""}|${horizonDays}|${dateWindow.startDate}|${scope.states.join(",")}|${scope.chains.join(",")}`,
    },
  );
  const rollup = rollupData.tenantRequestsRollup;

  // Bucket strategy: daily for 7d, weekly for 30d, monthly for 90d.
  const aheadBuckets: DayBucket[] = useMemo(() => {
    const today = startOfDay(new Date());
    const buckets: DayBucket[] = [];
    const horizonEnd = new Date(today);
    horizonEnd.setDate(today.getDate() + horizonDays - 1);
    if (horizonDays === 7) {
      for (let i = 0; i < 7; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        buckets.push({
          key: dayKey(d),
          label: fmtDayLabel(d),
          count: 0,
          startDate: dayKey(d),
          endDate: dayKey(d),
        });
      }
    } else if (horizonDays === 30) {
      for (let w = 0; w < 5; w++) {
        const start = new Date(today);
        start.setDate(today.getDate() + w * 7);
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        // Last weekly bucket is partial — clamp to the counted horizon.
        const clampedEnd = end > horizonEnd ? horizonEnd : end;
        buckets.push({
          key: `w${w}-${dayKey(start)}`,
          label: `${start.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
          count: 0,
          startDate: dayKey(start),
          endDate: dayKey(clampedEnd),
        });
      }
    } else {
      for (let m = 0; m < 3; m++) {
        const start = new Date(today.getFullYear(), today.getMonth() + m, 1);
        const monthEnd = new Date(
          today.getFullYear(),
          today.getMonth() + m + 1,
          0,
        );
        // Clamp to the counted horizon (today → today+horizon-1) so the
        // drill-down shows exactly the events this bucket counted.
        const clampedStart = start < today ? today : start;
        const clampedEnd = monthEnd > horizonEnd ? horizonEnd : monthEnd;
        buckets.push({
          key: `m-${start.getFullYear()}-${start.getMonth()}`,
          label: start.toLocaleDateString("en-US", { month: "short" }),
          count: 0,
          startDate: dayKey(clampedStart),
          endDate: dayKey(clampedEnd),
        });
      }
    }
    const endExclusive = new Date(today);
    endExclusive.setDate(today.getDate() + horizonDays);
    for (const dayRow of rollup.byDay) {
      const k = requestDateKey(dayRow.date);
      if (!k || dayRow.count <= 0) continue;
      const [y, mo, d] = k.split("-").map(Number);
      const ms = new Date(y, mo - 1, d).getTime();
      if (!Number.isFinite(ms)) continue;
      if (ms < today.getTime() || ms >= endExclusive.getTime()) continue;
      if (horizonDays === 7) {
        const slot = buckets.find((b) => b.key === k);
        if (slot) slot.count += dayRow.count;
      } else if (horizonDays === 30) {
        const dayOffset = Math.floor(
          (ms - today.getTime()) / (24 * 60 * 60 * 1000),
        );
        const wi = Math.min(4, Math.max(0, Math.floor(dayOffset / 7)));
        buckets[wi].count += dayRow.count;
      } else {
        const mi = Math.min(
          2,
          Math.max(0, (y - today.getFullYear()) * 12 + (mo - 1 - today.getMonth())),
        );
        buckets[mi].count += dayRow.count;
      }
    }
    return buckets;
  }, [rollup.byDay, horizonDays]);

  // Top retailers in the selected horizon (server-grouped, no row cap).
  const topRetailers: RankedRetailer[] = useMemo(
    () =>
      rollup.topRetailers
        .filter((r) => {
          const trimmed = r.name.trim();
          return Boolean(trimmed) && !["—", "–", "-", "−"].includes(trimmed) && r.count > 0;
        })
        .slice(0, 5)
        .map((r) => ({
          key: r.name.trim().toLowerCase(),
          name: r.name.trim(),
          count: r.count,
        })),
    [rollup.topRetailers],
  );

  const maxWeekCount = Math.max(1, ...aheadBuckets.map((b) => b.count));
  const totalThisWeek = aheadBuckets.reduce((s, b) => s + b.count, 0);
  const trackerWhen =
    horizonDays === 7 ? "next7" : horizonDays === 30 ? "next30" : "next90";
  return (
    <>
      {/* Month-ahead bars */}
      <div className="spark-card spark-stat-band">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="spark-kpi-label">
            Coming up in the next {horizonDays} days ·{" "}
            <CountReel value={totalThisWeek} /> {totalThisWeek === 1 ? "event" : "events"}
          </p>
          <div className="flex items-center gap-2">
            <div className="pill-group" role="group" aria-label="Schedule horizon">
              {([7, 30, 90] as AheadHorizon[]).map((d) => {
                const warmHorizon = () => {
                  if (d === horizonDays) return;
                  const today = startOfDay(new Date());
                  const end = new Date(today);
                  end.setDate(today.getDate() + d);
                  void fetchQuery<TenantRequestsRollupQueryType>(
                    environment,
                    TenantRequestsRollupQuery,
                    {
                      tenantId: tenantId || null,
                      startDate: isoDay(today),
                      endDate: isoDay(end),
                      dateField: "date",
                      ...territoryArgs,
                    },
                  )
                    .toPromise()
                    .catch(() => {});
                };
                return (
                  <button
                    key={d}
                    type="button"
                    onPointerEnter={warmHorizon}
                    onFocus={warmHorizon}
                    onClick={() => onHorizonDays(d)}
                    className={`pill-btn !py-1 !px-2.5 !text-xs ${horizonDays === d ? "on" : ""}`}
                  >
                    {d}d
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(`/requests/list?when=${trackerWhen}`)
              }
              className="text-xs font-medium px-2.5 py-1.5 rounded-[8px] transition"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: "transparent",
              }}
            >
              Open tracker
            </button>
          </div>
        </div>
        <div
          className={`grid gap-2 items-end ${
            horizonDays === 7
              ? "grid-cols-7"
              : horizonDays === 30
                ? "grid-cols-5"
                : "grid-cols-3"
          }`}
        >
          {aheadBuckets.map((b) => {
            // A slim bar up to 56px tall. Scaled to the busiest week, so one
            // event in the only busy week no longer paints a solid block.
            const barHeight = b.count > 0 ? Math.max(6, (b.count / maxWeekCount) * 56) : 3;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => {
                  const params = buildTrackerUrlParams(
                    new URLSearchParams(),
                    {
                      dateRange: "custom",
                      customRange: {
                        startDate: b.startDate,
                        endDate: b.endDate,
                      },
                    },
                  );
                  navigate(`/requests/list?${params.toString()}`);
                }}
                aria-label={`${b.count} event${b.count === 1 ? "" : "s"} · ${b.label} (${b.startDate} to ${b.endDate}). View in Master Tracker`}
                title={`${b.count} event${b.count === 1 ? "" : "s"} — view in Master Tracker`}
                className="flex flex-col items-stretch gap-2 rounded-md text-left transition hover:opacity-80 focus-visible:outline-2"
                style={{ background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
              >
                <div
                  className="flex items-end justify-center"
                  style={{ height: 56 }}
                  title={`${b.count} event${b.count === 1 ? "" : "s"}`}
                >
                  <div
                    style={{
                      width: "min(44px, 60%)",
                      height: barHeight,
                      borderRadius: 4,
                      background:
                        b.count > 0
                          ? "rgba(var(--spark-ink-rgb),0.82)"
                          : "rgba(var(--spark-ink-rgb),0.12)",
                    }}
                  />
                </div>
                <div className="text-center">
                  <p
                    className="tab-num text-sm font-bold"
                    style={{
                      color:
                        b.count > 0
                          ? "var(--spark-text)"
                          : "rgba(var(--spark-ink-rgb),0.35)",
                    }}
                  >
                    {b.count}
                  </p>
                  <p className="text-[12px]" style={{ color: "var(--spark-text-meta)" }}>
                    {b.label}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top retailers — only when something is scheduled. An empty card
          (and the old Quick links card beside it, which repeated the
          sidebar) took a third of the screen to say nothing. */}
      {topRetailers.length === 0 ? null : (
        <div className="spark-card spark-stat-band">
          <p className="spark-kpi-label mb-3">
            Top retailers · next {horizonDays} days
          </p>
          {(
            <ul className="space-y-2">
              {topRetailers.map((row) => (
                <li
                  key={row.key}
                  className="flex items-center justify-between gap-3 min-w-0"
                >
                  <span
                    className="text-sm truncate min-w-0"
                    style={
                      row.quiet
                        ? { color: "var(--spark-text-meta)" }
                        : undefined
                    }
                  >
                    {row.name}
                  </span>
                  <span
                    className="tab-num text-xs font-medium px-2 py-0.5 rounded-[6px] shrink-0 whitespace-nowrap"
                    style={{
                      color: row.quiet
                        ? "var(--spark-text-meta)"
                        : "var(--spark-text)",
                      background: row.quiet
                        ? "transparent"
                        : "var(--spark-surface-2)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    {row.count} {row.count === 1 ? "event" : "events"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
};

const ClientInner: React.FC = () => {
  const navigate = useNavigate();
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const { program, choose } = useDashboardProgram(torch);
  const counts = useSidebarCounts();
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const { view: brandView, choose: chooseBrandView } = useBrandView();

  // Active tab — Overview / Performance. Persists in the URL hash; legacy
  // #approvals / #map deep-links redirect cleanly to their dedicated routes.
  const [activeTab, setActiveTab] = useState<TabKey>(readTabFromHash);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const tabListRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [tabIndicator, setTabIndicator] = useState<{
    left: number;
    width: number;
    visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  const measureTabIndicator = useCallback(() => {
    const el = tabButtonRefs.current[activeTab];
    if (!el || el.offsetWidth <= 0) {
      setTabIndicator((prev) =>
        prev.visible ? { ...prev, visible: false } : prev,
      );
      return;
    }
    setTabIndicator({
      left: el.offsetLeft,
      width: el.offsetWidth,
      visible: true,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    measureTabIndicator();
  }, [measureTabIndicator, brandView]);

  useEffect(() => {
    const el = tabListRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureTabIndicator);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureTabIndicator]);

  useEffect(() => {
    const legacy = resolveClientDashboardLegacyHash(window.location.hash);
    if (legacy) {
      navigate(legacy, { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    const onHashChange = () => {
      const legacy = resolveClientDashboardLegacyHash(window.location.hash);
      if (legacy) {
        navigate(legacy, { replace: true });
        return;
      }
      setActiveTab(readTabFromHash());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [navigate]);
  const warmHubTab = useCallback(
    (next: TabKey) => {
      if (next === activeTab) return;
      if (next === "performance") {
        void loadInsightsModule();
        if (tenantId) {
          void import("@/lib/prefetchHotRelayData")
            .then((m) =>
              m.prefetchRouteDataOnIntent(environment, tenantId, "/reports", {
                isClient: true,
              }),
            )
            .catch(() => {});
        }
      }
    },
    [activeTab, tenantId],
  );

  const switchTab = (next: TabKey) => {
    setActiveTab(next);
    // Use replaceState — no extra back-stack entry per tab click; the
    // hashchange listener above keeps state in sync if someone
    // navigates via the URL bar.
    const url = new URL(window.location.href);
    url.hash = next === "overview" ? "" : next;
    window.history.replaceState(null, "", url.toString());
  };

  // Horizon: 7 / 30 / 90 days ahead. Defaults to month-ahead (30).
  // Intentionally NOT RequestsQuery first:2000 — that pulls products,
  // openShifts, nested location trees this page never renders.
  const [horizonDays, setHorizonDays] = useState<AheadHorizon>(30);

  const dateWindow = useMemo(() => {
    const today = startOfDay(new Date());
    const end = new Date(today);
    end.setDate(today.getDate() + horizonDays);
    return { startDate: isoDay(today), endDate: isoDay(end) };
  }, [horizonDays]);

  const brandLabel =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) ||
    tenantMeta?.requestUrlName;
  const hasLiveProgram =
    counts.tracker > 0 || counts.upcoming > 0 || counts.recapsDue > 0;

  return (
    <div className="space-y-5 w-full max-w-[1600px] spark-fade-in spark-scale">
      <div
        className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pb-2.5"
        style={{
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <SparkPageHeader
          eyebrow={brandLabel || "Your program"}
          title="Home"
        />
        <div className="flex flex-wrap items-center gap-2.5">
          {scope.active ? (
            <TerritoryScopeBadge
              scope={scope}
              onResetToNational={() => setTerritoryMode("national")}
            />
          ) : null}
          <BrandViewSwitch
            tenantId={tenantId}
            view={brandView}
            onChange={chooseBrandView}
          />
          {torch && brandView !== "compare" ? (
            <DashboardProgramSwitch program={program} onChange={choose} />
          ) : null}
          {brandView !== "compare" ? (
            <div
              ref={tabListRef}
              role="tablist"
              aria-label="Dashboard views"
              className={`spark-hub-tabs !border-b-0 ${tabIndicator.visible ? "has-hub-indicator " : ""}max-w-full overflow-x-auto spark-scroll-fade`}
            >
              {tabIndicator.visible ? (
                <span
                  aria-hidden="true"
                  className="spark-hub-indicator"
                  style={{
                    width: tabIndicator.width,
                    transform: `translateX(${tabIndicator.left}px)`,
                  }}
                />
              ) : null}
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "performance", label: "Performance" },
                ] as { key: TabKey; label: string }[]
              ).map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    ref={(node) => {
                      tabButtonRefs.current[t.key] = node;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onPointerEnter={() => warmHubTab(t.key)}
                    onFocus={() => warmHubTab(t.key)}
                    onClick={() => switchTab(t.key)}
                    className={`spark-hub-tab whitespace-nowrap ${active ? "is-active" : ""}`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      {brandView === "compare" && tenantId ? (
        <BrandComparePanel tenantId={tenantId} canManageAccess={false} />
      ) : (<>

      <ClientWelcomeBanner
        brandName={brandLabel}
        hasLiveProgram={hasLiveProgram}
      />

      {/* Tab content */}
      {activeTab === "overview" && (<>
        {tenantId ? (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <HappeningTodayBanner tenantId={tenantId} />
            </Suspense>
          </ErrorBoundary>
        ) : null}

        {counts.approvals > 0 ||
        counts.recapsDue > 0 ||
        counts.alertsUnread > 0 ? (
          <div
            role="region"
            aria-label="Items needing your attention"
            className="w-full rounded-[12px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              background:
                "color-mix(in srgb, var(--spark-orange) 6%, var(--spark-surface))",
              border:
                "1px solid color-mix(in srgb, var(--spark-orange) 34%, var(--spark-border))",
            }}
          >
            <div className="flex items-center gap-2.5 shrink-0">
              <span
                className="spark-live-pulse"
                aria-hidden
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  background: "var(--spark-orange)",
                  color: "var(--spark-orange)",
                }}
              />
              <span className="spark-kpi-delta is-attention font-semibold">
                Needs you
              </span>
            </div>
            <div className="flex flex-col sm:flex-row flex-1 sm:justify-end gap-2">
              {counts.approvals > 0 ? (
                <button
                  type="button"
                  onClick={() => setApprovalsOpen(true)}
                  className="spark-press flex items-center justify-between sm:justify-start text-left gap-3 rounded-[8px] px-3 py-1.5 cursor-pointer"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <span className="flex items-baseline gap-1.5 min-w-0">
                    <span className="spark-kpi-value spark-kpi-value-sm is-orange">
                      <CountReel value={counts.approvals} />
                    </span>
                    <span className="spark-kpi-label truncate">
                      approval{counts.approvals === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="spark-kpi-delta is-attention shrink-0 text-[11px]">
                    Review →
                  </span>
                </button>
              ) : null}
              {/* recapsDue is server-side (missing_recap_events): past/wrapped
                  only — upcoming scheduled activations are excluded. */}
              {counts.recapsDue > 0 ? (
                <button
                  type="button"
                  onClick={() => navigate("/recaps/list")}
                  className="spark-press flex items-center justify-between sm:justify-start text-left gap-3 rounded-[8px] px-3 py-1.5 cursor-pointer"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <span className="flex items-baseline gap-1.5 min-w-0">
                    <span className="spark-kpi-value spark-kpi-value-sm is-orange">
                      <CountReel value={counts.recapsDue} />
                    </span>
                    <span className="spark-kpi-label truncate">recaps due</span>
                  </span>
                  <span className="spark-kpi-delta is-attention shrink-0 text-[11px]">
                    Recaps →
                  </span>
                </button>
              ) : null}
              {counts.alertsUnread > 0 ? (
                <button
                  type="button"
                  onClick={() => navigate("/inbox")}
                  className="spark-press flex items-center justify-between sm:justify-start text-left gap-3 rounded-[8px] px-3 py-1.5 cursor-pointer"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <span className="flex items-baseline gap-1.5 min-w-0">
                    <span className="spark-kpi-value spark-kpi-value-sm is-orange">
                      <CountReel value={counts.alertsUnread} />
                    </span>
                    <span className="spark-kpi-label truncate">unread</span>
                  </span>
                  <span className="spark-kpi-delta is-attention shrink-0 text-[11px]">
                    Inbox →
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Wide desktop only (xl+): program snapshot left, weekly summary
            right — at lg the w-64 sidebar leaves too little content width
            for three KPI/photo columns beside a 280px summary. Narrower
            viewports stack. Empty right slot keeps the program card full
            width. */}
        <div className="grid grid-cols-1 gap-5 xl:gap-6 items-start xl:has-[.client-weekly-slot:not(:empty)]:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
          <div className="min-w-0 space-y-5">
            {tenantId ? (
              <Suspense fallback={<PanelSkeleton label="Loading your program" />}>
                <ClientProgramSnapshot tenantId={tenantId} />
              </Suspense>
            ) : null}
            {tenantId ? (
              <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
                  <ProgramPacingBar tenantId={tenantId} />
                </Suspense>
              </ErrorBoundary>
            ) : null}
          </div>
          {tenantId ? (
            <div className="client-weekly-slot min-w-0 xl:sticky xl:top-4 self-start">
              <WeeklySummaryCard
                tenantId={tenantId}
                forClient
                className="p-5 sm:p-6 xl:p-6"
              />
            </div>
          ) : null}
        </div>

        {tenantId ? (
          <div className="spark-editorial-divider">
            <span className="label-mini">Field proof &amp; shelf health</span>
          </div>
        ) : null}

        {tenantId ? (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <ClientFieldProofStrip tenantId={tenantId} />
            </Suspense>
          </ErrorBoundary>
        ) : null}

        {tenantId ? (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <ShelfOosRadarCard
                tenantId={tenantId}
                brandName={brandLabel}
              />
            </Suspense>
          </ErrorBoundary>
        ) : null}

        <div className="spark-editorial-divider">
          <span className="label-mini">Pace &amp; horizon</span>
        </div>

        {tenantId ? (
          <div className="spark-card p-5 sm:p-6">
            <ConsumersPerWeekTrend tenantId={tenantId} />
          </div>
        ) : null}

      {program === "field" ? null : (
        <Suspense fallback={<PanelSkeleton label="Loading the month ahead" />}>
          <WeekAheadPanel
            tenantId={tenantId ?? null}
            horizonDays={horizonDays}
            onHorizonDays={setHorizonDays}
            dateWindow={dateWindow}
            torch={torch}
          />
        </Suspense>
      )}

      {tenantId ? <StoreInsightsCards tenantId={tenantId} forClient /> : null}

      </>)}

      {activeTab === "performance" && (
        <section id="client-performance" className="space-y-4">
          <Suspense fallback={<DashboardSkeleton />}>
            <InsightsBody embedded omitNarration />
          </Suspense>
        </section>
      )}
      </>)}

      <SparkSheet
        open={approvalsOpen}
        onOpenChange={setApprovalsOpen}
        title="Approvals"
        eyebrow="NEEDS YOU"
      >
        <div className="p-4">
          <ErrorBoundary
            fallback={
              <SparkEmptyState
                title="Approvals couldn't load"
                body="The rest of your dashboard still works."
              />
            }
          >
            <Suspense fallback={<PanelSkeleton label="Loading approvals" />}>
              <ClientApprovalsBody />
            </Suspense>
          </ErrorBoundary>
        </div>
      </SparkSheet>
    </div>
  );
};

export default function SparkClientDashboard() {
  return (
    <Layout>
      <Suspense fallback={<DashboardSkeleton />}>
        <ClientInner />
      </Suspense>
    </Layout>
  );
}

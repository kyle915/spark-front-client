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

import ClientProgramSnapshot, {
  type ClientPurchaseIntentSummary,
} from "./ClientProgramSnapshot";
import ClientFieldProofStrip from "./ClientFieldProofStrip";
import ProgramPacingBar from "./ProgramPacingBar";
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
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useLocation, useNavigate } from "react-router";
import environment from "@/api/relay/environment";
import SparkEmptyState from "@/shared/SparkEmptyState";
import Layout from "@/layout/Layout";
import {
  DashboardSkeleton,
  PanelSkeleton,
  RecommendedActionsSkeleton,
} from "@/layout/PageSkeletons";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import { ClientHomeOverviewQuery } from "@/api/queries/ClientHomeOverviewQuery";
import type { ClientHomeOverviewQuery as ClientHomeOverviewQueryType } from "@api/queries/__generated__/ClientHomeOverviewQuery.graphql";
import { TenantRequestsRollupQuery } from "@/api/queries/TenantRequestsRollupQuery";
import type { TenantRequestsRollupQuery as TenantRequestsRollupQueryType } from "@api/queries/__generated__/TenantRequestsRollupQuery.graphql";
import {
  StageLiveActivityProbe,
  WeeklySummaryLiveProbe,
} from "./LiveActivityProbes";

import WeeklySummaryCard from "@/components/ai/WeeklySummaryCard";
import { requestDateKey } from "@/lib/requestDateKey";
import type { RankedRetailer } from "@/components/pages/client-dashboard/topRetailers";
import ErrorBoundary from "@/components/ErrorBoundary";
import { buildTrackerUrlParams } from "@/requests/masterTrackerFilters";
import SparkPageHeader from "@/shared/SparkPageHeader";
import PresentModeControl from "@/shared/PresentModeControl";
import { TerritoryScopeBadge } from "@/shared/TerritoryScopeBadge";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { useChannelLensStore } from "@/store/channelLensStore";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import {
  periodToClientHorizon,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import { BrandViewSwitch } from "@/components/brandGroup/BrandViewSwitch";
import { useBrandView } from "@/components/brandGroup/useBrandView";

const LazyBrandComparePanel = lazy(
  () => import("@/components/brandGroup/BrandCompare"),
);
const LazyFieldMarketingScorecard = lazy(
  () => import("@/field/FieldMarketingScorecard"),
);
import { CountReel } from "@/motion/CountReel";
import { LeafTabs } from "@/motion/LeafTabs";
import {
  ProgramPerformanceStage,
} from "@/components/charts/ProgramPerformanceStage";
import { ArrowRight, Check, ChevronDown, Link2 } from "lucide-react";
import {
  computeSnapshotHorizon,
  horizonComparisonShortLabel,
  lookaheadDaysForHorizon,
  retailerBarFillPct,
  SNAPSHOT_HORIZON_OPTIONS,
  type ClientAheadHorizon,
  type ClientSnapshotHorizon,
  type SnapshotHorizonWindow,
} from "./clientSnapshotHelpers";

const loadInsightsModule = () =>
  import("@/components/pages/insights/SparkInsights");
const loadProgramReportModule = () =>
  import("@/components/pages/reports/SparkReports");
const loadClientApprovalsModule = () =>
  import("@/components/pages/approvals/SparkClientApprovals");
const loadSparkSheet = () => import("@/shared/SparkSheet");

const SparkSheet = lazy(loadSparkSheet);
const BrandOnboardingProgressCard = lazy(
  () => import("./BrandOnboardingProgressCard"),
);
const HappeningTodayBanner = lazy(() => import("./HappeningTodayBanner"));
const ClientRecommendedActionsWorkbench = lazy(
  () => import("./ClientRecommendedActionsWorkbench"),
);

const InsightsBody = lazy(() =>
  loadInsightsModule().then((m) => ({
    default: m.InsightsBody,
  })),
);

const ProgramReportBody = lazy(() =>
  loadProgramReportModule().then((m) => ({
    default: m.ProgramReportBody,
  })),
);

const ClientApprovalsBody = lazy(() =>
  loadClientApprovalsModule().then((m) => ({
    default: m.ClientApprovalsBody,
  })),
);

type TabKey = ClientDashboardTabKey;

const CLIENT_HOME_TABS: readonly { key: TabKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "program-report", label: "Program Report" },
];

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

const dayKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const isoDay = (d: Date) => dayKey(d);

/**
 * Determines whether a brand workspace already has live program activity
 * (scheduled/completed activations, walk-ups, recaps, sampled consumers, or a
 * published weekly summary) so tall setup cards auto-collapse into a quiet
 * 1-line setup pill instead of hijacking active workspaces.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function hasLiveProgramSignals(signals: {
  tracker?: number;
  upcoming?: number;
  recapsDue?: number;
  done30d?: number;
  recapsNeedsReview?: number;
  pendingWalkups?: number;
  totalSampled?: number;
  eventsRun?: number;
  weeklySummary?: string | null;
}): boolean {
  return (
    (signals.tracker ?? 0) > 0 ||
    (signals.upcoming ?? 0) > 0 ||
    (signals.recapsDue ?? 0) > 0 ||
    (signals.done30d ?? 0) > 0 ||
    (signals.recapsNeedsReview ?? 0) > 0 ||
    (signals.pendingWalkups ?? 0) > 0 ||
    (signals.totalSampled ?? 0) > 0 ||
    (signals.eventsRun ?? 0) > 0 ||
    Boolean((signals.weeklySummary ?? "").trim())
  );
}

function parseClientHorizonParam(
  raw: string | null | undefined,
): ClientSnapshotHorizon | null {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "30d" || clean === "90d" || clean === "ytd") {
    return clean;
  }
  return null;
}

type ExecDatePreset = "mtd" | "qtd" | "ytd" | "full";

const EXEC_DATE_PRESETS: ReadonlyArray<{ key: ExecDatePreset; label: string }> = [
  { key: "mtd", label: "MTD" },
  { key: "qtd", label: "QTD" },
  { key: "ytd", label: "YTD" },
  { key: "full", label: "Full Program" },
];

function parseExecPresetParam(raw: string | null | undefined): ExecDatePreset | null {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "mtd" || clean === "qtd" || clean === "ytd" || clean === "full") {
    return clean;
  }
  return null;
}

function readExecPresetFromUrl(): ExecDatePreset | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    return parseExecPresetParam(params.get("preset"));
  } catch {
    return null;
  }
}

function execPresetStorageKey(userKey: string, tenantKey: string): string {
  return `spark:client-exec-preset:${userKey}:${tenantKey}`;
}

function readStoredExecPreset(storageKey: string): ExecDatePreset | null {
  if (typeof window === "undefined") return null;
  try {
    return parseExecPresetParam(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

function writeStoredExecPreset(storageKey: string, next: ExecDatePreset | null): void {
  if (typeof window === "undefined") return;
  try {
    if (next) window.localStorage.setItem(storageKey, next);
    else window.localStorage.removeItem(storageKey);
  } catch {
    /* ignore storage errors */
  }
}

function presetToHorizon(preset: ExecDatePreset): ClientSnapshotHorizon {
  if (preset === "mtd") return "30d";
  if (preset === "qtd") return "90d";
  return "ytd";
}

function computeExecPresetWindow(
  preset: ExecDatePreset,
  now: Date = new Date(),
): SnapshotHorizonWindow {
  const end = startOfDay(now);
  let start: Date;
  let heading: string;
  if (preset === "mtd") {
    start = new Date(end.getFullYear(), end.getMonth(), 1);
    heading = "Month to date";
  } else if (preset === "qtd") {
    const qStartMonth = Math.floor(end.getMonth() / 3) * 3;
    start = new Date(end.getFullYear(), qStartMonth, 1);
    heading = "Quarter to date";
  } else if (preset === "ytd") {
    start = new Date(end.getFullYear(), 0, 1);
    heading = "Year to date";
  } else {
    start = new Date(end.getFullYear() - 3, 0, 1);
    heading = "Full program";
  }
  const startDate = isoDay(start);
  const endDate = isoDay(end);
  const prior = computePriorDateWindow(startDate, endDate);
  const upcomingEnd = new Date(end);
  upcomingEnd.setDate(end.getDate() + 90);
  if (!prior) {
    return {
      startDate,
      endDate,
      priorStart: startDate,
      priorEnd: startDate,
      spanDays: 30,
      heading,
      priorLabel: "prior window",
      priorRangeDisplay: "",
      upcomingEndDate: isoDay(upcomingEnd),
    };
  }
  const fmtSpan = (a: string, b: string) => {
    const [sy, sm, sd] = a.split("-").map(Number);
    const [ey, em, ed] = b.split("-").map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return "";
    const sameYear = sy === ey;
    const sStr = new Date(sy, sm - 1, sd).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    });
    const eStr = new Date(ey, em - 1, ed).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    });
    return `${sStr} – ${eStr}`;
  };
  return {
    startDate,
    endDate,
    priorStart: prior.startDate,
    priorEnd: prior.endDate,
    spanDays: prior.spanDays,
    heading,
    priorLabel: `prior ${prior.spanDays}d`,
    priorRangeDisplay: fmtSpan(prior.startDate, prior.endDate),
    upcomingEndDate: isoDay(upcomingEnd),
  };
}

function readClientHorizonFromUrl(): ClientSnapshotHorizon | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    return parseClientHorizonParam(params.get("horizon"));
  } catch {
    return null;
  }
}

const WeekAheadPanel: React.FC<{
  tenantId: string | null;
  horizonDays: ClientAheadHorizon;
  dateWindow: { startDate: string; endDate: string };
  torch: boolean;
}> = ({ tenantId, horizonDays, dateWindow }) => {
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

  // Bucket strategy: weekly for 30d, monthly for 90d.
  const aheadBuckets: DayBucket[] = useMemo(() => {
    const today = startOfDay(new Date());
    const buckets: DayBucket[] = [];
    const horizonEnd = new Date(today);
    horizonEnd.setDate(today.getDate() + horizonDays - 1);
    if (horizonDays === 30) {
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
      if (horizonDays === 30) {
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
  const trackerWhen = horizonDays === 30 ? "next30" : "next90";
  const hasTopRetailers = topRetailers.length > 0;
  const maxRetailerCount = Math.max(1, ...topRetailers.map((r) => r.count));

  if (totalThisWeek === 0 && !hasTopRetailers) {
    return (
      <div
        data-testid="week-ahead-empty-bar"
        className="spark-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
      >
        <p className="spark-kpi-label m-0">
          Coming up in the next {horizonDays} days · 0 events
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate("/requests/create")}
            className="text-xs font-semibold px-2.5 py-1 rounded-[8px] transition cursor-pointer hover:opacity-90 bg-spark-surface-2 text-spark-text border border-spark-border"
          >
            Request activation
          </button>
          <button
            type="button"
            onClick={() => navigate(`/requests/list?when=${trackerWhen}`)}
            className="text-xs font-medium px-2.5 py-1 rounded-[8px] transition cursor-pointer hover:opacity-80 text-spark-secondary border border-spark-hairline bg-transparent"
          >
            Open tracker
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        hasTopRetailers
          ? "spark-card overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-spark-hairline items-stretch"
          : "spark-card overflow-hidden"
      }
    >
      {/* Schedule-ahead bars */}
      <div className="spark-stat-band flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="spark-kpi-label m-0">
            Coming up in the next {horizonDays} days ·{" "}
            <CountReel value={totalThisWeek} /> {totalThisWeek === 1 ? "event" : "events"}
          </p>
          <button
            type="button"
            onClick={() => navigate(`/requests/list?when=${trackerWhen}`)}
            className="text-xs font-medium px-2.5 py-1.5 rounded-[8px] transition cursor-pointer hover:bg-spark-surface-2 text-spark-secondary border border-spark-border bg-transparent"
          >
            Open tracker
          </button>
        </div>
        <div
          className={`grid gap-2 items-end ${
            horizonDays === 30 ? "grid-cols-5" : "grid-cols-3"
          }`}
        >
          {aheadBuckets.map((b) => {
            // A slim bar up to 56px tall. Scaled to the busiest bucket, so one
            // event in the only busy period no longer paints a solid block.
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
                className="flex flex-col items-stretch gap-2 rounded-md text-left transition hover:opacity-80 focus-visible:outline-2 bg-transparent border-0 cursor-pointer p-0"
              >
                <div
                  className="flex items-end justify-center h-[56px]"
                  title={`${b.count} event${b.count === 1 ? "" : "s"}`}
                >
                  <div
                    className={`w-[min(44px,60%)] rounded-[4px] ${
                      b.count > 0
                        ? "bg-[rgba(var(--spark-ink-rgb),0.82)]"
                        : "bg-[rgba(var(--spark-ink-rgb),0.12)]"
                    }`}
                    style={{ height: barHeight }}
                  />
                </div>
                <div className="text-center">
                  <p
                    className={`tab-num text-sm font-bold ${
                      b.count > 0
                        ? "text-spark-text"
                        : "text-[rgba(var(--spark-ink-rgb),0.35)]"
                    }`}
                  >
                    {b.count}
                  </p>
                  <p className="text-xs text-spark-meta">
                    {b.label}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top retailers — fused beside Schedule-ahead on desktop with Seline-style
          GPU-composited proportional surface-2 bar fills and right-aligned tabular counts. */}
      {hasTopRetailers ? (
        <div className="spark-stat-band flex flex-col justify-between">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <p className="spark-kpi-label m-0">
              Top retailers · next {horizonDays} days
            </p>
            <span className="text-xs font-medium text-spark-meta">
              Events
            </span>
          </div>
          <ul className="space-y-1.5 m-0 p-0 list-none">
            {topRetailers.map((row) => {
              const fillPct = row.quiet
                ? 0
                : retailerBarFillPct(row.count, maxRetailerCount);
              return (
                <li key={row.key} className="min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/requests/list?when=${trackerWhen}&q=${encodeURIComponent(row.name)}`,
                      )
                    }
                    aria-label={`${row.name}: ${row.count} ${row.count === 1 ? "event" : "events"}. Filter My Requests`}
                    title={`View ${row.name} requests for the next ${horizonDays} days`}
                    className="relative w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[8px] overflow-hidden min-w-0 text-left transition hover:opacity-85 active:scale-[0.995] cursor-pointer focus-visible:outline-2 bg-transparent border-0"
                  >
                    {fillPct > 0 ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[8px] pointer-events-none origin-left transition-transform duration-300"
                        style={{
                          transform: `scaleX(${Math.max(0, Math.min(1, fillPct / 100))})`,
                          background: "var(--spark-surface-2)",
                        }}
                      />
                    ) : null}
                    <span
                      className={`relative z-10 text-sm font-medium truncate min-w-0 ${
                        row.quiet ? "text-spark-meta" : "text-spark-text"
                      }`}
                    >
                      {row.name}
                    </span>
                    <span
                      className={`relative z-10 tab-num text-xs font-semibold shrink-0 whitespace-nowrap ${
                        row.quiet ? "text-spark-meta" : "text-spark-secondary"
                      }`}
                    >
                      {row.count.toLocaleString()}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
};

const ClientOverviewHydrator: React.FC<{
  tenantId: string;
  horizonWindow: SnapshotHorizonWindow;
  dateWindow: { startDate: string; endDate: string };
  isClient: boolean;
  children: ReactNode;
}> = ({ tenantId, horizonWindow, dateWindow, isClient, children }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const activeChannel = useChannelLensStore((s) => s.lens);
  const priorWin = useMemo(
    () => computePriorDateWindow(horizonWindow.startDate, horizonWindow.endDate),
    [horizonWindow.startDate, horizonWindow.endDate],
  );

  const currentFilters = useMemo(
    () => ({
      tenantId,
      distributorIds: [] as string[],
      rmmAsignedId: null,
      quarter: null,
      startDate: horizonWindow.startDate,
      endDate: horizonWindow.endDate,
      ...(isClient ? { clientView: true } : {}),
      ...territoryArgs,
    }),
    [
      tenantId,
      horizonWindow.startDate,
      horizonWindow.endDate,
      isClient,
      territoryArgs,
    ],
  );

  const priorFilters = useMemo(
    () => ({
      tenantId,
      distributorIds: [] as string[],
      rmmAsignedId: null,
      quarter: null,
      startDate: horizonWindow.priorStart,
      endDate: horizonWindow.priorEnd,
      ...(isClient ? { clientView: true } : {}),
      ...territoryArgs,
    }),
    [
      tenantId,
      horizonWindow.priorStart,
      horizonWindow.priorEnd,
      isClient,
      territoryArgs,
    ],
  );

  const photoFilters = useMemo(
    () => ({
      tenantId,
      startDate: horizonWindow.startDate,
      endDate: horizonWindow.endDate,
      approved: true,
      ...territoryArgs,
    }),
    [tenantId, horizonWindow.startDate, horizonWindow.endDate, territoryArgs],
  );

  const variables = useMemo(
    () =>
      ({
        tenantId,
        rollupTenantId: tenantId || null,
        startDate: horizonWindow.startDate,
        endDate: horizonWindow.endDate,
        priorStartDate: priorWin?.startDate ?? horizonWindow.startDate,
        priorEndDate: priorWin?.endDate ?? horizonWindow.endDate,
        hasPrior: Boolean(priorWin),
        ...territoryArgs,
        ...(activeChannel !== "all" ? { channel: activeChannel } : {}),
        currentFilters,
        priorFilters,
        photoFirst: 10,
        photoFilters,
        pacingStartDate: null,
        pacingEndDate: null,
        activationPlanId: null,
        aheadStartDate: dateWindow.startDate,
        aheadEndDate: dateWindow.endDate,
      }) as ClientHomeOverviewQueryType["variables"],
    [
      tenantId,
      horizonWindow.startDate,
      horizonWindow.endDate,
      priorWin,
      territoryArgs,
      activeChannel,
      currentFilters,
      priorFilters,
      photoFilters,
      dateWindow.startDate,
      dateWindow.endDate,
    ],
  );

  useLazyLoadQuery<ClientHomeOverviewQueryType>(
    ClientHomeOverviewQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );

  return <>{children}</>;
};

const ClientInner: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isClient } = useSparkRole();
  const { tenantId, tenantSlug, tenantMeta, user } = useAuthStore();
  const userStorageKey = String(user?.uuid || user?.id || user?.email || "anon");
  const presetStorageKey = useMemo(
    () => execPresetStorageKey(userStorageKey, String(tenantId ?? "default")),
    [userStorageKey, tenantId],
  );
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const { program, choose } = useDashboardProgram(torch);
  const counts = useSidebarCounts();
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const { view: brandView, choose: chooseBrandView } = useBrandView();

  // Active tab — Overview / Program Report. Persists in the URL hash; legacy
  // #approvals / #map deep-links redirect cleanly to their dedicated routes.
  const [activeTab, setActiveTab] = useState<TabKey>(() =>
    readClientDashboardTabFromHash(location.hash || undefined),
  );
  const [forceExpandPerformance, setForceExpandPerformance] = useState<boolean>(
    () =>
      (location.hash || (typeof window !== "undefined" ? window.location.hash : "")).toLowerCase() ===
      "#performance",
  );
  const [deeperInsightsOpen, setDeeperInsightsOpen] = useState(false);
  const [hasOpenedDeeperInsights, setHasOpenedDeeperInsights] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [approvalsMounted, setApprovalsMounted] = useState(false);
  useEffect(() => {
    if (approvalsOpen) setApprovalsMounted(true);
  }, [approvalsOpen]);

  useEffect(() => {
    const hash = location.hash || (typeof window !== "undefined" ? window.location.hash : "");
    const legacy = resolveClientDashboardLegacyHash(hash);
    if (legacy) {
      navigate(legacy, { replace: true });
      return;
    }
    setActiveTab(readClientDashboardTabFromHash(hash));
    if (hash.toLowerCase() === "#performance") {
      setForceExpandPerformance(true);
    }
  }, [location.hash, location.key, navigate]);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash;
      const legacy = resolveClientDashboardLegacyHash(hash);
      if (legacy) {
        navigate(legacy, { replace: true });
        return;
      }
      setActiveTab(readClientDashboardTabFromHash(hash));
      const normalized = hash.toLowerCase();
      if (normalized === "#performance") {
        setForceExpandPerformance(true);
      }
      if (normalized === "#performance" || normalized === "#recommended-actions") {
        window.requestAnimationFrame(() => {
          document
            .getElementById(normalized.slice(1))
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [navigate]);

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (activeTab !== "overview" || brandView === "compare") return;
    const hash = (location.hash || window.location.hash || "").toLowerCase();
    if (hash !== "#performance" && hash !== "#recommended-actions") return;
    const targetId = hash.slice(1);
    let timerId = 0;
    const tryScroll = () => {
      const el = document.getElementById(targetId);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return true;
      }
      return false;
    };
    const rafId = window.requestAnimationFrame(() => {
      if (!tryScroll()) {
        timerId = window.setTimeout(() => {
          tryScroll();
        }, 180);
      }
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [location.hash, location.key, activeTab, brandView, tenantId, forceExpandPerformance]);
  const warmHubTab = useCallback(
    (next: TabKey) => {
      if (next === activeTab) return;
      if (next === "program-report") {
        void loadProgramReportModule();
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

  // Shared Overview date horizon (30d / 90d / YTD) driving ClientProgramSnapshot,
  // WeekAheadPanel, and ClientFieldProofStrip together, synced 2-way across reporting routes.
  // Intentionally NOT RequestsQuery first:2000 — that pulls products,
  // openShifts, nested location trees this page never renders.
  const storedPeriod = useReportingPeriodStore((s) => s.period);
  const initialUrlHorizonRef = useRef<ClientSnapshotHorizon | null>(
    readClientHorizonFromUrl(),
  );
  const initialUrlPresetRef = useRef<ExecDatePreset | null>(
    readExecPresetFromUrl(),
  );
  const [execPreset, setExecPreset] = useState<ExecDatePreset | null>(() => {
    if (initialUrlPresetRef.current) return initialUrlPresetRef.current;
    if (initialUrlHorizonRef.current) return null;
    return readStoredExecPreset(presetStorageKey);
  });
  const presetHydratedKeyRef = useRef(presetStorageKey);
  useEffect(() => {
    if (presetHydratedKeyRef.current === presetStorageKey) return;
    presetHydratedKeyRef.current = presetStorageKey;
    const urlPreset = readExecPresetFromUrl();
    if (urlPreset) {
      setExecPreset(urlPreset);
      return;
    }
    if (readClientHorizonFromUrl()) {
      setExecPreset(null);
      return;
    }
    setExecPreset(readStoredExecPreset(presetStorageKey));
  }, [presetStorageKey]);

  const [horizon, setHorizon] = useState<ClientSnapshotHorizon>(() => {
    if (initialUrlPresetRef.current) {
      return presetToHorizon(initialUrlPresetRef.current);
    }
    if (initialUrlHorizonRef.current) return initialUrlHorizonRef.current;
    const savedPreset = readStoredExecPreset(presetStorageKey);
    if (savedPreset) return presetToHorizon(savedPreset);
    return storedPeriod ? periodToClientHorizon(storedPeriod) : "30d";
  });
  const [isHorizonPending, startHorizonTransition] = useTransition();
  const [snapshotShared, setSnapshotShared] = useState(false);
  const shareTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (shareTimerRef.current != null) {
        window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = null;
      }
    };
  }, []);
  const [purchaseIntentSummary, setPurchaseIntentSummary] =
    useState<ClientPurchaseIntentSummary | null>(null);
  const syncHorizonUrl = useCallback(
    (next: ClientSnapshotHorizon, nextPreset?: ExecDatePreset | null) => {
      if (typeof window === "undefined") return;
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("horizon", next);
        if (nextPreset === null) {
          url.searchParams.delete("preset");
        } else if (nextPreset) {
          url.searchParams.set("preset", nextPreset);
        }
        window.history.replaceState(null, "", url.toString());
      } catch {
        /* ignore history errors in non-browser environments */
      }
    },
    [],
  );
  const prevStoredPeriodRef = useRef(storedPeriod);
  useEffect(() => {
    const urlHorizon = initialUrlHorizonRef.current;
    if (urlHorizon && useReportingPeriodStore.getState().period !== urlHorizon) {
      prevStoredPeriodRef.current = urlHorizon;
      useReportingPeriodStore.getState().setPeriod(urlHorizon);
    }
  }, []);
  useEffect(() => {
    if (storedPeriod === prevStoredPeriodRef.current) return;
    prevStoredPeriodRef.current = storedPeriod;
    if (
      storedPeriod === "30d" ||
      storedPeriod === "90d" ||
      storedPeriod === "ytd"
    ) {
      setExecPreset(null);
      writeStoredExecPreset(presetStorageKey, null);
      startHorizonTransition(() => {
        setHorizon((prev) => (prev === storedPeriod ? prev : storedPeriod));
      });
      syncHorizonUrl(storedPeriod, null);
    }
  }, [storedPeriod, syncHorizonUrl, presetStorageKey]);
  const handleHorizonChange = useCallback(
    (next: ClientSnapshotHorizon) => {
      prevStoredPeriodRef.current = next;
      useReportingPeriodStore.getState().setPeriod(next);
      setExecPreset(null);
      writeStoredExecPreset(presetStorageKey, null);
      syncHorizonUrl(next, null);
      startHorizonTransition(() => {
        setHorizon(next);
      });
    },
    [syncHorizonUrl, presetStorageKey],
  );
  const handleExecPresetChange = useCallback(
    (next: ExecDatePreset) => {
      const nextHorizon = presetToHorizon(next);
      prevStoredPeriodRef.current = nextHorizon;
      useReportingPeriodStore.getState().setPeriod(nextHorizon);
      setExecPreset(next);
      writeStoredExecPreset(presetStorageKey, next);
      syncHorizonUrl(nextHorizon, next);
      startHorizonTransition(() => {
        setHorizon(nextHorizon);
      });
    },
    [syncHorizonUrl, presetStorageKey],
  );
  const handlePurchaseIntentChange = useCallback(
    (next: ClientPurchaseIntentSummary | null) => {
      setPurchaseIntentSummary((prev) => {
        if (prev === next) return prev;
        if (
          prev &&
          next &&
          prev.horizon === next.horizon &&
          prev.rate === next.rate &&
          prev.asked === next.asked &&
          prev.priorText === next.priorText
        ) {
          return prev;
        }
        return next;
      });
    },
    [],
  );
  const activePurchaseIntent = useMemo(
    () =>
      purchaseIntentSummary && purchaseIntentSummary.horizon === horizon
        ? {
            rate: purchaseIntentSummary.rate,
            asked: purchaseIntentSummary.asked,
            priorText: purchaseIntentSummary.priorText,
          }
        : null,
    [purchaseIntentSummary, horizon],
  );

  const horizonWindow = useMemo(
    () =>
      execPreset
        ? computeExecPresetWindow(execPreset)
        : computeSnapshotHorizon(horizon),
    [execPreset, horizon],
  );
  const horizonDays: ClientAheadHorizon = lookaheadDaysForHorizon(horizon);

  const dateWindow = useMemo(() => {
    const today = startOfDay(new Date());
    const end = new Date(today);
    end.setDate(today.getDate() + horizonDays);
    return { startDate: isoDay(today), endDate: isoDay(end) };
  }, [horizonDays]);

  const brandLabel =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) ||
    tenantMeta?.requestUrlName;
  const [observedStageActivity, setObservedStageActivity] = useState<{
    tenantId: string;
    totalSampled: number;
    eventsRun: number;
  } | null>(null);
  const [observedWeeklySummary, setObservedWeeklySummary] = useState<{
    tenantId: string;
    weeklySummary: string | null;
  } | null>(null);
  const handleStageActivityObserved = useCallback(
    (next: { tenantId: string; totalSampled: number; eventsRun: number }) => {
      setObservedStageActivity((prev) =>
        prev &&
        prev.tenantId === next.tenantId &&
        prev.totalSampled === next.totalSampled &&
        prev.eventsRun === next.eventsRun
          ? prev
          : next,
      );
    },
    [],
  );
  const handleWeeklySummaryObserved = useCallback(
    (next: { tenantId: string; weeklySummary: string | null }) => {
      setObservedWeeklySummary((prev) =>
        prev &&
        prev.tenantId === next.tenantId &&
        prev.weeklySummary === next.weeklySummary
          ? prev
          : next,
      );
    },
    [],
  );
  const tenantIdStr = tenantId ? String(tenantId) : "";
  const stageActivityForTenant =
    observedStageActivity && observedStageActivity.tenantId === tenantIdStr
      ? observedStageActivity
      : null;
  const weeklySummaryForTenant =
    observedWeeklySummary && observedWeeklySummary.tenantId === tenantIdStr
      ? observedWeeklySummary.weeklySummary
      : null;
  const hasLiveFromCounts = hasLiveProgramSignals({
    tracker: counts.tracker,
    upcoming: counts.upcoming,
    recapsDue: counts.recapsDue,
    done30d: counts.done30d,
    recapsNeedsReview: counts.recapsNeedsReview,
    pendingWalkups: counts.pendingWalkups,
  });
  const hasLiveProgram =
    hasLiveFromCounts ||
    hasLiveProgramSignals({
      totalSampled: stageActivityForTenant?.totalSampled ?? 0,
      eventsRun: stageActivityForTenant?.eventsRun ?? 0,
      weeklySummary: weeklySummaryForTenant,
    });

  const handleShareExecutiveSnapshot = useCallback(async () => {
    if (typeof window === "undefined") return;
    let shareUrl = window.location.href;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("horizon", horizon);
      if (execPreset) url.searchParams.set("preset", execPreset);
      else url.searchParams.delete("preset");
      shareUrl = url.toString();
    } catch {
      /* fall back to raw location.href */
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(shareUrl);
      setSnapshotShared(true);
      if (shareTimerRef.current != null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => {
        setSnapshotShared(false);
        shareTimerRef.current = null;
      }, 2000);
      useAlertStore
        .getState()
        .showAlert("Executive snapshot link copied.", "success");
    } catch {
      setSnapshotShared(false);
      useAlertStore
        .getState()
        .showAlert(
          "Couldn't copy snapshot link — copy the URL from your browser bar.",
          "warning",
        );
    }
  }, [horizon, execPreset]);

  const handleCopyExecutiveSummary = useCallback(async () => {
    const title = brandLabel || "Program";
    const lines: string[] = [
      `${title} — Executive Summary (${horizonWindow.heading}: ${horizonWindow.startDate} to ${horizonWindow.endDate})`,
    ];
    if (scope.active) {
      const scopeParts = [
        scope.states.length > 0 ? `States: ${scope.states.join(", ")}` : "",
        scope.chains.length > 0 ? `Chains: ${scope.chains.join(", ")}` : "",
      ].filter(Boolean);
      if (scopeParts.length > 0) {
        lines.push(`Territory: ${scopeParts.join(" · ")}`);
      }
    }
    if (activePurchaseIntent) {
      lines.push(
        `Purchase intent: ${activePurchaseIntent.rate}${activePurchaseIntent.asked ? ` (${activePurchaseIntent.asked})` : ""}`,
      );
    }
    if (typeof document !== "undefined") {
      const takeawayBand = document.querySelector(
        '[data-testid="client-home-executive-takeaway-band"]',
      );
      const summaryParagraphs = takeawayBand
        ? Array.from(takeawayBand.querySelectorAll("p"))
            .map((p) => p.textContent?.trim() ?? "")
            .filter((t) => t.length >= 24 && !/^compiled from/i.test(t))
            .slice(0, 3)
        : [];
      if (summaryParagraphs.length > 0) {
        lines.push("", ...summaryParagraphs);
      }
    }
    if (counts.upcoming > 0) {
      lines.push(
        `Upcoming scheduled activations: ${counts.upcoming.toLocaleString()}`,
      );
    }
    lines.push("", "Compiled from approved recaps on Spark by Ignite Productions");
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      useAlertStore
        .getState()
        .showAlert("Copied executive summary to clipboard.", "success");
    } catch {
      useAlertStore
        .getState()
        .showAlert("Couldn't copy executive summary right now.", "error");
    }
  }, [brandLabel, horizonWindow, scope, activePurchaseIntent, counts.upcoming]);

  const presentHorizonControls = (
    <div
      role="group"
      aria-label="Switch presentation date horizon"
      className="inline-flex items-center gap-0.5"
    >
      {SNAPSHOT_HORIZON_OPTIONS.map((opt) => {
        const active = horizon === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={active}
            onClick={() => handleHorizonChange(opt.key)}
            className="px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition border-0"
            style={
              active
                ? {
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }
                : {
                    background: "transparent",
                    color: "var(--spark-text-secondary)",
                  }
            }
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4 w-full spark-fade-in spark-scale">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-2 border-b border-spark-hairline">
        <SparkPageHeader
          eyebrow={isClient ? undefined : brandLabel || "Your program"}
          title="Home"
        />
        <div className="flex flex-wrap items-center gap-2">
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
              className="max-w-full overflow-x-auto spark-scroll-fade"
              onPointerEnter={() => warmHubTab("program-report")}
              onFocus={() => warmHubTab("program-report")}
            >
              <LeafTabs
                ariaLabel="Dashboard views"
                size="sm"
                value={activeTab}
                onChange={switchTab}
                options={CLIENT_HOME_TABS}
              />
            </div>
          ) : null}
        </div>
      </div>

      {brandView === "compare" && tenantId ? (
        <Suspense fallback={<PanelSkeleton label="Loading portfolio" />}>
          <LazyBrandComparePanel tenantId={tenantId} canManageAccess={false} />
        </Suspense>
      ) : (<>

      {/* For brand-new workspaces with zero live data, surface unified onboarding + quick-start links at top. */}
      {!hasLiveProgram ? (
        <div data-present-hide="true">
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <BrandOnboardingProgressCard
                tenantId={tenantId ? String(tenantId) : null}
                brandName={brandLabel}
                hasLiveProgram={false}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : null}

      {/* Tab content */}
      {activeTab === "overview" && torch && program === "field" ? (
        <div data-testid="client-home-field-marketing">
          <ErrorBoundary
            fallback={
              <SparkEmptyState
                title="Field marketing scorecard couldn't load"
                body="Try opening Plans from the sidebar to review field activations."
              />
            }
          >
            <Suspense fallback={<DashboardSkeleton />}>
              <LazyFieldMarketingScorecard />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : null}
      {activeTab === "overview" &&
        !(torch && program === "field") &&
        (() => {
          const overviewContent = (
            <>
              <div className="sticky top-0 z-20 spark-sticky-horizon py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div
                  className="flex flex-wrap items-center gap-2.5"
                  role="region"
                  aria-label="Overview date horizon"
                >
                  <LeafTabs
                    ariaLabel="Program date horizon"
                    value={horizon}
                    onChange={handleHorizonChange}
                    options={SNAPSHOT_HORIZON_OPTIONS}
                  />
                  <div
                    role="group"
                    aria-label="Saved date presets"
                    data-testid="client-exec-date-presets"
                    className="inline-flex flex-wrap items-center gap-1"
                  >
                    {EXEC_DATE_PRESETS.map((opt) => {
                      const active = execPreset === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleExecPresetChange(opt.key)}
                          className={`px-2 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer whitespace-nowrap border ${
                            active
                              ? "bg-spark-surface-2 text-spark-text border-spark-text"
                              : "bg-transparent text-spark-meta border-spark-hairline hover:text-spark-text hover:border-spark-border"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-medium tab-num text-spark-meta">
                    {execPreset
                      ? `${horizonWindow.heading} (${horizonWindow.startDate} – ${horizonWindow.endDate})`
                      : horizonComparisonShortLabel(horizon)}
                    {!execPreset && horizonWindow.priorRangeDisplay ? (
                      <span className="hidden sm:inline">
                        {" "}
                        ({horizonWindow.priorRangeDisplay})
                      </span>
                    ) : null}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {counts.approvals > 0 ||
                  counts.recapsDue > 0 ||
                  counts.alertsUnread > 0 ? (
                    <div
                      data-present-hide="true"
                      role="region"
                      aria-label="Items needing your attention"
                      className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm"
                    >
                      {counts.approvals > 0 ? (
                        <button
                          type="button"
                          onPointerEnter={() => {
                            void loadSparkSheet().catch(() => {});
                            void loadClientApprovalsModule().catch(() => {});
                          }}
                          onFocus={() => {
                            void loadSparkSheet().catch(() => {});
                            void loadClientApprovalsModule().catch(() => {});
                          }}
                          onClick={() => setApprovalsOpen(true)}
                          className="group inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-2 py-1 rounded-[8px] cursor-pointer bg-transparent border-0 text-left transition hover:bg-spark-surface-2 active:scale-[0.98]"
                        >
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full shrink-0 bg-spark-orange"
                          />
                          <span className="font-semibold tab-num text-spark-text">
                            <CountReel value={counts.approvals} />
                          </span>
                          <span className="text-spark-secondary">
                            approval{counts.approvals === 1 ? "" : "s"} waiting
                          </span>
                          <span className="text-xs font-medium ml-0.5 underline underline-offset-4 decoration-spark-border group-hover:decoration-spark-text transition-colors text-spark-text">
                            Review
                          </span>
                        </button>
                      ) : null}
                      {counts.approvals > 0 &&
                      (counts.recapsDue > 0 || counts.alertsUnread > 0) ? (
                        <span
                          aria-hidden="true"
                          className="hidden sm:inline-block h-3.5 w-px shrink-0 bg-spark-hairline"
                        />
                      ) : null}
                      {/* recapsDue is server-side (missing_recap_events): past/wrapped
                          only — upcoming scheduled activations are excluded. */}
                      {counts.recapsDue > 0 ? (
                        <button
                          type="button"
                          onClick={() => navigate("/recaps/list")}
                          className="group inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-2 py-1 rounded-[8px] cursor-pointer bg-transparent border-0 text-left transition hover:bg-spark-surface-2 active:scale-[0.98]"
                        >
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full shrink-0 bg-spark-orange"
                          />
                          <span className="font-semibold tab-num text-spark-text">
                            <CountReel value={counts.recapsDue} />
                          </span>
                          <span className="text-spark-secondary">
                            recap{counts.recapsDue === 1 ? "" : "s"} due
                          </span>
                          <span className="text-xs font-medium ml-0.5 underline underline-offset-4 decoration-spark-border group-hover:decoration-spark-text transition-colors text-spark-text">
                            Open
                          </span>
                        </button>
                      ) : null}
                      {counts.recapsDue > 0 && counts.alertsUnread > 0 ? (
                        <span
                          aria-hidden="true"
                          className="hidden sm:inline-block h-3.5 w-px shrink-0 bg-spark-hairline"
                        />
                      ) : null}
                      {counts.alertsUnread > 0 ? (
                        <button
                          type="button"
                          onClick={() => navigate("/inbox")}
                          className="group inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-2 py-1 rounded-[8px] cursor-pointer bg-transparent border-0 text-left transition hover:bg-spark-surface-2 active:scale-[0.98]"
                        >
                          <span className="font-semibold tab-num text-spark-text">
                            <CountReel value={counts.alertsUnread} />
                          </span>
                          <span className="text-spark-secondary">
                            unread in inbox
                          </span>
                          <span className="text-xs font-medium ml-0.5 underline underline-offset-4 decoration-spark-border group-hover:decoration-spark-text transition-colors text-spark-text">
                            Open
                          </span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    data-testid="share-executive-snapshot-btn"
                    onClick={() => void handleShareExecutiveSnapshot()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-[8px] cursor-pointer transition hover:bg-spark-surface-2 bg-transparent text-spark-secondary border border-spark-border whitespace-nowrap"
                    title="Copy a link to this filtered dashboard view"
                  >
                    {snapshotShared ? (
                      <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Link2 size={13} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>
                      {snapshotShared ? "Snapshot copied" : "Share executive snapshot"}
                    </span>
                  </button>
                  <PresentModeControl
                    extraControls={presentHorizonControls}
                    onCopySummary={handleCopyExecutiveSummary}
                    copyLabel="Copy executive summary"
                  />
                </div>
              </div>

              <div
                className={`space-y-4 transition-opacity ${isHorizonPending ? "spark-pending-dim" : ""}`}
              >
                {/* 01 · Scoreboard: Performance Metrics & Interactive Chart right at the top */}
                {tenantId ? (
                  <div id="performance" className="scroll-mt-16 space-y-1.5">
                    <p
                      data-testid="client-step-scoreboard"
                      className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spark-meta m-0"
                    >
                      01 · Scoreboard
                    </p>
                    <ProgramPerformanceStage
                      tenantId={tenantId}
                      startDate={horizonWindow.startDate}
                      endDate={horizonWindow.endDate}
                      range={horizon}
                      rangeLabel={horizonWindow.heading}
                      sectionTitle="Program performance"
                      purchaseIntent={activePurchaseIntent}
                      collapseWhenEmpty={!hasLiveProgram && !forceExpandPerformance}
                      headerControls={
                        <button
                          type="button"
                          onClick={() => switchTab("program-report")}
                          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-80 text-spark-secondary border border-spark-border bg-transparent"
                        >
                          <span>Program report</span>
                          <ArrowRight
                            size={12.5}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </button>
                      }
                    />
                  </div>
                ) : null}

                {/* 3. Executive Takeaway beside Recent Field Photography (2-column desktop layout) */}
                <div
                  data-testid="client-home-executive-takeaway-band"
                  className="grid grid-cols-1 gap-4 items-start lg:has-[.client-weekly-slot:not(:empty)]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:has-[.client-weekly-slot:not(:empty)]:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]"
                >
                  <div className="min-w-0">
                    {tenantId ? (
                      <div className="spark-card overflow-hidden">
                        <Suspense
                          fallback={
                            <PanelSkeleton label="Loading executive takeaway" />
                          }
                        >
                          <ClientProgramSnapshot
                            tenantId={tenantId}
                            horizon={horizon}
                            onHorizonChange={handleHorizonChange}
                            embeddedInCard
                            hideDuplicateKpis
                            onPurchaseIntentChange={handlePurchaseIntentChange}
                          />
                        </Suspense>
                        <WeeklySummaryCard
                          tenantId={tenantId}
                          forClient
                          embeddedInCard
                        />
                      </div>
                    ) : null}
                  </div>
                  {tenantId ? (
                    <div className="client-weekly-slot min-w-0 xl:sticky xl:top-16 self-start empty:hidden">
                      <ErrorBoundary fallback={null}>
                        <Suspense
                          fallback={
                            <section
                              aria-busy="true"
                              aria-label="Loading recent field proof"
                              className="spark-card p-4 sm:p-5"
                            >
                              <div className="flex items-baseline justify-between gap-3 mb-3.5">
                                <div className="skeleton-block h-4 w-32 rounded" />
                                <div className="skeleton-block h-3 w-20 rounded" />
                              </div>
                              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                                {[0, 1, 2, 3].map((idx) => (
                                  <div key={idx} className="space-y-1.5">
                                    <div className="skeleton-block w-full aspect-[4/3] rounded-[8px]" />
                                    <div className="skeleton-block h-3 w-3/4 rounded" />
                                  </div>
                                ))}
                              </div>
                            </section>
                          }
                        >
                          <ClientFieldProofStrip
                            tenantId={tenantId}
                            startDate={horizonWindow.startDate}
                            endDate={horizonWindow.endDate}
                            horizon={horizon}
                            layout="grid2x2"
                          />
                        </Suspense>
                      </ErrorBoundary>
                    </div>
                  ) : null}
                </div>

                {/* 02 · Next Actions: live shifts, OOS/reorder/competitor signals & store insights */}
                {tenantId ? (
                  <section
                    id="recommended-actions"
                    data-testid="client-home-recommended-actions"
                    aria-label="Recommended actions and field signals"
                    className="space-y-2.5 scroll-mt-16"
                  >
                    <p
                      data-testid="client-step-next-actions"
                      className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spark-meta m-0"
                    >
                      02 · Next Actions
                    </p>
                    <div className="client-alert-slot-live empty:hidden">
                      <ErrorBoundary fallback={null}>
                        <Suspense fallback={null}>
                          <HappeningTodayBanner tenantId={tenantId} />
                        </Suspense>
                      </ErrorBoundary>
                    </div>
                    <ErrorBoundary fallback={null}>
                      <Suspense fallback={<RecommendedActionsSkeleton />}>
                        <ClientRecommendedActionsWorkbench
                          tenantId={tenantId}
                          brandName={brandLabel}
                          startDate={horizonWindow.startDate}
                          endDate={horizonWindow.endDate}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  </section>
                ) : null}

                {/* 03 · Approved Recaps: direct entry to client-visible approved recaps & field proof */}
                {tenantId ? (
                  <section
                    id="approved-recaps"
                    data-testid="client-step-approved-recaps"
                    aria-label="Approved recaps"
                    className="space-y-2"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spark-meta m-0">
                      03 · Approved Recaps
                    </p>
                    <div className="spark-card px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold m-0 text-spark-text tracking-[-0.01em]">
                          Approved Recaps &amp; Field Proof
                        </h2>
                        <p className="text-xs mt-0.5 m-0 text-spark-meta">
                          Verified visit recaps and photography ready to share with buyers and leadership.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => navigate("/recaps/list?approved=true")}
                          className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-85 bg-spark-surface-2 text-spark-text border border-spark-border"
                        >
                          <span>View approved recaps</span>
                          <ArrowRight size={12.5} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate("/photos")}
                          className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-80 bg-transparent text-spark-secondary border border-spark-hairline"
                        >
                          <span>Photo gallery</span>
                        </button>
                      </div>
                    </div>
                  </section>
                ) : null}

                {/* 5. Upcoming Activations & Program Pacing */}
                <section
                  data-testid="client-home-upcoming-and-pacing"
                  aria-label="Upcoming activations and program pacing"
                  className="space-y-3.5"
                >
                  {program === "field" ? null : (
                    <Suspense
                      fallback={<PanelSkeleton label="Loading the month ahead" />}
                    >
                      <WeekAheadPanel
                        tenantId={tenantId ?? null}
                        horizonDays={horizonDays}
                        dateWindow={dateWindow}
                        torch={torch}
                      />
                    </Suspense>
                  )}
                  {tenantId ? (
                    <div className="empty:hidden">
                      <ErrorBoundary fallback={null}>
                        <Suspense fallback={null}>
                          <ProgramPacingBar tenantId={tenantId} hideTerritoryBadge />
                        </Suspense>
                      </ErrorBoundary>
                    </div>
                  ) : null}
                </section>

                {/* 6. Merged Performance Insights & Expandable Detail (collapsed by default so Home stays focused) */}
                {tenantId ? (
                  <section
                    id="client-performance"
                    data-testid="client-home-performance-detail"
                    aria-label="Performance insights and breakdown"
                  >
                    <div
                      data-testid="client-home-deeper-insights-disclosure"
                      data-present-hide={!deeperInsightsOpen ? "true" : undefined}
                      className="spark-card px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold m-0 text-spark-text tracking-[-0.01em]">
                          Deeper performance breakdown
                        </h2>
                        <p className="text-xs mt-0.5 m-0 text-spark-meta">
                          Goal pace, regional velocity, and store-level drivers
                          synced to {horizonWindow.heading.toLowerCase()}.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-expanded={deeperInsightsOpen}
                          aria-controls="client-deeper-insights-panel"
                          onPointerEnter={() => {
                            void loadInsightsModule().catch(() => {});
                          }}
                          onFocus={() => {
                            void loadInsightsModule().catch(() => {});
                          }}
                          onClick={() => {
                            setDeeperInsightsOpen((prev) => {
                              const next = !prev;
                              if (next) setHasOpenedDeeperInsights(true);
                              return next;
                            });
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-85 bg-spark-surface-2 text-spark-text border border-spark-border"
                        >
                          <span>
                            {deeperInsightsOpen
                              ? "Collapse inline insights"
                              : "Expand inline insights"}
                          </span>
                          <ChevronDown
                            size={13}
                            strokeWidth={1.75}
                            className={`transition-transform duration-150 ${deeperInsightsOpen ? "rotate-180" : ""}`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onPointerEnter={() => warmHubTab("program-report")}
                          onFocus={() => warmHubTab("program-report")}
                          onClick={() => switchTab("program-report")}
                          className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-[8px] cursor-pointer transition hover:opacity-80 bg-transparent text-spark-secondary border border-spark-hairline"
                        >
                          <span>Open full Program Report →</span>
                        </button>
                      </div>
                    </div>

                    <div
                      id="client-deeper-insights-panel"
                      aria-hidden={!deeperInsightsOpen}
                      className={`spark-disclosure-grid${deeperInsightsOpen ? " is-open" : ""}`}
                    >
                      <div className="spark-disclosure-inner">
                        {hasOpenedDeeperInsights ? (
                          <div className="pt-4">
                            <ErrorBoundary fallback={null}>
                              <Suspense
                                fallback={
                                  <PanelSkeleton label="Loading performance insights" />
                                }
                              >
                                <InsightsBody
                                  embedded
                                  omitNarration
                                  omitStage
                                  omitTakeawayText
                                  initialRange={horizon}
                                />
                              </Suspense>
                            </ErrorBoundary>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </section>
                ) : null}

                {/* 7. Compact Onboarding Strip (auto-collapsed once brand has active reporting) */}
                {hasLiveProgram ? (
                  <div data-present-hide="true">
                    <ErrorBoundary fallback={null}>
                      <Suspense fallback={null}>
                        <BrandOnboardingProgressCard
                          tenantId={tenantId ? String(tenantId) : null}
                          brandName={brandLabel}
                          hasLiveProgram={hasLiveProgram}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  </div>
                ) : null}
              </div>
            </>
          );

          if (!tenantId) return overviewContent;
          return (
            <ErrorBoundary key={tenantId} fallback={overviewContent}>
              <Suspense fallback={<DashboardSkeleton />}>
                <ClientOverviewHydrator
                  tenantId={tenantId}
                  horizonWindow={horizonWindow}
                  dateWindow={dateWindow}
                  isClient={isClient}
                >
                  {overviewContent}
                </ClientOverviewHydrator>
              </Suspense>
            </ErrorBoundary>
          );
        })()}

      {activeTab === "program-report" && (
        <section id="client-program-report" className="space-y-4">
          <ErrorBoundary
            fallback={
              <SparkEmptyState
                title="Program report couldn't load"
                body="The rest of your dashboard still works — try opening Reports from the sidebar."
              />
            }
          >
            <Suspense fallback={<DashboardSkeleton />}>
              <ProgramReportBody embedded initialRange={horizon} />
            </Suspense>
          </ErrorBoundary>
        </section>
      )}
      </>)}

      {approvalsMounted || approvalsOpen ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={approvalsOpen}
            onOpenChange={setApprovalsOpen}
            title="Approvals"
            eyebrow="Needs you"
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
      {!hasLiveFromCounts && tenantId ? (
        <>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <StageLiveActivityProbe
                tenantId={tenantId}
                startDate={horizonWindow.startDate}
                endDate={horizonWindow.endDate}
                onObserved={handleStageActivityObserved}
              />
            </Suspense>
          </ErrorBoundary>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <WeeklySummaryLiveProbe
                tenantId={tenantId}
                onObserved={handleWeeklySummaryObserved}
              />
            </Suspense>
          </ErrorBoundary>
        </>
      ) : null}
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

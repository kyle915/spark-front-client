import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { TenantGoalsQuery } from "@/api/queries/TenantGoalsQuery";
import type { TenantGoalsQuery as TenantGoalsQueryType } from "@api/queries/__generated__/TenantGoalsQuery.graphql";
import { SetTenantGoalsMutation } from "@/api/mutations/SetTenantGoalsMutation";
import type { SetTenantGoalsMutation as SetTenantGoalsMutationType } from "@api/mutations/__generated__/SetTenantGoalsMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { computeBulletGoalMetrics } from "./pacingAndFunnelMath";
import { useViewOnly } from "@/hooks/useViewOnly";

/**
 * Pace-to-goal hero: horizontal bullet bar with a shared vertical Year elapsed
 * marker paired directly above Current, Target, Gap, and Weekly need metrics.
 */

type GoalMetric =
  | "consumers_reached"
  | "samples_distributed"
  | "products_sold"
  | "total_engagements";

const PRIMARY: GoalMetric = "consumers_reached";

const METRIC_TO_ARG: Record<GoalMetric, string> = {
  consumers_reached: "targetConsumersReached",
  samples_distributed: "targetSamplesDistributed",
  products_sold: "targetProductsSold",
  total_engagements: "targetTotalEngagements",
};

const fmt = (n: number) => n.toLocaleString("en-US");

const FORECAST_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export type GoalPaceStatus =
  | "met"
  | "ahead"
  | "on_track"
  | "at_risk"
  | "behind";

export interface GoalForecastFields {
  expectedPacePct?: number | null;
  paceGapPts?: number | null;
  paceStatus?: string | null;
  projectedYearEnd?: number | null;
  projectedHitDate?: string | null;
  remainingNeeded?: number | null;
  requiredMonthlyRate?: number | null;
  avgPerDemo?: number | null;
  estimatedDemosNeeded?: number | null;
  scheduledDemosRemaining?: number | null;
}

export interface GoalPaceStatusMeta {
  key: GoalPaceStatus;
  label: string;
  barColor: string;
  badgeStyle: React.CSSProperties;
}

// eslint-disable-next-line react-refresh/only-export-components
export function normalizeGoalPaceStatus(
  rawStatus: string | null | undefined,
  fallbackMet: boolean,
  fallbackAhead: boolean,
): GoalPaceStatus {
  const normalized = (rawStatus ?? "").trim().toLowerCase();
  if (
    normalized === "met" ||
    normalized === "ahead" ||
    normalized === "on_track" ||
    normalized === "at_risk" ||
    normalized === "behind"
  ) {
    return normalized;
  }
  if (fallbackMet) return "met";
  return fallbackAhead ? "ahead" : "behind";
}

/**
 * Calm, Spark-token visual treatment for annual goal pace statuses (no neon pills).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveGoalPaceStatusMeta(
  rawStatus: string | null | undefined,
  opts: { met?: boolean; ahead?: boolean } = {},
): GoalPaceStatusMeta {
  const key = normalizeGoalPaceStatus(
    rawStatus,
    Boolean(opts.met),
    Boolean(opts.ahead),
  );
  if (key === "met") {
    return {
      key,
      label: "Met",
      barColor: "var(--spark-ok-ink, var(--spark-lime))",
      badgeStyle: {
        background: "var(--spark-ok-bg)",
        color: "var(--spark-ok-ink)",
        border: "1px solid var(--spark-ok-border)",
      },
    };
  }
  if (key === "ahead") {
    return {
      key,
      label: "Ahead",
      barColor: "var(--spark-ok-ink, var(--spark-lime))",
      badgeStyle: {
        background: "var(--spark-ok-bg)",
        color: "var(--spark-ok-ink)",
        border: "1px solid var(--spark-ok-border)",
      },
    };
  }
  if (key === "on_track") {
    return {
      key,
      label: "On track",
      barColor: "var(--spark-ok-ink, var(--spark-lime))",
      badgeStyle: {
        background: "var(--spark-surface-2)",
        color: "var(--spark-ok-ink)",
        border: "1px solid var(--spark-ok-border)",
      },
    };
  }
  if (key === "at_risk") {
    return {
      key,
      label: "At risk",
      barColor: "var(--spark-warn-ink)",
      badgeStyle: {
        background: "var(--spark-warn-bg)",
        color: "var(--spark-warn-badge-ink, var(--spark-warn-ink))",
        border: "1px solid var(--spark-warn-border)",
      },
    };
  }
  return {
    key: "behind",
    label: "Behind",
    barColor: "var(--spark-orange)",
    badgeStyle: {
      background: "rgba(210, 72, 27, 0.10)",
      color: "var(--spark-flag-ink, var(--spark-orange))",
      border: "1px solid rgba(210, 72, 27, 0.28)",
    },
  };
}

/**
 * Formats an ISO YYYY-MM-DD projected hit date as "Nov 18" (or "Feb 4, 2027"
 * if it crosses into another calendar year) without UTC drift.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function formatForecastHitDate(
  ymd: string | null | undefined,
  targetYear: number,
): string | null {
  if (!ymd) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const mo = Number(match[2]);
  const day = Number(match[3]);
  if (mo < 1 || mo > 12 || day < 1 || day > 31) return null;
  const monthLabel = FORECAST_MONTHS[mo - 1];
  return y === targetYear ? `${monthLabel} ${day}` : `${monthLabel} ${day}, ${y}`;
}

/**
 * Builds a concise plain-English executive forecast summary line for a goal.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function formatGoalForecastSummary(
  args: {
    year: number;
    target: number;
    current: number;
    pacePct: number;
  } & GoalForecastFields,
): string | null {
  const {
    year,
    target,
    current,
    pacePct,
    paceStatus,
    projectedYearEnd,
    projectedHitDate,
    requiredMonthlyRate,
    avgPerDemo,
    estimatedDemosNeeded,
    scheduledDemosRemaining,
  } = args;
  if (target <= 0) return null;

  const status = normalizeGoalPaceStatus(
    paceStatus,
    current >= target,
    pacePct >= 100,
  );
  const hitDate = formatForecastHitDate(projectedHitDate, year);
  const scheduled =
    typeof scheduledDemosRemaining === "number" &&
    Number.isFinite(scheduledDemosRemaining)
      ? Math.max(0, Math.round(scheduledDemosRemaining))
      : null;
  const scheduledIfAny =
    scheduled !== null && scheduled > 0 ? ` · ${fmt(scheduled)} scheduled` : "";

  if (status === "met" || current >= target) {
    const pctLabel = `${Math.round(pacePct)}%`;
    if (
      typeof projectedYearEnd === "number" &&
      Number.isFinite(projectedYearEnd) &&
      projectedYearEnd > target
    ) {
      return `Goal met (${pctLabel}) · projected ${fmt(Math.round(projectedYearEnd))} by year-end`;
    }
    return `Goal met (${pctLabel} of ${year} target)`;
  }

  if ((status === "ahead" || status === "on_track") && hitDate) {
    const lead =
      status === "ahead"
        ? "Ahead of pace — 100% by"
        : "On track for 100% by";
    return `${lead} ${hitDate}${scheduledIfAny}`;
  }

  if (
    typeof avgPerDemo === "number" &&
    Number.isFinite(avgPerDemo) &&
    avgPerDemo > 0 &&
    typeof estimatedDemosNeeded === "number" &&
    Number.isFinite(estimatedDemosNeeded) &&
    estimatedDemosNeeded > 0
  ) {
    const avgText =
      avgPerDemo >= 10 ? fmt(Math.round(avgPerDemo)) : avgPerDemo.toFixed(1);
    const demos = Math.round(estimatedDemosNeeded);
    const demoWord = demos === 1 ? "demo" : "demos";
    const schedSuffix =
      scheduled !== null ? ` · ${fmt(scheduled)} scheduled` : "";
    return `At ${avgText}/demo, need ~${fmt(demos)} ${demoWord} to hit target${schedSuffix}`;
  }

  if (hitDate) {
    return `At current pace, projected to hit 100% by ${hitDate}${scheduledIfAny}`;
  }

  if (
    typeof requiredMonthlyRate === "number" &&
    Number.isFinite(requiredMonthlyRate) &&
    requiredMonthlyRate > 0
  ) {
    return `Need ${fmt(Math.round(requiredMonthlyRate))}/mo to hit target${scheduledIfAny}`;
  }

  if (
    typeof projectedYearEnd === "number" &&
    Number.isFinite(projectedYearEnd) &&
    projectedYearEnd > 0
  ) {
    return `Projected ${fmt(Math.round(projectedYearEnd))} by year-end${scheduledIfAny}`;
  }

  return null;
}

export interface PaceToGoalHeroViewProps extends GoalForecastFields {
  year: number;
  label: string;
  current: number;
  target: number;
  last7?: number;
  chromeless?: boolean;
  now?: Date;
  onOpenReports?: () => void;
  onEditTarget?: () => void;
  editor?: React.ReactNode;
}

/**
 * Pure presentation component for PaceToGoalHero (SSR-testable without Relay).
 */
export const PaceToGoalHeroView: React.FC<PaceToGoalHeroViewProps> = ({
  year,
  label,
  current,
  target,
  last7 = 0,
  expectedPacePct,
  paceGapPts,
  paceStatus,
  projectedYearEnd,
  projectedHitDate,
  remainingNeeded,
  requiredMonthlyRate,
  avgPerDemo,
  estimatedDemosNeeded,
  scheduledDemosRemaining,
  chromeless = false,
  now,
  onOpenReports,
  onEditTarget,
  editor,
}) => {
  const metrics = useMemo(
    () => computeBulletGoalMetrics({ current, target, year, now }),
    [current, target, year, now],
  );

  const effectiveExpectedPct =
    typeof expectedPacePct === "number" && Number.isFinite(expectedPacePct)
      ? Math.max(0, Math.min(100, Math.round(expectedPacePct)))
      : metrics.elapsedPct;

  const effectiveGap =
    typeof remainingNeeded === "number" && Number.isFinite(remainingNeeded)
      ? Math.max(0, Math.round(remainingNeeded))
      : metrics.gap;

  const statusMeta = resolveGoalPaceStatusMeta(paceStatus, {
    met: metrics.target > 0 && metrics.current >= metrics.target,
    ahead: metrics.status === "ahead",
  });
  const behind = statusMeta.key === "behind" || statusMeta.key === "at_risk";
  const barTone =
    metrics.target > 0 ? statusMeta.barColor : "rgba(var(--spark-ink-rgb), 0.45)";

  const effectiveGapPts =
    typeof paceGapPts === "number" && Number.isFinite(paceGapPts)
      ? Math.round(paceGapPts)
      : metrics.paceDeltaPts;

  const forecastSummary = useMemo(
    () =>
      formatGoalForecastSummary({
        year,
        target: metrics.target,
        current: metrics.current,
        pacePct: metrics.pacePct,
        paceStatus,
        projectedYearEnd,
        projectedHitDate,
        remainingNeeded: effectiveGap,
        requiredMonthlyRate,
        avgPerDemo,
        estimatedDemosNeeded,
        scheduledDemosRemaining,
      }),
    [
      year,
      metrics,
      paceStatus,
      projectedYearEnd,
      projectedHitDate,
      effectiveGap,
      requiredMonthlyRate,
      avgPerDemo,
      estimatedDemosNeeded,
      scheduledDemosRemaining,
    ],
  );

  const hasProjectedPill =
    metrics.target > 0 &&
    typeof projectedYearEnd === "number" &&
    Number.isFinite(projectedYearEnd) &&
    projectedYearEnd > 0;
  const hasMonthlyNeedPill =
    metrics.target > 0 &&
    effectiveGap > 0 &&
    typeof requiredMonthlyRate === "number" &&
    Number.isFinite(requiredMonthlyRate) &&
    requiredMonthlyRate > 0;

  const markerAlign =
    effectiveExpectedPct > 78
      ? "-100%"
      : effectiveExpectedPct < 18
        ? "0%"
        : "-50%";

  const summaryCols = [
    {
      key: "current",
      label: "Current",
      value: fmt(metrics.current),
      hint:
        metrics.target > 0
          ? `${Math.round(metrics.pacePct)}% of target${last7 > 0 ? ` · +${fmt(last7)} last 7d` : ""}`
          : last7 > 0
            ? `+${fmt(last7)} in last 7d`
            : "Year to date",
      accent: metrics.target > 0 ? barTone : undefined,
    },
    {
      key: "target",
      label: "Target",
      value: metrics.target > 0 ? fmt(metrics.target) : "Not set",
      hint: `${year} annual goal`,
    },
    {
      key: "gap",
      label: "Gap",
      value:
        metrics.target <= 0
          ? "—"
          : effectiveGap > 0
            ? fmt(effectiveGap)
            : "Goal met",
      hint:
        metrics.target <= 0
          ? "Set a target to track gap"
          : effectiveGap > 0
            ? "remaining to goal"
            : `+${fmt(metrics.overTarget)} above target`,
      accent:
        metrics.target <= 0
          ? undefined
          : effectiveGap > 0
            ? behind
              ? statusMeta.barColor
              : undefined
            : "var(--spark-ok-ink)",
    },
    {
      key: "weekly",
      label: "Weekly need",
      value:
        metrics.weeklyNeed == null ? "—" : `${fmt(metrics.weeklyNeed)} / wk`,
      hint:
        metrics.weeklyNeed == null
          ? "No target set"
          : `${metrics.weeksLeft} ${metrics.weeksLeft === 1 ? "week" : "weeks"} left in ${year}`,
      accent:
        metrics.weeklyNeed == null
          ? undefined
          : metrics.weeklyNeed > 0 && behind
            ? statusMeta.barColor
            : metrics.weeklyNeed === 0
              ? "var(--spark-ok-ink)"
              : undefined,
    },
  ];

  return (
    <div
      data-pace-bullet-hero="true"
      className={chromeless ? undefined : "spark-card p-5 lg:p-6"}
    >
      <div className="flex items-start justify-between mb-4 flex-wrap gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p
              className="text-xs font-medium m-0 tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Pace to goal · {year}
            </p>
            {metrics.target > 0 ? (
              <span
                data-testid="goal-pace-status-badge"
                className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold tab-num"
                style={statusMeta.badgeStyle}
              >
                {statusMeta.label}
              </span>
            ) : null}
            {metrics.target > 0 &&
            statusMeta.key !== "met" &&
            effectiveGapPts != null &&
            effectiveGapPts !== 0 ? (
              <span
                className="text-xs font-medium tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {effectiveGapPts > 0 ? `+${effectiveGapPts}` : effectiveGapPts} pts vs pace
              </span>
            ) : null}
          </div>
          <h2
            className="display text-lg lg:text-xl font-bold mt-1 m-0"
            style={{ letterSpacing: "-0.02em" }}
          >
            {label}
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!chromeless && onOpenReports ? (
            <button
              type="button"
              onClick={onOpenReports}
              className="px-3 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer bg-transparent"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Reports →
            </button>
          ) : null}
          {onEditTarget ? (
            <button
              type="button"
              onClick={onEditTarget}
              className="px-3 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer bg-transparent"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Edit target
            </button>
          ) : null}
        </div>
      </div>

      {/* Horizontal Bullet Bar with vertical Year elapsed / expected pace marker */}
      <div className="mt-2 mb-4">
        <div className="relative h-5 mb-1.5">
          <div
            className="absolute top-0 text-xs font-medium tab-num whitespace-nowrap"
            style={{
              left: `${effectiveExpectedPct}%`,
              transform: `translateX(${markerAlign})`,
              color: "var(--spark-text-secondary)",
            }}
          >
            Year elapsed · {effectiveExpectedPct}%
          </div>
        </div>

        <div className="relative py-1">
          <div
            className="relative h-3.5 sm:h-4 w-full rounded-full overflow-hidden"
            style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
            role="progressbar"
            aria-label={`${label} progress toward ${year} target`}
            aria-valuenow={Math.round(metrics.pacePct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            {/* Qualitative calendar-elapsed reference band */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-0"
              style={{
                width: `${effectiveExpectedPct}%`,
                background: "rgba(var(--spark-ink-rgb), 0.06)",
              }}
            />
            {/* Actual progress fill */}
            {metrics.target > 0 ? (
              <div
                className="relative z-[1] h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${metrics.fillWidthPct}%`,
                  background: barTone,
                }}
              />
            ) : null}
          </div>

          {/* Vertical expected-pace / Year elapsed marker across the bullet track */}
          <div
            data-year-elapsed-marker="true"
            data-testid="goal-expected-pace-marker"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 z-[2] w-[2px] rounded-full"
            style={{
              left: `${effectiveExpectedPct}%`,
              background: "var(--spark-text)",
              boxShadow: "0 0 0 2px var(--spark-surface)",
            }}
          />
        </div>

        <div
          className="flex items-center justify-between text-xs tab-num mt-1"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <span>0</span>
          <span>
            {metrics.target > 0
              ? `${Math.round(metrics.pacePct)}% reached`
              : "Set an annual target to enable pace bar"}
          </span>
          <span>{metrics.target > 0 ? fmt(metrics.target) : "Target"}</span>
        </div>
      </div>

      {/* Plain-English forecast summary + projected year-end & required monthly run-rate pills */}
      {forecastSummary || hasProjectedPill || hasMonthlyNeedPill ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 py-3"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {forecastSummary ? (
            <p
              data-testid="goal-forecast-summary"
              className="text-xs font-medium tab-num m-0 leading-relaxed min-w-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {forecastSummary}
            </p>
          ) : null}
          {hasProjectedPill || hasMonthlyNeedPill ? (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {hasProjectedPill ? (
                <span
                  data-testid="goal-projected-pill"
                  className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium tab-num whitespace-nowrap"
                  style={{
                    background: "var(--spark-surface-2)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  Projected: {fmt(Math.round(projectedYearEnd!))}
                </span>
              ) : null}
              {hasMonthlyNeedPill ? (
                <span
                  data-testid="goal-monthly-rate-pill"
                  className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium tab-num whitespace-nowrap"
                  style={{
                    background: "var(--spark-surface-2)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  Need: {fmt(Math.round(requiredMonthlyRate!))}/mo
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Hairline-divided Current / Target / Gap / Weekly need metrics */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 pt-4"
        style={{
          borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        {summaryCols.map((col, idx) => (
          <div
            key={col.key}
            className={`min-w-0 py-1.5 ${
              idx % 2 === 1 ? "pl-4" : "pr-4"
            } ${idx > 0 ? "lg:pl-4" : "lg:pl-0"} ${idx < 3 ? "lg:pr-4" : "lg:pr-0"}`}
            style={{
              borderLeft:
                idx > 0
                  ? "1px solid var(--spark-hairline, var(--spark-border))"
                  : undefined,
            }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {col.label}
            </p>
            <p
              className="display tab-num font-semibold text-lg sm:text-xl mt-1 m-0 truncate leading-tight"
              style={{
                color: col.accent ?? "var(--spark-text)",
                letterSpacing: "-0.025em",
              }}
              title={col.value}
            >
              {col.value}
            </p>
            <p
              className="text-xs tab-num mt-0.5 m-0 truncate"
              style={{ color: "var(--spark-text-meta)" }}
              title={col.hint}
            >
              {col.hint}
            </p>
          </div>
        ))}
      </div>

      {editor}
    </div>
  );
};

const Inner: React.FC<{
  tenantId: string;
  chromeless?: boolean;
  onlyWithTarget?: boolean;
}> = ({ tenantId, chromeless = false, onlyWithTarget = false }) => {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [fetchKey, setFetchKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [commitSetGoals, isSaving] =
    useMutation<SetTenantGoalsMutationType>(SetTenantGoalsMutation);

  const goalsData = useLazyLoadQuery<TenantGoalsQueryType>(
    TenantGoalsQuery,
    { tenantId, year: null, ...territoryArgs },
    {
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );

  const goals = goalsData?.tenantGoals;
  const year = goals?.year ?? new Date().getFullYear();

  const primary = useMemo(() => {
    const items = goals?.items ?? [];
    if (onlyWithTarget) {
      return (
        items.find((i) => i.metric === PRIMARY && i.target > 0) ??
        items.find((i) => i.target > 0) ??
        null
      );
    }
    return (
      items.find((i) => i.metric === PRIMARY) ??
      items.find((i) => i.target > 0) ??
      items[0] ??
      null
    );
  }, [goals, onlyWithTarget]);

  const viewOnly = useViewOnly();
  const openEdit = () => {
    setDraft(primary && primary.target > 0 ? String(primary.target) : "");
    setEditing(true);
  };

  const save = () => {
    if (!primary) return;
    const raw = draft.trim();
    const value = raw === "" ? null : Math.max(0, Math.round(Number(raw)));
    if (raw !== "" && !Number.isFinite(value as number)) {
      showAlert("Enter a whole number target.", "error");
      return;
    }
    const metric = primary.metric as GoalMetric;
    if (!(metric in METRIC_TO_ARG)) {
      showAlert("Unknown metric.", "error");
      return;
    }
    // Preserve sibling targets — setTenantGoals replaces the year row.
    const variables: SetTenantGoalsMutationType["variables"] = {
      tenantId,
      year,
    };
    for (const item of goals?.items ?? []) {
      const key = item.metric as GoalMetric;
      const arg = METRIC_TO_ARG[key] as
        | keyof SetTenantGoalsMutationType["variables"]
        | undefined;
      if (!arg) continue;
      const next =
        key === metric ? value : item.target > 0 ? item.target : null;
      (variables as Record<string, unknown>)[arg] = next;
    }
    commitSetGoals({
      variables,
      onCompleted: (res) => {
        if (res.setTenantGoals) {
          showAlert("Goals updated.", "success");
          setEditing(false);
          setFetchKey((k) => k + 1);
        } else {
          showAlert("Couldn't save goals.", "error");
        }
      },
      onError: (err) => showAlert(err.message || "Couldn't save goals.", "error"),
    });
  };

  if (!goals || (onlyWithTarget && !primary)) return null;

  return (
    <PaceToGoalHeroView
      year={year}
      label={primary?.label ?? "Program pace"}
      current={primary?.current ?? 0}
      target={primary?.target ?? 0}
      last7={primary?.last7 ?? 0}
      expectedPacePct={primary?.expectedPacePct}
      paceGapPts={primary?.paceGapPts}
      paceStatus={primary?.paceStatus}
      projectedYearEnd={primary?.projectedYearEnd}
      projectedHitDate={primary?.projectedHitDate}
      remainingNeeded={primary?.remainingNeeded}
      requiredMonthlyRate={primary?.requiredMonthlyRate}
      avgPerDemo={primary?.avgPerDemo}
      estimatedDemosNeeded={primary?.estimatedDemosNeeded}
      scheduledDemosRemaining={primary?.scheduledDemosRemaining}
      chromeless={chromeless}
      onOpenReports={chromeless ? undefined : () => navigate("/reports")}
      onEditTarget={
        primary && !onlyWithTarget && !viewOnly ? openEdit : undefined
      }
      editor={
        editing && primary ? (
          <div
            className="mt-4 p-4 rounded-xl flex flex-wrap items-end gap-3"
            style={{
              background: "rgba(var(--spark-ink-rgb),0.03)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <label className="flex-1 min-w-[160px]">
              <span
                className="text-xs font-medium block mb-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {primary.label} target
              </span>
              <input
                type="number"
                min={0}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </label>
            <button
              type="button"
              disabled={isSaving}
              onClick={save}
              className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer border-0"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              {isSaving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-2 rounded-xl text-sm cursor-pointer bg-transparent border-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Cancel
            </button>
          </div>
        ) : null
      }
    />
  );
};

export default function PaceToGoalHero({
  tenantId,
  chromeless = false,
  onlyWithTarget = false,
}: {
  tenantId: string;
  /** Skip outer spark-card when nested in a connected bento. */
  chromeless?: boolean;
  /** Read-only, and nothing at all until somebody has set a target. */
  onlyWithTarget?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <Inner
        tenantId={tenantId}
        chromeless={chromeless}
        onlyWithTarget={onlyWithTarget}
      />
    </Suspense>
  );
}

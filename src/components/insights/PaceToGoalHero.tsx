import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { TenantGoalsQuery } from "@/api/queries/TenantGoalsQuery";
import type { TenantGoalsQuery as TenantGoalsQueryType } from "@api/queries/__generated__/TenantGoalsQuery.graphql";
import { SetTenantGoalsMutation } from "@/api/mutations/SetTenantGoalsMutation";
import type { SetTenantGoalsMutation as SetTenantGoalsMutationType } from "@api/mutations/__generated__/SetTenantGoalsMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { computeBulletGoalMetrics } from "./pacingAndFunnelMath";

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

export interface PaceToGoalHeroViewProps {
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

  const behind = metrics.status === "behind";
  const onPace = metrics.status === "ahead";
  const barTone = behind
    ? "var(--spark-orange)"
    : onPace
      ? "var(--spark-ok-ink, var(--spark-lime))"
      : "rgba(var(--spark-ink-rgb), 0.45)";

  const markerAlign =
    metrics.elapsedPct > 78
      ? "-100%"
      : metrics.elapsedPct < 18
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
          : metrics.gap > 0
            ? fmt(metrics.gap)
            : "Goal met",
      hint:
        metrics.target <= 0
          ? "Set a target to track gap"
          : metrics.gap > 0
            ? "remaining to goal"
            : `+${fmt(metrics.overTarget)} above target`,
      accent:
        metrics.target <= 0
          ? undefined
          : metrics.gap > 0
            ? behind
              ? "var(--spark-orange)"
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
            ? "var(--spark-orange)"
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
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tab-num"
                style={
                  behind
                    ? {
                        background: "rgba(210, 72, 27, 0.12)",
                        color: "var(--spark-orange)",
                        border: "1px solid rgba(210, 72, 27, 0.3)",
                      }
                    : {
                        background: "var(--spark-ok-bg)",
                        color: "var(--spark-ok-ink)",
                        border: "1px solid var(--spark-ok-border)",
                      }
                }
              >
                {metrics.statusLabel}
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

      {/* Horizontal Bullet Bar with vertical Year elapsed marker */}
      <div className="mt-2 mb-5">
        <div className="relative h-5 mb-1.5">
          <div
            className="absolute top-0 text-[11px] font-medium tab-num whitespace-nowrap"
            style={{
              left: `${metrics.elapsedPct}%`,
              transform: `translateX(${markerAlign})`,
              color: "var(--spark-text-secondary)",
            }}
          >
            Year elapsed · {metrics.elapsedPct}%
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
                width: `${metrics.elapsedPct}%`,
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

          {/* Vertical Year elapsed marker across the bullet track */}
          <div
            data-year-elapsed-marker="true"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 z-[2] w-[2px] rounded-full"
            style={{
              left: `${metrics.elapsedPct}%`,
              background: "var(--spark-text)",
              boxShadow: "0 0 0 2px var(--spark-surface)",
            }}
          />
        </div>

        <div
          className="flex items-center justify-between text-[11px] tab-num mt-1"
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
              className="text-[11px] tab-num mt-0.5 m-0 truncate"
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

const Inner: React.FC<{ tenantId: string; chromeless?: boolean }> = ({
  tenantId,
  chromeless = false,
}) => {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [commitSetGoals, isSaving] =
    useMutation<SetTenantGoalsMutationType>(SetTenantGoalsMutation);

  const goalsData = useLazyLoadQuery<TenantGoalsQueryType>(
    TenantGoalsQuery,
    { tenantId, year: null },
    {
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );

  const goals = goalsData?.tenantGoals;
  const year = goals?.year ?? new Date().getFullYear();

  const primary = useMemo(() => {
    const items = goals?.items ?? [];
    return (
      items.find((i) => i.metric === PRIMARY) ??
      items.find((i) => i.target > 0) ??
      items[0] ??
      null
    );
  }, [goals]);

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

  if (!goals) return null;

  return (
    <PaceToGoalHeroView
      year={year}
      label={primary?.label ?? "Program pace"}
      current={primary?.current ?? 0}
      target={primary?.target ?? 0}
      last7={primary?.last7 ?? 0}
      chromeless={chromeless}
      onOpenReports={chromeless ? undefined : () => navigate("/reports")}
      onEditTarget={primary ? openEdit : undefined}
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
}: {
  tenantId: string;
  /** Skip outer spark-card when nested in a connected bento. */
  chromeless?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <Inner tenantId={tenantId} chromeless={chromeless} />
    </Suspense>
  );
}

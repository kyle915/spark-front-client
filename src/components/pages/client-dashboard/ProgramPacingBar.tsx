import React, { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { ArrowRight, Check, Pencil, Target } from "lucide-react";
import { ProgramPacingBarQuery } from "@/api/queries/ProgramPacingBarQuery";
import type { ProgramPacingBarQuery as ProgramPacingBarQueryType } from "@api/queries/__generated__/ProgramPacingBarQuery.graphql";
import { CreateActivationPlanMutation } from "@/api/mutations/CreateActivationPlanMutation";
import type { CreateActivationPlanMutation as CreateActivationPlanMutationType } from "@api/mutations/__generated__/CreateActivationPlanMutation.graphql";
import { UpdateActivationPlanMutation } from "@/api/mutations/UpdateActivationPlanMutation";
import type { UpdateActivationPlanMutation as UpdateActivationPlanMutationType } from "@api/mutations/__generated__/UpdateActivationPlanMutation.graphql";
import { CountReel } from "@/motion/CountReel";
import useSparkRole from "@/hooks/useSparkRole";
import { TerritoryScopeBadge } from "@/shared/TerritoryScopeBadge";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import {
  buildBookRemainingUrl,
  canConfigurePacingTarget,
  computePacingMetrics,
  pickActivePacingPlan,
  readPacingPromptDismissed,
  resolvePacingPeriodLabel,
  writePacingPromptDismissed,
} from "./programPacingHelpers";

export const ProgramPacingBar: React.FC<{
  tenantId: string;
  /** Omit duplicate badge when parent page header already shows TerritoryScopeBadge. */
  hideTerritoryBadge?: boolean;
}> = ({ tenantId, hideTerritoryBadge = false }) => {
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const { isAdmin, canToggleRole } = useSparkRole();
  const workspaceRole = useAuthStore((s) => s.workspaceRole);
  const canEditTarget = canConfigurePacingTarget({
    isAdmin,
    canToggleRole,
    workspaceRole,
  });

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [dismissedPrompt, setDismissedPrompt] = useState<boolean>(() =>
    readPacingPromptDismissed(tenantId),
  );
  React.useEffect(() => {
    setDismissedPrompt(readPacingPromptDismissed(tenantId));
  }, [tenantId]);
  const [targetInput, setTargetInput] = useState("");
  const [planNameInput, setPlanNameInput] = useState("Program Wave");
  const [formError, setFormError] = useState<string | null>(null);

  const data = useLazyLoadQuery<ProgramPacingBarQueryType>(
    ProgramPacingBarQuery,
    {
      tenantId,
      activationPlanId: selectedPlanId || null,
      ...territoryArgs,
    },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `${tenantId}|${selectedPlanId}|${scope.states.join(",")}|${scope.chains.join(",")}|${refreshKey}`,
    },
  );

  const [commitUpdate, updating] =
    useMutation<UpdateActivationPlanMutationType>(UpdateActivationPlanMutation);
  const [commitCreate, creating] =
    useMutation<CreateActivationPlanMutationType>(CreateActivationPlanMutation);

  const plans = useMemo(
    () => data.activationPlans ?? [],
    [data.activationPlans],
  );
  const targetedPlans = useMemo(
    () =>
      plans.filter(
        (p) => typeof p.targetCount === "number" && p.targetCount > 0,
      ),
    [plans],
  );
  const activePlan = useMemo(() => {
    if (selectedPlanId) {
      return plans.find((p) => p.id === selectedPlanId) ?? null;
    }
    return pickActivePacingPlan(plans);
  }, [plans, selectedPlanId]);

  const pacing = data.programPacing;
  const metrics = useMemo(
    () =>
      computePacingMetrics({
        completed: pacing.completed,
        scheduled: pacing.scheduled,
        target: pacing.target,
        remaining: pacing.remaining,
        pacePct: pacing.pacePct,
      }),
    [pacing],
  );

  const periodLabel = resolvePacingPeriodLabel({
    pacing,
    activePlan,
    targetedPlanCount: targetedPlans.length,
    selectedPlanId,
  });
  const saving = updating || creating;

  const refreshPacing = () => {
    void fetchQuery<ProgramPacingBarQueryType>(
      environment,
      ProgramPacingBarQuery,
      {
        tenantId,
        activationPlanId: selectedPlanId || null,
        ...territoryArgs,
      },
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .finally(() => setRefreshKey((k) => k + 1));
  };

  const openEditor = () => {
    setFormError(null);
    setTargetInput(
      activePlan?.targetCount != null
        ? String(activePlan.targetCount)
        : metrics.hasTarget
          ? String(metrics.target)
          : "100",
    );
    setPlanNameInput(activePlan?.name ?? "Q4 Program Wave");
    setEditing(true);
  };

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(targetInput.trim());
    if (!Number.isFinite(parsed) || parsed < 1) {
      setFormError("Enter a demo target of at least 1.");
      return;
    }
    const nextTarget = Math.round(parsed);
    setFormError(null);

    if (activePlan) {
      commitUpdate({
        variables: {
          input: {
            id: activePlan.id,
            targetCount: nextTarget,
          },
        },
        onCompleted: (resp) => {
          if (!resp.updateActivationPlan?.success) {
            setFormError(
              resp.updateActivationPlan?.message ||
                "Unable to update target right now.",
            );
            return;
          }
          showAlert("Program target updated.", "success");
          setEditing(false);
          refreshPacing();
        },
        onError: (err) => setFormError(err.message),
      });
      return;
    }

    const name = planNameInput.trim() || "Program Wave";
    commitCreate({
      variables: {
        input: {
          tenantId,
          name,
          targetCount: nextTarget,
        },
      },
      onCompleted: (resp) => {
        if (!resp.createActivationPlan?.success) {
          setFormError(
            resp.createActivationPlan?.message ||
              "Unable to create target plan right now.",
          );
          return;
        }
        showAlert("Program target saved.", "success");
        setEditing(false);
        refreshPacing();
      },
      onError: (err) => setFormError(err.message),
    });
  };

  if (!metrics.hasTarget) {
    if ((!canEditTarget || dismissedPrompt) && !editing) return null;
    return (
      <section
        className="spark-card px-4 py-2.5"
        aria-label="Program pacing target"
      >
        {!editing ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Target
                size={15}
                strokeWidth={1.9}
                className="shrink-0"
                style={{ color: "var(--spark-text-secondary)" }}
              />
              <p
                className="text-xs sm:text-sm m-0"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Set a wave or quarterly demo target to track pacing.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openEditor}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-90"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Set target
              </button>
              <button
                type="button"
                onClick={() => {
                  writePacingPromptDismissed(tenantId);
                  setDismissedPrompt(true);
                }}
                className="text-xs px-1.5 py-1 cursor-pointer bg-transparent border-0"
                style={{ color: "var(--spark-text-meta)" }}
                aria-label="Dismiss target prompt"
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveTarget} className="space-y-2.5">
            <div className="flex flex-wrap items-end gap-2.5">
              {!activePlan ? (
                <label className="flex-1 min-w-[160px] space-y-1 text-xs">
                  <span style={{ color: "var(--spark-text-secondary)" }}>
                    Plan name
                  </span>
                  <input
                    type="text"
                    value={planNameInput}
                    onChange={(e) => setPlanNameInput(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg text-xs"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                    required
                  />
                </label>
              ) : null}
              <label className="w-36 space-y-1 text-xs">
                <span style={{ color: "var(--spark-text-secondary)" }}>
                  Target demos
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg text-xs tab-num"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                  required
                />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-90"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {saving ? "Saving…" : "Save target"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer bg-transparent"
                style={{
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Cancel
              </button>
            </div>
            {formError ? (
              <p className="text-xs m-0" style={{ color: "var(--spark-flag-ink)" }}>
                {formError}
              </p>
            ) : null}
          </form>
        )}
      </section>
    );
  }

  return (
    <section
      className="spark-card p-4 sm:p-5 space-y-2.5"
      aria-label="Program commitment pacing"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="text-xs font-semibold uppercase tracking-[0.06em]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {periodLabel}
          </span>
          {targetedPlans.length > 1 ? (
            <select
              aria-label="Filter pacing by plan"
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="text-xs px-2 py-1 rounded-lg"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <option value="">All active targets</option>
              {targetedPlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.targetCount})
                </option>
              ))}
            </select>
          ) : null}
          {scope.active && !hideTerritoryBadge ? (
            <TerritoryScopeBadge
              scope={scope}
              onResetToNational={() => setTerritoryMode("national")}
            />
          ) : null}
          {metrics.hit85Milestone ? (
            <Link
              to="/requests/create"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium no-underline transition hover:opacity-90"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
            >
              85%+ committed · Plan next wave
            </Link>
          ) : null}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canEditTarget && activePlan && (selectedPlanId || targetedPlans.length <= 1) ? (
            <button
              type="button"
              onClick={openEditor}
              aria-label="Edit demo target"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer bg-transparent transition hover:opacity-80"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <Pencil size={11.5} strokeWidth={1.9} />
              Edit target
            </button>
          ) : null}
          {metrics.effectiveRemaining > 0 ? (
            <Link
              to={buildBookRemainingUrl(metrics.effectiveRemaining)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold no-underline transition hover:opacity-90 active:scale-[0.98]"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              <span>Book remaining {metrics.effectiveRemaining}</span>
              <ArrowRight size={12.5} strokeWidth={2.1} />
            </Link>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold"
              style={{
                background: "var(--spark-ok-bg)",
                border: "1px solid var(--spark-ok-border)",
                color: "var(--spark-ok-ink)",
              }}
            >
              <Check size={12} strokeWidth={2.2} />
              Fully committed
            </span>
          )}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSaveTarget}
          className="flex flex-wrap items-end gap-2.5 pt-1"
        >
          <label className="w-40 space-y-1 text-xs">
            <span style={{ color: "var(--spark-text-secondary)" }}>
              Target demos
            </span>
            <input
              type="number"
              min={1}
              step={1}
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg text-xs tab-num"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
              required
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer bg-transparent"
            style={{
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Cancel
          </button>
          {formError ? (
            <p className="text-xs m-0 w-full" style={{ color: "var(--spark-flag-ink)" }}>
              {formError}
            </p>
          ) : null}
        </form>
      ) : null}

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p
          className="text-base sm:text-lg font-semibold tab-num m-0"
          style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
        >
          <CountReel value={metrics.safeCompleted} /> of{" "}
          <CountReel value={metrics.target} /> demos completed
        </p>
        <p
          className="text-xs sm:text-sm tab-num m-0"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <strong style={{ color: "var(--spark-text)" }}>
            <CountReel value={metrics.safeCompleted} />
          </strong>{" "}
          completed ·{" "}
          <strong style={{ color: "var(--spark-text)" }}>
            <CountReel value={metrics.safeScheduled} />
          </strong>{" "}
          scheduled ·{" "}
          <strong style={{ color: "var(--spark-text)" }}>
            <CountReel value={metrics.effectiveRemaining} />
          </strong>{" "}
          left to book
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="Program demo commitment progress"
        aria-valuemin={0}
        aria-valuemax={metrics.target}
        aria-valuenow={Math.min(metrics.target, metrics.committed)}
        className="relative h-2.5 w-full rounded-full overflow-hidden"
        style={{ background: "rgba(var(--spark-ink-rgb), 0.09)" }}
      >
        {metrics.scheduledBarPct > 0 ? (
          <div
            className="absolute inset-0 origin-left"
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, (metrics.completedBarPct + metrics.scheduledBarPct) / 100))})`,
              backgroundImage:
                "repeating-linear-gradient(135deg, rgba(var(--spark-ink-rgb), 0.44) 0 5px, rgba(var(--spark-ink-rgb), 0.16) 5px 10px)",
              transition: "transform 280ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          />
        ) : null}
        {metrics.completedBarPct > 0 ? (
          <div
            className="absolute inset-0 origin-left"
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, metrics.completedBarPct / 100))})`,
              background: "var(--spark-lime)",
              transition: "transform 280ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          />
        ) : null}
      </div>
    </section>
  );
};

export default ProgramPacingBar;

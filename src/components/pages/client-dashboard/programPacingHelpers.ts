export interface RawPacingInput {
  completed: number;
  scheduled: number;
  target: number | null | undefined;
  remaining: number | null | undefined;
  pacePct: number | null | undefined;
}

export interface ComputedPacingMetrics {
  hasTarget: boolean;
  target: number;
  safeCompleted: number;
  safeScheduled: number;
  effectiveRemaining: number;
  committed: number;
  committedRatio: number;
  completedBarPct: number;
  scheduledBarPct: number;
  hit85Milestone: boolean;
}

export function computePacingMetrics(
  input: RawPacingInput,
): ComputedPacingMetrics {
  const safeCompleted = Math.max(0, Math.round(input.completed || 0));
  const safeScheduled = Math.max(0, Math.round(input.scheduled || 0));
  const rawTarget =
    typeof input.target === "number" && Number.isFinite(input.target)
      ? Math.round(input.target)
      : 0;
  const hasTarget = rawTarget > 0;
  if (!hasTarget) {
    return {
      hasTarget: false,
      target: 0,
      safeCompleted,
      safeScheduled,
      effectiveRemaining: 0,
      committed: safeCompleted + safeScheduled,
      committedRatio: 0,
      completedBarPct: 0,
      scheduledBarPct: 0,
      hit85Milestone: false,
    };
  }

  const target = rawTarget;
  const effectiveRemaining = Math.max(
    0,
    typeof input.remaining === "number" && Number.isFinite(input.remaining)
      ? Math.round(input.remaining)
      : target - safeCompleted - safeScheduled,
  );
  const committed = safeCompleted + safeScheduled;
  const committedRatio = committed / target;
  const completedBarPct = Math.min(100, (safeCompleted / target) * 100);
  const scheduledBarPct = Math.min(
    Math.max(0, 100 - completedBarPct),
    (safeScheduled / target) * 100,
  );
  const hit85Milestone =
    committedRatio >= 0.85 || (input.pacePct ?? 0) >= 85;

  return {
    hasTarget: true,
    target,
    safeCompleted,
    safeScheduled,
    effectiveRemaining,
    committed,
    committedRatio,
    completedBarPct,
    scheduledBarPct,
    hit85Milestone,
  };
}

export interface PacingPlanSummary {
  id: string;
  uuid: string;
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  targetCount?: number | null;
}

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = iso.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return "";
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function pickActivePacingPlan<T extends PacingPlanSummary>(
  plans: ReadonlyArray<T>,
  todayIso?: string,
): T | null {
  const targeted = plans.filter(
    (p) => typeof p.targetCount === "number" && p.targetCount > 0,
  );
  if (targeted.length === 1) return targeted[0];
  if (targeted.length > 1) {
    const today =
      todayIso ?? new Date().toISOString().slice(0, 10);
    const active = targeted.find((p) => {
      const startOk = !p.startDate || p.startDate.slice(0, 10) <= today;
      const endOk = !p.endDate || p.endDate.slice(0, 10) >= today;
      return startOk && endOk;
    });
    return active ?? targeted[0];
  }
  return plans[0] ?? null;
}

export function formatPacingPeriodLabel(
  pacing: {
    planName?: string | null;
    startDate?: string | null;
    endDate?: string | null;
  },
  selectedPlan?: PacingPlanSummary | null,
): string {
  const title = pacing.planName?.trim() || selectedPlan?.name?.trim() || "Program pacing";
  const s = fmtShortDate(pacing.startDate ?? selectedPlan?.startDate);
  const e = fmtShortDate(pacing.endDate ?? selectedPlan?.endDate);
  if (s && e) return `${title} · ${s} – ${e}`;
  if (s) return `${title} · From ${s}`;
  if (e) return `${title} · Through ${e}`;
  return title;
}

export function resolvePacingPeriodLabel(opts: {
  pacing: {
    planName?: string | null;
    startDate?: string | null;
    endDate?: string | null;
  };
  activePlan?: PacingPlanSummary | null;
  targetedPlanCount: number;
  selectedPlanId: string;
}): string {
  if (opts.targetedPlanCount > 1 && !opts.selectedPlanId) {
    return formatPacingPeriodLabel(
      {
        planName: opts.pacing.planName?.trim() || "All active targets",
        startDate: opts.pacing.startDate,
        endDate: opts.pacing.endDate,
      },
      null,
    );
  }
  return formatPacingPeriodLabel(opts.pacing, opts.activePlan);
}

export function buildBookRemainingUrl(remaining: number): string {
  const count = Math.max(1, Math.min(100, Math.round(remaining || 1)));
  return `/account-map?planWave=1&count=${count}`;
}

export function pacingPromptStorageKey(tenantId: string): string {
  return `spark:pacingPromptDismissed:${tenantId || "default"}`;
}

export function readPacingPromptDismissed(tenantId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(pacingPromptStorageKey(tenantId)) === "1";
  } catch {
    return false;
  }
}

export function writePacingPromptDismissed(tenantId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(pacingPromptStorageKey(tenantId), "1");
  } catch {
    /* ignore storage errors */
  }
}

export function canConfigurePacingTarget(opts: {
  isAdmin: boolean;
  canToggleRole?: boolean;
  workspaceRole?: string | null;
}): boolean {
  if (opts.isAdmin || opts.canToggleRole) return true;
  return (opts.workspaceRole || "").trim().toLowerCase() === "brand_admin";
}

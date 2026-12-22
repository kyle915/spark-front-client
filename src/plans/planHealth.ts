/**
 * Leadership health for an Activation Plan pipeline.
 * Uses only trusted counts: planned / staffed / executed / verified.
 */

import { computePlanRunRateCallout, localDayKey } from "./planChannels";

export type PlanPipeline = {
  planned: number;
  approved: number;
  staffed: number;
  executed: number;
  verified: number;
  /** Stops that wrapped with no recap filed. */
  recapsDue?: number;
};

export type PlanHealthKind =
  | "empty"
  | "on_track"
  | "needs_staffing"
  | "needs_recaps"
  | "done";

export type PlanHealth = {
  kind: PlanHealthKind;
  label: string;
  color: string;
};

export function planHealth(pipeline: PlanPipeline): PlanHealth {
  const { planned, staffed, executed, verified } = pipeline;
  if (planned <= 0) {
    return {
      kind: "empty",
      label: "No requests",
      color: "rgba(var(--spark-ink-rgb, 255,255,255),0.5)",
    };
  }
  if (verified >= planned && planned > 0) {
    return {
      kind: "done",
      label: "Complete",
      color: "var(--spark-lime)",
    };
  }
  const staffGap = planned - staffed;
  const recapGap = staffed - executed;
  if (staffGap > planned * 0.35 || (staffed === 0 && planned > 0)) {
    return {
      kind: "needs_staffing",
      label: "Needs staffing",
      color: "var(--spark-orange)",
    };
  }
  if (recapGap > 0 && executed < staffed * 0.7) {
    return {
      kind: "needs_recaps",
      label: "Needs recaps",
      color: "var(--spark-orange)",
    };
  }
  return {
    kind: "on_track",
    label: "On track",
    color: "var(--spark-lime)",
  };
}

export function isPureCaseDropChannels(
  channels?: readonly string[] | null,
): boolean {
  if (!channels || channels.length === 0) return false;
  const cleaned = channels
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  return (
    cleaned.length > 0 && cleaned.every((c) => c === "product_seeding")
  );
}

export function pipelineLabelsForChannels(
  channels?: readonly string[] | null,
): Array<{ key: Exclude<keyof PlanPipeline, "recapsDue">; label: string }> {
  if (isPureCaseDropChannels(channels)) {
    return [
      { key: "planned", label: "Planned" },
      { key: "approved", label: "Approved" },
      { key: "staffed", label: "Shipped / Ready" },
      { key: "executed", label: "Delivered" },
      { key: "verified", label: "Verified" },
    ];
  }
  return [
    { key: "planned", label: "Planned" },
    { key: "approved", label: "Approved" },
    { key: "staffed", label: "Staffed" },
    { key: "executed", label: "Recapped" },
    { key: "verified", label: "Reviewed" },
  ];
}

/**
 * Channel-aware leadership health for Plans UI.
 * Pure Case Drop plans never show "Needs staffing" — they report Draft,
 * Pending approval, In fulfillment, or Completed.
 */
export function planHealthForChannels(
  pipeline: PlanPipeline,
  channels?: readonly string[] | null,
  stage?: string | null,
): PlanHealth {
  const pureDrop = isPureCaseDropChannels(channels);
  const normStage = (stage ?? "").trim().toLowerCase();
  const { planned, approved, executed, verified } = pipeline;

  if (planned <= 0) {
    return {
      kind: "empty",
      label:
        normStage === "draft"
          ? pureDrop
            ? "Draft · 0 drops"
            : "Draft · 0 stops"
          : pureDrop
            ? "No drops yet"
            : "No stops yet",
      color: "var(--spark-text-meta)",
    };
  }

  if (pureDrop) {
    if (verified >= planned) {
      return {
        kind: "done",
        label: "Completed",
        color: "var(--spark-ok-ink, #00795c)",
      };
    }
    if (approved < planned) {
      return {
        kind: "needs_staffing",
        label: "Pending approval",
        color: "var(--spark-orange, #c8501a)",
      };
    }
    if (executed < planned) {
      return {
        kind: "needs_recaps",
        label: "In fulfillment",
        color: "var(--spark-ok-ink, #00795c)",
      };
    }
    return {
      kind: "on_track",
      label: "On track",
      color: "var(--spark-ok-ink, #00795c)",
    };
  }

  if (approved === 0 && planned > 0) {
    return {
      kind: "needs_staffing",
      label: "Pending approval",
      color: "var(--spark-orange, #c8501a)",
    };
  }

  const base = planHealth(pipeline);
  if (base.kind === "done" || base.kind === "on_track") {
    return { ...base, color: "var(--spark-ok-ink, #00795c)" };
  }
  return base;
}

export type PlanStatus = {
  kind: PlanHealthKind;
  label: string;
  /** Someone has to do something before this plan can move on. */
  needsAction: boolean;
};

export type PlanStep = {
  key: "recaps" | "approve" | "staff" | "review" | "schedule";
  label: string;
  detail: string;
  needsAction: boolean;
};

export type PlanStatusInput = {
  pipeline: PlanPipeline;
  startDate?: string | null;
  endDate?: string | null;
  targetCount?: number | null;
  outcomes?: { pendingApprovalCount?: number | null } | null;
};

type PlanStatusOptions = { today?: Date; isClient?: boolean };

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * A client counts a recap once it is approved. Until then it is still on its
 * way, whether the ambassador or the reviewer has it.
 */
export function pipelineForViewer<P extends PlanPipeline>(
  pipeline: P,
  isClient: boolean,
  channels?: readonly string[] | null,
): P {
  if (!isClient || isPureCaseDropChannels(channels)) return pipeline;
  const { executed, verified, recapsDue = 0 } = pipeline;
  return {
    ...pipeline,
    executed: verified,
    recapsDue: recapsDue + Math.max(0, executed - verified),
  };
}

/**
 * Everything left to do on a plan, most pressing first. Recaps only count as
 * missing once the stop has wrapped. Staffing and recaps are Ignite's job, so
 * a client is never shown them as a task.
 */
export function planNextSteps(
  plan: PlanStatusInput,
  channels?: readonly string[] | null,
  { today = new Date(), isClient = false }: PlanStatusOptions = {},
): PlanStep[] {
  const { planned, approved, staffed, executed, verified, recapsDue = 0 } =
    plan.pipeline;
  const drop = isPureCaseDropChannels(channels);
  const over = planWindowKind(plan.startDate, plan.endDate, today) === "past";
  const pending = plan.outcomes?.pendingApprovalCount ?? 0;
  const short = Math.max(0, (plan.targetCount ?? 0) - planned);
  const steps: PlanStep[] = [];

  if (recapsDue > 0 && !isClient) {
    steps.push({
      key: "recaps",
      label: `${plural(recapsDue, "recap")} missing`,
      detail: "These stops have wrapped and no recap is in.",
      needsAction: true,
    });
  }
  if (pending > 0 && !over) {
    steps.push({
      key: "approve",
      label: `${pending} to approve`,
      detail: "Stops are booked once they are approved.",
      needsAction: true,
    });
  }
  if (!drop && !isClient && !over && approved > staffed) {
    steps.push({
      key: "staff",
      label: `${approved - staffed} to staff`,
      detail: "Approved stops with no ambassador booked.",
      needsAction: true,
    });
  }
  if (!drop && !isClient && executed > verified) {
    steps.push({
      key: "review",
      label: `${plural(executed - verified, "recap")} to review`,
      detail: "Results count once a recap is approved.",
      needsAction: true,
    });
  }
  if (planned > 0 && short > 0 && !over) {
    const pace = computePlanRunRateCallout({
      planned,
      verified,
      targetCount: plan.targetCount,
      startDate: plan.startDate,
      endDate: plan.endDate,
      todayIso: localDayKey(today),
    });
    steps.push({
      key: "schedule",
      label: `${short} left to schedule`,
      detail: pace?.perWeek
        ? `About ${pace.perWeek} a week to finish by ${shortPlanDate(plan.endDate!, today)}.`
        : "Add an end date to see the weekly pace.",
      needsAction: pace?.tone === "warn",
    });
  }
  return steps;
}

/** The one thing to know about a plan in a list: its next step, or where it stands. */
export function planStatus(
  plan: PlanStatusInput,
  channels?: readonly string[] | null,
  options: PlanStatusOptions = {},
): PlanStatus {
  const { today = new Date(), isClient = false } = options;
  const { planned, approved, staffed, verified, recapsDue = 0 } = plan.pipeline;
  const drop = isPureCaseDropChannels(channels);
  const calm = (kind: PlanHealthKind, label: string): PlanStatus => ({
    kind,
    label,
    needsAction: false,
  });

  if (planned <= 0) return calm("empty", drop ? "No drops yet" : "No stops yet");

  const steps = planNextSteps(plan, channels, options);
  const next = steps.find((s) => s.needsAction);
  if (next) {
    const kind: PlanHealthKind =
      next.key === "recaps" || next.key === "review"
        ? "needs_recaps"
        : next.key === "schedule"
          ? "on_track"
          : "needs_staffing";
    return { kind, label: next.label, needsAction: true };
  }

  const when = planWindowKind(plan.startDate, plan.endDate, today);
  const short = Math.max(0, (plan.targetCount ?? 0) - planned);
  if (isClient && recapsDue > 0) return calm("on_track", "Recaps coming in");
  if (when === "past") {
    return calm("done", short > 0 ? `Ended ${short} short of goal` : "Complete");
  }
  if (isClient && !drop && approved > staffed) {
    return calm("on_track", `${approved - staffed} being staffed`);
  }
  if (verified >= planned && short === 0) return calm("done", "Complete");
  if (steps[0]) return calm("on_track", steps[0].label);
  return calm("on_track", when === "active" ? "On track" : "Ready");
}

/** Execution rate: verified / planned (0–1). */
export function planVerifiedRate(pipeline: PlanPipeline): number {
  if (pipeline.planned <= 0) return 0;
  return Math.min(1, pipeline.verified / pipeline.planned);
}

export function planStaffedRate(pipeline: PlanPipeline): number {
  if (pipeline.planned <= 0) return 0;
  return Math.min(1, pipeline.staffed / pipeline.planned);
}

export type PlanWindowKind = "upcoming" | "active" | "past" | "undated";

export function planWindowKind(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  today = new Date(),
): PlanWindowKind {
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  const start = startDate ? new Date(`${startDate.slice(0, 10)}T00:00:00`) : null;
  const end = endDate ? new Date(`${endDate.slice(0, 10)}T00:00:00`) : null;
  if (!start && !end) return "undated";
  if (end && end < t) return "past";
  if (start && start > t) return "upcoming";
  return "active";
}

export function formatPlanWindow(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): string {
  if (!startDate && !endDate) return "No dates set";
  const fmt = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
  if (startDate && endDate) return `${fmt(startDate)} → ${fmt(endDate)}`;
  if (startDate) return `From ${fmt(startDate)}`;
  return `Through ${fmt(endDate!)}`;
}

/** "Jan 5", with the year only when it is not this one. */
export function shortPlanDate(iso: string, today = new Date()): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(y === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Short dates for a row: "Jan 5 – Feb 5". */
export function shortPlanWindow(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  today = new Date(),
): string {
  if (startDate && endDate) {
    // The year goes at the end once, unless the plan crosses into a new one.
    const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
    const from = shortPlanDate(
      startDate,
      sameYear ? new Date(Number(startDate.slice(0, 4)), 0, 1) : today,
    );
    return `${from} – ${shortPlanDate(endDate, today)}`;
  }
  if (startDate) return `From ${shortPlanDate(startDate, today)}`;
  return endDate ? `Through ${shortPlanDate(endDate, today)}` : "No dates";
}

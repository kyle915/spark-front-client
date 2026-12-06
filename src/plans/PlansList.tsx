/**
 * Multi-Channel Activation Plans portfolio — Retail Sampling, Event Activations,
 * Field Sampling & Product Seeding / Case Drops with live outcome rollups.
 */

import { Suspense, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import {
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { motion, AnimatePresence } from "framer-motion";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useAuthStore } from "@/store/authStore";
import { isTorchTenant } from "@/field/torch";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { ActivationPlansQuery } from "@/api/queries/ActivationPlansQuery";
import type { ActivationPlansQuery as ActivationPlansQueryType } from "@api/queries/__generated__/ActivationPlansQuery.graphql";
import { CreateActivationPlanMutation } from "@/api/mutations/CreateActivationPlanMutation";
import type { CreateActivationPlanMutation as CreateActivationPlanMutationType } from "@api/mutations/__generated__/CreateActivationPlanMutation.graphql";
import ActivationPlanPipelineStrip from "@/plans/ActivationPlanPipelineStrip";
import {
  formatPlanWindow,
  planHealth,
  planStaffedRate,
  planVerifiedRate,
  planWindowKind,
  type PlanWindowKind,
} from "@/plans/planHealth";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  PLAN_STAGES,
  isPlanChannelKey,
  normalizeStageKey,
  targetInputLabelForChannels,
  targetUnitLabelForChannels,
  type PlanChannelKey,
  type PlanStageKey,
} from "@/plans/planChannels";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkFilterBar from "@/shared/SparkFilterBar";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import "@/plans/plans.css";

type PlanRow = NonNullable<
  ActivationPlansQueryType["response"]["activationPlans"]
>[number];

type WindowFilter = "all" | PlanWindowKind;
type ChannelFilter = "all" | PlanChannelKey;
type SortKey = "start" | "name" | "health" | "planned";
type ViewMode = "cards" | "list";

const WINDOW_LABEL: Record<PlanWindowKind, string> = {
  upcoming: "Upcoming",
  active: "Active",
  past: "Past",
  undated: "No dates",
};

const healthRank: Record<string, number> = {
  needs_staffing: 0,
  needs_recaps: 1,
  empty: 2,
  on_track: 3,
  done: 4,
};

type PlanPreset = {
  name: string;
  brief: string;
  markets?: string;
  channels?: PlanChannelKey[];
  targetCount?: string;
  targetCases?: string;
};

function parsePositiveInt(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function parsePositiveFloat(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, "").trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function parseCsvTags(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function planChannelKeys(plan: PlanRow): PlanChannelKey[] {
  const set = new Set<PlanChannelKey>();
  for (const ch of plan.activationTypes ?? []) {
    if (isPlanChannelKey(ch)) set.add(ch);
  }
  for (const c of plan.outcomes?.channelCounts ?? []) {
    if (isPlanChannelKey(c.channel)) set.add(c.channel);
  }
  return PLAN_CHANNEL_ORDER.filter((ch) => set.has(ch));
}

const CreatePlanSheet: React.FC<{
  open: boolean;
  isClient: boolean;
  initialPreset?: PlanPreset | null;
  onClose: () => void;
  onCreated: (uuid?: string | null) => void;
}> = ({ open, isClient, initialPreset = null, onClose, onCreated }) => {
  const { tenantId } = useAuthStore();
  const { showAlert } = useAlertStore();
  const [commit, inFlight] = useMutation<CreateActivationPlanMutationType>(
    CreateActivationPlanMutation,
  );
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [channels, setChannels] = useState<PlanChannelKey[]>(["retail"]);
  const [stage, setStage] = useState<PlanStageKey>(
    isClient ? "proposed" : "active",
  );
  const [brief, setBrief] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [targetCount, setTargetCount] = useState("");
  const [targetSamples, setTargetSamples] = useState("");
  const [targetUnitsSold, setTargetUnitsSold] = useState("");
  const [targetCases, setTargetCases] = useState("");
  const [budgetDollars, setBudgetDollars] = useState("");
  const [markets, setMarkets] = useState("");
  const [focusRetailers, setFocusRetailers] = useState("");
  const [focusSkus, setFocusSkus] = useState("");

  useEscapeClose(open, onClose, {
    priority: LAYER_PRIORITY.FILTER,
    saving: inFlight,
  });

  useEffect(() => {
    if (!open) return;
    if (initialPreset) {
      setName(initialPreset.name);
      setBrief(initialPreset.brief);
      setMarkets(initialPreset.markets ?? "");
      setChannels(
        initialPreset.channels?.length ? initialPreset.channels : ["retail"],
      );
      setTargetCount(initialPreset.targetCount ?? "");
      setTargetCases(initialPreset.targetCases ?? "");
      setStage(isClient ? "proposed" : "active");
      setStep(2);
    } else {
      setStage(isClient ? "proposed" : "active");
    }
  }, [open, initialPreset, isClient]);

  const toggleChannel = (ch: PlanChannelKey) => {
    setChannels((prev) =>
      prev.includes(ch)
        ? prev.filter((item) => item !== ch)
        : PLAN_CHANNEL_ORDER.filter((k) => k === ch || prev.includes(k)),
    );
  };

  const reset = () => {
    setStep(1);
    setName("");
    setChannels(["retail"]);
    setStage(isClient ? "proposed" : "active");
    setBrief("");
    setStartDate("");
    setEndDate("");
    setTargetCount("");
    setTargetSamples("");
    setTargetUnitsSold("");
    setTargetCases("");
    setBudgetDollars("");
    setMarkets("");
    setFocusRetailers("");
    setFocusSkus("");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !name.trim()) return;
    commit({
      variables: {
        input: {
          tenantId,
          name: name.trim(),
          conceptBrief: brief.trim() || null,
          startDate: startDate || null,
          endDate: endDate || null,
          markets: parseCsvTags(markets),
          activationTypes: channels,
          stage,
          targetCount: parsePositiveInt(targetCount),
          targetSamples: parsePositiveInt(targetSamples),
          targetUnitsSold: parsePositiveInt(targetUnitsSold),
          targetCases: parsePositiveInt(targetCases),
          budgetDollars: parsePositiveFloat(budgetDollars),
          focusRetailers: parseCsvTags(focusRetailers),
          focusSkus: parseCsvTags(focusSkus),
        },
      },
      onCompleted: (resp) => {
        const r = resp.createActivationPlan;
        if (!r?.success) {
          showAlert(r?.message || "Could not create plan", "error");
          return;
        }
        showAlert("Plan created", "success");
        const uuid = r.activationPlan?.uuid;
        reset();
        onClose();
        onCreated(uuid);
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  if (!open) return null;

  const showRetailGoals = channels.length === 0 || channels.includes("retail");
  const showCasesGoal =
    channels.length === 0 || channels.includes("product_seeding");

  return (
    <motion.form
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      onSubmit={submit}
      className="spark-card space-y-4 max-w-2xl w-full"
    >
      <div>
        <h2 className="spark-title text-xl font-semibold">
          {isClient ? "Propose a campaign plan" : "New campaign plan"}
        </h2>
        <p className="spark-support mt-1 text-sm">
          {step === 1
            ? "Name the plan and pick the activation channels included."
            : "Set the window, targets, budget, and priority accounts or SKUs."}
        </p>
      </div>

      {step === 1 ? (
        <div className="space-y-4">
          <label className="text-sm space-y-1.5 block">
            <span style={{ color: "var(--plan-muted)" }}>Campaign name</span>
            <input
              className="plans-input"
              placeholder="e.g. Q3 West Coast Retail + Field + Case Drops"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
          </label>
          <div className="space-y-2">
            <span
              className="text-sm block"
              style={{ color: "var(--plan-muted)" }}
            >
              Activation channels (select one or more)
            </span>
            <div className="flex flex-wrap gap-2">
              {PLAN_CHANNEL_ORDER.map((ch) => {
                const meta = PLAN_CHANNELS[ch];
                const on = channels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleChannel(ch)}
                    className={`plans-chip ${on ? "plans-chip-on" : ""}`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="text-sm space-y-1.5 block">
            <span style={{ color: "var(--plan-muted)" }}>Plan stage</span>
            <select
              className="plans-input"
              value={stage}
              onChange={(e) => setStage(normalizeStageKey(e.target.value))}
            >
              <option value="draft">Draft — internal planning</option>
              <option value="proposed">Proposed — ready for co-approval</option>
              <option value="active">Active — live execution</option>
            </select>
          </label>
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {PLAN_CHANNEL_ORDER.map((ch) => {
              const meta = PLAN_CHANNELS[ch];
              const on = channels.includes(ch);
              return (
                <button
                  key={ch}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleChannel(ch)}
                  className={`plans-chip text-xs ${on ? "plans-chip-on" : ""}`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>Start date</span>
              <input
                type="date"
                className="plans-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>End date</span>
              <input
                type="date"
                className="plans-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>
                {targetInputLabelForChannels(channels)}
              </span>
              <input
                type="number"
                min={1}
                step={1}
                className="plans-input"
                placeholder="e.g. 40"
                value={targetCount}
                onChange={(e) => setTargetCount(e.target.value)}
              />
            </label>
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>
                Campaign budget (USD, optional)
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                className="plans-input"
                placeholder="e.g. 18000"
                value={budgetDollars}
                onChange={(e) => setBudgetDollars(e.target.value)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>
                Target samples
              </span>
              <input
                type="number"
                min={1}
                step={1}
                className="plans-input"
                placeholder="e.g. 5000"
                value={targetSamples}
                onChange={(e) => setTargetSamples(e.target.value)}
              />
            </label>
            {showRetailGoals ? (
              <label className="text-sm space-y-1.5 block">
                <span style={{ color: "var(--plan-muted)" }}>
                  Target units sold
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="plans-input"
                  placeholder="e.g. 900"
                  value={targetUnitsSold}
                  onChange={(e) => setTargetUnitsSold(e.target.value)}
                />
              </label>
            ) : null}
            {showCasesGoal ? (
              <label className="text-sm space-y-1.5 block">
                <span style={{ color: "var(--plan-muted)" }}>
                  Target cases dropped
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="plans-input"
                  placeholder="e.g. 60"
                  value={targetCases}
                  onChange={(e) => setTargetCases(e.target.value)}
                />
              </label>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>Markets</span>
              <input
                className="plans-input"
                placeholder="CA, TX, NY"
                value={markets}
                onChange={(e) => setMarkets(e.target.value)}
              />
            </label>
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>
                Focus retailers / accounts
              </span>
              <input
                className="plans-input"
                placeholder="Whole Foods, Equinox"
                value={focusRetailers}
                onChange={(e) => setFocusRetailers(e.target.value)}
              />
            </label>
            <label className="text-sm space-y-1.5 block">
              <span style={{ color: "var(--plan-muted)" }}>Focus SKUs</span>
              <input
                className="plans-input"
                placeholder="Yuzu Citrus, Ginger Lime"
                value={focusSkus}
                onChange={(e) => setFocusSkus(e.target.value)}
              />
            </label>
          </div>

          <textarea
            className="plans-input min-h-[76px]"
            placeholder="Campaign brief, key messaging, or drop instructions"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {step === 1 ? (
          <>
            <SparkPrimaryButton
              disabled={!name.trim()}
              onClick={() => setStep(2)}
            >
              Continue
            </SparkPrimaryButton>
            <SparkGhostButton
              onClick={() => {
                reset();
                onClose();
              }}
            >
              Cancel
            </SparkGhostButton>
          </>
        ) : (
          <>
            <SparkPrimaryButton
              type="submit"
              disabled={inFlight || !name.trim()}
            >
              {inFlight ? "Creating…" : "Create plan"}
            </SparkPrimaryButton>
            <SparkGhostButton onClick={() => setStep(1)}>Back</SparkGhostButton>
            <SparkGhostButton
              onClick={() => {
                reset();
                onClose();
              }}
            >
              Cancel
            </SparkGhostButton>
          </>
        )}
      </div>
    </motion.form>
  );
};

const PlanCard: React.FC<{ plan: PlanRow }> = ({ plan }) => {
  const health = planHealth(plan.pipeline);
  const windowKind = planWindowKind(plan.startDate, plan.endDate);
  const owner = plan.ownerName || plan.ownerEmail;
  const stageKey = normalizeStageKey(plan.stage);
  const stageMeta = PLAN_STAGES[stageKey];
  const channels = planChannelKeys(plan);
  const unitLabel = targetUnitLabelForChannels(channels);
  const outcomes = plan.outcomes;
  const pendingCount = outcomes?.pendingApprovalCount ?? 0;
  const hasOutcomes =
    (outcomes?.consumersSampled ?? 0) > 0 ||
    (outcomes?.unitsSold ?? 0) > 0 ||
    (outcomes?.casesCommitted ?? 0) > 0;

  return (
    <Link
      to={`/plans/${plan.uuid}`}
      className="spark-card plans-card-interactive block no-underline"
      style={{ color: "inherit" }}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            {stageKey !== "active" ? (
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                style={{ background: stageMeta.bg, color: stageMeta.color }}
              >
                {stageMeta.label}
              </span>
            ) : null}
            {channels.map((ch) => {
              const meta = PLAN_CHANNELS[ch];
              return (
                <span
                  key={ch}
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{ background: meta.badgeBg, color: meta.badgeText }}
                >
                  {meta.shortLabel}
                </span>
              );
            })}
            {pendingCount > 0 ? (
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                style={{
                  background: "rgba(200, 80, 26, 0.14)",
                  color: "var(--spark-orange, #c8501a)",
                }}
              >
                {pendingCount} awaiting approval
              </span>
            ) : null}
          </div>
          <h2 className="spark-title text-xl font-semibold truncate">
            {plan.name}
          </h2>
          <p className="mt-1 text-sm" style={{ color: "var(--plan-faint)" }}>
            {WINDOW_LABEL[windowKind]} ·{" "}
            {formatPlanWindow(plan.startDate, plan.endDate)}
            {plan.markets.length > 0
              ? ` · ${plan.markets.slice(0, 3).join(", ")}${
                  plan.markets.length > 3 ? "…" : ""
                }`
              : ""}
            {owner ? ` · ${owner}` : ""}
          </p>
        </div>
        <span className="plans-health shrink-0" style={{ color: health.color }}>
          {health.label}
        </span>
      </div>

      {plan.conceptBrief ? (
        <p
          className="text-sm mb-3 line-clamp-2"
          style={{ color: "var(--plan-muted)" }}
        >
          {plan.conceptBrief}
        </p>
      ) : null}

      {plan.targetCount ? (
        <div className="mb-3 space-y-1">
          <div
            className="flex items-center justify-between text-xs tab-num"
            style={{ color: "var(--plan-muted)" }}
          >
            <span>
              {plan.pipeline.planned} of {plan.targetCount} {unitLabel} scheduled
            </span>
            <span className="font-semibold">
              {Math.min(
                100,
                Math.round((plan.pipeline.planned / plan.targetCount) * 100),
              )}
              %
            </span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(
                  100,
                  Math.round((plan.pipeline.planned / plan.targetCount) * 100),
                )}%`,
                background: "var(--spark-lime)",
              }}
            />
          </div>
        </div>
      ) : null}

      <ActivationPlanPipelineStrip pipeline={plan.pipeline} compact />

      {hasOutcomes ? (
        <div
          className="mt-3 pt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs tab-num"
          style={{
            borderTop: "1px solid var(--spark-border)",
            color: "var(--plan-muted)",
          }}
        >
          {(outcomes?.consumersSampled ?? 0) > 0 ? (
            <span>
              <strong style={{ color: "var(--spark-text)" }}>
                {outcomes.consumersSampled.toLocaleString("en-US")}
              </strong>{" "}
              sampled
            </span>
          ) : null}
          {(outcomes?.unitsSold ?? 0) > 0 ? (
            <span>
              <strong style={{ color: "var(--spark-text)" }}>
                {outcomes.unitsSold.toLocaleString("en-US")}
              </strong>{" "}
              units sold
              {outcomes.conversionPct != null
                ? ` (${outcomes.conversionPct}%)`
                : ""}
            </span>
          ) : null}
          {(outcomes?.casesCommitted ?? 0) > 0 ? (
            <span>
              <strong style={{ color: "var(--spark-text)" }}>
                {outcomes.casesCommitted.toLocaleString("en-US")}
              </strong>{" "}
              cases dropped
            </span>
          ) : null}
        </div>
      ) : null}

      <p
        className="mt-3.5 text-sm font-medium"
        style={{ color: "var(--spark-lime)" }}
      >
        Open plan →
      </p>
    </Link>
  );
};

const PortfolioInner: React.FC<{
  refreshKey: number;
  canCreatePlan: boolean;
  onStartPreset?: (preset: PlanPreset) => void;
}> = ({ refreshKey, canCreatePlan, onStartPreset }) => {
  const { tenantId } = useAuthStore();
  const data = useLazyLoadQuery<ActivationPlansQueryType>(
    ActivationPlansQuery,
    { tenantId: tenantId ?? null, first: 200 },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `${tenantId ?? ""}|${refreshKey}`,
    },
  );
  const plans = useMemo(
    () => data.activationPlans ?? [],
    [data.activationPlans],
  );

  const [search, setSearch] = useState("");
  const [windowFilter, setWindowFilter] = useState<WindowFilter>("all");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("start");
  const [viewMode, setViewMode] = useState<ViewMode>("cards");

  const rollup = useMemo(() => {
    return plans.reduce(
      (acc, p) => {
        acc.planned += p.pipeline.planned;
        acc.approved += p.pipeline.approved;
        acc.staffed += p.pipeline.staffed;
        acc.executed += p.pipeline.executed;
        acc.verified += p.pipeline.verified;
        acc.samples += p.outcomes?.consumersSampled ?? 0;
        acc.units += p.outcomes?.unitsSold ?? 0;
        acc.cases += p.outcomes?.casesCommitted ?? 0;
        return acc;
      },
      {
        planned: 0,
        approved: 0,
        staffed: 0,
        executed: 0,
        verified: 0,
        samples: 0,
        units: 0,
        cases: 0,
      },
    );
  }, [plans]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows: PlanRow[] = [...plans];
    if (windowFilter !== "all") {
      rows = rows.filter(
        (p) => planWindowKind(p.startDate, p.endDate) === windowFilter,
      );
    }
    if (channelFilter !== "all") {
      rows = rows.filter((p) => planChannelKeys(p).includes(channelFilter));
    }
    if (q) {
      rows = rows.filter((p) => {
        const hay = [
          p.name,
          p.conceptBrief,
          p.ownerName ?? "",
          p.ownerEmail ?? "",
          ...(p.markets ?? []),
          ...(p.focusRetailers ?? []),
          ...(p.focusSkus ?? []),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    rows.sort((a, b) => {
      switch (sortKey) {
        case "name":
          return a.name.localeCompare(b.name);
        case "planned":
          return b.pipeline.planned - a.pipeline.planned;
        case "health": {
          const ha = healthRank[planHealth(a.pipeline).kind] ?? 99;
          const hb = healthRank[planHealth(b.pipeline).kind] ?? 99;
          return ha - hb;
        }
        case "start": {
          const as = a.startDate ?? "";
          const bs = b.startDate ?? "";
          if (as === bs) return a.name.localeCompare(b.name);
          if (!as) return 1;
          if (!bs) return -1;
          return bs.localeCompare(as);
        }
        default: {
          const _exhaustive: never = sortKey;
          void _exhaustive;
          return 0;
        }
      }
    });
    return rows;
  }, [plans, search, windowFilter, channelFilter, sortKey]);

  if (plans.length === 0) {
    return (
      <SparkEmptyState
        title="No campaign plans yet"
        body="Plan retail demos, event activations, field sampling, and product seeding / case drops in one shared campaign hub."
        presets={
          canCreatePlan && onStartPreset
            ? [
                {
                  label: "Quarterly Retail Sampling Slate",
                  description:
                    "12-week in-store demo wave across priority grocery chains.",
                  onClick: () =>
                    onStartPreset({
                      name: "Quarterly Retail Sampling Slate",
                      brief:
                        "Priority retail sampling slate tracking doors scheduled, staffed, and verified velocity.",
                      channels: ["retail"],
                      targetCount: "40",
                    }),
                },
                {
                  label: "Event & Festival Activation Push",
                  description:
                    "Run clubs, sponsorships, conferences, and experiential events.",
                  onClick: () =>
                    onStartPreset({
                      name: "Event & Festival Activation Push",
                      brief:
                        "High-visibility event activations with brand ambassador staffing and proof photos.",
                      channels: ["event_activation"],
                      targetCount: "12",
                    }),
                },
                {
                  label: "Field & Guerilla Sampling Blitz",
                  description:
                    "Street teams, beach/campus drops, and high-traffic neighborhood sampling.",
                  onClick: () =>
                    onStartPreset({
                      name: "Field & Guerilla Sampling Blitz",
                      brief:
                        "Mobile field sampling waves focused on high-foot-traffic trial and consumer reach.",
                      channels: ["field_sampling"],
                      targetCount: "20",
                    }),
                },
                {
                  label: "Product Seeding & Case Drop Wave",
                  description:
                    "Office, gym, buyer, and creator case drops tracked by cases committed.",
                  onClick: () =>
                    onStartPreset({
                      name: "Product Seeding & Case Drop Wave",
                      brief:
                        "Targeted product seeding & case drops to priority offices, studios, and buyers.",
                      channels: ["product_seeding"],
                      targetCount: "25",
                      targetCases: "50",
                    }),
                },
              ]
            : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-6 spark-fade-in">
      <div className="spark-card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
            {plans.length} plan{plans.length === 1 ? "" : "s"} · {rollup.planned}{" "}
            activation{rollup.planned === 1 ? "" : "s"} across the portfolio
          </p>
          {rollup.samples > 0 || rollup.units > 0 || rollup.cases > 0 ? (
            <div
              className="flex flex-wrap gap-3 text-xs tab-num"
              style={{ color: "var(--plan-muted)" }}
            >
              {rollup.samples > 0 ? (
                <span>
                  <strong style={{ color: "var(--spark-text)" }}>
                    {rollup.samples.toLocaleString("en-US")}
                  </strong>{" "}
                  sampled
                </span>
              ) : null}
              {rollup.units > 0 ? (
                <span>
                  <strong style={{ color: "var(--spark-text)" }}>
                    {rollup.units.toLocaleString("en-US")}
                  </strong>{" "}
                  units sold
                </span>
              ) : null}
              {rollup.cases > 0 ? (
                <span>
                  <strong style={{ color: "var(--spark-text)" }}>
                    {rollup.cases.toLocaleString("en-US")}
                  </strong>{" "}
                  cases dropped
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <ActivationPlanPipelineStrip pipeline={rollup} />
      </div>

      <SparkFilterBar
        search={
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search plans, retailers, SKUs…"
            className="spark-filter-search"
            style={{ maxWidth: 260, minWidth: 180 }}
          />
        }
        trailing={
          <div className="flex gap-1">
            <button
              type="button"
              className={`plans-chip ${viewMode === "cards" ? "plans-chip-on" : ""}`}
              onClick={() => setViewMode("cards")}
            >
              Cards
            </button>
            <button
              type="button"
              className={`plans-chip ${viewMode === "list" ? "plans-chip-on" : ""}`}
              onClick={() => setViewMode("list")}
            >
              List
            </button>
          </div>
        }
      >
        {(
          [
            ["all", "All channels"],
            ["retail", "Retail"],
            ["event_activation", "Events"],
            ["field_sampling", "Field Sampling"],
            ["product_seeding", "Case Drops"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setChannelFilter(value)}
            className={`plans-chip ${channelFilter === value ? "plans-chip-on" : ""}`}
          >
            {label}
          </button>
        ))}

        <select
          value={windowFilter}
          onChange={(e) => setWindowFilter(e.target.value as WindowFilter)}
          className="plans-chip bg-transparent"
          aria-label="Filter by window"
        >
          <option value="all">All windows</option>
          <option value="active">Active</option>
          <option value="upcoming">Upcoming</option>
          <option value="past">Past</option>
          <option value="undated">No dates</option>
        </select>

        <select
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
          className="plans-chip bg-transparent"
          aria-label="Sort plans"
        >
          <option value="start">Sort by window</option>
          <option value="health">Sort by health</option>
          <option value="planned">Sort by size</option>
          <option value="name">Sort by name</option>
        </select>
      </SparkFilterBar>

      {filtered.length === 0 ? (
        <p
          className="text-sm py-8 text-center"
          style={{ color: "var(--plan-faint)" }}
        >
          No plans match these filters.
        </p>
      ) : viewMode === "cards" ? (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </div>
      ) : (
        <div className="spark-card overflow-hidden !p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr
                  className="text-xs"
                  style={{
                    color: "var(--plan-faint)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <th className="px-5 py-3 font-medium">Plan</th>
                  <th className="px-3 py-3 font-medium">Channels</th>
                  <th className="px-3 py-3 font-medium">Window</th>
                  <th className="px-3 py-3 font-medium">Health</th>
                  <th className="px-3 py-3 font-medium text-right">Planned</th>
                  <th className="px-3 py-3 font-medium text-right">Staffed</th>
                  <th className="px-3 py-3 font-medium text-right">Verified</th>
                  <th className="px-3 py-3 font-medium text-right">Outcomes</th>
                  <th className="px-5 py-3 font-medium text-right" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((plan) => {
                  const health = planHealth(plan.pipeline);
                  const channels = planChannelKeys(plan);
                  const stageKey = normalizeStageKey(plan.stage);
                  const outcomes = plan.outcomes;
                  return (
                    <tr
                      key={plan.id}
                      style={{ borderBottom: "1px solid var(--spark-border)" }}
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          to={`/plans/${plan.uuid}`}
                          className="font-semibold text-sm hover:underline"
                        >
                          {plan.name}
                        </Link>
                        {stageKey !== "active" ? (
                          <span
                            className="ml-2 text-[11px] font-medium"
                            style={{ color: PLAN_STAGES[stageKey].color }}
                          >
                            {PLAN_STAGES[stageKey].label}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {channels.length > 0 ? (
                            channels.map((ch) => (
                              <span
                                key={ch}
                                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                                style={{
                                  background: PLAN_CHANNELS[ch].badgeBg,
                                  color: PLAN_CHANNELS[ch].badgeText,
                                }}
                              >
                                {PLAN_CHANNELS[ch].shortLabel}
                              </span>
                            ))
                          ) : (
                            <span
                              className="text-xs"
                              style={{ color: "var(--plan-faint)" }}
                            >
                              —
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className="px-3 py-3.5 text-sm whitespace-nowrap"
                        style={{ color: "var(--plan-muted)" }}
                      >
                        {formatPlanWindow(plan.startDate, plan.endDate)}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className="plans-health text-xs"
                          style={{ color: health.color }}
                        >
                          {health.label}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right tab-num font-semibold">
                        {plan.pipeline.planned}
                        {plan.targetCount ? (
                          <span
                            className="block text-xs font-normal"
                            style={{ color: "var(--plan-faint)" }}
                          >
                            / {plan.targetCount}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3.5 text-right tab-num font-semibold">
                        {plan.pipeline.staffed}
                        <span
                          className="block text-xs font-normal"
                          style={{ color: "var(--plan-faint)" }}
                        >
                          {Math.round(planStaffedRate(plan.pipeline) * 100)}%
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right tab-num font-semibold">
                        {plan.pipeline.verified}
                        <span
                          className="block text-xs font-normal"
                          style={{ color: "var(--plan-faint)" }}
                        >
                          {Math.round(planVerifiedRate(plan.pipeline) * 100)}%
                        </span>
                      </td>
                      <td
                        className="px-3 py-3.5 text-right tab-num text-xs whitespace-nowrap"
                        style={{ color: "var(--plan-muted)" }}
                      >
                        {outcomes?.consumersSampled
                          ? `${outcomes.consumersSampled.toLocaleString("en-US")} sampled`
                          : outcomes?.casesCommitted
                            ? `${outcomes.casesCommitted} cases`
                            : "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          to={`/requests/list?plan=${encodeURIComponent(plan.id)}`}
                          className="text-sm"
                          style={{ color: "var(--spark-lime)" }}
                        >
                          Tracker
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default function PlansList() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [initialPreset, setInitialPreset] = useState<PlanPreset | null>(null);
  const environment = useRelayEnvironment();
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const canCreatePlan = isAdmin || isClient;
  const navigate = useNavigate();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  if (torch) {
    return <Navigate to="/field-marketing" replace />;
  }

  const bump = () => {
    if (tenantId) {
      fetchQuery(environment, ActivationPlansQuery, {
        tenantId,
        first: 200,
      }).subscribe({
        complete: () => setRefreshKey((k) => k + 1),
        error: () => setRefreshKey((k) => k + 1),
      });
    } else {
      setRefreshKey((k) => k + 1);
    }
  };

  return (
    <Layout>
      <div className="plans-shell spark-fade-in">
        <SparkPageHeader
          title="Plans"
          support="Retail demos, event activations, field sampling, and product seeding / case drops in one campaign hub."
          action={
            canCreatePlan && !createOpen ? (
              <SparkPrimaryButton
                onClick={() => {
                  setInitialPreset(null);
                  setCreateOpen(true);
                }}
              >
                New plan
              </SparkPrimaryButton>
            ) : null
          }
        />

        <AnimatePresence>
          {createOpen ? (
            <CreatePlanSheet
              open={createOpen}
              isClient={isClient && !isAdmin}
              initialPreset={initialPreset}
              onClose={() => {
                setInitialPreset(null);
                setCreateOpen(false);
              }}
              onCreated={(uuid) => {
                setInitialPreset(null);
                bump();
                if (uuid) navigate(`/plans/${uuid}`);
              }}
            />
          ) : null}
        </AnimatePresence>

        <ErrorBoundary>
          <Suspense
            fallback={
              <div
                className="spark-card text-center text-sm py-10"
                style={{ color: "var(--plan-muted)" }}
              >
                Loading plans…
              </div>
            }
          >
            <PortfolioInner
              refreshKey={refreshKey}
              canCreatePlan={canCreatePlan}
              onStartPreset={(preset) => {
                setInitialPreset(preset);
                setCreateOpen(true);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    </Layout>
  );
}

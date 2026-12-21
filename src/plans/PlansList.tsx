/**
 * Multi-Channel Activation Plans portfolio — Retail Sampling, Event Activations,
 * Field Sampling & Product Seeding / Case Drops with live outcome rollups.
 */

import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import {
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  Copy,
  Download,
  LayoutGrid,
  List,
  Package,
  Plus,
  Store,
  Trash2,
  Users,
} from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { isTorchTenant, isPreviewRecord } from "@/field/torch";
import PreviewDataBadge from "@/shared/PreviewDataBadge";
import useSparkRole from "@/hooks/useSparkRole";
import { ActivationPlansQuery } from "@/api/queries/ActivationPlansQuery";
import type { ActivationPlansQuery as ActivationPlansQueryType } from "@api/queries/__generated__/ActivationPlansQuery.graphql";
import { DeleteActivationPlanMutation } from "@/api/mutations/DeleteActivationPlanMutation";
import type { DeleteActivationPlanMutation as DeleteActivationPlanMutationType } from "@api/mutations/__generated__/DeleteActivationPlanMutation.graphql";
import ActivationPlanPipelineStrip from "@/plans/ActivationPlanPipelineStrip";

const PlanFormSheet = lazy(() => import("@/plans/PlanFormSheet"));
const SparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
import {
  PLAN_TEMPLATE_PRESETS,
  parseNewPlanPrefillParams,
  parsePlanStaffingBrief,
  stripNewPlanPrefillParams,
  type PlanFormInitialValues,
} from "@/plans/planFormTypes";
import {
  formatPlanWindow,
  planHealthForChannels,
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
  targetUnitLabelForChannels,
  type PlanChannelKey,
} from "@/plans/planChannels";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import type { FusedKpiTabItem } from "@/components/charts/fusedKpiTabs";
import { LeafTabs } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { requestsHubTabsFor } from "@/shared/sparkHubNav";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkFilterBar from "@/shared/SparkFilterBar";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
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

const HEALTH_RANK: Record<string, number> = {
  needs_staffing: 0,
  needs_recaps: 1,
  empty: 2,
  on_track: 3,
  done: 4,
};

const CHANNEL_ALIAS_MAP: Record<string, PlanChannelKey> = {
  retail: "retail",
  retail_sampling: "retail",
  "retail sampling": "retail",
  retail_demo: "retail",
  "retail demo": "retail",
  "in-store": "retail",
  in_store: "retail",
  "in store": "retail",
  on_premise: "retail",
  "on-premise": "retail",
  "on premise": "retail",
  event: "event_activation",
  events: "event_activation",
  event_activation: "event_activation",
  "event activation": "event_activation",
  field_event: "event_activation",
  "field event": "event_activation",
  field_sampling: "field_sampling",
  "field sampling": "field_sampling",
  guerilla: "field_sampling",
  guerrilla: "field_sampling",
  product_seeding: "product_seeding",
  "product seeding": "product_seeding",
  case_drop: "product_seeding",
  "case drop": "product_seeding",
  case_drops: "product_seeding",
  "case drops": "product_seeding",
};

// Channel overview cards render crisp Lucide icons instead of 3D SparkIllustration
// trays; filtered empty states still pass meta.illustration to SparkEmptyState.
const CHANNEL_OVERVIEW_ICON: Record<
  PlanChannelKey,
  React.FC<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>
> = {
  retail: Store,
  event_activation: CalendarDays,
  field_sampling: Users,
  product_seeding: Package,
};

function normalizePlanChannelAlias(raw?: string | null): PlanChannelKey | null {
  const key = (raw ?? "").trim().toLowerCase();
  if (!key) return null;
  if (isPlanChannelKey(key)) return key;
  return CHANNEL_ALIAS_MAP[key] ?? null;
}

function planChannelKeys(plan: PlanRow): PlanChannelKey[] {
  const set = new Set<PlanChannelKey>();
  for (const ch of plan.activationTypes ?? []) {
    const normalized = normalizePlanChannelAlias(ch);
    if (normalized) set.add(normalized);
  }
  for (const c of plan.outcomes?.channelCounts ?? []) {
    const normalized = normalizePlanChannelAlias(c.channel);
    if (normalized) set.add(normalized);
  }
  if (set.size === 0) {
    return ["retail"];
  }
  return PLAN_CHANNEL_ORDER.filter((ch) => set.has(ch));
}

const VALID_WINDOWS = new Set<WindowFilter>([
  "all",
  "upcoming",
  "active",
  "past",
  "undated",
]);
const VALID_CHANNELS = new Set<ChannelFilter>([
  "all",
  "retail",
  "event_activation",
  "field_sampling",
  "product_seeding",
]);
const VALID_SORTS = new Set<SortKey>(["start", "name", "health", "planned"]);

function escapeCsvCell(value: unknown): string {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadPlansCsv(rows: readonly PlanRow[]) {
  const header = [
    "Plan",
    "Stage",
    "Channels",
    "Window",
    "Start Date",
    "End Date",
    "Markets",
    "Focus Retailers",
    "Owner",
    "Health",
    "Target",
    "Planned",
    "Approved",
    "Staffed",
    "Executed",
    "Verified",
    "Consumers Sampled",
    "Units Sold",
    "Conversion %",
    "Cases Dropped",
    "Pending Approval",
  ];
  const lines = [header.map(escapeCsvCell).join(",")];
  for (const plan of rows) {
    const channels = planChannelKeys(plan);
    const health = planHealthForChannels(plan.pipeline, channels, plan.stage);
    const stageMeta = PLAN_STAGES[normalizeStageKey(plan.stage)];
    const windowKind = planWindowKind(plan.startDate, plan.endDate);
    lines.push(
      [
        plan.name,
        stageMeta.label,
        channels.map((ch) => PLAN_CHANNELS[ch].shortLabel).join("; "),
        WINDOW_LABEL[windowKind],
        plan.startDate ?? "",
        plan.endDate ?? "",
        (plan.markets ?? []).join("; "),
        (plan.focusRetailers ?? []).join("; "),
        plan.ownerName || plan.ownerEmail || "",
        health.label,
        plan.targetCount ?? "",
        plan.pipeline.planned,
        plan.pipeline.approved,
        plan.pipeline.staffed,
        plan.pipeline.executed,
        plan.pipeline.verified,
        plan.outcomes?.consumersSampled ?? 0,
        plan.outcomes?.unitsSold ?? 0,
        plan.outcomes?.conversionPct != null ? `${plan.outcomes.conversionPct}%` : "",
        plan.outcomes?.casesCommitted ?? 0,
        plan.outcomes?.pendingApprovalCount ?? 0,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  const blob = new Blob([`${lines.join("\n")}\n`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `spark-plans-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// eslint-disable-next-line react-refresh/only-export-components
export function formatActivationPlansPortfolioBrief(
  rows: readonly PlanRow[],
): string {
  if (rows.length === 0) {
    return "Activation Plans Portfolio Brief\n0 plans in current view.";
  }

  let activeCount = 0;
  let upcomingCount = 0;
  let pastCount = 0;
  let undatedCount = 0;
  let planned = 0;
  let staffed = 0;
  let verified = 0;
  let consumersSampled = 0;
  let unitsSold = 0;
  let casesDropped = 0;
  let pendingApproval = 0;

  const attentionPlans: Array<{
    plan: PlanRow;
    healthKind: "needs_staffing" | "needs_recaps";
    healthLabel: string;
    gap: number;
  }> = [];

  for (const plan of rows) {
    const windowKind = planWindowKind(plan.startDate, plan.endDate);
    if (windowKind === "active") activeCount += 1;
    else if (windowKind === "upcoming") upcomingCount += 1;
    else if (windowKind === "past") pastCount += 1;
    else undatedCount += 1;

    planned += plan.pipeline.planned;
    staffed += plan.pipeline.staffed;
    verified += plan.pipeline.verified;
    consumersSampled += plan.outcomes?.consumersSampled ?? 0;
    unitsSold += plan.outcomes?.unitsSold ?? 0;
    casesDropped += plan.outcomes?.casesCommitted ?? 0;
    pendingApproval += plan.outcomes?.pendingApprovalCount ?? 0;

    const channels = planChannelKeys(plan);
    const health = planHealthForChannels(plan.pipeline, channels, plan.stage);
    if (health.kind === "needs_staffing" || health.kind === "needs_recaps") {
      const gap =
        health.kind === "needs_staffing"
          ? Math.max(0, plan.pipeline.planned - plan.pipeline.staffed)
          : Math.max(0, plan.pipeline.staffed - plan.pipeline.verified);
      attentionPlans.push({
        plan,
        healthKind: health.kind,
        healthLabel: health.label,
        gap,
      });
    }
  }

  attentionPlans.sort((a, b) => {
    const rankA = a.healthKind === "needs_staffing" ? 0 : 1;
    const rankB = b.healthKind === "needs_staffing" ? 0 : 1;
    if (rankA !== rankB) return rankA - rankB;
    if (b.gap !== a.gap) return b.gap - a.gap;
    return a.plan.name.localeCompare(b.plan.name);
  });

  const staffedPct =
    planned > 0 ? Math.min(100, Math.round((staffed / planned) * 100)) : 0;
  const verifiedPct =
    planned > 0 ? Math.min(100, Math.round((verified / planned) * 100)) : 0;
  const convSuffix =
    consumersSampled > 0 && unitsSold > 0
      ? ` (${((unitsSold / consumersSampled) * 100).toFixed(1)}% conv.)`
      : "";

  const windowBits = [
    `${rows.length} ${rows.length === 1 ? "plan" : "plans"} total`,
    `${activeCount} active`,
    `${upcomingCount} upcoming`,
  ];
  if (pastCount > 0) windowBits.push(`${pastCount} past`);
  if (undatedCount > 0) windowBits.push(`${undatedCount} undated`);

  const outcomeBits = [
    `${consumersSampled.toLocaleString("en-US")} consumers sampled`,
    `${unitsSold.toLocaleString("en-US")} units sold${convSuffix}`,
    `${casesDropped.toLocaleString("en-US")} cases dropped`,
  ];
  if (pendingApproval > 0) {
    outcomeBits.push(
      `${pendingApproval.toLocaleString("en-US")} pending approval`,
    );
  }

  const lines: string[] = [
    "Activation Plans Portfolio Brief",
    `Plans: ${windowBits.join(" · ")}`,
    `Activations: ${planned.toLocaleString("en-US")} planned · ${staffed.toLocaleString("en-US")} staffed (${staffedPct}%) · ${verified.toLocaleString("en-US")} verified (${verifiedPct}%)`,
    `Outcomes: ${outcomeBits.join(" · ")}`,
  ];

  if (attentionPlans.length > 0) {
    lines.push("", "Needs staffing or recaps:");
    for (const item of attentionPlans.slice(0, 5)) {
      const { plan, healthLabel } = item;
      const windowText = formatPlanWindow(plan.startDate, plan.endDate);
      lines.push(
        `• [${healthLabel}] ${plan.name} (${windowText}) — ${plan.pipeline.staffed}/${plan.pipeline.planned} staffed · ${plan.pipeline.verified}/${plan.pipeline.planned} verified`,
      );
    }
  }

  return lines.join("\n");
}

const PlanCard: React.FC<{
  plan: PlanRow;
  onRequestDelete?: (plan: PlanRow) => void;
}> = ({ plan, onRequestDelete }) => {
  const channels = planChannelKeys(plan);
  const health = planHealthForChannels(plan.pipeline, channels, plan.stage);
  const windowKind = planWindowKind(plan.startDate, plan.endDate);
  const owner = plan.ownerName || plan.ownerEmail;
  const stageKey = normalizeStageKey(plan.stage);
  const stageMeta = PLAN_STAGES[stageKey];
  const unitLabel = targetUnitLabelForChannels(channels);
  const outcomes = plan.outcomes;
  const pendingCount = outcomes?.pendingApprovalCount ?? 0;
  const parsedBrief = parsePlanStaffingBrief(plan.conceptBrief);
  const staffing = parsedBrief.staffing;
  const hasOutcomes =
    (outcomes?.consumersSampled ?? 0) > 0 ||
    (outcomes?.unitsSold ?? 0) > 0 ||
    (outcomes?.casesCommitted ?? 0) > 0;

  return (
    <Link
      to={`/plans/${plan.uuid}`}
      className="spark-card p-5 sm:p-6 plans-card-interactive flex flex-col justify-between no-underline"
      style={{ color: "inherit" }}
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              {stageKey !== "active" ? (
                <span
                  className="text-xs font-semibold px-2 py-0.5 rounded-full"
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
                    className="text-xs font-semibold px-2 py-0.5 rounded-full"
                    style={{ background: meta.badgeBg, color: meta.badgeText }}
                  >
                    {meta.shortLabel}
                  </span>
                );
              })}
              {pendingCount > 0 ? (
                <span
                  className="text-xs font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    background: "rgba(200, 80, 26, 0.14)",
                    color: "var(--spark-orange, #c8501a)",
                  }}
                >
                  {pendingCount} awaiting approval
                </span>
              ) : null}
              {staffing?.needsBas && staffing.basPerActivation ? (
                <span
                  className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full tab-num"
                  style={{
                    background: "rgba(0, 121, 92, 0.1)",
                    color: "var(--spark-ok-ink, #00795c)",
                  }}
                >
                  <Users size={11} strokeWidth={1.75} aria-hidden="true" />
                  {staffing.basPerActivation} BA
                  {staffing.basPerActivation === 1 ? "" : "s"} / stop
                </span>
              ) : staffing &&
                !staffing.needsBas &&
                channels.some((c) => c !== "product_seeding") ? (
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full"
                  style={{
                    background: "rgba(var(--spark-ink-rgb), 0.06)",
                    color: "var(--plan-muted)",
                  }}
                >
                  No Ignite BAs
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="spark-title text-lg font-semibold leading-snug line-clamp-2">
                {plan.name}
              </h2>
              {isPreviewRecord(plan.conceptBrief) || isPreviewRecord(plan.name) ? (
                <PreviewDataBadge />
              ) : null}
            </div>
            <p className="mt-1 text-xs" style={{ color: "var(--plan-faint)" }}>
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

        {parsedBrief.brief ? (
          <p
            className="text-sm mb-3.5 line-clamp-2 leading-relaxed"
            style={{ color: "var(--plan-muted)" }}
          >
            {parsedBrief.brief}
          </p>
        ) : null}

        {plan.targetCount ? (
          <div className="mb-3.5 space-y-1.5">
            <div
              className="flex items-center justify-between text-xs tab-num"
              style={{ color: "var(--plan-muted)" }}
            >
              <span>
                {plan.pipeline.planned} of {plan.targetCount} {unitLabel}{" "}
                scheduled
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
                    Math.round(
                      (plan.pipeline.planned / plan.targetCount) * 100,
                    ),
                  )}%`,
                  background: "var(--spark-lime)",
                }}
              />
            </div>
          </div>
        ) : null}

        <ActivationPlanPipelineStrip
          pipeline={plan.pipeline}
          channels={channels}
          compact
        />
      </div>

      <div
        className="mt-4 pt-3 flex items-center justify-between gap-2 text-xs tab-num"
        style={{
          borderTop: "1px solid var(--spark-border)",
          color: "var(--plan-muted)",
        }}
      >
        <div className="flex flex-wrap gap-x-3 gap-y-1 min-w-0">
          {hasOutcomes ? (
            <>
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
                  sold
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
                  cases
                </span>
              ) : null}
            </>
          ) : (
            <span style={{ color: "var(--plan-faint)" }}>
              {plan.pipeline.planned === 0
                ? "Add stops or case drops to begin"
                : `${plan.pipeline.planned} stop${plan.pipeline.planned === 1 ? "" : "s"} planned`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onRequestDelete ? (
            <button
              type="button"
              aria-label={`Delete plan ${plan.name}`}
              title="Delete plan"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRequestDelete(plan);
              }}
              className="p-1.5 rounded-[8px] border-0 bg-transparent cursor-pointer text-spark-meta transition hover:bg-spark-surface-2 hover:text-spark-danger"
            >
              <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
          <span
            className="font-semibold shrink-0"
            style={{ color: "var(--spark-ok-ink, #00795c)" }}
          >
            Open →
          </span>
        </div>
      </div>
    </Link>
  );
};

const PortfolioInner: React.FC<{
  refreshKey: number;
  canCreatePlan: boolean;
  onDeleted: () => void;
  onStartPreset?: (values: PlanFormInitialValues) => void;
}> = ({ refreshKey, canCreatePlan, onDeleted, onStartPreset }) => {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [searchParams, setSearchParams] = useSearchParams();
  const territoryScope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const [briefCopied, setBriefCopied] = useState(false);
  const briefCopyTimerRef = useRef<number | null>(null);
  const [planToDelete, setPlanToDelete] = useState<PlanRow | null>(null);
  const [commitDeletePlan, deletingPlan] =
    useMutation<DeleteActivationPlanMutationType>(DeleteActivationPlanMutation);

  const executeDeletePlan = () => {
    const target = planToDelete;
    if (!target) return;
    setPlanToDelete(null);
    commitDeletePlan({
      variables: { input: { id: target.id } },
      onCompleted: (resp) => {
        if (!resp.deleteActivationPlan?.success) {
          showAlert(
            resp.deleteActivationPlan?.message || "Delete failed",
            "error",
          );
          return;
        }
        showAlert("Plan deleted", "success");
        onDeleted();
      },
      onError: (err) => showAlert(err.message || "Delete failed", "error"),
    });
  };

  useEffect(() => {
    return () => {
      if (briefCopyTimerRef.current != null) {
        window.clearTimeout(briefCopyTimerRef.current);
      }
    };
  }, []);
  const data = useLazyLoadQuery<ActivationPlansQueryType>(
    ActivationPlansQuery,
    { tenantId: tenantId ?? null, first: 200 },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `${tenantId ?? ""}|${refreshKey}`,
    },
  );
  const allPlans = useMemo(
    () => data.activationPlans ?? [],
    [data.activationPlans],
  );
  const plans = useMemo(() => {
    if (!territoryScope.active) return allPlans;
    return allPlans.filter((p) =>
      matchesTerritoryScope(territoryScope, {
        market: (p.markets ?? []).join(", "),
        retailer: (p.focusRetailers ?? []).join(", "),
        text: [
          p.name,
          p.conceptBrief,
          ...(p.markets ?? []),
          ...(p.focusRetailers ?? []),
        ].join(" "),
      }),
    );
  }, [allPlans, territoryScope]);

  const [search, setSearch] = useState(() => searchParams.get("q") ?? "");
  const [windowFilter, setWindowFilter] = useState<WindowFilter>(() => {
    const raw = searchParams.get("window") as WindowFilter | null;
    return raw && VALID_WINDOWS.has(raw) ? raw : "all";
  });
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>(() => {
    const raw = searchParams.get("channel") as ChannelFilter | null;
    return raw && VALID_CHANNELS.has(raw) ? raw : "all";
  });
  const [sortKey, setSortKey] = useState<SortKey>(() => {
    const raw = searchParams.get("sort") as SortKey | null;
    return raw && VALID_SORTS.has(raw) ? raw : "start";
  });
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    searchParams.get("view") === "list" ? "list" : "cards",
  );

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (key: string, value: string) => {
      if (value) next.set(key, value);
      else next.delete(key);
    };
    setOrDelete("q", search.trim());
    setOrDelete("window", windowFilter === "all" ? "" : windowFilter);
    setOrDelete("channel", channelFilter === "all" ? "" : channelFilter);
    setOrDelete("sort", sortKey === "start" ? "" : sortKey);
    setOrDelete("view", viewMode === "cards" ? "" : viewMode);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    search,
    windowFilter,
    channelFilter,
    sortKey,
    viewMode,
    searchParams,
    setSearchParams,
  ]);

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
        acc.pending += p.outcomes?.pendingApprovalCount ?? 0;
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
        pending: 0,
      },
    );
  }, [plans]);

  const portfolioKpis = useMemo<FusedKpiTabItem[]>(() => {
    const rawVerifiedPct =
      rollup.planned > 0
        ? Math.round((rollup.verified / rollup.planned) * 100)
        : 0;
    const verifiedPct = Math.min(100, rawVerifiedPct);
    const hasWalkupOverages =
      rollup.planned > 0 && rollup.verified > rollup.planned;
    return [
      {
        key: "plans",
        label: "Campaign plans",
        figure: plans.length.toLocaleString("en-US"),
        note: `${rollup.planned.toLocaleString("en-US")} total stops scheduled`,
      },
      {
        key: "verified",
        label: "Verified & delivered",
        figure: rollup.verified.toLocaleString("en-US"),
        note:
          rollup.planned > 0
            ? hasWalkupOverages
              ? `${verifiedPct}% of ${rollup.planned} planned · incl. walk-ups`
              : `${verifiedPct}% of ${rollup.planned} planned`
            : "Awaiting stops",
      },
      {
        key: "sampled",
        label: "Consumers sampled",
        figure: rollup.samples.toLocaleString("en-US"),
        note: "Across verified recaps",
      },
      {
        key: "sold",
        label: "Units sold",
        figure: rollup.units.toLocaleString("en-US"),
        note:
          rollup.samples > 0 && rollup.units > 0
            ? `${((rollup.units / rollup.samples) * 100).toFixed(1)}% conversion`
            : "Retail velocity",
      },
      {
        key: "cases",
        label: "Cases dropped",
        figure: rollup.cases.toLocaleString("en-US"),
        note:
          rollup.pending > 0
            ? `${rollup.pending} pending approval`
            : "Seeded & allocated",
      },
    ];
  }, [plans.length, rollup]);

  const channelPlanCounts = useMemo(() => {
    const counts: Record<PlanChannelKey, number> = {
      retail: 0,
      event_activation: 0,
      field_sampling: 0,
      product_seeding: 0,
    };
    for (const p of plans) {
      for (const ch of planChannelKeys(p)) {
        counts[ch] += 1;
      }
    }
    return counts;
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
          const ha =
            HEALTH_RANK[
              planHealthForChannels(a.pipeline, planChannelKeys(a), a.stage)
                .kind
            ] ?? 99;
          const hb =
            HEALTH_RANK[
              planHealthForChannels(b.pipeline, planChannelKeys(b), b.stage)
                .kind
            ] ?? 99;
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

  const handleCopyPlanBrief = async () => {
    if (filtered.length === 0) return;
    const brief = formatActivationPlansPortfolioBrief(filtered);
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      showAlert("Plan portfolio brief copied to clipboard.", "success");
      if (briefCopyTimerRef.current != null) {
        window.clearTimeout(briefCopyTimerRef.current);
      }
      briefCopyTimerRef.current = window.setTimeout(() => {
        setBriefCopied(false);
      }, 2000);
    } catch {
      showAlert("Could not copy plan brief to clipboard.", "error");
    }
  };

  if (allPlans.length === 0) {
    return (
      <SparkEmptyState
        title="No campaign plans yet"
        body="Plan retail demos, event activations, field sampling, and product seeding / case drops in one shared campaign hub."
        presets={
          canCreatePlan && onStartPreset
            ? PLAN_TEMPLATE_PRESETS.map((preset) => ({
                label: preset.label,
                description: preset.description,
                onClick: () =>
                  onStartPreset({
                    ...preset.values,
                    name: preset.label,
                    templateKey: preset.key,
                  }),
              }))
            : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-6 spark-fade-in">
      {territoryScope.active ? (
        <TerritoryScopeBadge
          scope={territoryScope}
          onResetToNational={() => setTerritoryMode("national")}
        />
      ) : null}

      {/* Portfolio KPI + Pipeline Card */}
      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          items={portfolioKpis}
          ariaLabel="Plans portfolio metrics"
        />
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span
              className="text-xs font-semibold"
              style={{ color: "var(--plan-faint)" }}
            >
              Portfolio execution pipeline
            </span>
            <span className="text-xs tab-num" style={{ color: "var(--plan-muted)" }}>
              {rollup.verified} of {rollup.planned} verified
              {rollup.planned > 0 && rollup.verified > rollup.planned
                ? " · incl. walk-ups"
                : ""}
            </span>
          </div>
          <ActivationPlanPipelineStrip pipeline={rollup} />
        </div>
      </div>

      {/* Activation Channel Overview Strip */}
      <div
        role="group"
        aria-label="Activation channels"
        data-testid="plans-channel-overview"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {PLAN_CHANNEL_ORDER.map((ch) => {
          const meta = PLAN_CHANNELS[ch];
          const ChannelIcon = CHANNEL_OVERVIEW_ICON[ch];
          const count = channelPlanCounts[ch];
          const active = channelFilter === ch;
          return (
            <button
              key={ch}
              type="button"
              aria-pressed={active}
              onClick={() => setChannelFilter((prev) => (prev === ch ? "all" : ch))}
              className="rounded-xl px-3.5 py-3 text-left flex items-center gap-3 cursor-pointer transition"
              style={{
                background: active
                  ? "var(--spark-surface-2)"
                  : "var(--spark-surface)",
                border: active
                  ? "1px solid var(--spark-text)"
                  : "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: active
                    ? "var(--spark-text)"
                    : "var(--spark-text-secondary)",
                }}
                aria-hidden="true"
              >
                <ChannelIcon size={20} strokeWidth={1.75} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate m-0">
                  {meta.shortLabel}
                </p>
                <p
                  className="text-xs tab-num mt-0.5 m-0"
                  style={{ color: "var(--plan-muted)" }}
                >
                  {count} {count === 1 ? "plan" : "plans"}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters & View Switcher */}
      <SparkFilterBar
        search={
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search plans, retailers, SKUs…"
            className="spark-filter-search"
            style={{ maxWidth: 280, minWidth: 180 }}
          />
        }
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            <SparkGhostButton
              data-testid="plans-copy-brief-btn"
              onClick={() => void handleCopyPlanBrief()}
              disabled={filtered.length === 0}
              title="Copy a plain-text summary of visible activation plans"
            >
              {briefCopied ? (
                <Check size={13} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
              )}
              {briefCopied ? "Copied brief" : "Copy Plan Brief"}
            </SparkGhostButton>
            <SparkGhostButton
              onClick={() => downloadPlansCsv(filtered)}
              disabled={filtered.length === 0}
              title="Export visible plans as CSV"
            >
              <Download size={13} strokeWidth={1.75} aria-hidden="true" />
              Export CSV
            </SparkGhostButton>
            <LeafTabs
              ariaLabel="Plans view"
              value={viewMode}
              onChange={setViewMode}
              options={[
                {
                  key: "cards",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <LayoutGrid size={13} strokeWidth={1.75} aria-hidden="true" />
                      Cards
                    </span>
                  ),
                },
                {
                  key: "list",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <List size={13} strokeWidth={1.75} aria-hidden="true" />
                      List
                    </span>
                  ),
                },
              ]}
            />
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
          className="plans-chip"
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
          className="plans-chip"
          aria-label="Sort plans"
        >
          <option value="start">Sort by window</option>
          <option value="health">Sort by health</option>
          <option value="planned">Sort by size</option>
          <option value="name">Sort by name</option>
        </select>
      </SparkFilterBar>

      {filtered.length === 0 ? (
        <SparkEmptyState
          title="No plans match these filters"
          body="Your search, channel, or window filters are hiding all campaign plans."
          action={
            <SparkGhostButton
              onClick={() => {
                setSearch("");
                setChannelFilter("all");
                setWindowFilter("all");
              }}
            >
              Reset filters
            </SparkGhostButton>
          }
        />
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              onRequestDelete={canCreatePlan ? setPlanToDelete : undefined}
            />
          ))}
        </div>
      ) : (
        <div className="spark-card overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left">
              <thead className="spark-sticky-thead">
                <tr
                  className="text-xs"
                  style={{
                    color: "var(--plan-faint)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <th className="px-5 py-3.5 font-medium">Plan</th>
                  <th className="px-3 py-3.5 font-medium">Channels</th>
                  <th className="px-3 py-3.5 font-medium">Window</th>
                  <th className="px-3 py-3.5 font-medium">Health</th>
                  <th className="px-3 py-3.5 font-medium text-right">Planned</th>
                  <th className="px-3 py-3.5 font-medium text-right">Ready</th>
                  <th className="px-3 py-3.5 font-medium text-right">Verified</th>
                  <th className="px-3 py-3.5 font-medium text-right">Outcomes</th>
                  <th className="px-5 py-3.5 font-medium text-right" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((plan) => {
                  const channels = planChannelKeys(plan);
                  const health = planHealthForChannels(
                    plan.pipeline,
                    channels,
                    plan.stage,
                  );
                  const stageKey = normalizeStageKey(plan.stage);
                  const outcomes = plan.outcomes;
                  const rowVerifiedPct = Math.min(
                    100,
                    Math.round(planVerifiedRate(plan.pipeline) * 100),
                  );
                  const rowHasWalkups =
                    plan.pipeline.planned > 0 &&
                    plan.pipeline.verified > plan.pipeline.planned;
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
                            className="ml-2 text-xs font-medium"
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
                                className="text-xs font-medium px-2 py-0.5 rounded-full"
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
                          {Math.min(
                            100,
                            Math.round(planStaffedRate(plan.pipeline) * 100),
                          )}
                          %
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right tab-num font-semibold">
                        {plan.pipeline.verified}
                        <span
                          className="block text-xs font-normal"
                          style={{ color: "var(--plan-faint)" }}
                        >
                          {rowVerifiedPct}%
                          {rowHasWalkups ? " · incl. walk-ups" : ""}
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
                        <div className="inline-flex items-center justify-end gap-2">
                          {canCreatePlan ? (
                            <button
                              type="button"
                              aria-label={`Delete plan ${plan.name}`}
                              title="Delete plan"
                              disabled={deletingPlan}
                              onClick={() => setPlanToDelete(plan)}
                              className="p-1.5 rounded-[8px] border-0 bg-transparent cursor-pointer text-spark-meta transition hover:bg-spark-surface-2 hover:text-spark-danger"
                            >
                              <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          ) : null}
                          <Link
                            to={`/plans/${plan.uuid}`}
                            className="text-sm font-medium hover:underline"
                            style={{ color: "var(--spark-ok-ink, #00795c)" }}
                          >
                            Open →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div
            className="md:hidden divide-y divide-spark-border"
            data-testid="plans-list-mobile-cards"
          >
            {filtered.map((plan) => {
              const channels = planChannelKeys(plan);
              const health = planHealthForChannels(
                plan.pipeline,
                channels,
                plan.stage,
              );
              const stageKey = normalizeStageKey(plan.stage);
              const stageMeta = PLAN_STAGES[stageKey];
              const outcomes = plan.outcomes;
              const rowStaffedPct = Math.min(
                100,
                Math.round(planStaffedRate(plan.pipeline) * 100),
              );
              const rowVerifiedPct = Math.min(
                100,
                Math.round(planVerifiedRate(plan.pipeline) * 100),
              );
              const rowHasWalkups =
                plan.pipeline.planned > 0 &&
                plan.pipeline.verified > plan.pipeline.planned;
              const outcomeBits: string[] = [];
              if ((outcomes?.consumersSampled ?? 0) > 0) {
                outcomeBits.push(
                  `${outcomes.consumersSampled.toLocaleString("en-US")} sampled`,
                );
              }
              if ((outcomes?.unitsSold ?? 0) > 0) {
                outcomeBits.push(
                  `${outcomes.unitsSold.toLocaleString("en-US")} sold`,
                );
              }
              if ((outcomes?.casesCommitted ?? 0) > 0) {
                outcomeBits.push(
                  `${outcomes.casesCommitted.toLocaleString("en-US")} cases`,
                );
              }
              const outcomesSummary =
                outcomeBits.length > 0 ? outcomeBits.join(" · ") : "—";

              return (
                <div key={plan.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/plans/${plan.uuid}`}
                        className="font-semibold text-sm leading-snug hover:underline block"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {plan.name}
                      </Link>
                      <p
                        className="mt-0.5 text-xs m-0"
                        style={{ color: "var(--plan-muted)" }}
                      >
                        {formatPlanWindow(plan.startDate, plan.endDate)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className="plans-health text-xs"
                        style={{ color: health.color }}
                      >
                        {health.label}
                      </span>
                      {stageKey !== "active" ? (
                        <span
                          className="text-xs font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            background: stageMeta.bg,
                            color: stageMeta.color,
                          }}
                        >
                          {stageMeta.label}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {channels.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {channels.map((ch) => (
                        <span
                          key={ch}
                          className="text-xs font-medium px-2 py-0.5 rounded-full"
                          style={{
                            background: PLAN_CHANNELS[ch].badgeBg,
                            color: PLAN_CHANNELS[ch].badgeText,
                          }}
                        >
                          {PLAN_CHANNELS[ch].shortLabel}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2 rounded-lg p-2.5 bg-spark-surface-2 border border-spark-hairline tab-num">
                    <div>
                      <span
                        className="block text-xs"
                        style={{ color: "var(--plan-faint)" }}
                      >
                        Planned
                      </span>
                      <span
                        className="text-sm font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {plan.pipeline.planned}
                        {plan.targetCount ? (
                          <span
                            className="text-xs font-normal ml-0.5"
                            style={{ color: "var(--plan-faint)" }}
                          >
                            / {plan.targetCount}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <div>
                      <span
                        className="block text-xs"
                        style={{ color: "var(--plan-faint)" }}
                      >
                        Ready
                      </span>
                      <span
                        className="text-sm font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {plan.pipeline.staffed}
                        <span
                          className="block text-xs font-normal"
                          style={{ color: "var(--plan-faint)" }}
                        >
                          {rowStaffedPct}%
                        </span>
                      </span>
                    </div>
                    <div>
                      <span
                        className="block text-xs"
                        style={{ color: "var(--plan-faint)" }}
                      >
                        Verified
                      </span>
                      <span
                        className="text-sm font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {plan.pipeline.verified}
                        <span
                          className="block text-xs font-normal"
                          style={{ color: "var(--plan-faint)" }}
                        >
                          {rowVerifiedPct}%
                          {rowHasWalkups ? " · incl. walk-ups" : ""}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs tab-num">
                    <span style={{ color: "var(--plan-muted)" }}>
                      {outcomesSummary}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {canCreatePlan ? (
                        <button
                          type="button"
                          aria-label={`Delete plan ${plan.name}`}
                          title="Delete plan"
                          disabled={deletingPlan}
                          onClick={() => setPlanToDelete(plan)}
                          className="p-1.5 rounded-[8px] border-0 bg-transparent cursor-pointer text-spark-meta transition hover:bg-spark-surface-2 hover:text-spark-danger"
                        >
                          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      ) : null}
                      <Link
                        to={`/plans/${plan.uuid}`}
                        className="text-sm font-medium hover:underline shrink-0"
                        style={{ color: "var(--spark-ok-ink, #00795c)" }}
                      >
                        Open →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {planToDelete ? (
        <Suspense fallback={null}>
          <SparkConfirm
            tone="danger"
            kicker="Delete plan"
            title={`Delete plan "${planToDelete.name}"?`}
            body="Requests stay in the Master Tracker; they are only detached from this plan."
            confirmLabel="Delete plan"
            busy={deletingPlan}
            onConfirm={executeDeletePlan}
            onCancel={() => setPlanToDelete(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

const PlansPortfolioSkeleton: React.FC = () => (
  <div
    className="space-y-6"
    aria-busy="true"
    aria-label="Loading plans"
    data-testid="plans-portfolio-skeleton"
  >
    {/* Portfolio KPI + pipeline card */}
    <div className="spark-card overflow-hidden">
      <div
        className="grid grid-cols-2 lg:grid-cols-5 gap-px"
        style={{ background: "var(--spark-hairline, var(--spark-border))" }}
      >
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="px-4 py-3.5 space-y-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
            <div className="spark-skeleton skeleton-block h-7 w-16 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-28 rounded" />
          </div>
        ))}
      </div>
      <div className="p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="spark-skeleton skeleton-block h-3 w-40 rounded" />
          <div className="spark-skeleton skeleton-block h-3 w-24 rounded" />
        </div>
        <div className="spark-skeleton skeleton-block h-3 w-full rounded-full" />
      </div>
    </div>

    {/* 4-channel strip */}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="spark-card px-3.5 py-3 flex items-center gap-3"
        >
          <div className="spark-skeleton skeleton-block h-8 w-8 rounded-lg shrink-0" />
          <div className="space-y-1.5 flex-1">
            <div className="spark-skeleton skeleton-block h-3.5 w-24 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-14 rounded" />
          </div>
        </div>
      ))}
    </div>

    {/* Filter bar */}
    <div className="spark-card p-3 flex flex-wrap items-center gap-2">
      <div className="spark-skeleton skeleton-block h-8 w-56 rounded-lg" />
      <div className="spark-skeleton skeleton-block h-8 w-24 rounded-full" />
      <div className="spark-skeleton skeleton-block h-8 w-24 rounded-full" />
      <div className="spark-skeleton skeleton-block h-8 w-24 rounded-full ml-auto" />
    </div>

    {/* 3-column plan cards grid */}
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <div key={idx} className="spark-card p-5 sm:p-6 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="spark-skeleton skeleton-block h-5 w-16 rounded-full" />
              <div className="spark-skeleton skeleton-block h-5 w-20 rounded-full" />
            </div>
            <div className="spark-skeleton skeleton-block h-5 w-3/4 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-1/2 rounded" />
          </div>
          <div className="spark-skeleton skeleton-block h-2 w-full rounded-full" />
          <div className="spark-skeleton skeleton-block h-3 w-full rounded" />
          <div
            className="pt-3 flex items-center justify-between"
            style={{ borderTop: "1px solid var(--spark-border)" }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-32 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-12 rounded" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export default function PlansList() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [initialValues, setInitialValues] = useState<
    PlanFormInitialValues | undefined
  >(undefined);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);

  const environment = useRelayEnvironment();
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const canCreatePlan = isAdmin || isClient;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (!canCreatePlan) return;
    const prefill = parseNewPlanPrefillParams(searchParams);
    if (!prefill) return;
    setInitialValues({
      ...prefill,
      stage: isClient && !isAdmin ? "proposed" : "active",
    });
    setTemplateMenuOpen(false);
    setCreateOpen(true);
    setSearchParams(stripNewPlanPrefillParams(searchParams), { replace: true });
  }, [canCreatePlan, isAdmin, isClient, searchParams, setSearchParams]);

  useEffect(() => {
    if (!templateMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        templateMenuRef.current &&
        !templateMenuRef.current.contains(e.target as Node)
      ) {
        setTemplateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTemplateMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [templateMenuOpen]);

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

  const openBlankCreate = () => {
    setInitialValues({
      stage: isClient && !isAdmin ? "proposed" : "active",
      activationTypes: ["retail"],
    });
    setTemplateMenuOpen(false);
    setCreateOpen(true);
  };

  const openFromPreset = (values: PlanFormInitialValues) => {
    setInitialValues({
      ...values,
      stage: isClient && !isAdmin ? "proposed" : values.stage ?? "active",
    });
    setTemplateMenuOpen(false);
    setCreateOpen(true);
  };

  return (
    <Layout>
      <div className="plans-shell spark-fade-in">
        {!isClient ? (
          <SparkHubTabs
            tabs={requestsHubTabsFor(torch)}
            ariaLabel="Requests sections"
          />
        ) : null}
        <SparkPageHeader
          title="Plans"
          support="Retail demos, event activations, field sampling, and product seeding / case drops in one campaign hub."
          action={
            canCreatePlan ? (
              <div className="flex items-center gap-2">
                <div className="relative" ref={templateMenuRef}>
                  <SparkGhostButton
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    aria-expanded={templateMenuOpen}
                    aria-haspopup="menu"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarRange size={14} strokeWidth={1.75} aria-hidden="true" />
                      Templates
                      <ChevronDown size={13} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  </SparkGhostButton>
                  {templateMenuOpen ? (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-72 rounded-xl shadow-lg p-1.5 z-40"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {PLAN_TEMPLATE_PRESETS.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          role="menuitem"
                          onClick={() =>
                            openFromPreset({
                              ...preset.values,
                              name: preset.label,
                              templateKey: preset.key,
                            })
                          }
                          className="w-full text-left px-3 py-2.5 rounded-lg spark-row-hover transition cursor-pointer"
                        >
                          <span
                            className="block text-sm font-semibold"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {preset.label}
                          </span>
                          <span
                            className="block text-xs mt-0.5"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {preset.description}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <SparkPrimaryButton onClick={openBlankCreate}>
                  <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                  New plan
                </SparkPrimaryButton>
              </div>
            ) : null
          }
        />

        {createOpen ? (
          <Suspense fallback={null}>
            <PlanFormSheet
              open={createOpen}
              onOpenChange={setCreateOpen}
              mode="create"
              tenantId={tenantId}
              isAdmin={isAdmin}
              isClient={isClient}
              initialValues={initialValues}
              onSaved={(saved) => {
                bump();
                if (saved?.uuid) navigate(`/plans/${saved.uuid}`);
              }}
            />
          </Suspense>
        ) : null}

        <ErrorBoundary>
          <Suspense fallback={<PlansPortfolioSkeleton />}>
            <PortfolioInner
              refreshKey={refreshKey}
              canCreatePlan={canCreatePlan}
              onDeleted={bump}
              onStartPreset={openFromPreset}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    </Layout>
  );
}

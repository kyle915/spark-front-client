/**
 * Multi-Channel Activation Plans portfolio — Retail Sampling, Event Activations,
 * Field Sampling & Product Seeding / Case Drops with live outcome rollups.
 */

import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useViewOnly } from "@/hooks/useViewOnly";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { Plus } from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { soldOfCounted } from "@/lib/resultLabels";
import { isTorchTenant, isPreviewRecord } from "@/field/torch";
import PreviewDataBadge from "@/shared/PreviewDataBadge";
import useSparkRole from "@/hooks/useSparkRole";
import { ActivationPlansQuery } from "@/api/queries/ActivationPlansQuery";
import type { ActivationPlansQuery as ActivationPlansQueryType } from "@api/queries/__generated__/ActivationPlansQuery.graphql";
import { PlanProgressBar } from "@/plans/PlanProgressBar";
import { PlanStatusText } from "@/plans/PlanStatusText";
import { PlanTimeline } from "@/plans/PlanTimeline";
import { PlanMoreMenu } from "@/plans/PlanMoreMenu";

const PlanFormSheet = lazy(() => import("@/plans/PlanFormSheet"));
import {
  PLAN_TEMPLATE_PRESETS,
  parseNewPlanPrefillParams,
  stripNewPlanPrefillParams,
  type PlanFormInitialValues,
} from "@/plans/planFormTypes";
import {
  formatPlanWindow,
  pipelineForViewer,
  planStatus,
  planWindowKind,
  shortPlanWindow,
  type PlanStatus,
  type PlanWindowKind,
} from "@/plans/planHealth";
import {
  localDayKey,
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  PLAN_STAGES,
  isPlanChannelKey,
  normalizeStageKey,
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
type ViewMode = "list" | "timeline";

const WINDOW_LABEL: Record<PlanWindowKind, string> = {
  upcoming: "Upcoming",
  active: "In progress",
  past: "Past",
  undated: "No dates",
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

function escapeCsvCell(value: unknown): string {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadPlansCsv(
  rows: readonly PlanRow[],
  statusOf: (plan: PlanRow) => PlanStatus,
) {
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
    "Next step",
    "Target",
    "Planned",
    "Approved",
    "Staffed",
    "Recaps in",
    "Recaps approved",
    "Consumers Sampled",
    "Units Sold",
    "Conversion %",
    "Cases Dropped",
    "Pending Approval",
  ];
  const lines = [header.map(escapeCsvCell).join(",")];
  for (const plan of rows) {
    const channels = planChannelKeys(plan);
    const health = statusOf(plan);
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
  a.download = `spark-plans-${localDayKey()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// eslint-disable-next-line react-refresh/only-export-components
export function formatActivationPlansPortfolioBrief(
  rows: readonly PlanRow[],
  statusOf: (plan: PlanRow) => PlanStatus = statusFor(false),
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
  let conversionUnits = 0;
  let conversionBase = 0;
  let casesDropped = 0;
  let pendingApproval = 0;

  const attentionPlans: Array<{ plan: PlanRow; label: string }> = [];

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
    conversionUnits += plan.outcomes?.conversionUnits ?? 0;
    conversionBase += plan.outcomes?.conversionBase ?? 0;
    casesDropped += plan.outcomes?.casesCommitted ?? 0;
    pendingApproval += plan.outcomes?.pendingApprovalCount ?? 0;

    const status = statusOf(plan);
    if (status.needsAction) attentionPlans.push({ plan, label: status.label });
  }

  const staffedPct =
    planned > 0 ? Math.min(100, Math.round((staffed / planned) * 100)) : 0;
  const verifiedPct =
    planned > 0 ? Math.min(100, Math.round((verified / planned) * 100)) : 0;
  // Not units sold over consumers sampled: a stop with no people or samples
  // recorded keeps its units out of the rate.
  const conversion =
    conversionBase > 0 && conversionUnits > 0
      ? `${((conversionUnits / conversionBase) * 100).toFixed(1)}% conversion (${soldOfCounted(conversionUnits, conversionBase)})`
      : null;

  const windowBits = [
    `${rows.length} ${rows.length === 1 ? "plan" : "plans"} total`,
    `${activeCount} active`,
    `${upcomingCount} upcoming`,
  ];
  if (pastCount > 0) windowBits.push(`${pastCount} past`);
  if (undatedCount > 0) windowBits.push(`${undatedCount} undated`);

  const outcomeBits = [
    `${consumersSampled.toLocaleString("en-US")} consumers sampled`,
    `${unitsSold.toLocaleString("en-US")} units sold`,
    ...(conversion ? [conversion] : []),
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
    lines.push("", "Needs attention:");
    for (const item of attentionPlans.slice(0, 5)) {
      const { plan, label } = item;
      const windowText = formatPlanWindow(plan.startDate, plan.endDate);
      lines.push(
        `• [${label}] ${plan.name} (${windowText}) — ${plan.pipeline.staffed}/${plan.pipeline.planned} staffed · ${plan.pipeline.verified}/${plan.pipeline.planned} verified`,
      );
    }
  }

  return lines.join("\n");
}

const statusFor = (isClient: boolean) => (plan: PlanRow) =>
  planStatus(plan, planChannelKeys(plan), { isClient });

const count = (n: number | null | undefined) =>
  n ? n.toLocaleString("en-US") : "—";

/** Markets, channels and owner, in one quiet line under the name. */
function planMeta(plan: PlanRow): string {
  const stage = normalizeStageKey(plan.stage);
  const markets = plan.markets ?? [];
  return [
    stage === "draft" || stage === "proposed" ? PLAN_STAGES[stage].label : null,
    planChannelKeys(plan)
      .map((ch) => PLAN_CHANNELS[ch].shortLabel)
      .join(", "),
    markets.length > 3
      ? `${markets.slice(0, 3).join(", ")} +${markets.length - 3}`
      : markets.join(", "),
    plan.ownerName || plan.ownerEmail,
  ]
    .filter(Boolean)
    .join(" · ");
}

function scheduledText(plan: PlanRow): string {
  const { planned } = plan.pipeline;
  return plan.targetCount
    ? `${planned} of ${plan.targetCount} scheduled`
    : `${planned} scheduled`;
}

const WINDOW_ORDER: readonly PlanWindowKind[] = ["active", "upcoming", "undated", "past"];

const PlanGroup: React.FC<{
  label: string;
  plans: readonly PlanRow[];
  showCases: boolean;
  statusOf: (plan: PlanRow) => PlanStatus;
}> = ({ label, plans, showCases, statusOf }) => (
  <section aria-label={label}>
    <h2 className="m-0 mb-2 text-sm font-semibold text-spark-text">
      {label} <span className="font-normal text-spark-meta tab-num">{plans.length}</span>
    </h2>
    <div className="spark-card overflow-hidden">
      <table className="hidden md:table w-full text-left" style={{ tableLayout: "fixed" }}>
        <thead>
          <tr className="text-xs text-spark-meta">
            <th className="px-5 py-2.5 font-medium" style={{ width: "30%" }}>Plan</th>
            <th className="px-3 py-2.5 font-medium" style={{ width: "15%" }}>Dates</th>
            <th className="px-3 py-2.5 font-medium">Progress</th>
            <th className="px-3 py-2.5 font-medium text-right" style={{ width: "9%" }}>Sampled</th>
            <th className="px-3 py-2.5 font-medium text-right" style={{ width: "8%" }}>Sold</th>
            {showCases ? (
              <th className="px-3 py-2.5 font-medium text-right" style={{ width: "7%" }}>Cases</th>
            ) : null}
            <th className="px-5 py-2.5 font-medium" style={{ width: "17%" }}>Next step</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr key={plan.id} className="plans-row border-t border-spark-hairline">
              <td className="px-5 py-3.5 align-top">
                <Link
                  to={`/plans/${plan.uuid}`}
                  className="plans-row-link block truncate text-sm font-semibold text-spark-text no-underline"
                >
                  {plan.name}
                </Link>
                <span className="block truncate text-xs mt-0.5 text-spark-meta">
                  {planMeta(plan)}
                </span>
                {isPreviewRecord(plan.conceptBrief) || isPreviewRecord(plan.name) ? (
                  <PreviewDataBadge />
                ) : null}
              </td>
              <td className="px-3 py-3.5 align-top text-sm text-spark-secondary">
                {shortPlanWindow(plan.startDate, plan.endDate)}
              </td>
              <td className="px-3 py-3.5 align-top">
                <span className="block text-sm text-spark-secondary tab-num mb-1.5">
                  {scheduledText(plan)}
                </span>
                <PlanProgressBar pipeline={plan.pipeline} targetCount={plan.targetCount} />
              </td>
              <td className="px-3 py-3.5 align-top text-right text-sm tab-num">
                {count(plan.outcomes?.consumersSampled)}
              </td>
              <td className="px-3 py-3.5 align-top text-right text-sm tab-num">
                {count(plan.outcomes?.unitsSold)}
              </td>
              {showCases ? (
                <td className="px-3 py-3.5 align-top text-right text-sm tab-num">
                  {count(plan.outcomes?.casesCommitted)}
                </td>
              ) : null}
              <td className="px-5 py-3.5 align-top">
                <PlanStatusText status={statusOf(plan)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="md:hidden" data-testid="plans-list-mobile-cards">
        {plans.map((plan, i) => {
          const results = [
            plan.outcomes?.consumersSampled ? `${count(plan.outcomes.consumersSampled)} sampled` : null,
            plan.outcomes?.unitsSold ? `${count(plan.outcomes.unitsSold)} sold` : null,
            plan.outcomes?.casesCommitted ? `${count(plan.outcomes.casesCommitted)} cases` : null,
          ].filter(Boolean);
          return (
            <Link
              key={plan.id}
              to={`/plans/${plan.uuid}`}
              className={`block p-4 no-underline text-spark-text ${i ? "border-t border-spark-hairline" : ""}`}
            >
              <span className="block text-sm font-semibold">{plan.name}</span>
              <span className="block text-xs mt-0.5 text-spark-meta">
                {shortPlanWindow(plan.startDate, plan.endDate)} · {planMeta(plan)}
              </span>
              <span className="block text-sm text-spark-secondary tab-num mt-2.5 mb-1.5">
                {[scheduledText(plan), ...results].join(" · ")}
              </span>
              <PlanProgressBar pipeline={plan.pipeline} targetCount={plan.targetCount} />
              <span className="block mt-2.5">
                <PlanStatusText status={statusOf(plan)} />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  </section>
);

const PortfolioInner: React.FC<{
  refreshKey: number;
  canCreatePlan: boolean;
  onStartPreset?: (values: PlanFormInitialValues) => void;
}> = ({ refreshKey, canCreatePlan, onStartPreset }) => {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [searchParams, setSearchParams] = useSearchParams();
  const { isClient } = useSparkRole();
  const statusOf = useMemo(() => statusFor(isClient), [isClient]);
  const territoryScope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const [briefCopied, setBriefCopied] = useState(false);
  const briefCopyTimerRef = useRef<number | null>(null);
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
  const allPlans = useMemo<PlanRow[]>(
    () =>
      (data.activationPlans ?? []).map((p) => ({
        ...p,
        pipeline: pipelineForViewer(p.pipeline, isClient, planChannelKeys(p)),
      })),
    [data.activationPlans, isClient],
  );
  const plans = useMemo(() => {
    if (!territoryScope.active) return allPlans;
    return allPlans.filter((p) => {
      const retailers = p.focusRetailers ?? [];
      return (retailers.length > 0 ? retailers : [null]).some((retailer) =>
        matchesTerritoryScope(territoryScope, {
          market: (p.markets ?? []).join(", "),
          retailer,
          text: `${p.name} ${p.conceptBrief}`,
        }),
      );
    });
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
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    searchParams.get("view") === "timeline" ? "timeline" : "list",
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
    setOrDelete("view", viewMode === "list" ? "" : viewMode);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    search,
    windowFilter,
    channelFilter,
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
    const n = (v: number) => v.toLocaleString("en-US");
    const items: FusedKpiTabItem[] = [
      {
        key: "planned",
        label: "Stops scheduled",
        figure: n(rollup.planned),
        note: `${n(rollup.staffed)} staffed`,
      },
      {
        key: "recaps",
        label: isClient ? "Recaps approved" : "Recaps in",
        figure: n(rollup.executed),
        note: isClient
          ? `Of ${n(rollup.planned)} stops`
          : `${n(rollup.verified)} approved`,
      },
      {
        key: "sampled",
        label: "Consumers sampled",
        figure: n(rollup.samples),
        note: "Approved recaps",
      },
      {
        key: "sold",
        label: "Units sold",
        figure: n(rollup.units),
        note: "Approved recaps",
      },
    ];
    if (rollup.cases > 0) {
      items.push({
        key: "cases",
        label: "Cases dropped",
        figure: n(rollup.cases),
        note: "Across case drops",
      });
    }
    return items;
  }, [rollup, isClient]);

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
    rows.sort((a, b) =>
      (a.startDate ?? "").localeCompare(b.startDate ?? "") ||
      a.name.localeCompare(b.name),
    );
    return rows;
  }, [plans, search, windowFilter, channelFilter]);

  const handleCopyPlanBrief = async () => {
    if (filtered.length === 0) return;
    const brief = formatActivationPlansPortfolioBrief(filtered, statusOf);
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
        body={
          canCreatePlan
            ? "A plan groups the stops for one campaign and tracks them from scheduling to results. Start from one of these, or from a blank plan."
            : "A plan groups the stops for one campaign and tracks them from scheduling to results."
        }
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

      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand items={portfolioKpis} ariaLabel="Plan totals" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search plans, retailers, products"
          aria-label="Search plans"
          className="spark-input rounded-[8px] px-3 py-1.5 text-sm w-full sm:w-64"
        />
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as ChannelFilter)}
          className="spark-input rounded-[8px] px-2.5 py-1.5 text-sm max-sm:flex-1"
          aria-label="Filter by channel"
          data-testid="plans-channel-filter"
        >
          <option value="all">All channels</option>
          {PLAN_CHANNEL_ORDER.map((ch) => (
            <option key={ch} value={ch}>
              {PLAN_CHANNELS[ch].shortLabel} ({channelPlanCounts[ch]})
            </option>
          ))}
        </select>
        <select
          value={windowFilter}
          onChange={(e) => setWindowFilter(e.target.value as WindowFilter)}
          className="spark-input rounded-[8px] px-2.5 py-1.5 text-sm max-sm:flex-1"
          aria-label="Filter by dates"
        >
          <option value="all">All dates</option>
          {WINDOW_ORDER.map((w) => (
            <option key={w} value={w}>
              {WINDOW_LABEL[w]}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 sm:ml-auto">
          <LeafTabs
            ariaLabel="Plans view"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { key: "list", label: "List" },
              { key: "timeline", label: "Timeline" },
            ]}
          />
          <PlanMoreMenu label="Copy or export plans">
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="plans-copy-brief-btn"
                  disabled={filtered.length === 0}
                  onClick={() => void handleCopyPlanBrief()}
                  className="plans-menu-item"
                >
                  {briefCopied ? "Copied" : "Copy summary"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={filtered.length === 0}
                  onClick={() => {
                    close();
                    downloadPlansCsv(filtered, statusOf);
                  }}
                  className="plans-menu-item"
                >
                  Export CSV
                </button>
              </>
            )}
          </PlanMoreMenu>
        </div>
      </div>

      {filtered.length === 0 ? (
        <SparkEmptyState
          title="No plans match these filters"
          body="Clear the search and filters to see every plan."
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
      ) : viewMode === "timeline" ? (
        <PlanTimeline plans={filtered} statusOf={statusOf} />
      ) : (
        <>
        {WINDOW_ORDER.map((w) => {
          const rows = filtered.filter(
            (p) => planWindowKind(p.startDate, p.endDate) === w,
          );
          // Newest first once a campaign is over.
          if (w === "past") rows.reverse();
          return rows.length > 0 ? (
            <PlanGroup
              key={w}
              label={WINDOW_LABEL[w]}
              plans={rows}
              showCases={rollup.cases > 0}
              statusOf={statusOf}
            />
          ) : null;
        })}
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-spark-meta">
          {(
            [
              [isClient ? "Recap approved" : "Recap in", "var(--spark-text)"],
              ["Staffed", "rgba(var(--spark-ink-rgb), 0.48)"],
              ["Not staffed yet", "rgba(var(--spark-ink-rgb), 0.22)"],
              ["Left to schedule", "rgba(var(--spark-ink-rgb), 0.07)"],
            ] as const
          ).map(([label, tone]) => (
            <li key={label} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-[2px]"
                style={{ background: tone }}
              />
              {label}
            </li>
          ))}
        </ul>
        </>
      )}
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
  const [initialValues, setInitialValues] = useState<
    PlanFormInitialValues | undefined
  >(undefined);

  const environment = useRelayEnvironment();
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const viewOnly = useViewOnly();
  const canCreatePlan = isAdmin || (isClient && !viewOnly);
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
    setCreateOpen(true);
    setSearchParams(stripNewPlanPrefillParams(searchParams), { replace: true });
  }, [canCreatePlan, isAdmin, isClient, searchParams, setSearchParams]);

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
    setCreateOpen(true);
  };

  const openFromPreset = (values: PlanFormInitialValues) => {
    setInitialValues({
      ...values,
      stage: isClient && !isAdmin ? "proposed" : values.stage ?? "active",
    });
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
          action={
            canCreatePlan ? (
              <SparkPrimaryButton onClick={openBlankCreate}>
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                New plan
              </SparkPrimaryButton>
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
              onStartPreset={openFromPreset}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    </Layout>
  );
}

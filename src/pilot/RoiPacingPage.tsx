import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Link, useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import type { ChartDataset } from "chart.js";
import {
  ArrowDownUp,
  Bookmark,
  Check,
  Copy,
  Download,
  Presentation,
  Search,
  X,
} from "lucide-react";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { TableHairlineMeter } from "@/components/pages/reports/TableHairlineMeter";
import { RoiPacingPageQuery } from "@/api/queries/RoiPacingQueries";
import {
  DeleteDemoBudgetTargetMutation,
  UpsertDemoBudgetTargetMutation,
} from "@/api/mutations/RoiPacingMutations";
import type { RoiPacingQueriesPageQuery as PacingQueryType } from "@/api/queries/__generated__/RoiPacingQueriesPageQuery.graphql";
import type { RoiPacingMutationsUpsertDemoBudgetTargetMutation as UpsertMutationType } from "@/api/mutations/__generated__/RoiPacingMutationsUpsertDemoBudgetTargetMutation.graphql";
import type { RoiPacingMutationsDeleteDemoBudgetTargetMutation as DeleteMutationType } from "@/api/mutations/__generated__/RoiPacingMutationsDeleteDemoBudgetTargetMutation.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { SparkInfoTip } from "@/shared/SparkInfoTip";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { LeafTabs } from "@/motion/LeafTabs";
import ChartBlock from "@/components/charts/ChartBlock";
import { barSeries, chartOptions, chartSurface, seriesColor } from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";
import { SavedViewsDigestBar } from "./SavedViewsDigestBar";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import {
  REPORTS_HUB_TABS,
  type HubTabItem,
} from "@/shared/sparkHubNav";
import {
  computeMonthEndVarianceReadout,
  computeRowEfficiencyIndex,
  computeWorkspaceEfficiencyBaseline,
  formatRoiGroupDisplayLabel,
  formatRoiReallocationBrief,
  laborCostsComplete,
  sortAndFilterRoiLeaderboard,
  syncedTargetEditorAmount,
  type RoiSortColumn,
  type RoiSortDir,
} from "./roiPacingHelpers";
import { isUnknownGroup } from "@/utils/unknownGroup";
import { useSparkRole } from "@/hooks/useSparkRole";

const META = { color: "var(--spark-text-meta)" } as const;
const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));

const RoiMetricExplainer: React.FC<{
  id: string;
  term: string;
  summary: string;
  formula?: string;
}> = ({ id, term, summary, formula }) => (
  <span data-testid={`roi-explainer-${id}`} className="inline-flex items-center">
    <SparkInfoTip
      label={`Explain ${term}`}
      note={formula ? `${term}: ${summary} (${formula})` : `${term}: ${summary}`}
    />
  </span>
);
const BORDER = { border: "1px solid var(--spark-border)" } as const;

const GROUP_OPTIONS = [
  { key: "retailer", label: "Retailer" },
  { key: "market", label: "Market" },
  { key: "sku", label: "SKU" },
] as const;

const SORT_OPTIONS = [
  { key: "units_per_dollar", label: "Units / $" },
  { key: "revenue_per_dollar", label: "Revenue / $" },
] as const;

const COST_RATE_COLUMNS: ReadonlySet<RoiSortColumn> = new Set([
  "unitsPerDollar",
  "revenuePerDollar",
  "costPerNtbTrier",
]);

const money = (raw: string | null | undefined): string => {
  if (raw == null || raw === "") return "—";
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  return n.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
};

const rate = (raw: string | null | undefined): string => {
  if (raw == null || raw === "") return "—";
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  return n.toFixed(2);
};

const statusLabel = (status: string): string => {
  switch (status) {
    case "under_booked":
      return "Under-booked";
    case "over_booked":
      return "Over-booked";
    case "on_track":
      return "On track";
    case "no_target":
      return "No target set";
    default:
      return status;
  }
};

const statusStyle = (status: string): React.CSSProperties => {
  if (status === "under_booked") {
    return {
      background: "var(--spark-warn-bg, #fff4e0)",
      color: "var(--spark-warn-ink, #6b3b00)",
      border: "1px solid var(--spark-warn-border, #e8c98a)",
    };
  }
  if (status === "over_booked") {
    return {
      background: "var(--spark-danger-bg, #fde8e8)",
      color: "var(--spark-danger-ink, #7a1f1f)",
      border: "1px solid var(--spark-danger-border, #e8b4b4)",
    };
  }
  if (status === "on_track") {
    return {
      background: "var(--spark-ok-bg, #e6f4ea)",
      color: "var(--spark-ok-ink, #14532d)",
      border: "1px solid var(--spark-ok-border, #86efac)",
    };
  }
  return {
    background: "var(--spark-surface-2, var(--spark-surface))",
    color: "var(--spark-text)",
    ...BORDER,
  };
};

const monthInputValue = (iso: string | null | undefined): string => {
  if (!iso) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  return iso.slice(0, 7);
};

function downloadPacingCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const PacingBody: React.FC<{
  scope: ActiveTerritoryScope;
  month: string;
  groupBy: string;
  sortBy: string;
  fetchKey: string | number;
  bump: () => void;
  onCostsComplete: (complete: boolean) => void;
}> = ({
  scope,
  month,
  groupBy,
  sortBy,
  fetchKey,
  bump,
  onCostsComplete,
}) => {
  const { isClient } = useSparkRole();
  useAppearance();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<PacingQueryType>(
    RoiPacingPageQuery,
    { month, groupBy, sortBy, ...territoryArgs },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const pacing = data?.demoBudgetPacingAndLeaderboard ?? null;
  const costsComplete = laborCostsComplete(pacing);
  useEffect(() => onCostsComplete(costsComplete), [costsComplete, onCostsComplete]);
  const [commitUpsert, saving] = useMutation<UpsertMutationType>(
    UpsertDemoBudgetTargetMutation,
  );
  const [commitDeleteTarget, deletingTarget] = useMutation<DeleteMutationType>(
    DeleteDemoBudgetTargetMutation,
  );
  const [amount, setAmount] = useState(pacing?.targetAmount ?? "");
  const [capScopeType, setCapScopeType] = useState<"retailer" | "market">(
    "retailer",
  );
  const [capScopeLabel, setCapScopeLabel] = useState("");
  const [capAmount, setCapAmount] = useState("");
  const [capNotes, setCapNotes] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [tableSortKey, setTableSortKey] = useState<RoiSortColumn>(
    sortBy === "revenue_per_dollar" ? "revenuePerDollar" : "unitsPerDollar",
  );
  const [tableSortDir, setTableSortDir] = useState<RoiSortDir>("desc");
  const activeSortKey: RoiSortColumn =
    !costsComplete && COST_RATE_COLUMNS.has(tableSortKey) ? "units" : tableSortKey;
  const [briefCopied, setBriefCopied] = useState(false);
  const showAlert = useAlertStore((s) => s.showAlert);

  useEffect(() => {
    setTableSortKey(
      sortBy === "revenue_per_dollar" ? "revenuePerDollar" : "unitsPerDollar",
    );
    setTableSortDir("desc");
  }, [sortBy]);

  useEffect(() => {
    setAmount(
      syncedTargetEditorAmount({
        selectedMonth: month,
        serverMonth: pacing?.month ?? null,
        serverTarget: pacing?.targetAmount ?? null,
      }),
    );
  }, [month, pacing?.month, pacing?.targetAmount]);

  const varianceReadout = useMemo(
    () =>
      pacing
        ? computeMonthEndVarianceReadout({
            targetAmount: pacing.targetAmount,
            spentAmount: pacing.spentAmount,
            committedAmount: pacing.committedAmount,
            projectedAmount: pacing.projectedAmount,
            expectedSpendToDate: pacing.expectedSpendToDate,
            elapsedDays: pacing.elapsedDays,
            daysInMonth: pacing.daysInMonth,
          })
        : null,
    [pacing],
  );

  const efficiencyBaseline = useMemo(
    () =>
      computeWorkspaceEfficiencyBaseline(
        costsComplete ? (pacing?.leaderboard ?? []) : [],
        sortBy === "revenue_per_dollar"
          ? "revenue_per_dollar"
          : "units_per_dollar",
      ),
    [pacing?.leaderboard, sortBy, costsComplete],
  );

  const visibleLeaderboard = useMemo(
    () =>
      sortAndFilterRoiLeaderboard(
        pacing?.leaderboard ?? [],
        searchQuery,
        activeSortKey,
        tableSortDir,
      ),
    [pacing?.leaderboard, searchQuery, activeSortKey, tableSortDir],
  );

  const { maxDemoDollars, maxUnits, maxSalesDollars } = useMemo(() => {
    let demoMax = 0;
    let unitsMax = 0;
    let salesMax = 0;
    for (const row of visibleLeaderboard) {
      const demo = Number(row.demoDollars ?? 0);
      if (Number.isFinite(demo) && demo > demoMax) demoMax = demo;
      if (typeof row.units === "number" && Number.isFinite(row.units) && row.units > unitsMax) {
        unitsMax = row.units;
      }
      const sales = Number(row.salesDollars ?? 0);
      if (Number.isFinite(sales) && sales > salesMax) salesMax = sales;
    }
    return {
      maxDemoDollars: demoMax,
      maxUnits: unitsMax,
      maxSalesDollars: salesMax,
    };
  }, [visibleLeaderboard]);

  const handleSortColumn = useCallback(
    (col: RoiSortColumn) => {
      if (activeSortKey === col) {
        setTableSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
      } else {
        setTableSortKey(col);
        setTableSortDir(
          col === "groupLabel" || col === "costPerNtbTrier" ? "asc" : "desc",
        );
      }
    },
    [activeSortKey],
  );

  const handleCopyRoiBrief = useCallback(async () => {
    if (!pacing) return;
    const text = formatRoiReallocationBrief({
      month: pacing.month || month,
      groupBy,
      targetAmount: pacing.targetAmount,
      spentAmount: pacing.spentAmount,
      committedAmount: pacing.committedAmount,
      projectedAmount: pacing.projectedAmount,
      expectedSpendToDate: pacing.expectedSpendToDate,
      elapsedDays: pacing.elapsedDays,
      daysInMonth: pacing.daysInMonth,
      ntbSharePct: pacing.ntbSharePct,
      costPerNtbTrier: pacing.costPerNtbTrier,
      rows: pacing.leaderboard,
      baseline: efficiencyBaseline,
      costsComplete,
    });
    try {
      await navigator.clipboard.writeText(text);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("ROI & Reallocation brief copied.", "success");
    } catch {
      showAlert("Could not copy brief to clipboard.", "warning");
    }
  }, [pacing, month, groupBy, efficiencyBaseline, costsComplete, showAlert]);

  if (!pacing) {
    return (
      <p style={META}>
        Budget pacing is available once you open a brand workspace.
      </p>
    );
  }

  const target = Number(pacing.targetAmount || 0);
  const projected = Number(pacing.projectedAmount || 0);
  const elapsedPct = Number(pacing.elapsedPct || 0);
  const spendPct = target > 0 ? Math.min(projected / target, 1.25) : 0;
  const scopedTargets = (pacing.targets ?? []).filter(
    (t) => t.scopeType !== "workspace",
  );

  const topRecruiter = pacing.leaderboard
    .filter((r) => (r.ntbSharePct ?? 0) > 0 && !isUnknownGroup(r.groupLabel))
    .sort(
      (a, b) =>
        (b.ntbSharePct ?? 0) - (a.ntbSharePct ?? 0) ||
        (b.ntbConsumers ?? 0) - (a.ntbConsumers ?? 0),
    )[0];

  const saveTarget = () => {
    setBanner(null);
    commitUpsert({
      variables: {
        targetAmount: amount || "0",
        month,
        scopeType: "workspace",
        scopeLabel: "Workspace",
        scopeKey: "",
        notes: "",
      },
      onCompleted: (res) => {
        if (res.upsertDemoBudgetTarget?.ok) {
          setBanner("Monthly target saved.");
          bump();
        } else {
          setBanner(res.upsertDemoBudgetTarget?.reason || "Could not save.");
        }
      },
      onError: () => setBanner("Could not save budget target."),
    });
  };

  return (
    <div className="space-y-6 w-full">
      {banner ? (
        <p
          className="text-xs font-medium rounded-lg px-3 py-2"
          style={{
            background: "var(--spark-ok-bg, #e6f4ea)",
            color: "var(--spark-ok-ink, #14532d)",
            border: "1px solid var(--spark-ok-border, #86efac)",
          }}
        >
          {banner}
        </p>
      ) : null}

      <section className="spark-card p-5 space-y-4" style={BORDER}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="spark-panel-title">Monthly pacing</h2>
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-md"
            style={statusStyle(pacing.paceStatus)}
          >
            {statusLabel(pacing.paceStatus)}
          </span>
        </div>
        <p className="text-sm" style={META}>
          {pacing.paceNote}
          {costsComplete && pacing.incompleteCostVisits > 0
            ? ` ${pacing.incompleteCostVisits} ${pacing.incompleteCostVisits === 1 ? "visit is" : "visits are"} still missing costs.`
            : ""}
        </p>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            ["Target", money(pacing.targetAmount)],
            [
              costsComplete ? "Spent" : "Spent so far, labor not included",
              money(pacing.spentAmount),
            ],
            ["Committed", money(pacing.committedAmount)],
            ["Projected", money(pacing.projectedAmount)],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs font-medium" style={META}>
                {label}
              </p>
              <p
                className="display text-2xl font-bold tab-num mt-1"
                style={{ color: "var(--spark-text)", letterSpacing: "-0.025em" }}
              >
                {value}
              </p>
            </div>
          ))}
        </div>

        <div
          className="relative h-2.5 rounded-md overflow-hidden"
          style={{ background: "var(--spark-surface-2, #e8e8e8)" }}
        >
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${Math.min(spendPct * 100, 100)}%`,
              background: "var(--spark-lime)",
            }}
            title={`Projected ${money(String(projected))}`}
          />
          <div
            className="absolute inset-y-0 w-0.5"
            style={{
              left: `${Math.min(elapsedPct * 100, 100)}%`,
              background: "var(--spark-text)",
            }}
            title={`Elapsed ${Math.round(elapsedPct * 100)}% of month`}
          />
        </div>
        <p className="text-xs tab-num" style={META}>
          Day {pacing.elapsedDays} of {pacing.daysInMonth} ·{" "}
          {pacing.visitCount.toLocaleString("en-US")}{" "}
          {pacing.visitCount === 1 ? "visit" : "visits"} counted
        </p>
        {!costsComplete ? (
          <p className="text-xs" style={META}>
            {isClient ? (
              "Cost rates appear once every visit has its demo fee."
            ) : (
              <>
                Cost rates are hidden:{" "}
                <Link
                  to="/demo-costs"
                  className="underline underline-offset-2"
                  style={{ color: "var(--spark-link)" }}
                >
                  {(pacing.laborMissingVisits ?? 0).toLocaleString("en-US")}{" "}
                  {pacing.laborMissingVisits === 1 ? "visit has" : "visits have"} no demo fee
                </Link>
                .
              </>
            )}
          </p>
        ) : null}

        {varianceReadout ? (
          <div
            data-testid="roi-eom-variance-strip"
            className="rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
            style={{
              background:
                varianceReadout.direction === "over"
                  ? "var(--spark-danger-bg, #fde8e8)"
                  : varianceReadout.direction === "under"
                    ? "var(--spark-warn-bg, #fff4e0)"
                    : "var(--spark-ok-bg, #e6f4ea)",
              border:
                varianceReadout.direction === "over"
                  ? "1px solid var(--spark-danger-border, #e8b4b4)"
                  : varianceReadout.direction === "under"
                    ? "1px solid var(--spark-warn-border, #e8c98a)"
                    : "1px solid var(--spark-ok-border, #86efac)",
            }}
          >
            <div className="min-w-0">
              <p
                className="text-xs font-semibold m-0"
                style={{
                  color:
                    varianceReadout.direction === "over"
                      ? "var(--spark-danger-ink, #7a1f1f)"
                      : varianceReadout.direction === "under"
                        ? "var(--spark-warn-ink, #6b3b00)"
                        : "var(--spark-ok-ink, #14532d)",
                }}
              >
                Projected month-end variance
              </p>
              <p
                className="text-sm font-bold tab-num m-0 mt-0.5"
                style={{ color: "var(--spark-text)" }}
              >
                {varianceReadout.headline}{" "}
                <span className="text-xs font-medium" style={META}>
                  ({varianceReadout.sublabel})
                </span>
              </p>
            </div>
            <p className="text-xs tab-num m-0" style={META}>
              {varianceReadout.paceNote}
            </p>
          </div>
        ) : null}

        {(pacing.ntbSharePct != null ||
          pacing.leaderboard.some((r) => r.ntbSharePct != null)) ? (
          <div
            className="rounded-xl p-3.5 space-y-2.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={META}>
                <span>New-to-Brand customer acquisition economics</span>
                <RoiMetricExplainer
                  id="ntb"
                  term={
                    costsComplete
                      ? "New-to-Brand (NTB) Triers & Cost / NTB"
                      : "New-to-Brand (NTB) Triers"
                  }
                  summary="First-time shoppers who reported they had not tried your brand before the demo. Measures net-new customer acquisition rather than discounting to existing buyers."
                  formula={
                    costsComplete
                      ? "Cost / NTB Trier = Demo spend ÷ New-to-Brand triers"
                      : undefined
                  }
                />
              </span>
              <span className="text-xs" style={META}>
                First-time triers recruited vs. existing brand buyers
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-flow-col sm:auto-cols-fr gap-3">
              <div>
                <p className="text-xs m-0" style={META}>
                  % New-to-Brand shoppers
                </p>
                <p
                  className="display text-xl font-bold tab-num m-0 mt-0.5"
                  style={{ color: "var(--spark-text)" }}
                >
                  {pacing.ntbSharePct != null
                    ? `${pacing.ntbSharePct.toFixed(1)}%`
                    : "—"}
                </p>
                {pacing.ntbConsumers > 0 ? (
                  <p className="text-xs tab-num m-0 mt-0.5" style={META}>
                    {pacing.ntbConsumers.toLocaleString("en-US")} brand-new triers
                  </p>
                ) : null}
              </div>
              {costsComplete ? (
                <div>
                  <p className="text-xs m-0" style={META}>
                    Cost / New-to-Brand trier
                  </p>
                  <p
                    className="display text-xl font-bold tab-num m-0 mt-0.5"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {money(pacing.costPerNtbTrier)}
                  </p>
                  <p className="text-xs m-0 mt-0.5" style={META}>
                    Demo spend per new customer acquired
                  </p>
                </div>
              ) : null}
              {topRecruiter ? (
                <div>
                  <p className="text-xs m-0" style={META}>
                    Top new-customer recruiter
                  </p>
                  <p
                    className="text-sm font-bold m-0 mt-1 truncate"
                    style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
                  >
                    {topRecruiter.groupLabel} · {topRecruiter.ntbSharePct!.toFixed(1)}% NTB
                  </p>
                  <p className="text-xs tab-num m-0 mt-0.5" style={META}>
                    {costsComplete && topRecruiter.costPerNtbTrier
                      ? `${money(topRecruiter.costPerNtbTrier)} / new trier`
                      : `${(topRecruiter.ntbConsumers ?? 0).toLocaleString("en-US")} first-time ${topRecruiter.ntbConsumers === 1 ? "shopper" : "shoppers"}`}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {pacing.canEditBudget ? (
          <div className="flex flex-wrap items-end gap-3 pt-2">
            <label className="text-xs font-medium">
              <span style={META}>Workspace monthly target</span>
              <input
                className="spark-input block mt-1 rounded-lg px-3 py-2 w-40 tab-num text-sm"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="5000.00"
              />
            </label>
            <button
              type="button"
              className="spark-btn-primary !px-4 !py-2 !text-xs"
              disabled={saving}
              onClick={saveTarget}
            >
              {saving ? "Saving…" : "Save target"}
            </button>
          </div>
        ) : null}
      </section>

      {(pacing.monthlyTrend?.length ?? 0) > 1 ? (
        <section className="spark-card p-5 space-y-2" style={BORDER}>
          <ChartBlock
            title="6-month demo spend & target trend"
            height={220}
            categoryHeader="Month"
            valueHeader="Spent ($)"
            secondaryHeader="Target ($)"
            tableRows={(pacing.monthlyTrend ?? []).map((pt) => ({
              label: pt.label,
              value: Math.round(Number(pt.spentAmount || 0)),
              secondary: pt.targetAmount ? money(pt.targetAmount) : "—",
            }))}
          >
            <Suspense fallback={null}>
              <LazyBarCanvas
                data={{
                  labels: (pacing.monthlyTrend ?? []).map((pt) => pt.label),
                  datasets: [
                    {
                      ...barSeries({
                        label: "Spent",
                        data: (pacing.monthlyTrend ?? []).map((pt) =>
                          Number(pt.spentAmount || 0),
                        ),
                        color: seriesColor(0),
                      }),
                      stack: "spend",
                      order: 2,
                    },
                    {
                      ...barSeries({
                        label: "Committed",
                        data: (pacing.monthlyTrend ?? []).map((pt) =>
                          Number(pt.committedAmount || 0),
                        ),
                        color: seriesColor(3),
                      }),
                      stack: "spend",
                      order: 2,
                    },
                    {
                      type: "line" as const,
                      label: "Target",
                      data: (pacing.monthlyTrend ?? []).map((pt) => {
                        const targetNum = Number(pt.targetAmount || 0);
                        return targetNum > 0 ? targetNum : null;
                      }),
                      stack: "target",
                      borderColor: seriesColor(1),
                      backgroundColor: seriesColor(1),
                      borderWidth: 2,
                      borderDash: [5, 4],
                      pointRadius: 3.5,
                      pointHoverRadius: 5,
                      pointBackgroundColor: chartSurface(),
                      pointBorderColor: seriesColor(1),
                      pointBorderWidth: 2,
                      fill: false,
                      tension: 0,
                      spanGaps: true,
                      order: 1,
                    } as unknown as ChartDataset<"bar", number[]>,
                  ],
                }}
                options={chartOptions<"bar">({
                  legend: true,
                  stacked: true,
                  format: (v) => `$${Math.round(v).toLocaleString("en-US")}`,
                })}
              />
            </Suspense>
          </ChartBlock>
          <p className="text-xs" style={META}>
            Rolling 6-month stacked actual spend + committed demos against monthly budget targets.
          </p>
        </section>
      ) : null}

      {(() => {
        const saveScopedCap = () => {
          const label = capScopeLabel.trim();
          if (!label || !capAmount.trim()) return;
          const key = label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
          setBanner(null);
          commitUpsert({
            variables: {
              targetAmount: capAmount.trim(),
              month,
              scopeType: capScopeType,
              scopeKey: key || label.toLowerCase(),
              scopeLabel: label,
              notes: capNotes.trim(),
            },
            onCompleted: (res) => {
              if (res.upsertDemoBudgetTarget?.ok) {
                setBanner(`Saved ${capScopeType} budget cap for ${label}.`);
                setCapScopeLabel("");
                setCapAmount("");
                setCapNotes("");
                bump();
              } else {
                setBanner(
                  res.upsertDemoBudgetTarget?.reason || "Could not save cap.",
                );
              }
            },
            onError: () => setBanner("Could not save scoped budget cap."),
          });
        };

        if (!pacing.canEditBudget && scopedTargets.length === 0) return null;
        return (
          <section className="spark-card p-5 space-y-4" style={BORDER}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="spark-panel-title">
                  Retailer &amp; Market Budget Caps
                </h2>
                <p className="text-xs mt-0.5" style={META}>
                  Set monthly demo spend caps per retailer chain or market so spend stays balanced across key accounts.
                </p>
              </div>
              <span className="text-xs tab-num" style={META}>
                {scopedTargets.length} active cap
                {scopedTargets.length === 1 ? "" : "s"}
              </span>
            </div>

            {pacing.canEditBudget ? (
              <div className="flex flex-wrap items-end gap-2.5 text-xs">
                <label className="space-y-1">
                  <span style={META}>Scope</span>
                  <select
                    value={capScopeType}
                    onChange={(e) =>
                      setCapScopeType(e.target.value as "retailer" | "market")
                    }
                    className="spark-input block rounded-lg px-3 py-2 text-xs"
                  >
                    <option value="retailer">Retailer</option>
                    <option value="market">Market</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={META}>
                    {capScopeType === "retailer" ? "Retailer name" : "Market name"}
                  </span>
                  <input
                    value={capScopeLabel}
                    onChange={(e) => setCapScopeLabel(e.target.value)}
                    placeholder={
                      capScopeType === "retailer"
                        ? "Whole Foods Market"
                        : "Austin, TX"
                    }
                    className="spark-input block rounded-lg px-3 py-2 w-48 text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span style={META}>Monthly cap ($)</span>
                  <input
                    value={capAmount}
                    onChange={(e) => setCapAmount(e.target.value)}
                    placeholder="2500.00"
                    className="spark-input block rounded-lg px-3 py-2 w-32 text-xs tab-num"
                  />
                </label>
                <label className="space-y-1 flex-1 min-w-[160px]">
                  <span style={META}>Note (optional)</span>
                  <input
                    value={capNotes}
                    onChange={(e) => setCapNotes(e.target.value)}
                    placeholder="Q4 promo push"
                    className="spark-input block w-full rounded-lg px-3 py-2 text-xs"
                  />
                </label>
                <button
                  type="button"
                  disabled={saving || !capScopeLabel.trim() || !capAmount.trim()}
                  onClick={saveScopedCap}
                  className="spark-btn-primary !px-4 !py-2 !text-xs"
                >
                  Add cap
                </button>
              </div>
            ) : null}

            {scopedTargets.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {scopedTargets.map((t) => {
                  const lbMatch = pacing.leaderboard.find(
                    (row) =>
                      row.groupLabel.toLowerCase() ===
                        t.scopeLabel.toLowerCase() ||
                      row.groupKey.toLowerCase() === t.scopeKey.toLowerCase(),
                  );
                  const spent = Number(lbMatch?.demoDollars || 0);
                  const capNum = Number(t.targetAmount || 0);
                  const pct = capNum > 0 ? Math.round((spent / capNum) * 100) : 0;
                  return (
                    <div
                      key={t.uuid}
                      className="rounded-xl p-3.5 space-y-2 text-xs"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium capitalize"
                            style={{
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-meta)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            {t.scopeType}
                          </span>
                          <p className="font-bold text-sm mt-1">{t.scopeLabel}</p>
                        </div>
                        {pacing.canEditBudget ? (
                          <button
                            type="button"
                            disabled={deletingTarget}
                            onClick={() => {
                              commitDeleteTarget({
                                variables: { uuid: t.uuid },
                                onCompleted: () => {
                                  setBanner(`Removed cap for ${t.scopeLabel}.`);
                                  bump();
                                },
                              });
                            }}
                            className="spark-btn-ghost !px-2 !py-0.5 !text-xs font-semibold"
                          >
                            Remove
                          </button>
                        ) : null}
                      </div>
                      <div className="flex items-baseline justify-between tab-num">
                        <span className="font-bold">
                          {money(t.targetAmount)} cap
                        </span>
                        {lbMatch ? (
                          <span
                            style={{
                              color:
                                pct > 100
                                  ? "var(--spark-warn-ink)"
                                  : "var(--spark-text-meta)",
                            }}
                          >
                            {money(String(spent))} spent ({pct}%)
                          </span>
                        ) : (
                          <span style={META}>No spend logged yet</span>
                        )}
                      </div>
                      <div
                        className="h-1.5 rounded-full overflow-hidden"
                        style={{ background: "var(--spark-border)" }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, pct)}%`,
                            background:
                              pct > 100
                                ? "var(--spark-orange)"
                                : "var(--spark-lime)",
                          }}
                        />
                      </div>
                      {t.notes ? <p style={META}>{t.notes}</p> : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })()}

      <section className="spark-card p-5 space-y-4" style={BORDER}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
            <h2 className="spark-panel-title inline-flex items-center gap-1.5">
              <span>ROI leaderboard</span>
              <RoiMetricExplainer
                id="ntb-leaderboard"
                term={costsComplete ? "NTB % & Cost / NTB" : "NTB %"}
                summary={
                  costsComplete
                    ? "NTB % is first-time shoppers out of everyone sampled, on recaps that asked. Cost / NTB divides demo spend by those first-time shoppers. Both are shown by retailer and market, not by SKU: a recap asks once per demo, not once per product."
                    : "NTB % is first-time shoppers out of everyone sampled, on recaps that asked. It is shown by retailer and market, not by SKU: a recap asks once per demo, not once per product."
                }
                formula={
                  costsComplete ? "Cost / NTB = Demo $ ÷ New-to-Brand triers" : undefined
                }
              />
            </h2>
            {efficiencyBaseline.baselineAvg > 0 ? (
              <span className="text-xs tab-num" style={META}>
                Workspace avg:{" "}
                {efficiencyBaseline.activeBasis === "revenue_per_dollar"
                  ? `$${efficiencyBaseline.revenuePerDollarAvg.toFixed(2)} rev/$`
                  : `${efficiencyBaseline.unitsPerDollarAvg.toFixed(2)} units/$`}
              </span>
            ) : null}
          </div>
          {pacing.leaderboard.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <Search
                  size={13}
                  strokeWidth={1.75}
                  className="pointer-events-none absolute left-2.5"
                  style={META}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Filter ${groupBy === "market" ? "markets" : groupBy === "sku" ? "SKUs" : "retailers"}…`}
                  aria-label="Filter ROI leaderboard"
                  className="spark-input rounded-lg pl-8 pr-7 py-1.5 text-xs w-44 sm:w-52 outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear ROI filter"
                    className="absolute right-2 inline-flex items-center justify-center cursor-pointer bg-transparent border-0 p-0"
                    style={META}
                  >
                    <X size={13} strokeWidth={1.75} />
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                data-testid="roi-copy-reallocation-brief-btn"
                onClick={() => void handleCopyRoiBrief()}
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {briefCopied ? (
                  <>
                    <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copied brief</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copy ROI &amp; reallocation brief</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadPacingCsv(
                    `roi-leaderboard-${month}-${groupBy}.csv`,
                    [
                      "Group",
                      ...(costsComplete ? ["Efficiency vs Avg"] : []),
                      "Visits",
                      costsComplete
                        ? "Demo Spend ($)"
                        : "Demo Spend, labor not included ($)",
                      "Units Sold",
                      "Sales ($)",
                      ...(costsComplete ? ["Units / $", "Revenue / $"] : []),
                      "NTB Share (%)",
                      ...(costsComplete ? ["Cost / NTB Trier ($)", "Note"] : []),
                    ],
                    visibleLeaderboard.map((row) => {
                      const eff = computeRowEfficiencyIndex(
                        row,
                        efficiencyBaseline,
                      );
                      return [
                        formatRoiGroupDisplayLabel(row.groupLabel),
                        ...(costsComplete ? [eff.badgeLabel ?? ""] : []),
                        row.visitCount,
                        row.demoDollars,
                        row.units,
                        row.salesDollars,
                        ...(costsComplete
                          ? [row.unitsPerDollar, row.revenuePerDollar]
                          : []),
                        row.ntbSharePct,
                        ...(costsComplete ? [row.costPerNtbTrier, row.note] : []),
                      ];
                    }),
                  )
                }
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          ) : null}
        </div>
        {pacing.leaderboard.length === 0 ? (
          <p className="text-sm py-4" style={META}>
            No visits in this month yet.
          </p>
        ) : (
          <>
          {/* Mobile stacked ROI efficiency cards */}
          <div
            data-testid="roi-pacing-mobile-cards"
            className="md:hidden space-y-3"
          >
            {visibleLeaderboard.length === 0 ? (
              <div className="py-6 text-center text-xs" style={META}>
                No rows match “{searchQuery.trim()}”.{" "}
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  Clear filter
                </button>
              </div>
            ) : (
              visibleLeaderboard.map((row) => {
                const displayGroup = formatRoiGroupDisplayLabel(row.groupLabel);
                const eff = computeRowEfficiencyIndex(row, efficiencyBaseline);
                const rowNote = costsComplete ? row.note : null;
                const isLowSample = row.visitCount > 0 && row.visitCount < 3;
                const isNamedGroup =
                  !isUnknownGroup(row.groupLabel) &&
                  displayGroup.trim().length > 0;
                const isTopEfficiency =
                  !isLowSample && eff.ratio != null && eff.ratio >= 1.0;
                const rowCapTarget = scopedTargets.find(
                  (t) =>
                    t.scopeLabel.toLowerCase() ===
                      row.groupLabel.toLowerCase() ||
                    t.scopeKey.toLowerCase() === row.groupKey.toLowerCase(),
                );
                const capSpent = Number(row.demoDollars || 0);
                const capLimit = Number(rowCapTarget?.targetAmount || 0);
                const capPct =
                  capLimit > 0 ? Math.round((capSpent / capLimit) * 100) : 0;
                const targetStatusText = rowCapTarget
                  ? capPct > 100
                    ? `Over cap · ${capPct}%`
                    : `On cap · ${capPct}%`
                  : statusLabel(pacing.paceStatus);
                const targetStatusTone = rowCapTarget
                  ? capPct > 100
                    ? "over_booked"
                    : "on_track"
                  : pacing.paceStatus;
                return (
                  <article
                    key={row.groupKey}
                    className="rounded-xl p-3.5 space-y-2.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border:
                        "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate m-0">
                          {displayGroup}
                        </p>
                        <p className="text-xs tab-num m-0 mt-0.5" style={META}>
                          {row.visitCount} visit{row.visitCount === 1 ? "" : "s"}
                          {row.units != null
                            ? ` · ${row.units.toLocaleString("en-US")} units`
                            : ""}
                          {row.salesDollars
                            ? ` · ${money(row.salesDollars)} sales`
                            : ""}
                        </p>
                      </div>
                      <span
                        className="shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap tab-num"
                        style={statusStyle(targetStatusTone)}
                      >
                        {targetStatusText}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {eff.badgeLabel ? (
                        <span
                          data-efficiency-badge="true"
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tab-num whitespace-nowrap"
                          style={
                            !isLowSample && eff.tone === "positive"
                              ? {
                                  background: "var(--spark-ok-bg)",
                                  color: "var(--spark-ok-ink)",
                                  border: "1px solid var(--spark-ok-border)",
                                }
                              : eff.tone === "below"
                                ? {
                                    background: "var(--spark-warn-bg)",
                                    color: "var(--spark-warn-ink)",
                                    border: "1px solid var(--spark-warn-border)",
                                  }
                                : {
                                    background: "var(--spark-surface)",
                                    color: "var(--spark-text-secondary)",
                                    border: "1px solid var(--spark-border)",
                                  }
                          }
                        >
                          {eff.badgeLabel}
                        </span>
                      ) : null}
                      {isLowSample ? (
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium tab-num whitespace-nowrap"
                          style={{
                            background: "var(--spark-surface)",
                            color: "var(--spark-text-meta)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title="Low sample size (fewer than 3 visits)"
                        >
                          Low sample · n={row.visitCount}
                        </span>
                      ) : null}
                    </div>

                    <div className={`grid gap-2 text-xs ${costsComplete ? "grid-cols-3" : "grid-cols-1"}`}>
                      <div
                        className="rounded-lg px-2.5 py-1.5"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <span className="block text-xs" style={META}>
                          Spend
                        </span>
                        <span className="block font-semibold tab-num mt-0.5">
                          {money(row.demoDollars)}
                        </span>
                      </div>
                      {costsComplete ? (
                        <>
                          <div
                            className="rounded-lg px-2.5 py-1.5"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <span className="block text-xs" style={META}>
                              Units / $
                            </span>
                            <span className="block font-semibold tab-num mt-0.5">
                              {rate(row.unitsPerDollar)}
                            </span>
                          </div>
                          <div
                            className="rounded-lg px-2.5 py-1.5"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <span className="block text-xs" style={META}>
                              Rev / $
                            </span>
                            <span className="block font-semibold tab-num mt-0.5">
                              {rate(row.revenuePerDollar)}
                            </span>
                          </div>
                        </>
                      ) : null}
                    </div>

                    {eff.barPct > 0 ? (
                      <div
                        className="h-1.5 rounded-sm overflow-hidden"
                        style={{
                          background: "rgba(var(--spark-ink-rgb),0.07)",
                        }}
                        title={`Efficiency index: ${eff.badgeLabel ?? ""}`}
                      >
                        <div
                          className="h-full rounded-sm"
                          style={{
                            width: `${eff.barPct}%`,
                            background:
                              eff.tone === "below"
                                ? "var(--spark-orange, #d97706)"
                                : isLowSample
                                  ? "var(--spark-text-meta)"
                                  : "var(--spark-lime)",
                          }}
                        />
                      </div>
                    ) : null}

                    {(row.ntbSharePct != null ||
                      rowNote ||
                      (isNamedGroup &&
                        (groupBy === "retailer" ||
                          groupBy === "sku" ||
                          groupBy === "market") &&
                        (isTopEfficiency || eff.ratio == null))) ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                        <span className="tab-num" style={META}>
                          {row.ntbSharePct != null
                            ? `NTB ${row.ntbSharePct.toFixed(1)}%${costsComplete ? ` · ${money(row.costPerNtbTrier)} / NTB` : ""}`
                            : rowNote || ""}
                        </span>
                        {isNamedGroup &&
                        (groupBy === "retailer" ||
                          groupBy === "sku" ||
                          groupBy === "market") &&
                        (isTopEfficiency || eff.ratio == null) ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (groupBy === "retailer") {
                                const bannerName =
                                  extractRetailerBannerName(row.groupLabel) ||
                                  row.groupLabel;
                                useBuyerPackStore.getState().openBuyerPack({
                                  retailer: bannerName,
                                  startDate: pacing.month,
                                  endDate: pacing.monthEnd,
                                  autoGenerate: true,
                                });
                              } else if (groupBy === "sku") {
                                useBuyerPackStore.getState().openBuyerPack({
                                  skuFocus: [row.groupLabel],
                                  startDate: pacing.month,
                                  endDate: pacing.monthEnd,
                                });
                              } else {
                                useBuyerPackStore.getState().openBuyerPack({
                                  market: row.groupLabel,
                                  startDate: pacing.month,
                                  endDate: pacing.monthEnd,
                                });
                              }
                            }}
                            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Presentation size={12} strokeWidth={1.75} aria-hidden="true" />
                            <span>Build Buyer Deck</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </div>

          <div className="hidden md:block max-h-[68vh] overflow-auto rounded-lg border border-[var(--spark-border)]">
            <table className="w-full text-sm">
              <thead
                className="sticky top-0 z-[2] bg-[var(--spark-surface)]"
                style={{ borderBottom: "1px solid var(--spark-border)" }}
              >
                <tr style={META}>
                  {(
                    [
                      {
                        key: "groupLabel",
                        label:
                          groupBy === "market"
                            ? "Market"
                            : groupBy === "sku"
                              ? "SKU"
                              : "Retailer",
                        align: "left",
                      },
                      { key: "visitCount", label: "Visits", align: "right" },
                      { key: "demoDollars", label: "Demo $", align: "right" },
                      { key: "units", label: "Units", align: "right" },
                      { key: "salesDollars", label: "Sales $", align: "right" },
                      { key: "unitsPerDollar", label: "Units/$", align: "right" },
                      { key: "revenuePerDollar", label: "Rev/$", align: "right" },
                      { key: "ntbSharePct", label: "NTB %", align: "right" },
                      {
                        key: "costPerNtbTrier",
                        label: "Cost / NTB",
                        align: "right",
                      },
                    ] as const
                  )
                    .filter((col) => costsComplete || !COST_RATE_COLUMNS.has(col.key))
                    .map((col) => {
                    const active = activeSortKey === col.key;
                    const isFirstCol = col.key === "groupLabel";
                    return (
                      <th
                        key={col.key}
                        aria-sort={
                          active
                            ? tableSortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                        className={`${
                          col.align === "right"
                            ? "text-right pl-2 pr-2"
                            : "text-left pl-3 pr-3"
                        } font-medium py-2 whitespace-nowrap ${
                          isFirstCol
                            ? "sticky left-0 z-[3] bg-[var(--spark-surface)]"
                            : ""
                        }`.trim()}
                      >
                        <button
                          type="button"
                          onClick={() => handleSortColumn(col.key)}
                          className={`inline-flex items-center gap-1 cursor-pointer hover:underline bg-transparent border-0 p-0 text-xs font-semibold ${
                            col.align === "right" ? "flex-row-reverse" : ""
                          }`}
                          style={{
                            color: active
                              ? "var(--spark-text)"
                              : "var(--spark-text-meta)",
                          }}
                        >
                          <span>{col.label}</span>
                          <ArrowDownUp size={12} strokeWidth={1.75} aria-hidden />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleLeaderboard.length === 0 ? (
                  <tr>
                    <td
                      colSpan={costsComplete ? 9 : 6}
                      className="py-6 text-center text-xs"
                      style={META}
                    >
                      No rows match “{searchQuery.trim()}”.{" "}
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        Clear filter
                      </button>
                    </td>
                  </tr>
                ) : (
                  visibleLeaderboard.map((row) => {
                    const displayGroup = formatRoiGroupDisplayLabel(
                      row.groupLabel,
                    );
                    const eff = computeRowEfficiencyIndex(
                      row,
                      efficiencyBaseline,
                    );
                    const isLowSample =
                      row.visitCount > 0 && row.visitCount < 3;
                    const isNamedGroup =
                      !isUnknownGroup(row.groupLabel) &&
                      displayGroup.trim().length > 0;
                    const isTopEfficiency =
                      !isLowSample && eff.ratio != null && eff.ratio >= 1.0;
                    const demoBarPct = computeMicroBarPct(
                      Number(row.demoDollars ?? 0),
                      maxDemoDollars,
                    );
                    const unitsBarPct = computeMicroBarPct(
                      row.units,
                      maxUnits,
                    );
                    const salesBarPct = computeMicroBarPct(
                      Number(row.salesDollars ?? 0),
                      maxSalesDollars,
                    );
                    return (
                      <tr
                        key={row.groupKey}
                        className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                        style={{ borderTop: "1px solid var(--spark-border)" }}
                      >
                        <td className="py-2.5 pl-3 pr-4 sticky left-0 z-[1] bg-[var(--spark-surface)]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="font-medium"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {displayGroup}
                            </span>
                            {eff.badgeLabel ? (
                              <span
                                data-efficiency-badge="true"
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tab-num whitespace-nowrap"
                                style={
                                  !isLowSample && eff.tone === "positive"
                                    ? {
                                        background: "var(--spark-ok-bg)",
                                        color: "var(--spark-ok-ink)",
                                        border: "1px solid var(--spark-ok-border)",
                                      }
                                    : eff.tone === "below"
                                      ? {
                                          background: "var(--spark-warn-bg)",
                                          color: "var(--spark-warn-ink)",
                                          border: "1px solid var(--spark-warn-border)",
                                        }
                                      : {
                                          background: "var(--spark-surface-2)",
                                          color: "var(--spark-text-secondary)",
                                          border: "1px solid var(--spark-border)",
                                        }
                                }
                              >
                                {eff.badgeLabel}
                              </span>
                            ) : null}
                            {isLowSample ? (
                              <span
                                data-testid="roi-low-sample-badge"
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium tab-num whitespace-nowrap"
                                style={{
                                  background: "var(--spark-surface-2)",
                                  color: "var(--spark-text-meta)",
                                  border: "1px solid var(--spark-border)",
                                }}
                                title="Low sample size (fewer than 3 visits)"
                              >
                                Low sample · n={row.visitCount}
                              </span>
                            ) : null}
                            {isNamedGroup &&
                            (groupBy === "retailer" ||
                              groupBy === "sku" ||
                              groupBy === "market") &&
                            (isTopEfficiency || eff.ratio == null) ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (groupBy === "retailer") {
                                    const bannerName =
                                      extractRetailerBannerName(
                                        row.groupLabel,
                                      ) || row.groupLabel;
                                    useBuyerPackStore.getState().openBuyerPack({
                                      retailer: bannerName,
                                      startDate: pacing.month,
                                      endDate: pacing.monthEnd,
                                      autoGenerate: true,
                                    });
                                  } else if (groupBy === "sku") {
                                    useBuyerPackStore.getState().openBuyerPack({
                                      skuFocus: [row.groupLabel],
                                      startDate: pacing.month,
                                      endDate: pacing.monthEnd,
                                    });
                                  } else {
                                    useBuyerPackStore.getState().openBuyerPack({
                                      market: row.groupLabel,
                                      startDate: pacing.month,
                                      endDate: pacing.monthEnd,
                                    });
                                  }
                                }}
                                className="spark-btn-ghost !py-0.5 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                title={`Build Buyer Deck for ${displayGroup}`}
                              >
                                <Presentation size={12} strokeWidth={1.75} aria-hidden="true" />
                                <span>Build Buyer Deck</span>
                              </button>
                            ) : null}
                          </div>
                          {eff.barPct > 0 ? (
                            <div
                              className="mt-1.5 h-1.5 rounded-sm overflow-hidden max-w-[160px]"
                              style={{
                                background: "rgba(var(--spark-ink-rgb),0.07)",
                              }}
                              title={`Efficiency index: ${eff.badgeLabel ?? ""}`}
                            >
                              <div
                                className="h-full rounded-sm"
                                style={{
                                  width: `${eff.barPct}%`,
                                  background:
                                    eff.tone === "below"
                                      ? "var(--spark-orange, #d97706)"
                                      : isLowSample
                                        ? "var(--spark-text-meta)"
                                        : "var(--spark-lime)",
                                }}
                              />
                            </div>
                          ) : null}
                          {costsComplete && row.note ? (
                            <div className="text-xs mt-1" style={META}>
                              {row.note}
                            </div>
                          ) : null}
                        </td>
                        <td className="text-right tab-num py-2 px-2">
                          {row.visitCount}
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums tab-num py-2 px-2">
                          <div>{money(row.demoDollars)}</div>
                          <TableHairlineMeter
                            pct={demoBarPct}
                            name="demo-dollars"
                            align="right"
                          />
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums tab-num py-2 px-2">
                          <div>{row.units ?? "—"}</div>
                          <TableHairlineMeter
                            pct={unitsBarPct}
                            name="units"
                            align="right"
                          />
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums tab-num py-2 px-2">
                          <div>{money(row.salesDollars)}</div>
                          <TableHairlineMeter
                            pct={salesBarPct}
                            name="sales-dollars"
                            align="right"
                          />
                        </td>
                        {costsComplete ? (
                          <>
                            <td className="text-right tab-num py-2 px-2 font-medium">
                              {rate(row.unitsPerDollar)}
                            </td>
                            <td className="text-right tab-num py-2 px-2 font-medium">
                              {rate(row.revenuePerDollar)}
                            </td>
                          </>
                        ) : null}
                        <td className="text-right tab-num py-2 px-2">
                          {row.ntbSharePct != null
                            ? `${row.ntbSharePct.toFixed(1)}%`
                            : "—"}
                        </td>
                        {costsComplete ? (
                          <td className="text-right tab-num py-2 pl-2 pr-3">
                            {money(row.costPerNtbTrier)}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
};

const VALID_ROI_GROUPS = new Set(["retailer", "market", "sku"]);
const VALID_ROI_SORTS = new Set([
  "units_per_dollar",
  "revenue_per_dollar",
  "sales_per_dollar",
  "cost_per_sample",
  "spend",
]);

function withForwardedPeriodQuery(
  tabs: readonly HubTabItem[],
  currentPath: string,
  searchParams: URLSearchParams,
): HubTabItem[] {
  const qs = new URLSearchParams();
  const range = searchParams.get("range") ?? "";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  if (range && range !== "all") qs.set("range", range);
  if (range === "custom") {
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
  }
  const suffix = qs.toString();
  if (!suffix) return [...tabs];
  return tabs.map((tab) => {
    const paths = tab.matchPaths ?? [tab.to];
    if (paths.includes(currentPath)) return tab;
    const sep = tab.to.includes("?") ? "&" : "?";
    return { ...tab, to: `${tab.to}${sep}${suffix}` };
  });
}

export const RoiPacingPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const defaultMonth = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }, []);
  const [month, setMonth] = useState(() => {
    const raw = searchParams.get("month") ?? "";
    return /^\d{4}-\d{2}$/.test(raw) ? raw : defaultMonth;
  });
  const [groupBy, setGroupBy] = useState(() => {
    const raw = searchParams.get("groupBy") ?? "";
    return VALID_ROI_GROUPS.has(raw) ? raw : "retailer";
  });
  const [sortBy, setSortBy] = useState(() => {
    const raw = searchParams.get("sortBy") ?? "";
    return VALID_ROI_SORTS.has(raw) ? raw : "units_per_dollar";
  });
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [costsComplete, setCostsComplete] = useState(true);
  const [fetchKey, setFetchKey] = useState(0);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (k: string, v: string) => {
      if (v) next.set(k, v);
      else next.delete(k);
    };
    setOrDelete("month", month === defaultMonth ? "" : month);
    setOrDelete("groupBy", groupBy === "retailer" ? "" : groupBy);
    setOrDelete("sortBy", sortBy === "units_per_dollar" ? "" : sortBy);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [month, defaultMonth, groupBy, sortBy, searchParams, setSearchParams]);

  const handleResetToNational = useCallback(() => {
    startTransition(() => setMode("national"));
  }, [setMode]);

  const hubTabs = useMemo(
    () => withForwardedPeriodQuery(REPORTS_HUB_TABS, "/roi-pacing", searchParams),
    [searchParams],
  );

  return (
    <div className="space-y-5 w-full spark-scale">
      <div className="flex flex-wrap items-center gap-2">
        <SparkHubTabs tabs={hubTabs} ariaLabel="Analytics views" />
      </div>
      <SparkPageHeader
        title="Budget pacing & ROI leaderboard"
        support={
          costsComplete
            ? "Spent and committed demo dollars against your monthly target, plus retailers, markets, or SKUs ranked by units or register sales per demo dollar."
            : "Spent and committed demo dollars against your monthly target, plus results by retailer, market, or SKU."
        }
        action={
          <button
            type="button"
            data-testid="toggle-saved-views-btn"
            aria-expanded={savedViewsOpen}
            onClick={() => setSavedViewsOpen((prev) => !prev)}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-semibold whitespace-nowrap"
            style={
              savedViewsOpen
                ? {
                    background: "var(--spark-selected-bg)",
                    color: "var(--spark-selected-ink)",
                    borderColor: "transparent",
                  }
                : undefined
            }
          >
            <Bookmark size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Saved views</span>
          </button>
        }
      />
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={handleResetToNational}
      />
      {savedViewsOpen && (
        <div className="mb-4">
          <SavedViewsDigestBar
            surface="roi_pacing"
            defaultPlaceholder="Monthly Budget Pacing · By Retailer"
            currentFilters={{
              month,
              groupBy,
              sortBy,
              ...(scope.active && scope.states.length > 0
                ? { states: scope.states.join(",") }
                : {}),
              ...(scope.active && scope.chains.length > 0
                ? { chains: scope.chains.join(",") }
                : {}),
            }}
            onApply={(f) => {
              startTransition(() => {
                if (f.month) setMonth(f.month);
                if (f.groupBy) setGroupBy(f.groupBy);
                if (f.sortBy) setSortBy(f.sortBy);
                if (f.states !== undefined || f.chains !== undefined) {
                  const nextStates = (f.states ?? "")
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const nextChains = (f.chains ?? "")
                    .split(",")
                    .map((c) => c.trim())
                    .filter(Boolean);
                  useTerritoryStore.getState().setTerritory({
                    states: nextStates,
                    chains: nextChains,
                    mode:
                      nextStates.length > 0 || nextChains.length > 0
                        ? "territory"
                        : "national",
                  });
                }
              });
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-medium">
          <span style={META}>Month</span>
          <input
            type="month"
            className="spark-input rounded-lg px-3 py-1.5 text-xs tab-num"
            value={monthInputValue(month)}
            onChange={(e) => {
              const v = e.target.value;
              startTransition(() => setMonth(v));
            }}
          />
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <LeafTabs
            size="sm"
            ariaLabel="Group leaderboard by"
            value={
              (VALID_ROI_GROUPS.has(groupBy) ? groupBy : "retailer") as
                | "retailer"
                | "market"
                | "sku"
            }
            onChange={(next) => startTransition(() => setGroupBy(next))}
            options={GROUP_OPTIONS}
          />

          {costsComplete ? (
            <LeafTabs
              size="sm"
              ariaLabel="Sort leaderboard by"
              value={
                sortBy === "revenue_per_dollar"
                  ? "revenue_per_dollar"
                  : "units_per_dollar"
              }
              onChange={(next) => startTransition(() => setSortBy(next))}
              options={SORT_OPTIONS}
            />
          ) : null}
        </div>
      </div>
      {isPending ? <div className="spark-transition-hairline" aria-hidden="true" /> : null}
      <div className={isPending ? "spark-pending-dim" : undefined}>
        <ErrorBoundary key={tenantId ?? "none"}>
          <Suspense fallback={<PanelSkeleton label="Loading pacing" />}>
            <PacingBody
              key={tenantId ?? "none"}
              scope={scope}
              month={month}
              groupBy={groupBy}
              sortBy={sortBy}
              fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
              bump={() => startTransition(() => setFetchKey((k) => k + 1))}
              onCostsComplete={setCostsComplete}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
};

export default RoiPacingPage;

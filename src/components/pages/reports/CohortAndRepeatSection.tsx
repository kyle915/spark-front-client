import React, { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowDownUp,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarPlus,
  Check,
  Copy,
  Download,
  Layers,
  Presentation,
  Repeat,
  Search,
  X,
} from "lucide-react";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { ScrollTable } from "@/shared/ScrollTable";
import { buildRebookOneVisitWinnersUrl } from "./repeatWinnersUrl";
import { computeMicroBarPct } from "./tableMagnitudeMath";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  buildRepeatCurveCsv,
  computeCohortBenchmarkSummary,
  escapeCsvFormulaCell,
  cohortNoun,
  formatCohortAndCadenceBrief,
  normalizeCrossFilterStateCode,
  sortAndFilterCohortRows,
  type CohortRowLike,
  type CohortSortDir,
  type CohortSortKey,
} from "./cohortAndRepeatHelpers";

const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));
import {
  TenantCohortMatrixQuery,
  TenantRepeatVisitCurveQuery,
} from "@/api/queries/CohortAnalyticsQueries";
import type { CohortAnalyticsQueriesCohortMatrixQuery as CohortQueryType } from "@api/queries/__generated__/CohortAnalyticsQueriesCohortMatrixQuery.graphql";
import type { CohortAnalyticsQueriesRepeatVisitCurveQuery as RepeatQueryType } from "@api/queries/__generated__/CohortAnalyticsQueriesRepeatVisitCurveQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import ChartBlock from "@/components/charts/ChartBlock";
import {
  RankedBarList,
  RankedBarModeToggle,
} from "@/components/charts/RankedBarList";
import type { RankedDisplayMode } from "@/components/charts/rankedBarListMath";
import {
  barSeries,
  chartOptions,
  peakIndex,
  percentLabel,
  valueLabels,
} from "@/lib/sparkChart";
import { CanEdit } from "@/shared/ViewOnly";
import { useAppearance } from "@/theme/appearance";
import ErrorBoundary from "@/components/ErrorBoundary";

type CohortOptionalKey =
  | "conversionPct"
  | "avgUnitsPerDemo"
  | "osaRatePct"
  | "avgShelfPrice"
  | "posLiftPct"
  | "costPerUnit";

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const allLabels = valueLabels("all");

export interface CohortHeadToHeadMetricRow {
  key: string;
  label: string;
  formattedA: string;
  formattedB: string;
  deltaLabel: string | null;
  winner: "A" | "B" | "tie" | null;
  higherIsBetter: boolean | null;
}

export interface CohortHeadToHeadComparison {
  metrics: CohortHeadToHeadMetricRow[];
  winsA: number;
  winsB: number;
  leader: "A" | "B";
  leaderRow: CohortRowLike;
}

function roundTo1(n: number): number {
  return Math.round(n * 10) / 10;
}

function deriveAvgSampledPerDemo(row: CohortRowLike): number | null {
  if (
    typeof row.avgConsumersPerDemo === "number" &&
    Number.isFinite(row.avgConsumersPerDemo)
  ) {
    return roundTo1(row.avgConsumersPerDemo);
  }
  if (row.visits > 0 && row.consumers > 0) {
    return roundTo1(row.consumers / row.visits);
  }
  return null;
}

function deriveAvgUnitsPerDemo(row: CohortRowLike): number | null {
  if (
    typeof row.avgUnitsPerDemo === "number" &&
    Number.isFinite(row.avgUnitsPerDemo)
  ) {
    return roundTo1(row.avgUnitsPerDemo);
  }
  if (row.visits > 0 && row.unitsSold > 0) {
    return roundTo1(row.unitsSold / row.visits);
  }
  return null;
}

function deriveRepeatDemoSharePct(row: CohortRowLike): number | null {
  if (
    typeof row.visits !== "number" ||
    !Number.isFinite(row.visits) ||
    row.visits <= 0 ||
    typeof row.uniqueStores !== "number" ||
    !Number.isFinite(row.uniqueStores)
  ) {
    return null;
  }
  const repeatDemos = Math.max(0, row.visits - row.uniqueStores);
  return roundTo1((repeatDemos / row.visits) * 100);
}

// eslint-disable-next-line react-refresh/only-export-components
export function computeCohortHeadToHead(
  rowA: CohortRowLike,
  rowB: CohortRowLike,
): CohortHeadToHeadComparison {
  const specs: Array<{
    key: string;
    label: string;
    valA: number | null | undefined;
    valB: number | null | undefined;
    formatVal: (v: number) => string;
    formatDelta: (signedDiff: number) => string;
    higherIsBetter: boolean | null;
    optional?: boolean;
  }> = [
    {
      key: "visits",
      label: "Demos",
      valA: rowA.visits,
      valB: rowB.visits,
      formatVal: (v) => v.toLocaleString("en-US"),
      formatDelta: (d) =>
        `${d > 0 ? "+" : ""}${Math.round(d).toLocaleString("en-US")} ${Math.abs(Math.round(d)) === 1 ? "demo" : "demos"}`,
      higherIsBetter: true,
    },
    {
      key: "avgSampled",
      label: "Avg Sampled",
      valA: deriveAvgSampledPerDemo(rowA),
      valB: deriveAvgSampledPerDemo(rowB),
      formatVal: (v) => v.toFixed(1),
      formatDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)}/demo`,
      higherIsBetter: true,
    },
    {
      key: "avgUnitsPerDemo",
      label: "Avg Units / Demo",
      valA: deriveAvgUnitsPerDemo(rowA),
      valB: deriveAvgUnitsPerDemo(rowB),
      formatVal: (v) => v.toFixed(1),
      formatDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} units/demo`,
      higherIsBetter: true,
    },
    {
      key: "conversionPct",
      label: "Conversion %",
      valA: rowA.conversionPct,
      valB: rowB.conversionPct,
      formatVal: (v) => `${v.toFixed(1).replace(/\.0$/, "")}%`,
      formatDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} pts`,
      higherIsBetter: true,
    },
    {
      key: "repeatDemoShare",
      label: "Repeat Demo Share",
      valA: deriveRepeatDemoSharePct(rowA),
      valB: deriveRepeatDemoSharePct(rowB),
      formatVal: (v) => `${v.toFixed(1).replace(/\.0$/, "")}%`,
      formatDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} pts`,
      higherIsBetter: true,
    },
    {
      key: "osaRatePct",
      label: "On shelf",
      valA: rowA.osaRatePct,
      valB: rowB.osaRatePct,
      formatVal: (v) => `${v.toFixed(1).replace(/\.0$/, "")}%`,
      formatDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} pts`,
      higherIsBetter: true,
    },
    {
      key: "avgShelfPrice",
      label: "Avg Shelf Price",
      valA: rowA.avgShelfPrice,
      valB: rowB.avgShelfPrice,
      formatVal: (v) => `$${v.toFixed(2)}`,
      formatDelta: (d) => `${d >= 0 ? "+" : "-"}$${Math.abs(d).toFixed(2)}`,
      higherIsBetter: null,
    },
    {
      key: "posLiftPct",
      label: "Register lift",
      valA: rowA.posLiftPct,
      valB: rowB.posLiftPct,
      formatVal: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1).replace(/\.0$/, "")}%`,
      formatDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} pts`,
      higherIsBetter: true,
      optional: true,
    },
    {
      key: "costPerUnit",
      label: "Cost / Unit",
      valA: rowA.costPerUnit,
      valB: rowB.costPerUnit,
      formatVal: (v) => `$${v.toFixed(2)}`,
      formatDelta: (d) => `${d >= 0 ? "+" : "-"}$${Math.abs(d).toFixed(2)}/unit`,
      higherIsBetter: false,
      optional: true,
    },
  ];

  const metrics: CohortHeadToHeadMetricRow[] = [];
  let winsA = 0;
  let winsB = 0;

  for (const s of specs) {
    const aOk = typeof s.valA === "number" && Number.isFinite(s.valA);
    const bOk = typeof s.valB === "number" && Number.isFinite(s.valB);
    if (s.optional && !aOk && !bOk) continue;

    const formattedA = aOk ? s.formatVal(s.valA!) : "—";
    const formattedB = bOk ? s.formatVal(s.valB!) : "—";

    let winner: "A" | "B" | "tie" | null = null;
    let deltaLabel: string | null = null;

    if (aOk && bOk) {
      const diff = s.valA! - s.valB!;
      if (Math.abs(diff) < 0.005) {
        winner = "tie";
        deltaLabel = "Even";
      } else if (s.higherIsBetter === true) {
        winner = diff > 0 ? "A" : "B";
        deltaLabel = s.formatDelta(Math.abs(diff));
        if (winner === "A") winsA += 1;
        else winsB += 1;
      } else if (s.higherIsBetter === false) {
        winner = diff < 0 ? "A" : "B";
        // Negative delta highlights the cost savings of the winning lower cost/unit
        deltaLabel = s.formatDelta(-Math.abs(diff));
        if (winner === "A") winsA += 1;
        else winsB += 1;
      } else {
        winner = null;
        deltaLabel = s.formatDelta(diff);
      }
    }

    metrics.push({
      key: s.key,
      label: s.label,
      formattedA,
      formattedB,
      deltaLabel,
      winner,
      higherIsBetter: s.higherIsBetter,
    });
  }

  let leader: "A" | "B" = "A";
  if (winsB > winsA) {
    leader = "B";
  } else if (winsA === winsB) {
    const uA = deriveAvgUnitsPerDemo(rowA) ?? -1;
    const uB = deriveAvgUnitsPerDemo(rowB) ?? -1;
    if (uB > uA) leader = "B";
    else if (uA === uB && rowB.unitsSold > rowA.unitsSold) leader = "B";
  }

  return {
    metrics,
    winsA,
    winsB,
    leader,
    leaderRow: leader === "A" ? rowA : rowB,
  };
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildHeadToHeadBriefText(
  rowA: CohortRowLike,
  rowB: CohortRowLike,
  dimension: "retailer" | "market",
  windowLabel?: string,
): string {
  const cmp = computeCohortHeadToHead(rowA, rowB);
  const noun = dimension === "market" ? "Market" : "Retailer";
  const header = `Head-to-Head ${noun} Comparison: ${rowA.label} vs. ${rowB.label}${
    windowLabel ? ` (${windowLabel})` : ""
  }`;
  const lines: string[] = [
    header,
    `Leading ${noun.toLowerCase()}: ${cmp.leaderRow.label} (${cmp.winsA}–${cmp.winsB} across tracked KPIs)`,
    "",
  ];
  for (const m of cmp.metrics) {
    const leaderSuffix =
      m.winner === "A" && m.deltaLabel
        ? ` — ${rowA.label} leads (${m.deltaLabel})`
        : m.winner === "B" && m.deltaLabel
          ? ` — ${rowB.label} leads (${m.deltaLabel})`
          : m.winner === "tie"
            ? " — Even"
            : m.deltaLabel
              ? ` (${m.deltaLabel} diff)`
              : "";
    lines.push(
      `- ${m.label}: ${rowA.label} ${m.formattedA} vs. ${rowB.label} ${m.formattedB}${leaderSuffix}`,
    );
  }
  return lines.join("\n");
}

function downloadCsvText(filename: string, csvText: string) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
  const csv = [
    headers.map(escapeCsvFormulaCell).join(","),
    ...rows.map((r) => r.map(escapeCsvFormulaCell).join(",")),
  ].join("\n");
  downloadCsvText(filename, csv);
}

const CohortMatrixBody: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  groupBy: "retailer" | "market";
  extraChains?: string[];
  extraStates?: string[];
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
  onOpenProofPack?: (scope: { retailer?: string; market?: string }) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  groupBy,
  extraChains,
  extraStates,
  onCrossFilterChain,
  onCrossFilterState,
  onOpenProofPack,
}) => {
  const scope = useActiveTerritoryScope();
  const showAlert = useAlertStore((s) => s.showAlert);
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(extraStates && extraStates.length > 0
        ? { states: extraStates }
        : base.states
          ? { states: base.states }
          : {}),
      ...(extraChains && extraChains.length > 0
        ? { chains: extraChains }
        : base.chains
          ? { chains: base.chains }
          : {}),
    };
  }, [scope, extraChains, extraStates]);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<CohortSortKey>("unitsSold");
  const [sortDir, setSortDir] = useState<CohortSortDir>("desc");
  const [briefCopied, setBriefCopied] = useState(false);
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [h2hBriefCopied, setH2hBriefCopied] = useState(false);

  const data = useLazyLoadQuery<CohortQueryType>(
    TenantCohortMatrixQuery,
    {
      tenantId,
      startDate,
      endDate,
      groupBy,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const matrix = data.tenantCohortMatrix;
  const allRows = useMemo(() => matrix?.rows ?? [], [matrix?.rows]);
  const rows = useMemo(
    () => sortAndFilterCohortRows(allRows, search, sortKey, sortDir),
    [allRows, search, sortKey, sortDir],
  );
  const benchmark = useMemo(
    () =>
      matrix
        ? computeCohortBenchmarkSummary({
            rows: allRows,
            totalVisits: matrix.totalVisits,
            totalConsumers: matrix.totalConsumers,
            totalUnitsSold: matrix.totalUnitsSold,
            overallConversionPct: matrix.overallConversionPct,
            targetMsrp: matrix.targetMsrp,
          })
        : null,
    [matrix, allRows],
  );
  useFoldNumber(
    benchmark && benchmark.visits > 0
      ? `${benchmark.visits.toLocaleString("en-US")} ${benchmark.visits === 1 ? "visit" : "visits"} compared`
      : null,
  );
  const { maxConsumers, maxUnitsSold, storesAwaitingBaseline } = useMemo(() => {
    let maxC = 0;
    let maxU = 0;
    let missingBaselineStores = 0;
    for (const r of rows) {
      if (r.consumers > maxC) maxC = r.consumers;
      if (r.unitsSold > maxU) maxU = r.unitsSold;
    }
    for (const r of allRows) {
      if (typeof r.posLiftPct !== "number" || !Number.isFinite(r.posLiftPct)) {
        missingBaselineStores += Math.max(0, r.uniqueStores || 0);
      }
    }
    return {
      maxConsumers: maxC,
      maxUnitsSold: maxU,
      storesAwaitingBaseline: missingBaselineStores,
    };
  }, [rows, allRows]);

  const handleSort = useCallback(
    (nextKey: CohortSortKey) => {
      if (sortKey === nextKey) {
        setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
      } else {
        setSortKey(nextKey);
        setSortDir(
          nextKey === "label" || nextKey === "costPerUnit" ? "asc" : "desc",
        );
      }
    },
    [sortKey],
  );

  const handleCopyBrief = useCallback(async () => {
    if (!matrix) return;
    const text = formatCohortAndCadenceBrief({
      startDate,
      endDate,
      groupBy,
      matrix,
    });
    try {
      await navigator.clipboard.writeText(text);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("Summary copied.", "success");
    } catch {
      showAlert("Could not copy brief to clipboard.", "warning");
    }
  }, [matrix, startDate, endDate, groupBy, showAlert]);

  const toggleCompareKey = useCallback((key: string) => {
    setCompareKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 2) {
        return [prev[1], key];
      }
      return [...prev, key];
    });
  }, []);

  const selectedCompareRows = useMemo(() => {
    if (compareKeys.length === 0) return [];
    const byKey = new Map(allRows.map((r) => [r.cohortKey, r]));
    return compareKeys
      .map((k) => byKey.get(k))
      .filter((r): r is (typeof allRows)[number] => Boolean(r));
  }, [allRows, compareKeys]);

  const h2hPair = useMemo(
    () =>
      selectedCompareRows.length === 2
        ? ([selectedCompareRows[0], selectedCompareRows[1]] as const)
        : null,
    [selectedCompareRows],
  );

  const h2hComparison = useMemo(
    () => (h2hPair ? computeCohortHeadToHead(h2hPair[0], h2hPair[1]) : null),
    [h2hPair],
  );

  const topTwoKeys = useMemo<[string, string] | null>(
    () =>
      rows.length >= 2 ? [rows[0].cohortKey, rows[1].cohortKey] : null,
    [rows],
  );

  const isComparingTopTwo = Boolean(
    topTwoKeys &&
      h2hPair &&
      h2hPair[0].cohortKey === topTwoKeys[0] &&
      h2hPair[1].cohortKey === topTwoKeys[1],
  );

  const handleToggleCompareTopTwo = useCallback(() => {
    if (!topTwoKeys) return;
    if (isComparingTopTwo) {
      setCompareKeys([]);
    } else {
      setCompareKeys([topTwoKeys[0], topTwoKeys[1]]);
    }
  }, [topTwoKeys, isComparingTopTwo]);

  const handleCopyH2hBrief = useCallback(async () => {
    if (!h2hPair) return;
    const text = buildHeadToHeadBriefText(
      h2hPair[0],
      h2hPair[1],
      groupBy,
      `${startDate} to ${endDate}`,
    );
    try {
      await navigator.clipboard.writeText(text);
      setH2hBriefCopied(true);
      window.setTimeout(() => setH2hBriefCopied(false), 2000);
      showAlert("Head-to-head brief copied.", "success");
    } catch {
      showAlert("Could not copy brief to clipboard.", "warning");
    }
  }, [h2hPair, groupBy, startDate, endDate, showAlert]);

  if (!matrix || allRows.length === 0) {
    return (
      <p className="spark-section-line" data-section-empty>
        No approved recaps in these dates to compare.
      </p>
    );
  }

  const handleExport = () => {
    downloadCsv(
      `spark-cohort-${groupBy}-${startDate}-to-${endDate}.csv`,
      [
        groupBy === "market" ? "Market" : "Retailer",
        "Demos",
        "Unique Stores",
        "Consumers Sampled",
        "Units Sold",
        "Conversion %",
        "Units / Demo",
        "On shelf %",
        "Avg Shelf Price ($)",
        "Price vs Target %",
        "Register lift %",
        "Cost / Unit ($)",
      ],
      rows.map((r) => [
        r.label,
        r.visits,
        r.uniqueStores,
        r.consumers,
        r.unitsSold,
        r.conversionPct,
        r.avgUnitsPerDemo,
        r.osaRatePct,
        r.avgShelfPrice,
        r.priceVariancePct,
        r.posLiftPct,
        r.costPerUnit,
      ]),
    );
  };

  /** A column with nothing in any row is left out. */
  const has = (key: CohortOptionalKey) => allRows.some((r) => r[key] != null);
  const shown: Record<CohortOptionalKey, boolean> = {
    conversionPct: has("conversionPct"),
    avgUnitsPerDemo: has("avgUnitsPerDemo"),
    osaRatePct: has("osaRatePct"),
    avgShelfPrice: has("avgShelfPrice"),
    posLiftPct: has("posLiftPct"),
    costPerUnit: has("costPerUnit"),
  };
  const columns = (
    [
      { key: "label", label: groupBy === "market" ? "Market" : "Retailer", align: "left" },
      { key: "visits", label: "Demos", align: "right" },
      { key: "uniqueStores", label: "Stores", align: "right" },
      { key: "consumers", label: "Sampled", align: "right" },
      { key: "unitsSold", label: "Units sold", align: "right" },
      { key: "conversionPct", label: "Conversion", align: "right" },
      { key: "avgUnitsPerDemo", label: "Units/demo", align: "right" },
      { key: "osaRatePct", label: "On shelf", align: "right" },
      { key: "avgShelfPrice", label: "Avg price", align: "right" },
      { key: "posLiftPct", label: "Register lift", align: "right" },
      { key: "costPerUnit", label: "Cost/unit", align: "right" },
    ] as ReadonlyArray<{ key: CohortSortKey; label: string; align: "left" | "right" }>
  ).filter((col) => !(col.key in shown) || shown[col.key as CohortOptionalKey]);
  const explained = [
    shown.osaRatePct
      ? "On shelf is the share of visits with a shelf photo where the product was on the shelf."
      : null,
    shown.posLiftPct
      ? "Register lift is how far the store's own register sales were above or below its usual level."
      : null,
  ].filter(Boolean);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs m-0 tab-num" style={META}>
          {search.trim()
            ? `${rows.length} of ${allRows.length}`
            : allRows.length}{" "}
          {cohortNoun(groupBy, allRows.length)} ·{" "}
          {matrix.totalVisits.toLocaleString("en-US")} demos ·{" "}
          {matrix.totalUnitsSold.toLocaleString("en-US")} units sold
          {matrix.overallConversionPct != null
            ? ` · ${matrix.overallConversionPct}% of everyone counted for conversion`
            : ""}
          {matrix.targetMsrp != null
            ? ` · Target MSRP $${matrix.targetMsrp.toFixed(2)}`
            : ""}
          {storesAwaitingBaseline > 0 ? (
            <CanEdit>
              {" · "}
              <Link
                to="/retailer-pos"
                data-testid="cohort-pos-baseline-link"
                className="underline underline-offset-2 hover:opacity-80 font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
                title="Add missing baseline units in Retailer POS to show register lift"
              >
                {storesAwaitingBaseline.toLocaleString("en-US")}{" "}
                {storesAwaitingBaseline === 1 ? "store" : "stores"} awaiting baseline
              </Link>
            </CanEdit>
          ) : null}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex items-center">
            <Search
              size={12.5}
              strokeWidth={1.85}
              className="pointer-events-none absolute left-2.5"
              style={META}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                groupBy === "market" ? "Filter markets…" : "Filter retailers…"
              }
              aria-label={`Filter ${cohortNoun(groupBy, 2)}`}
              className="rounded-lg pl-7 pr-6 py-1 text-xs w-40 sm:w-48 outline-none"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-field-bg, var(--spark-surface))",
                color: "var(--spark-text)",
              }}
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear cohort filter"
                className="absolute right-1.5 inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer"
                style={META}
              >
                <X size={12} strokeWidth={2} />
              </button>
            ) : null}
          </div>
          {rows.length >= 2 ? (
            <button
              type="button"
              data-testid="cohort-compare-top2-btn"
              aria-pressed={isComparingTopTwo}
              onClick={handleToggleCompareTopTwo}
              className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={
                isComparingTopTwo
                  ? {
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      borderColor: "var(--spark-ok-border)",
                    }
                  : undefined
              }
            >
              <ArrowLeftRight size={12.5} aria-hidden="true" />
              <span>Compare top 2</span>
            </button>
          ) : null}
          <button
            type="button"
            data-testid="cohort-copy-brief-btn"
            onClick={() => void handleCopyBrief()}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {briefCopied ? (
              <>
                <Check size={12.5} aria-hidden="true" />
                <span>Copied brief</span>
              </>
            ) : (
              <>
                <Copy size={12.5} aria-hidden="true" />
                <span>Copy summary</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download size={12.5} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {selectedCompareRows.length === 1 ? (
        <div
          className="rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <span style={META}>
            Comparing <strong style={TEXT}>{selectedCompareRows[0].label}</strong> — select 1 more{" "}
            {cohortNoun(groupBy, 1)} to open the Head-to-Head Scorecard.
          </span>
          <button
            type="button"
            onClick={() => setCompareKeys([])}
            className="text-xs font-semibold underline bg-transparent border-0 p-0 cursor-pointer"
            style={META}
          >
            Clear compare
          </button>
        </div>
      ) : null}

      {h2hPair && h2hComparison ? (
        <div
          data-testid="cohort-h2h-compare"
          className="rounded-xl p-4 space-y-3"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold" style={META}>
                  Head to head, {cohortNoun(groupBy, 2)}
                </span>
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tab-num"
                  style={{
                    background: "var(--spark-ok-bg)",
                    color: "var(--spark-ok-ink)",
                    border: "1px solid var(--spark-ok-border)",
                  }}
                >
                  {h2hComparison.leaderRow.label} leads ({h2hComparison.winsA}–{h2hComparison.winsB})
                </span>
              </div>
              <p className="text-sm font-semibold m-0" style={TEXT}>
                {h2hPair[0].label}{" "}
                <span className="font-normal" style={META}>
                  vs.
                </span>{" "}
                {h2hPair[1].label}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-testid="cohort-h2h-copy-brief-btn"
                onClick={() => void handleCopyH2hBrief()}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {h2hBriefCopied ? (
                  <>
                    <Check size={12.5} aria-hidden="true" />
                    <span>Copied brief</span>
                  </>
                ) : (
                  <>
                    <Copy size={12.5} aria-hidden="true" />
                    <span>Copy Head-to-Head Brief</span>
                  </>
                )}
              </button>
              {onOpenProofPack ? (
                <button
                  type="button"
                  data-testid="cohort-h2h-proof-pack-btn"
                  onClick={() =>
                    onOpenProofPack(
                      groupBy === "market"
                        ? { market: h2hComparison.leaderRow.label }
                        : { retailer: h2hComparison.leaderRow.label },
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer whitespace-nowrap transition hover:opacity-90"
                  style={{
                    background: "var(--spark-text)",
                    color: "var(--spark-surface)",
                    border: "1px solid var(--spark-text)",
                  }}
                  title={`Open Buyer Proof Pack scoped to ${h2hComparison.leaderRow.label}`}
                >
                  <Presentation size={12.5} aria-hidden="true" />
                  <span>Open Buyer Proof Pack</span>
                </button>
              ) : null}
              <button
                type="button"
                data-testid="cohort-h2h-clear-btn"
                onClick={() => setCompareKeys([])}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <X size={12} aria-hidden="true" />
                <span>Clear compare</span>
              </button>
            </div>
          </div>

          <div
            className="overflow-x-auto rounded-lg"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <table
              className="w-full text-xs sm:text-sm"
              style={{ borderCollapse: "collapse" }}
            >
              <thead>
                <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
                  <th className="py-2 px-3 text-left font-medium text-xs" style={META}>
                    Metric
                  </th>
                  <th className="py-2 px-3 text-right font-semibold text-xs" style={TEXT}>
                    <span className="inline-flex items-center gap-1.5">
                      <span>{h2hPair[0].label}</span>
                      {h2hComparison.leader === "A" ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }}
                        >
                          Leader
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <th className="py-2 px-3 text-right font-semibold text-xs" style={TEXT}>
                    <span className="inline-flex items-center gap-1.5">
                      <span>{h2hPair[1].label}</span>
                      {h2hComparison.leader === "B" ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }}
                        >
                          Leader
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <th className="py-2 px-3 text-right font-medium text-xs" style={META}>
                    Delta / Edge
                  </th>
                </tr>
              </thead>
              <tbody>
                {h2hComparison.metrics.map((metric, mIdx) => {
                  const winnerName =
                    metric.winner === "A"
                      ? h2hPair[0].label
                      : metric.winner === "B"
                        ? h2hPair[1].label
                        : null;
                  return (
                    <tr
                      key={metric.key}
                      style={
                        mIdx > 0
                          ? { borderTop: "1px solid var(--spark-hairline)" }
                          : undefined
                      }
                    >
                      <td className="py-2 px-3 font-medium" style={META}>
                        {metric.label}
                      </td>
                      <td
                        className={`py-2 px-3 text-right tab-num ${
                          metric.winner === "A" ? "font-semibold" : ""
                        }`}
                        style={{
                          color:
                            metric.winner === "A"
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {metric.formattedA}
                      </td>
                      <td
                        className={`py-2 px-3 text-right tab-num ${
                          metric.winner === "B" ? "font-semibold" : ""
                        }`}
                        style={{
                          color:
                            metric.winner === "B"
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {metric.formattedB}
                      </td>
                      <td className="py-2 px-3 text-right tab-num whitespace-nowrap">
                        {winnerName && metric.deltaLabel ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold"
                            style={{
                              background: "var(--spark-ok-bg)",
                              color: "var(--spark-ok-ink)",
                              border: "1px solid var(--spark-ok-border)",
                            }}
                          >
                            <span className="max-w-[110px] truncate">{winnerName}</span>
                            <span>{metric.deltaLabel}</span>
                          </span>
                        ) : metric.deltaLabel ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium"
                            style={{
                              background: "var(--spark-surface-2)",
                              color: "var(--spark-text-meta)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            {metric.deltaLabel}
                          </span>
                        ) : (
                          <span style={META}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <ScrollTable>
        <table
          className="w-full text-xs sm:text-sm"
          style={{ borderCollapse: "collapse" }}
        >
          <thead>
            <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
              {columns.map((col, idx) => {
                const active = sortKey === col.key;
                const isFirstCol = idx === 0;
                const pad = isFirstCol ? "pr-3" : "px-2.5";
                return (
                  <th
                    key={col.key}
                    aria-sort={
                      active
                        ? sortDir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                    className={`${
                      col.align === "right" ? "text-right" : "text-left"
                    } py-2.5 ${pad} font-medium whitespace-nowrap ${
                      isFirstCol ? "sticky left-0 z-[3]" : ""
                    }`.trim()}
                    style={
                      isFirstCol
                        ? {
                            ...META,
                            background: "var(--spark-surface)",
                            borderRight:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                            boxShadow: "4px 0 8px -4px rgba(0, 0, 0, 0.14)",
                          }
                        : META
                    }
                  >
                    <button
                      data-print-keep
                      type="button"
                      onClick={() => handleSort(col.key)}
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
                      <ArrowDownUp size={10.5} strokeWidth={1.85} aria-hidden />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-6 text-center text-xs"
                  style={META}
                >
                  No {cohortNoun(groupBy, 2)} match “
                  {search.trim()}”.{" "}
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="underline font-semibold bg-transparent border-0 p-0 cursor-pointer"
                    style={TEXT}
                  >
                    Clear filter
                  </button>
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => {
                const marketStateCode =
                  groupBy === "market"
                    ? normalizeCrossFilterStateCode(r.label)
                    : null;
                const hasConfidentSample = r.visits >= 3;
                const consumersBarPct = computeMicroBarPct(
                  r.consumers,
                  maxConsumers,
                );
                const unitsSoldBarPct = computeMicroBarPct(
                  r.unitsSold,
                  maxUnitsSold,
                );
                const isSelectedForCompare = compareKeys.includes(r.cohortKey);
                return (
                  <tr
                    key={r.cohortKey}
                    style={{
                      ...(idx > 0
                        ? { borderTop: "1px solid var(--spark-hairline)" }
                        : {}),
                      ...(isSelectedForCompare
                        ? { background: "var(--spark-ok-bg)" }
                        : {}),
                    }}
                  >
                    <td
                      className="sticky left-0 z-[1] py-2.5 pr-3 font-medium max-w-[240px]"
                      style={{
                        ...TEXT,
                        background: "var(--spark-surface)",
                        borderRight:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                        boxShadow: "4px 0 8px -4px rgba(0, 0, 0, 0.12)",
                      }}
                      title={r.label}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelectedForCompare}
                          onChange={() => toggleCompareKey(r.cohortKey)}
                          aria-label={`Compare ${r.label}`}
                          className="checkbox checkbox-xs shrink-0 cursor-pointer"
                          style={{ accentColor: "var(--spark-ok-ink)" }}
                        />
                        {groupBy === "retailer" && onCrossFilterChain ? (
                          <button
                            data-print-keep
                            type="button"
                            onClick={() => onCrossFilterChain(r.label)}
                            className="text-left font-medium truncate hover:underline bg-transparent border-0 p-0 cursor-pointer min-w-0"
                            style={TEXT}
                            title={`Filter Program Report to ${r.label}`}
                          >
                            {r.label}
                          </button>
                        ) : groupBy === "market" &&
                          onCrossFilterState &&
                          marketStateCode ? (
                          <>
                            <button
                              data-print-keep
                              type="button"
                              onClick={() =>
                                onCrossFilterState(marketStateCode)
                              }
                              className="text-left font-medium truncate hover:underline bg-transparent border-0 p-0 cursor-pointer min-w-0"
                              style={TEXT}
                              title={`Filter Program Report to ${marketStateCode}`}
                            >
                              {r.label}
                            </button>
                            <Link
                              to={`/account-map?state=${encodeURIComponent(marketStateCode)}`}
                              className="shrink-0 text-xs font-medium no-underline hover:underline"
                              style={META}
                              title={`Open ${marketStateCode} on Account Map`}
                            >
                              Map ↗
                            </Link>
                          </>
                        ) : (
                          <span className="truncate">{r.label}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-right tab-num whitespace-nowrap">
                      <span>{r.visits}</span>
                      {r.visits > 0 && r.visits < 3 ? (
                        <span
                          className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                          style={{
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-meta)",
                          }}
                          title="Fewer than 3 demos, so read this row with care"
                        >
                          few demos
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tab-num" style={META}>
                      {r.uniqueStores}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tab-num whitespace-nowrap">
                      <div className="inline-flex flex-col items-end min-w-[64px]">
                        <span>{r.consumers.toLocaleString("en-US")}</span>
                        {consumersBarPct > 0 ? (
                          <span
                            aria-hidden="true"
                            data-volume-microbar="consumers"
                            className="block w-full h-1 rounded-full mt-1 overflow-hidden"
                            style={{
                              background: "rgba(var(--spark-ink-rgb), 0.08)",
                            }}
                          >
                            <span
                              className="block h-full rounded-full"
                              style={{
                                width: `${consumersBarPct}%`,
                                background: "rgba(var(--spark-ink-rgb), 0.34)",
                              }}
                            />
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-right tab-num font-semibold whitespace-nowrap">
                      <div className="inline-flex flex-col items-end min-w-[64px]">
                        <span>{r.unitsSold.toLocaleString("en-US")}</span>
                        {unitsSoldBarPct > 0 ? (
                          <span
                            aria-hidden="true"
                            data-volume-microbar="unitsSold"
                            className="block w-full h-1 rounded-full mt-1 overflow-hidden"
                            style={{
                              background: "rgba(var(--spark-ink-rgb), 0.08)",
                            }}
                          >
                            <span
                              className="block h-full rounded-full"
                              style={{
                                width: `${unitsSoldBarPct}%`,
                                background: "rgba(var(--spark-ok-rgb), 0.72)",
                              }}
                            />
                          </span>
                        ) : null}
                      </div>
                    </td>
                    {shown.conversionPct ? (
                      <td
                        className="py-2.5 px-2.5 text-right tab-num font-semibold"
                        style={{
                          color:
                            hasConfidentSample &&
                            r.conversionPct != null &&
                            (benchmark?.conversionPct == null ||
                              r.conversionPct >= benchmark.conversionPct)
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {r.conversionPct != null ? `${r.conversionPct}%` : "—"}
                      </td>
                    ) : null}
                    {shown.avgUnitsPerDemo ? (
                      <td className="py-2.5 px-2.5 text-right tab-num">
                        {r.avgUnitsPerDemo != null
                          ? r.avgUnitsPerDemo.toFixed(1)
                          : "—"}
                      </td>
                    ) : null}
                    {shown.osaRatePct ? (
                      <td
                        className="py-2.5 px-2.5 text-right tab-num"
                        style={{
                          color:
                            hasConfidentSample &&
                            r.osaRatePct != null &&
                            benchmark?.osaRatePct != null &&
                            r.osaRatePct >= benchmark.osaRatePct
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {r.osaRatePct != null ? `${r.osaRatePct}%` : "—"}
                      </td>
                    ) : null}
                    {shown.avgShelfPrice ? (
                      <td className="py-2.5 px-2.5 text-right tab-num whitespace-nowrap">
                        {r.avgShelfPrice != null ? (
                          <>
                            <span>${r.avgShelfPrice.toFixed(2)}</span>
                            {r.priceVariancePct != null &&
                            Math.abs(r.priceVariancePct) >= 1 ? (
                              <span className="ml-1 text-xs" style={META}>
                                ({r.priceVariancePct > 0 ? "+" : ""}
                                {r.priceVariancePct}%)
                              </span>
                            ) : null}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    ) : null}
                    {shown.posLiftPct ? (
                      <td
                        className="py-2.5 px-2.5 text-right tab-num"
                        style={{
                          color:
                            r.posLiftPct != null && r.posLiftPct > 0
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        {r.posLiftPct != null
                          ? `${r.posLiftPct > 0 ? "+" : ""}${r.posLiftPct}%`
                          : "—"}
                      </td>
                    ) : null}
                    {shown.costPerUnit ? (
                      <td
                        className="py-2.5 px-2.5 text-right tab-num"
                        style={{
                          color:
                            hasConfidentSample &&
                            r.costPerUnit != null &&
                            benchmark?.costPerUnit != null &&
                            r.costPerUnit <= benchmark.costPerUnit
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {r.costPerUnit != null
                          ? `$${r.costPerUnit.toFixed(2)}`
                          : "—"}
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
          {benchmark ? (
            <tfoot data-testid="cohort-benchmark-footer">
              <tr
                className="font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "2px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <td
                  className="sticky left-0 z-[3] py-2.5 pr-3 whitespace-nowrap"
                  style={{
                    background: "var(--spark-surface-2)",
                    borderRight: "1px solid var(--spark-border)",
                    boxShadow: "4px 0 8px -4px rgba(0, 0, 0, 0.12)",
                  }}
                >
                  Program Benchmark &amp; Totals
                  <span className="ml-1.5 text-xs font-normal" style={META}>
                    ({benchmark.cohortCount})
                  </span>
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num">
                  {benchmark.visits.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num" style={META}>
                  {benchmark.uniqueStores.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num">
                  {benchmark.consumers.toLocaleString("en-US")}
                </td>
                <td className="py-2.5 px-2.5 text-right tab-num">
                  {benchmark.unitsSold.toLocaleString("en-US")}
                </td>
                {shown.conversionPct ? (
                  <td className="py-2.5 px-2.5 text-right tab-num">
                    {benchmark.conversionPct != null
                      ? `${benchmark.conversionPct}%`
                      : "—"}
                  </td>
                ) : null}
                {shown.avgUnitsPerDemo ? (
                  <td className="py-2.5 px-2.5 text-right tab-num">
                    {benchmark.avgUnitsPerDemo != null
                      ? benchmark.avgUnitsPerDemo.toFixed(1)
                      : "—"}
                  </td>
                ) : null}
                {shown.osaRatePct ? (
                  <td className="py-2.5 px-2.5 text-right tab-num">
                    {benchmark.osaRatePct != null
                      ? `${benchmark.osaRatePct}%`
                      : "—"}
                  </td>
                ) : null}
                {shown.avgShelfPrice ? (
                  <td className="py-2.5 px-2.5 text-right tab-num whitespace-nowrap">
                    {benchmark.avgShelfPrice != null ? (
                      <>
                        <span>${benchmark.avgShelfPrice.toFixed(2)}</span>
                        {benchmark.priceVariancePct != null &&
                        Math.abs(benchmark.priceVariancePct) >= 1 ? (
                          <span className="ml-1 text-xs font-normal" style={META}>
                            ({benchmark.priceVariancePct > 0 ? "+" : ""}
                            {benchmark.priceVariancePct}%)
                          </span>
                        ) : null}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                ) : null}
                {shown.posLiftPct ? (
                  <td className="py-2.5 px-2.5 text-right tab-num">
                    {benchmark.posLiftPct != null
                      ? `${benchmark.posLiftPct > 0 ? "+" : ""}${benchmark.posLiftPct}%`
                      : "—"}
                  </td>
                ) : null}
                {shown.costPerUnit ? (
                  <td className="py-2.5 px-2.5 text-right tab-num">
                    {benchmark.costPerUnit != null
                      ? `$${benchmark.costPerUnit.toFixed(2)}`
                      : "—"}
                  </td>
                ) : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ScrollTable>
      {explained.length > 0 ? (
        <p className="text-xs m-0" style={META}>
          {explained.join(" ")}
        </p>
      ) : null}
    </div>
  );
};

type RepeatCurveMetric = "conversionPct" | "avgUnitsSold" | "firstTimePct";

const RepeatVisitBody: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
}> = ({ tenantId, startDate, endDate }) => {
  useAppearance();
  const scope = useActiveTerritoryScope();
  const showAlert = useAlertStore((s) => s.showAlert);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [showAllWinners, setShowAllWinners] = useState(false);
  const [showAllFatigued, setShowAllFatigued] = useState(false);
  const [curveMetric, setCurveMetric] = useState<RepeatCurveMetric>("conversionPct");
  const [briefCopied, setBriefCopied] = useState(false);

  const data = useLazyLoadQuery<RepeatQueryType>(
    TenantRepeatVisitCurveQuery,
    {
      tenantId,
      startDate,
      endDate,
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );

  const curve = data.tenantRepeatVisitCurve;
  const ordinals = curve?.byVisitOrdinal ?? [];
  const cadences = curve?.byCadence ?? [];
  const oneVisitWinners = curve?.oneVisitWinners ?? [];
  const fatiguedStores = curve?.fatiguedStores ?? [];

  const handleCopyCadenceBrief = useCallback(async () => {
    if (!curve) return;
    const text = formatCohortAndCadenceBrief({
      startDate,
      endDate,
      groupBy: "retailer",
      curve,
    });
    try {
      await navigator.clipboard.writeText(text);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("Summary copied.", "success");
    } catch {
      showAlert("Could not copy brief to clipboard.", "warning");
    }
  }, [curve, startDate, endDate, showAlert]);

  const handleExportRepeatCsv = useCallback(() => {
    if (!curve) return;
    downloadCsvText(
      `spark-repeat-visit-curve-${startDate}-to-${endDate}.csv`,
      buildRepeatCurveCsv(curve),
    );
  }, [curve, startDate, endDate]);

  if (!curve || ordinals.length === 0) {
    return (
      <p className="text-sm" style={META}>
        No repeat-visit history in this window yet.
      </p>
    );
  }

  const hasConversion = ordinals.some((b) => b.conversionPct != null);
  const hasAvgUnits = ordinals.some((b) => b.avgUnitsSold != null);
  const hasFirstTime = ordinals.some((b) => b.firstTimePct != null);

  const metricOptions: ReadonlyArray<{ key: RepeatCurveMetric; label: string }> = [
    ...(hasConversion ? [{ key: "conversionPct" as const, label: "Conv %" }] : []),
    ...(hasAvgUnits ? [{ key: "avgUnitsSold" as const, label: "Avg units" }] : []),
    ...(hasFirstTime
      ? [{ key: "firstTimePct" as const, label: "First-Time Shopper %" }]
      : []),
  ];

  const activeMetric: RepeatCurveMetric =
    (curveMetric === "conversionPct" && hasConversion) ||
    (curveMetric === "avgUnitsSold" && hasAvgUnits) ||
    (curveMetric === "firstTimePct" && hasFirstTime)
      ? curveMetric
      : hasConversion
        ? "conversionPct"
        : hasAvgUnits
          ? "avgUnitsSold"
          : "firstTimePct";

  const isPercentMetric =
    activeMetric === "conversionPct" || activeMetric === "firstTimePct";
  const chartValues = ordinals.map((b) => {
    if (activeMetric === "firstTimePct") return b.firstTimePct ?? 0;
    if (activeMetric === "avgUnitsSold") return b.avgUnitsSold ?? 0;
    return b.conversionPct ?? 0;
  });
  const chartTitle =
    activeMetric === "firstTimePct"
      ? "First-Time Shopper % by store visit ordinal"
      : activeMetric === "avgUnitsSold"
        ? "Avg units sold by store visit ordinal"
        : "Conversion % by store visit ordinal";
  const chartValueHeader =
    activeMetric === "firstTimePct"
      ? "First-Time Shopper %"
      : activeMetric === "avgUnitsSold"
        ? "Avg units"
        : "Conversion %";
  const chartData = {
    labels: ordinals.map((b) => b.label),
    datasets: [
      barSeries({
        label: chartValueHeader,
        data: chartValues,
        emphasis: peakIndex(chartValues),
      }),
    ],
  };

  const firstTimeOrdinals = ordinals.filter((b) => b.firstTimePct != null);
  const trialSaturationNote =
    firstTimeOrdinals.length >= 2
      ? `First-time shoppers: ${Math.round(firstTimeOrdinals[0].firstTimePct ?? 0)}% (${firstTimeOrdinals[0].label}) → ${Math.round(firstTimeOrdinals[firstTimeOrdinals.length - 1].firstTimePct ?? 0)}% (${firstTimeOrdinals[firstTimeOrdinals.length - 1].label})`
      : null;

  const visibleWinners = showAllWinners
    ? oneVisitWinners
    : oneVisitWinners.slice(0, 6);
  const visibleFatigued = showAllFatigued
    ? fatiguedStores
    : fatiguedStores.slice(0, 6);
  const showScaleUpPanel = Boolean(curve.sweetSpotCallout || oneVisitWinners.length > 0);
  const showFatiguedPanel = fatiguedStores.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs m-0 tab-num" style={META}>
          {curve.repeatStoreCount} repeat stores · {curve.totalVisits} approved
          demos
          {oneVisitWinners.length > 0
            ? ` · ${oneVisitWinners.length} 1-Visit ${oneVisitWinners.length === 1 ? "Winner" : "Winners"}`
            : ""}
          {fatiguedStores.length > 0
            ? ` · ${fatiguedStores.length} over-rotated ${fatiguedStores.length === 1 ? "door" : "doors"}`
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="repeat-copy-brief-btn"
            onClick={() => void handleCopyCadenceBrief()}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {briefCopied ? (
              <>
                <Check size={12.5} aria-hidden="true" />
                <span>Copied brief</span>
              </>
            ) : (
              <>
                <Copy size={12.5} aria-hidden="true" />
                <span>Copy summary</span>
              </>
            )}
          </button>
          <button
            type="button"
            data-testid="repeat-export-csv-btn"
            onClick={handleExportRepeatCsv}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download size={12.5} aria-hidden="true" />
            <span>Export Repeat Curve CSV</span>
          </button>
        </div>
      </div>

      {showScaleUpPanel || showFatiguedPanel ? (
        <div
          className={
            showScaleUpPanel && showFatiguedPanel
              ? "grid gap-3 lg:grid-cols-2"
              : undefined
          }
        >
          {showScaleUpPanel ? (
            <div
              className="rounded-xl p-3.5 space-y-2.5 flex flex-col justify-between"
              style={{
                background: "var(--spark-ok-bg)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p
                      className="text-xs font-semibold m-0"
                      style={{ color: "var(--spark-ok-ink)" }}
                    >
                      Strong after one visit
                    </p>
                    <p
                      className="text-xs sm:text-sm font-medium m-0 leading-snug"
                      style={TEXT}
                    >
                      {curve.sweetSpotCallout ||
                        curve.recommendedCadence ||
                        `${oneVisitWinners.length} high-converting 1-visit doors ready for Visit #2.`}
                    </p>
                  </div>
                  {oneVisitWinners.length > 0 ? (
                    <Link
                      to={buildRebookOneVisitWinnersUrl(oneVisitWinners)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold no-underline shrink-0 transition hover:opacity-90"
                      style={{
                        background: "var(--spark-text)",
                        color: "var(--spark-surface)",
                        border: "1px solid var(--spark-text)",
                      }}
                    >
                      <CalendarPlus size={13} />
                      <span>
                        Rebook {oneVisitWinners.length} 1-Visit{" "}
                        {oneVisitWinners.length === 1 ? "Winner" : "Winners"}
                      </span>
                    </Link>
                  ) : null}
                </div>

                {oneVisitWinners.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {visibleWinners.map((w) => (
                      <button
                        data-print-keep
                        key={w.storeKey}
                        type="button"
                        data-winner-pill="true"
                        onClick={() =>
                          useStoreSheetStore.getState().openStoreSheet({
                            storeKey: w.storeKey,
                            storeName: w.storeName,
                            address:
                              [w.address, w.city].filter(Boolean).join(", ") || null,
                            state: w.state ?? null,
                            fallbackTitle: w.storeName,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium tab-num cursor-pointer transition hover:opacity-85"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                        title={`Open store profile for ${w.storeName}`}
                      >
                        <span className="font-semibold">{w.storeName}</span>
                        {w.state ? <span style={META}>({w.state})</span> : null}
                        {w.conversionPct != null ? (
                          <span style={{ color: "var(--spark-ok-ink)" }}>
                            · {w.conversionPct}% conv
                          </span>
                        ) : (
                          <span style={{ color: "var(--spark-ok-ink)" }}>
                            · {w.unitsSold} units
                          </span>
                        )}
                      </button>
                    ))}
                    {oneVisitWinners.length > 6 ? (
                      <button
                        type="button"
                        onClick={() => setShowAllWinners((v) => !v)}
                        className="inline-flex items-center px-2 py-1 text-xs font-medium tab-num cursor-pointer bg-transparent border-0 hover:underline"
                        style={META}
                      >
                        {showAllWinners
                          ? "Show fewer"
                          : `+${oneVisitWinners.length - 6} more doors`}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {showFatiguedPanel ? (
            <div
              data-testid="repeat-curve-fatigued-stores"
              className="rounded-xl p-3.5 space-y-2.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="space-y-0.5">
                <p className="text-xs font-semibold m-0" style={TEXT}>
                  Stores to rest
                </p>
                <p
                  className="text-xs sm:text-sm font-medium m-0 leading-snug"
                  style={TEXT}
                >
                  {fatiguedStores.length}{" "}
                  {fatiguedStores.length === 1 ? "repeat door" : "repeat doors"} cooling
                  off — pause demos here and rotate budget to fresh doors.
                </p>
              </div>

              <ul className="m-0 p-0 list-none space-y-1.5">
                {visibleFatigued.map((s) => {
                  const hasConvDrop =
                    s.earlyConversionPct != null && s.recentConversionPct != null;
                  const hasUnitDrop =
                    s.earlyAvgUnits != null && s.recentAvgUnits != null;
                  const dropPp =
                    s.conversionDropPp != null && Number.isFinite(s.conversionDropPp)
                      ? Math.round(Math.abs(s.conversionDropPp))
                      : hasConvDrop
                        ? Math.round(
                            Math.max(
                              0,
                              (s.earlyConversionPct ?? 0) -
                                (s.recentConversionPct ?? 0),
                            ),
                          )
                        : null;
                  return (
                    <li
                      key={s.storeKey}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs tab-num"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            data-print-keep
                            type="button"
                            onClick={() =>
                              useStoreSheetStore.getState().openStoreSheet({
                                storeKey: s.storeKey,
                                storeName: s.storeName,
                                address:
                                  [s.address, s.city].filter(Boolean).join(", ") ||
                                  null,
                                state: s.state ?? null,
                                fallbackTitle: s.storeName,
                              })
                            }
                            className="font-semibold text-left truncate hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            style={TEXT}
                            title={`Inspect ${s.storeName}`}
                          >
                            {s.storeName}
                          </button>
                          {s.state ? (
                            <span className="text-xs" style={META}>
                              ({s.state})
                            </span>
                          ) : null}
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                            style={{
                              background: "var(--spark-surface-2)",
                              color: "var(--spark-text-secondary)",
                            }}
                          >
                            {s.visits} visits
                          </span>
                        </div>
                        <div
                          className="text-xs mt-0.5 flex items-center gap-1.5 flex-wrap"
                          style={META}
                        >
                          {hasConvDrop ? (
                            <>
                              <span>
                                {Math.round(s.earlyConversionPct ?? 0)}% →{" "}
                                {Math.round(s.recentConversionPct ?? 0)}% conv
                              </span>
                              {dropPp != null && dropPp > 0 ? (
                                <span className="font-semibold" style={TEXT}>
                                  -{dropPp}pp
                                </span>
                              ) : null}
                            </>
                          ) : hasUnitDrop ? (
                            <span>
                              {(s.earlyAvgUnits ?? 0).toFixed(1)} →{" "}
                              {(s.recentAvgUnits ?? 0).toFixed(1)} units/demo
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {s.storeKey ? (
                        <Link
                          to={`/store/${encodeURIComponent(s.storeKey)}`}
                          className="inline-flex items-center gap-0.5 text-xs font-semibold no-underline hover:underline shrink-0"
                          style={{ color: "var(--spark-text-secondary)" }}
                          title={`Open Store Profile for ${s.storeName}`}
                        >
                          <span>Store profile</span>
                          <ArrowUpRight size={11.5} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {fatiguedStores.length > 6 ? (
                <button
                  type="button"
                  onClick={() => setShowAllFatigued((v) => !v)}
                  className="inline-flex items-center px-1 py-0.5 text-xs font-medium tab-num cursor-pointer bg-transparent border-0 hover:underline"
                  style={META}
                >
                  {showAllFatigued
                    ? "Show fewer"
                    : `+${fatiguedStores.length - 6} more fatigued doors`}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {(curve.headline || curve.recommendedCadence) ? (
        <div className="flex flex-wrap gap-2">
          {curve.headline ? (
            <span
              className="text-xs font-medium px-2.5 py-1 rounded-lg"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              {curve.headline}
            </span>
          ) : null}
          {curve.recommendedCadence ? (
            <span
              className="text-xs font-medium px-2.5 py-1 rounded-lg"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                ...BORDER,
              }}
            >
              {curve.recommendedCadence}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBlock
          title={chartTitle}
          headline={
            <p className="text-xs m-0 tab-num" style={META}>
              {curve.repeatStoreCount} repeat stores across {curve.totalVisits} demos
              {trialSaturationNote ? ` · ${trialSaturationNote}` : ""}
            </p>
          }
          headerAction={
            metricOptions.length > 1 ? (
              <div
                data-testid="repeat-curve-metric-toggle"
                className="inline-flex rounded-lg p-0.5"
                style={{ background: "var(--spark-surface-2)", ...BORDER }}
              >
                {metricOptions.map((opt) => {
                  const isActive = activeMetric === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={`repeat-curve-metric-${opt.key}`}
                      aria-pressed={isActive}
                      onClick={() => setCurveMetric(opt.key)}
                      className="px-2 py-0.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap"
                      style={
                        isActive
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }
                          : { color: "var(--spark-text-secondary)" }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : null
          }
          categoryHeader="Visit"
          valueHeader={chartValueHeader}
          tableRows={ordinals.map((b) => ({
            label: b.label,
            value:
              activeMetric === "firstTimePct"
                ? (b.firstTimePct ?? 0)
                : activeMetric === "avgUnitsSold"
                  ? (b.avgUnitsSold ?? 0)
                  : (b.conversionPct ?? 0),
            secondary: `${b.visits} demos`,
          }))}
          secondaryHeader="Demos"
          height={210}
        >
          <Suspense fallback={null}>
            <LazyBarCanvas
              data={chartData}
              options={chartOptions<"bar">({
                format: isPercentMetric ? percentLabel : undefined,
              })}
              plugins={[allLabels]}
            />
          </Suspense>
        </ChartBlock>

        <div className="space-y-3">
          <ScrollTable>
            <h3 className="spark-section-subtitle mb-2">Performance by visit ordinal</h3>
            <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
                  <th className="text-left py-2 pr-2 font-medium" style={META}>Visit</th>
                  <th className="text-right py-2 px-2 font-medium" style={META}>Demos</th>
                  <th className="text-right py-2 px-2 font-medium" style={META}>Avg units</th>
                  <th className="text-right py-2 px-2 font-medium" style={META}>Conv %</th>
                  <th className="text-right py-2 pl-2 font-medium" style={META}>First-time %</th>
                </tr>
              </thead>
              <tbody>
                {ordinals.map((b, idx) => (
                  <tr
                    key={b.key}
                    style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                  >
                    <td className="py-2 pr-2 font-medium">{b.label}</td>
                    <td className="py-2 px-2 text-right tab-num">{b.visits}</td>
                    <td className="py-2 px-2 text-right tab-num">
                      {b.avgUnitsSold != null ? b.avgUnitsSold.toFixed(1) : "—"}
                    </td>
                    <td className="py-2 px-2 text-right tab-num font-semibold">
                      {b.conversionPct != null ? `${b.conversionPct}%` : "—"}
                    </td>
                    <td className="py-2 pl-2 text-right tab-num" style={META}>
                      {b.firstTimePct != null ? `${b.firstTimePct}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>

          {cadences.length > 0 ? (
            <div className="pt-2" style={{ borderTop: "1px solid var(--spark-hairline)" }}>
            <ScrollTable>
              <h3 className="spark-section-subtitle mb-2">Weeks between demos at the same store</h3>
              <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
                    <th className="text-left py-1.5 pr-2 font-medium" style={META}>Gap</th>
                    <th className="text-right py-1.5 px-2 font-medium" style={META}>Revisits</th>
                    <th className="text-right py-1.5 px-2 font-medium" style={META}>Avg units</th>
                    <th className="text-right py-1.5 pl-2 font-medium" style={META}>Conv %</th>
                  </tr>
                </thead>
                <tbody>
                  {cadences.map((b, idx) => (
                    <tr
                      key={b.key}
                      style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                    >
                      <td className="py-1.5 pr-2 font-medium">{b.label}</td>
                      <td className="py-1.5 px-2 text-right tab-num">{b.visits}</td>
                      <td className="py-1.5 px-2 text-right tab-num">
                        {b.avgUnitsSold != null ? b.avgUnitsSold.toFixed(1) : "—"}
                      </td>
                      <td className="py-1.5 pl-2 text-right tab-num font-semibold">
                        {b.conversionPct != null ? `${b.conversionPct}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export const CohortAndRepeatSection: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  extraChains?: string[];
  extraStates?: string[];
  onCrossFilterChain?: (chain: string) => void;
  onCrossFilterState?: (state: string) => void;
  onOpenProofPack?: (scope: { retailer?: string; market?: string }) => void;
}> = ({
  tenantId,
  startDate,
  endDate,
  extraChains,
  extraStates,
  onCrossFilterChain,
  onCrossFilterState,
  onOpenProofPack,
}) => {
  const [tab, setTab] = useState<"cohort" | "repeat">(() =>
    typeof window !== "undefined" && window.location.hash === "#report-repeat"
      ? "repeat"
      : "cohort",
  );
  const [groupBy, setGroupBy] = useState<"retailer" | "market">("retailer");

  return (
    <section
      aria-label="Cohort matrix and repeat-visit curve"
      className="spark-card p-5 sm:p-6 space-y-4 spark-print-keep"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="spark-section-title" data-fold-title>
            Cohort comparison &amp; repeat-visit lift
          </h2>
          <p className="spark-section-note">
            Compare retailers or markets side by side, and track how stores perform across Visit #1 → #4+.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="inline-flex rounded-lg p-0.5"
            style={{ background: "var(--spark-surface-2)", ...BORDER }}
          >
            <button
              type="button"
              onClick={() => setTab("cohort")}
              className="px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={
                tab === "cohort"
                  ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                  : { color: "var(--spark-text-secondary)" }
              }
            >
              <Layers size={12.5} aria-hidden="true" />
              <span>Cohort matrix</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("repeat")}
              className="px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={
                tab === "repeat"
                  ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                  : { color: "var(--spark-text-secondary)" }
              }
            >
              <Repeat size={12.5} aria-hidden="true" />
              <span>Repeat-visit curve</span>
            </button>
          </div>

          {tab === "cohort" ? (
            <div
              className="inline-flex rounded-lg p-0.5"
              style={{ background: "var(--spark-surface-2)", ...BORDER }}
            >
              <button
                type="button"
                onClick={() => setGroupBy("retailer")}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                style={
                  groupBy === "retailer"
                    ? { background: "var(--spark-surface)", color: "var(--spark-text)", ...BORDER }
                    : { color: "var(--spark-text-meta)" }
                }
              >
                By retailer
              </button>
              <button
                type="button"
                onClick={() => setGroupBy("market")}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer"
                style={
                  groupBy === "market"
                    ? { background: "var(--spark-surface)", color: "var(--spark-text)", ...BORDER }
                    : { color: "var(--spark-text-meta)" }
                }
              >
                By market
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <ErrorBoundary
        key={`cohort-rep|${tenantId}|${startDate}|${endDate}|${tab}|${groupBy}`}
        fallback={<p className="text-sm" style={META}>Could not load cohort analytics.</p>}
      >
        <Suspense fallback={<p className="text-sm" style={META}>Computing cohort analytics…</p>}>
          {tab === "cohort" ? (
            <CohortMatrixBody
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
              groupBy={groupBy}
              extraChains={extraChains}
              extraStates={extraStates}
              onCrossFilterChain={onCrossFilterChain}
              onCrossFilterState={onCrossFilterState}
              onOpenProofPack={onOpenProofPack}
            />
          ) : (
            <RepeatVisitBody
              tenantId={tenantId}
              startDate={startDate}
              endDate={endDate}
            />
          )}
        </Suspense>
      </ErrorBoundary>
    </section>
  );
};

export interface SalesConversionVelocityRow {
  readonly cohortKey: string;
  readonly label: string;
  readonly visits: number;
  readonly unitsSold: number;
  readonly conversionPct?: number | null;
}

export const SalesConversionVelocityView: React.FC<{
  rows: ReadonlyArray<SalesConversionVelocityRow>;
  totalUnitsSold: number;
  overallConversionPct?: number | null;
  mode: "sold" | "conversion";
  onCrossFilterChain?: (chain: string) => void;
}> = ({
  rows: rawRows,
  totalUnitsSold,
  overallConversionPct = null,
  mode,
  onCrossFilterChain,
}) => {
  const [barMode, setBarMode] = useState<RankedDisplayMode>("absolute");
  const isConversion = mode === "conversion";

  const rows = useMemo(() => {
    const raw = [...rawRows];
    if (isConversion) {
      return raw
        .filter((r) => r.conversionPct != null)
        .sort((a, b) => (b.conversionPct ?? 0) - (a.conversionPct ?? 0))
        .slice(0, 12);
    }
    return raw
      .filter((r) => r.unitsSold > 0)
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 12);
  }, [rawRows, isConversion]);

  if (rows.length === 0) {
    return (
      <p className="text-sm py-4" style={META}>
        {isConversion
          ? "No conversion data available for retailers in this window yet."
          : "No unit sales recorded in this window yet."}
      </p>
    );
  }

  const blockTitle = isConversion
    ? "Conversion % by retailer"
    : "Units sold by retailer";

  const rankedRows = rows.map((r) => ({
    key: r.cohortKey || r.label,
    label: r.label,
    value: isConversion ? (r.conversionPct ?? 0) : r.unitsSold,
    sublabel: isConversion
      ? `${r.unitsSold.toLocaleString("en-US")} sold · ${r.visits} ${r.visits === 1 ? "demo" : "demos"}`
      : `${r.visits} ${r.visits === 1 ? "demo" : "demos"}${r.conversionPct != null ? ` · ${r.conversionPct.toFixed(1)}% conv` : ""}`,
  }));

  const sumSold = rows.reduce((s, r) => s + r.unitsSold, 0);
  const fullTotal = Math.max(totalUnitsSold, sumSold);

  return (
    <div className="space-y-4">
      <ChartBlock
        title={blockTitle}
        headline={
          <p className="text-xs m-0 tab-num" style={META}>
            {isConversion
              ? `${rows.length} ${cohortNoun("retailer", rows.length)} ranked by retail conversion rate${
                  overallConversionPct != null
                    ? ` · ${overallConversionPct.toFixed(1)}% overall`
                    : ""
                }`
              : `${totalUnitsSold.toLocaleString("en-US")} total units sold across ${rows.length} top ${cohortNoun("retailer", rows.length)}`}
            {onCrossFilterChain ? " · Click a retailer to filter the report" : ""}
          </p>
        }
        categoryHeader="Retailer"
        valueHeader={isConversion ? "Conversion %" : "Units sold"}
        secondaryHeader="Demos"
        tableRows={rows.map((r) => ({
          label: r.label,
          value: isConversion ? (r.conversionPct ?? 0) : r.unitsSold,
          secondary: `${r.visits} demos`,
        }))}
        headerAction={
          !isConversion ? (
            <RankedBarModeToggle
              mode={barMode}
              onChange={setBarMode}
              ariaLabel={`${blockTitle} display mode`}
            />
          ) : null
        }
        height={240}
        autoHeight
      >
        <RankedBarList
          rows={rankedRows}
          total={isConversion ? undefined : fullTotal}
          mode={isConversion ? "absolute" : barMode}
          nonAdditive={isConversion}
          ariaLabel={blockTitle}
          formatValue={
            isConversion
              ? (n) => `${n.toFixed(1)}%`
              : (n) => n.toLocaleString("en-US")
          }
          onRowSelect={
            onCrossFilterChain
              ? (row) => onCrossFilterChain(row.label)
              : undefined
          }
        />
      </ChartBlock>
      <div className="flex justify-end">
        <a
          href="#report-cohorts"
          className="text-xs font-medium no-underline hover:underline"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          View full Cohort Matrix &amp; Repeat-Visit Curve ↓
        </a>
      </div>
    </div>
  );
};

export const SalesConversionVelocityPanel: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  mode: "sold" | "conversion";
  onCrossFilterChain?: (chain: string) => void;
}> = ({ tenantId, startDate, endDate, mode, onCrossFilterChain }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<CohortQueryType>(
    TenantCohortMatrixQuery,
    {
      tenantId,
      startDate,
      endDate,
      groupBy: "retailer",
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );

  return (
    <SalesConversionVelocityView
      rows={data.tenantCohortMatrix?.rows ?? []}
      totalUnitsSold={data.tenantCohortMatrix?.totalUnitsSold ?? 0}
      overallConversionPct={data.tenantCohortMatrix?.overallConversionPct ?? null}
      mode={mode}
      onCrossFilterChain={onCrossFilterChain}
    />
  );
};

export default CohortAndRepeatSection;

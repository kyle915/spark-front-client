import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Link, useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import {
  evidenceBadgeMeta,
  filterAndSortDemoCostRollups,
  filterAndSortDemoCostVisits,
  formatDemoSpendBrief,
  formatHonestMoney,
  settlementBadgeMeta,
  summarizeDemoCostRollups,
  type CostEvidenceKind,
  type CostSettlementKind,
  type DemoCostRollupSortKey,
  type DemoCostVisitSortKey,
} from "./pilotHelpers";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  HelpCircle,
  Plus,
  Search,
  SlidersHorizontal,
  Split,
  Trash2,
} from "lucide-react";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { PlanGateCallout } from "./PlanGateCallout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import {
  BUDGET_PNL_SUBTABS,
  REPORTS_HUB_TABS,
  type HubTabItem,
} from "@/shared/sparkHubNav";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { useAuthStore } from "@/store/authStore";
import {
  normalizeSharedPeriod,
  periodToPilotPeriodKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import useSparkRole from "@/hooks/useSparkRole";
import {
  shouldShowMultiAgencySidebarLinks,
  type WorkspaceCapabilitySnapshot,
} from "@/layout/clientSidebarNav";
import { SidebarWorkspaceCapabilitiesQuery } from "@/api/queries/SidebarWorkspaceCapabilitiesQuery";
import type { SidebarWorkspaceCapabilitiesQuery as SidebarWorkspaceCapabilitiesQueryType } from "@api/queries/__generated__/SidebarWorkspaceCapabilitiesQuery.graphql";
import {
  matchesTerritoryScope,
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import PilotPeriodBar from "./PilotPeriodBar";
import { resolvePilotPeriod, type PilotRangeKey } from "./pilotPeriodFilter";
import { PilotQueriesDemoCostsPageQuery } from "@/api/queries/PilotQueriesDemoCostsPageQuery";
import {
  PilotMutationsUpsertAgreementMutation,
  PilotMutationsUpsertCostLineMutation,
} from "@/api/mutations/PilotDemoCostsMutations";
import { PilotMutationsLinkCostEvidenceMutation } from "@/api/mutations/PilotMutationsLinkCostEvidenceMutation";
import { PilotMutationsAllocateSharedCostMutation } from "@/api/mutations/PilotMutationsAllocateSharedCostMutation";
import type { PilotQueriesDemoCostsPageQuery as CostsQueryType } from "@/api/queries/__generated__/PilotQueriesDemoCostsPageQuery.graphql";
import type { PilotMutationsUpsertAgreementMutation as AgreementMutationType } from "@/api/mutations/__generated__/PilotMutationsUpsertAgreementMutation.graphql";
import type { PilotMutationsUpsertCostLineMutation as CostLineMutationType } from "@/api/mutations/__generated__/PilotMutationsUpsertCostLineMutation.graphql";
import type { PilotMutationsLinkCostEvidenceMutation as LinkEvidenceMutationType } from "@/api/mutations/__generated__/PilotMutationsLinkCostEvidenceMutation.graphql";
import type { PilotMutationsAllocateSharedCostMutation as AllocateSharedCostType } from "@/api/mutations/__generated__/PilotMutationsAllocateSharedCostMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN_STYLE = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

const FEE_BASE_OPTIONS = [
  { key: "product", label: "Product purchases" },
  { key: "demo_fee", label: "Demo fee" },
  { key: "supplies", label: "Supplies" },
  { key: "travel_parking_tolls", label: "Travel / parking" },
] as const;

const GROUP_BY_LABELS: Record<string, string> = {
  store: "Store",
  program: "Program",
  provider: "Provider",
  month: "Month",
};

export const DemoCostsSkeleton: React.FC = () => (
  <div
    data-testid="demo-costs-skeleton"
    aria-busy="true"
    aria-label="Loading demo costs"
    className="space-y-6 w-full"
  >
    {/* Cost Rollups card skeleton */}
    <div className="spark-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="skeleton-block h-5 w-36 rounded" />
        <div className="flex flex-wrap items-center gap-2">
          <div className="skeleton-block h-8 w-56 rounded-lg" />
          <div className="skeleton-block h-8 w-40 rounded-lg" />
          <div className="skeleton-block h-8 w-28 rounded-lg" />
        </div>
      </div>
      <div
        className="rounded-lg overflow-hidden"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-4 px-3 py-3"
            style={{
              borderTop: row > 0 ? "1px solid var(--spark-border)" : undefined,
            }}
          >
            <div className="skeleton-block h-4 w-44 rounded" />
            <div className="skeleton-block h-4 w-24 rounded hidden sm:block" />
            <div className="skeleton-block h-4 w-20 rounded" />
            <div className="skeleton-block h-4 w-20 rounded" />
            <div className="skeleton-block h-4 w-16 rounded hidden md:block" />
          </div>
        ))}
      </div>
    </div>

    {/* Compact finance tools bar skeleton */}
    <div className="spark-card px-4 py-3 flex items-center justify-between gap-3">
      <div className="skeleton-block h-4 w-56 rounded" />
      <div className="skeleton-block h-7 w-28 rounded-lg" />
    </div>

    {/* Visit Cost Ledger card skeleton */}
    <div className="spark-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="skeleton-block h-5 w-52 rounded" />
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-8 w-48 rounded-lg" />
          <div className="skeleton-block h-8 w-32 rounded-lg" />
        </div>
      </div>
      {[0, 1, 2].map((card) => (
        <div
          key={card}
          className="rounded-xl p-4 space-y-2.5"
          style={{ border: "1px solid var(--spark-border)" }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="skeleton-block h-4 w-56 rounded" />
            <div className="flex items-center gap-2">
              <div className="skeleton-block h-5 w-16 rounded-md" />
              <div className="skeleton-block h-5 w-20 rounded-md" />
              <div className="skeleton-block h-5 w-16 rounded" />
            </div>
          </div>
          <div className="skeleton-block h-3 w-64 rounded" />
        </div>
      ))}
    </div>
  </div>
);

const CostMetricExplainer: React.FC<{
  id: string;
  term: string;
  summary: string;
  formula?: string;
}> = ({ id, term, summary, formula }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-flex items-center">
      <button
        type="button"
        data-testid={`demo-costs-explainer-${id}`}
        aria-label={`Explain ${term}`}
        aria-expanded={open}
        aria-controls={`demo-costs-explainer-popover-${id}`}
        title={`${term}: ${summary}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center rounded-full p-0.5 cursor-pointer bg-transparent border-0 transition-colors hover:text-[var(--spark-text)]"
        style={META}
      >
        <HelpCircle size={14} strokeWidth={1.85} aria-hidden="true" />
      </button>
      {open ? (
        <div
          id={`demo-costs-explainer-popover-${id}`}
          data-testid={`demo-costs-explainer-popover-${id}`}
          role="note"
          className="absolute left-0 top-full mt-1.5 z-40 w-72 sm:w-80 rounded-xl p-3 text-left text-xs leading-relaxed font-normal normal-case tracking-normal"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2, 0 8px 24px rgba(0, 0, 0, 0.16))",
            color: "var(--spark-text-secondary)",
          }}
        >
          <p
            className="font-semibold m-0 mb-1"
            style={{ color: "var(--spark-text)" }}
          >
            {term}
          </p>
          <p className="m-0">{summary}</p>
          {formula ? (
            <p
              className="mono text-[11px] m-0 mt-1.5 pt-1.5"
              style={{
                color: "var(--spark-text-meta)",
                borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              {formula}
            </p>
          ) : null}
        </div>
      ) : null}
    </span>
  );
};

function downloadDemoCostsCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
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

const DemoCostsBody: React.FC<{
  scope: ActiveTerritoryScope;
  groupBy: string;
  setGroupBy: (g: string) => void;
  periodStart: string | null;
  periodEnd: string | null;
  fetchKey: string | number;
  bump: () => void;
}> = ({
  scope,
  groupBy,
  setGroupBy,
  periodStart,
  periodEnd,
  fetchKey,
  bump,
}) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<CostsQueryType>(
    PilotQueriesDemoCostsPageQuery,
    {
      groupBy,
      periodStart,
      periodEnd,
      providerUuid: null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const ws = data?.workspaceOverview;
  const dash = data?.brandCostDashboard;
  const visits = useMemo(() => {
    const allVisits = data?.canonicalVisits ?? [];
    return scope.active
      ? allVisits.filter((v) =>
          matchesTerritoryScope(scope, {
            market: v.market,
            retailer: v.chainLabel,
            storeLabel: v.storeLabel,
          }),
        )
      : allVisits;
  }, [data?.canonicalVisits, scope]);

  const [commitAgreement, savingAgreement] = useMutation<AgreementMutationType>(
    PilotMutationsUpsertAgreementMutation,
  );
  const [commitCostLine, savingLine] = useMutation<CostLineMutationType>(
    PilotMutationsUpsertCostLineMutation,
  );
  const [commitLinkEvidence, linkingEvidence] =
    useMutation<LinkEvidenceMutationType>(PilotMutationsLinkCostEvidenceMutation);
  const [commitAllocateShared, allocatingShared] =
    useMutation<AllocateSharedCostType>(
      PilotMutationsAllocateSharedCostMutation,
    );
  const [linkingLineUuid, setLinkingLineUuid] = useState<string | null>(null);
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [evidenceLabel, setEvidenceLabel] = useState("Receipt proof");

  // Co-activation shared cost allocation state
  const [splitTotal, setSplitTotal] = useState("");
  const [splitCategory, setSplitCategory] = useState("demo_fee");
  const [splitMode, setSplitMode] = useState<"percentage" | "amount">(
    "percentage",
  );
  const [splitProviderUuid, setSplitProviderUuid] = useState("");
  const [splitDescription, setSplitDescription] = useState("");
  const [splitRows, setSplitRows] = useState<
    Array<{ id: string; visitUuid: string; value: string; customUuid?: boolean }>
  >(() => [
    { id: "row-1", visitUuid: visits[0]?.uuid ?? "", value: "50" },
    { id: "row-2", visitUuid: visits[1]?.uuid ?? "", value: "50" },
  ]);
  const [splitError, setSplitError] = useState<string | null>(null);

  const [agProviderUuid, setAgProviderUuid] = useState(
    ws?.providers[0]?.uuid ?? "",
  );
  const [agName, setAgName] = useState("Standard Retail Rate Card");
  const [agDemoFee, setAgDemoFee] = useState("225.00");
  const [agAdminPct, setAgAdminPct] = useState("10.00");
  const [agBases, setAgBases] = useState<string[]>(["product"]);

  const [lineVisitUuid, setLineVisitUuid] = useState(visits[0]?.uuid ?? "");
  const [lineCat, setLineCat] = useState("demo_fee");
  const [lineAmount, setLineAmount] = useState("");
  const [lineSettlement, setLineSettlement] = useState("invoiced");
  const [lineDesc, setLineDesc] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [rollupQuery, setRollupQuery] = useState("");
  const [rollupSortKey, setRollupSortKey] = useState<DemoCostRollupSortKey | null>(
    null,
  );
  const [rollupSortDir, setRollupSortDir] = useState<"asc" | "desc">("desc");
  const [visitQuery, setVisitQuery] = useState("");
  const [visitSortKey, setVisitSortKey] = useState<DemoCostVisitSortKey>("date");
  const [visitSortDir, setVisitSortDir] = useState<"asc" | "desc">("desc");
  const [briefCopied, setBriefCopied] = useState(false);
  const [financeToolsOpen, setFinanceToolsOpen] = useState(false);
  const [financeTab, setFinanceTab] = useState<
    "rate_cards" | "cost_line" | "split_cost"
  >(() => (ws?.canEditFinance ? "rate_cards" : "split_cost"));

  const visibleRollups = useMemo(
    () =>
      filterAndSortDemoCostRollups(dash?.rollups ?? [], {
        query: rollupQuery,
        sortKey: rollupSortKey,
        sortDir: rollupSortDir,
      }),
    [dash?.rollups, rollupQuery, rollupSortKey, rollupSortDir],
  );

  const rollupSummary = useMemo(
    () => summarizeDemoCostRollups(visibleRollups),
    [visibleRollups],
  );

  const { maxTotalBrandCost, maxSupportedCost } = useMemo(() => {
    let totalMax = 0;
    let supportedMax = 0;
    for (const r of visibleRollups) {
      const tot = Number(r.totalCost ?? r.knownTotalCost ?? 0);
      if (Number.isFinite(tot) && tot > totalMax) totalMax = tot;
      const sup = Number(r.supportedCost ?? 0);
      if (Number.isFinite(sup) && sup > supportedMax) supportedMax = sup;
    }
    return { maxTotalBrandCost: totalMax, maxSupportedCost: supportedMax };
  }, [visibleRollups]);

  const visibleVisits = useMemo(
    () =>
      filterAndSortDemoCostVisits(visits, {
        query: visitQuery,
        sortKey: visitSortKey,
        sortDir: visitSortDir,
      }),
    [visits, visitQuery, visitSortKey, visitSortDir],
  );

  const toggleRollupSort = (key: DemoCostRollupSortKey) => {
    if (rollupSortKey === key) {
      setRollupSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setRollupSortKey(key);
      setRollupSortDir(key === "label" ? "asc" : "desc");
    }
  };
  const rollupSortArrow = (key: DemoCostRollupSortKey) =>
    rollupSortKey === key ? (rollupSortDir === "asc" ? " ↑" : " ↓") : "";
  const rollupAriaSort = (
    key: DemoCostRollupSortKey,
  ): "ascending" | "descending" | "none" =>
    rollupSortKey === key
      ? rollupSortDir === "asc"
        ? "ascending"
        : "descending"
      : "none";

  if (!ws || !dash) {
    return <DemoCostsSkeleton />;
  }

  const activeFinanceTab = ws.canEditFinance ? financeTab : "split_cost";

  const toggleFeeBase = (base: string) => {
    setAgBases((prev) =>
      prev.includes(base) ? prev.filter((b) => b !== base) : [...prev, base],
    );
  };

  return (
    <div className="space-y-6 w-full">
      {dash.planGated ? (
        <PlanGateCallout
          title="Actual Demo Costs & Rate Card Reconciliation"
          message={dash.planUpgradeMessage}
          requiredPlan={dash.requiredPlan}
        />
      ) : null}

      {banner && (
        <div
          className="p-3 rounded-lg text-xs font-medium"
          style={OK_BANNER_STYLE}
        >
          {banner}
        </div>
      )}

      {/* Rollup Table */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5">
            <h2 className="display text-lg font-bold">Cost Rollups</h2>
            <CostMetricExplainer
              id="supported-vs-known"
              term="Supported Cost vs. Known + Unknown Cost"
              summary="Supported Cost counts only visits whose cost lines are backed by invoices, receipts, or contracted rate cards. When any visit is still missing a cost line, Total Brand Cost shows 'Known + Unknown' instead of understating your spend."
              formula="Total Brand Cost = Known logged lines (+ Unknown when incomplete visits > 0)"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="pill-group" role="group" aria-label="Group demo costs by">
              {(["store", "program", "provider", "month"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupBy(g)}
                  className={`pill-btn capitalize ${groupBy === g ? "on" : ""}`}
                >
                  By {g}
                </button>
              ))}
            </div>
            {dash.rollups.length > 0 ? (
              <>
                <div className="relative">
                  <Search
                    size={12}
                    aria-hidden="true"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={META}
                  />
                  <input
                    type="search"
                    data-testid="demo-costs-rollup-search"
                    value={rollupQuery}
                    onChange={(e) => setRollupQuery(e.target.value)}
                    placeholder={`Filter ${GROUP_BY_LABELS[groupBy]?.toLowerCase() ?? groupBy}s…`}
                    aria-label="Filter cost rollups"
                    className="rounded-lg pl-7 pr-2.5 py-1.5 text-xs"
                    style={{ ...FIELD_STYLE, width: 170 }}
                  />
                </div>
                <button
                  type="button"
                  data-testid="demo-costs-copy-brief-btn"
                  onClick={() => {
                    const periodLabel =
                      periodStart && periodEnd
                        ? `${periodStart} to ${periodEnd}`
                        : "All time";
                    const brief = formatDemoSpendBrief({
                      brandName: ws.tenantName || "Brand",
                      groupByLabel: GROUP_BY_LABELS[groupBy] ?? groupBy,
                      periodLabel,
                      rollups: visibleRollups,
                    });
                    void navigator.clipboard
                      ?.writeText(brief)
                      .then(() => {
                        setBriefCopied(true);
                        setBanner("Spend & reconciliation brief copied to clipboard.");
                        window.setTimeout(() => setBriefCopied(false), 2200);
                      })
                      .catch(() => {
                        setBanner("Could not copy spend brief.");
                      });
                  }}
                  className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {briefCopied ? (
                    <Check size={12.5} aria-hidden="true" />
                  ) : (
                    <Copy size={12.5} aria-hidden="true" />
                  )}
                  <span>{briefCopied ? "Brief copied" : "Copy Spend Brief"}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadDemoCostsCsv(
                      `demo-costs-${groupBy}-${periodStart || "all"}-to-${periodEnd || "now"}.csv`,
                      [
                        GROUP_BY_LABELS[groupBy] ?? groupBy,
                        "Visits",
                        "Complete Visits",
                        "Incomplete Visits",
                        "Total Brand Cost ($)",
                        "Known Cost ($)",
                        "Supported Cost ($)",
                        "Invoiced ($)",
                        "Paid ($)",
                        "Cost / Sample ($)",
                        "Cost / Observed Unit ($)",
                      ],
                      visibleRollups.map((r) => [
                        r.label,
                        r.visitCount,
                        r.completeVisitCount,
                        r.incompleteVisitCount,
                        r.totalCost ?? "",
                        r.knownTotalCost,
                        r.supportedCost,
                        r.invoicedCost,
                        r.paidCost,
                        r.costPerSample ?? "",
                        r.costPerObservedUnit ?? "",
                      ]),
                    )
                  }
                  className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={12.5} aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </>
            ) : null}
          </div>
        </div>

        {dash.rollups.length === 0 ? (
          <p className="text-xs" style={META}>
            No canonical visits in range yet.
          </p>
        ) : visibleRollups.length === 0 ? (
          <p className="text-xs" style={META}>
            No cost rollups match "{rollupQuery}".
          </p>
        ) : (
          <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead
                className="sticky top-0 z-[2]"
                style={{
                  background: "var(--spark-surface-2)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <tr style={META}>
                  <th
                    className="py-2 pr-3 pl-2 sticky left-0 z-[3]"
                    style={{ background: "var(--spark-surface-2)" }}
                    aria-sort={rollupAriaSort("label")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("label")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      {GROUP_BY_LABELS[groupBy] ?? groupBy}
                      {rollupSortArrow("label")}
                    </button>
                  </th>
                  <th className="py-2 pr-3" aria-sort={rollupAriaSort("visits")}>
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("visits")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Visits (Complete / Incomplete){rollupSortArrow("visits")}
                    </button>
                  </th>
                  <th
                    className="py-2 pr-3"
                    aria-sort={rollupAriaSort("total_cost")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("total_cost")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Total Brand Cost{rollupSortArrow("total_cost")}
                    </button>
                  </th>
                  <th
                    className="py-2 pr-3"
                    aria-sort={rollupAriaSort("supported_cost")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("supported_cost")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Supported Cost{rollupSortArrow("supported_cost")}
                    </button>
                  </th>
                  <th
                    className="py-2 pr-3"
                    aria-sort={rollupAriaSort("settled_cost")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("settled_cost")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Invoiced / Paid{rollupSortArrow("settled_cost")}
                    </button>
                  </th>
                  <th
                    className="py-2 pr-3"
                    aria-sort={rollupAriaSort("cost_per_sample")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("cost_per_sample")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Cost / Sample{rollupSortArrow("cost_per_sample")}
                    </button>
                  </th>
                  <th
                    className="py-2 text-right"
                    aria-sort={rollupAriaSort("cost_per_unit")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRollupSort("cost_per_unit")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Cost / Observed Unit{rollupSortArrow("cost_per_unit")}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRollups.map((r) => {
                  const totalCostVal = Number(r.totalCost ?? r.knownTotalCost ?? 0);
                  const supportedCostVal = Number(r.supportedCost ?? 0);
                  const totalBarPct = computeMicroBarPct(
                    totalCostVal,
                    maxTotalBrandCost,
                  );
                  const supportedBarPct = computeMicroBarPct(
                    supportedCostVal,
                    maxSupportedCost,
                  );
                  const isLowSample = r.visitCount > 0 && r.visitCount < 3;
                  return (
                    <tr
                      key={r.key}
                      style={{ borderTop: "1px solid var(--spark-border)" }}
                    >
                      <td
                        className="py-2.5 pr-3 pl-2 font-semibold sticky left-0 z-[1]"
                        style={{ background: "var(--spark-surface)" }}
                      >
                        {groupBy === "store" ? (
                          <button
                            type="button"
                            onClick={() =>
                              openStoreSheet({
                                storeKey: r.key,
                                storeName: r.label,
                                fallbackTitle: r.label,
                              })
                            }
                            className="font-semibold text-left hover:underline cursor-pointer"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {r.label}
                          </button>
                        ) : (
                          r.label
                        )}
                      </td>
                      <td className="py-2.5 pr-3 tab-num">
                        {r.visitCount} ({r.completeVisitCount} ok /{" "}
                        {r.incompleteVisitCount} inc)
                      </td>
                      <td className="py-2.5 pr-3 tab-num font-semibold">
                        <div className="relative py-1 px-1.5">
                          {totalBarPct > 0 ? (
                            <span
                              aria-hidden="true"
                              data-magnitude-bar="total-cost"
                              className="pointer-events-none absolute inset-y-1 left-0 rounded-sm"
                              style={{
                                width: `${totalBarPct}%`,
                                background: "rgba(var(--spark-ink-rgb), 0.06)",
                              }}
                            />
                          ) : null}
                          <span className="relative z-[1]">
                            {r.totalCost != null
                              ? formatHonestMoney(r.totalCost, {
                                  isConfirmedZero: true,
                                })
                              : `${formatHonestMoney(r.knownTotalCost, { isConfirmedZero: true })} + Unknown`}
                          </span>
                        </div>
                      </td>
                      <td
                        className="py-2.5 pr-3 tab-num font-semibold"
                        style={{ color: "var(--spark-ok-ink)" }}
                      >
                        <div className="relative py-1 px-1.5">
                          {supportedBarPct > 0 ? (
                            <span
                              aria-hidden="true"
                              data-magnitude-bar="supported-cost"
                              className="pointer-events-none absolute inset-y-1 left-0 rounded-sm"
                              style={{
                                width: `${supportedBarPct}%`,
                                background: "rgba(var(--spark-ink-rgb), 0.06)",
                              }}
                            />
                          ) : null}
                          <span className="relative z-[1]">
                            {formatHonestMoney(r.supportedCost, {
                              isConfirmedZero: true,
                            })}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 tab-num" style={META}>
                        ${r.invoicedCost} / ${r.paidCost}
                      </td>
                      <td className="py-2.5 pr-3 tab-num">
                        <div>
                          {r.costPerSample ? `$${r.costPerSample}` : "Withheld"}
                        </div>
                        {isLowSample ? (
                          <div
                            data-testid="demo-costs-low-sample-caption"
                            className="text-[11px] font-normal mt-0.5"
                            style={META}
                            title="Low sample size (fewer than 3 visits)"
                          >
                            Low sample · n={r.visitCount}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 text-right tab-num">
                        <div>
                          {r.costPerObservedUnit
                            ? `$${r.costPerObservedUnit}`
                            : "Withheld"}
                        </div>
                        {isLowSample ? (
                          <div
                            className="text-[11px] font-normal mt-0.5"
                            style={META}
                            title="Low sample size (fewer than 3 visits)"
                          >
                            Low sample · n={r.visitCount}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot
                className="sticky bottom-0 z-[2]"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "2px solid var(--spark-border)",
                }}
              >
                <tr className="font-semibold">
                  <td
                    className="py-2.5 pr-3 pl-2 sticky left-0 z-[3]"
                    style={{ background: "var(--spark-surface-2)" }}
                  >
                    Filtered totals ({rollupSummary.rowCount})
                  </td>
                  <td className="py-2.5 pr-3 tab-num">
                    {rollupSummary.visitCount} ({rollupSummary.completeVisitCount} ok /{" "}
                    {rollupSummary.incompleteVisitCount} inc)
                  </td>
                  <td className="py-2.5 pr-3 tab-num">
                    {rollupSummary.hasAnyIncomplete
                      ? `${formatHonestMoney(rollupSummary.knownTotalCost.toFixed(2), { isConfirmedZero: true })} + Unknown`
                      : formatHonestMoney(rollupSummary.knownTotalCost.toFixed(2), {
                          isConfirmedZero: true,
                        })}
                  </td>
                  <td
                    className="py-2.5 pr-3 tab-num"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    {formatHonestMoney(rollupSummary.supportedCost.toFixed(2), {
                      isConfirmedZero: true,
                    })}
                  </td>
                  <td className="py-2.5 pr-3 tab-num" style={META}>
                    {formatHonestMoney(rollupSummary.invoicedCost.toFixed(2), {
                      isConfirmedZero: true,
                    })}{" "}
                    /{" "}
                    {formatHonestMoney(rollupSummary.paidCost.toFixed(2), {
                      isConfirmedZero: true,
                    })}
                  </td>
                  <td className="py-2.5 pr-3" />
                  <td className="py-2.5 text-right" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Compact Tabbed Disclosure for Finance Editing Tools (collapsed by default) */}
      {(ws.canEditFinance || ws.isBrandAdmin) && (
        <section className="spark-card px-4 py-3 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              data-testid="demo-costs-finance-tools-toggle"
              aria-expanded={financeToolsOpen}
              onClick={() => setFinanceToolsOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer bg-transparent border-0 p-0 text-left"
              style={{ color: "var(--spark-text)" }}
            >
              {financeToolsOpen ? (
                <ChevronDown size={14} aria-hidden="true" style={META} />
              ) : (
                <ChevronRight size={14} aria-hidden="true" style={META} />
              )}
              <SlidersHorizontal size={13.5} aria-hidden="true" style={META} />
              <span>Finance &amp; rate-card tools</span>
              <span className="font-normal" style={META}>
                · Rate Cards, Cost Lines &amp; Shared Splits
              </span>
            </button>
            <button
              type="button"
              onClick={() => setFinanceToolsOpen((prev) => !prev)}
              className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer"
            >
              {financeToolsOpen ? "Hide tools" : "Open tools"}
            </button>
          </div>

          {financeToolsOpen ? (
            <div className="space-y-4 pt-3" style={{ borderTop: "1px solid var(--spark-border)" }}>
              <div
                className="pill-group"
                role="tablist"
                aria-label="Finance editing tools"
              >
                {ws.canEditFinance ? (
                  <>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFinanceTab === "rate_cards"}
                      onClick={() => setFinanceTab("rate_cards")}
                      className={`pill-btn ${activeFinanceTab === "rate_cards" ? "on" : ""}`}
                    >
                      Rate Cards
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFinanceTab === "cost_line"}
                      onClick={() => setFinanceTab("cost_line")}
                      className={`pill-btn ${activeFinanceTab === "cost_line" ? "on" : ""}`}
                    >
                      Record Cost Line
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFinanceTab === "split_cost"}
                  onClick={() => setFinanceTab("split_cost")}
                  className={`pill-btn ${activeFinanceTab === "split_cost" ? "on" : ""}`}
                >
                  Split Shared Cost
                </button>
              </div>

              {ws.canEditFinance && activeFinanceTab === "rate_cards" ? (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!agProviderUuid) return;
                    commitAgreement({
                      variables: {
                        providerUuid: agProviderUuid,
                        name: agName.trim(),
                        contractedDemoFee: agDemoFee.trim() || null,
                        includedHours: "4.00",
                        extraHourRate: "45.00",
                        mileageRate: "0.67",
                        adminFeePercent: agAdminPct.trim() || "0.00",
                        adminFeeBases: agBases,
                        taxPercent: "0.00",
                      },
                      onCompleted: (r) => {
                        if (r.upsertProviderAgreement.ok) {
                          setBanner("Saved provider rate card & admin fee base rules.");
                          bump();
                        } else {
                          setBanner(r.upsertProviderAgreement.error ?? "Save failed.");
                        }
                      },
                    });
                  }}
                >
                  <h2 className="display text-base font-bold">
                    Provider Rate Card &amp; Fee Base Rules
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <select
                      required
                      value={agProviderUuid}
                      onChange={(e) => setAgProviderUuid(e.target.value)}
                      className="px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    >
                      <option value="">Select agency…</option>
                      {ws.providers.map((p) => (
                        <option key={p.uuid} value={p.uuid}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      value={agName}
                      onChange={(e) => setAgName(e.target.value)}
                      placeholder="Agreement name"
                      className="px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    />
                    <label className="space-y-1">
                      <span style={META}>Contracted Demo Fee ($)</span>
                      <input
                        value={agDemoFee}
                        onChange={(e) => setAgDemoFee(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg tab-num"
                        style={FIELD_STYLE}
                      />
                    </label>
                    <label className="space-y-1">
                      <span style={META}>Admin / Service Fee (%)</span>
                      <input
                        value={agAdminPct}
                        onChange={(e) => setAgAdminPct(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg tab-num"
                        style={FIELD_STYLE}
                      />
                    </label>
                  </div>
                  <div className="text-xs space-y-1">
                    <span style={META}>Apply Admin Fee ONLY to Selected Bases:</span>
                    <div className="flex flex-wrap gap-3 pt-1">
                      {FEE_BASE_OPTIONS.map((opt) => (
                        <label key={opt.key} className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={agBases.includes(opt.key)}
                            onChange={() => toggleFeeBase(opt.key)}
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingAgreement}
                    className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
                    style={PRIMARY_BTN_STYLE}
                  >
                    Save Agreement Rules
                  </button>
                </form>
              ) : null}

              {ws.canEditFinance && activeFinanceTab === "cost_line" ? (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!lineVisitUuid) return;
                    const trimmedAmt = lineAmount.trim();
                    commitCostLine({
                      variables: {
                        visitUuid: lineVisitUuid,
                        category: lineCat,
                        sourceType: "invoice_line",
                        amount: trimmedAmt || null,
                        isConfirmedZero: trimmedAmt === "0" || trimmedAmt === "0.00",
                        description: lineDesc.trim(),
                        settlementStatus: lineSettlement,
                        evidenceStatus: null,
                        providerUuid: null,
                      },
                      onCompleted: (r) => {
                        if (r.upsertBrandCostLine.ok) {
                          setLineAmount("");
                          setLineDesc("");
                          setBanner("Recorded cost line & recomputed visit summary.");
                          bump();
                        } else {
                          setBanner(r.upsertBrandCostLine.error ?? "Failed to save cost line.");
                        }
                      },
                    });
                  }}
                >
                  <h2 className="display text-base font-bold">
                    Record Brand Cost Line on Visit
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <select
                      required
                      value={lineVisitUuid}
                      onChange={(e) => setLineVisitUuid(e.target.value)}
                      className="sm:col-span-2 px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    >
                      <option value="">Select visit…</option>
                      {visits.map((v) => (
                        <option key={v.uuid} value={v.uuid}>
                          {v.storeLabel} · {v.visitDate} ({v.shiftKey})
                        </option>
                      ))}
                    </select>
                    <select
                      value={lineCat}
                      onChange={(e) => setLineCat(e.target.value)}
                      className="px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    >
                      <option value="demo_fee">Demo fee</option>
                      <option value="extra_hours">Extra hours</option>
                      <option value="product">Product purchase</option>
                      <option value="supplies">Supplies</option>
                      <option value="travel_parking_tolls">Parking / tolls</option>
                      <option value="mileage">Mileage</option>
                      <option value="credit_deduction">Credit / deduction (-)</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={lineAmount}
                      onChange={(e) => setLineAmount(e.target.value)}
                      placeholder="Amount $ (leave blank if unknown)"
                      className="px-3 py-2 rounded-lg tab-num"
                      style={FIELD_STYLE}
                    />
                    <select
                      value={lineSettlement}
                      onChange={(e) => setLineSettlement(e.target.value)}
                      className="px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    >
                      <option value="estimated">Estimated</option>
                      <option value="invoiced">Invoiced</option>
                      <option value="paid">Paid</option>
                    </select>
                    <input
                      value={lineDesc}
                      onChange={(e) => setLineDesc(e.target.value)}
                      placeholder="Invoice # or note"
                      className="px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingLine}
                    className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
                    style={PRIMARY_BTN_STYLE}
                  >
                    + Add Cost Line
                  </button>
                </form>
              ) : null}

              {activeFinanceTab === "split_cost" ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="display text-base font-bold flex items-center gap-2">
                        <Split size={15} aria-hidden="true" />
                        <span>Allocate Shared Co-Activation Cost</span>
                      </h2>
                      <p className="text-xs mt-0.5" style={META}>
                        Split a shared demo fee, travel expense, or supply invoice across multiple visits by percentage or exact dollar share. Each brand only ever sees its own allocated cost line.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const count = Math.max(1, splitRows.length);
                        if (splitMode === "percentage") {
                          const base = Math.floor(10000 / count) / 100;
                          const remainder = Number((100 - base * count).toFixed(2));
                          setSplitRows((prev) =>
                            prev.map((row, idx) => ({
                              ...row,
                              value: (idx === 0 ? base + remainder : base).toFixed(2),
                            })),
                          );
                        } else {
                          const total = Number.parseFloat(splitTotal);
                          if (!Number.isFinite(total) || total <= 0) return;
                          const cents = Math.round(total * 100);
                          const each = Math.floor(cents / count);
                          const rem = cents - each * count;
                          setSplitRows((prev) =>
                            prev.map((row, idx) => ({
                              ...row,
                              value: ((each + (idx === 0 ? rem : 0)) / 100).toFixed(2),
                            })),
                          );
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                      style={FIELD_STYLE}
                    >
                      Split evenly
                    </button>
                  </div>

                  <form
                    className="space-y-3 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setSplitError(null);
                      const totalNum = Number.parseFloat(splitTotal);
                      if (!Number.isFinite(totalNum) || totalNum <= 0) {
                        setSplitError("Enter a positive total shared cost amount.");
                        return;
                      }
                      const cleaned = splitRows
                        .map((r) => ({
                          visitUuid: r.visitUuid.trim(),
                          num: Number.parseFloat(r.value),
                        }))
                        .filter((r) => r.visitUuid.length > 0);
                      if (cleaned.length < 1) {
                        setSplitError("Select or enter at least one target visit UUID.");
                        return;
                      }
                      if (cleaned.some((r) => !Number.isFinite(r.num) || r.num <= 0)) {
                        setSplitError(
                          splitMode === "percentage"
                            ? "Every row needs a positive percentage share."
                            : "Every row needs a positive dollar share.",
                        );
                        return;
                      }
                      const sum = cleaned.reduce((acc, r) => acc + r.num, 0);
                      if (splitMode === "percentage" && Math.abs(sum - 100) > 0.02) {
                        setSplitError(
                          `Percentages sum to ${sum.toFixed(2)}% — adjust so they total 100.00%.`,
                        );
                        return;
                      }
                      if (splitMode === "amount" && Math.abs(sum - totalNum) > 0.01) {
                        setSplitError(
                          `Allocated amounts sum to $${sum.toFixed(2)} — adjust so they equal $${totalNum.toFixed(2)}.`,
                        );
                        return;
                      }

                      const payload = cleaned.map((r) =>
                        splitMode === "percentage"
                          ? { visit_uuid: r.visitUuid, percentage: r.num.toFixed(2) }
                          : { visit_uuid: r.visitUuid, amount: r.num.toFixed(2) },
                      );

                      commitAllocateShared({
                        variables: {
                          totalAmount: totalNum.toFixed(2),
                          category: splitCategory,
                          allocationsJson: JSON.stringify(payload),
                          allocationMode: splitMode,
                          description: splitDescription.trim(),
                          providerUuid: splitProviderUuid || null,
                        },
                        onCompleted: (res, errors) => {
                          const out = res?.allocateSharedVisitCost;
                          if (errors?.length || !out?.ok) {
                            const msg =
                              out?.error ||
                              errors?.[0]?.message ||
                              "Could not allocate shared cost.";
                            setSplitError(msg);
                            return;
                          }
                          setSplitTotal("");
                          setSplitDescription("");
                          setBanner(
                            `Allocated $${totalNum.toFixed(2)} across ${cleaned.length} ${cleaned.length === 1 ? "visit" : "visits"}.`,
                          );
                          bump();
                        },
                        onError: (err) => {
                          setSplitError(err.message || "Could not allocate shared cost.");
                        },
                      });
                    }}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={splitTotal}
                        onChange={(e) => setSplitTotal(e.target.value)}
                        placeholder="Total shared $ (e.g. 450.00)"
                        className="px-3 py-2 rounded-lg tab-num"
                        style={FIELD_STYLE}
                      />
                      <select
                        aria-label="Shared cost category"
                        value={splitCategory}
                        onChange={(e) => setSplitCategory(e.target.value)}
                        className="px-3 py-2 rounded-lg"
                        style={FIELD_STYLE}
                      >
                        <option value="demo_fee">Demo fee</option>
                        <option value="product">Product purchases</option>
                        <option value="supplies">Supplies</option>
                        <option value="travel_parking_tolls">Travel / parking</option>
                        <option value="admin_fee">Admin fee</option>
                        <option value="other">Other</option>
                      </select>
                      <select
                        aria-label="Allocation mode"
                        value={splitMode}
                        onChange={(e) =>
                          setSplitMode(
                            e.target.value === "amount" ? "amount" : "percentage",
                          )
                        }
                        className="px-3 py-2 rounded-lg"
                        style={FIELD_STYLE}
                      >
                        <option value="percentage">Split by percentage (%)</option>
                        <option value="amount">Split by dollar amount ($)</option>
                      </select>
                      <select
                        aria-label="Provider for shared cost"
                        value={splitProviderUuid}
                        onChange={(e) => setSplitProviderUuid(e.target.value)}
                        className="px-3 py-2 rounded-lg"
                        style={FIELD_STYLE}
                      >
                        <option value="">Provider (optional)</option>
                        {ws.providers.map((p) => (
                          <option key={p.uuid} value={p.uuid}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <input
                      type="text"
                      value={splitDescription}
                      onChange={(e) => setSplitDescription(e.target.value)}
                      placeholder="Shared invoice / co-activation note (e.g. Co-demo split at Whole Foods Austin)"
                      className="w-full px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    />

                    <div className="space-y-2">
                      {splitRows.map((row, idx) => (
                        <div
                          key={row.id}
                          className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px_auto] gap-2 items-center"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {visits.length > 0 ? (
                              <select
                                aria-label={`Target visit ${idx + 1}`}
                                value={
                                  row.customUuid
                                    ? "__custom__"
                                    : visits.some((v) => v.uuid === row.visitUuid)
                                      ? row.visitUuid
                                      : row.visitUuid
                                        ? "__custom__"
                                        : ""
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSplitRows((prev) =>
                                    prev.map((item) =>
                                      item.id === row.id
                                        ? val === "__custom__"
                                          ? { ...item, customUuid: true, visitUuid: "" }
                                          : { ...item, customUuid: false, visitUuid: val }
                                        : item,
                                    ),
                                  );
                                }}
                                className="flex-1 min-w-0 px-3 py-2 rounded-lg"
                                style={FIELD_STYLE}
                              >
                                <option value="">Select visit…</option>
                                {visits.map((v) => (
                                  <option key={v.uuid} value={v.uuid}>
                                    {v.storeLabel} · {v.visitDate}
                                  </option>
                                ))}
                                <option value="__custom__">Enter visit UUID manually…</option>
                              </select>
                            ) : null}
                            {visits.length === 0 ||
                            row.customUuid ||
                            (row.visitUuid &&
                              !visits.some((v) => v.uuid === row.visitUuid)) ? (
                              <input
                                type="text"
                                value={row.visitUuid}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSplitRows((prev) =>
                                    prev.map((item) =>
                                      item.id === row.id
                                        ? { ...item, visitUuid: val }
                                        : item,
                                    ),
                                  );
                                }}
                                placeholder="Canonical visit UUID"
                                className="flex-1 min-w-0 px-3 py-2 rounded-lg mono"
                                style={FIELD_STYLE}
                              />
                            ) : null}
                          </div>

                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={row.value}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSplitRows((prev) =>
                                prev.map((item) =>
                                  item.id === row.id ? { ...item, value: val } : item,
                                ),
                              );
                            }}
                            placeholder={splitMode === "percentage" ? "%" : "$"}
                            className="px-3 py-2 rounded-lg tab-num"
                            style={FIELD_STYLE}
                          />

                          <button
                            type="button"
                            disabled={splitRows.length <= 1}
                            onClick={() =>
                              setSplitRows((prev) =>
                                prev.length > 1
                                  ? prev.filter((item) => item.id !== row.id)
                                  : prev,
                              )
                            }
                            aria-label={`Remove split row ${idx + 1}`}
                            className="p-2 rounded-lg cursor-pointer disabled:opacity-35"
                            style={FIELD_STYLE}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {splitError ? (
                      <p
                        role="alert"
                        className="text-xs font-semibold m-0"
                        style={{ color: "var(--spark-orange)" }}
                      >
                        {splitError}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setSplitRows((prev) => [
                            ...prev,
                            {
                              id: `row-${Date.now()}-${prev.length + 1}`,
                              visitUuid: "",
                              value: "",
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        style={FIELD_STYLE}
                      >
                        <Plus size={13} aria-hidden="true" />
                        <span>Add visit split</span>
                      </button>

                      <button
                        type="submit"
                        disabled={allocatingShared}
                        className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                        style={PRIMARY_BTN_STYLE}
                      >
                        {allocatingShared ? "Allocating…" : "Allocate Shared Cost"}
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      )}

      {/* Per-Visit Breakdown */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-lg font-bold tab-num">
            Visit-Level Cost Breakdown ({visibleVisits.length}
            {visitQuery.trim() ? ` of ${visits.length}` : ""})
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search
                size={12}
                aria-hidden="true"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={META}
              />
              <input
                type="search"
                value={visitQuery}
                onChange={(e) => setVisitQuery(e.target.value)}
                placeholder="Search store, market, provider…"
                aria-label="Search visit cost breakdown"
                className="rounded-lg pl-7 pr-2.5 py-1.5 text-xs"
                style={{ ...FIELD_STYLE, width: 210 }}
              />
            </div>
            <select
              value={visitSortKey}
              onChange={(e) =>
                setVisitSortKey(e.target.value as DemoCostVisitSortKey)
              }
              aria-label="Sort visit breakdown by"
              className="rounded-lg px-2.5 py-1.5 text-xs"
              style={FIELD_STYLE}
            >
              <option value="date">Sort: Date</option>
              <option value="total_cost">Sort: Total Cost</option>
              <option value="supported_cost">Sort: Supported Cost</option>
              <option value="cost_per_sample">Sort: Cost / Sample</option>
              <option value="store">Sort: Store</option>
            </select>
            <button
              type="button"
              onClick={() =>
                setVisitSortDir((d) => (d === "asc" ? "desc" : "asc"))
              }
              className="spark-btn-ghost !py-1.5 !px-2 !text-xs cursor-pointer"
              aria-label="Toggle visit sort direction"
            >
              {visitSortDir === "desc" ? "↓ Desc" : "↑ Asc"}
            </button>
          </div>
        </div>
        <div className="space-y-3">
          {visibleVisits.map((v) => {
            const setMeta = settlementBadgeMeta(
              (v.settlementStatus as CostSettlementKind) || "estimated",
            );
            const evMeta = evidenceBadgeMeta(
              (v.evidenceStatus as CostEvidenceKind) || "missing",
            );
            return (
              <div key={v.uuid} className="p-4 rounded-xl space-y-2" style={BORDER}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        openStoreSheet({
                          storeKey: v.storeKey,
                          storeName: v.storeLabel,
                          fallbackTitle: v.storeLabel,
                        })
                      }
                      className="font-bold text-sm hover:underline cursor-pointer"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {v.storeLabel}
                    </button>
                    <span className="text-xs ml-2 tab-num" style={META}>
                      {v.visitDate} · {v.primaryProviderName ?? "Direct"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="px-2.5 py-0.5 rounded-md font-semibold"
                      style={{ background: setMeta.bg, color: setMeta.fg }}
                    >
                      {setMeta.label}
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded-md font-semibold"
                      style={{ background: evMeta.bg, color: evMeta.fg }}
                    >
                      {evMeta.label}
                    </span>
                    <span className="tab-num font-bold text-sm">
                      {formatHonestMoney(v.totalCost, {
                        isConfirmedZero: v.totalCost === "0.00",
                        incomplete: v.isCostIncomplete,
                      })}
                    </span>
                  </div>
                </div>

                {v.costLines.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 text-xs">
                    {v.costLines.map((cl) => {
                      const safeEvidences = (cl.evidences ?? []).filter((ev) =>
                        /^https?:\/\//i.test(ev.proofUrl || ""),
                      );
                      const isLinkingHere = linkingLineUuid === cl.uuid;
                      return (
                        <div
                          key={cl.uuid}
                          className="px-3 py-2 rounded-lg space-y-2"
                          style={{
                            ...BORDER,
                            background: "var(--spark-surface-2)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium capitalize">
                                {cl.category.replace(/_/g, " ")}
                              </div>
                              <div className="text-[11px]" style={META}>
                                {cl.sourceType}
                                {cl.hasUnitemizedProof ? " · unitemized slip" : ""}
                              </div>
                            </div>
                            <span className="tab-num font-semibold shrink-0">
                              {formatHonestMoney(cl.amount, {
                                isConfirmedZero: cl.isConfirmedZero,
                              })}
                            </span>
                          </div>

                          {(safeEvidences.length > 0 || ws.canEditFinance) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {safeEvidences.map((ev) => (
                                <a
                                  key={ev.uuid}
                                  href={ev.proofUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium no-underline hover:underline"
                                  style={OK_BANNER_STYLE}
                                  title={`Open ${ev.label}`}
                                >
                                  <span>{ev.label || "Receipt proof"}</span>
                                  {ev.verifiedAmount ? (
                                    <span className="tab-num">
                                      (${ev.verifiedAmount})
                                    </span>
                                  ) : null}
                                  <ArrowUpRight size={11} />
                                </a>
                              ))}
                              {ws.canEditFinance && !isLinkingHere ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLinkingLineUuid(cl.uuid);
                                    setEvidenceUrl("");
                                    setEvidenceLabel("Receipt proof");
                                  }}
                                  className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer"
                                  style={FIELD_STYLE}
                                >
                                  + Link receipt
                                </button>
                              ) : null}
                            </div>
                          )}

                          {isLinkingHere ? (
                            <div className="space-y-1.5 pt-1">
                              <input
                                type="url"
                                value={evidenceUrl}
                                onChange={(e) => setEvidenceUrl(e.target.value)}
                                placeholder="https://… receipt or invoice link"
                                className="w-full px-2 py-1 rounded text-[11px]"
                                style={FIELD_STYLE}
                              />
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={evidenceLabel}
                                  onChange={(e) => setEvidenceLabel(e.target.value)}
                                  placeholder="Label"
                                  className="flex-1 min-w-0 px-2 py-1 rounded text-[11px]"
                                  style={FIELD_STYLE}
                                />
                                <button
                                  type="button"
                                  disabled={
                                    linkingEvidence || !/^https?:\/\//i.test(evidenceUrl.trim())
                                  }
                                  onClick={() => {
                                    commitLinkEvidence({
                                      variables: {
                                        costLineUuid: cl.uuid,
                                        proofUrl: evidenceUrl.trim(),
                                        label: evidenceLabel.trim() || "Receipt proof",
                                        verifiedAmount: cl.amount ?? null,
                                        isItemized: true,
                                      },
                                      onCompleted: (resp) => {
                                        if (resp.linkCostEvidence?.ok) {
                                          setLinkingLineUuid(null);
                                          setEvidenceUrl("");
                                          setBanner("Linked receipt proof to cost line.");
                                          bump();
                                        } else {
                                          setBanner(
                                            resp.linkCostEvidence?.error ??
                                              "Could not link receipt proof.",
                                          );
                                        }
                                      },
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer disabled:opacity-45"
                                  style={PRIMARY_BTN_STYLE}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setLinkingLineUuid(null)}
                                  className="px-2 py-1 rounded text-[11px] cursor-pointer"
                                  style={META}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="text-[11px] flex flex-wrap gap-4 pt-1 tab-num" style={META}>
                  <span>
                    Supported: <strong>${v.supportedCost}</strong>
                  </span>
                  <span>
                    Cost / sample:{" "}
                    <strong>
                      {v.costPerSample ? `$${v.costPerSample}` : "Withheld"}
                    </strong>
                  </span>
                  <span>
                    Cost / observed unit:{" "}
                    <strong>
                      {v.costPerObservedUnit
                        ? `$${v.costPerObservedUnit}`
                        : "Withheld"}
                    </strong>
                  </span>
                  {v.efficiencyWithheldReason && (
                    <span style={{ color: "var(--spark-warn-badge-ink)" }}>
                      {v.efficiencyWithheldReason}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

const VALID_DEMO_COST_RANGES = new Set<PilotRangeKey>([
  "all",
  "30d",
  "90d",
  "ytd",
  "custom",
]);
const VALID_DEMO_COST_GROUPS = new Set(["store", "program", "provider", "month"]);

function parseExplicitDemoCostRangeParam(
  raw: string | null,
): PilotRangeKey | null {
  const clean = (raw || "").trim().toLowerCase();
  if (VALID_DEMO_COST_RANGES.has(clean as PilotRangeKey)) {
    return clean as PilotRangeKey;
  }
  if (clean === "30") return "30d";
  if (clean === "90") return "90d";
  return null;
}

function withDemoCostPeriodQuery(
  tabs: readonly HubTabItem[],
  currentPath: string,
  range: PilotRangeKey,
  from: string,
  to: string,
): HubTabItem[] {
  const qs = new URLSearchParams();
  if (range !== "all") qs.set("range", range);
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

export const DemoCostsPage: React.FC = () => {
  const environment = useRelayEnvironment();
  const tenantId = useAuthStore((s) => s.tenantId);
  const token = useAuthStore((s) => s.token);
  const workspaceRole = useAuthStore((s) => s.workspaceRole);
  const { isClient } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const [groupBy, setGroupBy] = useState(() => {
    const raw = searchParams.get("groupBy") ?? "";
    return VALID_DEMO_COST_GROUPS.has(raw) ? raw : "store";
  });
  const [range, setRange] = useState<PilotRangeKey>(() => {
    const explicitUrl =
      parseExplicitDemoCostRangeParam(searchParams.get("range")) ??
      parseExplicitDemoCostRangeParam(searchParams.get("period"));
    if (explicitUrl) return explicitUrl;
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (storedPeriod) {
      const mapped = periodToPilotPeriodKey(storedPeriod, "90d");
      return mapped === "180d" ? "90d" : mapped;
    }
    return "all";
  });
  const [customStart, setCustomStart] = useState(
    () => searchParams.get("from") ?? "",
  );
  const [customEnd, setCustomEnd] = useState(
    () => searchParams.get("to") ?? "",
  );
  const [fetchKey, setFetchKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const prevSharedPeriodRef = useRef(sharedPeriod);

  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod) return;
    const explicitUrl =
      parseExplicitDemoCostRangeParam(searchParams.get("range")) ??
      parseExplicitDemoCostRangeParam(searchParams.get("period"));
    if (explicitUrl === "custom" || range === "custom") return;
    const mapped = periodToPilotPeriodKey(sharedPeriod, "90d");
    const nextRange: PilotRangeKey = mapped === "180d" ? "90d" : mapped;
    if (nextRange !== range) {
      startTransition(() => setRange(nextRange));
    }
  }, [sharedPeriod, range, searchParams]);

  const handleRangeChange = useCallback(
    (next: PilotRangeKey) => {
      const norm = normalizeSharedPeriod(next);
      if (norm) {
        prevSharedPeriodRef.current = norm;
        setSharedPeriod(norm);
      }
      startTransition(() => setRange(next));
    },
    [setSharedPeriod],
  );
  const [capabilities, setCapabilities] = useState<Pick<
    WorkspaceCapabilitySnapshot,
    "contexts" | "workspaceOverview"
  > | null>(null);

  useEffect(() => {
    if (!isClient || !token) {
      setCapabilities(null);
      return;
    }
    let cancelled = false;
    fetchQuery<SidebarWorkspaceCapabilitiesQueryType>(
      environment,
      SidebarWorkspaceCapabilitiesQuery,
      {},
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled || !res) return;
        setCapabilities({
          contexts: res.myWorkspaceContexts ?? undefined,
          workspaceOverview: res.workspaceOverview ?? null,
        });
      })
      .catch(() => {
        /* keep conservative defaults */
      });
    return () => {
      cancelled = true;
    };
  }, [environment, isClient, token, tenantId]);

  const showFinanceQueueLink =
    !isClient ||
    shouldShowMultiAgencySidebarLinks({
      isClient,
      workspaceRole,
      contexts: capabilities?.contexts,
      workspaceOverview: capabilities?.workspaceOverview,
    });

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (k: string, v: string) => {
      if (v) next.set(k, v);
      else next.delete(k);
    };
    setOrDelete("range", range === "all" ? "" : range);
    setOrDelete("from", range === "custom" ? customStart.trim() : "");
    setOrDelete("to", range === "custom" ? customEnd.trim() : "");
    setOrDelete("groupBy", groupBy === "store" ? "" : groupBy);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [range, customStart, customEnd, groupBy, searchParams, setSearchParams]);

  const { periodStart, periodEnd } = useMemo(
    () => resolvePilotPeriod(range, customStart, customEnd),
    [range, customStart, customEnd],
  );

  const hubTabs = useMemo(
    () =>
      withDemoCostPeriodQuery(
        REPORTS_HUB_TABS,
        "/demo-costs",
        range,
        customStart,
        customEnd,
      ),
    [range, customStart, customEnd],
  );
  const subTabs = useMemo(
    () =>
      withDemoCostPeriodQuery(
        BUDGET_PNL_SUBTABS,
        "/demo-costs",
        range,
        customStart,
        customEnd,
      ),
    [range, customStart, customEnd],
  );

  return (
    <div className="space-y-5 w-full spark-scale">
      <div className="flex flex-wrap items-center gap-2">
        <SparkHubTabs tabs={hubTabs} ariaLabel="Analytics views" />
        <SparkHubTabs tabs={subTabs} ariaLabel="Budget & P&L views" />
      </div>
      <SparkPageHeader
        eyebrow="Program economics · Cost per activation"
        title="Actual cost per demo & rollups"
        support="Unknown rates stay explicitly marked Unknown (never $0.00). Efficiency metrics withhold until proof and rates are complete."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <PilotPeriodBar
              range={range}
              onRangeChange={handleRangeChange}
              customStart={customStart}
              onCustomStartChange={(v) => startTransition(() => setCustomStart(v))}
              customEnd={customEnd}
              onCustomEndChange={(v) => startTransition(() => setCustomEnd(v))}
              ariaLabel="Demo cost date window"
            />
            {showFinanceQueueLink ? (
              <Link
                to="/finance-queue"
                className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                style={{
                  background: "rgba(239,90,42,0.12)",
                  color: "var(--spark-flag-ink, #ef5a2a)",
                  border: "1px solid rgba(239,90,42,0.4)",
                }}
              >
                Finance exception queue
                <ArrowUpRight size={14} strokeWidth={1.75} />
              </Link>
            ) : null}
          </div>
        }
      />
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => startTransition(() => setMode("national"))}
      />
      {isPending ? <div className="spark-transition-hairline" aria-hidden="true" /> : null}
      <div className={isPending ? "spark-pending-dim" : undefined}>
        <Suspense fallback={<DemoCostsSkeleton />}>
          <DemoCostsBody
            key={tenantId ?? "none"}
            scope={scope}
            groupBy={groupBy}
            setGroupBy={(g) => startTransition(() => setGroupBy(g))}
            periodStart={periodStart}
            periodEnd={periodEnd}
            fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
            bump={() => startTransition(() => setFetchKey((k) => k + 1))}
          />
        </Suspense>
      </div>
    </div>
  );
};

export default DemoCostsPage;

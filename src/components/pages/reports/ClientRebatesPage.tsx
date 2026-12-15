import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Link, useSearchParams } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowUpDown,
  Check,
  Copy,
  Download,
  QrCode,
  Search,
  Ticket,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import ChartBlock from "@/components/charts/ChartBlock";
import { REPORTS_HUB_TABS, type HubTabItem } from "@/shared/sparkHubNav";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import PilotPeriodBar from "@/pilot/PilotPeriodBar";
import { resolvePilotPeriod, type PilotRangeKey } from "@/pilot/pilotPeriodFilter";
import { ReceiptCampaignAnalyticsQuery } from "@/api/queries/ClientRebatesQueries";
import type { ClientRebatesQueriesReceiptCampaignAnalyticsQuery as RebatesQueryType } from "@api/queries/__generated__/ClientRebatesQueriesReceiptCampaignAnalyticsQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  normalizeSharedPeriod,
  periodToPilotPeriodKey,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { receiptCampaignPublicUrl } from "@/utils/publicHosts";
import { downloadRebateTableTentPng } from "@/utils/rebateTableTent";
import { barSeries, chartOptions, seriesColor } from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  computeRebateFunnelBenchmarks,
  computeRebateReturnMetrics,
  filterRebateRows,
  formatRebateTrialRoiBrief,
  rebateRowApprovalPct,
  rebateRowReturnMultiple,
} from "./clientRebatesHelpers";
import { computeMicroBarPct } from "./tableMagnitudeMath";
import { TableHairlineMeter } from "./TableHairlineMeter";
import { LeafTabs } from "@/motion/LeafTabs";

type RebateTableSortKey =
  | "name"
  | "submitted"
  | "validated"
  | "approval"
  | "paid"
  | "retail"
  | "return";

const META = { color: "var(--spark-text-meta)" } as const;
const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));
const LazyQrCodeCanvas = lazy(() => import("@/shared/LazyQrCodeCanvas"));
const BORDER = { border: "1px solid var(--spark-border)" } as const;

function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function downloadRebatesCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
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

const CampaignQrCard: React.FC<{
  name: string;
  slug: string;
  publicUrl: string;
  isActive: boolean;
  rewardAmount: number;
  budgetCap?: number | null;
  totalPaid: number;
  totalCommitted: number;
  budgetRemaining?: number | null;
  submitted: number;
  validated: number;
  paid: number;
}> = ({
  name,
  slug,
  publicUrl,
  isActive,
  rewardAmount,
  budgetCap,
  totalPaid,
  totalCommitted,
  budgetRemaining,
  submitted,
  validated,
  paid,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement | null>(null);
  const shareUrl = publicUrl || receiptCampaignPublicUrl(slug);
  const spent = totalPaid + totalCommitted;
  const burnPct = budgetCap && budgetCap > 0 ? Math.min(100, Math.round((spent / budgetCap) * 100)) : null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showAlert("Rebate campaign link copied.", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showAlert("Could not copy rebate campaign link.", "warning");
    }
  };

  const downloadQr = () => {
    const canvas = qrWrapRef.current?.querySelector("canvas");
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `rebate-qr-${slug || "campaign"}.png`;
    a.click();
  };

  const downloadTableTent = () => {
    const canvas = qrWrapRef.current?.querySelector("canvas");
    if (!canvas) return;
    const brandLabel = tenantSlug ? tenantSlug.replace(/[-_]+/g, " ") : null;
    const ok = downloadRebateTableTentPng({
      qrCanvas: canvas,
      slug,
      brandName: brandLabel,
      campaignName: name,
      rewardLabel: fmtUsd(rewardAmount),
      shareUrl,
    });
    if (ok) {
      showAlert("Printable 4×6 table-tent QR sign downloaded.", "success");
    } else {
      showAlert("Couldn't generate the printable table-tent sign.", "error");
    }
  };

  return (
    <article
      className="py-3.5 first:pt-1 last:pb-1 space-y-3"
      style={{ borderColor: "var(--spark-border)" }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold m-0 truncate">{name}</h3>
            <span className={`chip chip-sm ${isActive ? "chip-lime" : "chip-muted"}`}>
              {isActive ? "Active" : "Paused"}
            </span>
          </div>
          <p className="text-xs tab-num mt-0.5 m-0" style={META}>
            Reward {fmtUsd(rewardAmount)} · {submitted} submitted · {validated} validated · {paid} paid
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void copyLink()}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? "Copied" : "Copy /c/ link"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <QrCode size={12} />
            <span>{showQr ? "Hide QR" : "QR code"}</span>
          </button>
        </div>
      </div>

      {budgetCap != null && budgetCap > 0 ? (
        <div className="space-y-1 text-xs tab-num">
          <div className="flex items-center justify-between" style={META}>
            <span>
              Budget burn: {fmtUsd(spent)} / {fmtUsd(budgetCap)} ({burnPct}%)
            </span>
            <span>
              {budgetRemaining != null ? `${fmtUsd(budgetRemaining)} left` : ""}
            </span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{ background: "rgba(var(--spark-ink-rgb), 0.1)" }}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${burnPct ?? 0}%`,
                background:
                  (burnPct ?? 0) >= 90 ? "var(--spark-orange)" : "var(--spark-ok-ink)",
              }}
            />
          </div>
        </div>
      ) : null}

      {showQr ? (
        <div
          className="rounded-xl p-3 flex flex-wrap items-center gap-4"
          style={{ background: "var(--spark-surface)", ...BORDER }}
        >
          <div ref={qrWrapRef} className="bg-white p-2 rounded-lg">
            <Suspense fallback={<div className="w-[116px] h-[116px]" />}>
              <LazyQrCodeCanvas value={shareUrl} size={116} />
            </Suspense>
          </div>
          <div className="space-y-1.5 text-xs min-w-0 flex-1">
            <p className="font-semibold m-0">Shelf talker / tabletop QR</p>
            <p className="mono text-[11px] break-all m-0" style={META}>
              {shareUrl}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={downloadQr}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Download size={12} />
                <span>Download QR PNG</span>
              </button>
              <button
                type="button"
                onClick={downloadTableTent}
                className="spark-btn-primary !py-1 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Download size={12} />
                <span>Download Table Tent</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
};

const RebatesBody: React.FC<{
  tenantId: string;
  scope: ActiveTerritoryScope;
  campaignId: string | null;
  setCampaignId: (v: string | null) => void;
  startDate: string | null;
  endDate: string | null;
}> = ({ tenantId, scope, campaignId, setCampaignId, startDate, endDate }) => {
  useAppearance();
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const data = useLazyLoadQuery<RebatesQueryType>(
    ReceiptCampaignAnalyticsQuery,
    {
      tenantId,
      campaignId,
      startDate,
      endDate,
    },
    { fetchPolicy: "store-and-network" },
  );

  const analytics = data.receiptCampaignAnalytics;
  const campaigns = useMemo(
    () => analytics.campaigns ?? [],
    [analytics.campaigns],
  );
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<
    "all" | "active" | "paused"
  >("all");
  const campaignCounts = useMemo(() => {
    let active = 0;
    let paused = 0;
    for (const c of campaigns) {
      if (c.isActive) active += 1;
      else paused += 1;
    }
    return { all: campaigns.length, active, paused };
  }, [campaigns]);
  const visibleCampaigns = useMemo(() => {
    if (campaignStatusFilter === "active") {
      return campaigns.filter((c) => c.isActive);
    }
    if (campaignStatusFilter === "paused") {
      return campaigns.filter((c) => !c.isActive);
    }
    return campaigns;
  }, [campaigns, campaignStatusFilter]);
  const topStores = useMemo(() => {
    const raw = analytics.topStores ?? [];
    if (!scope.active) return raw;
    return raw.filter((row) =>
      matchesTerritoryScope(scope, {
        storeLabel: row.storeName,
        text: row.storeName,
      }),
    );
  }, [analytics.topStores, scope]);
  const topProducts = useMemo(
    () => analytics.topProducts ?? [],
    [analytics.topProducts],
  );
  const weeklyTrend = analytics.weeklyTrend ?? [];
  const [tableSearch, setTableSearch] = useState("");
  const [storeSortKey, setStoreSortKey] = useState<RebateTableSortKey>("validated");
  const [storeSortDir, setStoreSortDir] = useState<"asc" | "desc">("desc");
  const [skuSortKey, setSkuSortKey] = useState<RebateTableSortKey>("validated");
  const [skuSortDir, setSkuSortDir] = useState<"asc" | "desc">("desc");
  const [briefCopied, setBriefCopied] = useState(false);
  const showAlert = useAlertStore((s) => s.showAlert);

  const benchmarks = useMemo(
    () =>
      computeRebateFunnelBenchmarks({
        submitted: analytics.submitted,
        validated: analytics.validated,
        paid: analytics.paid,
        rebatePaid: analytics.rebatePaid,
        receiptPurchaseTotal: analytics.receiptPurchaseTotal,
      }),
    [
      analytics.submitted,
      analytics.validated,
      analytics.paid,
      analytics.rebatePaid,
      analytics.receiptPurchaseTotal,
    ],
  );

  const returnMetrics = useMemo(
    () =>
      computeRebateReturnMetrics({
        sampledConsumers: analytics.sampledConsumers,
        submitted: analytics.submitted,
        validated: analytics.validated,
        paid: analytics.paid,
        rebatePaid: analytics.rebatePaid,
        rebateCommitted: analytics.rebateCommitted,
        receiptPurchaseTotal: analytics.receiptPurchaseTotal,
        costPerVerifiedBuyer: analytics.costPerVerifiedBuyer,
      }),
    [
      analytics.sampledConsumers,
      analytics.submitted,
      analytics.validated,
      analytics.paid,
      analytics.rebatePaid,
      analytics.rebateCommitted,
      analytics.receiptPurchaseTotal,
      analytics.costPerVerifiedBuyer,
    ],
  );

  const filteredStores = useMemo(
    () => filterRebateRows(topStores, tableSearch, (row) => row.storeName),
    [topStores, tableSearch],
  );
  const filteredProducts = useMemo(
    () => filterRebateRows(topProducts, tableSearch, (row) => row.productName),
    [topProducts, tableSearch],
  );

  const sortedStores = useMemo(() => {
    const dir = storeSortDir === "asc" ? 1 : -1;
    return [...filteredStores].sort((a, b) => {
      switch (storeSortKey) {
        case "name":
          return a.storeName.localeCompare(b.storeName) * dir;
        case "submitted":
          return (a.submitted - b.submitted) * dir;
        case "validated":
          return (a.validated - b.validated) * dir;
        case "approval": {
          const av = rebateRowApprovalPct(a.validated, a.submitted);
          const bv = rebateRowApprovalPct(b.validated, b.submitted);
          if (av == null && bv == null) return b.validated - a.validated;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av - bv) * dir;
        }
        case "paid":
          return (a.rebatePaid - b.rebatePaid) * dir;
        case "retail":
          return (a.receiptPurchaseTotal - b.receiptPurchaseTotal) * dir;
        case "return": {
          const av = rebateRowReturnMultiple(a.receiptPurchaseTotal, a.rebatePaid);
          const bv = rebateRowReturnMultiple(b.receiptPurchaseTotal, b.rebatePaid);
          if (av == null && bv == null) return b.validated - a.validated;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av - bv) * dir;
        }
      }
    });
  }, [filteredStores, storeSortKey, storeSortDir]);

  const sortedProducts = useMemo(() => {
    const dir = skuSortDir === "asc" ? 1 : -1;
    return [...filteredProducts].sort((a, b) => {
      switch (skuSortKey) {
        case "name":
          return a.productName.localeCompare(b.productName) * dir;
        case "submitted":
          return (a.submitted - b.submitted) * dir;
        case "validated":
          return (a.validated - b.validated) * dir;
        case "approval": {
          const av = rebateRowApprovalPct(a.validated, a.submitted);
          const bv = rebateRowApprovalPct(b.validated, b.submitted);
          if (av == null && bv == null) return b.validated - a.validated;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av - bv) * dir;
        }
        case "paid":
          return (a.rebatePaid - b.rebatePaid) * dir;
        case "retail":
          return (a.receiptPurchaseTotal - b.receiptPurchaseTotal) * dir;
        case "return": {
          const av = rebateRowReturnMultiple(a.receiptPurchaseTotal, a.rebatePaid);
          const bv = rebateRowReturnMultiple(b.receiptPurchaseTotal, b.rebatePaid);
          if (av == null && bv == null) return b.validated - a.validated;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av - bv) * dir;
        }
      }
    });
  }, [filteredProducts, skuSortKey, skuSortDir]);

  const { maxStoreValidated, maxStoreRetail } = useMemo(() => {
    let valMax = 0;
    let retailMax = 0;
    for (const r of sortedStores) {
      if (r.validated > valMax) valMax = r.validated;
      if (r.receiptPurchaseTotal > retailMax) retailMax = r.receiptPurchaseTotal;
    }
    return { maxStoreValidated: valMax, maxStoreRetail: retailMax };
  }, [sortedStores]);

  const { maxSkuValidated, maxSkuRetail } = useMemo(() => {
    let valMax = 0;
    let retailMax = 0;
    for (const r of sortedProducts) {
      if (r.validated > valMax) valMax = r.validated;
      if (r.receiptPurchaseTotal > retailMax) retailMax = r.receiptPurchaseTotal;
    }
    return { maxSkuValidated: valMax, maxSkuRetail: retailMax };
  }, [sortedProducts]);

  const toggleStoreSort = (nextKey: RebateTableSortKey) => {
    if (storeSortKey === nextKey) {
      setStoreSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setStoreSortKey(nextKey);
      setStoreSortDir(nextKey === "name" ? "asc" : "desc");
    }
  };

  const toggleSkuSort = (nextKey: RebateTableSortKey) => {
    if (skuSortKey === nextKey) {
      setSkuSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSkuSortKey(nextKey);
      setSkuSortDir(nextKey === "name" ? "asc" : "desc");
    }
  };

  if (campaigns.length === 0 && analytics.submitted === 0) {
    return (
      <SparkEmptyState
        illustration="reports-pos"
        title="No consumer rebate campaigns yet"
        body="When Ignite launches a receipt-rebate trial campaign for your brand, anonymized shopper redemptions, verified retail spend, and QR share links will appear here automatically."
      />
    );
  }

  const handleCopyRoiBrief = async () => {
    const activeCampaignName = campaignId
      ? campaigns.find((c) => c.id === campaignId)?.name ?? null
      : null;
    const text = formatRebateTrialRoiBrief({
      startDate: analytics.startDate ?? startDate ?? "",
      endDate: analytics.endDate ?? endDate ?? "",
      campaignName: activeCampaignName,
      sampledConsumers: analytics.sampledConsumers,
      submitted: analytics.submitted,
      validated: analytics.validated,
      paid: analytics.paid,
      rebatePaid: analytics.rebatePaid,
      rebateCommitted: analytics.rebateCommitted,
      receiptPurchaseTotal: analytics.receiptPurchaseTotal,
      costPerVerifiedBuyer: analytics.costPerVerifiedBuyer,
      redemptionRatePct: analytics.redemptionRatePct,
      approvalRatePct: analytics.approvalRatePct,
      medianDaysToRedeem: analytics.medianDaysToRedeem,
      topStores,
      topProducts,
    });
    try {
      await navigator.clipboard.writeText(text);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
      showAlert("Rebate & Trial ROI brief copied.", "success");
    } catch {
      showAlert("Could not copy Rebate & Trial ROI brief.", "warning");
    }
  };

  const handleExportCsv = () => {
    downloadRebatesCsv(
      `rebates-analytics-${analytics.startDate}-to-${analytics.endDate}.csv`,
      [
        "Section",
        "Name",
        "Submitted",
        "Validated",
        "Paid",
        "Rebates Paid ($)",
        "Verified Retail Spend ($)",
        "Verified Return (x)",
      ],
      [
        ...topStores.map((s) => {
          const mult = rebateRowReturnMultiple(s.receiptPurchaseTotal, s.rebatePaid);
          return [
            "Store",
            s.storeName,
            s.submitted,
            s.validated,
            s.paid,
            s.rebatePaid.toFixed(2),
            s.receiptPurchaseTotal.toFixed(2),
            mult != null ? `${mult.toFixed(1)}x` : "",
          ];
        }),
        ...topProducts.map((p) => {
          const mult = rebateRowReturnMultiple(p.receiptPurchaseTotal, p.rebatePaid);
          return [
            "Product",
            p.productName,
            p.submitted,
            p.validated,
            p.paid,
            p.rebatePaid.toFixed(2),
            p.receiptPurchaseTotal.toFixed(2),
            mult != null ? `${mult.toFixed(1)}x` : "",
          ];
        }),
      ],
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {campaigns.length > 1 ? (
            <select
              aria-label="Filter by rebate campaign"
              value={campaignId ?? ""}
              onChange={(e) => setCampaignId(e.target.value || null)}
              className="spark-input rounded-lg px-3 py-1.5 text-xs"
            >
              <option value="">All rebate campaigns ({campaigns.length})</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null}
          <span className="text-xs tab-num" style={META}>
            Window: {analytics.startDate} → {analytics.endDate} · Anonymized aggregate data (shopper contact details hidden)
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            data-testid="rebates-copy-roi-brief-btn"
            onClick={() => void handleCopyRoiBrief()}
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            {briefCopied ? (
              <>
                <Check size={12.5} aria-hidden="true" />
                <span>Copied brief</span>
              </>
            ) : (
              <>
                <Copy size={12.5} aria-hidden="true" />
                <span>Copy Rebate &amp; Trial ROI Brief</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={12.5} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Consolidated 5-Up Headline KPI Strip */}
      <section
        data-testid="rebates-kpi-band"
        aria-label="Rebate headline KPIs"
        className="spark-card overflow-hidden grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px"
        style={{ background: "var(--spark-border)" }}
      >
        {[
          {
            label: "Validated receipts",
            value: analytics.validated.toLocaleString("en-US"),
            sub:
              analytics.approvalRatePct != null
                ? `${analytics.approvalRatePct}% approval${benchmarks.avgVerifiedBasket != null ? ` · Avg basket ${fmtUsd(benchmarks.avgVerifiedBasket)}` : ""}`
                : `${analytics.rejected} rejected`,
          },
          {
            label: "Rebates paid",
            value: fmtUsd(analytics.rebatePaid),
            sub: `${analytics.paid.toLocaleString("en-US")} paid · ${fmtUsd(analytics.rebateCommitted)} committed`,
          },
          {
            label: "Verified retail spend",
            value: fmtUsd(analytics.receiptPurchaseTotal),
            sub: "Matched receipt subtotal",
          },
          {
            testId: "rebates-verified-return-kpi",
            label: "Verified retail return",
            value:
              returnMetrics.verifiedRetailReturnMultiple != null
                ? `${returnMetrics.verifiedRetailReturnMultiple.toFixed(1)}×`
                : "—",
            sub:
              returnMetrics.returnBasis === "committed"
                ? "Retail Basket per $1 Rebate (committed)"
                : "Retail Basket per $1 Rebate",
            accent:
              returnMetrics.verifiedRetailReturnMultiple != null &&
              returnMetrics.verifiedRetailReturnMultiple >= 1,
          },
          {
            testId: "rebates-cost-per-buyer-kpi",
            label: "Cost per verified buyer",
            value: fmtUsd(returnMetrics.effectiveCostPerVerifiedBuyer),
            sub:
              analytics.medianDaysToRedeem != null
                ? `Median ${analytics.medianDaysToRedeem}d to redeem`
                : "Rebate paid per verified buyer",
          },
        ].map((card) => (
          <div
            key={card.label}
            data-testid={card.testId}
            className="p-4"
            style={{ background: "var(--spark-surface)" }}
          >
            <p className="text-xs font-medium m-0" style={META}>
              {card.label}
            </p>
            <p
              className="display text-xl font-bold tab-num mt-1 m-0"
              style={card.accent ? { color: "var(--spark-ok-ink)" } : undefined}
            >
              {card.value}
            </p>
            <p className="text-[11px] tab-num mt-1 m-0" style={META}>
              {card.sub}
            </p>
          </div>
        ))}
      </section>

      {/* Compact 1-Line Horizontal Conversion Funnel Bar */}
      <section
        data-testid="rebates-compact-funnel-bar"
        aria-label="Rebate conversion funnel"
        className="spark-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs tab-num"
      >
        <div
          data-testid="rebates-funnel-benchmark"
          className="flex flex-wrap items-center gap-x-2 gap-y-1"
        >
          <span style={META}>
            Sampled{" "}
            <strong style={{ color: "var(--spark-text)" }}>
              {analytics.sampledConsumers.toLocaleString("en-US")}
            </strong>
          </span>
          <span aria-hidden="true" style={META}>
            →
          </span>
          <span style={META}>
            Submitted{" "}
            <strong style={{ color: "var(--spark-text)" }}>
              {analytics.submitted.toLocaleString("en-US")}
            </strong>
            {analytics.redemptionRatePct != null
              ? ` (${analytics.redemptionRatePct}%)`
              : ""}
          </span>
          <span aria-hidden="true" style={META}>
            →
          </span>
          <span style={META}>
            Validated{" "}
            <strong style={{ color: "var(--spark-text)" }}>
              {analytics.validated.toLocaleString("en-US")}
            </strong>
            {benchmarks.submittedToVerifiedPct != null
              ? ` (${benchmarks.submittedToVerifiedPct}%)`
              : ""}
          </span>
          <span aria-hidden="true" style={META}>
            →
          </span>
          <span style={META}>
            Paid{" "}
            <strong style={{ color: "var(--spark-ok-ink)" }}>
              {analytics.paid.toLocaleString("en-US")}
            </strong>
            {benchmarks.verifiedToPaidPct != null
              ? ` (${benchmarks.verifiedToPaidPct}%)`
              : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" style={META}>
          {benchmarks.avgVerifiedBasket != null ? (
            <span>
              Avg basket{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {fmtUsd(benchmarks.avgVerifiedBasket)}
              </strong>
            </span>
          ) : null}
          {benchmarks.basketPerRebateDollar != null ? (
            <span>
              Retail Basket per $1 Rebate{" "}
              <strong style={{ color: "var(--spark-ok-ink)" }}>
                {benchmarks.basketPerRebateDollar.toFixed(1)}×
              </strong>
            </span>
          ) : null}
          {analytics.medianDaysToRedeem != null ? (
            <span>
              Median{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {analytics.medianDaysToRedeem}d
              </strong>
            </span>
          ) : null}
        </div>
      </section>

      {/* Weekly Redemptions Trend */}
      {weeklyTrend.length > 1 ? (
        <section className="spark-card p-5">
          <ChartBlock
            title="Weekly receipt redemptions"
            height={220}
            categoryHeader="Week"
            valueHeader="Validated"
            secondaryHeader="Submitted"
            tableRows={weeklyTrend.map((w) => ({
              label: w.weekStart,
              value: w.validated,
              secondary: w.submitted,
            }))}
          >
            <Suspense fallback={null}>
              <LazyBarCanvas
                data={{
                  labels: weeklyTrend.map((w) => w.weekStart),
                  datasets: [
                    barSeries({
                      label: "Submitted",
                      data: weeklyTrend.map((w) => w.submitted),
                      color: seriesColor(0),
                    }),
                    barSeries({
                      label: "Validated",
                      data: weeklyTrend.map((w) => w.validated),
                      color: seriesColor(3),
                    }),
                  ],
                }}
                options={chartOptions<"bar">({ legend: true })}
              />
            </Suspense>
          </ChartBlock>
        </section>
      ) : null}

      {/* Campaigns + QR Share Cards */}
      {campaigns.length > 0 ? (
        <section className="spark-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ticket size={15} strokeWidth={1.75} style={META} />
              <h2 className="display text-base font-bold m-0">
                Active Rebate Campaigns &amp; Share Links ({campaigns.length})
              </h2>
            </div>
            {campaigns.length > 1 ? (
              <LeafTabs
                size="sm"
                ariaLabel="Filter rebate campaigns"
                value={campaignStatusFilter}
                onChange={setCampaignStatusFilter}
                options={[
                  { key: "all", label: "All", count: campaignCounts.all },
                  { key: "active", label: "Active", count: campaignCounts.active },
                  { key: "paused", label: "Paused", count: campaignCounts.paused },
                ]}
              />
            ) : null}
          </div>
          {visibleCampaigns.length === 0 ? (
            <div
              className="py-5 text-center text-xs space-y-2"
              style={{
                borderTop: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              <p className="m-0">
                No {campaignStatusFilter} rebate campaigns in this window.
              </p>
              <button
                type="button"
                onClick={() => setCampaignStatusFilter("all")}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer"
              >
                Show all campaigns
              </button>
            </div>
          ) : (
            <div
              className="divide-y"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              {visibleCampaigns.map((c) => (
                <CampaignQrCard
                  key={c.id}
                  name={c.name}
                  slug={c.slug}
                  publicUrl={c.publicUrl}
                  isActive={c.isActive}
                  rewardAmount={c.rewardAmount}
                  budgetCap={c.budgetCap}
                  totalPaid={c.totalPaid}
                  totalCommitted={c.totalCommitted}
                  budgetRemaining={c.budgetRemaining}
                  submitted={c.submitted}
                  validated={c.validated}
                  paid={c.paid}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Inline Store / SKU Filter + Top Stores & Top SKUs */}
      <div className="space-y-3">
        {(topStores.length > 0 || topProducts.length > 0) ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search
                size={13.5}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                style={META}
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="rebates-table-search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter stores or SKUs…"
                aria-label="Filter redeeming stores or SKUs"
                className="spark-input w-full rounded-lg pl-8 pr-8 py-1.5 text-xs"
              />
              {tableSearch ? (
                <button
                  type="button"
                  onClick={() => setTableSearch("")}
                  aria-label="Clear store and SKU filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded cursor-pointer bg-transparent border-0"
                  style={META}
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
            {tableSearch.trim() ? (
              <span className="text-xs tab-num" style={META}>
                {filteredStores.length} of {topStores.length} stores ·{" "}
                {filteredProducts.length} of {topProducts.length} SKUs
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="spark-card p-5 space-y-3">
            <h2 className="display text-base font-bold m-0">Top Redeeming Stores</h2>
            {sortedStores.length === 0 ? (
              <p className="text-xs m-0" style={META}>
                {tableSearch.trim()
                  ? `No stores match “${tableSearch.trim()}”.`
                  : "No store-level receipt redemptions in this window yet."}
              </p>
            ) : (
              <>
                <div
                  data-testid="rebates-stores-mobile-cards"
                  className="md:hidden divide-y rounded-lg border border-[var(--spark-border)]"
                >
                  {sortedStores.map((row) => {
                    const appr = rebateRowApprovalPct(row.validated, row.submitted);
                    const mult = rebateRowReturnMultiple(
                      row.receiptPurchaseTotal,
                      row.rebatePaid,
                    );
                    const isLowSample = row.validated < 3;
                    return (
                      <article
                        key={row.storeName}
                        className="p-3 space-y-2 text-xs"
                        style={{
                          borderColor: "var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              openStoreSheet({
                                storeName: row.storeName,
                                fallbackTitle: row.storeName,
                              })
                            }
                            className="text-left text-sm font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 min-w-0 truncate"
                            style={{ color: "var(--spark-text)" }}
                            title={`Inspect ${row.storeName}`}
                          >
                            {row.storeName}
                          </button>
                          <span
                            className="tab-num font-semibold whitespace-nowrap shrink-0"
                            style={
                              mult != null && mult >= 1 && !isLowSample
                                ? { color: "var(--spark-ok-ink)" }
                                : META
                            }
                            title={
                              isLowSample
                                ? "Low sample (fewer than 3 validated receipts)"
                                : undefined
                            }
                          >
                            {mult != null ? (
                              <>
                                <span>{mult.toFixed(1)}×</span>
                                {isLowSample ? (
                                  <span
                                    data-testid="rebates-low-sample-badge"
                                    className="ml-1 text-[11px] font-normal"
                                    style={META}
                                  >
                                    (n={row.validated})
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              "—"
                            )}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 tab-num">
                          <div
                            className="rounded-md px-2 py-1.5"
                            style={{ background: "var(--spark-surface-2)" }}
                          >
                            <p className="text-[11px] m-0" style={META}>
                              Validated / Sub
                            </p>
                            <p className="font-semibold m-0 mt-0.5">
                              {row.validated} / {row.submitted}
                              {appr != null ? (
                                <span
                                  className="ml-1 font-normal text-[11px]"
                                  style={META}
                                >
                                  ({appr}%)
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div
                            className="rounded-md px-2 py-1.5"
                            style={{ background: "var(--spark-surface-2)" }}
                          >
                            <p className="text-[11px] m-0" style={META}>
                              Rebate paid
                            </p>
                            <p className="font-semibold m-0 mt-0.5">
                              {fmtUsd(row.rebatePaid)}
                            </p>
                          </div>
                          <div
                            className="rounded-md px-2 py-1.5 col-span-2 flex items-center justify-between gap-2"
                            style={{ background: "var(--spark-surface-2)" }}
                          >
                            <span className="text-[11px]" style={META}>
                              Verified retail spend
                            </span>
                            <span className="font-semibold">
                              {fmtUsd(row.receiptPurchaseTotal)}
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden md:block max-h-[52vh] overflow-auto rounded-lg border border-[var(--spark-border)]">
                  <table className="w-full text-xs">
                  <thead
                    className="sticky top-0 z-[2] bg-[var(--spark-surface)]"
                    style={{ borderBottom: "1px solid var(--spark-border)" }}
                  >
                    <tr style={META}>
                      {(
                        [
                          ["name", "Store", "text-left"],
                          ["submitted", "Sub", "text-right"],
                          ["validated", "Val", "text-right"],
                          ["approval", "Appr %", "text-right"],
                          ["paid", "Paid", "text-right"],
                          ["retail", "Retail $", "text-right"],
                          ["return", "Return", "text-right"],
                        ] as const
                      ).map(([key, label, align]) => {
                        const active = storeSortKey === key;
                        const isFirst = key === "name";
                        return (
                          <th
                            key={key}
                            aria-sort={
                              active
                                ? storeSortDir === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                            className={`${align} py-2 whitespace-nowrap ${
                              isFirst
                                ? "pl-3 pr-3 sticky left-0 z-[3] bg-[var(--spark-surface)]"
                                : key === "return"
                                  ? "pl-2 pr-3"
                                  : "px-2"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleStoreSort(key)}
                              className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer hover:underline ${
                                align === "text-right" ? "justify-end ml-auto" : ""
                              }`}
                              style={{
                                color: active
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-meta)",
                              }}
                            >
                              <span>{label}</span>
                              <ArrowUpDown size={10.5} aria-hidden="true" />
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedStores.map((row, idx) => {
                      const appr = rebateRowApprovalPct(row.validated, row.submitted);
                      const mult = rebateRowReturnMultiple(
                        row.receiptPurchaseTotal,
                        row.rebatePaid,
                      );
                      const valBarPct = computeMicroBarPct(
                        row.validated,
                        maxStoreValidated,
                      );
                      const retailBarPct = computeMicroBarPct(
                        row.receiptPurchaseTotal,
                        maxStoreRetail,
                      );
                      const isLowSample = row.validated < 3;
                      return (
                        <tr
                          key={row.storeName}
                          style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                        >
                          <td
                            className="py-2 pl-3 pr-3 font-medium truncate max-w-[180px] sticky left-0 z-[1] bg-[var(--spark-surface)]"
                            title={row.storeName}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openStoreSheet({
                                  storeName: row.storeName,
                                  fallbackTitle: row.storeName,
                                })
                              }
                              className="text-left font-medium truncate max-w-full hover:underline cursor-pointer bg-transparent border-0 p-0"
                              style={{ color: "var(--spark-text)" }}
                              title={`Inspect ${row.storeName}`}
                            >
                              {row.storeName}
                            </button>
                          </td>
                          <td className="py-2 px-2 text-right tab-num">{row.submitted}</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap tabular-nums tab-num font-semibold">
                            <div>{row.validated}</div>
                            <TableHairlineMeter
                              pct={valBarPct}
                              name="validated"
                              align="right"
                            />
                          </td>
                          <td className="py-2 px-2 text-right tab-num" style={META}>
                            {appr != null ? `${appr}%` : "—"}
                          </td>
                          <td className="py-2 px-2 text-right tab-num">{fmtUsd(row.rebatePaid)}</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap tabular-nums tab-num">
                            <div>{fmtUsd(row.receiptPurchaseTotal)}</div>
                            <TableHairlineMeter
                              pct={retailBarPct}
                              name="retail-spend"
                              align="right"
                            />
                          </td>
                          <td
                            className="py-2 pl-2 pr-3 text-right tab-num font-semibold whitespace-nowrap"
                            style={
                              mult != null && mult >= 1 && !isLowSample
                                ? { color: "var(--spark-ok-ink)" }
                                : META
                            }
                            title={
                              isLowSample
                                ? "Low sample (fewer than 3 validated receipts)"
                                : undefined
                            }
                          >
                            {mult != null ? (
                              <>
                                <span>{mult.toFixed(1)}×</span>
                                {isLowSample ? (
                                  <span
                                    data-testid="rebates-low-sample-badge"
                                    className="ml-1 text-[11px] font-normal"
                                    style={META}
                                  >
                                    (n={row.validated})
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </section>

          <section className="spark-card p-5 space-y-3">
            <h2 className="display text-base font-bold m-0">Top Redeeming SKUs</h2>
            {sortedProducts.length === 0 ? (
              <p className="text-xs m-0" style={META}>
                {tableSearch.trim()
                  ? `No SKUs match “${tableSearch.trim()}”.`
                  : "No SKU-matched receipt redemptions in this window yet."}
              </p>
            ) : (
              <>
                <div
                  data-testid="rebates-skus-mobile-cards"
                  className="md:hidden divide-y rounded-lg border border-[var(--spark-border)]"
                >
                  {sortedProducts.map((row) => {
                    const appr = rebateRowApprovalPct(row.validated, row.submitted);
                    const mult = rebateRowReturnMultiple(
                      row.receiptPurchaseTotal,
                      row.rebatePaid,
                    );
                    const isLowSample = row.validated < 3;
                    return (
                      <article
                        key={row.productName}
                        className="p-3 space-y-2 text-xs"
                        style={{
                          borderColor: "var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/reports/sku-scorecard?sku=${encodeURIComponent(row.productName)}`}
                            className="text-sm font-semibold hover:underline no-underline min-w-0 truncate"
                            style={{ color: "var(--spark-text)" }}
                            title={`View ${row.productName} in SKU Scorecard`}
                          >
                            {row.productName}
                          </Link>
                          <span
                            className="tab-num font-semibold whitespace-nowrap shrink-0"
                            style={
                              mult != null && mult >= 1 && !isLowSample
                                ? { color: "var(--spark-ok-ink)" }
                                : META
                            }
                            title={
                              isLowSample
                                ? "Low sample (fewer than 3 validated receipts)"
                                : undefined
                            }
                          >
                            {mult != null ? (
                              <>
                                <span>{mult.toFixed(1)}×</span>
                                {isLowSample ? (
                                  <span
                                    data-testid="rebates-low-sample-badge"
                                    className="ml-1 text-[11px] font-normal"
                                    style={META}
                                  >
                                    (n={row.validated})
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              "—"
                            )}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 tab-num">
                          <div
                            className="rounded-md px-2 py-1.5"
                            style={{ background: "var(--spark-surface-2)" }}
                          >
                            <p className="text-[11px] m-0" style={META}>
                              Validated / Sub
                            </p>
                            <p className="font-semibold m-0 mt-0.5">
                              {row.validated} / {row.submitted}
                              {appr != null ? (
                                <span
                                  className="ml-1 font-normal text-[11px]"
                                  style={META}
                                >
                                  ({appr}%)
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div
                            className="rounded-md px-2 py-1.5"
                            style={{ background: "var(--spark-surface-2)" }}
                          >
                            <p className="text-[11px] m-0" style={META}>
                              Rebate paid
                            </p>
                            <p className="font-semibold m-0 mt-0.5">
                              {fmtUsd(row.rebatePaid)}
                            </p>
                          </div>
                          <div
                            className="rounded-md px-2 py-1.5 col-span-2 flex items-center justify-between gap-2"
                            style={{ background: "var(--spark-surface-2)" }}
                          >
                            <span className="text-[11px]" style={META}>
                              Verified retail spend
                            </span>
                            <span className="font-semibold">
                              {fmtUsd(row.receiptPurchaseTotal)}
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden md:block max-h-[52vh] overflow-auto rounded-lg border border-[var(--spark-border)]">
                  <table className="w-full text-xs">
                  <thead
                    className="sticky top-0 z-[2] bg-[var(--spark-surface)]"
                    style={{ borderBottom: "1px solid var(--spark-border)" }}
                  >
                    <tr style={META}>
                      {(
                        [
                          ["name", "SKU / Product", "text-left"],
                          ["submitted", "Sub", "text-right"],
                          ["validated", "Val", "text-right"],
                          ["approval", "Appr %", "text-right"],
                          ["paid", "Paid", "text-right"],
                          ["retail", "Retail $", "text-right"],
                          ["return", "Return", "text-right"],
                        ] as const
                      ).map(([key, label, align]) => {
                        const active = skuSortKey === key;
                        const isFirst = key === "name";
                        return (
                          <th
                            key={key}
                            aria-sort={
                              active
                                ? skuSortDir === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                            className={`${align} py-2 whitespace-nowrap ${
                              isFirst
                                ? "pl-3 pr-3 sticky left-0 z-[3] bg-[var(--spark-surface)]"
                                : key === "return"
                                  ? "pl-2 pr-3"
                                  : "px-2"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleSkuSort(key)}
                              className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer hover:underline ${
                                align === "text-right" ? "justify-end ml-auto" : ""
                              }`}
                              style={{
                                color: active
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-meta)",
                              }}
                            >
                              <span>{label}</span>
                              <ArrowUpDown size={10.5} aria-hidden="true" />
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedProducts.map((row, idx) => {
                      const appr = rebateRowApprovalPct(row.validated, row.submitted);
                      const mult = rebateRowReturnMultiple(
                        row.receiptPurchaseTotal,
                        row.rebatePaid,
                      );
                      const valBarPct = computeMicroBarPct(
                        row.validated,
                        maxSkuValidated,
                      );
                      const retailBarPct = computeMicroBarPct(
                        row.receiptPurchaseTotal,
                        maxSkuRetail,
                      );
                      const isLowSample = row.validated < 3;
                      return (
                        <tr
                          key={row.productName}
                          style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                        >
                          <td
                            className="py-2 pl-3 pr-3 font-medium truncate max-w-[180px] sticky left-0 z-[1] bg-[var(--spark-surface)]"
                            title={row.productName}
                          >
                            <Link
                              to={`/reports/sku-scorecard?sku=${encodeURIComponent(row.productName)}`}
                              className="font-medium truncate block max-w-full hover:underline no-underline"
                              style={{ color: "var(--spark-text)" }}
                              title={`View ${row.productName} in SKU Scorecard`}
                            >
                              {row.productName}
                            </Link>
                          </td>
                          <td className="py-2 px-2 text-right tab-num">{row.submitted}</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap tabular-nums tab-num font-semibold">
                            <div>{row.validated}</div>
                            <TableHairlineMeter
                              pct={valBarPct}
                              name="validated"
                              align="right"
                            />
                          </td>
                          <td className="py-2 px-2 text-right tab-num" style={META}>
                            {appr != null ? `${appr}%` : "—"}
                          </td>
                          <td className="py-2 px-2 text-right tab-num">{fmtUsd(row.rebatePaid)}</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap tabular-nums tab-num">
                            <div>{fmtUsd(row.receiptPurchaseTotal)}</div>
                            <TableHairlineMeter
                              pct={retailBarPct}
                              name="retail-spend"
                              align="right"
                            />
                          </td>
                          <td
                            className="py-2 pl-2 pr-3 text-right tab-num font-semibold whitespace-nowrap"
                            style={
                              mult != null && mult >= 1 && !isLowSample
                                ? { color: "var(--spark-ok-ink)" }
                                : META
                            }
                            title={
                              isLowSample
                                ? "Low sample (fewer than 3 validated receipts)"
                                : undefined
                            }
                          >
                            {mult != null ? (
                              <>
                                <span>{mult.toFixed(1)}×</span>
                                {isLowSample ? (
                                  <span
                                    data-testid="rebates-low-sample-badge"
                                    className="ml-1 text-[11px] font-normal"
                                    style={META}
                                  >
                                    (n={row.validated})
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

const VALID_REBATE_RANGES = new Set<PilotRangeKey>([
  "all",
  "30d",
  "90d",
  "ytd",
  "custom",
]);

function parseExplicitRebateRangeParam(
  raw: string | null,
): PilotRangeKey | null {
  const clean = (raw || "").trim().toLowerCase();
  if (VALID_REBATE_RANGES.has(clean as PilotRangeKey)) {
    return clean as PilotRangeKey;
  }
  if (clean === "30") return "30d";
  if (clean === "90") return "90d";
  return null;
}

function withRebatesPeriodQuery(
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

export const ClientRebatesPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const sharedPeriod = useReportingPeriodStore((s) => s.period);
  const setSharedPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const [range, setRange] = useState<PilotRangeKey>(() => {
    const explicitUrl =
      parseExplicitRebateRangeParam(searchParams.get("range")) ??
      parseExplicitRebateRangeParam(searchParams.get("period"));
    if (explicitUrl) return explicitUrl;
    const storedPeriod = useReportingPeriodStore.getState().period;
    if (storedPeriod) {
      const mapped = periodToPilotPeriodKey(storedPeriod, "90d");
      return mapped === "180d" ? "90d" : mapped;
    }
    return "90d";
  });
  const [customStart, setCustomStart] = useState(
    () => searchParams.get("from") ?? "",
  );
  const [customEnd, setCustomEnd] = useState(
    () => searchParams.get("to") ?? "",
  );
  const [campaignId, setCampaignId] = useState<string | null>(
    () => searchParams.get("campaign") || null,
  );
  const [isPending, startTransition] = useTransition();
  const prevSharedPeriodRef = useRef(sharedPeriod);

  useEffect(() => {
    if (sharedPeriod === prevSharedPeriodRef.current) return;
    prevSharedPeriodRef.current = sharedPeriod;
    if (!sharedPeriod) return;
    const explicitUrl =
      parseExplicitRebateRangeParam(searchParams.get("range")) ??
      parseExplicitRebateRangeParam(searchParams.get("period"));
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

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (k: string, v: string) => {
      if (v) next.set(k, v);
      else next.delete(k);
    };
    setOrDelete("range", range === "90d" ? "" : range);
    setOrDelete("from", range === "custom" ? customStart.trim() : "");
    setOrDelete("to", range === "custom" ? customEnd.trim() : "");
    setOrDelete("campaign", campaignId ?? "");
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [range, customStart, customEnd, campaignId, searchParams, setSearchParams]);

  const { periodStart, periodEnd } = useMemo(
    () => resolvePilotPeriod(range, customStart, customEnd),
    [range, customStart, customEnd],
  );

  const hubTabs = useMemo(
    () =>
      withRebatesPeriodQuery(
        REPORTS_HUB_TABS,
        "/reports/rebates",
        range,
        customStart,
        customEnd,
      ),
    [range, customStart, customEnd],
  );

  return (
    <Layout>
      <div className="space-y-5 w-full max-w-[1600px] spark-scale">
        <SparkHubTabs tabs={hubTabs} ariaLabel="Analytics views" />
        <SparkPageHeader
          title="Rebates & Verified Trial"
          support="Verified receipt redemptions, retail basket spend, and printable QR signage."
          action={
            <PilotPeriodBar
              range={range}
              onRangeChange={handleRangeChange}
              customStart={customStart}
              onCustomStartChange={(v) => startTransition(() => setCustomStart(v))}
              customEnd={customEnd}
              onCustomEndChange={(v) => startTransition(() => setCustomEnd(v))}
              ariaLabel="Rebate analytics date window"
            />
          }
        />
        <TerritoryScopeBadge
          scope={scope}
          onResetToNational={() => startTransition(() => setMode("national"))}
        />
        {isPending ? <div className="spark-transition-hairline" aria-hidden="true" /> : null}
        {tenantId ? (
          <div className={isPending ? "spark-pending-dim" : undefined}>
            <ErrorBoundary key={String(tenantId)}>
              <Suspense fallback={<PanelSkeleton label="Loading rebate analytics" />}>
                <RebatesBody
                  tenantId={String(tenantId)}
                  scope={scope}
                  campaignId={campaignId}
                  setCampaignId={(v) => startTransition(() => setCampaignId(v))}
                  startDate={periodStart}
                  endDate={periodEnd}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        ) : (
          <SparkEmptyState
            illustration="reports-pos"
            title="Select a workspace"
            body="Choose a brand workspace to view consumer rebate performance."
          />
        )}
      </div>
    </Layout>
  );
};

export default ClientRebatesPage;

/**
 * Dedicated "Results & Proof" tab scoped to a single Activation Plan:
 * Executive Plan Readout (on-demand grounded AI brief), Copy Plan Brief &
 * Export CSV actions, Fused KPI header band, budget & unit economics, channel
 * breakdown, weekly velocity, sortable market/venue/SKU tables with inline
 * proportional micro-bars, photo wall & shopper quotes.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Camera,
  Check,
  Copy,
  Download,
  FileText,
  Quote,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { ActivationPlanResultsQuery } from "@/api/queries/ActivationPlanResultsQuery";
import type { ActivationPlanResultsQuery as ActivationPlanResultsQueryType } from "@api/queries/__generated__/ActivationPlanResultsQuery.graphql";
import { ActivationPlanAiBriefQuery } from "@/api/queries/ActivationPlanAiBriefQuery";
import type { ActivationPlanAiBriefQuery as ActivationPlanAiBriefQueryType } from "@api/queries/__generated__/ActivationPlanAiBriefQuery.graphql";
import SharedPhotoGallerySheet, {
  type SharedPhotoGalleryItem,
} from "@/public/SharedPhotoGallerySheet";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import type { FusedKpiTabItem } from "@/components/charts/fusedKpiTabs";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { PLAN_CHANNELS, isPlanChannelKey } from "./planChannels";
import { isPureCaseDropChannels } from "./planHealth";
import RecapPhotoImg from "@/recap/RecapPhotoImg";

export interface PlanResultsTargets {
  name: string;
  channels?: readonly string[];
  targetCount?: number | null;
  targetSamples?: number | null;
  targetUnitsSold?: number | null;
  targetCases?: number | null;
  budgetDollars?: number | null;
}

type PlanResultsData = NonNullable<
  ActivationPlanResultsQueryType["response"]["activationPlanResults"]
>;
type PlanAiBrief =
  ActivationPlanAiBriefQueryType["response"]["activationPlanAiBrief"];

type SortDir = "asc" | "desc";
type MarketSortKey = "market" | "verified" | "samples" | "unitsSold" | "conversionPct";
type VenueSortKey =
  | "venue"
  | "visits"
  | "consumersSampled"
  | "unitsSold"
  | "conversionPct"
  | "casesCommitted";

function fmtInt(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtMoney(n: number): string {
  return `$${n.toLocaleString("en-US", {
    minimumFractionDigits: n >= 100 ? 0 : 2,
    maximumFractionDigits: n >= 100 ? 0 : 2,
  })}`;
}

function pctOf(actual: number, target?: number | null): number | null {
  if (!target || target <= 0) return null;
  return Math.min(100, Math.round((actual / target) * 100));
}

function formatWeekDate(iso: string): string {
  const parts = iso.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return iso;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(
    "en-US",
    {
      month: "short",
      day: "numeric",
    },
  );
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function marketConversionPct(samples: number, unitsSold: number): number | null {
  if (samples <= 0 || unitsSold <= 0) return null;
  return Math.round((unitsSold / samples) * 1000) / 10;
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildPlanResultsBriefText(opts: {
  targets: PlanResultsTargets;
  results: PlanResultsData;
  pureDrop: boolean;
  aiBrief?: PlanAiBrief | null;
}): string {
  const { targets, results, pureDrop, aiBrief } = opts;
  const { kpis, byMarket, topVenues } = results;
  const targetTotal = targets.targetCount ?? kpis.plannedCount;
  const pacingPct =
    targetTotal > 0 ? Math.min(100, Math.round((kpis.verifiedCount / targetTotal) * 100)) : null;

  const lines: string[] = [
    `${targets.name} — Campaign Results Brief`,
    "",
    `Pacing: ${fmtInt(kpis.verifiedCount)} / ${fmtInt(targetTotal)} ${pureDrop ? "delivered drops" : "verified stops"}${pacingPct != null ? ` (${pacingPct}%)` : ""} · ${fmtInt(kpis.plannedCount)} scheduled · ${fmtInt(kpis.executedCount)} recapped`,
    `Consumers sampled: ${fmtInt(kpis.consumersSampled)}${targets.targetSamples ? ` (${pctOf(kpis.consumersSampled, targets.targetSamples)}% of ${fmtInt(targets.targetSamples)} goal)` : ""}`,
    `Units sold: ${fmtInt(kpis.unitsSold)}${kpis.conversionPct != null ? ` (${kpis.conversionPct}% sample-to-sale)` : ""}`,
  ];

  if (kpis.casesCommitted > 0 || targets.targetCases) {
    lines.push(
      `Cases dropped: ${fmtInt(kpis.casesCommitted)}${targets.targetCases ? ` (${pctOf(kpis.casesCommitted, targets.targetCases)}% of ${fmtInt(targets.targetCases)} target)` : ""}`,
    );
  }
  if (kpis.costPerSample != null || kpis.costPerUnit != null) {
    const econ = [
      kpis.costPerSample != null ? `${fmtMoney(kpis.costPerSample)}/sample` : "",
      kpis.costPerUnit != null ? `${fmtMoney(kpis.costPerUnit)}/unit` : "",
    ].filter(Boolean);
    lines.push(`Unit economics: ${econ.join(" · ")}`);
  }

  if (byMarket.length > 0) {
    lines.push("", "Top markets:");
    for (const m of byMarket.slice(0, 5)) {
      const conv = marketConversionPct(m.samples, m.unitsSold);
      lines.push(
        `• ${m.market}: ${m.verified}/${m.planned} ${pureDrop ? "drops" : "stops"}, ${fmtInt(m.samples)} sampled, ${fmtInt(m.unitsSold)} units sold${conv != null ? ` (${conv}%)` : ""}`,
      );
    }
  }

  if (topVenues.length > 0) {
    lines.push("", "Top venues:");
    for (const v of topVenues.slice(0, 5)) {
      const loc = [v.city, v.state].filter(Boolean).join(", ");
      lines.push(
        `• ${v.venue}${loc ? ` (${loc})` : ""}: ${v.visits} visit${v.visits === 1 ? "" : "s"}, ${fmtInt(v.consumersSampled)} sampled, ${fmtInt(v.unitsSold)} units sold${v.conversionPct != null ? ` (${v.conversionPct}%)` : ""}`,
      );
    }
  }

  if (aiBrief?.ok && (aiBrief.headline || aiBrief.summary)) {
    lines.push("", "Executive readout:");
    if (aiBrief.headline) lines.push(aiBrief.headline);
    if (aiBrief.summary) lines.push(aiBrief.summary);
    for (const bullet of aiBrief.bullets.filter((b) => b.trim())) {
      lines.push(`• ${bullet.trim()}`);
    }
  }

  return lines.join("\n");
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildPlanResultsCsv(results: PlanResultsData): string {
  const header = [
    "Section",
    "Name",
    "City",
    "State",
    "Channel",
    "Planned",
    "Verified / Visits",
    "Consumers Sampled",
    "Units Sold",
    "Conversion %",
    "Cases Dropped",
  ];
  const rows: (string | number | null | undefined)[][] = [];

  for (const m of results.byMarket) {
    const conv = marketConversionPct(m.samples, m.unitsSold);
    rows.push([
      "Market",
      m.market,
      "",
      "",
      "",
      m.planned,
      m.verified,
      m.samples,
      m.unitsSold,
      conv != null ? `${conv}%` : "",
      "",
    ]);
  }

  for (const v of results.topVenues) {
    const chMeta = isPlanChannelKey(v.channel) ? PLAN_CHANNELS[v.channel] : null;
    rows.push([
      "Venue",
      v.venue,
      v.city ?? "",
      v.state ?? "",
      chMeta?.shortLabel ?? v.channel,
      "",
      v.visits,
      v.consumersSampled,
      v.unitsSold,
      v.conversionPct != null ? `${v.conversionPct}%` : "",
      v.casesCommitted,
    ]);
  }

  for (const s of results.skus) {
    rows.push([
      "SKU",
      s.name,
      "",
      "",
      "",
      "",
      s.visits,
      s.samples,
      "",
      "",
      "",
    ]);
  }

  return [
    header.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}

function downloadCsvFile(filename: string, csv: string): void {
  const blob = new Blob([`${csv}\n`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Layout-matched skeleton mirroring the KPI band, readout card & 2-column tables. */
export const PlanResultsSkeleton: React.FC = () => (
  <div
    className="space-y-6"
    aria-busy="true"
    aria-label="Loading campaign results"
    data-testid="plan-results-skeleton"
  >
    {/* Action bar + Executive readout shell */}
    <div className="spark-card p-5 sm:p-6 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1.5">
          <div className="spark-skeleton skeleton-block h-4 w-44 rounded" />
          <div className="spark-skeleton skeleton-block h-3 w-64 rounded" />
        </div>
        <div className="flex items-center gap-2">
          <div className="spark-skeleton skeleton-block h-8 w-36 rounded-lg" />
          <div className="spark-skeleton skeleton-block h-8 w-28 rounded-lg" />
        </div>
      </div>
    </div>

    {/* 5-tile fused KPI band */}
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
            <div className="spark-skeleton skeleton-block h-7 w-20 rounded" />
            <div className="spark-skeleton skeleton-block h-3 w-32 rounded" />
          </div>
        ))}
      </div>
    </div>

    {/* 2-column velocity + tables skeleton */}
    <div className="grid lg:grid-cols-2 gap-5">
      {[0, 1].map((col) => (
        <div key={col} className="spark-card p-5 sm:p-6 space-y-3">
          <div className="spark-skeleton skeleton-block h-4 w-40 rounded" />
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-3 py-2"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <div className="spark-skeleton skeleton-block h-3.5 w-36 rounded" />
              <div className="spark-skeleton skeleton-block h-3.5 w-20 rounded" />
            </div>
          ))}
        </div>
      ))}
    </div>
  </div>
);

const SortGlyph: React.FC<{ active: boolean; dir: SortDir }> = ({
  active,
  dir,
}) => {
  if (!active) {
    return (
      <ArrowUpDown
        size={11}
        strokeWidth={1.75}
        className="opacity-45 shrink-0"
        aria-hidden="true"
      />
    );
  }
  return dir === "asc" ? (
    <ArrowUp size={11.5} strokeWidth={2} className="shrink-0" aria-hidden="true" />
  ) : (
    <ArrowDown size={11.5} strokeWidth={2} className="shrink-0" aria-hidden="true" />
  );
};

export const PlanResultsTab: React.FC<{
  planUuid: string;
  refreshKey: number;
  targets: PlanResultsTargets;
}> = ({ planUuid, refreshKey, targets }) => {
  const location = useLocation();
  const relayEnv = useRelayEnvironment();
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);

  // On-demand Executive Plan Readout state
  const [aiBrief, setAiBrief] = useState<PlanAiBrief | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiReqIdRef = useRef(0);

  // Table sort state
  const [marketSort, setMarketSort] = useState<{
    key: MarketSortKey;
    dir: SortDir;
  }>({ key: "samples", dir: "desc" });
  const [venueSort, setVenueSort] = useState<{
    key: VenueSortKey;
    dir: SortDir;
  }>({ key: "unitsSold", dir: "desc" });

  useEffect(() => {
    aiReqIdRef.current += 1;
    setAiBrief(null);
    setAiLoading(false);
    setAiError(null);
  }, [planUuid]);

  const recapReturnState = {
    from: `${location.pathname}${location.search}`,
    fromLabel: "Plan",
  };

  const data = useLazyLoadQuery<ActivationPlanResultsQueryType>(
    ActivationPlanResultsQuery,
    { uuid: planUuid },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `plan-results|${planUuid}|${refreshKey}`,
    },
  );

  const results = data.activationPlanResults;
  const pureDrop = isPureCaseDropChannels(targets.channels);

  const runPlanAiReadout = useCallback(
    async (forceRefresh = false) => {
      if (aiLoading || !planUuid) return;
      const reqId = ++aiReqIdRef.current;
      setAiLoading(true);
      setAiError(null);
      try {
        const res = await fetchQuery<ActivationPlanAiBriefQueryType>(
          relayEnv,
          ActivationPlanAiBriefQuery,
          { uuid: planUuid },
          { fetchPolicy: forceRefresh ? "network-only" : "store-or-network" },
        ).toPromise();
        if (aiReqIdRef.current !== reqId) return;
        const brief = res?.activationPlanAiBrief ?? null;
        if (!brief) {
          setAiError("Unable to generate executive plan readout right now.");
          return;
        }
        setAiBrief(brief);
      } catch {
        if (aiReqIdRef.current !== reqId) return;
        setAiError("Unable to generate executive plan readout right now.");
      } finally {
        if (aiReqIdRef.current === reqId) {
          setAiLoading(false);
        }
      }
    },
    [aiLoading, planUuid, relayEnv],
  );

  const galleryItems: SharedPhotoGalleryItem[] = useMemo(() => {
    if (!results?.photos) return [];
    return results.photos.map((p, idx) => ({
      id: `${p.recapUuid ?? "photo"}-${idx}`,
      url: p.url,
      title: p.venue ?? targets.name,
      caption: p.caption ?? undefined,
      group: p.venue ?? "Field photos",
      meta: p.date ?? undefined,
    }));
  }, [results?.photos, targets.name]);

  const outcomeKpis = useMemo<FusedKpiTabItem[]>(() => {
    if (!results) return [];
    const { kpis } = results;
    const spendBasis =
      kpis.actualSpend > 0 ? kpis.actualSpend : targets.budgetDollars ?? 0;

    return [
      {
        key: "verified",
        label: pureDrop ? "Delivered drops" : "Verified stops",
        figure: `${fmtInt(kpis.verifiedCount)} / ${fmtInt(targets.targetCount ?? kpis.plannedCount)}`,
        note: pureDrop
          ? `${fmtInt(kpis.plannedCount)} scheduled drops`
          : `${fmtInt(kpis.plannedCount)} scheduled · ${fmtInt(kpis.executedCount)} recapped`,
      },
      {
        key: "sampled",
        label: "Consumers sampled",
        figure: fmtInt(kpis.consumersSampled),
        note: targets.targetSamples
          ? `${pctOf(kpis.consumersSampled, targets.targetSamples)}% of ${fmtInt(targets.targetSamples)} goal`
          : kpis.firstTimeConsumers > 0
            ? `${fmtInt(kpis.firstTimeConsumers)} first-time tasters`
            : "Across verified recaps",
      },
      {
        key: "sold",
        label: "Units sold",
        figure: fmtInt(kpis.unitsSold),
        note:
          kpis.conversionPct != null
            ? `${kpis.conversionPct}% sample-to-sale`
            : targets.targetUnitsSold
              ? `Goal: ${fmtInt(targets.targetUnitsSold)}`
              : "Retail velocity",
      },
      {
        key: "cases",
        label: "Cases dropped",
        figure: fmtInt(kpis.casesCommitted),
        note: targets.targetCases
          ? `${pctOf(kpis.casesCommitted, targets.targetCases)}% of ${fmtInt(targets.targetCases)} target`
          : "Seeded & allocated cases",
      },
      {
        key: "economics",
        label: "Unit economics",
        figure:
          kpis.costPerSample != null
            ? fmtMoney(kpis.costPerSample)
            : spendBasis > 0
              ? fmtMoney(spendBasis)
              : "—",
        note:
          kpis.costPerSample != null
            ? `per sample${kpis.costPerUnit != null ? ` · ${fmtMoney(kpis.costPerUnit)}/unit` : ""}`
            : targets.budgetDollars
              ? `Budget ${fmtMoney(targets.budgetDollars)}`
              : "Add budget to track ROI",
      },
    ];
  }, [results, targets, pureDrop]);

  const sortedMarkets = useMemo(() => {
    const raw = results?.byMarket ?? [];
    const enriched = raw.map((m) => ({
      ...m,
      conversionPct: marketConversionPct(m.samples, m.unitsSold),
    }));
    const dir = marketSort.dir === "asc" ? 1 : -1;
    return [...enriched].sort((a, b) => {
      switch (marketSort.key) {
        case "market":
          return a.market.localeCompare(b.market) * dir;
        case "verified":
          return (a.verified - b.verified || a.planned - b.planned) * dir;
        case "samples":
          return (a.samples - b.samples) * dir;
        case "unitsSold":
          return (a.unitsSold - b.unitsSold) * dir;
        case "conversionPct": {
          const av = a.conversionPct;
          const bv = b.conversionPct;
          if (av == null && bv == null) return 0;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av - bv) * dir;
        }
      }
    });
  }, [results?.byMarket, marketSort]);

  const sortedVenues = useMemo(() => {
    const raw = results?.topVenues ?? [];
    const dir = venueSort.dir === "asc" ? 1 : -1;
    return [...raw].sort((a, b) => {
      switch (venueSort.key) {
        case "venue":
          return a.venue.localeCompare(b.venue) * dir;
        case "visits":
          return (a.visits - b.visits) * dir;
        case "consumersSampled":
          return (a.consumersSampled - b.consumersSampled) * dir;
        case "unitsSold":
          return (a.unitsSold - b.unitsSold) * dir;
        case "conversionPct": {
          const av = a.conversionPct;
          const bv = b.conversionPct;
          if (av == null && bv == null) return 0;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av - bv) * dir;
        }
        case "casesCommitted":
          return (a.casesCommitted - b.casesCommitted) * dir;
      }
    });
  }, [results?.topVenues, venueSort]);

  const marketMaxes = useMemo(() => {
    const list = results?.byMarket ?? [];
    return {
      samples: Math.max(0, ...list.map((m) => m.samples)),
      unitsSold: Math.max(0, ...list.map((m) => m.unitsSold)),
      conversionPct: Math.max(
        0,
        ...list.map((m) => marketConversionPct(m.samples, m.unitsSold) ?? 0),
      ),
    };
  }, [results?.byMarket]);

  const venueMaxes = useMemo(() => {
    const list = results?.topVenues ?? [];
    return {
      consumersSampled: Math.max(0, ...list.map((v) => v.consumersSampled)),
      unitsSold: Math.max(0, ...list.map((v) => v.unitsSold)),
      conversionPct: Math.max(0, ...list.map((v) => v.conversionPct ?? 0)),
    };
  }, [results?.topVenues]);

  const skuMaxMetric = useMemo(() => {
    const list = results?.skus ?? [];
    return Math.max(0, ...list.map((s) => (s.samples > 0 ? s.samples : s.visits)));
  }, [results?.skus]);

  const toggleMarketSort = (key: MarketSortKey) => {
    setMarketSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "market" ? "asc" : "desc" },
    );
  };

  const toggleVenueSort = (key: VenueSortKey) => {
    setVenueSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "venue" ? "asc" : "desc" },
    );
  };

  const handleCopyBrief = () => {
    if (!results) return;
    const text = buildPlanResultsBriefText({
      targets,
      results,
      pureDrop,
      aiBrief,
    });
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedBrief(true);
    window.setTimeout(() => setCopiedBrief(false), 2000);
  };

  const handleExportCsv = () => {
    if (!results) return;
    const slug = targets.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const csv = buildPlanResultsCsv(results);
    downloadCsvFile(
      `${slug || "plan"}-results-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
  };

  if (!results) {
    return (
      <div
        className="spark-card p-8 text-center text-sm"
        style={{ color: "var(--plan-muted)" }}
      >
        Campaign results unavailable.
      </div>
    );
  }

  const { kpis, byChannel, weekly, topVenues, byMarket, skus, photos, quotes } =
    results;

  const hasAnyActivity =
    kpis.plannedCount > 0 ||
    kpis.consumersSampled > 0 ||
    kpis.unitsSold > 0 ||
    kpis.casesCommitted > 0;

  if (!hasAnyActivity) {
    return (
      <div className="spark-card p-8 sm:p-10 text-center space-y-2">
        <TrendingUp
          size={24}
          className="mx-auto opacity-60"
          aria-hidden="true"
        />
        <p className="font-semibold">No campaign results yet</p>
        <p
          className="text-sm max-w-md mx-auto"
          style={{ color: "var(--plan-muted)" }}
        >
          Once stops or case drops on this plan are scheduled and delivered or
          recapped, live sampling totals, conversion, channel performance,
          photos, and shopper quotes roll up here automatically.
        </p>
      </div>
    );
  }

  const maxWeekSamples = Math.max(
    1,
    ...weekly.map((w) => Math.max(w.samples, w.planned * 25)),
  );
  const aiBullets = (aiBrief?.bullets ?? []).filter((b) => b.trim());
  const canExportCsv =
    byMarket.length > 0 || topVenues.length > 0 || skus.length > 0;

  return (
    <div className="space-y-6 spark-fade-in">
      {/* 0. Plan Results Header Actions + On-Demand Executive Plan Readout */}
      <section
        className="spark-card spark-data-card rounded-xl p-5 sm:p-6"
        data-testid="plan-ai-readout-card"
        aria-label="Executive Plan Readout"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className="mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-[8px] shrink-0"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-text-secondary)",
              }}
              aria-hidden="true"
            >
              <FileText size={14.5} strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <h3
                className="display text-base sm:text-lg font-bold m-0"
                style={{ letterSpacing: "-0.02em", color: "var(--spark-text)" }}
              >
                Executive Plan Readout
              </h3>
              <p
                className="text-xs mt-0.5 m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {aiBrief?.ok
                  ? "Grounded in approved plan actuals"
                  : "On-demand synthesis grounded in approved plan actuals"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {aiBrief ? (
              <button
                type="button"
                data-testid="plan-ai-refresh-btn"
                onClick={() => void runPlanAiReadout(true)}
                disabled={aiLoading}
                className="px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  border: "1px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                }}
              >
                <RefreshCw
                  size={12.5}
                  strokeWidth={2}
                  className={aiLoading ? "animate-spin" : ""}
                  aria-hidden="true"
                />
                <span>{aiLoading ? "Refreshing…" : "Refresh"}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="plan-generate-ai-readout-btn"
                onClick={() => void runPlanAiReadout(false)}
                disabled={aiLoading}
                className="px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                  border: "1px solid var(--spark-lime)",
                }}
              >
                <FileText size={13} strokeWidth={2} aria-hidden="true" />
                <span>
                  {aiLoading ? "Generating readout…" : "Generate Plan Readout"}
                </span>
              </button>
            )}

            <button
              type="button"
              data-testid="plan-results-copy-brief-btn"
              onClick={handleCopyBrief}
              className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98]"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2)",
                color: "var(--spark-text)",
              }}
              title="Copy plain-text plan summary for Slack or email"
            >
              {copiedBrief ? (
                <Check size={13} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>{copiedBrief ? "Copied Brief" : "Copy Plan Brief"}</span>
            </button>

            <button
              type="button"
              data-testid="plan-results-export-csv-btn"
              onClick={handleExportCsv}
              disabled={!canExportCsv}
              className="px-2.5 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
              style={{
                border: "1px solid var(--spark-border)",
                background: "transparent",
                color: "var(--spark-text)",
              }}
              title="Download markets, top venues, and SKU performance as CSV"
            >
              <Download size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {aiLoading ? (
          <div
            className="mt-4 space-y-2.5"
            aria-busy="true"
            aria-label="Generating executive plan readout"
          >
            <div className="spark-skeleton skeleton-block h-4 w-2/3 rounded" />
            <div className="spark-skeleton skeleton-block h-3.5 w-full max-w-2xl rounded" />
            <div className="spark-skeleton skeleton-block h-3.5 w-5/6 max-w-xl rounded" />
          </div>
        ) : aiBrief ? (
          aiBrief.ok ? (
            <>
              <div className="mt-4 max-w-3xl flex flex-col gap-2.5">
                {aiBrief.headline ? (
                  <p
                    className="display text-base font-semibold leading-snug m-0"
                    style={{
                      color: "var(--spark-text)",
                      letterSpacing: "-0.015em",
                    }}
                  >
                    {aiBrief.headline}
                  </p>
                ) : null}
                {aiBrief.summary ? (
                  <p
                    className="text-sm leading-relaxed m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {aiBrief.summary}
                  </p>
                ) : null}
                {aiBullets.length > 0 ? (
                  <ul className="m-0 pl-5 list-disc flex flex-col gap-1.5">
                    {aiBullets.map((line, index) => (
                      <li
                        key={`${index}-${line}`}
                        className="text-sm leading-relaxed"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div
                className="mt-4 pt-3 flex items-center justify-between gap-2 flex-wrap"
                style={{
                  borderTop:
                    "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full"
                  style={{
                    background: "var(--spark-ok-bg, rgba(0, 121, 92, 0.1))",
                    color: "var(--spark-ok-ink, #00795c)",
                    border: "1px solid var(--spark-ok-border, rgba(0, 121, 92, 0.24))",
                  }}
                >
                  Grounded in approved plan actuals
                </span>
                {aiBrief.generatedAt ? (
                  <span
                    className="text-[11px] tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Generated{" "}
                    {new Date(aiBrief.generatedAt).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <div
              className="mt-4 rounded-xl px-4 py-3 text-sm"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
              role="status"
            >
              {aiBrief.reason?.trim() ||
                "Not enough approved plan actuals to generate an executive readout yet."}
            </div>
          )
        ) : (
          <p
            className="text-sm mt-3 m-0 max-w-2xl leading-relaxed"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Generate an executive headline, concise summary, and action bullets
            grounded strictly in verified stops, sampling volume, and retail
            velocity on this plan.
          </p>
        )}

        {aiError ? (
          <p
            className="text-sm mt-3 m-0"
            role="status"
            style={{ color: "var(--spark-orange)" }}
          >
            {aiError}
          </p>
        ) : null}
      </section>

      {/* 1. Outcome KPI Band */}
      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          items={outcomeKpis}
          ariaLabel="Campaign outcome metrics"
        />
      </div>

      {/* 2. Channel Breakdown */}
      {byChannel.length > 0 ? (
        <div className="spark-card p-5 sm:p-6 space-y-4">
          <h3 className="font-semibold text-base">Performance by channel</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {byChannel.map((row) => {
              const meta = isPlanChannelKey(row.channel)
                ? PLAN_CHANNELS[row.channel]
                : null;
              return (
                <div
                  key={row.channel}
                  className="rounded-xl p-4 space-y-2.5"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface-2)",
                  }}
                >
                  <span
                    className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                    style={{
                      background:
                        meta?.badgeBg ?? "rgba(var(--spark-ink-rgb),0.08)",
                      color: meta?.badgeText ?? "var(--spark-text)",
                    }}
                  >
                    {row.label}
                  </span>
                  <div className="grid grid-cols-2 gap-2.5 text-xs tab-num pt-1">
                    <div>
                      <span
                        style={{ color: "var(--plan-faint)" }}
                        className="block"
                      >
                        {row.channel === "product_seeding"
                          ? "Delivered"
                          : "Verified"}
                      </span>
                      <strong className="text-sm">
                        {row.verified} / {row.planned}
                      </strong>
                    </div>
                    {row.channel === "product_seeding" ? (
                      <div>
                        <span
                          style={{ color: "var(--plan-faint)" }}
                          className="block"
                        >
                          Cases
                        </span>
                        <strong className="text-sm">
                          {fmtInt(row.casesCommitted)}
                        </strong>
                      </div>
                    ) : (
                      <div>
                        <span
                          style={{ color: "var(--plan-faint)" }}
                          className="block"
                        >
                          Samples
                        </span>
                        <strong className="text-sm">
                          {fmtInt(row.samples)}
                        </strong>
                      </div>
                    )}
                    {row.unitsSold > 0 ? (
                      <div>
                        <span
                          style={{ color: "var(--plan-faint)" }}
                          className="block"
                        >
                          Units sold
                        </span>
                        <strong className="text-sm">
                          {fmtInt(row.unitsSold)}
                        </strong>
                      </div>
                    ) : null}
                    {row.channel !== "product_seeding" &&
                    row.casesCommitted > 0 ? (
                      <div>
                        <span
                          style={{ color: "var(--plan-faint)" }}
                          className="block"
                        >
                          Cases
                        </span>
                        <strong className="text-sm">
                          {fmtInt(row.casesCommitted)}
                        </strong>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 3. Weekly Velocity + Market Breakdown */}
      <div className="grid lg:grid-cols-2 gap-5">
        {weekly.length > 0 ? (
          <div className="spark-card p-5 sm:p-6 space-y-4">
            <h3 className="font-semibold text-base">
              Weekly cadence &amp; velocity
            </h3>
            <div className="space-y-3">
              {weekly.map((w) => {
                const metric = w.samples > 0 ? w.samples : w.planned * 25;
                const widthPct = Math.max(
                  6,
                  Math.round((metric / maxWeekSamples) * 100),
                );
                return (
                  <div key={w.weekStart} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs tab-num">
                      <span style={{ color: "var(--plan-muted)" }}>
                        Week of {formatWeekDate(w.weekStart)}
                      </span>
                      <span>
                        <strong>
                          {w.completed}/{w.planned}
                        </strong>{" "}
                        {pureDrop ? "delivered" : "done"}
                        {w.samples > 0 ? ` · ${fmtInt(w.samples)} sampled` : ""}
                        {w.unitsSold > 0
                          ? ` · ${fmtInt(w.unitsSold)} sold`
                          : ""}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${widthPct}%`,
                          background:
                            w.completed > 0
                              ? "var(--spark-lime)"
                              : "rgba(var(--spark-accent-rgb), 0.45)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {sortedMarkets.length > 0 ? (
          <div className="spark-card p-5 sm:p-6 space-y-4">
            <h3 className="font-semibold text-base">By market</h3>
            <div className="spark-table-scroll max-h-[420px] overflow-y-auto">
              <table
                className="w-full text-left text-sm"
                style={{ borderCollapse: "collapse" }}
              >
                <thead className="spark-sticky-thead">
                  <tr
                    className="text-[11px] uppercase tracking-wider"
                    style={{
                      color: "var(--plan-faint)",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th
                      scope="col"
                      aria-sort={
                        marketSort.key === "market"
                          ? marketSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 pr-2 font-semibold"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMarketSort("market")}
                        className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            marketSort.key === "market"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Market</span>
                        <SortGlyph
                          active={marketSort.key === "market"}
                          dir={marketSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        marketSort.key === "verified"
                          ? marketSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMarketSort("verified")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            marketSort.key === "verified"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>{pureDrop ? "Drops" : "Stops"}</span>
                        <SortGlyph
                          active={marketSort.key === "verified"}
                          dir={marketSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        marketSort.key === "samples"
                          ? marketSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMarketSort("samples")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            marketSort.key === "samples"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Samples</span>
                        <SortGlyph
                          active={marketSort.key === "samples"}
                          dir={marketSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        marketSort.key === "unitsSold"
                          ? marketSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMarketSort("unitsSold")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            marketSort.key === "unitsSold"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Units sold</span>
                        <SortGlyph
                          active={marketSort.key === "unitsSold"}
                          dir={marketSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        marketSort.key === "conversionPct"
                          ? marketSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 pl-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMarketSort("conversionPct")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            marketSort.key === "conversionPct"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Conv. %</span>
                        <SortGlyph
                          active={marketSort.key === "conversionPct"}
                          dir={marketSort.dir}
                        />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedMarkets.map((m) => {
                    const samplesBarPct = computeMicroBarPct(
                      m.samples,
                      marketMaxes.samples,
                    );
                    const unitsBarPct = computeMicroBarPct(
                      m.unitsSold,
                      marketMaxes.unitsSold,
                    );
                    const convBarPct = computeMicroBarPct(
                      m.conversionPct,
                      marketMaxes.conversionPct,
                    );
                    return (
                      <tr
                        key={m.market}
                        style={{ borderBottom: "1px solid var(--spark-border)" }}
                      >
                        <td className="py-2.5 pr-2 font-medium">{m.market}</td>
                        <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                          {m.verified} / {m.planned}
                        </td>
                        <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                          <div className="relative inline-flex min-w-[64px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                            {samplesBarPct > 0 ? (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                style={{
                                  width: `${samplesBarPct}%`,
                                  background: "rgba(var(--spark-ink-rgb), 0.11)",
                                }}
                              />
                            ) : null}
                            <span className="relative z-[1]">
                              {fmtInt(m.samples)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right tab-num font-semibold whitespace-nowrap">
                          <div className="relative inline-flex min-w-[64px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                            {unitsBarPct > 0 ? (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                style={{
                                  width: `${unitsBarPct}%`,
                                  background: "rgba(var(--spark-ok-rgb), 0.16)",
                                }}
                              />
                            ) : null}
                            <span className="relative z-[1]">
                              {fmtInt(m.unitsSold)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 pl-2 text-right tab-num whitespace-nowrap">
                          {m.conversionPct != null ? (
                            <div className="relative inline-flex min-w-[54px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                              {convBarPct > 0 ? (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                  style={{
                                    width: `${convBarPct}%`,
                                    background:
                                      "rgba(var(--spark-ok-rgb), 0.12)",
                                  }}
                                />
                              ) : null}
                              <span className="relative z-[1]">
                                {m.conversionPct}%
                              </span>
                            </div>
                          ) : (
                            <span style={{ color: "var(--plan-faint)" }}>—</span>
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
      </div>

      {/* 4. Top Venues / Drops + SKU Leaderboard */}
      <div className="grid lg:grid-cols-3 gap-5">
        {sortedVenues.length > 0 ? (
          <div className="spark-card p-5 sm:p-6 lg:col-span-2 space-y-4">
            <h3 className="font-semibold text-base">
              Top venues, events &amp; case drop accounts
            </h3>
            <div className="spark-table-scroll max-h-[460px] overflow-y-auto">
              <table
                className="w-full text-left text-sm"
                style={{ borderCollapse: "collapse" }}
              >
                <thead className="spark-sticky-thead">
                  <tr
                    className="text-[11px] uppercase tracking-wider"
                    style={{
                      color: "var(--plan-faint)",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th
                      scope="col"
                      aria-sort={
                        venueSort.key === "venue"
                          ? venueSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 pr-2 font-semibold"
                    >
                      <button
                        type="button"
                        onClick={() => toggleVenueSort("venue")}
                        className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            venueSort.key === "venue"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Venue / Account</span>
                        <SortGlyph
                          active={venueSort.key === "venue"}
                          dir={venueSort.dir}
                        />
                      </button>
                    </th>
                    <th scope="col" className="py-2 pr-2 font-semibold">
                      Channel
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        venueSort.key === "visits"
                          ? venueSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleVenueSort("visits")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            venueSort.key === "visits"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Visits</span>
                        <SortGlyph
                          active={venueSort.key === "visits"}
                          dir={venueSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        venueSort.key === "consumersSampled"
                          ? venueSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleVenueSort("consumersSampled")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            venueSort.key === "consumersSampled"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Samples</span>
                        <SortGlyph
                          active={venueSort.key === "consumersSampled"}
                          dir={venueSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        venueSort.key === "unitsSold"
                          ? venueSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleVenueSort("unitsSold")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            venueSort.key === "unitsSold"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Units sold</span>
                        <SortGlyph
                          active={venueSort.key === "unitsSold"}
                          dir={venueSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        venueSort.key === "conversionPct"
                          ? venueSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleVenueSort("conversionPct")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            venueSort.key === "conversionPct"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Conv. %</span>
                        <SortGlyph
                          active={venueSort.key === "conversionPct"}
                          dir={venueSort.dir}
                        />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        venueSort.key === "casesCommitted"
                          ? venueSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="py-2 pl-2 font-semibold text-right whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => toggleVenueSort("casesCommitted")}
                        className="inline-flex items-center justify-end gap-1 font-semibold uppercase tracking-wider bg-transparent border-0 p-0 cursor-pointer hover:text-[var(--spark-text)]"
                        style={{
                          color:
                            venueSort.key === "casesCommitted"
                              ? "var(--spark-text)"
                              : "inherit",
                        }}
                      >
                        <span>Cases</span>
                        <SortGlyph
                          active={venueSort.key === "casesCommitted"}
                          dir={venueSort.dir}
                        />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedVenues.map((v, idx) => {
                    const chMeta = isPlanChannelKey(v.channel)
                      ? PLAN_CHANNELS[v.channel]
                      : null;
                    const samplesBarPct = computeMicroBarPct(
                      v.consumersSampled,
                      venueMaxes.consumersSampled,
                    );
                    const unitsBarPct = computeMicroBarPct(
                      v.unitsSold,
                      venueMaxes.unitsSold,
                    );
                    const convBarPct = computeMicroBarPct(
                      v.conversionPct,
                      venueMaxes.conversionPct,
                    );
                    return (
                      <tr
                        key={`${v.venue}-${v.state ?? ""}-${idx}`}
                        style={{ borderBottom: "1px solid var(--spark-border)" }}
                      >
                        <td className="py-2.5 pr-2">
                          <span className="font-medium block">{v.venue}</span>
                          {v.city || v.state ? (
                            <span
                              className="text-xs"
                              style={{ color: "var(--plan-faint)" }}
                            >
                              {[v.city, v.state].filter(Boolean).join(", ")}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-2">
                          <span
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                            style={{
                              background:
                                chMeta?.badgeBg ??
                                "rgba(var(--spark-ink-rgb),0.08)",
                              color: chMeta?.badgeText ?? "var(--spark-text)",
                            }}
                          >
                            {chMeta?.shortLabel ?? v.channel}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right tab-num">
                          {v.visits}
                        </td>
                        <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                          {v.consumersSampled > 0 ? (
                            <div className="relative inline-flex min-w-[60px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                              {samplesBarPct > 0 ? (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                  style={{
                                    width: `${samplesBarPct}%`,
                                    background:
                                      "rgba(var(--spark-ink-rgb), 0.11)",
                                  }}
                                />
                              ) : null}
                              <span className="relative z-[1]">
                                {fmtInt(v.consumersSampled)}
                              </span>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right tab-num font-semibold whitespace-nowrap">
                          {v.unitsSold > 0 ? (
                            <div className="relative inline-flex min-w-[60px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                              {unitsBarPct > 0 ? (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                  style={{
                                    width: `${unitsBarPct}%`,
                                    background:
                                      "rgba(var(--spark-ok-rgb), 0.16)",
                                  }}
                                />
                              ) : null}
                              <span className="relative z-[1]">
                                {fmtInt(v.unitsSold)}
                              </span>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                          {v.conversionPct != null ? (
                            <div className="relative inline-flex min-w-[54px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                              {convBarPct > 0 ? (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                  style={{
                                    width: `${convBarPct}%`,
                                    background:
                                      "rgba(var(--spark-ok-rgb), 0.12)",
                                  }}
                                />
                              ) : null}
                              <span className="relative z-[1]">
                                {v.conversionPct}%
                              </span>
                            </div>
                          ) : (
                            <span style={{ color: "var(--plan-faint)" }}>—</span>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 text-right tab-num">
                          {v.casesCommitted > 0
                            ? fmtInt(v.casesCommitted)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {skus.length > 0 ? (
          <div className="spark-card p-5 sm:p-6 space-y-4">
            <h3 className="font-semibold text-base">SKUs featured</h3>
            <div className="spark-table-scroll max-h-[460px] overflow-y-auto">
              <table
                className="w-full text-left text-sm"
                style={{ borderCollapse: "collapse" }}
              >
                <thead className="spark-sticky-thead">
                  <tr
                    className="text-[11px] uppercase tracking-wider"
                    style={{
                      color: "var(--plan-faint)",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th scope="col" className="py-2 pr-2 font-semibold">
                      SKU
                    </th>
                    <th
                      scope="col"
                      className="py-2 pl-2 font-semibold text-right whitespace-nowrap"
                    >
                      Samples / Stops
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {skus.map((s) => {
                    const barPct = computeMicroBarPct(
                      s.samples > 0 ? s.samples : s.visits,
                      skuMaxMetric,
                    );
                    return (
                      <tr
                        key={s.name}
                        style={{ borderBottom: "1px solid var(--spark-border)" }}
                      >
                        <td className="py-2.5 pr-2 font-medium max-w-[180px]">
                          <span className="block truncate" title={s.name}>
                            {s.name}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-right tab-num whitespace-nowrap">
                          <div className="relative inline-flex min-w-[92px] justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                            {barPct > 0 ? (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                                style={{
                                  width: `${barPct}%`,
                                  background: "rgba(var(--spark-ink-rgb), 0.11)",
                                }}
                              />
                            ) : null}
                            <span
                              className="relative z-[1] text-xs font-semibold"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {s.samples > 0
                                ? `${fmtInt(s.samples)} sampled`
                                : `${s.visits} stop${s.visits === 1 ? "" : "s"}`}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

      {/* 5. Campaign Photo Wall */}
      {photos.length > 0 ? (
        <div className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-base inline-flex items-center gap-2">
              <Camera size={16} aria-hidden="true" />
              Campaign proof photos ({photos.length})
            </h3>
            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              className="plans-chip text-xs"
            >
              Open photo wall
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {photos.slice(0, 12).map((p, idx) => (
              <div
                key={`${p.url}-${idx}`}
                className="group relative aspect-square rounded-xl overflow-hidden"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <button
                  type="button"
                  onClick={() => setGalleryOpen(true)}
                  className="block w-full h-full cursor-pointer text-left p-0 border-0 bg-transparent"
                >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    preferDirectThumb
                    alt={p.caption || p.venue || "Activation proof photo"}
                    className="w-full h-full"
                    imgClassName="transition group-hover:scale-105"
                  />
                  {p.venue ? (
                    <span
                      className="absolute inset-x-0 bottom-0 px-2 py-1 text-[11px] font-medium truncate"
                      style={{
                        background:
                          "linear-gradient(180deg, transparent, rgba(0,0,0,0.72))",
                        color: "#fff",
                      }}
                    >
                      {p.venue}
                    </span>
                  ) : null}
                </button>
                {p.recapUuid ? (
                  <Link
                    to={`/recap/view-custom/${p.recapUuid}`}
                    state={recapReturnState}
                    className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold no-underline opacity-90 hover:opacity-100 transition"
                    style={{
                      background: "rgba(10, 13, 9, 0.72)",
                      color: "#f2f3ee",
                      border: "1px solid rgba(255, 255, 255, 0.28)",
                    }}
                    title="Open recap"
                  >
                    Recap ↗
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 6. Shopper & Account Quotes */}
      {quotes.length > 0 ? (
        <div className="spark-card p-5 sm:p-6 space-y-4">
          <h3 className="font-semibold text-base inline-flex items-center gap-2">
            <Quote size={16} aria-hidden="true" />
            Field notes &amp; shopper feedback
          </h3>
          <div className="grid sm:grid-cols-2 gap-3.5">
            {quotes.map((q, idx) => (
              <blockquote
                key={`${q.source ?? "quote"}-${idx}`}
                className="rounded-xl p-4 text-sm space-y-1.5"
                style={{
                  border: "1px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                }}
              >
                <p className="leading-relaxed">“{q.text}”</p>
                {q.source ? (
                  <footer
                    className="text-xs"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    — {q.source}
                  </footer>
                ) : null}
              </blockquote>
            ))}
          </div>
        </div>
      ) : null}

      <SharedPhotoGallerySheet
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title={`${targets.name} — Campaign photos`}
        photos={galleryItems}
      />
    </div>
  );
};

export default PlanResultsTab;

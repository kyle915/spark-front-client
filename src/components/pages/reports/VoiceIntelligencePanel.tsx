import React, { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowUpDown,
  MessageSquareQuote,
  TrendingUp,
} from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  TenantSentimentQuery,
  TenantVoiceIntelligenceBasicsQuery,
  TenantVoiceIntelligenceQuery,
} from "@/api/queries/VoiceIntelligenceQueries";
import type { VoiceIntelligenceQueriesTenantQuery as VoiceQueryType } from "@api/queries/__generated__/VoiceIntelligenceQueriesTenantQuery.graphql";
import type { VoiceIntelligenceQueriesSentimentQuery as SentimentQueryType } from "@api/queries/__generated__/VoiceIntelligenceQueriesSentimentQuery.graphql";
import {
  territoryFilterArgs,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { computeMicroBarPct } from "./tableMagnitudeMath";

type SliceTab = "sku" | "retailer" | "market";
type VoiceSliceSortKey = "label" | "recapsCount" | "leaned";

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;

/** Toward buying, mixed, away from buying. No orange: that is kept for things
 * a person must act on. */
const LEAN_COLORS = [
  "var(--spark-text)",
  "rgba(var(--spark-ink-rgb), 0.45)",
  "rgba(var(--spark-ink-rgb), 0.2)",
] as const;

/** "Chains: Kroger · Markets: TX, CO", with only the parts that are known. */
const whereNamed = (row: {
  topRetailers: ReadonlyArray<string>;
  topMarkets: ReadonlyArray<string>;
  topSkus: ReadonlyArray<string>;
}) =>
  [
    ["Chains", row.topRetailers.slice(0, 3)] as const,
    ["Markets", row.topMarkets.slice(0, 3)] as const,
    ["SKUs", row.topSkus.slice(0, 2)] as const,
  ]
    .filter(([, names]) => names.length > 0)
    .map(([label, names]) => `${label}: ${names.join(", ")}`)
    .join(" · ");

const NOTES_NOT_READ =
  "No recap notes have been read for objections, buying signals or competitors in these dates yet. They appear here once recaps are approved and their notes are read.";

const recapWord = (n: number) => (n === 1 ? "recap" : "recaps");

/** "4 of 12 recaps": how many recaps, with the base they are counted from. */
const ofRecaps = (count: number, base: number) =>
  `${count.toLocaleString()} of ${base.toLocaleString()} ${recapWord(base)}`;

/** Share of a row's recaps leaning toward buying, for sorting only; null when
 * none of its notes say. */
const leanedShare = (row: {
  readonly likelyRecaps: number | null | undefined;
  readonly intentRecaps: number | null | undefined;
}) =>
  row.likelyRecaps != null && row.intentRecaps
    ? row.likelyRecaps / row.intentRecaps
    : null;

export const VoiceIntelligenceSkeleton: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => (
  <section
    data-testid="voice-intelligence-skeleton"
    aria-busy="true"
    aria-label="Loading shopper voice intelligence"
    className="spark-card p-5 sm:p-6 space-y-5"
  >
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-2">
        <div className="skeleton-block h-3 w-48 rounded" />
        <div className="skeleton-block h-5 w-64 rounded" />
      </div>
      <div className="skeleton-block h-8 w-44 rounded-lg" />
    </div>

    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="skeleton-block h-3.5 w-36 rounded" />
        <div className="skeleton-block h-3.5 w-28 rounded" />
      </div>
      <div className="skeleton-block h-2.5 w-full rounded-full" />
      <div className="flex gap-4">
        <div className="skeleton-block h-3 w-20 rounded" />
        <div className="skeleton-block h-3 w-20 rounded" />
        <div className="skeleton-block h-3 w-20 rounded" />
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {[0, 1].map((col) => (
        <div
          key={col}
          className="rounded-xl p-4 space-y-2.5"
          style={{
            background: "var(--spark-surface-2, var(--spark-surface))",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="skeleton-block h-4 w-40 rounded" />
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="rounded-lg p-2.5 space-y-1.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="skeleton-block h-3.5 w-36 rounded" />
                <div className="skeleton-block h-4 w-16 rounded-full" />
              </div>
              <div className="skeleton-block h-3 w-48 rounded" />
            </div>
          ))}
        </div>
      ))}
    </div>

    {!compact ? (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="skeleton-block h-4 w-40 rounded" />
          <div className="skeleton-block h-7 w-56 rounded-lg" />
        </div>
        <div
          className="rounded-lg overflow-hidden"
          style={{ border: "1px solid var(--spark-border)" }}
        >
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 px-3 py-2.5"
              style={{
                borderTop: row > 0 ? "1px solid var(--spark-border)" : undefined,
              }}
            >
              <div className="skeleton-block h-3.5 w-40 rounded" />
              <div className="skeleton-block h-3.5 w-14 rounded" />
              <div className="skeleton-block h-3.5 w-14 rounded" />
              <div className="skeleton-block h-3.5 w-36 rounded hidden sm:block" />
            </div>
          ))}
        </div>
      </div>
    ) : null}
  </section>
);

const SentimentStripInner: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const data = useLazyLoadQuery<SentimentQueryType>(
    TenantSentimentQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const s = data?.tenantSentiment;
  if (!s || (!s.summary && s.sampleSize <= 0)) return null;
  const themes = s.themes ?? [];

  return (
    <div
      data-testid="voice-sentiment-strip"
      className="spark-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <TrendingUp size={14} style={{ color: "var(--spark-lime)" }} />
          <span className="text-xs font-semibold" style={TEXT}>
            Summary of shopper comments
          </span>
          <span className="text-xs tab-num" style={META}>
            Written by AI from{" "}
            {s.sampleSize > 0 ? `${s.sampleSize.toLocaleString()} ` : ""}
            shopper comments on approved recaps, not only the dates on this page
          </span>
        </div>
        {s.summary ? (
          <p className="text-xs m-0 leading-relaxed" style={META}>
            {s.summary}
          </p>
        ) : null}
      </div>
      {themes.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 shrink-0">
          {themes.slice(0, 4).map((t) => (
            <span key={t.label} className="chip chip-sm chip-muted">
              {t.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};

type VoicePanelProps = {
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  scope?: ActiveTerritoryScope;
  compact?: boolean;
};

const VoiceIntelligenceInner: React.FC<
  VoicePanelProps & {
    /** Leave out the counts a server from before them cannot answer. */
    basicsOnly?: boolean;
  }
> = ({ tenantId, startDate, endDate, scope, compact = false, basicsOnly = false }) => {
  const [sliceTab, setSliceTab] = useState<SliceTab>("sku");
  const [sliceSortKey, setSliceSortKey] = useState<VoiceSliceSortKey>("recapsCount");
  const [sliceSortDir, setSliceSortDir] = useState<"asc" | "desc">("desc");
  const territoryArgs = useMemo(
    () => (scope ? territoryFilterArgs(scope) : {}),
    [scope],
  );

  const data = useLazyLoadQuery<VoiceQueryType>(
    basicsOnly ? TenantVoiceIntelligenceBasicsQuery : TenantVoiceIntelligenceQuery,
    {
      tenantId,
      startDate: startDate || null,
      endDate: endDate || null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const vi = data?.tenantVoiceIntelligence;
  const bySku = useMemo(() => vi?.bySku ?? [], [vi?.bySku]);
  const byRetailer = useMemo(() => vi?.byRetailer ?? [], [vi?.byRetailer]);
  const byMarket = useMemo(() => vi?.byMarket ?? [], [vi?.byMarket]);

  const sliceRows = useMemo(() => {
    const raw =
      sliceTab === "sku"
        ? bySku
        : sliceTab === "retailer"
          ? byRetailer
          : byMarket;
    const dir = sliceSortDir === "asc" ? 1 : -1;
    return [...raw]
      .sort((a, b) => {
        if (sliceSortKey === "label") {
          return a.label.localeCompare(b.label) * dir;
        }
        if (sliceSortKey === "leaned") {
          const aShare = leanedShare(a);
          const bShare = leanedShare(b);
          if (aShare === null && bShare === null) return b.recapsCount - a.recapsCount;
          if (aShare === null) return 1;
          if (bShare === null) return -1;
          if (aShare !== bShare) return (aShare - bShare) * dir;
          return b.recapsCount - a.recapsCount;
        }
        if (a.recapsCount !== b.recapsCount) {
          return (a.recapsCount - b.recapsCount) * dir;
        }
        return a.label.localeCompare(b.label);
      })
      .slice(0, 12);
  }, [sliceTab, bySku, byRetailer, byMarket, sliceSortKey, sliceSortDir]);

  const maxSliceRecaps = useMemo(
    () => sliceRows.reduce((m, row) => Math.max(m, row.recapsCount), 0),
    [sliceRows],
  );

  const toggleSliceSort = (nextKey: VoiceSliceSortKey) => {
    if (sliceSortKey === nextKey) {
      setSliceSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSliceSortKey(nextKey);
      setSliceSortDir(nextKey === "label" ? "asc" : "desc");
    }
  };

  if (!vi) {
    return null;
  }

  const intent = vi.purchaseIntent ?? {
    likely: 0,
    mixed: 0,
    unlikely: 0,
    unknown: 0,
  };
  const tone = vi.commentTone;
  const topObjections = vi.topObjections ?? [];
  const topCompetitors = vi.topCompetitors ?? [];
  const verbatimQuotes = vi.verbatimQuotes ?? [];
  const quoteClusters = vi.quoteClusters ?? [];

  const totalKnownIntent = intent.likely + intent.mixed + intent.unlikely;
  // Bar widths only. The words next to the bar are recap counts.
  const likelyShare =
    totalKnownIntent > 0 ? Math.round((intent.likely / totalKnownIntent) * 100) : 0;
  const mixedShare =
    totalKnownIntent > 0 ? Math.round((intent.mixed / totalKnownIntent) * 100) : 0;
  const unlikelyShare =
    totalKnownIntent > 0 ? Math.max(0, 100 - likelyShare - mixedShare) : 0;

  const hasSignals =
    Boolean(tone) ||
    (vi.recapsAnalyzed ?? 0) > 0 ||
    topObjections.length > 0 ||
    topCompetitors.length > 0 ||
    verbatimQuotes.length > 0;

  // Nothing found and nothing read are two different things.
  const notesNotRead =
    !vi.recapsAnalyzed && topObjections.length === 0 && topCompetitors.length === 0;

  if (!hasSignals && compact) {
    return null;
  }

  return (
    <section
      className={compact ? "space-y-5" : "spark-card p-5 sm:p-6 space-y-5"}
      aria-label="Shopper objections, buying signals and competitors"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="spark-section-title">Objections, buying signals and competitors</h2>
          {hasSignals ? (
            <p className="spark-section-note tab-num">
              AI reads the notes on approved recaps and sorts what shoppers said.
              Counts are recaps, not shoppers.
              {vi.recapsAnalyzed > 0
                ? ` Objections, buying signals and competitors come from ${vi.recapsAnalyzed.toLocaleString()} ${recapWord(vi.recapsAnalyzed)} with notes it could sort.`
                : ""}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() =>
            dispatchOpenAskSpark({
              tenantId,
              question:
                "What are our top shopper objections and competitor mentions by SKU and retailer, and how should we update our sampling pitch?",
            })
          }
          className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg cursor-pointer"
        >
          Ask Spark about shopper voice
        </button>
      </div>

      {!hasSignals ? (
        <p className="text-xs m-0" style={META}>
          {NOTES_NOT_READ}
        </p>
      ) : (
        <>
          {tone ? (
            <div data-testid="voice-comment-tone" className="space-y-1 text-xs tab-num">
              <p className="m-0 font-semibold" style={TEXT}>
                Praise in {ofRecaps(tone.praiseRecaps, tone.recapsRead)} with shopper comments read
              </p>
              <p className="m-0" style={META}>
                Complaints in {tone.complaintRecaps.toLocaleString()}, requests in{" "}
                {tone.requestRecaps.toLocaleString()}. One recap can count more than once.
              </p>
            </div>
          ) : null}

          {/* Which way each recap's notes lean on buying, in recaps */}
          {totalKnownIntent > 0 ? (
            <div data-testid="voice-buying-lean">
              <p className="mt-0 mb-2 text-xs tab-num font-semibold" style={TEXT}>
                Notes leaned toward buying in {ofRecaps(intent.likely, totalKnownIntent)}
              </p>
              <div
                className="h-2.5 w-full rounded-full overflow-hidden flex"
                style={{ background: "var(--spark-surface-2)" }}
                role="img"
                aria-label={`Recaps whose notes lean toward buying: ${intent.likely}, mixed: ${intent.mixed}, away from buying: ${intent.unlikely}`}
              >
                {likelyShare > 0 ? (
                  <div
                    style={{
                      width: `${likelyShare}%`,
                      background: LEAN_COLORS[0],
                    }}
                  />
                ) : null}
                {mixedShare > 0 ? (
                  <div
                    style={{
                      width: `${mixedShare}%`,
                      background: LEAN_COLORS[1],
                    }}
                  />
                ) : null}
                {unlikelyShare > 0 ? (
                  <div
                    style={{
                      width: `${unlikelyShare}%`,
                      background: LEAN_COLORS[2],
                    }}
                  />
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs tab-num" style={META}>
                {(
                  [
                    ["Toward buying", intent.likely],
                    ["Mixed", intent.mixed],
                    ["Away from buying", intent.unlikely],
                  ] as const
                ).map(([label, count], i) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-sm shrink-0"
                      style={{ background: LEAN_COLORS[i] }}
                    />
                    {label}: {count}
                  </span>
                ))}
                {intent.unknown > 0 ? (
                  <span>Notes do not say: {intent.unknown} (left out)</span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Objections + Competitors 2-col */}
          {notesNotRead ? (
            <p className="text-xs m-0" style={META}>
              {NOTES_NOT_READ}
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={TEXT}>
                  <span>Top shopper objections</span>
                </div>
                {topObjections.length === 0 ? (
                  <p className="text-xs m-0" style={META}>
                    No objections found in the notes read.
                  </p>
                ) : (
                  <ul className="space-y-2.5 m-0 p-0 list-none">
                    {topObjections.slice(0, compact ? 4 : 8).map((obj) => (
                      <li
                        key={obj.label}
                        className="rounded-lg p-2.5 space-y-1"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold" style={TEXT}>
                            {obj.label}
                          </span>
                          <span className="chip chip-sm chip-muted tab-num shrink-0 whitespace-nowrap">
                            {ofRecaps(obj.count, vi.recapsAnalyzed)}
                          </span>
                        </div>
                        <p className="m-0 text-xs" style={META}>
                          {whereNamed(obj)}
                        </p>
                        {!compact && obj.sampleQuotes[0] ? (
                          <p className="text-xs italic m-0" style={META}>
                            &ldquo;{obj.sampleQuotes[0]}&rdquo;
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  background: "var(--spark-surface-2, var(--spark-surface))",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={TEXT}>
                  <span>Competitors named in recap notes</span>
                </div>
                {topCompetitors.length === 0 ? (
                  <p className="text-xs m-0" style={META}>
                    No competitor brands named in the notes read.
                  </p>
                ) : (
                  <ul className="space-y-2.5 m-0 p-0 list-none">
                    {topCompetitors.slice(0, compact ? 4 : 8).map((comp) => (
                      <li
                        key={comp.label}
                        className="rounded-lg p-2.5 space-y-1"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold" style={TEXT}>
                            {comp.label}
                          </span>
                          <span className="chip chip-sm chip-muted tab-num shrink-0 whitespace-nowrap">
                            {ofRecaps(comp.count, vi.recapsAnalyzed)}
                          </span>
                        </div>
                        <p className="m-0 text-xs" style={META}>
                          {whereNamed({ ...comp, topSkus: [] })}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Slice Breakdown Table (Full View) */}
          {!compact &&
          (bySku.length > 0 || byRetailer.length > 0 || byMarket.length > 0) ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-semibold" style={TEXT}>
                  Voice breakdown by slice
                </span>
                <div className="inline-flex rounded-lg p-0.5 gap-1" style={{ border: "1px solid var(--spark-border)" }}>
                  {(
                    [
                      ["sku", "By SKU"],
                      ["retailer", "By Retailer"],
                      ["market", "By Market"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSliceTab(key)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition"
                      style={
                        sliceTab === key
                          ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                          : { background: "transparent", color: "var(--spark-text-secondary)" }
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[48vh] overflow-auto rounded-lg border border-[var(--spark-border)]">
                <table className="w-full text-xs border-collapse">
                  <thead
                    className="sticky top-0 z-[2] bg-[var(--spark-surface)]"
                    style={{ borderBottom: "1px solid var(--spark-border)" }}
                  >
                    <tr
                      className="text-left"
                      style={{
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      <th
                        className="py-2 pl-3 pr-3 font-semibold sticky left-0 z-[3] bg-[var(--spark-surface)]"
                        aria-sort={
                          sliceSortKey === "label"
                            ? sliceSortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          data-print-keep
                          type="button"
                          onClick={() => toggleSliceSort("label")}
                          className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer hover:underline"
                          style={{
                            color:
                              sliceSortKey === "label"
                                ? "var(--spark-text)"
                                : "var(--spark-text-meta)",
                          }}
                        >
                          <span>
                            {sliceTab === "sku"
                              ? "SKU"
                              : sliceTab === "retailer"
                                ? "Retailer"
                                : "Market"}
                          </span>
                          <ArrowUpDown size={11} aria-hidden="true" />
                        </button>
                      </th>
                      <th
                        className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                        aria-sort={
                          sliceSortKey === "recapsCount"
                            ? sliceSortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          data-print-keep
                          type="button"
                          onClick={() => toggleSliceSort("recapsCount")}
                          className="inline-flex items-center gap-1 justify-end ml-auto bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer hover:underline"
                          style={{
                            color:
                              sliceSortKey === "recapsCount"
                                ? "var(--spark-text)"
                                : "var(--spark-text-meta)",
                          }}
                        >
                          <span>Recaps</span>
                          <ArrowUpDown size={11} aria-hidden="true" />
                        </button>
                      </th>
                      {basicsOnly ? null : (
                        <th
                          className="py-2 px-2 font-semibold text-right whitespace-nowrap"
                          aria-sort={
                            sliceSortKey === "leaned"
                              ? sliceSortDir === "asc"
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                        >
                          <button
                            data-print-keep
                            type="button"
                            onClick={() => toggleSliceSort("leaned")}
                            className="inline-flex items-center gap-1 justify-end ml-auto bg-transparent border-0 p-0 text-xs font-semibold cursor-pointer hover:underline"
                            style={{
                              color:
                                sliceSortKey === "leaned"
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-meta)",
                            }}
                          >
                            <span>Leaned toward buying</span>
                            <ArrowUpDown size={11} aria-hidden="true" />
                          </button>
                        </th>
                      )}
                      <th className="py-2 px-3 font-semibold">Top objections</th>
                      <th className="py-2 pl-2 pr-3 font-semibold">Competitors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sliceRows.map((row) => {
                      const recapsBarPct = computeMicroBarPct(
                        row.recapsCount,
                        maxSliceRecaps,
                      );
                      const base = row.intentRecaps ?? 0;
                      const hasLean = row.likelyRecaps != null && base > 0;
                      return (
                        <tr
                          key={`${row.dimension}-${row.label}`}
                          style={{
                            borderBottom:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                        >
                          <td
                            className="py-2 pl-3 pr-3 font-medium sticky left-0 z-[1] bg-[var(--spark-surface)]"
                            style={TEXT}
                          >
                            {row.label}
                          </td>
                          <td className="py-2 px-2 text-right tab-num" style={META}>
                            <div className="py-0.5 px-1.5">
                              <span>{row.recapsCount}</span>
                              <div
                                aria-hidden="true"
                                className="h-[2px] w-full rounded-full mt-1 overflow-hidden bg-[rgba(var(--spark-ink-rgb),0.08)]"
                              >
                                {recapsBarPct > 0 ? (
                                  <div
                                    data-magnitude-bar="voice-recaps"
                                    className="h-full w-full rounded-full transition-transform duration-200"
                                    style={{
                                      transform: `scaleX(${Math.max(0, Math.min(1, recapsBarPct / 100))})`,
                                      transformOrigin: "left center",
                                      background: "rgba(var(--spark-ink-rgb), 0.42)",
                                    }}
                                  />
                                ) : null}
                              </div>
                            </div>
                          </td>
                          {basicsOnly ? null : (
                            <td
                              className="py-2 px-2 text-right tab-num font-semibold whitespace-nowrap"
                              style={base < 3 ? META : TEXT}
                            >
                              {hasLean ? ofRecaps(row.likelyRecaps ?? 0, base) : "—"}
                            </td>
                          )}
                          <td className="py-2 px-3" style={META}>
                            {row.topObjections.length > 0
                              ? row.topObjections.slice(0, 2).join(", ")
                              : "—"}
                          </td>
                          <td className="py-2 pl-2 pr-3" style={META}>
                            {row.topCompetitors.length > 0
                              ? row.topCompetitors.slice(0, 2).join(", ")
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

          {/* Semantic Shopper Quote Clusters */}
          {!compact && quoteClusters.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={TEXT}>
                  <MessageSquareQuote size={14} style={{ color: "var(--spark-lime)" }} />
                  <span>Repeating shopper quotes</span>
                </div>
                <span className="text-xs" style={META}>
                  Similar quotes grouped by AI
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {quoteClusters.slice(0, 4).map((cl, idx) => (
                  <div
                    key={`${cl.theme}-${idx}`}
                    className="rounded-xl p-3 space-y-1.5 text-xs"
                    style={{
                      background: "var(--spark-surface-2, var(--spark-surface))",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold" style={TEXT}>
                        {cl.theme}
                      </span>
                      <span className="chip chip-sm chip-lime tab-num">
                        {cl.count} similar quotes
                      </span>
                    </div>
                    <p className="m-0 leading-relaxed" style={TEXT}>
                      &ldquo;{cl.representativeQuote}&rdquo;
                    </p>
                    {(cl.topRetailers.length > 0 || cl.topMarkets.length > 0) ? (
                      <p className="m-0 text-xs" style={META}>
                        {[...cl.topRetailers.slice(0, 2), ...cl.topMarkets.slice(0, 3)].join(" · ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Verbatim Shopper Quotes */}
          {!compact && verbatimQuotes.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={TEXT}>
                <MessageSquareQuote size={14} style={{ color: "var(--spark-lime)" }} />
                <span>Quotes from recap notes</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {verbatimQuotes.slice(0, 6).map((q, idx) => (
                  <blockquote
                    key={`${q.eventDate}-${idx}`}
                    className="m-0 rounded-xl p-3 space-y-1.5 text-xs"
                    style={{
                      background: "var(--spark-surface-2, var(--spark-surface))",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <p className="m-0 leading-relaxed" style={TEXT}>
                      &ldquo;{q.quote}&rdquo;
                    </p>
                    <p className="m-0 text-xs" style={META}>
                      {[q.retailer, q.stateCode, q.eventDate, q.skus[0]].filter(Boolean).join(" · ")}
                    </p>
                  </blockquote>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};

export const VoiceIntelligencePanel: React.FC<
  VoicePanelProps & {
    /** Goes on the panel itself, so an empty one leaves no line or gap. */
    className?: string;
  }
> = ({ className = "", ...props }) => {
  if (!props.tenantId) return null;
  return (
    <div className={`space-y-4 empty:hidden ${className}`.trim()}>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <SentimentStripInner tenantId={props.tenantId} />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={<VoiceIntelligenceSkeleton compact={props.compact} />}>
          <ErrorBoundary fallback={<VoiceIntelligenceInner {...props} basicsOnly />}>
            <VoiceIntelligenceInner {...props} />
          </ErrorBoundary>
        </Suspense>
      </ErrorBoundary>
    </div>
  );
};

export default VoiceIntelligencePanel;

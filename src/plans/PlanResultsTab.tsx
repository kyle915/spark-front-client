/**
 * Dedicated "Results & Proof" tab scoped to a single Activation Plan:
 * Fused KPI header band, budget & unit economics, channel breakdown, weekly velocity,
 * top venues/drops, market & SKU leaderboards, photo wall & shopper quotes.
 */

import React, { useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Camera, Quote, TrendingUp } from "lucide-react";
import { ActivationPlanResultsQuery } from "@/api/queries/ActivationPlanResultsQuery";
import type { ActivationPlanResultsQuery as ActivationPlanResultsQueryType } from "@api/queries/__generated__/ActivationPlanResultsQuery.graphql";
import SharedPhotoGallerySheet, {
  type SharedPhotoGalleryItem,
} from "@/public/SharedPhotoGallerySheet";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import type { FusedKpiTabItem } from "@/components/charts/fusedKpiTabs";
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

export const PlanResultsTab: React.FC<{
  planUuid: string;
  refreshKey: number;
  targets: PlanResultsTargets;
}> = ({ planUuid, refreshKey, targets }) => {
  const location = useLocation();
  const [galleryOpen, setGalleryOpen] = useState(false);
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

  return (
    <div className="space-y-6 spark-fade-in">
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

        {byMarket.length > 0 ? (
          <div className="spark-card p-5 sm:p-6 space-y-4">
            <h3 className="font-semibold text-base">By market</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr
                    className="text-xs"
                    style={{
                      color: "var(--plan-faint)",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th className="py-2 font-medium">Market</th>
                    <th className="py-2 font-medium text-right">
                      {pureDrop ? "Drops" : "Stops"}
                    </th>
                    <th className="py-2 font-medium text-right">Samples</th>
                    <th className="py-2 font-medium text-right">Units</th>
                  </tr>
                </thead>
                <tbody>
                  {byMarket.map((m) => (
                    <tr
                      key={m.market}
                      style={{ borderBottom: "1px solid var(--spark-border)" }}
                    >
                      <td className="py-2.5 font-medium">{m.market}</td>
                      <td className="py-2.5 text-right tab-num">
                        {m.verified} / {m.planned}
                      </td>
                      <td className="py-2.5 text-right tab-num">
                        {fmtInt(m.samples)}
                      </td>
                      <td className="py-2.5 text-right tab-num">
                        {fmtInt(m.unitsSold)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

      {/* 4. Top Venues / Drops + SKU Leaderboard */}
      <div className="grid lg:grid-cols-3 gap-5">
        {topVenues.length > 0 ? (
          <div className="spark-card p-5 sm:p-6 lg:col-span-2 space-y-4">
            <h3 className="font-semibold text-base">
              Top venues, events &amp; case drop accounts
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr
                    className="text-xs"
                    style={{
                      color: "var(--plan-faint)",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th className="py-2 font-medium">Venue / Account</th>
                    <th className="py-2 font-medium">Channel</th>
                    <th className="py-2 font-medium text-right">Visits</th>
                    <th className="py-2 font-medium text-right">Sampled</th>
                    <th className="py-2 font-medium text-right">Units</th>
                    <th className="py-2 font-medium text-right">Cases</th>
                  </tr>
                </thead>
                <tbody>
                  {topVenues.map((v, idx) => {
                    const chMeta = isPlanChannelKey(v.channel)
                      ? PLAN_CHANNELS[v.channel]
                      : null;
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
                        <td className="py-2.5 text-right tab-num">
                          {v.visits}
                        </td>
                        <td className="py-2.5 text-right tab-num">
                          {v.consumersSampled > 0
                            ? fmtInt(v.consumersSampled)
                            : "—"}
                        </td>
                        <td className="py-2.5 text-right tab-num">
                          {v.unitsSold > 0 ? (
                            <>
                              {fmtInt(v.unitsSold)}
                              {v.conversionPct != null ? (
                                <span
                                  className="block text-[11px]"
                                  style={{ color: "var(--plan-faint)" }}
                                >
                                  {v.conversionPct}%
                                </span>
                              ) : null}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 text-right tab-num">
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
            <ul className="space-y-2.5 text-sm">
              {skus.map((s) => (
                <li
                  key={s.name}
                  className="flex items-center justify-between gap-2 pb-2.5"
                  style={{ borderBottom: "1px solid var(--spark-border)" }}
                >
                  <span className="truncate font-medium">{s.name}</span>
                  <span
                    className="text-xs tab-num shrink-0"
                    style={{ color: "var(--plan-muted)" }}
                  >
                    {s.samples > 0
                      ? `${fmtInt(s.samples)} sampled`
                      : `${s.visits} stop${s.visits === 1 ? "" : "s"}`}
                  </span>
                </li>
              ))}
            </ul>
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
                      className="absolute inset-x-0 bottom-0 px-2 py-1 text-[10px] font-medium truncate"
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
                    className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold no-underline opacity-90 hover:opacity-100 transition"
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

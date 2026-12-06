import { useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { TenantKpiComparisonQuery } from "@/api/queries/TenantKpiComparisonQuery";
import type { TenantKpiComparisonQuery as TenantKpiComparisonQueryType } from "@api/queries/__generated__/TenantKpiComparisonQuery.graphql";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import type { FusedKpiDelta, FusedKpiTabItem } from "@/components/charts/fusedKpiTabs";
import { KpiDeltaBadge, type KpiDirection } from "@/motion/StudioKpiCard";
import {
  collapseSamplingKpis,
  previousForSamplingTile,
} from "@/lib/collapseSamplingKpis";
import {
  computePeriodDelta,
  computeRateDelta,
  formatRateDeltaLabel,
  audienceGapLabel,
  periodDeltaNote,
  type PeriodDelta,
} from "@/lib/periodDelta";

/**
 * "Period comparison" card for the dashboards — each headline KPI this-period
 * vs last-period with an up/down delta chip.
 *
 * Loads `tenantKpiComparison(tenantId, period)` for ONE client (tenant) and
 * renders, dark-theme styled to match <TenantKpiCharts>
 * so it reads as one dashboard: a header ("Period comparison") with a muted
 * sub showing the two periods being compared ("May 2026 vs Apr 2026"), then the
 * HEADLINE KPIs (consumers sampled, samples handed out when distinct, products
 * sold, total engagements) as prominent comparison tiles, and the secondary
 * KPIs (events, recaps, first-time, brand-aware, willing to purchase) in a
 * compact grid below.
 *
 * Deltas use {@link computePeriodDelta}: honest up/down/flat chips for normal
 * moves, "New" off a zero base, and suppress/cap when the prior period is
 * sparse or the swing is absurd (collection change / bulk import) so we never
 * print trust-destroying 2000%+ figures.
 *
 * A compact period toggle (a <select>, styled like the year dropdown in
 * <TenantKpiCharts>) switches between Month / Quarter / Year. It drives the
 * `period` query variable (default "month"), so changing it refetches via
 * useLazyLoadQuery.
 *
 * Mounted near <TenantKpiCharts> on both dashboards (the admin home dashboard
 * and the client dashboard) and the admin client-detail page, scoped to the
 * active tenant from `useAuthStore().tenantId` (the route `:tenantId` on the
 * detail page). The caller renders nothing when no tenant is in scope; this
 * component is wrapped in a <Suspense> by the site (same as the other lazy-
 * loaded dashboard cards) so it loads the data the app's usual way.
 *
 * `tenantKpiComparison` resolves to null when there's no data for the period —
 * in that case we `return null` (NO card, no empty frame).
 */

const fmt = (n: number) => n.toLocaleString();

/** Every chip when the base period is too thin; the panel says why once. */
const HIDDEN_DELTA: PeriodDelta = { kind: "sparse", label: "n/a", note: "" };

/* ───────────────────────── delta ───────────────────────── */

const toFusedDelta = (d: PeriodDelta): FusedKpiDelta | null => {
  switch (d.kind) {
    case "up":
      return { direction: "up", label: `+${d.pct}%` };
    case "down":
      return { direction: "down", label: `-${Math.abs(d.pct)}%` };
    case "flat":
      return { direction: "flat", label: "0%" };
    case "new":
      return { direction: "flat", label: "New" };
    case "none":
      return null;
    case "sparse":
      return { direction: "flat", label: d.label };
    case "large":
      return {
        direction: d.direction === "up" ? "up" : "down",
        label:
          d.direction === "up" ? `>+${d.cappedPct}%` : `>-${d.cappedPct}%`,
      };
    default: {
      const _exhaustive: never = d;
      return _exhaustive;
    }
  }
};

/* ───────────────────────── secondary row ───────────────────────── */

const SecondaryRow: React.FC<{
  label: string;
  current: number;
  previous: number;
  hidePct?: boolean;
  index: number;
}> = ({ label, current, previous, hidePct, index }) => {
  const delta = hidePct ? HIDDEN_DELTA : computePeriodDelta(current, previous);
  const badge = toFusedDelta(delta);
  const note = periodDeltaNote(delta);
  return (
    <div
      className="px-4 py-3 min-w-0"
      style={{
        borderLeft:
          index > 0
            ? "1px solid var(--spark-hairline, var(--spark-border))"
            : undefined,
      }}
    >
      <p
        className="text-xs font-medium m-0 truncate"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {label}
      </p>
      <div className="flex items-baseline gap-2 mt-1 flex-wrap">
        <p
          className="display tab-num font-semibold text-lg m-0 leading-none"
          style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
        >
          {fmt(current)}
        </p>
        {badge ? (
          <KpiDeltaBadge direction={badge.direction} label={badge.label} />
        ) : null}
      </div>
      <p
        className="tab-num text-[11px] m-0 mt-1"
        style={{ color: "var(--spark-text-meta)" }}
      >
        prior {fmt(previous)}
      </p>
      {note ? (
        <p
          className="text-[11px] m-0 mt-1 leading-snug"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
};

/* ───────────────────────── period toggle ───────────────────────── */

// "month" | "quarter" | "year" — drives the $period query variable below, so
// selecting an option refetches the comparison. Default = This month.
const PERIOD_OPTIONS = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
] as const;

/* ───────────────────────── card ───────────────────────── */

const TenantKpiComparison: React.FC<{
  tenantId: string;
  /** When set by Insights page range, locks the comparison period. */
  period?: "month" | "quarter" | "year";
  scopeNote?: string;
}> = ({ tenantId, period: periodProp, scopeNote }) => {
  // Default = "month". The selected value drives the $period query variable
  // below, so changing it refetches via useLazyLoadQuery.
  const [periodLocal, setPeriodLocal] = useState<string>("month");
  const period = periodProp ?? periodLocal;

  const data = useLazyLoadQuery<TenantKpiComparisonQueryType>(
    TenantKpiComparisonQuery,
    { tenantId, period },
    { fetchPolicy: "store-or-network" },
  );

  const comparison = data?.tenantKpiComparison;

  // Headline KPIs — prominent comparison tiles, in the same order/accents the
  // KPI panel uses for these four.
  const salesProgram = useMemo(
    () =>
      comparison?.current.program && comparison?.previous.program
        ? { c: comparison.current.program, p: comparison.previous.program }
        : null,
    [comparison],
  );
  const hidePct = !!comparison?.sparseNote;
  // Audience questions missing from some recaps on a side (Brew Dr's Aug
  // template never asked them): their counts can't be compared as growth.
  const audienceGap = comparison
    ? audienceGapLabel(
        salesProgram?.c,
        salesProgram?.p,
        comparison.currentLabel,
        comparison.previousLabel,
      )
    : null;

  const headline = useMemo(() => {
    if (!comparison) return [];
    const { current: c, previous: p } = comparison;
    if (salesProgram) {
      return [
        {
          label: "Consumers sampled",
          current: salesProgram.c.consumersSampled,
          previous: salesProgram.p.consumersSampled,
        },
        {
          label: "Units sold",
          current: salesProgram.c.unitsSold,
          previous: salesProgram.p.unitsSold,
        },
      ];
    }
    const sampling = collapseSamplingKpis({
      consumersReached: c.consumersReached,
      samplesDistributed: c.samplesDistributed,
      totalEngagements: c.totalEngagements,
    }).map((t) => ({
      label: t.label,
      current: t.value,
      previous: previousForSamplingTile(t, {
        consumersReached: p.consumersReached,
        samplesDistributed: p.samplesDistributed,
        totalEngagements: p.totalEngagements,
      }),
    }));
    return [
      ...sampling,
      { label: "Products sold", current: c.productsSold, previous: p.productsSold },
    ];
  }, [comparison, salesProgram]);

  // Secondary KPIs — compact grid below.
  const secondary = useMemo(() => {
    if (!comparison) return [];
    const { current: c, previous: p } = comparison;
    if (salesProgram) {
      const { c: sc, p: sp } = salesProgram;
      return [
        { label: "Demos", current: sc.demos, previous: sp.demos },
        { label: "Recaps", current: sc.recaps, previous: sp.recaps },
        { label: "First-time", current: sc.firstTimeConsumers, previous: sp.firstTimeConsumers, audience: true },
        { label: "Brand-aware", current: sc.brandAwareConsumers, previous: sp.brandAwareConsumers, audience: true },
        { label: "Willing to purchase", current: sc.willingToPurchase, previous: sp.willingToPurchase, audience: true },
      ];
    }
    return [
      { label: "Events", current: c.events, previous: p.events },
      { label: "Recaps", current: c.recaps, previous: p.recaps },
      { label: "First-time", current: c.firstTimeConsumers, previous: p.firstTimeConsumers },
      { label: "Brand-aware", current: c.brandAwareConsumers, previous: p.brandAwareConsumers },
      { label: "Willing to purchase", current: c.willingToPurchase, previous: p.willingToPurchase },
    ];
  }, [comparison, salesProgram]);

  // No data for this period → render NOTHING (no empty frame).
  if (!comparison) return null;

  const headlineBandItems: FusedKpiTabItem[] = headline.map((t) => {
    const delta = hidePct
      ? HIDDEN_DELTA
      : computePeriodDelta(t.current, t.previous);
    const note = periodDeltaNote(delta);
    return {
      key: t.label,
      label: t.label,
      figure: fmt(t.current),
      delta: toFusedDelta(delta),
      note: note ? `prior ${fmt(t.previous)} · ${note}` : `prior ${fmt(t.previous)}`,
    };
  });

  if (salesProgram) {
    const rateDelta = computeRateDelta(
      salesProgram.c.conversionPct,
      salesProgram.p.conversionPct,
      comparison.sparseNote,
    );
    const rateDir: KpiDirection =
      rateDelta.kind === "pts" && rateDelta.pts > 0
        ? "up"
        : rateDelta.kind === "pts" && rateDelta.pts < 0
          ? "down"
          : "flat";
    headlineBandItems.push({
      key: "Conversion %",
      label: "Conversion %",
      figure:
        salesProgram.c.conversionPct == null
          ? "—"
          : `${salesProgram.c.conversionPct.toFixed(1)}%`,
      delta:
        rateDelta.kind === "none"
          ? null
          : { direction: rateDir, label: formatRateDeltaLabel(rateDelta) },
      note:
        salesProgram.p.conversionPct == null
          ? "prior —"
          : `prior ${salesProgram.p.conversionPct.toFixed(1)}%`,
    });
  }

  return (
    <div className="spark-card overflow-hidden">
      <div
        className="flex items-center justify-between flex-wrap gap-2 px-5 pt-5 pb-4 lg:px-6 lg:pt-6"
        style={{
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="min-w-0">
          <h2
            className="display text-lg lg:text-xl font-bold m-0"
            style={{ letterSpacing: "-0.02em" }}
          >
            Period comparison
          </h2>
          <p
            className="text-xs mt-1 m-0 tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {comparison.currentLabel} vs {comparison.previousLabel}
            {scopeNote ? ` · ${scopeNote}` : ""}
          </p>
          {comparison.sparseNote && (
            <p
              className="text-xs mt-1 m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {comparison.sparseNote}
            </p>
          )}
          {audienceGap && (
            <p
              className="text-xs mt-1 m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {audienceGap} recaps didn't all ask first-time / brand-aware
              / willing — those % changes hidden.
            </p>
          )}
        </div>
        {!periodProp && (
          <select
            aria-label="Comparison period"
            value={period}
            onChange={(e) => setPeriodLocal(e.target.value)}
            className="display text-[12px] rounded-[8px] px-2.5 py-1.5 cursor-pointer"
            style={{
              background: "rgba(var(--spark-ink-rgb),0.04)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {PERIOD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Headline KPIs — unified hairline-divided KPI band */}
      <FusedKpiHeaderBand
        items={headlineBandItems}
        showSparklines={false}
        ariaLabel="Period comparison headline KPIs"
      />

      {/* Secondary KPIs — hairline-divided strip below */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        {secondary.map((s, idx) => (
          <SecondaryRow
            key={s.label}
            index={idx}
            label={s.label}
            current={s.current}
            previous={s.previous}
            hidePct={hidePct || ("audience" in s && !!audienceGap)}
          />
        ))}
      </div>
    </div>
  );
};

export default TenantKpiComparison;

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { CalendarRange, Plus } from "lucide-react";
import WhatChangedLine from "@/components/explain/WhatChangedLine";
import useSparkRole from "@/hooks/useSparkRole";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { ofAsked } from "@/lib/consumerBreakdown";
import { LeafTabs } from "@/motion/LeafTabs";
import { KpiDeltaBadge, type KpiDirection } from "@/motion/StudioKpiCard";
import { splitDeltaLabel } from "@/motion/sparklineMath";
import { ClientProgramSnapshotQuery } from "@/api/queries/ClientProgramSnapshotQuery";
import type { ClientProgramSnapshotQuery as ClientProgramSnapshotQueryType } from "@api/queries/__generated__/ClientProgramSnapshotQuery.graphql";
import { conversionFigure } from "@/components/pages/reports/conversionTile";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import {
  formatPercentDelta,
  formatPointDelta,
} from "@/components/pages/reports/programReportHelpers";
import {
  computeSnapshotHorizon,
  formatPriorCount,
  formatPriorRate,
  normalizeDashboardRatePct,
  SNAPSHOT_HORIZON_OPTIONS,
  type ClientSnapshotHorizon,
} from "./clientSnapshotHelpers";

const fmtNum = (v: number | null | undefined) =>
  typeof v === "number" ? v.toLocaleString() : "—";

const EMPTY_DASHBOARD_METRICS = {
  totalEvents: 0,
  consumersSampled: 0,
  purchaseIntent: 0,
  purchaseIntentBase: 0,
};

/**
 * Formats a purchase-intent denominator label without duplicating "asked" when
 * `ofAsked()` already returned `"of 835 asked"`.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function formatAskedBasis(asked: string | null | undefined): string {
  const clean = (asked ?? "").trim();
  if (!clean) return "";
  return /\basked\b/i.test(clean) ? clean : `${clean} asked`;
}

export interface ClientPurchaseIntentSummary {
  horizon: ClientSnapshotHorizon;
  rate: string;
  asked: string | null;
  priorText: string | null;
}

export interface ClientProgramSnapshotProps {
  tenantId: string;
  /** Controlled horizon lifted into SparkClientDashboard (falls back to internal state when omitted). */
  horizon?: ClientSnapshotHorizon;
  onHorizonChange?: (next: ClientSnapshotHorizon) => void;
  /** Omit outer .spark-card border/background when fused above WeeklySummaryCard. */
  embeddedInCard?: boolean;
  /**
   * When rendered alongside ProgramPerformanceStage's interactive
   * FusedKpiHeaderBand on Client Home Overview, omit the 4 duplicate headline
   * KPI tiles and show a calm Executive Takeaway + Purchase Intent strip instead.
   */
  hideDuplicateKpis?: boolean;
  /** Optional callback so Client Home can surface Purchase Intent in the top KPI header strip with zero extra queries. */
  onPurchaseIntentChange?: (summary: ClientPurchaseIntentSummary | null) => void;
}

/**
 * Brand Client Program Snapshot — 30d / 90d / YTD horizon (controlled from
 * Client Home or standalone via LeafTabs), 5 buyer-critical KPIs (Events Run,
 * Consumers Sampled, Units Sold, Sample-to-Sale Conversion %, and Purchase
 * Intent) flattened into a single-row hairline-divided strip with crisp
 * KpiDeltaBadge pills + prior figures, plus a welcoming "Launch in progress"
 * onboarding card when a newly launched brand has 0 completed recaps yet.
 *
 * Consolidates current/prior `eventDashboard.metrics`, `tenantConversionKpis`
 * (formerly `TenantConversionKpisQuery`), and `tenantRequestsRollup` into a
 * single `ClientProgramSnapshotQuery` round-trip.
 */
export const ClientProgramSnapshot: React.FC<ClientProgramSnapshotProps> = ({
  tenantId,
  horizon: controlledHorizon,
  onHorizonChange,
  embeddedInCard = false,
  hideDuplicateKpis = false,
  onPurchaseIntentChange,
}) => {
  const [uncontrolledHorizon, setUncontrolledHorizon] =
    useState<ClientSnapshotHorizon>("30d");
  const isControlled = controlledHorizon !== undefined;
  const horizon = isControlled ? controlledHorizon : uncontrolledHorizon;
  const handleHorizonChange = onHorizonChange ?? setUncontrolledHorizon;
  const windowInfo = useMemo(() => computeSnapshotHorizon(horizon), [horizon]);
  const {
    startDate,
    endDate,
    priorStart,
    priorEnd,
    heading,
    priorLabel,
    priorRangeDisplay,
  } = windowInfo;

  const { isClient } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const currentFilters = useMemo(
    () => ({
      tenantId,
      distributorIds: [] as string[],
      rmmAsignedId: null,
      quarter: null,
      startDate,
      endDate,
      ...(isClient ? { clientView: true } : {}),
      ...territoryArgs,
    }),
    [tenantId, startDate, endDate, isClient, territoryArgs],
  );

  const priorFilters = useMemo(
    () => ({
      tenantId,
      distributorIds: [] as string[],
      rmmAsignedId: null,
      quarter: null,
      startDate: priorStart,
      endDate: priorEnd,
      ...(isClient ? { clientView: true } : {}),
      ...territoryArgs,
    }),
    [tenantId, priorStart, priorEnd, isClient, territoryArgs],
  );

  const includeKpiSnapshot = !hideDuplicateKpis;

  const snapshotData = useLazyLoadQuery<ClientProgramSnapshotQueryType>(
    ClientProgramSnapshotQuery,
    {
      tenantId,
      currentFilters,
      priorFilters,
      startDate,
      endDate,
      upcomingStartDate: endDate,
      upcomingEndDate: windowInfo.upcomingEndDate,
      includeKpiSnapshot,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const m = snapshotData?.currentDashboard?.metrics ?? EMPTY_DASHBOARD_METRICS;
  const prior = snapshotData?.priorDashboard?.metrics ?? EMPTY_DASHBOARD_METRICS;
  const convKpis = snapshotData?.tenantConversionKpis;
  const sold = convKpis?.sold ?? 0;
  const convSampled = convKpis?.engagements ?? 0;
  const convPct = convKpis?.pct ?? null;
  const convDisplay = conversionFigure(sold, convSampled, convPct);

  // Upcoming 90-day scheduled activations rollup (powers the welcoming launch
  // state when a newly onboarded brand has 0 completed recaps yet). Skipped on
  // Client Home Overview when hideDuplicateKpis is true because WeekAheadPanel
  // already loads TenantRequestsRollupQuery.
  const upcomingRollup = snapshotData?.tenantRequestsRollup;

  const upcomingCount = useMemo(
    () =>
      (upcomingRollup?.byDay ?? []).reduce(
        (sum, row) => sum + (row.count > 0 ? row.count : 0),
        0,
      ),
    [upcomingRollup?.byDay],
  );
  const upcomingRetailers = useMemo(
    () =>
      (upcomingRollup?.topRetailers ?? [])
        .map((r) => r.name.trim())
        .filter((n) => Boolean(n) && !["—", "–", "-"].includes(n))
        .slice(0, 3),
    [upcomingRollup?.topRetailers],
  );

  const intent = ofAsked(m.purchaseIntent, m.purchaseIntentBase);
  const hasPriorActivity = (prior.totalEvents ?? 0) > 0;
  const hasPriorConv = (convKpis?.previousRecaps ?? 0) > 0;
  const priorIntentPctForSummary = normalizeDashboardRatePct(
    prior.purchaseIntent,
    prior.purchaseIntentBase,
  );
  const priorIntentSummaryText =
    hasPriorActivity && priorIntentPctForSummary != null
      ? `${formatPriorRate(priorIntentPctForSummary)} ${priorLabel}`
      : null;

  const hasActivity =
    (m.totalEvents ?? 0) > 0 || (m.consumersSampled ?? 0) > 0 || sold > 0;

  const intentRate = intent?.rate ?? null;
  const intentAsked = intent?.asked ?? null;

  useEffect(() => {
    if (!onPurchaseIntentChange) return;
    if (!hasActivity || !intentRate) {
      onPurchaseIntentChange(null);
      return;
    }
    onPurchaseIntentChange({
      horizon,
      rate: intentRate,
      asked: intentAsked,
      priorText: priorIntentSummaryText,
    });
  }, [
    onPurchaseIntentChange,
    hasActivity,
    horizon,
    intentRate,
    intentAsked,
    priorIntentSummaryText,
  ]);

  if (!hasActivity) {
    return (
      <section
        className={
          embeddedInCard
            ? "p-5 sm:p-6 space-y-4"
            : "spark-card p-5 sm:p-6 space-y-4"
        }
        aria-label="Program launch status"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-semibold"
            style={{
              background: "rgba(var(--spark-accent-rgb), 0.14)",
              color: "var(--spark-text)",
              border: "1px solid rgba(var(--spark-accent-rgb), 0.35)",
            }}
          >
            <span
              aria-hidden
              className="w-2 h-2 rounded-full"
              style={{ background: "var(--spark-lime)" }}
            />
            Launch in progress
          </span>
          {!isControlled ? (
            <LeafTabs
              ariaLabel="Program snapshot horizon"
              value={horizon}
              onChange={handleHorizonChange}
              options={SNAPSHOT_HORIZON_OPTIONS}
            />
          ) : null}
        </div>

        <div>
          <h2
            className="text-xl sm:text-2xl font-semibold"
            style={{ letterSpacing: "-0.02em" }}
          >
            {upcomingCount > 0
              ? `Launch in progress — ${upcomingCount.toLocaleString()} upcoming ${
                  upcomingCount === 1 ? "activation" : "activations"
                } scheduled`
              : `No approved recaps in ${heading.toLowerCase()} yet`}
          </h2>
          <p
            className="text-sm mt-1.5 leading-relaxed max-w-2xl"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {upcomingCount > 0
              ? `Your field slate is on the calendar${
                  upcomingRetailers.length > 0
                    ? ` across ${upcomingRetailers.join(", ")}`
                    : ""
                }. Consumers sampled, units sold, sample-to-sale conversion, and store photos will populate here automatically as recaps are approved.`
              : "Switch to a wider window above or schedule your next retail activation to start tracking consumers sampled, units sold, and conversion."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {upcomingCount > 0 ? (
            <Link
              to="/upcoming"
              className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 no-underline transition hover:opacity-90"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              <CalendarRange size={13.5} strokeWidth={1.9} />
              View upcoming schedule
            </Link>
          ) : null}
          <Link
            to="/requests/create"
            className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 no-underline transition hover:opacity-90"
            style={
              upcomingCount > 0
                ? {
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                    background: "var(--spark-surface-2)",
                  }
                : {
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }
            }
          >
            <Plus size={13.5} strokeWidth={2} />
            Schedule activation
          </Link>
        </div>
      </section>
    );
  }

  const eventsDelta = hasPriorActivity
    ? formatPercentDelta(m.totalEvents, prior.totalEvents, priorLabel)
    : null;
  const sampledDelta = hasPriorActivity
    ? formatPercentDelta(m.consumersSampled, prior.consumersSampled, priorLabel)
    : null;
  const soldDelta = hasPriorConv
    ? formatPercentDelta(sold, convKpis?.previousSold, priorLabel)
    : null;
  const convDelta = hasPriorConv
    ? formatPointDelta(convPct, convKpis?.previousPct, priorLabel)
    : null;
  const currentIntentPct = normalizeDashboardRatePct(
    m.purchaseIntent,
    m.purchaseIntentBase,
  );
  const priorIntentPct = normalizeDashboardRatePct(
    prior.purchaseIntent,
    prior.purchaseIntentBase,
  );
  const intentDelta =
    hasPriorActivity && currentIntentPct != null && priorIntentPct != null
      ? formatPointDelta(currentIntentPct, priorIntentPct, priorLabel)
      : null;

  const tiles: Array<{
    key: string;
    label: string;
    value: string;
    sub: string;
    delta: { text: string; direction: KpiDirection } | null;
    priorFigure: string | null;
  }> = [
    {
      key: "events",
      label: m.totalEvents === 1 ? "Event run" : "Events run",
      value: fmtNum(m.totalEvents),
      sub: "approved recaps",
      delta: eventsDelta,
      priorFigure: hasPriorActivity ? formatPriorCount(prior.totalEvents) : null,
    },
    {
      key: "sampled",
      label: "Consumers sampled",
      value: fmtNum(m.consumersSampled),
      sub: "field engagements",
      delta: sampledDelta,
      priorFigure: hasPriorActivity
        ? formatPriorCount(prior.consumersSampled)
        : null,
    },
    {
      key: "sold",
      label: "Units sold",
      value: sold > 0 || convSampled > 0 ? fmtNum(sold) : "—",
      sub: "retail & on-premise",
      delta: soldDelta,
      priorFigure: hasPriorConv
        ? formatPriorCount(convKpis?.previousSold)
        : null,
    },
    {
      key: "conversion",
      label: "Conversion",
      value: convDisplay,
      sub:
        sold > 0 && convSampled > 0
          ? `${sold.toLocaleString()} ÷ ${convSampled.toLocaleString()} sampled`
          : "sample-to-sale",
      delta: convDelta,
      priorFigure: hasPriorConv
        ? formatPriorRate(convKpis?.previousPct)
        : null,
    },
    {
      key: "intent",
      label: "Purchase intent",
      value: intent ? intent.rate : "—",
      sub: intent?.asked ? formatAskedBasis(intent.asked) : "said they'd buy",
      delta: intentDelta,
      priorFigure:
        hasPriorActivity && priorIntentPct != null
          ? formatPriorRate(priorIntentPct)
          : null,
    },
  ];

  const showComparisonSubtitle = hasPriorActivity || hasPriorConv;
  const cardTiles = hideDuplicateKpis
    ? tiles.filter((t) => t.key !== "sold" && t.key !== "conversion")
    : tiles;
  const showInlinePurchaseIntent = Boolean(
    intent && !(hideDuplicateKpis && !includeKpiSnapshot && onPurchaseIntentChange),
  );

  if (hideDuplicateKpis && embeddedInCard) {
    const takeawayHeading = (
      <div className="flex items-baseline gap-2.5 flex-wrap">
        <h2
          className="display text-base sm:text-lg font-semibold m-0"
          style={{ letterSpacing: "-0.02em" }}
        >
          Executive takeaway
        </h2>
        <span
          className="text-xs font-medium tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {heading}
        </span>
      </div>
    );

    if (!showInlinePurchaseIntent) {
      return (
        <WhatChangedLine
          tenantId={tenantId}
          startDate={startDate}
          endDate={endDate}
          renderContainer={(paragraph) => (
            <section
              className="p-4 sm:p-5"
              aria-label={`Your program · ${heading}`}
            >
              {takeawayHeading}
              <div
                data-testid="client-snapshot-calm-brief"
                className="mt-3 pt-3 space-y-2.5 border-t"
                style={{
                  borderColor: "var(--spark-hairline, var(--spark-border))",
                }}
              >
                {paragraph}
              </div>
            </section>
          )}
        />
      );
    }

    return (
      <section
        className="p-4 sm:p-5"
        aria-label={`Your program · ${heading}`}
      >
        <WhatChangedLine
          tenantId={tenantId}
          startDate={startDate}
          endDate={endDate}
          renderContainer={(paragraph) => (
            <div
              className="mb-3 pb-3 space-y-2.5 border-b"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
              }}
            >
              {takeawayHeading}
              <div
                className="pt-3 border-t"
                style={{
                  borderColor: "var(--spark-hairline, var(--spark-border))",
                }}
              >
                {paragraph}
              </div>
            </div>
          )}
        />
        <div
          data-testid="client-snapshot-calm-brief"
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
        >
          <div className="flex items-baseline flex-wrap gap-x-2 gap-y-1">
            <span
              className="text-xs font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Purchase intent
            </span>
            <span
              className="text-base font-bold tab-num leading-none"
              style={{
                letterSpacing: "-0.02em",
                color: "var(--spark-text)",
              }}
            >
              {intent?.rate}
            </span>
            {intentDelta ? (
              <span title={intentDelta.text}>
                <KpiDeltaBadge
                  direction={intentDelta.direction}
                  label={splitDeltaLabel(intentDelta.text).figure}
                />
              </span>
            ) : null}
          </div>
          <span
            className="text-xs tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {intent?.asked ? formatAskedBasis(intent.asked) : "said they'd buy"}
            {hasPriorActivity && priorIntentPct != null
              ? ` · ${formatPriorRate(priorIntentPct)} ${priorLabel}`
              : ""}
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      className={embeddedInCard ? "p-4 sm:p-5" : "spark-card p-4 sm:p-5"}
      aria-label={`Your program · ${heading}`}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h2
            className="text-xl sm:text-2xl font-semibold"
            style={{ letterSpacing: "-0.02em" }}
          >
            {heading}
          </h2>
          {!isControlled ? (
            <>
              <LeafTabs
                ariaLabel="Program snapshot horizon"
                value={horizon}
                onChange={handleHorizonChange}
                options={SNAPSHOT_HORIZON_OPTIONS}
              />
              {showComparisonSubtitle ? (
                <span
                  className="text-xs font-medium tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  vs {priorLabel}
                  {priorRangeDisplay ? ` (${priorRangeDisplay})` : ""}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <CopyBrandedCardButton
            card={{
              kind: "kpi-snapshot",
              periodLabel: heading,
              comparisonLabel: showComparisonSubtitle
                ? `vs ${priorLabel}${priorRangeDisplay ? ` (${priorRangeDisplay})` : ""}`
                : null,
              tiles: cardTiles.map((t) => ({
                label: t.label,
                value: t.value,
                delta: t.delta ? splitDeltaLabel(t.delta.text).figure : null,
                direction: t.delta?.direction,
                sublabel: t.priorFigure ?? t.sub,
              })),
            }}
          />
          {!hideDuplicateKpis ? (
            <Link
              to="/reports"
              className="px-3.5 py-1.5 rounded-[8px] text-xs font-semibold no-underline transition hover:opacity-90"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              Open program report
            </Link>
          ) : null}
        </div>
      </div>

      {hideDuplicateKpis ? (
        <div
          data-testid="client-snapshot-calm-brief"
          className="mt-3 pt-3 space-y-2.5 border-t"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
          }}
        >
          <WhatChangedLine
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
          />
          {showInlinePurchaseIntent && intent ? (
            <div
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-2 border-t"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
              }}
            >
              <div className="flex items-baseline flex-wrap gap-x-2 gap-y-1">
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Purchase intent
                </span>
                <span
                  className="text-base font-bold tab-num leading-none"
                  style={{
                    letterSpacing: "-0.02em",
                    color: "var(--spark-text)",
                  }}
                >
                  {intent.rate}
                </span>
                {intentDelta ? (
                  <span title={intentDelta.text}>
                    <KpiDeltaBadge
                      direction={intentDelta.direction}
                      label={splitDeltaLabel(intentDelta.text).figure}
                    />
                  </span>
                ) : null}
              </div>
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {intent.asked ? formatAskedBasis(intent.asked) : "said they'd buy"}
                {hasPriorActivity && priorIntentPct != null
                  ? ` · ${formatPriorRate(priorIntentPct)} ${priorLabel}`
                  : ""}
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <dl
            className="mt-3.5 pt-3.5 grid grid-cols-2 lg:grid-cols-5 border-t"
            style={{
              borderColor: "var(--spark-hairline, var(--spark-border))",
            }}
          >
            {tiles.map((t, idx) => {
              const shortDelta = t.delta ? splitDeltaLabel(t.delta.text).figure : null;
              const cellDividerClass =
                idx === 0
                  ? "pr-4 pb-3.5 lg:p-0 lg:pr-4"
                  : idx === 1
                    ? "pl-4 pb-3.5 border-l lg:p-0 lg:px-4 lg:border-l"
                    : idx === 2
                      ? "pr-4 py-3.5 border-t lg:p-0 lg:px-4 lg:border-t-0 lg:border-l"
                      : idx === 3
                        ? "pl-4 py-3.5 border-t border-l lg:p-0 lg:px-4 lg:border-t-0 lg:border-l"
                        : "col-span-2 pt-3.5 border-t lg:col-span-1 lg:p-0 lg:pl-4 lg:border-t-0 lg:border-l";
              return (
                <div
                  key={t.key}
                  className={`flex flex-col justify-between gap-2 min-w-0 ${cellDividerClass}`}
                  style={{
                    borderColor: "var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <dt
                    className="text-xs font-medium leading-snug"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {t.label}
                  </dt>
                  <dd className="m-0 space-y-1">
                    <div className="flex items-baseline flex-wrap gap-x-2 gap-y-1">
                      <span
                        className="text-2xl font-bold tab-num leading-none"
                        style={{
                          letterSpacing: "-0.03em",
                          color: "var(--spark-text)",
                        }}
                      >
                        {t.value}
                      </span>
                      {t.delta && shortDelta ? (
                        <span title={t.delta.text}>
                          <KpiDeltaBadge
                            direction={t.delta.direction}
                            label={shortDelta}
                          />
                        </span>
                      ) : null}
                    </div>
                    <p
                      className="text-xs leading-snug m-0 tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {t.delta && shortDelta
                        ? (t.priorFigure ?? `vs ${priorLabel}`)
                        : t.sub}
                    </p>
                  </dd>
                </div>
              );
            })}
          </dl>

          <WhatChangedLine
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            className="mt-3"
          />
        </>
      )}
    </section>
  );
};

export default ClientProgramSnapshot;

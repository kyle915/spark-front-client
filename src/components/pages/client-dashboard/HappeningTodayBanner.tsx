import React, {
  Suspense,
  lazy,
  startTransition,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { ArrowRight } from "lucide-react";
import { ClientLiveActivationsQuery } from "@/api/queries/ClientLiveActivationsQuery";
import type { ClientLiveActivationsQuery as ClientLiveActivationsQueryType } from "@api/queries/__generated__/ClientLiveActivationsQuery.graphql";
import { ClientTodayCompletionQuery } from "@/api/queries/ClientTodayCompletionQuery";
import type { ClientTodayCompletionQuery as ClientTodayCompletionQueryType } from "@api/queries/__generated__/ClientTodayCompletionQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useVisibilityInterval } from "@/hooks/useVisibilityInterval";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  CLIENT_LIVE_STATUS_META,
  formatBannerBreakdown,
  sanitizeLiveFeedItem,
} from "./clientLiveHelpers";
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import type { LowStockShiftItem } from "@/components/pages/today/lowStockGuardrail";

const loadHappeningTodaySheet = () => import("./HappeningTodaySheet");
const HappeningTodaySheet = lazy(loadHappeningTodaySheet);

const TodayCompletionChip: React.FC<{
  tenantId: string;
  states: readonly string[];
  chains: readonly string[];
}> = ({ tenantId, states, chains }) => {
  const data = useLazyLoadQuery<ClientTodayCompletionQueryType>(
    ClientTodayCompletionQuery,
    {
      tenantId,
      lookbackDays: 30,
      states: states.length > 0 ? [...states] : null,
      chains: chains.length > 0 ? [...chains] : null,
    },
    { fetchPolicy: "store-or-network" },
  );
  const comp = data?.clientTodayCompletion;
  if (!comp || comp.scheduled <= 0) return null;
  return (
    <span
      data-testid="client-today-completion-chip"
      className="text-xs font-medium tab-num px-2 py-0.5 rounded-full"
      style={{
        background: "var(--spark-surface-2)",
        color: "var(--spark-text-secondary)",
        border: "1px solid var(--spark-border)",
      }}
      title={`Recaps filed over the last ${comp.lookbackDays} days (${comp.startDate} to ${comp.endDate})`}
    >
      {comp.filed}/{comp.scheduled} recaps filed ({comp.lookbackDays}d)
    </span>
  );
};

export const HappeningTodayBanner: React.FC<{ tenantId: string }> = ({
  tenantId,
}) => {
  const environment = useRelayEnvironment();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [pollTick, setPollTick] = useState(0);

  useVisibilityInterval(() => {
    void fetchQuery<ClientLiveActivationsQueryType>(
      environment,
      ClientLiveActivationsQuery,
      { tenantId, ...territoryArgs },
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .then(() => {
        startTransition(() => setPollTick((t) => t + 1));
      })
      .catch(() => {});
  }, 60_000);

  const data = useLazyLoadQuery<ClientLiveActivationsQueryType>(
    ClientLiveActivationsQuery,
    {
      tenantId,
      ...territoryArgs,
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: `${tenantId}|${scope.states.join(",")}|${scope.chains.join(",")}|${pollTick}`,
    },
  );

  const summary = data.clientLiveActivations;
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMounted, setSheetMounted] = useState(false);
  useEffect(() => {
    if (sheetOpen) setSheetMounted(true);
  }, [sheetOpen]);

  const items = useMemo(() => {
    const raw = summary?.activations ?? [];
    return raw
      .map((a) => sanitizeLiveFeedItem(a))
      .sort(
        (a, b) =>
          CLIENT_LIVE_STATUS_META[b.status].rank -
            CLIENT_LIVE_STATUS_META[a.status].rank ||
          a.store.localeCompare(b.store),
      );
  }, [summary?.activations]);

  const photos = useMemo(() => summary?.photos ?? [], [summary?.photos]);

  const lowStockAlerts = useMemo<LowStockShiftItem[]>(
    () =>
      (summary?.lowStockAlerts ?? []).map((a) => ({
        eventUuid: a.eventUuid,
        brandName: a.brandName,
        storeKey: a.storeKey,
        store: a.store,
        retailerName: a.retailerName,
        address: a.address,
        city: a.city,
        state: a.state,
        startTime: a.startTime,
        startLocal: a.startLocal,
        localDate: a.localDate,
        hoursUntilStart: a.hoursUntilStart,
        riskSource: a.riskSource,
        riskDetail: a.riskDetail,
        lastAuditDate: a.lastAuditDate,
        latestFacings: a.latestFacings,
        distributorName: a.distributorName,
      })),
    [summary?.lowStockAlerts],
  );

  // Zero-noise gate: render nothing on quiet days with 0 activations today AND 0 72h low-stock alerts.
  if (!summary || (summary.totalToday < 1 && lowStockAlerts.length < 1)) {
    return null;
  }

  if (summary.totalToday < 1) {
    return <LowStockGuardrailBanner alerts={lowStockAlerts} />;
  }

  const breakdown = formatBannerBreakdown(summary);

  return (
    <div className="space-y-3">
      <button
        type="button"
        onPointerEnter={() => {
          void loadHappeningTodaySheet().catch(() => {});
        }}
        onFocus={() => {
          void loadHappeningTodaySheet().catch(() => {});
        }}
        onClick={() => setSheetOpen(true)}
        data-testid="happening-today-banner"
        className="spark-card w-full text-left px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition hover:opacity-95 active:scale-[0.995] border border-[var(--spark-ok-border,var(--spark-border))]"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="spark-live-clock-dot" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--spark-ok-ink,var(--spark-text))]">
                Happening today
              </span>
              <span
                data-testid="happening-today-live-pulse"
                className="text-[11px] font-medium tab-num text-spark-meta"
              >
                Live · 60s
              </span>
              <span className="text-sm font-semibold tab-num text-spark-text">
                {breakdown.headline}
              </span>
              <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
                  <TodayCompletionChip
                    tenantId={tenantId}
                    states={scope.states}
                    chains={scope.chains}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
            {breakdown.detail ? (
              <p className="text-xs tab-num m-0 mt-0.5 text-spark-secondary">
                {breakdown.detail}
              </p>
            ) : null}
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 text-spark-text">
          <span>View live map &amp; feed</span>
          <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
        </span>
      </button>

      {lowStockAlerts.length > 0 ? (
        <LowStockGuardrailBanner alerts={lowStockAlerts} />
      ) : null}

      {sheetMounted || sheetOpen ? (
        <Suspense fallback={null}>
          <HappeningTodaySheet
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            tenantId={tenantId}
            date={summary.date ?? ""}
            onFloorCount={summary.onFloorCount}
            startingSoonCount={summary.startingSoonCount}
            wrappedCount={summary.wrappedCount}
            items={items}
            photos={photos}
            lowStockAlerts={lowStockAlerts}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default HappeningTodayBanner;

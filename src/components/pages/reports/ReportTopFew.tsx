import { Suspense, useMemo, type ReactNode } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { RankedBarList } from "@/components/charts/RankedBarList";
import { useConsumerBreakdown } from "@/hooks/useConsumerBreakdown";
import { productSplit, rankedSplit, type RankedSplit } from "@/lib/consumerBreakdown";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";

const SHOWN = 5;

type Window = { tenantId: string; startDate: string; endDate: string };

const TopList: React.FC<{
  title: string;
  measure: string;
  split: RankedSplit;
}> = ({ title, measure, split }) => {
  const rows = split.bars
    .filter((bar) => !bar.context)
    .map((bar) => ({ key: bar.label, label: bar.label, value: bar.value, venue: bar.venue }));
  if (rows.length === 0) return null;
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold m-0 text-spark-text">{title}</h3>
      <p className="text-xs m-0 mt-0.5 mb-2.5 text-spark-meta">{measure}</p>
      <RankedBarList rows={rows} total={split.total} mode="absolute" ariaLabel={title} />
    </div>
  );
};

const TopStores: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  const breakdown = useConsumerBreakdown(tenantId, startDate, endDate);
  const split = useMemo(
    () =>
      rankedSplit(breakdown?.byStore ?? [], {
        missingLabel: "No store on the event",
        keep: SHOWN,
        namedCount: breakdown?.storeCount,
      }),
    [breakdown],
  );
  return <TopList title="Top stores" measure="Consumers sampled" split={split} />;
};

const TopProducts: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const pulse = useLazyLoadQuery<TenantSkuPulseQueryType>(
    TenantSkuPulseQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  ).tenantSkuPulse;
  const split = useMemo(
    () => productSplit(pulse?.items ?? [], pulse?.totalSamples ?? 0, SHOWN),
    [pulse],
  );
  return <TopList title="Top products" measure="Samples handed out" split={split} />;
};

const Guard: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ErrorBoundary fallback={null}>
    <Suspense
      fallback={
        <div className="min-h-[240px] spark-skeleton-bar rounded-[12px]" aria-hidden="true" />
      }
    >
      {children}
    </Suspense>
  </ErrorBoundary>
);

/** The first few stores and products on Overview; the full lists live under Stores & Velocity. */
const ReportTopFew: React.FC<Window & { onSeeAll: () => void }> = ({ onSeeAll, ...range }) => (
  <section
    className="spark-card p-5 sm:p-6 print:hidden [&:not(:has(li,.spark-skeleton-bar))]:hidden"
    aria-label="Top stores and products"
    data-testid="report-top-few"
  >
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Guard>
        <TopStores {...range} />
      </Guard>
      <Guard>
        <TopProducts {...range} />
      </Guard>
    </div>
    <button
      type="button"
      onClick={onSeeAll}
      className="mt-4 text-xs font-medium underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer text-spark-secondary"
    >
      See every store and product
    </button>
  </section>
);

export default ReportTopFew;

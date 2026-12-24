import React, { Suspense, useMemo, useState, type ReactNode } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { ProgramDashboardInsightsQuery } from "@/api/queries/ProgramDashboardInsightsQuery";
import type { ProgramDashboardInsightsQuery as InsightsQueryType } from "@/api/queries/__generated__/ProgramDashboardInsightsQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useDistributorScope } from "@/hooks/useViewOnly";
import {
  buildRebookWaveHref,
  computeNextMonthWindow,
} from "@/components/charts/rebookTopStores";
import { SparkConfirm } from "@/shared/SparkConfirm";
import { pickRebookStores, type RebookStore } from "./clientHomeInsights";

export const RebookBlock: React.FC<{
  stores: ReadonlyArray<RebookStore>;
  periodLabel: string;
}> = ({ stores, periodLabel }) => {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const month = useMemo(() => computeNextMonthWindow(), []);
  const lastDay = Number(month.endDate.slice(-2));
  const [monthName, year] = month.monthLabel.split(" ");
  const openBuilder = () =>
    navigate(
      buildRebookWaveHref(
        // By key: branches of one chain can share a name.
        stores.map((s) => s.storeKey),
        month,
        Object.fromEntries(stores.map((s) => [s.storeKey, s.storeKey])),
      ),
    );

  return (
    <div
      data-testid="client-home-rebook"
      className="@container w-full py-1.5"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] @3xl:grid-cols-[13.5rem_minmax(0,1fr)_auto] items-start @3xl:items-center gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium m-0 text-spark-text">Rebook these stores</h3>
          <p className="text-xs m-0 mt-0.5 text-spark-meta">{periodLabel}</p>
        </div>
        {/* Names on one line and results on the next, level across the stores. */}
        <ul className="list-none m-0 p-0 min-w-0 row-start-2 col-span-2 @3xl:row-start-1 @3xl:col-start-2 @3xl:col-span-1 grid grid-cols-1 @xl:grid-cols-3 gap-x-6 gap-y-2.5 @xl:gap-y-0.5">
          {stores.map((store) => (
            <li key={store.storeKey} className="min-w-0 @xl:grid @xl:grid-rows-subgrid @xl:row-span-2">
              <p className="text-sm font-medium leading-snug m-0 break-words text-spark-text">{store.label}</p>
              <p className="text-xs m-0 max-@xl:mt-0.5 tab-num text-spark-secondary">
                {/* A line ends after a dot, never between a figure and its name. */}
                {store.result
                  .split(" · ")
                  .map((part) => part.replaceAll(" ", "\u00a0"))
                  .join("\u00a0· ")}
              </p>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="spark-btn-ghost !py-1.5 !px-3 !text-sm !text-spark-text shrink-0 min-w-[84px] row-start-1 col-start-2 @3xl:col-start-3"
        >
          Rebook
        </button>
      </div>
      {confirming ? (
        <SparkConfirm
          kicker="Rebook"
          title={`Rebook ${stores.length === 1 ? "this store" : `these ${stores.length} stores`} in ${month.monthLabel}?`}
          body={
            <>
              <ul className="m-0 pl-4 list-disc space-y-0.5">
                {stores.map((s) => (
                  <li key={s.storeKey}>{s.label}</li>
                ))}
              </ul>
              <p className="m-0 mt-2">
                Proposed dates: {monthName} 1 to {lastDay}, {year}. You set the days and
                times on the next screen. Nothing is booked until you schedule it there.
              </p>
            </>
          }
          confirmLabel="Choose days and times"
          onConfirm={openBuilder}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </div>
  );
};

type RebookProps = {
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
  periodLabel: string;
  children: (rebook: ReactNode) => ReactNode;
};

const RebookLoader: React.FC<RebookProps> = ({ periodLabel, children, ...variables }) => {
  const data = useLazyLoadQuery<InsightsQueryType>(
    ProgramDashboardInsightsQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );
  const rows = data.tenantProgramDashboardInsights?.storeActionMatrix?.rows;
  const stores = useMemo(() => pickRebookStores(rows ?? []), [rows]);
  // Null until known, so the block never flashes for a view-only login.
  const scoped = useDistributorScope()?.isDistributorScoped;
  return (
    <>
      {children(
        stores.length > 0 && scoped === false ? (
          <RebookBlock stores={stores} periodLabel={periodLabel} />
        ) : null,
      )}
    </>
  );
};

/** Hands its child the rebook block, or null while loading, on failure, or with none to offer. */
const RebookDecision: React.FC<RebookProps & { enabled: boolean }> = ({
  enabled,
  ...props
}) => {
  const without = <>{props.children(null)}</>;
  if (!enabled) return without;
  return (
    <ErrorBoundary fallback={without}>
      <Suspense fallback={without}>
        <RebookLoader {...props} />
      </Suspense>
    </ErrorBoundary>
  );
};

export default RebookDecision;

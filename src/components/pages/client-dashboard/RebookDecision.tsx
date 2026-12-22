import React, { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { ProgramDashboardInsightsQuery } from "@/api/queries/ProgramDashboardInsightsQuery";
import type { ProgramDashboardInsightsQuery as InsightsQueryType } from "@/api/queries/__generated__/ProgramDashboardInsightsQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  buildRebookWaveHref,
  computeNextMonthWindow,
} from "@/components/charts/rebookTopStores";
import { SparkConfirm } from "@/shared/SparkConfirm";
import { pickRebookStores, type RebookStore } from "./clientHomeInsights";

const DISTRIBUTOR_SCOPE_GQL = `
  query RebookDistributorScope($tenantId: ID) {
    myDistributorScope(tenantId: $tenantId) { isDistributorScoped }
  }
`;

/** Distributor logins are read-only. Null until known, so the block never flashes. */
function useIsDistributorScoped(tenantId: string, enabled: boolean): boolean | null {
  const [answer, setAnswer] = useState<{ tenantId: string; scoped: boolean } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    executeAuthenticatedGraphQL<{
      myDistributorScope?: { isDistributorScoped: boolean } | null;
    }>(DISTRIBUTOR_SCOPE_GQL, { tenantId }, { operationKind: "query" })
      .then((res) => {
        const scope = res.data?.myDistributorScope;
        if (active && scope) setAnswer({ tenantId, scoped: scope.isDistributorScoped });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tenantId, enabled]);
  return answer?.tenantId === tenantId ? answer.scoped : null;
}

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
      className="w-full flex flex-wrap items-center gap-x-5 gap-y-2.5"
    >
      <div className="shrink-0">
        <h3 className="text-sm font-medium m-0 text-spark-text">Rebook these stores</h3>
        <p className="text-xs m-0 mt-0.5 text-spark-meta">Results from {periodLabel}</p>
      </div>
      <ul className="list-none m-0 p-0 flex-1 min-w-[min(100%,260px)] grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-2">
        {stores.map((store) => (
          <li key={store.storeKey} className="min-w-0">
            <p className="text-sm font-medium m-0 break-words text-spark-text">{store.label}</p>
            <p className="text-xs m-0 mt-0.5 tab-num text-spark-secondary">{store.result}</p>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="spark-btn-ghost !py-1.5 !px-3 !text-sm shrink-0"
      >
        Approve
      </button>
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
  const scoped = useIsDistributorScoped(variables.tenantId, stores.length > 0);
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

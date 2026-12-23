import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ClientSignalCountsQuery } from "@/api/queries/ClientSignalCountsQuery";
import type { ClientSignalCountsQuery as ClientSignalCountsQueryType } from "@api/queries/__generated__/ClientSignalCountsQuery.graphql";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

const ShelfOosRadarCard = lazy(
  () => import("@/components/reports/ShelfOosRadarCard"),
);
const FieldReorderLeadsCard = lazy(() => import("./FieldReorderLeadsCard"));
const SharedDeckEngagementStrip = lazy(
  () => import("./SharedDeckEngagementStrip"),
);

export type ClientFieldSignalTabKey = "oos" | "leads" | "decks";

const CLIENT_FIELD_SIGNAL_TABS: ReadonlyArray<{
  key: ClientFieldSignalTabKey;
  label: string;
}> = [
  { key: "oos", label: "Restock & OOS" },
  { key: "leads", label: "Reorder & Promo Leads" },
  { key: "decks", label: "Buyer pack activity" },
] as const;

export interface ClientFieldSignalsLedgerProps {
  tenantId: string;
  brandName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  initialTab?: ClientFieldSignalTabKey;
}

function defaultLast30Start(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Selects the first non-zero ledger tab once settled when the currently active
 * tab has 0 items, while never overriding an explicit user tab click.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function pickAutoSelectedSignalTab(
  currentTab: ClientFieldSignalTabKey,
  counts: Record<ClientFieldSignalTabKey, number | null>,
  userSelected: boolean,
): ClientFieldSignalTabKey {
  if (userSelected) return currentTab;
  const currentCount = counts[currentTab];
  if (currentCount === null || currentCount > 0) return currentTab;
  for (const tab of CLIENT_FIELD_SIGNAL_TABS) {
    const c = counts[tab.key];
    if (c === null) return currentTab;
    if (c > 0) return tab.key;
  }
  return currentTab;
}

const ClientSignalCountsProbe: React.FC<{
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  onCounts: (next: Record<ClientFieldSignalTabKey, number>) => void;
}> = ({ tenantId, startDate, endDate, onCounts }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const effectiveStart = useMemo(
    () => startDate ?? defaultLast30Start(),
    [startDate],
  );
  const data = useLazyLoadQuery<ClientSignalCountsQueryType>(
    ClientSignalCountsQuery,
    {
      tenantId,
      startDate: effectiveStart,
      endDate: endDate ?? null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );
  const counts = data.clientSignalCounts;
  const oosCount = counts?.oosCount ?? 0;
  const leadsCount = counts?.leadsCount ?? 0;
  const deckActivityCount = counts?.deckActivityCount ?? 0;

  useEffect(() => {
    onCounts({
      oos: oosCount,
      leads: leadsCount,
      decks: deckActivityCount,
    });
  }, [oosCount, leadsCount, deckActivityCount, onCounts]);

  return null;
};

/**
 * Calm Client Home consolidation ledger: combines Shelf OOS Radar, Field Reorder
 * & Promo Leads, and Shared Buyer Deck Activity into one quiet 3-tab hairline
 * `.spark-card` instead of 3 stacked standalone cards.
 */
export const ClientFieldSignalsLedger: React.FC<
  ClientFieldSignalsLedgerProps
> = ({
  tenantId,
  brandName,
  startDate,
  endDate,
  initialTab = "oos",
}) => {
  const [activeTab, setActiveTab] =
    useState<ClientFieldSignalTabKey>(initialTab);
  const userSelectedRef = useRef(false);
  const [tabCounts, setTabCounts] = useState<
    Record<ClientFieldSignalTabKey, number | null>
  >({ oos: null, leads: null, decks: null });

  const handleCountsUpdate = useCallback(
    (next: Record<ClientFieldSignalTabKey, number>) => {
      setTabCounts((prev) =>
        prev.oos === next.oos &&
        prev.leads === next.leads &&
        prev.decks === next.decks
          ? prev
          : next,
      );
    },
    [],
  );

  useEffect(() => {
    const nextTab = pickAutoSelectedSignalTab(
      activeTab,
      tabCounts,
      userSelectedRef.current,
    );
    if (nextTab !== activeTab) {
      setActiveTab(nextTab);
    }
  }, [activeTab, tabCounts]);

  const tabOptions = useMemo<ReadonlyArray<LeafTabOption<ClientFieldSignalTabKey>>>(
    () =>
      CLIENT_FIELD_SIGNAL_TABS.map((tab) => ({
        key: tab.key,
        label: tab.label,
        count: tabCounts[tab.key],
      })),
    [tabCounts],
  );

  return (
    <section
      data-testid="client-field-signals-ledger"
      aria-label="Field signals and buyer activity"
      className="spark-card overflow-hidden"
    >
      {/* Single lightweight server aggregate query populates all 3 tab badges */}
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <ClientSignalCountsProbe
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            onCounts={handleCountsUpdate}
          />
        </Suspense>
      </ErrorBoundary>

      <div
        className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <h2
          className="text-sm font-semibold m-0"
          style={{ color: "var(--spark-text)", letterSpacing: "-0.01em" }}
        >
          Field signals &amp; buyer activity
        </h2>

        <div className="max-w-full overflow-x-auto spark-scroll-fade">
          <LeafTabs
            ariaLabel="Field signal views"
            size="sm"
            value={activeTab}
            onChange={(next) => {
              userSelectedRef.current = true;
              setActiveTab(next);
            }}
            options={tabOptions}
          />
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {activeTab === "oos" ? (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <p
                  className="text-xs m-0 py-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Loading shelf stock alerts…
                </p>
              }
            >
              <ShelfOosRadarCard
                tenantId={tenantId}
                brandName={brandName}
                startDate={startDate}
                endDate={endDate}
                embedded
              />
            </Suspense>
          </ErrorBoundary>
        ) : activeTab === "leads" ? (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <p
                  className="text-xs m-0 py-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Loading reorder and promo leads…
                </p>
              }
            >
              <FieldReorderLeadsCard
                tenantId={tenantId}
                brandName={brandName}
                startDate={startDate}
                endDate={endDate}
                embedded
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <ErrorBoundary fallback={null}>
            <Suspense
              fallback={
                <p
                  className="text-xs m-0 py-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Loading buyer pack activity…
                </p>
              }
            >
              <SharedDeckEngagementStrip tenantId={tenantId} embedded />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </section>
  );
};

export default ClientFieldSignalsLedger;

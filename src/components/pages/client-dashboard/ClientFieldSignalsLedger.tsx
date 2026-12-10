import React, { Suspense, lazy, useState } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";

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
  { key: "decks", label: "Buyer Deck Activity" },
] as const;

export interface ClientFieldSignalsLedgerProps {
  tenantId: string;
  brandName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  initialTab?: ClientFieldSignalTabKey;
}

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

  return (
    <section
      data-testid="client-field-signals-ledger"
      aria-label="Field signals and buyer activity"
      className="spark-card overflow-hidden"
    >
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

        <div
          role="tablist"
          aria-label="Field signal views"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg p-0.5"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          {CLIENT_FIELD_SIGNAL_TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
                style={
                  active
                    ? {
                        background: "var(--spark-surface)",
                        color: "var(--spark-text)",
                        boxShadow: "0 1px 2px rgba(var(--spark-ink-rgb), 0.06)",
                      }
                    : {
                        background: "transparent",
                        color: "var(--spark-text-secondary)",
                      }
                }
              >
                {tab.label}
              </button>
            );
          })}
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
                  Loading buyer deck activity…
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

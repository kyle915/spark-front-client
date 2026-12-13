import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ShelfOosRadarQuery } from "@/api/queries/ShelfOosRadarQuery";
import type { ShelfOosRadarQuery as ShelfOosRadarQueryType } from "@/api/queries/__generated__/ShelfOosRadarQuery.graphql";
import { buildShelfOosRadarItems } from "@/components/reports/shelfOosRadar";
import { AccountMapStoreSignalsQuery } from "@/api/queries/AccountMapStoreSignalsQuery";
import type { AccountMapStoreSignalsQuery as AccountMapStoreSignalsQueryType } from "@api/queries/__generated__/AccountMapStoreSignalsQuery.graphql";
import { PitchDeckQueriesBuyerPitchDecksQuery } from "@/api/queries/PitchDeckQueries";
import type { PitchDeckQueriesBuyerPitchDecksQuery as BuyerPitchDecksQueryType } from "@api/queries/__generated__/PitchDeckQueriesBuyerPitchDecksQuery.graphql";
import { ProgramShareLinkQuery } from "@/api/queries/ProgramShareLinkQuery";
import type { ProgramShareLinkQuery as ProgramShareLinkQueryType } from "@api/queries/__generated__/ProgramShareLinkQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { filterFieldSignalLeads, type FieldSignalLeadRow } from "./fieldReorderLeadsHelpers";
import { filterLeadsByDateWindow } from "./FieldReorderLeadsCard";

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

const OosSignalCountProbe: React.FC<{
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  onCount: (tab: ClientFieldSignalTabKey, count: number) => void;
}> = ({ tenantId, startDate, endDate, onCount }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const effectiveStart = useMemo(
    () => startDate ?? defaultLast30Start(),
    [startDate],
  );
  const data = useLazyLoadQuery<ShelfOosRadarQueryType>(
    ShelfOosRadarQuery,
    {
      tenantId,
      startDate: effectiveStart,
      endDate: endDate ?? null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );
  const hub = data.shelfVoiceHub;
  const count = useMemo(
    () =>
      hub?.status === "ready"
        ? buildShelfOosRadarItems(hub.stores, hub.shelfPhotos).length
        : 0,
    [hub],
  );

  useEffect(() => {
    onCount("oos", count);
  }, [count, onCount]);

  return null;
};

const ReorderLeadsCountProbe: React.FC<{
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  onCount: (tab: ClientFieldSignalTabKey, count: number) => void;
}> = ({ tenantId, startDate, endDate, onCount }) => {
  const scope = useActiveTerritoryScope();
  const data = useLazyLoadQuery<AccountMapStoreSignalsQueryType>(
    AccountMapStoreSignalsQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const count = useMemo(() => {
    const allRows: FieldSignalLeadRow[] = (data.accountMapStoreSignals ?? []).map(
      (r) => ({
        recapUuid: r.recapUuid,
        storeKey: r.storeKey,
        storeName: r.storeName,
        chain: r.chain ?? "",
        address: r.address,
        city: r.city,
        stateCode: r.stateCode,
        eventDate: r.eventDate,
        stockoutRisk: r.stockoutRisk,
        reorderOpportunity: r.reorderOpportunity,
        managerContact: r.managerContact,
        managerNote: r.managerNote,
        competitorBrand: r.competitorBrand,
        competitorPromo: r.competitorPromo,
        rmmEmail: r.rmmEmail,
        distributorName: r.distributorName,
        photoUrl: r.photoUrl ?? "",
      }),
    );
    const windowed = filterLeadsByDateWindow(allRows, startDate, endDate);
    return filterFieldSignalLeads(windowed, "all", scope).length;
  }, [data.accountMapStoreSignals, startDate, endDate, scope]);

  useEffect(() => {
    onCount("leads", count);
  }, [count, onCount]);

  return null;
};

const DeckActivityCountProbe: React.FC<{
  tenantId: string;
  onCount: (tab: ClientFieldSignalTabKey, count: number) => void;
}> = ({ tenantId, onCount }) => {
  const decksData = useLazyLoadQuery<BuyerPitchDecksQueryType>(
    PitchDeckQueriesBuyerPitchDecksQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const programData = useLazyLoadQuery<ProgramShareLinkQueryType>(
    ProgramShareLinkQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const count = useMemo(() => {
    const now = Date.now();
    const inquiries = decksData.buyerInquiries ?? [];
    let activeLinks = 0;
    for (const d of decksData.buyerPitchDecks ?? []) {
      if (d.revokedAt) continue;
      if (d.expiresAt) {
        const expMs = Date.parse(d.expiresAt);
        if (Number.isFinite(expMs) && expMs < now) continue;
      }
      if ((d.viewCount ?? 0) > 0 || (d.inquiryCount ?? 0) > 0) {
        activeLinks += 1;
      }
    }
    const prog = programData.programShareLink;
    const progInquiries = inquiries.filter((q) => q.sourceKind === "program").length;
    if (
      prog?.enabled &&
      !prog.expired &&
      prog.token &&
      ((prog.views ?? 0) > 0 || progInquiries > 0)
    ) {
      activeLinks += 1;
    }
    return activeLinks + inquiries.length;
  }, [decksData.buyerInquiries, decksData.buyerPitchDecks, programData.programShareLink]);

  useEffect(() => {
    onCount("decks", count);
  }, [count, onCount]);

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

  const handleCountUpdate = useCallback(
    (tab: ClientFieldSignalTabKey, count: number) => {
      setTabCounts((prev) => (prev[tab] === count ? prev : { ...prev, [tab]: count }));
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

  return (
    <section
      data-testid="client-field-signals-ledger"
      aria-label="Field signals and buyer activity"
      className="spark-card overflow-hidden"
    >
      {/* Zero-UI cache-shared count probes populate all 3 tab badges immediately */}
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <OosSignalCountProbe
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            onCount={handleCountUpdate}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <ReorderLeadsCountProbe
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            onCount={handleCountUpdate}
          />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <DeckActivityCountProbe
            tenantId={tenantId}
            onCount={handleCountUpdate}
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
            const tabCount = tabCounts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  userSelectedRef.current = true;
                  setActiveTab(tab.key);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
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
                <span>{tab.label}</span>
                {typeof tabCount === "number" ? (
                  <span
                    data-testid={`client-field-signal-count-${tab.key}`}
                    className="tab-num inline-flex items-center justify-center rounded-full px-1.5 py-0.2 text-[10.5px] font-semibold"
                    style={{
                      background: active
                        ? "var(--spark-surface-2)"
                        : "rgba(var(--spark-ink-rgb), 0.06)",
                      color:
                        tabCount > 0
                          ? "var(--spark-text)"
                          : "var(--spark-text-meta)",
                    }}
                  >
                    {tabCount}
                  </span>
                ) : null}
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

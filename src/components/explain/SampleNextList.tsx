import { Suspense, useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { TenantSampleNextQuery } from "@/api/queries/TenantSampleNextQuery";
import type { TenantSampleNextQuery as TenantSampleNextQueryType } from "@api/queries/__generated__/TenantSampleNextQuery.graphql";
import { sampleNextKindLabel, sampleNextStatLine } from "@/lib/dashboardExplain";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import type { WaveTargetStore } from "@/components/pages/map/waveSchedule";

const META = { color: "var(--spark-text-meta)" } as const;

interface SampleNextListProps {
  tenantId: string | null | undefined;
  selectedKeys?: ReadonlySet<string>;
  onToggleStore?: (store: WaveTargetStore) => void;
  onSelectStores?: (stores: ReadonlyArray<WaveTargetStore>) => void;
  refreshKey?: number;
}

const Inner: React.FC<{
  tenantId: string;
  selectedKeys?: ReadonlySet<string>;
  onToggleStore?: (store: WaveTargetStore) => void;
  onSelectStores?: (stores: ReadonlyArray<WaveTargetStore>) => void;
  refreshKey?: number;
}> = ({ tenantId, selectedKeys, onToggleStore, onSelectStores, refreshKey = 0 }) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantSampleNextQueryType>(
    TenantSampleNextQuery,
    { tenantId, ...territoryArgs },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: refreshKey,
    },
  );
  // Null: the server does not show this list to this person.
  const result = data.tenantSampleNext;
  if (!result) return null;
  const items = result.items;

  const toWaveTarget = (item: (typeof items)[number]): WaveTargetStore => ({
    key: item.key,
    name: item.name,
    address: item.address ?? "",
    market: item.market ?? "",
    position:
      typeof item.lat === "number" && typeof item.lng === "number"
        ? { lat: item.lat, lng: item.lng }
        : null,
  });

  const allSelected =
    Boolean(selectedKeys) &&
    items.length > 0 &&
    items.every((item) => selectedKeys?.has(item.key));

  return (
    <section className="spark-card p-5 sm:p-6" aria-label="Where to sample next">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Where to sample next</h2>
          <p className="text-xs mt-1" style={META}>
            High-potential stores not yet visited, plus top-converting doors ready for a rebook — excluding recent OOS doors and prioritizing positive POS lift.
          </p>
        </div>
        {onSelectStores && items.length > 0 ? (
          <button
            type="button"
            onClick={() => onSelectStores(items.map(toWaveTarget))}
            className="spark-btn-ghost text-xs shrink-0"
          >
            {allSelected
              ? "Suggested selected"
              : `Select all ${items.length} suggested`}
          </button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="text-sm mt-4" style={META}>
          Nothing to suggest yet. Upload an account list, or wait for more approved recaps.
        </p>
      ) : (
        <ol className="m-0 mt-4 p-0 list-none">
          {items.map((item, i) => {
            const checked = Boolean(selectedKeys?.has(item.key));
            const stat = sampleNextStatLine(item.reason);
            const detail = stat || sampleNextKindLabel(item.kind);
            return (
              <li
                key={item.key}
                className="py-2 flex gap-3 items-center"
                style={i > 0 ? { borderTop: "1px solid var(--spark-border)" } : undefined}
                title={item.reason}
              >
                {onToggleStore ? (
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleStore(toWaveTarget(item))}
                    aria-label={`Select ${item.name} for wave`}
                    className="cursor-pointer shrink-0"
                  />
                ) : null}
                <span className="text-sm tab-num w-5 shrink-0" style={META}>
                  {i + 1}
                </span>
                <p className="text-sm min-w-0 truncate" style={{ color: "var(--spark-text)" }}>
                  <button
                    type="button"
                    onClick={() =>
                      openStoreSheet({
                        storeKey: item.key,
                        storeName: item.name,
                        address: item.address,
                        fallbackTitle: item.name,
                      })
                    }
                    className="font-medium text-left hover:underline underline-offset-2 cursor-pointer"
                    style={{ color: "var(--spark-text)", background: "none", border: 0, padding: 0 }}
                  >
                    {item.name}
                  </button>
                  {item.market ? <span style={META}> · {item.market}</span> : null}
                  {detail ? <span style={META}> · {detail}</span> : null}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};

/**
 * A ranked list of stores to sample next for the selected client, each
 * with its reason in one line. The server decides who sees it (Ignite
 * staff today), so this renders nothing for everyone else.
 */
const SampleNextList: React.FC<SampleNextListProps> = ({
  tenantId,
  selectedKeys,
  onToggleStore,
  onSelectStores,
  refreshKey,
}) => {
  if (!tenantId) return null;
  return (
    <ErrorBoundary key={tenantId} fallback={null}>
      <Suspense fallback={null}>
        <Inner
          tenantId={tenantId}
          selectedKeys={selectedKeys}
          onToggleStore={onToggleStore}
          onSelectStores={onSelectStores}
          refreshKey={refreshKey}
        />
      </Suspense>
    </ErrorBoundary>
  );
};

export default SampleNextList;

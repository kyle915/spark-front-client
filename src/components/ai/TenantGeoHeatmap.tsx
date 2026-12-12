import { useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { TenantMarketPerformanceQuery } from "@/api/queries/TenantMarketPerformanceQuery";
import type { TenantMarketPerformanceQuery as TenantMarketPerformanceQueryType } from "@api/queries/__generated__/TenantMarketPerformanceQuery.graphql";
import GeoHeatmapView from "@/components/ai/GeoHeatmapView";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

/**
 * Builds the approved recaps link filtered to a 2-letter US state code.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildStateRecapsHref(stateCode: string): string {
  return `/recaps/list?state=${encodeURIComponent(stateCode.toUpperCase())}&status=approved`;
}

/**
 * Handles selecting a state on <TenantGeoHeatmap>: delegates to `onStateSelect`
 * when provided (staying on the current page), and only auto-navigates to the
 * tracker when `onStateSelect` is omitted.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveTenantGeoStateSelect(opts: {
  code: string;
  onStateSelect?: (stateCode: string) => void;
  navigate: (to: string) => void;
}): void {
  if (opts.onStateSelect) {
    opts.onStateSelect(opts.code);
    return;
  }
  // Tracker market filter takes a 2-letter state code.
  opts.navigate(`/requests/list?market=${encodeURIComponent(opts.code)}`);
}

/**
 * Geographic performance for one client (tenant): loads
 * `tenantMarketPerformance` for the page's date range (all-time when none)
 * and hands the per-state rows to <GeoHeatmapView>, which draws the map,
 * the ranked list, tap-to-inspect summary strip, and tooltip.
 *
 * Mounted on the dashboard, Reports and the client detail page inside a
 * <Suspense>, scoped to the active tenant and territory scope.
 */
const TenantGeoHeatmap: React.FC<{
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  states?: string[];
  chains?: string[];
  rangeLabel?: string;
  selectedState?: string | null;
  onStateSelect?: (stateCode: string) => void;
  onClearState?: () => void;
}> = ({
  tenantId,
  startDate = null,
  endDate = null,
  states,
  chains,
  rangeLabel,
  selectedState,
  onStateSelect,
  onClearState,
}) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(states ? { states } : base.states ? { states: base.states } : {}),
      ...(chains ? { chains } : base.chains ? { chains: base.chains } : {}),
    };
  }, [scope, states, chains]);
  const data = useLazyLoadQuery<TenantMarketPerformanceQueryType>(
    TenantMarketPerformanceQuery,
    {
      tenantId,
      startDate: startDate || null,
      endDate: endDate || null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  return (
    <GeoHeatmapView
      rows={data?.tenantMarketPerformance ?? []}
      rangeLabel={rangeLabel}
      selectedState={selectedState}
      onClearState={onClearState}
      recapsHrefForState={buildStateRecapsHref}
      onSelectState={(code) =>
        resolveTenantGeoStateSelect({ code, onStateSelect, navigate })
      }
    />
  );
};

export default TenantGeoHeatmap;

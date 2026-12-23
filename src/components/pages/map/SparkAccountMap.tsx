import {
  lazy,
  memo,
  startTransition,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type UIEvent,
} from "react";
import { useViewOnly } from "@/hooks/useViewOnly";
import {
  ChevronDown,
  Compass,
  Copy,
  Download,
  FileText,
  List as ListIcon,
  Map as MapIcon,
  MapPin,
  MoreHorizontal,
  Route as RouteIcon,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { useLazyLoadQuery } from "react-relay/hooks";
import { fetchQuery, type Environment } from "relay-runtime";
import { useNavigate, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { TideProgress } from "@/motion/PlanAndTideMoments";
import { AccountMapQuery } from "@/api/queries/AccountMapQuery";
import type { AccountMapQuery as AccountMapQueryType } from "@api/queries/__generated__/AccountMapQuery.graphql";
import { AccountMapPinsPageQuery } from "@/api/queries/AccountMapPinsPageQuery";
import type { AccountMapPinsPageQuery as AccountMapPinsPageQueryType } from "@api/queries/__generated__/AccountMapPinsPageQuery.graphql";
import { AccountMapStoreSignalsQuery } from "@/api/queries/AccountMapStoreSignalsQuery";
import type { AccountMapStoreSignalsQuery as AccountMapStoreSignalsQueryType } from "@api/queries/__generated__/AccountMapStoreSignalsQuery.graphql";
import environment from "@/api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { bestSpelling, spellingKey } from "@/lib/placeNames";
import { prefersReducedMotion } from "@/shared/map/mapFit";
import { COVERAGE_MARK } from "@/shared/map/markerIcons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { isTorchTenant } from "@/field/torch";
import { requestsHubTabsFor } from "@/shared/sparkHubNav";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkFilterBar from "@/shared/SparkFilterBar";
import { TerritoryScopeBadge } from "@/shared/TerritoryScopeBadge";
import { matchesTerritory } from "@/shared/usStates";
import {
  useActiveTerritoryScope,
  useTerritory,
  useTerritoryStore,
} from "@/store/territoryStore";
import {
  isPlanWaveAsyncReady,
  parsePlanWaveParams,
  pickRecommendedWaveDoors,
  stripPlanWaveSearchParams,
} from "./planWavePrefill";
import {
  ACCOUNT_MAP_PAGE_SIZE,
  accountMapPageSize,
  accountMapTruncation,
} from "./accountMapPages";
import useSparkRole from "@/hooks/useSparkRole";
import {
  buildStores,
  filterStores,
  hasFilters,
  marketOptions,
  noPositionWords,
  retailerOptions,
  stateOptions,
  storeCounts,
  storesFitKey,
  storesWord,
  toListInput,
  type CoverageFilter,
  type Store,
  type StoreFilters,
} from "./accountStores";
import {
  areMapViewportBoundsEqual,
  computeAccountCoverageSummary,
  daysSinceIsoDate,
  formatAccountMapCoverageBrief,
  sortAccountMapListStores,
  stepStorePinKey,
  summarizeStoreSignalText,
  summarizeWaveIsland,
  type AccountMapListSortKey,
} from "./storeMapPolish";
import {
  matchWaveTargetStores,
  parseAiWaveParams,
  stripAiWaveSearchParams,
  type AiWavePrefill,
} from "./aiWaveParams";
import {
  buildAccountMapShareUrl,
  normalizeAccountMapSnapshot,
  parseAccountMapSearchParams,
  writeAccountMapSearchParams,
  type AccountMapViewSnapshot,
} from "./accountMapViewUrl";
import {
  isOosOrReorderSignal,
  matchesStoreSignal,
  type StoreSignalRow,
} from "./storeSignals";
import { CoverageLegend, CoverageMark } from "./AccountMapLegend";
import AccountUploader from "./AccountUploader";
import { useAccountList } from "./useAccountList";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import type { WaveTargetStore } from "./waveSchedule";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  fetchNearbyProspects,
  optimizeAccountMapRoute,
  parseAccountMapNaturalQuery,
  runAccountMapPinRepair,
  type OptimizedRoute,
  type ProspectPin,
} from "./accountMapIntelApi";
import { CanEdit } from "@/shared/ViewOnly";

const loadAccountMapView = () => import("./AccountMapView");
const AccountMapView = lazy(loadAccountMapView);
const loadWaveScheduleSheet = () => import("./WaveScheduleSheet");
const WaveScheduleSheet = lazy(loadWaveScheduleSheet);
const loadBuyerProofPackSheet = () =>
  import("@/components/pages/reports/BuyerProofPackSheet");
const BuyerProofPackSheet = lazy(loadBuyerProofPackSheet);
const loadAccountMapFiltersPopover = () => import("./AccountMapFiltersPopover");
const AccountMapFiltersPopover = lazy(loadAccountMapFiltersPopover);
const AccountMapBlitzRoutePanel = lazy(
  () => import("./AccountMapBlitzRoutePanel"),
);
const StoreSignalsCard = lazy(() => import("./StoreSignalsCard"));
const SampleNextList = lazy(() => import("@/components/explain/SampleNextList"));

type AccountMapPinChannel = "retail" | "onprem" | "event";
export type AccountMapChannelFilter = "all" | AccountMapPinChannel;
type MapPinRow = Omit<
  NonNullable<
    NonNullable<AccountMapQueryType["response"]["accountMapPins"]>[number]
  >,
  "channel"
> & { readonly channel?: string | null };
type ChannelStore = Store & { channel: AccountMapPinChannel };

function normalizeAccountMapPinChannel(
  channel?: string | null,
): AccountMapPinChannel {
  const pinChannel = (channel ?? "retail").toLowerCase();
  if (pinChannel === "onprem") return "onprem";
  if (pinChannel === "event") return "event";
  return "retail";
}

// eslint-disable-next-line react-refresh/only-export-components
export function filterAccountMapPinsByChannel<
  T extends { channel?: string | null },
>(pins: readonly T[], channelFilter: AccountMapChannelFilter): T[] {
  if (channelFilter === "all") return [...pins];
  return pins.filter((pin) => {
    const pinChannel = (pin.channel ?? "retail").toLowerCase();
    if (channelFilter === "retail") {
      return pinChannel !== "onprem" && pinChannel !== "event";
    }
    return pinChannel === channelFilter;
  });
}

function shortDay(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const LIST_ROWS = 200;
const WAVE_BATCH_CAP = 50;
const VIRTUAL_RAIL_THRESHOLD = 80;
const ESTIMATED_RAIL_ROW_HEIGHT = 76;
const VIRTUAL_RAIL_OVERSCAN = 8;
const EMPTY_PROSPECTS: ReadonlyArray<ProspectPin> = [];
const STORE_SIGNALS_PREFETCH_TTL_MS = 15_000;

type StoreSignalsPrefetchEntry = {
  tenantKey: string;
  promise: Promise<StoreSignalRow[]>;
  expiresAt: number;
};

const storeSignalsPrefetchByEnv = new WeakMap<
  Environment,
  Map<string, StoreSignalsPrefetchEntry>
>();

function getStoreSignalsPrefetchMap(
  relayEnv: Environment,
): Map<string, StoreSignalsPrefetchEntry> {
  let map = storeSignalsPrefetchByEnv.get(relayEnv);
  if (!map) {
    map = new Map();
    storeSignalsPrefetchByEnv.set(relayEnv, map);
  }
  return map;
}

/**
 * Kick off (or attach to) an in-flight / short-TTL `AccountMapStoreSignalsQuery`
 * promise so Store Signals load in parallel with `AccountMapQuery` at T=0ms
 * instead of waiting sequentially behind the `<Suspense>` boundary.
 *
 * Workspace switches evict any prior tenant's entries so signals never leak
 * across tenants, and failed fetches evict immediately so retries are fresh.
 */
function prefetchAccountMapStoreSignals(
  relayEnv: Environment,
  tenantId: string | null | undefined,
  refreshTick = 0,
): Promise<StoreSignalRow[]> {
  const normalizedTenantId = tenantId || null;
  const tenantKey = normalizedTenantId ?? "__all__";
  const cacheKey = `${tenantKey}|${refreshTick}`;
  const now = Date.now();
  const cache = getStoreSignalsPrefetchMap(relayEnv);

  for (const [key, entry] of cache.entries()) {
    if (entry.tenantKey !== tenantKey || entry.expiresAt <= now) {
      cache.delete(key);
    } else if (refreshTick > 0 && key !== cacheKey) {
      cache.delete(key);
    }
  }

  const existing = cache.get(cacheKey);
  if (existing) {
    return existing.promise;
  }

  const entry: StoreSignalsPrefetchEntry = {
    tenantKey,
    expiresAt: now + STORE_SIGNALS_PREFETCH_TTL_MS,
    promise: Promise.resolve([]),
  };

  const promise = fetchQuery<AccountMapStoreSignalsQueryType>(
    relayEnv,
    AccountMapStoreSignalsQuery,
    { tenantId: normalizedTenantId },
    { fetchPolicy: refreshTick > 0 ? "network-only" : "store-or-network" },
  )
    .toPromise()
    .then((res) => {
      if (cache.get(cacheKey) === entry) {
        entry.expiresAt = Date.now() + STORE_SIGNALS_PREFETCH_TTL_MS;
      }
      return [...(res?.accountMapStoreSignals ?? [])] as StoreSignalRow[];
    })
    .catch((err) => {
      if (cache.get(cacheKey) === entry) {
        cache.delete(cacheKey);
      }
      throw err;
    });

  entry.promise = promise;
  cache.set(cacheKey, entry);
  return promise;
}

function downloadAccountMapCsv(
  stores: readonly Store[],
  signals: ReadonlyArray<StoreSignalRow>,
  nowMs: number = Date.now(),
) {
  const esc = (v: string | number | boolean | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const headers = [
    "Store Name",
    "Retailer Banner",
    "Coverage Status",
    "Visit Count",
    "Visit Planned",
    "Market",
    "State",
    "Address",
    "Last Demo Date",
    "Days Since Last Demo",
    "Active Field Signal",
    "Latitude",
    "Longitude",
  ];
  const rows = stores.map((s) => [
    s.name,
    extractRetailerBannerName(s.name),
    COVERAGE_MARK[s.coverage].label,
    s.visitCount,
    s.planned ? "Yes" : "No",
    s.market ?? "",
    s.state ?? "",
    s.address ?? "",
    s.lastVisitDate ?? "",
    daysSinceIsoDate(s.lastVisitDate, nowMs) ?? "",
    summarizeStoreSignalText(s, signals),
    s.position?.lat ?? "",
    s.position?.lng ?? "",
  ]);
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `spark-account-map-stores-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type MapViewportBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

function storeInsideBounds(store: Store, bounds: MapViewportBounds): boolean {
  if (!store.position) return false;
  const { lat, lng } = store.position;
  if (lat < bounds.south || lat > bounds.north) return false;
  if (bounds.west <= bounds.east) {
    return lng >= bounds.west && lng <= bounds.east;
  }
  return lng >= bounds.west || lng <= bounds.east;
}

export const StoreRow = memo(function StoreRow({
  store,
  selected,
  hovered,
  checkedForWave,
  hasFieldSignal = false,
  overdueDays = null,
  onHoverChange,
  onToggleWave,
  onShowOnMap,
  onSchedule,
  onOpenProfile,
  onRegisterRow,
}: {
  store: Store & { channel?: string | null };
  selected: boolean;
  hovered: boolean;
  checkedForWave: boolean;
  hasFieldSignal?: boolean;
  overdueDays?: number | null;
  onHoverChange: (key: string | null) => void;
  /** Left out for view-only logins, who cannot plan a wave. */
  onToggleWave?: (store: Store) => void;
  onShowOnMap: (key: string) => void;
  onSchedule?: (store: Store) => void;
  onOpenProfile: (store: Store) => void;
  onRegisterRow: (key: string, el: HTMLLIElement | null) => void;
}) {
  const handleRowRef = useCallback(
    (el: HTMLLIElement | null) => onRegisterRow(store.key, el),
    [onRegisterRow, store.key],
  );
  const onMap = store.position !== null;
  const showOverdueBadge = overdueDays != null && overdueDays > 60;
  const cityState = store.market || store.state || "";
  const statusLabel = store.planned
    ? `${COVERAGE_MARK[store.coverage].label} · Planned`
    : COVERAGE_MARK[store.coverage].label;
  const demoLabel =
    store.source === "requests"
      ? shortDay(store.lastVisitDate)
        ? `Last ${shortDay(store.lastVisitDate)}`
        : "No demo yet"
      : !onMap
        ? noPositionWords(store.positionStatus)
        : null;
  const metaLine = [cityState, statusLabel, demoLabel].filter(Boolean).join(" · ");
  const storeChannel = (store.channel ?? "retail").toLowerCase();
  const channelTag =
    storeChannel === "event"
      ? "Event venue"
      : storeChannel === "onprem"
        ? "On-Premise"
        : null;

  return (
    <li
      ref={handleRowRef}
      aria-current={selected ? "true" : undefined}
      onMouseEnter={() => onHoverChange(store.key)}
      onMouseLeave={() => onHoverChange(null)}
      className="group"
      style={{
        borderBottom: "1px solid var(--spark-border)",
        background: selected
          ? "var(--spark-surface-2, rgba(var(--spark-ink-rgb), 0.05))"
          : checkedForWave
            ? "rgba(var(--spark-ink-rgb), 0.04)"
            : hovered
              ? "rgba(var(--spark-ink-rgb), 0.025)"
              : undefined,
        boxShadow: selected
          ? "inset 0 0 0 1.5px var(--spark-text)"
          : checkedForWave
            ? "inset 3px 0 0 var(--spark-text)"
            : hovered
              ? "inset 3px 0 0 var(--spark-text-meta)"
              : undefined,
        transition: "background-color 140ms ease, box-shadow 140ms ease",
      }}
    >
      <div className="flex items-start gap-2 px-3 py-2.5 min-w-0">
        {onToggleWave ? (
          <label
            className="pt-0.5 flex items-center cursor-pointer shrink-0"
            title={`Select ${store.name} for multi-store wave`}
          >
            <input
              type="checkbox"
              checked={checkedForWave}
              onChange={() => onToggleWave(store)}
              aria-label={`Select ${store.name}`}
              className="w-3.5 h-3.5 rounded-[4px] cursor-pointer"
              style={{ accentColor: "var(--spark-text)" }}
            />
          </label>
        ) : null}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => (onMap ? onShowOnMap(store.key) : onOpenProfile(store))}
              title={onMap ? "Show on the map" : "Open store profile"}
              className="spark-row-hover flex items-center gap-1.5 flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2"
              style={{ color: "var(--spark-text)", outlineColor: "var(--spark-text)" }}
            >
              <span className="shrink-0 flex items-center">
                <CoverageMark coverage={store.coverage} size={14} />
              </span>
              <p className="font-semibold text-[13px] leading-snug truncate m-0">
                {store.name}
              </p>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <CanEdit>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSchedule?.(store);
                }}
                className={`inline-flex items-center px-1.5 py-0.5 rounded-[6px] text-xs font-medium transition-[opacity,background-color] cursor-pointer hover:bg-[var(--spark-surface-2)] ${
                  selected
                    ? "opacity-100"
                    : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                }`}
                style={{
                  color: "var(--spark-text)",
                  background: "transparent",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Schedule
              </button>
              </CanEdit>
              <button
                type="button"
                aria-label="Store details"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProfile(store);
                }}
                title="Open store details"
                className="px-1.5 py-0.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer hover:bg-[var(--spark-surface-2)] hover:underline"
                style={{
                  color: "var(--spark-text-secondary)",
                  background: "transparent",
                  border: "none",
                }}
              >
                Details
              </button>
            </div>
          </div>

          <div className="mt-1 pl-[20px] flex items-center justify-between gap-2 min-w-0">
            <p
              className="text-xs tab-num truncate m-0 min-w-0"
              style={{ color: "var(--spark-text-meta)" }}
              title={store.address ? `${metaLine} — ${store.address}` : metaLine}
            >
              {metaLine}
            </p>
            {channelTag || hasFieldSignal || showOverdueBadge ? (
              <div className="flex items-center gap-1 shrink-0">
                {channelTag ? (
                  <span
                    data-testid="store-row-channel-tag"
                    className="inline-flex items-center rounded-full px-1.5 py-[1px] text-xs font-medium leading-tight whitespace-nowrap"
                    style={
                      storeChannel === "onprem"
                        ? {
                            color: "var(--spark-warn-badge-ink)",
                            background: "var(--spark-warn-bg)",
                            border: "1px solid var(--spark-warn-border)",
                          }
                        : {
                            color: "var(--spark-info-ink)",
                            background: "var(--spark-info-bg)",
                            border:
                              "1px solid color-mix(in srgb, var(--spark-info-ink) 28%, transparent)",
                          }
                    }
                  >
                    {channelTag}
                  </span>
                ) : null}
                {hasFieldSignal ? (
                  <span
                    data-testid="store-row-signal-badge"
                    className="inline-flex items-center rounded-full px-1.5 py-[1px] text-xs font-semibold leading-tight"
                    style={{
                      color: "var(--spark-flag-ink)",
                      background: "rgba(239, 90, 42, 0.12)",
                      border: "1px solid rgba(239, 90, 42, 0.3)",
                    }}
                  >
                    Signal
                  </span>
                ) : null}
                {showOverdueBadge ? (
                  <span
                    data-testid="store-row-overdue-badge"
                    className="inline-flex items-center rounded-full px-1.5 py-[1px] text-xs font-semibold leading-tight tab-num"
                    style={{
                      color: "var(--spark-warn-ink)",
                      background: "var(--spark-warn-bg)",
                      border: "1px solid var(--spark-warn-border)",
                    }}
                  >
                    {overdueDays}d
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
});

const Inner: React.FC<{ apiKey: string | undefined }> = ({ apiKey }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantId } = useAuthStore();
  const { territoryHydrated } = useTerritory();
  const territoryScope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const showAlert = useAlertStore((s) => s.showAlert);
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);

  const [initialMapView] = useState<AccountMapViewSnapshot>(() =>
    parseAccountMapSearchParams(searchParams),
  );
  const lastWrittenSearchRef = useRef<string>(searchParams.toString());
  // Set while a new address is being copied into the filters. They still hold
  // the old values in that pass, so writing them back would undo it and the
  // two would keep swapping.
  const readingAddressRef = useRef(false);

  const [coverage, setCoverage] = useState<CoverageFilter>(
    () => initialMapView.coverage,
  );
  const [channelFilter, setChannelFilter] =
    useState<AccountMapChannelFilter>("all");
  const [search, setSearch] = useState(() => initialMapView.q);
  const [stateFilter, setStateFilter] = useState(() => initialMapView.state);
  const [aiStates, setAiStates] = useState<string[]>(
    () => initialMapView.states,
  );
  const [aiBanner, setAiBanner] = useState<string | null>(null);
  const [aiParsing, setAiParsing] = useState(false);
  const [overdueDaysWindow, setOverdueDaysWindow] = useState<number>(
    () => initialMapView.overdueDays,
  );
  const [overdueOnly, setOverdueOnly] = useState(() => initialMapView.overdue);
  const [withSignalsOnly, setWithSignalsOnly] = useState(
    () => initialMapView.signals,
  );
  const [retailerFilter, setRetailerFilter] = useState(
    () => initialMapView.retailer,
  );
  const [marketFilter, setMarketFilter] = useState(() => initialMapView.market);
  const [extraPins, setExtraPins] = useState<MapPinRow[]>([]);
  const [waveRefreshState, setWaveRefreshState] = useState<{
    tenantId: string | null;
    tick: number;
  }>(() => ({ tenantId: tenantId || null, tick: 0 }));
  const waveRefreshKey =
    waveRefreshState.tenantId === (tenantId || null) ? waveRefreshState.tick : 0;
  const bumpWaveRefreshKey = useCallback(() => {
    const currentTenant = tenantId || null;
    setWaveRefreshState((prev) => ({
      tenantId: currentTenant,
      tick: (prev.tenantId === currentTenant ? prev.tick : 0) + 1,
    }));
  }, [tenantId]);
  const [selectedWaveMap, setSelectedWaveMap] = useState<Map<string, WaveTargetStore>>(
    () => new Map(),
  );
  const viewOnly = useViewOnly();
  const [waveSheetOpen, setWaveSheetOpen] = useState(false);
  const [waveSheetMounted, setWaveSheetMounted] = useState(false);
  useEffect(() => {
    if (waveSheetOpen) setWaveSheetMounted(true);
  }, [waveSheetOpen]);
  const [waveInitialSchedule, setWaveInitialSchedule] = useState<AiWavePrefill | null>(
    null,
  );
  const [wavePlanId, setWavePlanId] = useState<string | null>(null);
  const [planWaveBanner, setPlanWaveBanner] = useState<{
    selectedCount: number;
    requestedCount: number;
  } | null>(null);
  const planWaveLoadedRef = useRef(false);

  // Route optimizer state (Google Routes API)
  const [activeRoute, setActiveRoute] = useState<OptimizedRoute | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);

  // White-space prospects state (Google Places API New)
  const [showProspects, setShowProspects] = useState(false);
  const [prospectCategory, setProspectCategory] = useState<string>("all");
  const [prospects, setProspects] = useState<ReadonlyArray<ProspectPin>>([]);
  const [prospectsBusy, setProspectsBusy] = useState(false);
  const [addingProspectId, setAddingProspectId] = useState<string | null>(null);

  const { canToggleRole, isClient } = useSparkRole();
  const pageSize = accountMapPageSize(!canToggleRole);
  const [scanned, setScanned] = useState(pageSize);
  const [loadingRest, setLoadingRest] = useState(false);
  const [mapsReady, setMapsReady] = useState(false);
  useEffect(() => {
    void loadAccountMapView().catch(() => {});
    setMapsReady(true);
  }, []);

  // Self-healing geocode repair on mount: places any unplaced or cross-state
  // mismatched request/recap pins into RequestMapPoint / EventMapPoint (staff only).
  useEffect(() => {
    if (!canToggleRole || isClient) return;
    let active = true;
    void runAccountMapPinRepair({
      tenantId: tenantId || null,
      limit: 25,
      maxPasses: 3,
      isActive: () => active,
      onRepaired: () => {
        startTransition(() => {
          setExtraPins([]);
          setScanned(pageSize);
          autoFilled.current = null;
          bumpWaveRefreshKey();
        });
      },
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [tenantId, pageSize, canToggleRole, isClient, bumpWaveRefreshKey]);

  const mapViewSnapshot = useMemo<AccountMapViewSnapshot>(
    () => ({
      q: search,
      coverage,
      state: stateFilter,
      states: aiStates,
      retailer: retailerFilter,
      market: marketFilter,
      overdue: overdueOnly,
      overdueDays: overdueDaysWindow,
      signals: withSignalsOnly,
    }),
    [
      search,
      coverage,
      stateFilter,
      aiStates,
      retailerFilter,
      marketFilter,
      overdueOnly,
      overdueDaysWindow,
      withSignalsOnly,
    ],
  );

  // Apply external deep-links (Jump / Cmd+K / shared URLs / Back-Forward).
  useEffect(() => {
    const currentStr = searchParams.toString();
    if (currentStr === lastWrittenSearchRef.current) return;
    lastWrittenSearchRef.current = currentStr;
    readingAddressRef.current = true;
    const parsed = parseAccountMapSearchParams(searchParams);
    setSearch(parsed.q);
    setCoverage(parsed.coverage);
    setStateFilter(parsed.state);
    setAiStates(parsed.states);
    setRetailerFilter(parsed.retailer);
    setMarketFilter(parsed.market);
    setOverdueOnly(parsed.overdue);
    setOverdueDaysWindow(parsed.overdueDays);
    setWithSignalsOnly(parsed.signals);
  }, [searchParams]);

  // Sync local filter changes into the URL so any map slice can be copied or
  // shared as a permalink (without stripping transient planWave/aiWave params).
  useEffect(() => {
    if (readingAddressRef.current) {
      readingAddressRef.current = false;
      return;
    }
    const nextParams = writeAccountMapSearchParams(
      searchParams,
      mapViewSnapshot,
    );
    const nextStr = nextParams.toString();
    if (nextStr !== searchParams.toString()) {
      lastWrittenSearchRef.current = nextStr;
      setSearchParams(nextParams, { replace: true });
    }
  }, [mapViewSnapshot, searchParams, setSearchParams]);

  const setCoverageFilter = (next: CoverageFilter) => {
    setCoverage(next);
  };

  const applyMapViewSnapshot = useCallback((raw: AccountMapViewSnapshot) => {
    const snap = normalizeAccountMapSnapshot(raw);
    setSearch(snap.q);
    setCoverage(snap.coverage);
    setStateFilter(snap.state);
    setAiStates(snap.states);
    setRetailerFilter(snap.retailer);
    setMarketFilter(snap.market);
    setOverdueOnly(snap.overdue);
    setOverdueDaysWindow(snap.overdueDays);
    setWithSignalsOnly(snap.signals);
    setAiBanner(null);
  }, []);

  const buildMapShareUrl = useCallback(
    (snap: AccountMapViewSnapshot) => {
      const originAndPath =
        typeof window !== "undefined"
          ? `${window.location.origin}${window.location.pathname}`
          : "/account-map";
      return buildAccountMapShareUrl(originAndPath, searchParams, snap);
    },
    [searchParams],
  );

  useEffect(() => {
    setExtraPins([]);
    setScanned(pageSize);
    setLoadingRest(false);
    setChannelFilter("all");
    setSelectedWaveMap(new Map());
    setWaveSheetOpen(false);
    setActiveRoute(null);
    setShowProspects(false);
    setProspects([]);
    setAiStates([]);
    setAiBanner(null);
    setPlanWaveBanner(null);
    setWaveRefreshState({ tenantId: tenantId || null, tick: 0 });
    planWaveLoadedRef.current = false;
  }, [tenantId, pageSize]);

  const data = useLazyLoadQuery<AccountMapQueryType>(
    AccountMapQuery,
    { first: pageSize, offset: 0, tenantId: tenantId || null },
    {
      fetchPolicy: waveRefreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: waveRefreshKey,
    },
  );
  const list = useAccountList(tenantId || null);

  const pinTotal = data?.accountMapPinTotal ?? null;
  const truncation = accountMapTruncation({ total: pinTotal, scanned });

  const loadRest = useCallback(
    async (upTo: number = Number.POSITIVE_INFINITY) => {
      if (loadingRest || pinTotal == null || scanned >= pinTotal) return;
      setLoadingRest(true);
      const CONCURRENCY = 4;
      try {
        let offset = scanned;
        const accumulated = [...extraPins];
        const cap = Math.min(pinTotal, upTo);
        while (offset < cap) {
          const batchOffsets: number[] = [];
          for (let i = 0; i < CONCURRENCY && offset < cap; i += 1) {
            batchOffsets.push(offset);
            offset += pageSize;
          }
          const pages = await Promise.all(
            batchOffsets.map((batchOffset) =>
              fetchQuery<AccountMapPinsPageQueryType>(
                environment,
                AccountMapPinsPageQuery,
                { first: pageSize, offset: batchOffset, tenantId: tenantId || null },
                { fetchPolicy: "network-only" },
              ).toPromise(),
            ),
          );
          for (const page of pages) {
            const rows = (page?.accountMapPins ?? []).filter(
              (p): p is NonNullable<typeof p> => Boolean(p),
            );
            accumulated.push(...rows);
          }
          setExtraPins([...accumulated]);
          setScanned(Math.min(cap, offset));
        }
      } catch {
        // Keep pins we have and leave "Load the rest" to try again.
      } finally {
        setLoadingRest(false);
      }
    },
    [extraPins, loadingRest, pageSize, pinTotal, scanned, tenantId],
  );

  const autoFilled = useRef<string | null>(null);
  useEffect(() => {
    const key = `${tenantId ?? ""}|${pageSize}`;
    if (pageSize >= ACCOUNT_MAP_PAGE_SIZE || autoFilled.current === key) return;
    if (pinTotal == null || scanned >= pinTotal) return;
    autoFilled.current = key;
    void loadRest(ACCOUNT_MAP_PAGE_SIZE);
  }, [loadRest, pageSize, pinTotal, scanned, tenantId]);

  const stores = useMemo<ChannelStore[]>(() => {
    const first = (data?.accountMapPins ?? []).filter(
      (p): p is NonNullable<typeof p> => Boolean(p),
    );
    const rows: MapPinRow[] = [...first, ...extraPins];
    const channelByKey = new Map<string, AccountMapPinChannel>();
    for (const pin of rows) {
      const lat = Number(pin.lat);
      const lng = Number(pin.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const key =
        pin.storeKey ||
        `${pin.retailerName || pin.name}|${lat.toFixed(5)}|${lng.toFixed(5)}`;
      if (channelByKey.has(key)) continue;
      channelByKey.set(key, normalizeAccountMapPinChannel(pin.channel));
    }
    return buildStores(rows, list.entries).map((s) => ({
      ...s,
      channel: channelByKey.get(s.key) ?? "retail",
    }));
  }, [data, extraPins, list.entries]);

  const scopedStores = useMemo(() => {
    if (!territoryScope.active) return stores;
    return stores.filter((s) =>
      matchesTerritory(
        {
          stateCode: s.state,
          address: s.address,
          retailerNames: [s.name],
        },
        territoryScope,
      ),
    );
  }, [stores, territoryScope]);

  const deferredSearch = useDeferredValue(search);
  const filters: StoreFilters = useMemo(
    () => ({
      q: deferredSearch,
      coverage,
      state: stateFilter,
      states: aiStates.length > 0 ? aiStates : undefined,
      retailer: retailerFilter,
      market: marketFilter,
    }),
    [deferredSearch, coverage, stateFilter, aiStates, retailerFilter, marketFilter],
  );
  const daysSinceLastVisitByKey = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, number>();
    for (const s of scopedStores) {
      const days = daysSinceIsoDate(s.lastVisitDate, now);
      if (days != null) map.set(s.key, days);
    }
    return map;
  }, [scopedStores]);

  const overdueDoorCount = useMemo(() => {
    let count = 0;
    for (const s of scopedStores) {
      if (s.planned) continue;
      const days = daysSinceLastVisitByKey.get(s.key);
      if (days != null && days > 60) count += 1;
    }
    return count;
  }, [scopedStores, daysSinceLastVisitByKey]);

  const [storeSignals, setStoreSignals] = useState<StoreSignalRow[]>([]);
  const [signalsSettledForTenant, setSignalsSettledForTenant] = useState<string | null>(
    null,
  );
  const prevSignalsTenantRef = useRef<string | null | undefined>(tenantId);
  useEffect(() => {
    let active = true;
    const normalizedTenantId = tenantId || null;
    const key = tenantId || "";
    if (prevSignalsTenantRef.current !== tenantId) {
      prevSignalsTenantRef.current = tenantId;
      setStoreSignals([]);
    }
    setSignalsSettledForTenant(null);
    void (async () => {
      try {
        const rows = await prefetchAccountMapStoreSignals(
          environment,
          normalizedTenantId,
          waveRefreshKey,
        );
        if (!active) return;
        setStoreSignals(rows);
      } catch {
        if (active) setStoreSignals([]);
      } finally {
        if (active) setSignalsSettledForTenant(key);
      }
    })();
    return () => {
      active = false;
    };
  }, [tenantId, waveRefreshKey]);
  const scopedStoreSignals = useMemo(() => {
    if (!territoryScope.active) return storeSignals;
    return storeSignals.filter((sig) =>
      matchesTerritory(
        {
          stateCode: sig.stateCode,
          address: sig.address,
          retailerNames: [sig.storeName],
        },
        territoryScope,
      ),
    );
  }, [storeSignals, territoryScope]);
  const oosReorderCount = useMemo(
    () => scopedStoreSignals.filter(isOosOrReorderSignal).length,
    [scopedStoreSignals],
  );
  const signalStoreKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of scopedStores) {
      if (matchesStoreSignal(s, scopedStoreSignals, false)) set.add(s.key);
    }
    return set;
  }, [scopedStores, scopedStoreSignals]);
  const signalStoreCount = signalStoreKeys.size;

  const hasMultiChannelPins = useMemo(
    () =>
      scopedStores.some(
        (s) => s.channel === "onprem" || s.channel === "event",
      ),
    [scopedStores],
  );
  useEffect(() => {
    if (!hasMultiChannelPins && channelFilter !== "all") {
      setChannelFilter("all");
    }
  }, [hasMultiChannelPins, channelFilter]);

  const baseFiltered = useMemo(
    () => filterStores(scopedStores, filters) as ChannelStore[],
    [scopedStores, filters],
  );
  const filtered = useMemo(() => {
    let rows: ChannelStore[] = filterAccountMapPinsByChannel(
      baseFiltered,
      channelFilter,
    );
    if (overdueOnly) {
      rows = rows.filter((s) => {
        if (s.planned) return false;
        const days = daysSinceLastVisitByKey.get(s.key);
        return days != null && days > overdueDaysWindow;
      });
    }
    if (withSignalsOnly) {
      rows = rows.filter((s) => signalStoreKeys.has(s.key));
    }
    return rows;
  }, [
    baseFiltered,
    channelFilter,
    overdueOnly,
    overdueDaysWindow,
    daysSinceLastVisitByKey,
    withSignalsOnly,
    signalStoreKeys,
  ]);
  const counts = useMemo(() => storeCounts(scopedStores), [scopedStores]);
  const shown = useMemo(() => storeCounts(filtered), [filtered]);
  const states = useMemo(() => stateOptions(scopedStores), [scopedStores]);
  const retailers = useMemo(() => retailerOptions(scopedStores), [scopedStores]);
  const markets = useMemo(
    () => marketOptions(scopedStores, stateFilter),
    [scopedStores, stateFilter],
  );
  const optionsSettled =
    scopedStores.length > 0 && list.status !== "loading" && !loadingRest;
  useEffect(() => {
    if (!optionsSettled) return;
    if (stateFilter !== "all" && !states.includes(stateFilter)) {
      setStateFilter("all");
      setMarketFilter("all");
    }
  }, [optionsSettled, stateFilter, states]);
  useEffect(() => {
    if (!optionsSettled) return;
    if (
      retailerFilter !== "all" &&
      !retailers.some((r) => r.key === retailerFilter)
    ) {
      setRetailerFilter("all");
    }
  }, [optionsSettled, retailerFilter, retailers]);
  useEffect(() => {
    if (!optionsSettled) return;
    if (
      marketFilter !== "all" &&
      !markets.some((m) => m.key === marketFilter)
    ) {
      setMarketFilter("all");
    }
  }, [optionsSettled, marketFilter, markets]);
  const filtering =
    hasFilters({ ...filters, q: search }) ||
    channelFilter !== "all" ||
    overdueOnly ||
    withSignalsOnly;

  const coverageSummary = useMemo(
    () => computeAccountCoverageSummary(filtering ? shown : counts),
    [filtering, shown, counts],
  );

  const territoryKey = territoryScope.active
    ? `terr:${territoryScope.states.join(",")}:${territoryScope.chains.join(",")}`
    : "nat";
  const scope = `${tenantId ?? "all"}|${territoryKey}|${channelFilter}|${coverage}|${overdueOnly ? `od${overdueDaysWindow}` : ""}|${withSignalsOnly ? "sig" : ""}|${stateFilter}|${aiStates.join(",")}|${marketFilter}|${retailerFilter}|${deferredSearch.trim().toLowerCase()}`;
  const fitKey = useMemo(() => storesFitKey(scope, filtered), [scope, filtered]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"map" | "list">("map");
  const [focus, setFocus] = useState<{ key: string; n: number } | null>(null);
  const [pinColorMode, setPinColorMode] = useState<"status" | "health">("status");
  const [visibleListCount, setVisibleListCount] = useState(LIST_ROWS);
  const [filtersPopoverOpen, setFiltersPopoverOpen] = useState(false);
  const filtersPopoverRef = useRef<HTMLDivElement | null>(null);
  const [bannerOpen, setBannerOpen] = useState(false);
  const listScrollRef = useRef<HTMLUListElement | null>(null);
  const [railScrollTop, setRailScrollTop] = useState(0);
  const [railViewportHeight, setRailViewportHeight] = useState(640);
  const railScrollRafRef = useRef<number | null>(null);
  const [mapMoved, setMapMoved] = useState(false);
  const [pendingMapBounds, setPendingMapBounds] = useState<MapViewportBounds | null>(null);
  const [activeMapBounds, setActiveMapBounds] = useState<MapViewportBounds | null>(null);
  const rowEls = useRef(new Map<string, HTMLLIElement>());
  const registerRowEl = useCallback((key: string, el: HTMLLIElement | null) => {
    if (el) rowEls.current.set(key, el);
    else rowEls.current.delete(key);
  }, []);
  const hasOpenStoreSheet = useStoreSheetStore((s) => Boolean(s.target));

  useDismissableLayer(
    filtersPopoverOpen,
    () => setFiltersPopoverOpen(false),
    filtersPopoverRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  useEffect(() => {
    setVisibleListCount(LIST_ROWS);
    setActiveMapBounds(null);
    setPendingMapBounds(null);
    setMapMoved(false);
  }, [scope]);

  const handleUserViewportChange = useCallback((next: MapViewportBounds) => {
    setPendingMapBounds((prev) =>
      areMapViewportBoundsEqual(prev, next) ? prev : next,
    );
    setMapMoved((prev) => (prev ? prev : true));
  }, []);

  const applyMapAreaFilter = useCallback(() => {
    if (pendingMapBounds) {
      setActiveMapBounds(pendingMapBounds);
    }
    setMapMoved(false);
  }, [pendingMapBounds]);

  const clearMapAreaFilter = useCallback(() => {
    setActiveMapBounds(null);
    setPendingMapBounds(null);
    setMapMoved(false);
  }, []);

  // Retail & On-Premise doors only — exclude festival/pop-up event venues so
  // retail banner cards and Buyer Pack readouts stay unpolluted.
  const retailBannerStores = useMemo(
    () => scopedStores.filter((s) => s.channel !== "event"),
    [scopedStores],
  );
  const buyerPackRetailers = useMemo(
    () => retailerOptions(retailBannerStores),
    [retailBannerStores],
  );
  const buyerPackMarkets = useMemo(
    () => stateOptions(retailBannerStores),
    [retailBannerStores],
  );

  const bannerCoverage = useMemo(() => {
    const byChain = new Map<
      string,
      { key: string; spellings: Map<string, number>; total: number; activated: number }
    >();
    for (const s of retailBannerStores) {
      const label = extractRetailerBannerName(s.name) || s.name.trim();
      if (!label) continue;
      const key = spellingKey(s.name);
      if (!key) continue;
      const cur = byChain.get(key) ?? {
        key,
        spellings: new Map<string, number>(),
        total: 0,
        activated: 0,
      };
      cur.spellings.set(label, (cur.spellings.get(label) ?? 0) + 1);
      cur.total += 1;
      if (s.coverage !== "never_visited") cur.activated += 1;
      byChain.set(key, cur);
    }
    return Array.from(byChain.values())
      .filter((b) => b.total >= 2)
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map(({ spellings, ...b }) => ({ ...b, label: bestSpelling(spellings) }));
  }, [retailBannerStores]);

  const overdueStoreKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of filtered) {
      if (s.planned) continue;
      const days = daysSinceLastVisitByKey.get(s.key);
      if (days != null && days > 60) set.add(s.key);
    }
    return set;
  }, [filtered, daysSinceLastVisitByKey]);

  const [listSortKey, setListSortKey] = useState<AccountMapListSortKey>("default");

  const overdue45Keys = useMemo(() => {
    const set = new Set<string>();
    for (const s of filtered) {
      const days = daysSinceLastVisitByKey.get(s.key);
      if (days != null && days >= 45) set.add(s.key);
    }
    return set;
  }, [filtered, daysSinceLastVisitByKey]);

  const listStores = useMemo(
    () =>
      activeMapBounds
        ? filtered.filter((s) => storeInsideBounds(s, activeMapBounds))
        : filtered,
    [filtered, activeMapBounds],
  );
  const sortedListStores = useMemo(
    () =>
      sortAccountMapListStores(listStores, listSortKey, {
        signalKeys: signalStoreKeys,
        overdueKeys: overdue45Keys,
      }),
    [listStores, listSortKey, signalStoreKeys, overdue45Keys],
  );
  const visibleSlice = useMemo(
    () => sortedListStores.slice(0, visibleListCount),
    [sortedListStores, visibleListCount],
  );
  const pinnedSelectedStore = useMemo(() => {
    if (!selectedKey) return null;
    if (visibleSlice.some((s) => s.key === selectedKey)) return null;
    return sortedListStores.find((s) => s.key === selectedKey) ?? null;
  }, [selectedKey, visibleSlice, sortedListStores]);

  const hasListStores = listStores.length > 0;
  useEffect(() => {
    const el = listScrollRef.current;
    if (!el || !hasListStores) return;
    const syncHeight = () => {
      const h = el.clientHeight;
      if (h > 0) setRailViewportHeight((prev) => (Math.abs(prev - h) > 4 ? h : prev));
    };
    syncHeight();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasListStores]);

  useEffect(() => {
    return () => {
      if (railScrollRafRef.current != null) {
        window.cancelAnimationFrame(railScrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setRailScrollTop(0);
    if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
  }, [scope, listSortKey, activeMapBounds]);

  const handleRailScroll = useCallback((e: UIEvent<HTMLUListElement>) => {
    const top = e.currentTarget.scrollTop;
    if (railScrollRafRef.current != null) {
      window.cancelAnimationFrame(railScrollRafRef.current);
    }
    railScrollRafRef.current = window.requestAnimationFrame(() => {
      railScrollRafRef.current = null;
      setRailScrollTop(top);
    });
  }, []);

  const virtualRail = useMemo(() => {
    if (visibleSlice.length <= VIRTUAL_RAIL_THRESHOLD) {
      return {
        virtualized: false,
        items: visibleSlice,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
      };
    }
    const total = visibleSlice.length;
    const rowsInView = Math.max(1, Math.ceil(railViewportHeight / ESTIMATED_RAIL_ROW_HEIGHT));
    const maxStart = Math.max(0, total - rowsInView);
    const rawStart =
      Math.floor(railScrollTop / ESTIMATED_RAIL_ROW_HEIGHT) - VIRTUAL_RAIL_OVERSCAN;
    const startIdx = Math.max(0, Math.min(rawStart, maxStart));
    const endIdx = Math.min(
      total,
      Math.max(
        startIdx + rowsInView + VIRTUAL_RAIL_OVERSCAN * 2,
        Math.ceil((railScrollTop + railViewportHeight) / ESTIMATED_RAIL_ROW_HEIGHT) +
          VIRTUAL_RAIL_OVERSCAN,
      ),
    );
    return {
      virtualized: true,
      items: visibleSlice.slice(startIdx, endIdx),
      topSpacerPx: startIdx * ESTIMATED_RAIL_ROW_HEIGHT,
      bottomSpacerPx: Math.max(0, (total - endIdx) * ESTIMATED_RAIL_ROW_HEIGHT),
    };
  }, [visibleSlice, railScrollTop, railViewportHeight]);

  const scrollStoreIntoView = useCallback(
    (key: string, smooth = false) => {
      const rowEl = rowEls.current.get(key);
      if (rowEl) {
        rowEl.scrollIntoView({
          block: "nearest",
          behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
        });
        return;
      }
      const listEl = listScrollRef.current;
      if (!listEl) return;
      const idx = visibleSlice.findIndex((s) => s.key === key);
      if (idx >= 0) {
        const targetTop = Math.max(
          0,
          idx * ESTIMATED_RAIL_ROW_HEIGHT - Math.floor(railViewportHeight / 3),
        );
        listEl.scrollTo({ top: targetTop, behavior: "auto" });
        setRailScrollTop(targetTop);
      } else {
        listEl.scrollTo({ top: 0, behavior: "auto" });
        setRailScrollTop(0);
      }
    },
    [visibleSlice, railViewportHeight],
  );

  const listShown = useMemo(() => storeCounts(listStores), [listStores]);
  const secondaryFilterCount =
    (stateFilter !== "all" || aiStates.length > 0 ? 1 : 0) +
    (marketFilter !== "all" ? 1 : 0) +
    (retailerFilter !== "all" ? 1 : 0);

  const placedFiltered = useMemo(
    () => filtered.filter((s) => s.position !== null),
    [filtered],
  );

  const showOnMap = useCallback((key: string) => {
    setMobilePane("map");
    setSelectedKey(key);
    setFocus((f) => ({ key, n: (f?.n ?? 0) + 1 }));
  }, []);
  const selectFromMap = useCallback(
    (key: string) => {
      setSelectedKey(key);
      scrollStoreIntoView(key, false);
    },
    [scrollStoreIntoView],
  );
  const closeCard = useCallback(() => setSelectedKey(null), []);

  const stepPin = useCallback(
    (delta: -1 | 1) => {
      const nextKey = stepStorePinKey(placedFiltered, selectedKey, delta);
      if (!nextKey) return;
      setSelectedKey(nextKey);
      setFocus((f) => ({ key: nextKey, n: (f?.n ?? 0) + 1 }));
      scrollStoreIntoView(nextKey, true);
    },
    [placedFiltered, selectedKey, scrollStoreIntoView],
  );

  // `[` / `]` keyboard pin stepping across placed Account Map pins.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "[" && e.key !== "]") return;
      if (waveSheetOpen || hasOpenStoreSheet) return;
      const t = e.target as HTMLElement | null;
      if (t) {
        const tag = t.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          t.isContentEditable
        ) {
          return;
        }
      }
      if (placedFiltered.length === 0) return;
      e.preventDefault();
      stepPin(e.key === "[" ? -1 : 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasOpenStoreSheet, placedFiltered.length, stepPin, waveSheetOpen]);

  const schedule = useCallback(
    (store: Store) => {
      const params = new URLSearchParams({
        venue: store.name,
        address: store.address || store.market,
      });
      if (store.state) params.set("state", store.state);
      if (store.position) {
        params.set("lat", String(store.position.lat));
        params.set("lng", String(store.position.lng));
      }
      navigate(`/requests/create?${params.toString()}`);
    },
    [navigate],
  );
  const scheduleProspect = useCallback(
    (p: ProspectPin) => {
      const params = new URLSearchParams({
        venue: p.name,
        address: p.address,
        lat: String(p.lat),
        lng: String(p.lng),
      });
      if (p.stateCode) params.set("state", p.stateCode);
      navigate(`/requests/create?${params.toString()}`);
    },
    [navigate],
  );
  const openProfile = useCallback(
    (store: Store) => {
      openStoreSheet({
        storeKey: store.key,
        storeName: store.name,
        address: store.address,
        fallbackTitle: store.name,
      });
    },
    [openStoreSheet],
  );

  const handleRailKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLUListElement>) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (visibleSlice.length === 0) return;
        e.preventDefault();
        const curIdx = selectedKey
          ? visibleSlice.findIndex((s) => s.key === selectedKey)
          : -1;
        const nextIdx =
          e.key === "ArrowDown"
            ? curIdx < 0
              ? 0
              : Math.min(visibleSlice.length - 1, curIdx + 1)
            : curIdx < 0
              ? visibleSlice.length - 1
              : Math.max(0, curIdx - 1);
        const nextStore = visibleSlice[nextIdx];
        if (!nextStore) return;
        setSelectedKey(nextStore.key);
        if (nextStore.position) {
          setFocus((f) => ({ key: nextStore.key, n: (f?.n ?? 0) + 1 }));
        }
        listScrollRef.current?.focus({ preventScroll: true });
        const rowEl = rowEls.current.get(nextStore.key);
        if (rowEl) {
          rowEl.scrollIntoView({
            block: "nearest",
            behavior: prefersReducedMotion() ? "auto" : "smooth",
          });
        } else if (listScrollRef.current) {
          const nextTop =
            e.key === "ArrowDown"
              ? Math.max(
                  0,
                  (nextIdx + 1) * ESTIMATED_RAIL_ROW_HEIGHT - railViewportHeight,
                )
              : Math.max(0, nextIdx * ESTIMATED_RAIL_ROW_HEIGHT);
          listScrollRef.current.scrollTo({ top: nextTop, behavior: "auto" });
          setRailScrollTop(nextTop);
        }
        return;
      }
      if (e.key === "Enter" && tag !== "BUTTON" && tag !== "A") {
        const active =
          (selectedKey
            ? visibleSlice.find((s) => s.key === selectedKey) ?? pinnedSelectedStore
            : null) ?? null;
        if (!active) return;
        e.preventDefault();
        openProfile(active);
      }
    },
    [visibleSlice, selectedKey, pinnedSelectedStore, railViewportHeight, openProfile],
  );
  const toWaveStore = useCallback(
    (s: Store): WaveTargetStore => ({
      key: s.key,
      name: s.name,
      address: s.address,
      market: s.market,
      state: s.state,
      position: s.position,
    }),
    [],
  );

  // Anchor coordinate for "Unpitched doors nearby" discovery:
  // Selected store -> top Repeat store in filtered view -> first placed store.
  const prospectAnchor = useMemo(() => {
    if (selectedKey) {
      const sel = stores.find((s) => s.key === selectedKey);
      if (sel?.position) return { pos: sel.position, label: sel.name };
    }
    const topRepeat = filtered.find((s) => s.coverage === "repeat" && s.position);
    if (topRepeat?.position) return { pos: topRepeat.position, label: topRepeat.name };
    const firstPlaced = filtered.find((s) => s.position);
    if (firstPlaced?.position) {
      return { pos: firstPlaced.position, label: firstPlaced.market || firstPlaced.name };
    }
    return null;
  }, [selectedKey, stores, filtered]);

  const prospectAnchorLat = prospectAnchor?.pos.lat ?? null;
  const prospectAnchorLng = prospectAnchor?.pos.lng ?? null;

  useEffect(() => {
    if (!showProspects || prospectAnchorLat == null || prospectAnchorLng == null) {
      setProspects((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let active = true;
    setProspectsBusy(true);
    void fetchNearbyProspects({
      tenantId: tenantId || null,
      lat: prospectAnchorLat,
      lng: prospectAnchorLng,
      radiusMiles: 8,
      category: prospectCategory,
    })
      .then((rows) => {
        if (active) setProspects(rows);
      })
      .finally(() => {
        if (active) setProspectsBusy(false);
      });
    return () => {
      active = false;
    };
  }, [showProspects, prospectAnchorLat, prospectAnchorLng, prospectCategory, tenantId]);

  const handleAddProspectToRoster = useCallback(
    async (p: ProspectPin) => {
      if (!tenantId) {
        showAlert("Choose a brand first to save stores to its account list.", "warning");
        return;
      }
      setAddingProspectId(p.placeId);
      try {
        await list.upload([
          toListInput({
            name: p.name,
            address: p.address.split(",")[0] || p.address,
            city: p.city,
            state: p.stateCode,
            zip: p.zipCode,
            chain: p.name,
            lat: p.lat,
            lng: p.lng,
          }),
        ]);
        setProspects((prev) => prev.filter((item) => item.placeId !== p.placeId));
        showAlert(`Added ${p.name} to account list.`, "success");
      } catch (err) {
        showAlert(`Could not add prospect: ${(err as Error).message}`, "error");
      } finally {
        setAddingProspectId(null);
      }
    },
    [tenantId, list, showAlert],
  );

  useEffect(() => {
    if (viewOnly) return;
    let prefill = parseAiWaveParams(searchParams);
    let fromSessionStorage = false;
    if (!prefill && searchParams.has("waveStores")) {
      const rawKeys = (searchParams.get("waveStores") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const rawNames = (searchParams.get("waveNames") ?? "")
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      if (rawKeys.length > 0 || rawNames.length > 0) {
        prefill = { storeKeys: rawKeys, storeNames: rawNames };
      }
    }
    if (!prefill && typeof window !== "undefined") {
      try {
        const staged = window.sessionStorage.getItem("spark:waveStores");
        if (staged) {
          const parsed = JSON.parse(staged) as {
            storeKeys?: string[];
            storeNames?: string[];
          };
          const storeKeys = Array.isArray(parsed?.storeKeys)
            ? parsed.storeKeys.map((k) => String(k).trim()).filter(Boolean)
            : [];
          const storeNames = Array.isArray(parsed?.storeNames)
            ? parsed.storeNames.map((n) => String(n).trim()).filter(Boolean)
            : [];
          if (storeKeys.length > 0 || storeNames.length > 0) {
            prefill = { storeKeys, storeNames };
            fromSessionStorage = true;
          }
        }
      } catch {
        /* ignore malformed sessionStorage */
      }
    }
    if (!prefill || stores.length === 0) return;
    const candidates = stores.map(toWaveStore);
    const matched = matchWaveTargetStores(prefill, candidates);
    const missingKeys = prefill.storeKeys.some(
      (k) => !stores.some((s) => s.key === k),
    );
    if (missingKeys && truncation.truncated) {
      if (!loadingRest) void loadRest();
      return;
    }
    if (matched.length > 0) {
      const next = new Map<string, WaveTargetStore>();
      for (const t of matched) next.set(t.key, t);
      setSelectedWaveMap(next);
      setWaveInitialSchedule(prefill);
      setWaveSheetOpen(true);
    }
    if (fromSessionStorage && typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem("spark:waveStores");
      } catch {
        /* ignore */
      }
    }
    const stripped = stripAiWaveSearchParams(searchParams);
    if (stripped.toString() !== searchParams.toString()) {
      lastWrittenSearchRef.current = stripped.toString();
      setSearchParams(stripped, { replace: true });
    }
  }, [
    loadRest,
    loadingRest,
    searchParams,
    setSearchParams,
    stores,
    toWaveStore,
    truncation.truncated,
    viewOnly,
  ]);

  const planWaveReady = isPlanWaveAsyncReady({
    accountListStatus: list.status,
    signalsSettledForTenant,
    tenantId,
    territoryHydrated,
  });

  useEffect(() => {
    if (viewOnly) return;
    const planWave = parsePlanWaveParams(searchParams);
    if (!planWave || !planWaveReady) return;
    if (
      truncation.truncated &&
      filtered.length < planWave.count &&
      !planWaveLoadedRef.current
    ) {
      if (!loadingRest) {
        planWaveLoadedRef.current = true;
        void loadRest(ACCOUNT_MAP_PAGE_SIZE);
      }
      return;
    }
    if (loadingRest) return;
    const picked = pickRecommendedWaveDoors(
      filtered,
      scopedStoreSignals,
      planWave.count,
    );
    if (picked.length > 0) {
      const next = new Map<string, WaveTargetStore>();
      for (const s of picked) next.set(s.key, toWaveStore(s));
      setSelectedWaveMap(next);
    }
    if (planWave.activationPlanId) {
      setWavePlanId(planWave.activationPlanId);
    }
    if ((planWave.activationPlanId || planWave.openSheet) && picked.length > 0) {
      setWaveSheetOpen(true);
    }
    setPlanWaveBanner({
      selectedCount: picked.length,
      requestedCount: planWave.count,
    });
    const stripped = stripPlanWaveSearchParams(searchParams);
    lastWrittenSearchRef.current = stripped.toString();
    setSearchParams(stripped, { replace: true });
  }, [
    filtered,
    loadRest,
    loadingRest,
    planWaveReady,
    scopedStoreSignals,
    searchParams,
    setSearchParams,
    toWaveStore,
    truncation.truncated,
    viewOnly,
  ]);

  const toggleWaveStore = useCallback((target: WaveTargetStore) => {
    setActiveRoute(null);
    setSelectedWaveMap((prev) => {
      const next = new Map(prev);
      if (next.has(target.key)) next.delete(target.key);
      else next.set(target.key, target);
      return next;
    });
  }, []);
  const toggleWaveFromStoreRow = useCallback(
    (store: Store) => {
      toggleWaveStore(toWaveStore(store));
    },
    [toWaveStore, toggleWaveStore],
  );
  const selectManyWaveStores = useCallback(
    (targets: ReadonlyArray<WaveTargetStore>) => {
      setActiveRoute(null);
      setSelectedWaveMap((prev) => {
        const next = new Map(prev);
        const allPresent =
          targets.length > 0 && targets.every((t) => next.has(t.key));
        if (allPresent) {
          for (const t of targets) next.delete(t.key);
        } else {
          for (const t of targets) next.set(t.key, t);
        }
        return next;
      });
    },
    [],
  );
  const selectedWaveKeys = useMemo(
    () => new Set(selectedWaveMap.keys()),
    [selectedWaveMap],
  );
  const selectedWaveList = useMemo(
    () => Array.from(selectedWaveMap.values()),
    [selectedWaveMap],
  );
  const plottableWaveStores = useMemo(
    () => selectedWaveList.filter((s) => s.position !== null),
    [selectedWaveList],
  );
  const waveIsland = useMemo(
    () => summarizeWaveIsland(selectedWaveList),
    [selectedWaveList],
  );
  const railWaveCandidates = useMemo(
    () => sortedListStores.slice(0, WAVE_BATCH_CAP),
    [sortedListStores],
  );
  const allFilteredSelected =
    railWaveCandidates.length > 0 &&
    railWaveCandidates.every((s) => selectedWaveMap.has(s.key));
  const toggleSelectAllFiltered = useCallback(() => {
    selectManyWaveStores(railWaveCandidates.map(toWaveStore));
  }, [railWaveCandidates, selectManyWaveStores, toWaveStore]);
  const handleBookRailWave = useCallback(() => {
    if (selectedWaveList.length > 0) {
      setWaveSheetOpen(true);
      return;
    }
    if (railWaveCandidates.length === 0) return;
    const next = new Map<string, WaveTargetStore>();
    for (const s of railWaveCandidates) next.set(s.key, toWaveStore(s));
    setSelectedWaveMap(next);
    setWaveSheetOpen(true);
  }, [railWaveCandidates, selectedWaveList.length, toWaveStore]);
  const handleAddClusterToWave = useCallback(
    (clusterStores: ReadonlyArray<Store>) => {
      if (clusterStores.length === 0) return;
      setActiveRoute(null);
      let addedCount = 0;
      let capped = false;
      setSelectedWaveMap((prev) => {
        const next = new Map(prev);
        for (const s of clusterStores) {
          if (next.has(s.key)) continue;
          if (next.size >= WAVE_BATCH_CAP) {
            capped = true;
            break;
          }
          next.set(s.key, toWaveStore(s));
          addedCount += 1;
        }
        return next;
      });
      if (capped) {
        showAlert(
          addedCount > 0
            ? `Added ${addedCount} cluster ${addedCount === 1 ? "door" : "doors"} — reached the ${WAVE_BATCH_CAP}-door wave batch cap.`
            : `Wave already at the ${WAVE_BATCH_CAP}-door batch cap.`,
          "warning",
        );
      } else if (addedCount > 0) {
        showAlert(
          `Added ${addedCount} cluster ${addedCount === 1 ? "store" : "stores"} to wave.`,
          "success",
        );
      } else {
        showAlert(
          "All stores in this cluster are already selected in your wave.",
          "info",
        );
      }
    },
    [showAlert, toWaveStore],
  );

  const handlePlanBlitzRoute = useCallback(async () => {
    if (plottableWaveStores.length < 2) {
      showAlert("Select at least 2 mapped stores to optimize a driving route.", "warning");
      return;
    }
    setRoutingBusy(true);
    try {
      const route = await optimizeAccountMapRoute(
        plottableWaveStores.map((s) => ({
          key: s.key,
          name: s.name,
          lat: s.position!.lat,
          lng: s.position!.lng,
        })),
        true,
      );
      if (!route.ok) {
        showAlert(route.error || "Could not compute route.", "warning");
        return;
      }
      setActiveRoute(route);
      // Reorder selectedWaveMap into the optimized stop sequence!
      setSelectedWaveMap((prev) => {
        const reordered = new Map<string, WaveTargetStore>();
        for (const k of route.orderedKeys) {
          const item = prev.get(k);
          if (item) reordered.set(k, item);
        }
        for (const [k, v] of prev.entries()) {
          if (!reordered.has(k)) reordered.set(k, v);
        }
        return reordered;
      });
    } catch (err) {
      showAlert(`Route planning failed: ${(err as Error).message}`, "error");
    } finally {
      setRoutingBusy(false);
    }
  }, [plottableWaveStores, showAlert]);

  const handleAskAiSearch = useCallback(
    async (rawQuery?: string) => {
      const q = (rawQuery ?? search).trim();
      if (!q) return;
      setAiParsing(true);
      try {
        const parsed = await parseAccountMapNaturalQuery(q, tenantId || null);
        setCoverage(
          parsed.coverage === "never_visited" ||
            parsed.coverage === "sampled" ||
            parsed.coverage === "repeat" ||
            parsed.coverage === "planned"
            ? parsed.coverage
            : "all",
        );
        if (parsed.states.length === 1) {
          setStateFilter(parsed.states[0]);
          setAiStates([]);
        } else if (parsed.states.length > 1) {
          setStateFilter("all");
          setAiStates([...parsed.states]);
        } else {
          setStateFilter("all");
          setAiStates([]);
        }
        if (parsed.overdueDays && parsed.overdueDays > 0) {
          setOverdueDaysWindow(parsed.overdueDays);
          setOverdueOnly(true);
        } else {
          setOverdueDaysWindow(60);
          setOverdueOnly(false);
        }
        setWithSignalsOnly(Boolean(parsed.signalsOnly));
        setMarketFilter("all");
        setRetailerFilter("all");
        setSearch(parsed.searchText);
        setAiBanner(parsed.explanation);
      } catch {
        // Keep standard instant text filter active if AI endpoint is unreachable.
      } finally {
        setAiParsing(false);
      }
    },
    [search, tenantId],
  );

  const handleWaveCreated = useCallback(
    ({ retainStoreKeys }: { createdCount: number; retainStoreKeys: string[] }) => {
      setActiveRoute(null);
      setSelectedWaveMap((prev) => {
        if (retainStoreKeys.length === 0) return new Map();
        const keep = new Set(retainStoreKeys);
        const next = new Map<string, WaveTargetStore>();
        for (const [k, v] of prev.entries()) {
          if (keep.has(k)) next.set(k, v);
        }
        return next;
      });
      setExtraPins([]);
      setScanned(pageSize);
      autoFilled.current = null;
      bumpWaveRefreshKey();
    },
    [pageSize, bumpWaveRefreshKey],
  );
  const onlyRetailer = useCallback((name: string) => {
    setRetailerFilter(spellingKey(name));
    setSelectedKey(null);
  }, []);

  const clearFilters = () => {
    setCoverage("all");
    setChannelFilter("all");
    setOverdueOnly(false);
    setOverdueDaysWindow(60);
    setWithSignalsOnly(false);
    setStateFilter("all");
    setAiStates([]);
    setAiBanner(null);
    setMarketFilter("all");
    setRetailerFilter("all");
    setSearch("");
    setActiveMapBounds(null);
    setMapMoved(false);
    const params = writeAccountMapSearchParams(searchParams, {
      q: "",
      coverage: "all",
      state: "all",
      states: [],
      retailer: "all",
      market: "all",
      overdue: false,
      overdueDays: 60,
      signals: false,
    });
    lastWrittenSearchRef.current = params.toString();
    setSearchParams(params, { replace: true });
  };

  const roster = data?.accountMapCoverage;
  const chips: Array<{ key: CoverageFilter; label: string; n: number }> = [
    { key: "all", label: "All stores", n: counts.all },
    { key: "never_visited", label: "Never visited", n: counts.neverVisited },
    { key: "sampled", label: "Sampled", n: counts.sampled },
    { key: "repeat", label: "Repeat", n: counts.repeat },
    { key: "planned", label: "Visit planned", n: counts.planned },
  ];

  const emptyList =
    scopedStores.length === 0
      ? territoryScope.active
        ? "No stores match your pinned territory."
        : "No stores yet: nothing with a map position, and no account list uploaded."
      : "No stores match these filters.";
  const offMap = shown.all - shown.onMap;

  const [buyerPackOpen, setBuyerPackOpen] = useState(false);
  const [buyerPackMounted, setBuyerPackMounted] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const mobileMoreRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(mobileMoreOpen, () => setMobileMoreOpen(false), mobileMoreRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  useEffect(() => {
    if (buyerPackOpen) setBuyerPackMounted(true);
  }, [buyerPackOpen]);
  const { tenantMeta, tenantSlug } = useAuthStore();
  const mapBrandName =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || "Brand";
  const selectedRetailerLabel = useMemo(
    () =>
      retailerFilter !== "all"
        ? (retailers.find((r) => r.key === retailerFilter)?.name ?? "")
        : "",
    [retailerFilter, retailers],
  );
  const buyerPackInitialRetailer = useMemo(() => {
    if (!selectedRetailerLabel) return "";
    return buyerPackRetailers.some(
      (r) => r.key === retailerFilter || r.name === selectedRetailerLabel,
    )
      ? selectedRetailerLabel
      : "";
  }, [selectedRetailerLabel, buyerPackRetailers, retailerFilter]);
  const selectedMarketLabel = useMemo(() => {
    if (marketFilter !== "all") {
      return markets.find((m) => m.key === marketFilter)?.name ?? "";
    }
    if (stateFilter !== "all") return stateFilter;
    return "";
  }, [marketFilter, markets, stateFilter]);

  return (
    <div
      className={`space-y-5 w-full max-w-[1600px] spark-fade-in spark-scale ${
        selectedWaveList.length > 0 ? "pb-24" : ""
      }`.trim()}
    >
      {!isClient ? (
        <SparkHubTabs
          tabs={requestsHubTabsFor(
            isTorchTenant(tenantSlug, tenantMeta?.requestUrlName),
          )}
          ariaLabel="Requests sections"
        />
      ) : null}
      <SparkPageHeader
        title="Account map"
        support="One pin per store. Coverage counts filed recaps only: sampled is one visit, repeat is two or more."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <CanEdit>
            <div className="hidden sm:flex items-center gap-2">
              {stores.length > 0 ? <AccountUploader list={list} quiet /> : null}
            </div>
            </CanEdit>
            <CanEdit>
            <SparkPrimaryButton
              onPointerEnter={() => {
                void loadBuyerProofPackSheet().catch(() => {});
              }}
              onFocus={() => {
                void loadBuyerProofPackSheet().catch(() => {});
              }}
              onClick={() => setBuyerPackOpen(true)}
              disabled={!tenantId}
              title="Build a buyer pack for one chain: a share link and a PDF"
            >
              {buyerPackInitialRetailer
                ? `Build buyer pack · ${buyerPackInitialRetailer}`
                : "Build buyer pack"}
            </SparkPrimaryButton>
            </CanEdit>
            {stores.length > 0 || listStores.length > 0 ? (
              <div ref={mobileMoreRef} className="relative sm:hidden">
                <button
                  type="button"
                  data-testid="account-map-mobile-more-btn"
                  aria-label="More map actions"
                  aria-haspopup="menu"
                  aria-expanded={mobileMoreOpen}
                  onClick={() => setMobileMoreOpen((v) => !v)}
                  className="spark-btn-ghost !px-2.5 !py-2 inline-flex items-center justify-center cursor-pointer"
                >
                  <MoreHorizontal size={16} strokeWidth={1.9} aria-hidden="true" />
                </button>
                {mobileMoreOpen ? (
                  <div
                    role="menu"
                    data-testid="account-map-mobile-more-menu"
                    className="spark-popover absolute right-0 mt-1.5 w-56 rounded-xl p-2 z-30 space-y-1.5"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                      boxShadow: "var(--spark-elev-2)",
                    }}
                  >
                    {stores.length > 0 && !viewOnly ? (
                      <div
                        className="px-2 py-1.5 rounded-lg"
                        style={{ background: "var(--spark-surface-2)" }}
                      >
                        <AccountUploader list={list} quiet />
                      </div>
                    ) : null}
                    {listStores.length > 0 ? (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            const filterLabel = [
                              selectedRetailerLabel,
                              selectedMarketLabel,
                              activeMapBounds ? "Map Area" : "",
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            const brief = formatAccountMapCoverageBrief({
                              brandName: mapBrandName,
                              filterLabel: filterLabel || undefined,
                              stores: sortedListStores,
                              overdueKeys: overdue45Keys,
                              signalKeys: signalStoreKeys,
                              signals: scopedStoreSignals,
                            });
                            setMobileMoreOpen(false);
                            void navigator.clipboard
                              ?.writeText(brief)
                              .then(() => {
                                showAlert("Territory coverage brief copied.", "success");
                              })
                              .catch(() => {
                                showAlert("Could not copy brief to clipboard.", "warning");
                              });
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                          style={{ color: "var(--spark-text)" }}
                        >
                          <Copy size={13} aria-hidden="true" />
                          <span>Copy coverage brief</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMobileMoreOpen(false);
                            downloadAccountMapCsv(sortedListStores, scopedStoreSignals);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                          style={{ color: "var(--spark-text)" }}
                        >
                          <Download size={13} aria-hidden="true" />
                          <span>Export CSV ({sortedListStores.length.toLocaleString("en-US")})</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        }
      />

      {territoryScope.active ? (
        <div>
          <TerritoryScopeBadge
            scope={territoryScope}
            onResetToNational={() => setTerritoryMode("national")}
          />
        </div>
      ) : null}

      {truncation.truncated && truncation.label ? (
        <div role="status" className="spark-card px-4 py-3 flex flex-wrap items-center gap-3">
          <p className="text-sm" style={{ color: "var(--spark-text)" }}>
            <span className="font-semibold">{truncation.label}</span> request rows, so
            some stores and counts are missing.
          </p>
          <button
            type="button"
            disabled={loadingRest}
            onClick={() => void loadRest()}
            className="spark-btn-ghost"
          >
            {loadingRest ? "Loading" : "Load the rest"}
          </button>
        </div>
      ) : null}

      <SparkFilterBar
        label="Stores"
        search={
          <div className="w-full sm:w-auto inline-flex items-center gap-1.5">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && search.trim().split(/\s+/).length >= 2) {
                  e.preventDefault();
                  void handleAskAiSearch(search);
                }
              }}
              placeholder="Search store, city, or ask AI…"
              aria-label="Search stores by name, city, address, or natural language"
              className="spark-filter-search w-full sm:w-auto sm:min-w-[230px] sm:max-w-[320px]"
            />
            {search.trim().length >= 3 ? (
              <button
                type="button"
                disabled={aiParsing}
                onClick={() => void handleAskAiSearch(search)}
                title="Interpret search with smart filters (states, coverage, overdue, OOS leads)"
                className="chip chip-muted inline-flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              >
                {aiParsing ? "Filtering…" : "Smart filter"}
              </button>
            ) : null}
          </div>
        }
        trailing={
          <div className="inline-flex items-center gap-2 shrink-0">
            <div ref={filtersPopoverRef} className="relative">
              <button
                type="button"
                aria-label="More map filters"
                aria-haspopup="dialog"
                aria-expanded={filtersPopoverOpen}
                onPointerEnter={() => {
                  void loadAccountMapFiltersPopover().catch(() => {});
                }}
                onFocus={() => {
                  void loadAccountMapFiltersPopover().catch(() => {});
                }}
                onClick={() => setFiltersPopoverOpen((open) => !open)}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={
                  secondaryFilterCount > 0
                    ? {
                        color: "var(--spark-text)",
                        borderColor: "var(--spark-text)",
                      }
                    : undefined
                }
              >
                <SlidersHorizontal size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>Filters</span>
                {secondaryFilterCount > 0 ? (
                  <span
                    className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-xs font-bold tab-num"
                    style={{
                      background: "var(--spark-text)",
                      color: "var(--spark-surface)",
                    }}
                  >
                    {secondaryFilterCount}
                  </span>
                ) : null}
              </button>

              {filtersPopoverOpen ? (
                <Suspense fallback={null}>
                  <AccountMapFiltersPopover
                    filtering={filtering}
                    hasActiveMapBounds={Boolean(activeMapBounds)}
                    overdueCount={overdueDoorCount}
                    overdueOnly={overdueOnly}
                    overdueDaysWindow={overdueDaysWindow}
                    signalCount={signalStoreCount}
                    signalsOnly={withSignalsOnly}
                    oosReorderCount={oosReorderCount}
                    stateFilter={stateFilter}
                    states={states}
                    marketFilter={marketFilter}
                    markets={markets}
                    retailerFilter={retailerFilter}
                    retailers={retailers}
                    mapViewSnapshot={mapViewSnapshot}
                    roster={roster}
                    onClearFilters={clearFilters}
                    onToggleOverdue={() => {
                      const turningOn = !overdueOnly;
                      setOverdueDaysWindow(60);
                      setOverdueOnly((v) => !v);
                      if (
                        turningOn &&
                        (coverage === "never_visited" || coverage === "planned")
                      ) {
                        setCoverageFilter("all");
                      }
                    }}
                    onToggleSignals={() => {
                      const turningOn = !withSignalsOnly;
                      setWithSignalsOnly((v) => !v);
                      if (turningOn && coverage === "never_visited") {
                        setCoverageFilter("all");
                      }
                    }}
                    onStateChange={(next) => {
                      setStateFilter(next);
                      setAiStates([]);
                      setMarketFilter("all");
                    }}
                    onMarketChange={setMarketFilter}
                    onRetailerChange={setRetailerFilter}
                    onApplySnapshot={applyMapViewSnapshot}
                    buildShareUrl={buildMapShareUrl}
                    onClose={() => setFiltersPopoverOpen(false)}
                  />
                </Suspense>
              ) : null}
            </div>
          </div>
        }
      >
        {chips.map((c) => {
          const on =
            coverage === c.key &&
            (c.key !== "all" || (!overdueOnly && !withSignalsOnly));
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                setOverdueOnly(false);
                if (c.key === "all") setWithSignalsOnly(false);
                setCoverageFilter(c.key);
              }}
              aria-pressed={on}
              className="chip chip-muted tab-num cursor-pointer"
              style={
                on
                  ? {
                      color: "var(--spark-text)",
                      borderColor: "var(--spark-text)",
                      background: "var(--spark-selected-bg)",
                    }
                  : undefined
              }
            >
              {c.label} · {c.n.toLocaleString("en-US")}
            </button>
          );
        })}
        <button
          type="button"
          data-testid="account-map-chip-overdue"
          onClick={() => {
            const turningOn = !overdueOnly;
            setOverdueDaysWindow(60);
            setOverdueOnly((prev) => !prev);
            if (
              turningOn &&
              (coverage === "never_visited" || coverage === "planned")
            ) {
              setCoverageFilter("all");
            }
          }}
          aria-pressed={overdueOnly}
          title="Stores whose last filed demo was more than 60 days ago with no upcoming visit planned"
          className="chip chip-muted tab-num cursor-pointer"
          style={
            overdueOnly
              ? {
                  color: "var(--spark-warn-ink)",
                  borderColor: "var(--spark-warn-border)",
                  background: "var(--spark-warn-bg)",
                }
              : undefined
          }
        >
          Overdue · {overdueDoorCount.toLocaleString("en-US")}
        </button>
        {signalStoreKeys.size > 0 || withSignalsOnly ? (
          <button
            type="button"
            data-testid="account-map-chip-signals"
            onClick={() => {
              const turningOn = !withSignalsOnly;
              setWithSignalsOnly((prev) => !prev);
              if (turningOn && coverage === "never_visited") {
                setCoverageFilter("all");
              }
            }}
            aria-pressed={withSignalsOnly}
            aria-label={`Filter to ${signalStoreCount.toLocaleString("en-US")} stores with field signals out of ${scopedStores.length.toLocaleString("en-US")} stores in view (${scopedStoreSignals.length.toLocaleString("en-US")} signal alerts)`}
            title={`${signalStoreCount.toLocaleString("en-US")} of ${scopedStores.length.toLocaleString("en-US")} stores have active field signals (${scopedStoreSignals.length.toLocaleString("en-US")} total alerts: out-of-stock, reorder leads, or competitor promos)`}
            className="chip chip-muted tab-num cursor-pointer"
            style={
              withSignalsOnly
                ? {
                    color: "var(--spark-flag-ink)",
                    borderColor: "rgba(239, 90, 42, 0.36)",
                    background: "rgba(239, 90, 42, 0.12)",
                  }
                : undefined
            }
          >
            Field signals · {signalStoreCount.toLocaleString("en-US")} stores
          </button>
        ) : null}
        {hasMultiChannelPins ? (
          <div
            data-testid="account-map-channel-filter"
            role="group"
            aria-label="Filter locations by channel"
            className="pill-group shrink-0"
          >
            {(
              [
                { key: "all", label: "All locations" },
                { key: "retail", label: "Store doors" },
                { key: "onprem", label: "On-Premise" },
                { key: "event", label: "Event venues" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={channelFilter === opt.key}
                onClick={() => setChannelFilter(opt.key)}
                className={`pill-btn !py-1 !px-2.5 !text-xs whitespace-nowrap cursor-pointer ${
                  channelFilter === opt.key ? "on" : ""
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}
      </SparkFilterBar>

      {planWaveBanner ? (
        <div
          role="status"
          data-testid="plan-wave-banner"
          className="spark-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
              {planWaveBanner.selectedCount > 0
                ? `Pre-loaded ${planWaveBanner.selectedCount} recommended door${
                    planWaveBanner.selectedCount === 1 ? "" : "s"
                  } toward your ${planWaveBanner.requestedCount} remaining demo${
                    planWaveBanner.requestedCount === 1 ? "" : "s"
                  }.`
                : "No unscheduled doors with street addresses matched in this view."}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {selectedWaveList.length > 0 ? (
              <CanEdit>
              <button
                type="button"
                onPointerEnter={() => {
                  void loadWaveScheduleSheet().catch(() => {});
                }}
                onFocus={() => {
                  void loadWaveScheduleSheet().catch(() => {});
                }}
                onClick={() => setWaveSheetOpen(true)}
                className="px-3 py-1 rounded-full font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                Launch Wave Schedule →
              </button>
              </CanEdit>
            ) : null}
            <button
              type="button"
              onClick={() => setPlanWaveBanner(null)}
              className="inline-flex items-center gap-1 underline cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                background: "none",
                border: 0,
              }}
            >
              <X size={12} />
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {aiBanner ? (
        <div
          role="status"
          className="spark-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
              Filtered view: {aiBanner}
            </span>
            <span style={{ color: "var(--spark-text-meta)" }}>
              ({storesWord(filtered.length)} matched)
            </span>
          </div>
          <div className="flex items-center gap-2">
            {filtered.length > 0 && filtered.length <= 100 ? (
              <CanEdit>
              <button
                type="button"
                onClick={() => selectManyWaveStores(filtered.map(toWaveStore))}
                className="spark-btn-ghost text-xs !px-2.5 !py-1"
              >
                Select {filtered.length} for wave
              </button>
              </CanEdit>
            ) : null}
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 underline cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                background: "none",
                border: 0,
              }}
            >
              <X size={12} />
              Reset
            </button>
          </div>
        </div>
      ) : null}

      {activeRoute?.ok ? (
        <Suspense fallback={null}>
          <AccountMapBlitzRoutePanel
            activeRoute={activeRoute}
            stores={stores}
            onShowOnMap={showOnMap}
            onDismiss={() => setActiveRoute(null)}
          />
        </Suspense>
      ) : null}

      {/* Mobile Map / List segmented switch (< lg) */}
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <div
          className="pill-group"
          role="tablist"
          aria-label="Mobile map or store list view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "map"}
            onClick={() => setMobilePane("map")}
            className={`pill-btn inline-flex items-center gap-1.5 tab-num ${
              mobilePane === "map" ? "on" : ""
            }`}
          >
            <MapIcon size={13} strokeWidth={1.9} />
            Map · {placedFiltered.length.toLocaleString("en-US")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "list"}
            onClick={() => setMobilePane("list")}
            className={`pill-btn inline-flex items-center gap-1.5 tab-num ${
              mobilePane === "list" ? "on" : ""
            }`}
          >
            <ListIcon size={13} strokeWidth={1.9} />
            List · {listShown.all.toLocaleString("en-US")}
          </button>
        </div>
        {placedFiltered.length > 1 ? (
          <span
            className="hidden sm:inline text-xs"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Tip: press <kbd className="mono">[</kbd> <kbd className="mono">]</kbd> to step pins
          </span>
        ) : null}
      </div>

      <div className="grid gap-5 grid-cols-1 lg:grid-cols-[1fr_380px]">
        <div
          className={`spark-card overflow-hidden order-1 flex-col h-[62dvh] min-h-[420px] max-h-[580px] lg:h-[640px] lg:max-h-none ${
            mobilePane === "map" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="relative flex-1 min-h-0">
            {prospectAnchor || mapMoved || activeMapBounds ? (
              <div
                data-map-overlay="true"
                data-testid="map-stage-overlay-pills"
                className="absolute top-14 left-3 right-3 sm:top-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-10 flex flex-wrap items-center justify-start sm:justify-center gap-1.5 sm:max-w-[calc(100%-16rem)] lg:max-w-[calc(100%-10rem)] pointer-events-none"
              >
                {prospectAnchor ? (
                  <div
                    className="pointer-events-auto flex items-center gap-1.5 px-2 py-1 rounded-full"
                    style={{
                      background: "var(--spark-surface)",
                      border: showProspects
                        ? "1.5px solid var(--spark-lime)"
                        : "1px solid var(--spark-border)",
                      boxShadow: "var(--spark-elev-2, 0 8px 24px rgba(0,0,0,0.16))",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowProspects((v) => !v)}
                      aria-pressed={showProspects}
                      title={`Find nearby unpitched stores within 8 miles of ${prospectAnchor.label}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition tab-num"
                      style={{
                        background: showProspects ? "var(--spark-lime)" : "transparent",
                        color: showProspects
                          ? "var(--spark-on-accent)"
                          : "var(--spark-text)",
                        border: "none",
                      }}
                    >
                      <Compass size={13} strokeWidth={1.9} aria-hidden="true" />
                      {prospectsBusy
                        ? "Scanning nearby…"
                        : showProspects
                          ? `Unpitched nearby · ${prospects.length}`
                          : "Discover unpitched doors"}
                    </button>
                    {showProspects ? (
                      <select
                        value={prospectCategory}
                        onChange={(e) => setProspectCategory(e.target.value)}
                        aria-label="Unpitched store category"
                        className="spark-input spark-focus-ring text-xs font-medium py-1 pl-2.5 pr-6 rounded-full cursor-pointer"
                        style={{ minHeight: 28 }}
                      >
                        <option value="all">All retail</option>
                        <option value="liquor">Liquor stores</option>
                        <option value="grocery">Grocery &amp; supermarket</option>
                        <option value="convenience">C-stores</option>
                        <option value="bar">Bars &amp; on-premise</option>
                      </select>
                    ) : null}
                  </div>
                ) : null}

                {mapMoved || activeMapBounds ? (
                  <div
                    data-testid="map-area-filter-pill"
                    className="pointer-events-auto inline-flex items-center gap-1 px-1.5 py-1 rounded-full"
                    style={{
                      background: "var(--spark-surface)",
                      border: activeMapBounds
                        ? "1.5px solid var(--spark-text)"
                        : "1px solid var(--spark-border)",
                      boxShadow: "var(--spark-elev-2, 0 8px 24px rgba(0,0,0,0.18))",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (activeMapBounds && !mapMoved) {
                          clearMapAreaFilter();
                        } else {
                          applyMapAreaFilter();
                        }
                      }}
                      aria-pressed={Boolean(activeMapBounds)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition"
                      style={{
                        background: activeMapBounds && !mapMoved ? "var(--spark-text)" : "transparent",
                        color: activeMapBounds && !mapMoved ? "var(--spark-surface)" : "var(--spark-text)",
                        border: "none",
                      }}
                    >
                      <MapPin size={12} strokeWidth={2} aria-hidden="true" />
                      <span>
                        {activeMapBounds
                          ? mapMoved
                            ? "Search this area"
                            : `Map area · ${listShown.all.toLocaleString("en-US")}`
                          : "Filter to map area"}
                      </span>
                    </button>
                    {activeMapBounds ? (
                      <button
                        type="button"
                        onClick={clearMapAreaFilter}
                        aria-label="Clear map area filter"
                        title="Show all filtered stores"
                        className="inline-flex items-center justify-center w-6 h-6 rounded-full cursor-pointer transition hover:opacity-80"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-secondary)",
                          border: "none",
                        }}
                      >
                        <X size={12} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            {mapsReady ? (
              <Suspense fallback={<div className="h-full w-full" aria-hidden="true" />}>
                <AccountMapView
                  apiKey={apiKey}
                  tenantId={tenantId || null}
                  stores={filtered}
                  fitKey={fitKey}
                  scope={scope}
                  selectedKey={selectedKey}
                  hoveredKey={hoveredKey}
                  focus={focus}
                  onSelect={selectFromMap}
                  onHoverPin={setHoveredKey}
                  onStepPin={stepPin}
                  onCloseCard={closeCard}
                  onOpenProfile={openProfile}
                  onSchedule={viewOnly ? undefined : schedule}
                  onOnlyRetailer={onlyRetailer}
                  activeRoute={activeRoute}
                  prospects={showProspects ? prospects : EMPTY_PROSPECTS}
                  onAddProspectToRoster={
                    viewOnly ? undefined : handleAddProspectToRoster
                  }
                  onScheduleProspect={viewOnly ? undefined : scheduleProspect}
                  addingProspectId={addingProspectId}
                  pinColorMode={pinColorMode}
                  signalKeys={signalStoreKeys}
                  overdueKeys={overdueStoreKeys}
                  onUserViewportChange={handleUserViewportChange}
                  onResetViewport={clearMapAreaFilter}
                  onAddClusterToWave={handleAddClusterToWave}
                />
              </Suspense>
            ) : null}
          </div>
          <div
            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
            style={{ borderTop: "1px solid var(--spark-border)" }}
          >
            <CoverageLegend
              showingProspects={showProspects}
              pinColorMode={pinColorMode}
            />
            <div className="flex items-center gap-2 flex-wrap">
              <div className="pill-group" role="group" aria-label="Pin color mode">
                <button
                  type="button"
                  onClick={() => setPinColorMode("status")}
                  className={`pill-btn !py-0.5 !px-2 !text-xs ${
                    pinColorMode === "status" ? "on" : ""
                  }`}
                >
                  Coverage pins
                </button>
                <button
                  type="button"
                  onClick={() => setPinColorMode("health")}
                  className={`pill-btn !py-0.5 !px-2 !text-xs ${
                    pinColorMode === "health" ? "on" : ""
                  }`}
                >
                  Health pins
                </button>
              </div>
              {offMap > 0 ? (
                <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                  {storesWord(offMap)} in the list {offMap === 1 ? "has" : "have"} no
                  map position.
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div
          className={`spark-card overflow-hidden flex-col order-2 min-h-[280px] max-h-[68dvh] lg:max-h-[640px] ${
            mobilePane === "list" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div
            className="px-3.5 py-2.5 space-y-2"
            style={{ borderBottom: "1px solid var(--spark-border)" }}
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-bold text-sm whitespace-nowrap shrink-0 m-0">
                  Stores
                  <span
                    className="text-xs font-normal ml-1.5 tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {filtering || activeMapBounds
                      ? `${listShown.all.toLocaleString("en-US")}/${counts.all.toLocaleString("en-US")}`
                      : counts.all.toLocaleString("en-US")}
                  </span>
                </h3>
                {activeMapBounds ? (
                  <button
                    type="button"
                    onClick={clearMapAreaFilter}
                    title="Clear map area filter"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer shrink-0"
                    style={{
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <span>Area</span>
                    <X size={10} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {listStores.length > 1 ? (
                  <select
                    data-testid="account-map-rail-sort-pills"
                    value={listSortKey}
                    onChange={(e) =>
                      setListSortKey(e.target.value as AccountMapListSortKey)
                    }
                    aria-label="Sort store list"
                    className="spark-input spark-focus-ring rounded-[7px] text-xs font-medium px-2 py-0.5 cursor-pointer"
                    style={{ minHeight: 26, maxWidth: 102 }}
                  >
                    <option value="default">Sort: Default</option>
                    <option value="most_overdue">Overdue first</option>
                    <option value="attention">Attention</option>
                    <option value="recent_demo">Recent demo</option>
                    <option value="name_asc">Name A–Z</option>
                  </select>
                ) : null}
                {listStores.length > 0 ? (
                  <div
                    className="inline-flex items-center gap-0.5 rounded-[7px] p-0.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <button
                      type="button"
                      data-testid="account-map-copy-brief-btn"
                      onClick={() => {
                        const filterLabel = [
                          selectedRetailerLabel,
                          selectedMarketLabel,
                          activeMapBounds ? "Map Area" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        const brief = formatAccountMapCoverageBrief({
                          brandName: mapBrandName,
                          filterLabel: filterLabel || undefined,
                          stores: sortedListStores,
                          overdueKeys: overdue45Keys,
                          signalKeys: signalStoreKeys,
                          signals: scopedStoreSignals,
                        });
                        void navigator.clipboard
                          ?.writeText(brief)
                          .then(() => {
                            showAlert("Territory coverage brief copied.", "success");
                          })
                          .catch(() => {
                            showAlert("Could not copy brief to clipboard.", "warning");
                          });
                      }}
                      title="Copy territory coverage and priority rebook brief"
                      className="px-1.5 py-0.5 rounded-[5px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-[var(--spark-surface)]"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      <Copy size={11} aria-hidden="true" />
                      <span>Brief</span>
                    </button>
                    {Boolean(
                      buyerPackInitialRetailer ||
                        selectedMarketLabel ||
                        activeMapBounds,
                    ) &&
                    channelFilter !== "event" &&
                    tenantId ? (
                      <CanEdit>
                      <button
                        type="button"
                        data-testid="account-map-rail-buyer-deck-btn"
                        onPointerEnter={() => {
                          void loadBuyerProofPackSheet().catch(() => {});
                        }}
                        onFocus={() => {
                          void loadBuyerProofPackSheet().catch(() => {});
                        }}
                        onClick={() => setBuyerPackOpen(true)}
                        title="Build a buyer pack scoped to this filtered banner or territory"
                        className="px-1.5 py-0.5 rounded-[5px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-[var(--spark-surface)]"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <FileText size={11} aria-hidden="true" />
                        <span>Buyer pack</span>
                      </button>
                      </CanEdit>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        downloadAccountMapCsv(sortedListStores, scopedStoreSignals)
                      }
                      title={`Export ${sortedListStores.length.toLocaleString("en-US")} filtered stores as CSV`}
                      className="px-1.5 py-0.5 rounded-[5px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-[var(--spark-surface)]"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      <Download size={11} aria-hidden="true" />
                      <span>CSV</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {coverageSummary.totalStores > 0 ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs tab-num">
                  <span className="truncate" style={{ color: "var(--spark-text-meta)" }}>
                    {listShown.neverVisited.toLocaleString("en-US")} never visited ·{" "}
                    {listShown.sampled.toLocaleString("en-US")} sampled ·{" "}
                    {listShown.repeat.toLocaleString("en-US")} repeat
                  </span>
                  <span
                    className="font-semibold shrink-0"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {coverageSummary.visitedPct}%
                  </span>
                </div>
                <TideProgress
                  percent={coverageSummary.visitedPct}
                  height={5}
                  barColor="var(--spark-ok-ink, var(--spark-lime))"
                  ariaLabel={`Account list coverage: ${coverageSummary.headline}`}
                />
              </div>
            ) : null}

            {listStores.length > 0 ? (
              <CanEdit>
              <div
                data-testid="account-map-rail-wave-bar"
                className="pt-1.5 space-y-1.5"
                style={{
                  borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="account-map-select-filtered-btn"
                    onClick={toggleSelectAllFiltered}
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer whitespace-nowrap tab-num"
                  >
                    {allFilteredSelected
                      ? `Deselect filtered (${railWaveCandidates.length})`
                      : `Select filtered (${railWaveCandidates.length})`}
                  </button>
                  <button
                    type="button"
                    data-testid="account-map-rail-book-wave-btn"
                    onPointerEnter={() => {
                      void loadWaveScheduleSheet().catch(() => {});
                    }}
                    onFocus={() => {
                      void loadWaveScheduleSheet().catch(() => {});
                    }}
                    onClick={handleBookRailWave}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap tab-num transition hover:opacity-90"
                    style={{
                      background: "var(--spark-text)",
                      color: "var(--spark-surface)",
                      border: "none",
                    }}
                  >
                    Book wave (
                    {selectedWaveList.length > 0
                      ? selectedWaveList.length.toLocaleString("en-US")
                      : railWaveCandidates.length.toLocaleString("en-US")}
                    ) →
                  </button>
                </div>
                {filtered.length > WAVE_BATCH_CAP ? (
                  <p
                    data-testid="account-map-wave-cap-notice"
                    className="text-xs m-0 leading-snug tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {listStores.length > WAVE_BATCH_CAP
                      ? `${WAVE_BATCH_CAP}-door wave batch cap: actions select the first ${WAVE_BATCH_CAP} of ${listStores.length.toLocaleString("en-US")} shown doors. Narrow filters to target specific doors.`
                      : `Showing ${listStores.length.toLocaleString("en-US")} of ${filtered.length.toLocaleString("en-US")} filtered doors in this area (within ${WAVE_BATCH_CAP}-door wave batch cap).`}
                  </p>
                ) : null}
              </div>
              </CanEdit>
            ) : null}
          </div>
          {listStores.length === 0 ? (
            <div className="p-6 text-center space-y-2.5">
              <SparkIllustration kind="map" size="sm" className="mx-auto mb-1" />
              <p className="text-sm m-0" style={{ color: "var(--spark-text-meta)" }}>
                {activeMapBounds
                  ? "No stores in this map area. Pan/zoom out or clear the map area filter."
                  : emptyList}
              </p>
              {activeMapBounds ? (
                <button
                  type="button"
                  onClick={clearMapAreaFilter}
                  className="spark-btn-ghost text-xs cursor-pointer"
                >
                  Clear map area filter
                </button>
              ) : !filtering ? (
                <div className="mt-3">
                  <CanEdit>
                  <AccountUploader list={list} quiet />
                  </CanEdit>
                </div>
              ) : null}
            </div>
          ) : (
            <ul
              ref={listScrollRef}
              tabIndex={0}
              aria-label="Store list — use Up and Down arrow keys to step stores and Enter to open store profile"
              onScroll={virtualRail.virtualized ? handleRailScroll : undefined}
              onKeyDown={handleRailKeyDown}
              className="overflow-y-auto flex-1 spark-scroll-thin focus-visible:outline-2 focus-visible:-outline-offset-2"
              style={{ outlineColor: "var(--spark-text)" }}
            >
              {pinnedSelectedStore ? (
                (() => {
                  const daysSinceLastVisit =
                    daysSinceLastVisitByKey.get(pinnedSelectedStore.key) ?? null;
                  return (
                    <StoreRow
                      key={`pinned-${pinnedSelectedStore.key}`}
                      store={pinnedSelectedStore}
                      selected
                      hovered={pinnedSelectedStore.key === hoveredKey}
                      checkedForWave={selectedWaveKeys.has(pinnedSelectedStore.key)}
                      hasFieldSignal={signalStoreKeys.has(pinnedSelectedStore.key)}
                      overdueDays={
                        !pinnedSelectedStore.planned &&
                        daysSinceLastVisit != null &&
                        daysSinceLastVisit > 60
                          ? daysSinceLastVisit
                          : null
                      }
                      onHoverChange={setHoveredKey}
                      onToggleWave={viewOnly ? undefined : toggleWaveFromStoreRow}
                      onShowOnMap={showOnMap}
                      onSchedule={viewOnly ? undefined : schedule}
                      onOpenProfile={openProfile}
                      onRegisterRow={registerRowEl}
                    />
                  );
                })()
              ) : null}
              {virtualRail.topSpacerPx > 0 ? (
                <li
                  aria-hidden="true"
                  style={{
                    height: virtualRail.topSpacerPx,
                    listStyle: "none",
                    pointerEvents: "none",
                  }}
                />
              ) : null}
              {virtualRail.items.map((s) => {
                const daysSinceLastVisit = daysSinceLastVisitByKey.get(s.key) ?? null;
                return (
                  <StoreRow
                    key={s.key}
                    store={s}
                    selected={s.key === selectedKey}
                    hovered={s.key === hoveredKey}
                    checkedForWave={selectedWaveKeys.has(s.key)}
                    hasFieldSignal={signalStoreKeys.has(s.key)}
                    overdueDays={
                      !s.planned &&
                      daysSinceLastVisit != null &&
                      daysSinceLastVisit > 60
                        ? daysSinceLastVisit
                        : null
                    }
                    onHoverChange={setHoveredKey}
                    onToggleWave={viewOnly ? undefined : toggleWaveFromStoreRow}
                    onShowOnMap={showOnMap}
                    onSchedule={viewOnly ? undefined : schedule}
                    onOpenProfile={openProfile}
                    onRegisterRow={registerRowEl}
                  />
                );
              })}
              {virtualRail.bottomSpacerPx > 0 ? (
                <li
                  aria-hidden="true"
                  style={{
                    height: virtualRail.bottomSpacerPx,
                    listStyle: "none",
                    pointerEvents: "none",
                  }}
                />
              ) : null}
              {listStores.length > visibleListCount ? (
                <li className="px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                  <span>
                    Showing {visibleListCount.toLocaleString("en-US")} of{" "}
                    {listStores.length.toLocaleString("en-US")} stores.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibleListCount((c) => c + LIST_ROWS)}
                      className="spark-btn-ghost !py-1 !px-2 !text-xs cursor-pointer"
                    >
                      Show {Math.min(LIST_ROWS, listStores.length - visibleListCount)} more
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleListCount(listStores.length)}
                      className="underline cursor-pointer bg-transparent border-0 p-0 text-xs"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Show all
                    </button>
                  </div>
                </li>
              ) : null}
            </ul>
          )}
        </div>
      </div>

      {/* Collapsible Banner Coverage & Whitespace Accordion below the Map / List split */}
      {bannerCoverage.length > 0 ? (
        <section
          aria-label="Retailer banner coverage and whitespace"
          className="spark-card overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={bannerOpen}
            onClick={() => setBannerOpen((open) => !open)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer bg-transparent border-0"
            style={{ color: "var(--spark-text)" }}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-xs font-semibold">
                Banner coverage &amp; whitespace
              </span>
              <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
                · {bannerCoverage.length} top {bannerCoverage.length === 1 ? "banner" : "banners"}
                {selectedRetailerLabel ? ` · Filtering ${selectedRetailerLabel}` : ""}
              </span>
            </div>
            <ChevronDown
              size={15}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 transition-transform"
              style={{
                color: "var(--spark-text-meta)",
                transform: bannerOpen ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </button>
          {bannerOpen ? (
            <div
              className="px-4 pb-4 pt-2 space-y-2.5"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                Click any banner to filter map &amp; unvisited doors
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {bannerCoverage.map((b) => {
                  const pct = b.total > 0 ? Math.round((b.activated / b.total) * 100) : 0;
                  const active = retailerFilter === b.key;
                  return (
                    <div
                      key={b.key}
                      className="rounded-xl p-2.5 flex flex-col justify-between gap-2 transition"
                      style={{
                        background: active ? "var(--spark-surface-2)" : "transparent",
                        border: active
                          ? "1.5px solid var(--spark-text)"
                          : "1px solid var(--spark-border)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setRetailerFilter((cur) => (cur === b.key ? "all" : b.key))
                        }
                        aria-pressed={active}
                        className="w-full text-left bg-transparent border-0 p-0 cursor-pointer"
                      >
                        <p
                          className="text-xs font-semibold truncate m-0"
                          style={{ color: "var(--spark-text)" }}
                          title={b.label}
                        >
                          {b.label}
                        </p>
                        <p
                          className="text-xs tab-num mt-0.5 m-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {b.activated}/{b.total} doors · {pct}%
                        </p>
                        <div
                          className="mt-1.5 h-1.5 rounded-full overflow-hidden"
                          style={{ background: "rgba(var(--spark-ink-rgb), 0.1)" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background: "var(--spark-ok-ink, var(--spark-lime))",
                            }}
                          />
                        </div>
                      </button>
                      <div
                        className="pt-1.5 flex items-center justify-between gap-1"
                        style={{
                          borderTop:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <span
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {active ? "Filtering" : "Banner"}
                        </span>
                        <CanEdit>
                        <button
                          type="button"
                          onClick={() => {
                            useBuyerPackStore.getState().openBuyerPack({
                              retailer: b.label,
                              market: stateFilter !== "all" ? stateFilter : "",
                              autoGenerate: true,
                            });
                          }}
                          className="px-1.5 py-0.5 rounded-[5px] text-xs font-medium transition-colors cursor-pointer bg-transparent border-0 hover:bg-[var(--spark-surface-2)] hover:underline"
                          style={{ color: "var(--spark-text-secondary)" }}
                          title={`Build buyer pack for ${b.label}`}
                        >
                          Buyer pack
                        </button>
                        </CanEdit>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {scopedStoreSignals.length > 0 ? (
        <Suspense fallback={null}>
          <StoreSignalsCard
            signals={scopedStoreSignals}
            selectedWaveKeys={selectedWaveKeys}
            onSelectStore={(sig) => {
              const norm = sig.storeName.trim().toLowerCase();
              const matched =
                (sig.storeKey
                  ? stores.find((s) => s.key === sig.storeKey)
                  : undefined) ??
                stores.find((s) => s.name.trim().toLowerCase() === norm);
              if (matched?.position) {
                showOnMap(matched.key);
              } else if (matched) {
                openProfile(matched);
              } else {
                openStoreSheet({
                  storeKey: sig.storeKey || undefined,
                  storeName: sig.storeName,
                  address: sig.address,
                  state: sig.stateCode,
                  fallbackTitle: sig.storeName,
                });
              }
            }}
            onToggleWaveKey={viewOnly ? undefined : (sig) => {
              if (!sig.storeKey) return;
              const matched = stores.find((s) => s.key === sig.storeKey);
              toggleWaveStore(
                matched
                  ? toWaveStore(matched)
                  : {
                      key: sig.storeKey,
                      name: sig.storeName,
                      address: sig.address,
                      market: sig.city,
                      state: sig.stateCode,
                      position: null,
                    },
              );
            }}
          />
        </Suspense>
      ) : null}

      <Suspense fallback={null}>
        <SampleNextList
          tenantId={tenantId}
          selectedKeys={selectedWaveKeys}
          onToggleStore={viewOnly ? undefined : toggleWaveStore}
          onSelectStores={viewOnly ? undefined : selectManyWaveStores}
          refreshKey={waveRefreshKey}
        />
      </Suspense>

      {/* Floating Wave Builder Island */}
      {!viewOnly && selectedWaveList.length > 0 ? (
        <div className="spark-floating-bulk-bar fixed bottom-5 left-4 right-4 md:left-72 md:right-6 z-30 flex justify-center pointer-events-none">
          <div
            role="region"
            aria-label="Selected stores wave builder"
            className="spark-floating-bulk-pill pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 max-w-3xl text-xs spark-fade-in"
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="spark-floating-bulk-count inline-flex items-center gap-1.5 tab-num">
                <MapPin size={12.5} strokeWidth={2} aria-hidden="true" />
                {waveIsland.summaryLabel}
              </span>
              {waveIsland.topMarkets.map((mkt) => (
                <span key={mkt} className="chip chip-sm chip-muted">
                  {mkt}
                </span>
              ))}
              {waveIsland.overflowMarkets > 0 ? (
                <span className="chip chip-sm chip-muted tab-num">
                  +{waveIsland.overflowMarkets} more
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setActiveRoute(null);
                  setSelectedWaveMap(new Map());
                }}
                className="spark-floating-bulk-clear cursor-pointer"
              >
                Clear ({selectedWaveList.length.toLocaleString("en-US")})
              </button>
              <span className="spark-floating-bulk-divider" aria-hidden="true" />
              {plottableWaveStores.length >= 2 ? (
                <button
                  type="button"
                  disabled={routingBusy}
                  onClick={() => void handlePlanBlitzRoute()}
                  className="spark-floating-bulk-secondary inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RouteIcon size={13} aria-hidden="true" />
                  {routingBusy ? "Optimizing…" : "Plan blitz route"}
                </button>
              ) : null}
              <button
                type="button"
                onPointerEnter={() => {
                  void loadWaveScheduleSheet().catch(() => {});
                }}
                onFocus={() => {
                  void loadWaveScheduleSheet().catch(() => {});
                }}
                onClick={() => setWaveSheetOpen(true)}
                className="spark-floating-bulk-primary cursor-pointer"
              >
                Launch Wave Schedule →
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {!viewOnly && (waveSheetMounted || waveSheetOpen) ? (
        <Suspense fallback={null}>
          <WaveScheduleSheet
            open={waveSheetOpen}
            onClose={() => setWaveSheetOpen(false)}
            tenantId={tenantId}
            stores={selectedWaveList}
            onWaveCreated={handleWaveCreated}
            initialSchedule={waveInitialSchedule}
            initialPlanId={wavePlanId}
            initialStoreSignals={
              signalsSettledForTenant === (tenantId || "")
                ? storeSignals
                : undefined
            }
          />
        </Suspense>
      ) : null}

      {buyerPackMounted || buyerPackOpen ? (
        <Suspense fallback={null}>
          <BuyerProofPackSheet
            open={buyerPackOpen}
            onOpenChange={setBuyerPackOpen}
            tenantId={tenantId ? String(tenantId) : null}
            brandName={mapBrandName}
            initialRetailer={buyerPackInitialRetailer}
            initialMarket={selectedMarketLabel}
            knownRetailers={buyerPackRetailers.map((r) => r.name)}
            knownMarkets={buyerPackMarkets.length > 0 ? buyerPackMarkets : states}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export const AccountMapBody: React.FC = () => {
  const { tenantId } = useAuthStore();
  const apiKey = (import.meta as { env?: Record<string, string> }).env
    ?.VITE_GOOGLE_MAPS_API_KEY;

  // Kick off AccountMapStoreSignalsQuery at T=0ms in parallel with AccountMapQuery
  // (outside Suspense) so Inner attaches to the in-flight promise instead of
  // starting a sequential waterfall after AccountMapQuery resolves.
  useEffect(() => {
    void prefetchAccountMapStoreSignals(environment, tenantId || null, 0).catch(
      () => {},
    );
  }, [tenantId]);

  return (
    <Suspense fallback={<PanelSkeleton label="Loading account map" />}>
      <Inner apiKey={apiKey} />
    </Suspense>
  );
};

export default function SparkAccountMap() {
  return (
    <Layout>
      <AccountMapBody />
    </Layout>
  );
}

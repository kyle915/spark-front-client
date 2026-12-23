import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { ComponentType, Dispatch, ReactNode, Ref, SetStateAction } from "react";
import {
  useLazyLoadQuery,
  usePreloadedQuery,
  useQueryLoader,
  useRelayEnvironment,
  type PreloadedQuery,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { Link, useNavigate } from "react-router";
import { Image as ImageIcon } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSidebarCounts from "@/hooks/useSidebarCounts";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { RecapsCardGridSkeleton } from "@/layout/PageSkeletons";
import { RecapPhotoImg } from "./RecapPhotoImg";
import { RecapsListQuery } from "@/api/queries/RecapsListQuery";
import type { RecapsListQuery as RecapsListQueryType } from "@api/queries/__generated__/RecapsListQuery.graphql";
import { CustomRecapsListQuery } from "@/api/queries/CustomRecapsListQuery";
import type { CustomRecapsListQuery as CustomRecapsListQueryType } from "@api/queries/__generated__/CustomRecapsListQuery.graphql";
import { RecapListKindsQuery } from "@/api/queries/RecapListKindsQuery";
import type { RecapListKindsQuery as RecapListKindsQueryType } from "@api/queries/__generated__/RecapListKindsQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import useBaLabel from "@/hooks/useBaLabel";
import useSparkRole from "@/hooks/useSparkRole";
import { recapRowStatus } from "./recapRowStatus";
import { isTorchTenant } from "@/field/torch";
import { sumConversionBases, aggregateRows } from "@/shared/sparkStat";
import {
  appendUniqueByUuid,
  domWindowForIndex,
  expandDomWindow,
  RECAPS_DOM_WINDOW_SIZE,
} from "./recapsListPagination";
import {
  fetchUnifiedRecapsFromPlan,
  planUnifiedRecapsLoadMore,
  unifiedRecapsPageVariables,
} from "./unifiedRecapsFetch";
import {
  recapEmptyKind,
  recapIsEmptyShell,
  recapListServerFilters,
  recapMatchesBaName,
  recapMatchesPipeline,
  type RecapListReturnFilters,
} from "./recapListFilters";
import {
  recapActivationFilterLabel,
  recapMatchesActivationFilter,
  type RecapActivationFilter,
} from "@/lib/activationBucket";
import type { ReviewFlagSummary } from "./reviewCheckDisplay";
import {
  needsEyesWhyText,
  recapMatchesTriageFilter,
  resolvedRecapTriageLabel,
  sortRecapItems,
  type RecapTriageFilter,
  type RecapTriageSummary,
} from "./recapTriage";
import { scanRecapLine } from "./scanLine";
import {
  readCachedRecapListKinds,
  writeCachedRecapListKinds,
  type CachedRecapListKinds,
} from "./recapListKindsCache";
import { formatClientSafeRecapTitle } from "./clientRecapTitle";
import { storePlace } from "./storePlace";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { formatRecapDisplayDate } from "@/utils/eventLabel";
import {
  EMPTY_CUSTOM_PAGE,
  EMPTY_LEGACY_PAGE,
  recapHref,
  recapTriageReasonBuckets,
  recapsFromConnection,
  type CustomRecapNode,
  type LegacyRecapNode,
  type Meta,
  type Recap,
  type RecapMerchandisingSignal,
  type RecapsListFetchPolicy,
  type SortKey,
  type StatusKey,
  type TriageReasonBucket,
} from "./recapListHelpers";

const loadRecapQuickPeekSheet = () => import("./RecapQuickPeekSheet");
const ShareRecapModal = lazy(
  () => import("@/recap/components/ShareRecapModal"),
);
const PushToPlanSheet = lazy(() => import("@/field/PushToPlanSheet"));

export type RecapCardProps = {
  recap: Recap;
  href: string;
  onOpenRequest: ((uuid: string) => void) | null;
  onShare: (recap: Recap) => void;
  selected: boolean;
  onToggleSelect: () => void;
  selectMode?: boolean;
  showSla: boolean;
  forceApproved?: boolean;
  onPushToPlan?: ((recap: Recap) => void) | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlags?: readonly ReviewFlagSummary[] | null;
  needsEyesWhy?: string | null;
  merchandisingSignals?: readonly RecapMerchandisingSignal[] | null;
  brandName?: string | null;
  eventAddress?: string | null;
  activePipeline?: StatusKey;
  linkRef?: Ref<HTMLAnchorElement>;
};

type RecapsListInnerSharedProps = {
  search: string;
  retailerFilter: string;
  stateFilter: string;
  rmmFilter: string;
  baName: string;
  statusFilter: StatusKey;
  activationFilter: RecapActivationFilter;
  dateFrom: string;
  dateTo: string;
  sortKey: SortKey;
  onMeta: (m: Meta) => void;
  onVisibleRecapsChange?: (recaps: Recap[]) => void;
  /** True while the rows on screen answer the current filters. */
  onShownChange?: (shown: boolean) => void;
  onTriageBaseRecapsChange?: (recaps: Recap[]) => void;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  selectMode: boolean;
  queueEmpty: boolean;
  filterChips: { key: string; label: string }[];
  onClearFilters: () => void;
  onShowAllDates: () => void;
  justApprovedIds: Set<string>;
  refreshKey: number;
  density: "cards" | "compact";
  focusedId: string | null;
  focusedLinkRef?: Ref<HTMLAnchorElement>;
  needsStoreMap: boolean;
  targetPage: number;
  onPageChange: (page: number) => void;
  returnFilters?: RecapListReturnFilters | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlagsById?: Map<string, ReviewFlagSummary[]>;
  triageFilter?: RecapTriageFilter;
  triageReasonBucket?: TriageReasonBucket;
  triageById?: Map<string, RecapTriageSummary>;
  merchSignalsById?: Map<string, RecapMerchandisingSignal[]>;
  unlistedSkusOnly?: boolean;
  mapLegacyNode: (n: LegacyRecapNode) => Recap;
  mapCustomNode: (n: CustomRecapNode) => Recap;
  RecapCardComponent: ComponentType<RecapCardProps>;
};

type RecapsListFetchedBaseProps = RecapsListInnerSharedProps & {
  baNameQuery: string;
  searchQ: string | null;
  listFilters: RecapsListQueryType["variables"]["filters"];
  customListFilters: CustomRecapsListQueryType["variables"]["filters"];
  pipeline: StatusKey;
  isClient: boolean;
  tenantId: string | null | undefined;
  environment: ReturnType<typeof useRelayEnvironment>;
  shareTarget: Recap | null;
  setShareTarget: Dispatch<SetStateAction<Recap | null>>;
  /** The same list is being asked for again while its rows stay up. */
  reloading?: boolean;
};

const scanCount = (value: number | null | undefined): string =>
  value == null ? "—" : value.toLocaleString("en-US");

const SCAN_GRID_WITH_STATUS =
  "md:grid md:grid-cols-[40px_minmax(0,1.8fr)_104px_minmax(0,0.9fr)_72px_56px_108px] md:items-center md:gap-3";
const SCAN_GRID_NO_STATUS =
  "md:grid md:grid-cols-[40px_minmax(0,2fr)_104px_minmax(0,1fr)_72px_56px] md:items-center md:gap-3";

const RecapCompactRow: React.FC<{
  recap: Recap;
  href: string;
  selected: boolean;
  focused: boolean;
  selectMode?: boolean;
  onToggleSelect: () => void;
  forceApproved?: boolean;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  needsEyesWhy?: string | null;
  deferPaint?: boolean;
  eventAddress?: string | null;
  brandName?: string | null;
  showStatusCol: boolean;
  linkRef?: Ref<HTMLAnchorElement>;
}> = ({
  recap,
  href,
  selected,
  focused,
  onToggleSelect,
  forceApproved,
  onOpenRecap,
  needsEyesWhy,
  deferPaint,
  eventAddress,
  brandName,
  showStatusCol,
  linkRef,
}) => {
  const baLabel = useBaLabel();
  const hoverTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current != null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);
  const emptyShell = recapIsEmptyShell(recap);
  const approved = recap.approved || Boolean(forceApproved);
  const { isClient } = useSparkRole();
  const status = recapRowStatus({
    emptyShell,
    approved,
    sharedAt: recap.sharedAt,
    archivedAt: recap.archivedAt,
    isClient,
  });
  const display = storePlace({
    title: recap.name,
    retailerName: recap.retailerName,
    address: eventAddress,
    state: recap.stateCode,
    brandName,
  });
  const displayDate = formatRecapDisplayDate(recap.eventDate, recap.date);
  const ambassador = baLabel(recap.baName) || "Unattributed";
  const mobileResult = [
    recap.engagements != null ? `${scanCount(recap.engagements)} engaged` : null,
    recap.productsSold != null ? `${scanCount(recap.productsSold)} sold` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const rowTitle = display.name || "Untitled recap";
  const storedTitle = isClient
    ? formatClientSafeRecapTitle(recap.name, {
        brandName,
        retailerName: recap.retailerName,
      })
    : recap.name;
  const line = scanRecapLine({
    who: ambassador,
    activation: recapActivationFilterLabel(recap.recapType),
    date: displayDate,
    status: status.text,
    engagements: recap.engagements,
    sold: recap.productsSold,
  });
  const ariaSummary = `${rowTitle}${display.place ? `, ${display.place}` : ""} · ${line}`;
  const statusColor =
    status.tone === "attention"
      ? "var(--spark-flag-ink, var(--spark-orange))"
      : status.tone === "done"
        ? "var(--spark-ok-ink)"
        : "var(--spark-text-meta)";
  const statusBg =
    status.tone === "attention"
      ? "rgba(var(--spark-orange-rgb, 239, 90, 42), 0.12)"
      : status.tone === "done"
        ? "rgba(var(--spark-ok-rgb), 0.12)"
        : "rgba(var(--spark-ink-rgb), 0.06)";
  const mobileMeta = [display.place, displayDate || "No date", ambassador]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={`spark-inset-row flex items-center gap-2.5 min-w-0 transition-colors hover:bg-[rgba(var(--spark-ink-rgb),0.04)]${
        deferPaint ? " spark-cv-recap-row" : ""
      }`}
      onPointerEnter={() => {
        if (hoverTimerRef.current != null) {
          window.clearTimeout(hoverTimerRef.current);
        }
        hoverTimerRef.current = window.setTimeout(() => {
          hoverTimerRef.current = null;
          void loadRecapQuickPeekSheet().catch(() => {});
          void import("./useQuickPeekPhotos")
            .then((m) =>
              m.prefetchQuickPeekPhotos(recap, {
                includeOps: !isClient && !emptyShell,
              }),
            )
            .catch(() => {});
        }, 120);
      }}
      onPointerLeave={() => {
        if (hoverTimerRef.current != null) {
          window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
      }}
      style={{
        minHeight: 56,
        padding: "8px 12px",
        background: focused
          ? "rgba(var(--spark-ink-rgb),0.08)"
          : selected
            ? "var(--spark-selected-bg, rgba(var(--spark-ink-rgb),0.10))"
            : "transparent",
        borderColor: selected || focused ? "var(--spark-text)" : undefined,
        boxShadow: selected
          ? "inset 0 0 0 1.5px var(--spark-text)"
          : focused
            ? "inset 0 0 0 1px var(--spark-text)"
            : undefined,
      }}
    >
      <label
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 flex items-center justify-center p-1 -m-1 cursor-pointer"
      >
        <input
          type="checkbox"
          data-recap-uuid={recap.uuid}
          checked={selected}
          onChange={onToggleSelect}
          // Safari does not focus a clicked checkbox; J and K start from it.
          onClick={(e) => e.currentTarget.focus()}
          aria-label={`Select ${rowTitle}`}
          className="cursor-pointer block"
          style={{ accentColor: "var(--spark-lime)", width: 15, height: 15 }}
        />
      </label>
      <Link
        ref={linkRef}
        to={href}
        onClick={(e) => onOpenRecap?.(recap, e)}
        aria-label={ariaSummary}
        title={[storedTitle, needsEyesWhy].filter(Boolean).join(". ")}
        className={`flex-1 min-w-0 no-underline text-inherit rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--spark-text)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--spark-bg)] ${
          showStatusCol ? SCAN_GRID_WITH_STATUS : SCAN_GRID_NO_STATUS
        } flex items-center gap-3`}
      >
        {/* Thumbnail */}
        <div
          className="h-10 w-10 shrink-0 rounded-lg overflow-hidden grid place-items-center"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          {recap.heroImage ? (
            <RecapPhotoImg
              displayUrl={recap.heroImage}
              rawUrl={recap.heroImage}
              width={400}
              alt=""
              className="h-full w-full"
            />
          ) : (
            <ImageIcon
              size={15}
              strokeWidth={1.75}
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden
            />
          )}
        </div>

        {/* Store over City, ST; on phones the other columns stack under it */}
        <div className="flex-1 min-w-0">
          <p
            className="min-w-0 truncate text-sm font-medium leading-tight m-0"
            style={{ color: "var(--spark-text)" }}
          >
            {rowTitle}
          </p>
          {display.place ? (
            <p
              className="hidden md:block truncate text-xs leading-tight mt-0.5 m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {display.place}
            </p>
          ) : null}
          <p
            className="md:hidden min-w-0 truncate text-xs leading-tight mt-0.5 m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {mobileMeta}
          </p>
          {mobileResult || showStatusCol ? (
            <div className="md:hidden flex items-center justify-between gap-2 min-w-0 mt-1">
              <span
                className="text-xs font-medium tab-num whitespace-nowrap"
                style={{ color: "var(--spark-text)" }}
              >
                {mobileResult}
              </span>
              {showStatusCol ? (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium leading-none whitespace-nowrap"
                  style={{ color: statusColor, background: statusBg }}
                >
                  {status.text}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Date (desktop) */}
        <span
          className="hidden md:block text-xs tab-num whitespace-nowrap truncate"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {displayDate || "No date"}
        </span>

        {/* Ambassador (desktop) */}
        <span
          className="hidden md:block text-xs truncate min-w-0"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {ambassador}
        </span>

        {[recap.engagements, recap.productsSold].map((value, i) => (
          <span
            key={i === 0 ? "engaged" : "sold"}
            className="hidden md:block text-right text-sm tab-num whitespace-nowrap"
            style={{
              color: value == null ? "var(--spark-text-meta)" : "var(--spark-text)",
            }}
          >
            {scanCount(value)}
          </span>
        ))}

        {/* Status (desktop, only when list mixes statuses) */}
        {showStatusCol ? (
          <div className="hidden md:flex md:justify-end min-w-0">
            <span
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium leading-tight whitespace-nowrap"
              style={{ color: statusColor, background: statusBg }}
            >
              {status.text}
            </span>
          </div>
        ) : null}
      </Link>
    </div>
  );
};

/** Runs RecapsListQuery, or returns an empty stub when this kind is unused. */
const RecapsLegacyGate: React.FC<{
  enabled: boolean;
  variables: RecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchPolicy, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_LEGACY_PAGE)}</>;
  return (
    <RecapsLegacyLive
      variables={variables}
      fetchPolicy={fetchPolicy}
      fetchKey={fetchKey}
    >
      {children}
    </RecapsLegacyLive>
  );
};

const RecapsLegacyLive: React.FC<{
  variables: RecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchPolicy, fetchKey, children }) => {
  const data = useLazyLoadQuery<RecapsListQueryType>(
    RecapsListQuery,
    variables,
    { fetchPolicy, fetchKey },
  );
  return <>{children(data)}</>;
};

const RecapsKindsBlocking: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  children: (kinds: CachedRecapListKinds) => ReactNode;
}> = ({ tenantId, refreshKey, children }) => {
  const kinds = useLazyLoadQuery<RecapListKindsQueryType>(
    RecapListKindsQuery,
    { tenantId: tenantId || null },
    {
      fetchPolicy: refreshKey === 0 ? "store-or-network" : "network-only",
      fetchKey: refreshKey,
    },
  );
  const resolved: CachedRecapListKinds = {
    hasLegacy: Boolean(kinds.recapListKinds?.hasLegacy),
    hasCustom: Boolean(kinds.recapListKinds?.hasCustom),
  };
  useEffect(() => {
    if (tenantId && kinds.recapListKinds) {
      writeCachedRecapListKinds(tenantId, kinds.recapListKinds);
    }
  }, [tenantId, kinds]);
  return <>{children(resolved)}</>;
};

const RecapsKindsResolver: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  environment: ReturnType<typeof useRelayEnvironment>;
  children: (kinds: CachedRecapListKinds) => ReactNode;
}> = ({ tenantId, refreshKey, environment, children }) => {
  // Read once per brand. A refresh keeps the same branch below, so the list on
  // screen is updated rather than taken down and built again.
  const readAtRefreshKeyRef = useRef(refreshKey);
  const cached = useMemo(
    () =>
      readAtRefreshKeyRef.current === 0
        ? readCachedRecapListKinds(tenantId)
        : null,
    [tenantId],
  );
  const [liveOverride, setLiveOverride] = useState<{
    tenantId: string | null;
    kinds: CachedRecapListKinds;
  } | null>(null);

  useEffect(() => {
    if (!cached || !tenantId) return;
    let cancelled = false;
    void fetchQuery<RecapListKindsQueryType>(
      environment,
      RecapListKindsQuery,
      { tenantId },
      { fetchPolicy: refreshKey === 0 ? "store-or-network" : "network-only" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled || !res?.recapListKinds) return;
        const next: CachedRecapListKinds = {
          hasLegacy: Boolean(res.recapListKinds.hasLegacy),
          hasCustom: Boolean(res.recapListKinds.hasCustom),
        };
        writeCachedRecapListKinds(tenantId, next);
        if (
          next.hasLegacy !== cached.hasLegacy ||
          next.hasCustom !== cached.hasCustom
        ) {
          setLiveOverride({ tenantId, kinds: next });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cached, environment, refreshKey, tenantId]);

  if (cached) {
    const active =
      liveOverride && liveOverride.tenantId === tenantId
        ? liveOverride.kinds
        : cached;
    return <>{children(active)}</>;
  }
  return (
    <RecapsKindsBlocking tenantId={tenantId} refreshKey={refreshKey}>
      {children}
    </RecapsKindsBlocking>
  );
};

/** Runs CustomRecapsListQuery, or empty stub when this kind is unused. */
const RecapsCustomGate: React.FC<{
  enabled: boolean;
  variables: CustomRecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchPolicy, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_CUSTOM_PAGE)}</>;
  return (
    <RecapsCustomLive
      variables={variables}
      fetchPolicy={fetchPolicy}
      fetchKey={fetchKey}
    >
      {children}
    </RecapsCustomLive>
  );
};

const RecapsCustomLive: React.FC<{
  variables: CustomRecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchPolicy, fetchKey, children }) => {
  const data = useLazyLoadQuery<CustomRecapsListQueryType>(
    CustomRecapsListQuery,
    variables,
    { fetchPolicy, fetchKey },
  );
  return <>{children(data)}</>;
};

const RecapsBothContent: React.FC<
  RecapsListFetchedBaseProps & {
    legacyRef: PreloadedQuery<RecapsListQueryType>;
    customRef: PreloadedQuery<CustomRecapsListQueryType>;
  }
> = ({ legacyRef, customRef, ...rest }) => {
  const data = usePreloadedQuery<RecapsListQueryType>(
    RecapsListQuery,
    legacyRef,
  );
  const customData = usePreloadedQuery<CustomRecapsListQueryType>(
    CustomRecapsListQuery,
    customRef,
  );
  return (
    <RecapsListFetched
      data={data}
      customData={customData}
      enableLegacy
      enableCustom
      {...rest}
    />
  );
};

const RecapsBothLive: React.FC<
  RecapsListFetchedBaseProps & {
    legacyVariables: RecapsListQueryType["variables"];
    customVariables: CustomRecapsListQueryType["variables"];
    fetchPolicy: RecapsListFetchPolicy;
    fetchKey: number;
  }
> = ({ legacyVariables, customVariables, fetchPolicy, fetchKey, ...rest }) => {
  // Fire both legacy + custom page queries in parallel via useQueryLoader so
  // the first query suspending never blocks the second request from starting.
  const [legacyRef, loadLegacy] =
    useQueryLoader<RecapsListQueryType>(RecapsListQuery);
  const [customRef, loadCustom] =
    useQueryLoader<CustomRecapsListQueryType>(CustomRecapsListQuery);
  const legacyKey = JSON.stringify(legacyVariables);
  const customKey = JSON.stringify(customVariables);
  const loadedKeyRef = useRef<string | null>(null);
  const [reloading, startReload] = useTransition();

  useEffect(() => {
    const load = () => {
      loadLegacy(legacyVariables, { fetchPolicy });
      loadCustom(customVariables, { fetchPolicy });
    };
    const key = legacyKey + customKey;
    const isRefresh = loadedKeyRef.current === key;
    loadedKeyRef.current = key;
    // Asking for the same list again leaves its rows up until the answer.
    if (isRefresh) startReload(load);
    else load();
    // legacyKey / customKey cover deep variable equality cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacyKey, customKey, fetchPolicy, fetchKey, loadLegacy, loadCustom, startReload]);

  if (!legacyRef || !customRef) {
    return <RecapsCardGridSkeleton />;
  }
  return (
    <RecapsBothContent
      legacyRef={legacyRef}
      customRef={customRef}
      reloading={reloading}
      {...rest}
    />
  );
};

/** Nothing in the last 30 days, with a way to the older recaps. */
const RecapQueueOlder: React.FC<{
  title?: string;
  onShowAllDates: () => void;
}> = ({ title, onShowAllDates }) => (
  <>
    <p className="display text-2xl font-bold" style={{ color: "var(--spark-text)" }}>
      {title ?? "Nothing from the last 30 days needs review."}
    </p>
    <p className="mt-2">
      {title
        ? "Nothing from the last 30 days needs review."
        : "Show all dates to check for older recaps."}
    </p>
    <button
      type="button"
      onClick={onShowAllDates}
      className="mt-3 px-4 py-2 rounded-[8px] text-sm font-semibold cursor-pointer"
      style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
    >
      Show all dates
    </button>
  </>
);

/**
 * The empty review list. The list starts at the last 30 days while the tab
 * and sidebar count every date, so what they count beyond this window is
 * older work. "Caught up" is only said when nothing is waiting at all. The
 * count is asked for again with each list, so a recap approved a moment ago is
 * not counted as an older one.
 */
const RecapQueueEmpty: React.FC<{
  refreshKey: number;
  inWindow: number;
  inTerritory: boolean;
  onShowAllDates: () => void;
}> = ({ refreshKey, inWindow, inTerritory, onShowAllDates }) => {
  const older = useSidebarCounts(refreshKey + 1).recapsNeedsReview - inWindow;
  if (older > 0) {
    return (
      <RecapQueueOlder
        // The count covers the whole brand, not just the picked territory.
        title={
          inTerritory
            ? undefined
            : `${older.toLocaleString("en-US")} older ${older === 1 ? "recap is" : "recaps are"} waiting.`
        }
        onShowAllDates={onShowAllDates}
      />
    );
  }
  return (
    <>
      <SparkIllustration kind="inbox-zero" size="md" className="mx-auto mb-3" />
      <p className="display text-2xl font-bold" style={{ color: "var(--spark-text)" }}>
        You’re caught up.
      </p>
      <p className="mt-2">
        No filed recaps need review in the last 30 days. Empty
        check-out stubs stay under{" "}
        <span className="font-semibold">Submitted</span>.
      </p>
    </>
  );
};

const RecapsListFetched: React.FC<
  RecapsListFetchedBaseProps & {
    data: RecapsListQueryType["response"];
    customData: CustomRecapsListQueryType["response"];
    enableLegacy: boolean;
    enableCustom: boolean;
  }
> = ({
  data,
  customData,
  enableLegacy,
  enableCustom,
  search,
  retailerFilter,
  stateFilter,
  rmmFilter,
  baName,
  baNameQuery,
  statusFilter,
  activationFilter,
  dateFrom,
  dateTo,
  sortKey,
  onMeta,
  onVisibleRecapsChange,
  onShownChange,
  reloading = false,
  onTriageBaseRecapsChange,
  selectedIds,
  onToggleSelected,
  selectMode,
  queueEmpty,
  filterChips,
  onClearFilters,
  onShowAllDates,
  justApprovedIds,
  refreshKey,
  density,
  focusedId,
  focusedLinkRef,
  needsStoreMap,
  searchQ,
  listFilters,
  customListFilters,
  pipeline,
  isClient,
  tenantId,
  environment,
  shareTarget,
  setShareTarget,
  targetPage,
  onPageChange,
  returnFilters,
  onOpenRecap,
  reviewFlagsById,
  triageFilter = "all",
  triageReasonBucket = "all",
  triageById,
  merchSignalsById,
  unlistedSkusOnly = false,
  mapLegacyNode,
  mapCustomNode,
  RecapCardComponent,
}) => {
  const territoryScope = useActiveTerritoryScope();
  const navigate = useNavigate();
  const { tenantSlug, tenantMeta } = useAuthStore();
  const brandDisplayName = useMemo(
    () => tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || null,
    [tenantMeta?.requestUrlName, tenantSlug],
  );
  const plansOn = !isClient && isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const [planTarget, setPlanTarget] = useState<Recap | null>(null);

  const page1Legacy = useMemo(
    () => recapsFromConnection(data?.recaps?.edges, mapLegacyNode),
    [data, mapLegacyNode],
  );
  const page1Custom = useMemo(
    () => recapsFromConnection(customData?.customRecaps?.edges, mapCustomNode),
    [customData, mapCustomNode],
  );

  const [extraLegacy, setExtraLegacy] = useState<Recap[]>([]);
  const [extraCustom, setExtraCustom] = useState<Recap[]>([]);
  const [extraAddresses, setExtraAddresses] = useState<Record<string, string>>({});
  const [legacyAfter, setLegacyAfter] = useState<string | null>(null);
  const [customAfter, setCustomAfter] = useState<string | null>(null);
  const [legacyHasMore, setLegacyHasMore] = useState(false);
  const [customHasMore, setCustomHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [loadedPages, setLoadedPages] = useState(1);
  const loadingMoreRef = useRef(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  // DOM window (see recapsListPagination): render only the first N filtered
  // rows; fetch/queue/selection/exports keep using the full filtered set.
  const [visibleCount, setVisibleCount] = useState(RECAPS_DOM_WINDOW_SIZE);
  const windowSentinelRef = useRef<HTMLDivElement | null>(null);

  const firstPageKey = [
    refreshKey,
    tenantId ?? "",
    rmmFilter,
    baNameQuery,
    dateFrom,
    dateTo,
    statusFilter,
    activationFilter,
    retailerFilter,
    stateFilter,
    search,
  ].join("|");

  useEffect(() => {
    setExtraLegacy([]);
    setExtraCustom([]);
    setExtraAddresses({});
    setLoadMoreError(null);
    setLoadingMore(false);
    setLoadedPages(1);
    setVisibleCount(RECAPS_DOM_WINDOW_SIZE);
    loadingMoreRef.current = false;
  }, [firstPageKey]);

  // Sorting reorders the same rows — restart the window so the top is shown.
  useEffect(() => {
    setVisibleCount(RECAPS_DOM_WINDOW_SIZE);
  }, [sortKey]);

  useEffect(() => {
    if (extraLegacy.length > 0) return;
    setLegacyAfter(data?.recaps?.pageInfo?.endCursor ?? null);
    setLegacyHasMore(Boolean(data?.recaps?.pageInfo?.hasNextPage));
  }, [data, extraLegacy.length]);

  useEffect(() => {
    if (extraCustom.length > 0) return;
    setCustomAfter(customData?.customRecaps?.pageInfo?.endCursor ?? null);
    setCustomHasMore(Boolean(customData?.customRecaps?.pageInfo?.hasNextPage));
  }, [customData, extraCustom.length]);

  const recaps: Recap[] = useMemo(() => {
    return [...page1Legacy, ...extraLegacy, ...page1Custom, ...extraCustom].sort(
      (a, b) => {
        const aT = a.date ? new Date(a.date).getTime() : 0;
        const bT = b.date ? new Date(b.date).getTime() : 0;
        return bT - aT;
      },
    );
  }, [page1Legacy, extraLegacy, page1Custom, extraCustom]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const plan = planUnifiedRecapsLoadMore({
      enableLegacy,
      enableCustom,
      legacyHasMore,
      customHasMore,
      legacyAfter,
      customAfter,
    });
    if (!plan.hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const { legacy: legacyPage, custom: customPage } =
        await fetchUnifiedRecapsFromPlan(environment, plan, {
          q: searchQ,
          legacyFilters: listFilters,
          customFilters: customListFilters,
          fetchPolicy: "network-only",
        });
      if (legacyPage?.recaps) {
        setExtraLegacy((prev) =>
          appendUniqueByUuid(
            prev,
            recapsFromConnection(legacyPage.recaps.edges, mapLegacyNode),
          ),
        );
        setLegacyAfter(legacyPage.recaps.pageInfo.endCursor ?? null);
        setLegacyHasMore(Boolean(legacyPage.recaps.pageInfo.hasNextPage));
      }
      if (customPage?.customRecaps) {
        const addedAddresses: Record<string, string> = {};
        for (const edge of customPage.customRecaps.edges ?? []) {
          const node = edge?.node;
          if (node?.uuid && node?.eventAddress) {
            addedAddresses[String(node.uuid)] = node.eventAddress;
          }
        }
        if (Object.keys(addedAddresses).length > 0) {
          setExtraAddresses((prev) => ({ ...prev, ...addedAddresses }));
        }
        setExtraCustom((prev) =>
          appendUniqueByUuid(
            prev,
            recapsFromConnection(
              customPage.customRecaps.edges,
              mapCustomNode,
            ),
          ),
        );
        setCustomAfter(customPage.customRecaps.pageInfo.endCursor ?? null);
        setCustomHasMore(
          Boolean(customPage.customRecaps.pageInfo.hasNextPage),
        );
      }
      setLoadedPages((prev) => {
        const nextPage = prev + 1;
        if (nextPage > targetPage) onPageChange(nextPage);
        return nextPage;
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to fetch";
      setLoadMoreError(message);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [
    environment,
    enableLegacy,
    enableCustom,
    legacyHasMore,
    customHasMore,
    legacyAfter,
    customAfter,
    searchQ,
    listFilters,
    customListFilters,
    targetPage,
    onPageChange,
    mapLegacyNode,
    mapCustomNode,
  ]);

  const retailers = useMemo(
    () =>
      Array.from(
        new Set(recaps.map((r) => r.retailerName).filter(Boolean)),
      ).sort(),
    [recaps],
  );
  const states = useMemo(
    () =>
      Array.from(
        new Set(recaps.map((r) => r.stateCode).filter(Boolean) as string[]),
      ).sort(),
    [recaps],
  );

  const baNames = useMemo(
    () =>
      Array.from(
        new Set(recaps.map((r) => r.baName).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b)),
    [recaps],
  );

  // Pre-triage match (search/status/dates/…). Triage queries must use this
  // set — not the Clean/Needs Eyes-filtered display — or the filter oscillates.
  const triageBase = useMemo(() => {
    const q = search.toLowerCase().trim();
    return recaps.filter((r) => {
      const matchQ =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.retailerName.toLowerCase().includes(q) ||
        (r.requestShortId?.toLowerCase().includes(q) ?? false);
      const matchR =
        retailerFilter === "all" || r.retailerName === retailerFilter;
      const matchS = stateFilter === "all" || r.stateCode === stateFilter;
      const matchBa = recapMatchesBaName(baName, r.baName);
      const matchStatus = recapMatchesPipeline({
        isClient,
        pipeline,
        approved: r.approved,
        sharedAt: r.sharedAt,
        archivedAt: r.archivedAt,
        justApproved: justApprovedIds.has(r.id),
        emptyShell: recapIsEmptyShell(r),
      });
      const matchActivation = recapMatchesActivationFilter(
        r.recapType,
        activationFilter,
      );
      const recapDay = (r.date || "").slice(0, 10);
      const matchDate =
        (!dateFrom && !dateTo) ||
        (recapDay !== "" &&
          (!dateFrom || recapDay >= dateFrom) &&
          (!dateTo || recapDay <= dateTo));
      const matchMap =
        !needsStoreMap ||
        (r.isThirdParty && r.storeMappingStatus === "unmatched");
      const matchTerritory = matchesTerritoryScope(territoryScope, {
        stateCode: r.stateCode,
        retailer: r.retailerName,
        storeLabel: r.name,
      });
      return (
        matchQ &&
        matchR &&
        matchS &&
        matchBa &&
        matchStatus &&
        matchActivation &&
        matchDate &&
        matchMap &&
        matchTerritory
      );
    });
  }, [recaps, search, retailerFilter, stateFilter, baName, activationFilter, dateFrom, dateTo, justApprovedIds, isClient, pipeline, needsStoreMap, territoryScope]);

  const filtered = useMemo(() => {
    // Admin-only Clean / Needs Eyes. Until any triage rows land, keep the
    // full base set (loading). Once the map has data, only explicit labels
    // match — missing/pending never default to Clean.
    const triageReady = Boolean(triageById && triageById.size > 0);
    let matched =
      isClient || triageFilter === "all" || !triageReady
        ? triageBase
        : triageBase.filter((r) =>
            recapMatchesTriageFilter(
              triageFilter,
              resolvedRecapTriageLabel(triageById, r.id),
            ),
          );

    if (
      !isClient &&
      triageFilter === "needs_eyes" &&
      triageReasonBucket !== "all" &&
      triageReady
    ) {
      matched = matched.filter((r) =>
        recapTriageReasonBuckets(
          r,
          triageById?.get(r.id)?.reasons,
          reviewFlagsById?.get(r.id),
        ).has(triageReasonBucket),
      );
    }

    if (!isClient && unlistedSkusOnly && reviewFlagsById && reviewFlagsById.size > 0) {
      matched = matched.filter((r) =>
        (reviewFlagsById.get(r.id) ?? []).some(
          (f) => f.code === "out_of_template_skus",
        ),
      );
    }

    // Sort strictly by the user's selected sortKey so async triage loads never
    // reshuffle cards out of event-date order. Needs Eyes sorting is opt-in.
    return sortRecapItems(matched, {
      sortKey,
      triageById,
      allowTriageSort:
        !isClient &&
        (pipeline === "needs_review" || pipeline === "draft") &&
        triageFilter === "all",
    });
  }, [triageBase, sortKey, isClient, pipeline, triageFilter, triageReasonBucket, triageById, unlistedSkusOnly, reviewFlagsById]);

  const displayed = filtered;
  const windowed = filtered.slice(0, visibleCount);
  const canExpandWindow = windowed.length < filtered.length;
  const expandWindow = useCallback(
    () => setVisibleCount((c) => expandDomWindow(c, filtered.length)),
    [filtered.length],
  );

  useEffect(() => {
    if (!focusedId) return;
    const idx = filtered.findIndex((r) => r.uuid === focusedId);
    if (idx >= 0) {
      setVisibleCount((c) => domWindowForIndex(c, idx, filtered.length));
    }
  }, [focusedId, filtered]);

  useEffect(() => {
    if (!canExpandWindow) return;
    const el = windowSentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) expandWindow();
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canExpandWindow, expandWindow, windowed.length]);

  const hasMore = legacyHasMore || customHasMore;

  useEffect(() => {
    if (targetPage <= loadedPages) return;
    if (!hasMore || loadingMore || loadMoreError) return;
    void loadMore();
  }, [targetPage, loadedPages, hasMore, loadingMore, loadMoreError, loadMore]);

  useEffect(() => {
    if (!hasMore || loadingMore || loadMoreError) return;
    const el = loadMoreSentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadingMore, loadMoreError, loadMore, recaps.length]);

  useEffect(() => {
    // The rows on screen, so the sums describe the count beside them.
    const counted = aggregateRows(filtered);
    const totalConsumers = counted.reduce((s, r) => s + (r.engagements ?? 0), 0);
    const totalProducts = counted.reduce((s, r) => s + (r.productsSold ?? 0), 0);
    const conversion = sumConversionBases(filtered);
    onMeta({
      retailers,
      states,
      baNames,
      total:
        (data?.recaps?.totalCount ?? 0) +
        (customData?.customRecaps?.totalCount ?? 0),
      filteredTotal: filtered.length,
      loaded: recaps.length,
      hasMore,
      loadingMore,
      loadMoreError,
      totalConsumers,
      totalProducts,
      conversionConsumers: conversion.engagements,
      conversionProducts: conversion.sold,
      conversionDryDemos: conversion.dryDemos,
      notInTotals: filtered.length - counted.length,
    });
  }, [
    retailers,
    states,
    baNames,
    data?.recaps?.totalCount,
    customData?.customRecaps?.totalCount,
    recaps.length,
    filtered,
    hasMore,
    loadingMore,
    loadMoreError,
    onMeta,
  ]);

  useEffect(() => {
    if (onVisibleRecapsChange) onVisibleRecapsChange(displayed);
  }, [displayed, onVisibleRecapsChange]);

  // A layout effect is undone when the list gives way to its placeholder, so
  // this turns false for as long as new rows are on their way.
  useLayoutEffect(() => {
    if (reloading) return;
    onShownChange?.(true);
    return () => onShownChange?.(false);
  }, [reloading, onShownChange]);

  useEffect(() => {
    if (onTriageBaseRecapsChange) onTriageBaseRecapsChange(triageBase);
  }, [triageBase, onTriageBaseRecapsChange]);

  const addressByUuid = useMemo(() => {
    const map: Record<string, string> = { ...extraAddresses };
    for (const edge of customData?.customRecaps?.edges ?? []) {
      const node = edge?.node;
      if (node?.uuid && node?.eventAddress) {
        map[String(node.uuid)] = node.eventAddress;
      }
    }
    return map;
  }, [customData, extraAddresses]);

  const listFooter = (
    <div className="flex flex-col items-center gap-2 py-4">
      {canExpandWindow ? (
        <>
          <div ref={windowSentinelRef} className="h-8 w-full" />
          <button
            type="button"
            onClick={expandWindow}
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Show more recaps ({windowed.length} of {filtered.length} loaded)
          </button>
        </>
      ) : hasMore && !loadMoreError ? (
        <div ref={loadMoreSentinelRef} className="h-8 w-full" />
      ) : null}
      {loadingMore ? (
        <p
          className="mono text-xs"
          style={{
            letterSpacing: "0.14em",
            color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
          }}
        >
          Loading more recaps…
        </p>
      ) : null}
      {loadMoreError ? (
        <div className="spark-card p-4 text-center max-w-md">
          <p className="text-sm" style={{ color: "var(--spark-text)" }}>
            Couldn’t load more recaps. The {recaps.length} already on
            screen are still here.
          </p>
          <p
            className="mono text-xs mt-2 break-words"
            style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))" }}
          >
            {loadMoreError.slice(0, 300)}
          </p>
          <button
            type="button"
            onClick={() => void loadMore()}
            className="mt-3 px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );

  if (filtered.length === 0) {
    const emptyKind = recapEmptyKind({ isClient, queueEmpty, filterChips });
    return (
      <>
      <div
        className="spark-card p-8 text-center text-sm"
        style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
      >
        {emptyKind === "queue" ? (
          <ErrorBoundary fallback={<RecapQueueOlder onShowAllDates={onShowAllDates} />}>
            <Suspense fallback={<RecapQueueOlder onShowAllDates={onShowAllDates} />}>
              <RecapQueueEmpty
                refreshKey={refreshKey}
                inWindow={
                  (data?.recaps?.totalCount ?? 0) +
                  (customData?.customRecaps?.totalCount ?? 0)
                }
                inTerritory={territoryScope.active}
                onShowAllDates={onShowAllDates}
              />
            </Suspense>
          </ErrorBoundary>
        ) : emptyKind === "window" ? (
          <div className="text-center max-w-lg mx-auto">
            <SparkIllustration kind="photos" size="md" className="mx-auto mb-3" />
            <p className="display text-2xl font-bold" style={{ color: "var(--spark-text)" }}>
              No approved recaps in this window.
            </p>
            <p className="mt-2">
              Approved recaps from the last 30 days will show here.
            </p>
          </div>
        ) : (
          <div className="text-center max-w-lg mx-auto py-3 space-y-1.5">
            <p
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              No recaps match these filters
            </p>
            <p
              className="text-xs m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Clear a filter to see matching recaps.
            </p>
            {filterChips.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2 pt-3">
                {filterChips.map((chip) => (
                  <span
                    key={chip.key}
                    className="mono text-xs px-2.5 py-1.5 rounded-full"
                    style={{
                      letterSpacing: "0.1em",
                      color: "var(--spark-ok-ink)",
                      background: "rgba(var(--spark-ok-rgb),0.10)",
                      border: "1px solid rgba(var(--spark-ok-rgb),0.28)",
                    }}
                  >
                    {chip.label}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="mono text-xs px-2.5 py-1.5 rounded-full font-semibold cursor-pointer"
                  style={{
                    letterSpacing: "0.1em",
                    color: "var(--spark-on-accent)",
                    background: "var(--spark-lime)",
                    border: "none",
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {listFooter}
      </>
    );
  }

  if (density === "compact") {
    const distinctStatuses = new Set(
      windowed.map(
        (r) =>
          recapRowStatus({
            emptyShell: recapIsEmptyShell(r),
            approved: r.approved || justApprovedIds.has(r.id),
            sharedAt: r.sharedAt,
            archivedAt: r.archivedAt,
            isClient,
          }).text,
      ),
    );
    const showStatusCol = distinctStatuses.size > 1;
    return (
      <>
      <div className="min-w-0">
        <div className="spark-inset-group overflow-hidden">
          <div
            aria-hidden
            className="hidden md:flex items-center gap-2.5 px-3 py-2 text-xs font-medium"
            style={{
              color: "var(--spark-text-meta)",
              borderBottom: "1px solid rgba(var(--spark-ink-rgb), 0.06)",
            }}
          >
            <span className="w-[15px] shrink-0" />
            <div
              className={`flex-1 min-w-0 ${
                showStatusCol ? SCAN_GRID_WITH_STATUS : SCAN_GRID_NO_STATUS
              }`}
            >
              <span />
              <span>Store</span>
              <span>Date</span>
              <span>Ambassador</span>
              <span className="text-right">Engaged</span>
              <span className="text-right">Sold</span>
              {showStatusCol ? <span className="text-right">Status</span> : null}
            </div>
          </div>
          {windowed.map((r, idx) => (
            <RecapCompactRow
              key={r.uuid}
              recap={r}
              href={recapHref(r, statusFilter, activationFilter, returnFilters)}
              selected={selectedIds.has(r.id)}
              focused={focusedId === r.uuid}
              linkRef={focusedId === r.uuid ? focusedLinkRef : undefined}
              selectMode={selectMode}
              onToggleSelect={() => onToggleSelected(r.id)}
              forceApproved={justApprovedIds.has(r.id)}
              onOpenRecap={onOpenRecap}
              deferPaint={idx >= 16}
              eventAddress={addressByUuid[r.uuid] ?? null}
              brandName={brandDisplayName}
              showStatusCol={showStatusCol}
              needsEyesWhy={needsEyesWhyText(
                isClient ? null : triageById?.get(r.id),
              )}
            />
          ))}
        </div>
      </div>
      {listFooter}
      </>
    );
  }

  return (
    <>
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
      {windowed.map((r) => (
        <RecapCardComponent
          key={r.uuid}
          recap={r}
          brandName={brandDisplayName}
          eventAddress={addressByUuid[r.uuid] ?? null}
          activePipeline={pipeline}
          linkRef={focusedId === r.uuid ? focusedLinkRef : undefined}
          selected={selectedIds.has(r.id)}
          onToggleSelect={() => onToggleSelected(r.id)}
          selectMode={selectMode}
          showSla={pipeline === "needs_review"}
          href={recapHref(r, statusFilter, activationFilter, returnFilters)}
          forceApproved={justApprovedIds.has(r.id)}
          onShare={setShareTarget}
          onPushToPlan={plansOn ? setPlanTarget : null}
          onOpenRecap={onOpenRecap}
          reviewFlags={reviewFlagsById?.get(r.id)}
          merchandisingSignals={isClient ? null : merchSignalsById?.get(r.id)}
          needsEyesWhy={needsEyesWhyText(
            isClient ? null : triageById?.get(r.id),
          )}
          onOpenRequest={(reqUuid) =>
            navigate(`/request/view/${reqUuid}`, {
              state: { from: "/recaps/list" },
            })
          }
        />
      ))}
    </div>
    {listFooter}
    {shareTarget?.shareToken && (
      <Suspense fallback={null}>
        <ShareRecapModal
          recapId={shareTarget.id}
          kind={shareTarget.kind}
          shareToken={shareTarget.shareToken}
          recapName={
            isClient
              ? formatClientSafeRecapTitle(shareTarget.name, {
                  brandName: brandDisplayName,
                  retailerName:
                    shareTarget.retailerName && shareTarget.retailerName !== "—"
                      ? shareTarget.retailerName
                      : null,
                }) || shareTarget.name
              : shareTarget.name
          }
          onClose={() => setShareTarget(null)}
        />
      </Suspense>
    )}
    {planTarget && (
      <Suspense fallback={null}>
        <PushToPlanSheet
          open
          onOpenChange={(next) => {
            if (!next) setPlanTarget(null);
          }}
          recapId={planTarget.id}
          kind={planTarget.kind}
          recapName={planTarget.name}
        />
      </Suspense>
    )}
    </>
  );
};

export const RecapsListInner: React.FC<RecapsListInnerSharedProps> = ({
  search,
  retailerFilter,
  stateFilter,
  rmmFilter,
  baName,
  statusFilter,
  activationFilter,
  dateFrom,
  dateTo,
  sortKey,
  onMeta,
  onVisibleRecapsChange,
  onShownChange,
  onTriageBaseRecapsChange,
  selectedIds,
  onToggleSelected,
  selectMode,
  queueEmpty,
  filterChips,
  onClearFilters,
  onShowAllDates,
  justApprovedIds,
  refreshKey,
  density,
  focusedId,
  focusedLinkRef,
  needsStoreMap,
  targetPage,
  onPageChange,
  returnFilters,
  onOpenRecap,
  reviewFlagsById,
  triageFilter = "all",
  triageReasonBucket = "all",
  triageById,
  merchSignalsById,
  unlistedSkusOnly = false,
  mapLegacyNode,
  mapCustomNode,
  RecapCardComponent,
}) => {
  const { tenantId } = useAuthStore();
  // Client view (an Ignite admin toggled into client mode, or a genuine
  // client login) must NOT see unapproved drafts — only approved recaps.
  // We ask the server for approved-only by passing `approved: true` in
  // the filters when in client mode. The admin/RMM view passes no
  // `approved` filter so it still sees drafts. The backend independently
  // forces approved-only for genuine client logins, so this is the
  // belt-and-suspenders frontend half for the admin-side "Client view"
  // toggle (which the server can't distinguish from a normal admin).
  const { isClient } = useSparkRole();
  const pipeline = statusFilter === "draft" ? "needs_review" : statusFilter;
  const searchQ = search.trim() || null;
  const [baNameQuery, setBaNameQuery] = useState(baName.trim());
  const [shareTarget, setShareTarget] = useState<Recap | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setBaNameQuery(baName.trim()), 250);
    return () => window.clearTimeout(t);
  }, [baName]);
  const listFilters = useMemo(
    () =>
      tenantId
        ? recapListServerFilters({
            tenantId,
            isClient,
            statusFilter,
            rmmFilter,
            baName: baNameQuery,
            retailerFilter,
            stateFilter,
            dateFrom,
            dateTo,
            activationFilter,
          })
        : null,
    [
      tenantId,
      isClient,
      statusFilter,
      rmmFilter,
      baNameQuery,
      retailerFilter,
      stateFilter,
      dateFrom,
      dateTo,
      activationFilter,
    ],
  );
  const customListFilters = useMemo(
    () =>
      listFilters
        ? { ...listFilters, needsStoreMap: needsStoreMap || null }
        : null,
    [listFilters, needsStoreMap],
  );
  const unifiedPage1 = unifiedRecapsPageVariables(null);
  const environment = useRelayEnvironment();
  const listFetchPolicy: RecapsListFetchPolicy =
    refreshKey === 0 ? "store-or-network" : "network-only";

  const legacyVars = {
    first: unifiedPage1.legacy.first,
    after: unifiedPage1.legacy.after,
    q: searchQ,
    filters: listFilters,
  };
  const customVars = {
    first: unifiedPage1.custom.first,
    after: unifiedPage1.custom.after,
    q: searchQ,
    filters: customListFilters,
  };
  const fetchedRest: RecapsListFetchedBaseProps = {
    search,
    retailerFilter,
    stateFilter,
    rmmFilter,
    baName,
    baNameQuery,
    statusFilter,
    activationFilter,
    dateFrom,
    dateTo,
    sortKey,
    onMeta,
    onVisibleRecapsChange,
    onShownChange,
    onTriageBaseRecapsChange,
    selectedIds,
    onToggleSelected,
    selectMode,
    queueEmpty,
    filterChips,
    onClearFilters,
    onShowAllDates,
    justApprovedIds,
    refreshKey,
    density,
    focusedId,
    focusedLinkRef,
    needsStoreMap,
    searchQ,
    listFilters,
    customListFilters,
    pipeline,
    isClient,
    tenantId,
    environment,
    shareTarget,
    setShareTarget,
    targetPage,
    onPageChange,
    returnFilters,
    onOpenRecap,
    reviewFlagsById,
    triageFilter,
    triageReasonBucket,
    triageById,
    merchSignalsById,
    unlistedSkusOnly,
    mapLegacyNode,
    mapCustomNode,
    RecapCardComponent,
  };

  return (
    <RecapsKindsResolver
      tenantId={tenantId || null}
      refreshKey={refreshKey}
      environment={environment}
    >
      {({ hasLegacy: enableLegacy, hasCustom: enableCustom }) => {
        if (enableLegacy && enableCustom) {
          return (
            <RecapsBothLive
              legacyVariables={legacyVars}
              customVariables={customVars}
              fetchPolicy={listFetchPolicy}
              fetchKey={refreshKey}
              {...fetchedRest}
            />
          );
        }
        if (enableLegacy) {
          return (
            <RecapsLegacyGate
              enabled
              variables={legacyVars}
              fetchPolicy={listFetchPolicy}
              fetchKey={refreshKey}
            >
              {(data) => (
                <RecapsListFetched
                  data={data}
                  customData={EMPTY_CUSTOM_PAGE}
                  enableLegacy
                  enableCustom={false}
                  {...fetchedRest}
                />
              )}
            </RecapsLegacyGate>
          );
        }
        if (enableCustom) {
          return (
            <RecapsCustomGate
              enabled
              variables={customVars}
              fetchPolicy={listFetchPolicy}
              fetchKey={refreshKey}
            >
              {(customData) => (
                <RecapsListFetched
                  data={EMPTY_LEGACY_PAGE}
                  customData={customData}
                  enableLegacy={false}
                  enableCustom
                  {...fetchedRest}
                />
              )}
            </RecapsCustomGate>
          );
        }
        return (
          <RecapsListFetched
            data={EMPTY_LEGACY_PAGE}
            customData={EMPTY_CUSTOM_PAGE}
            enableLegacy={false}
            enableCustom={false}
            {...fetchedRest}
          />
        );
      }}
    </RecapsKindsResolver>
  );
};

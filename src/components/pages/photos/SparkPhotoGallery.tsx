import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link, useSearchParams } from "react-router";
import { Check, ChevronLeft, ChevronRight, Columns2, Download, FileDown, Layers, LayoutGrid, Link2, Maximize2, MoreHorizontal, Pin, SlidersHorizontal, X } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkHubTabs from "@/shared/SparkHubTabs";
import {
  LAYER_PRIORITY,
  useDismissableLayer,
  useEscapeClose,
} from "@/hooks/useEscapeClose";
import { tenantLogoCandidates } from "@/layout/tenantLogo";
import {
  copyOrDownloadBrandedCard,
  downloadBrandedCard,
  type PhotoCollageAspect,
  type PhotoCollageCardSpec,
} from "@/shared/copyBrandedCard";

const PhotoLightbox = lazy(() =>
  import("@/shared/PhotoLightbox").then((m) => ({ default: m.PhotoLightbox })),
);
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { LikeBurst } from "@/motion/LikeBurst";
import { LeafTabs } from "@/motion/LeafTabs";
import { InkSwitch } from "@/motion/InkSwitch";
import { PHOTOS_HUB_TABS, recapsHubTabsFor } from "@/shared/sparkHubNav";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { TenantPhotoGalleryQuery } from "@/api/queries/TenantPhotoGalleryQuery";
import type { TenantPhotoGalleryQuery as QueryType } from "@api/queries/__generated__/TenantPhotoGalleryQuery.graphql";
import { CreatePhotoAlbumShareLinkMutation } from "@/api/mutations/DataPortabilityMutations";
import type { DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation as CreateAlbumType } from "@api/mutations/__generated__/DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation.graphql";
import { PitchDeckMutationsTogglePinMutation } from "@/api/mutations/PitchDeckMutations";
import type { PitchDeckMutationsTogglePinMutation as TogglePinType } from "@api/mutations/__generated__/PitchDeckMutationsTogglePinMutation.graphql";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import {
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { directThumbUrl } from "@/utils/thumb";
import { clientOrigin, photoAlbumPublicUrl } from "@/utils/publicHosts";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import {
  DATE_RANGES,
  DECK_LAYOUTS,
  fallBackToAll,
  moveOrderedPhoto,
  photoCaption,
  photoFileName,
  rangeDates,
  selectManyOrderedPhotos,
  storeLabel,
  summarizeDeckSelection,
  toggleOrderedPhoto,
  type DateRangeKey,
  type DeckLayout,
  type DeckTheme,
  type GalleryPhoto,
  type GalleryView,
  type GalleryViewState,
} from "./photoGallery";
import {
  buildPhotoViewShareUrl,
  hasActivePhotoGalleryFilters,
  hydratePhotoLibraryFilters,
  normalizePhotoViewSnapshot,
  parsePhotoViewSearchParams,
  writePhotoViewSearchParams,
  type PhotoViewSnapshot,
} from "./photoViewUrl";
import SavedFilterViews from "@/shared/SavedFilterViews";
import { buildDeckHtml, openDeck } from "./photoDeck";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import {
  EMPTY_OPTIONS,
  isSearching,
  type LibraryFilters,
  type LibraryOptions,
} from "./photoLibrary";
import { AddToDeck, LibraryGrid, LibrarySearchBar } from "./PhotoLibrarySearch";
import useSparkRole from "@/hooks/useSparkRole";

const PAGE_SIZE = 60;

const GALLERY_PINNED_IDS_QUERY = `
  query GalleryPinnedPhotoIds {
    photoWall(pinnedOnly: true, first: 200, offset: 0) {
      photos {
        id
      }
    }
  }
`;

const TERRITORY_PHOTO_GALLERY_QUERY = `
  query TerritoryTenantPhotoGalleryQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $state: String
    $states: [String!]
    $chains: [String!]
    $store: String
    $category: String
    $picksOnly: Boolean!
    $first: Int!
    $offset: Int!
  ) {
    tenantPhotoGallery(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      state: $state
      states: $states
      chains: $chains
      store: $store
      category: $category
      picksOnly: $picksOnly
      first: $first
      offset: $offset
    ) {
      total
      categories
      states
      photos {
        id
        url
        category
        recapUuid
        store
        state
        eventDate
        isPick
        caption
      }
    }
  }
`;

type TerritoryPhotoGalleryData = {
  total: number;
  categories: readonly string[];
  states: readonly string[];
  photos: readonly GalleryPhoto[];
};

const GALLERY_VIEW_TABS: readonly { key: GalleryView; label: string }[] = [
  { key: "best", label: "Best photos" },
  { key: "all", label: "All photos" },
];

const fieldStyle: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-surface)",
  color: "var(--spark-text)",
  borderRadius: 8,
  padding: "5px 9px",
  fontSize: 13,
  minHeight: 34,
};

function formatPhotoStoreState(
  p: Pick<GalleryPhoto, "store" | "state">,
): string {
  const store = storeLabel(p.store);
  const state = p.state.trim();
  if (store && state) {
    const escaped = state.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:,|\\s)${escaped}$`, "i").test(store)
      ? store
      : `${store}, ${state}`;
  }
  return store || state;
}

function formatPhotoShortDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

type Filters = {
  range: DateRangeKey;
  state: string;
  category: string;
  store: string;
};

const PhotoGridSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Loading photos" className="space-y-3">
    <div className="flex items-center justify-between">
      <div className="skeleton-block" style={{ height: 14, width: 140 }} />
      <div className="skeleton-block" style={{ height: 14, width: 100 }} />
    </div>
    <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
      {Array.from({ length: 10 }, (_, idx) => (
        <div key={idx} className="space-y-1.5">
          <div
            className="skeleton-block w-full aspect-[4/3]"
            style={{ borderRadius: 12 }}
          />
          <div className="skeleton-block" style={{ height: 12, width: "68%" }} />
          <div className="skeleton-block" style={{ height: 11, width: "48%" }} />
        </div>
      ))}
    </div>
  </div>
);

const Grid: React.FC<{
  tenantId: string;
  filters: Filters;
  view: GalleryViewState;
  onNoBestPhotos: () => void;
  page: number;
  onPage: (p: number) => void;
  onChoices: (c: { categories: readonly string[]; states: readonly string[] }) => void;
  selected: Map<string, GalleryPhoto>;
  onToggle: (p: GalleryPhoto) => void;
  onSelectMany: (photos: readonly GalleryPhoto[], on: boolean) => void;
  onPreview: (photos: readonly GalleryPhoto[], index: number) => void;
  pinnedIds: ReadonlySet<string>;
  pinningPhotoIds: ReadonlySet<string>;
  onTogglePin: (p: GalleryPhoto) => void;
}> = ({
  tenantId,
  filters,
  view,
  onNoBestPhotos,
  page,
  onPage,
  onChoices,
  selected,
  onToggle,
  onSelectMany,
  onPreview,
  pinnedIds,
  pinningPhotoIds,
  onTogglePin,
}) => {
  const dates = useMemo(() => rangeDates(filters.range), [filters.range]);
  const data = useLazyLoadQuery<QueryType>(
    TenantPhotoGalleryQuery,
    {
      tenantId,
      startDate: dates.startDate,
      endDate: dates.endDate,
      state: filters.state || null,
      category: filters.category || null,
      store: filters.store || null,
      picksOnly: view.view === "best",
      first: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    },
    { fetchPolicy: "store-and-network" },
  );
  const g = data.tenantPhotoGallery;
  useEffect(() => {
    onChoices({ categories: g.categories, states: g.states });
    // Choices only change when the window does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.categories.join("|"), g.states.join("|")]);

  // Nothing picked yet for these filters and nobody asked for best photos:
  // show everything rather than an empty page.
  const fallBack = fallBackToAll(view, g.total, page);
  useEffect(() => {
    if (fallBack) onNoBestPhotos();
  }, [fallBack, onNoBestPhotos]);
  if (fallBack) return null;

  if (g.total === 0) {
    return (
      <SparkEmptyState
        illustration="photos"
        title={view.view === "best" ? "No best photos match." : "No photos match."}
        body={
          view.view === "best"
            ? "Best photos are picked once a recap is approved. Choose All photos to see everything, or try a wider date range."
            : "Photos appear here once a recap is approved. Try a wider date range or clear the filters."
        }
      />
    );
  }

  const pages = Math.ceil(g.total / PAGE_SIZE);
  const allOnPage = g.photos.length > 0 && g.photos.every((p) => selected.has(p.id));

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3 text-sm">
        <span style={{ color: "var(--spark-text-meta)" }}>
          {g.total.toLocaleString("en-US")} {view.view === "best" ? "best " : ""}photo
          {g.total === 1 ? "" : "s"}
          {pages > 1 ? ` · page ${page + 1} of ${pages}` : ""}
        </span>
        <button
          type="button"
          className="underline cursor-pointer"
          style={{ color: "var(--spark-text-secondary)" }}
          onClick={() => onSelectMany(g.photos, !allOnPage)}
        >
          {allOnPage ? "Clear this page" : "Select this page"}
        </button>
      </div>
      <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 list-none p-0 m-0">
        {g.photos.map((p, idx) => {
          const on = selected.has(p.id);
          const isPinned = pinnedIds.has(p.id);
          const isPinning = pinningPhotoIds.has(p.id);
          const storeState = formatPhotoStoreState(p);
          const dateLabel = formatPhotoShortDate(p.eventDate);
          const fullTitle = [photoCaption(p), p.category, p.caption]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={p.id} className={idx >= 10 ? "group spark-cv-card" : "group"}>
              <div
                className="relative overflow-hidden"
                style={{
                  borderRadius: 12,
                  border: on
                    ? "2px solid var(--spark-text)"
                    : "1px solid var(--spark-hairline, var(--spark-border))",
                  background: "var(--spark-surface-2)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onPreview(g.photos, idx)}
                  aria-label={`Inspect photo: ${p.caption || p.category || "field photo"}`}
                  className="block w-full text-left cursor-zoom-in"
                >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    preferDirectThumb
                    eager={idx < 12}
                    alt={p.caption || p.category || "Field photo"}
                    className="w-full aspect-[4/3]"
                    imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <span
                    aria-hidden
                    className="absolute bottom-2 right-2 w-7 h-7 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{
                      background: "rgba(20, 22, 15, 0.72)",
                      color: "#ffffff",
                    }}
                  >
                    <Maximize2 size={13} strokeWidth={2} />
                  </span>
                </button>
                <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                  <div className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <CopyBrandedCardButton
                      variant="overlay"
                      card={{
                        kind: "field-photo",
                        photoUrl: p.url,
                        fallbackPhotoUrl: directThumbUrl(p.url, 800),
                        title: photoCaption(p) || p.category || "Field activation",
                        subtitle: p.category || null,
                        caption: p.caption || null,
                        badge: p.isPick ? "Best photo" : null,
                      }}
                    />
                  </div>
                  <LikeBurst active={isPinned} className="rounded-full">
                    <button
                      type="button"
                      disabled={isPinning}
                      aria-pressed={isPinned}
                      aria-label={
                        isPinned
                          ? `Unpin photo from Buyer Pitch Deck: ${photoCaption(p) || p.category || "field photo"}`
                          : `Pin photo for Buyer Pitch Deck: ${photoCaption(p) || p.category || "field photo"}`
                      }
                      title={isPinned ? "Pinned for Buyer Deck (click to unpin)" : "Pin for Deck"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin(p);
                      }}
                      className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition disabled:opacity-60 active:scale-[0.96] ${
                        isPinned
                          ? "opacity-100"
                          : "opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus:opacity-100"
                      }`}
                      style={
                        isPinned
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                              border: "1px solid var(--spark-lime)",
                            }
                          : {
                              background: "rgba(15, 19, 16, 0.76)",
                              color: "#f6f6f2",
                              border: "1px solid rgba(255, 255, 255, 0.24)",
                              backdropFilter: "blur(6px)",
                            }
                      }
                    >
                      <Pin size={12.5} strokeWidth={2.1} aria-hidden />
                    </button>
                  </LikeBurst>
                </div>
                <LikeBurst
                  active={on}
                  className={`absolute top-2 left-2 z-10 rounded-lg transition-opacity ${
                    on || selected.size > 0
                      ? "opacity-100"
                      : "opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-within:opacity-100"
                  }`}
                >
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg cursor-pointer transition"
                    style={{
                      background: on ? "var(--spark-lime)" : "rgba(255, 255, 255, 0.92)",
                      border: on
                        ? "1px solid var(--spark-lime)"
                        : "1px solid rgba(20, 22, 15, 0.18)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => onToggle(p)}
                      aria-label={`Select photo: ${p.category || "field photo"}, ${photoCaption(p)}`}
                      className="sr-only"
                    />
                    {on ? (
                      <Check size={14} strokeWidth={2.5} style={{ color: "var(--spark-on-accent)" }} />
                    ) : (
                      <span
                        aria-hidden
                        className="w-3.5 h-3.5 rounded-[4px]"
                        style={{ border: "1.5px solid rgba(20, 22, 15, 0.45)" }}
                      />
                    )}
                  </label>
                </LikeBurst>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 min-w-0">
                <p
                  className="text-xs font-medium truncate m-0"
                  style={{ color: "var(--spark-text)" }}
                  title={fullTitle}
                >
                  {storeState || p.category || "Field photo"}
                </p>
                {dateLabel ? (
                  <span
                    className="shrink-0 text-[11px] tab-num whitespace-nowrap"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {dateLabel}
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2 min-w-0 text-[11px] opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                <span
                  className="truncate px-1.5 py-0.5 rounded"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-meta)",
                  }}
                  title={p.caption || p.category}
                >
                  {p.category || "Field photo"}
                  {p.isPick && view.view === "all" ? " · Best" : ""}
                </span>
                <Link
                  to={`/recap/view-custom/${p.recapUuid}`}
                  style={{ color: "var(--spark-text-secondary)" }}
                  className="shrink-0 hover:underline whitespace-nowrap"
                >
                  Open recap
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <div className="flex items-center justify-center gap-3 mt-6 text-sm">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => onPage(page - 1)}
            className="px-3 py-1.5 rounded-xl disabled:opacity-40"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            ← Newer
          </button>
          <button
            type="button"
            disabled={page + 1 >= pages}
            onClick={() => onPage(page + 1)}
            className="px-3 py-1.5 rounded-xl disabled:opacity-40"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            Older →
          </button>
        </div>
      ) : null}
    </>
  );
};

const TerritoryPhotoGrid: React.FC<{
  tenantId: string;
  filters: Filters;
  scope: ActiveTerritoryScope;
  view: GalleryViewState;
  onNoBestPhotos: () => void;
  onResetToNational: () => void;
  page: number;
  onPage: (p: number) => void;
  onChoices: (c: { categories: readonly string[]; states: readonly string[] }) => void;
  selected: Map<string, GalleryPhoto>;
  onToggle: (p: GalleryPhoto) => void;
  onSelectMany: (photos: readonly GalleryPhoto[], on: boolean) => void;
  onPreview: (photos: readonly GalleryPhoto[], index: number) => void;
  pinnedIds: ReadonlySet<string>;
  pinningPhotoIds: ReadonlySet<string>;
  onTogglePin: (p: GalleryPhoto) => void;
}> = ({
  tenantId,
  filters,
  scope,
  view,
  onNoBestPhotos,
  onResetToNational,
  page,
  onPage,
  onChoices,
  selected,
  onToggle,
  onSelectMany,
  onPreview,
  pinnedIds,
  pinningPhotoIds,
  onTogglePin,
}) => {
  const dates = useMemo(() => rangeDates(filters.range), [filters.range]);
  const [gallery, setGallery] = useState<TerritoryPhotoGalleryData | null>(null);
  const [loading, setLoading] = useState(true);
  const reqSeqRef = useRef(0);
  const statesKey = scope.states.join(",");
  const chainsKey = scope.chains.join(",");

  useEffect(() => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    executeAuthenticatedGraphQL<{
      tenantPhotoGallery?: TerritoryPhotoGalleryData | null;
    }>(
      TERRITORY_PHOTO_GALLERY_QUERY,
      {
        tenantId,
        startDate: dates.startDate,
        endDate: dates.endDate,
        state: filters.state || null,
        states: filters.state
          ? [filters.state]
          : scope.states.length
            ? scope.states
            : null,
        chains: scope.chains.length ? scope.chains : null,
        store: filters.store || null,
        category: filters.category || null,
        picksOnly: view.view === "best",
        first: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      },
      { operationKind: "query" },
    )
      .then((res) => {
        if (reqSeqRef.current !== seq) return;
        const next = res.data?.tenantPhotoGallery ?? {
          total: 0,
          categories: [],
          states: [],
          photos: [],
        };
        setGallery(next);
        setLoading(false);
      })
      .catch(() => {
        if (reqSeqRef.current !== seq) return;
        setGallery({ total: 0, categories: [], states: [], photos: [] });
        setLoading(false);
      });
    // statesKey / chainsKey capture array values stably.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tenantId,
    dates.startDate,
    dates.endDate,
    filters.state,
    filters.store,
    filters.category,
    statesKey,
    chainsKey,
    view.view,
    page,
  ]);

  const categoriesKey = (gallery?.categories ?? []).join("|");
  const availableStatesKey = (gallery?.states ?? []).join("|");
  useEffect(() => {
    if (!gallery) return;
    onChoices({ categories: gallery.categories, states: gallery.states });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoriesKey, availableStatesKey]);

  const fallBack = gallery ? fallBackToAll(view, gallery.total, page) : false;
  useEffect(() => {
    if (fallBack) onNoBestPhotos();
  }, [fallBack, onNoBestPhotos]);

  if (!gallery && loading) {
    return <PhotoGridSkeleton />;
  }

  const g = gallery ?? { total: 0, categories: [], states: [], photos: [] };
  const visiblePhotos = g.photos;

  if (fallBack) return null;

  if (g.total === 0 || visiblePhotos.length === 0) {
    return (
      <SparkEmptyState
        illustration="photos"
        title={
          view.view === "best"
            ? `No best photos in ${scope.summaryLabel || "My Territory"}.`
            : `No photos in ${scope.summaryLabel || "My Territory"}.`
        }
        body="Switch to All National to view approved photos outside your pinned territory, or try a wider date range."
        action={
          <button
            type="button"
            onClick={onResetToNational}
            className="spark-btn-ghost"
          >
            Switch to All National
          </button>
        }
      />
    );
  }

  const totalDisplay = g.total;
  const pages = Math.ceil(g.total / PAGE_SIZE);
  const allOnPage =
    visiblePhotos.length > 0 && visiblePhotos.every((p) => selected.has(p.id));

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3 text-sm">
        <span style={{ color: "var(--spark-text-meta)" }}>
          {totalDisplay.toLocaleString("en-US")}{" "}
          {view.view === "best" ? "best " : ""}photo
          {totalDisplay === 1 ? "" : "s"}
          {pages > 1 ? ` · page ${page + 1} of ${pages}` : ""}
        </span>
        <button
          type="button"
          className="underline cursor-pointer"
          style={{ color: "var(--spark-text-secondary)" }}
          onClick={() => onSelectMany(visiblePhotos, !allOnPage)}
        >
          {allOnPage ? "Clear this page" : "Select this page"}
        </button>
      </div>
      <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 list-none p-0 m-0">
        {visiblePhotos.map((p, idx) => {
          const on = selected.has(p.id);
          const isPinned = pinnedIds.has(p.id);
          const isPinning = pinningPhotoIds.has(p.id);
          const storeState = formatPhotoStoreState(p);
          const dateLabel = formatPhotoShortDate(p.eventDate);
          const fullTitle = [photoCaption(p), p.category, p.caption]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={p.id} className={idx >= 10 ? "group spark-cv-card" : "group"}>
              <div
                className="relative overflow-hidden"
                style={{
                  borderRadius: 12,
                  border: on
                    ? "2px solid var(--spark-text)"
                    : "1px solid var(--spark-hairline, var(--spark-border))",
                  background: "var(--spark-surface-2)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onPreview(visiblePhotos, idx)}
                  aria-label={`Inspect photo: ${p.caption || p.category || "field photo"}`}
                  className="block w-full text-left cursor-zoom-in"
                >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    preferDirectThumb
                    eager={idx < 12}
                    alt={p.caption || p.category || "Field photo"}
                    className="w-full aspect-[4/3]"
                    imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <span
                    aria-hidden
                    className="absolute bottom-2 right-2 w-7 h-7 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{
                      background: "rgba(20, 22, 15, 0.72)",
                      color: "#ffffff",
                    }}
                  >
                    <Maximize2 size={13} strokeWidth={2} />
                  </span>
                </button>
                <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                  <div className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <CopyBrandedCardButton
                      variant="overlay"
                      card={{
                        kind: "field-photo",
                        photoUrl: p.url,
                        fallbackPhotoUrl: directThumbUrl(p.url, 800),
                        title: photoCaption(p) || p.category || "Field activation",
                        subtitle: p.category || null,
                        caption: p.caption || null,
                        badge: p.isPick ? "Best photo" : null,
                      }}
                    />
                  </div>
                  <LikeBurst active={isPinned} className="rounded-full">
                    <button
                      type="button"
                      disabled={isPinning}
                      aria-pressed={isPinned}
                      aria-label={
                        isPinned
                          ? `Unpin photo from Buyer Pitch Deck: ${photoCaption(p) || p.category || "field photo"}`
                          : `Pin photo for Buyer Pitch Deck: ${photoCaption(p) || p.category || "field photo"}`
                      }
                      title={isPinned ? "Pinned for Buyer Deck (click to unpin)" : "Pin for Deck"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin(p);
                      }}
                      className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition disabled:opacity-60 active:scale-[0.96] ${
                        isPinned
                          ? "opacity-100"
                          : "opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus:opacity-100"
                      }`}
                      style={
                        isPinned
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                              border: "1px solid var(--spark-lime)",
                            }
                          : {
                              background: "rgba(15, 19, 16, 0.76)",
                              color: "#f6f6f2",
                              border: "1px solid rgba(255, 255, 255, 0.24)",
                              backdropFilter: "blur(6px)",
                            }
                      }
                    >
                      <Pin size={12.5} strokeWidth={2.1} aria-hidden />
                    </button>
                  </LikeBurst>
                </div>
                <LikeBurst
                  active={on}
                  className={`absolute top-2 left-2 z-10 rounded-lg transition-opacity ${
                    on || selected.size > 0
                      ? "opacity-100"
                      : "opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-within:opacity-100"
                  }`}
                >
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg cursor-pointer transition"
                    style={{
                      background: on ? "var(--spark-lime)" : "rgba(255, 255, 255, 0.92)",
                      border: on
                        ? "1px solid var(--spark-lime)"
                        : "1px solid rgba(20, 22, 15, 0.18)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => onToggle(p)}
                      aria-label={`Select photo: ${p.category || "field photo"}, ${photoCaption(p)}`}
                      className="sr-only"
                    />
                    {on ? (
                      <Check size={14} strokeWidth={2.5} style={{ color: "var(--spark-on-accent)" }} />
                    ) : (
                      <span
                        aria-hidden
                        className="w-3.5 h-3.5 rounded-[4px]"
                        style={{ border: "1.5px solid rgba(20, 22, 15, 0.45)" }}
                      />
                    )}
                  </label>
                </LikeBurst>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 min-w-0">
                <p
                  className="text-xs font-medium truncate m-0"
                  style={{ color: "var(--spark-text)" }}
                  title={fullTitle}
                >
                  {storeState || p.category || "Field photo"}
                </p>
                {dateLabel ? (
                  <span
                    className="shrink-0 text-[11px] tab-num whitespace-nowrap"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {dateLabel}
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2 min-w-0 text-[11px] opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                <span
                  className="truncate px-1.5 py-0.5 rounded"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-meta)",
                  }}
                  title={p.caption || p.category}
                >
                  {p.category || "Field photo"}
                  {p.isPick && view.view === "all" ? " · Best" : ""}
                </span>
                <Link
                  to={`/recap/view-custom/${p.recapUuid}`}
                  style={{ color: "var(--spark-text-secondary)" }}
                  className="shrink-0 hover:underline whitespace-nowrap"
                >
                  Open recap
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <div className="flex items-center justify-center gap-3 mt-6 text-sm">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => onPage(page - 1)}
            className="px-3 py-1.5 rounded-xl disabled:opacity-40"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            ← Newer
          </button>
          <button
            type="button"
            disabled={page + 1 >= pages}
            onClick={() => onPage(page + 1)}
            className="px-3 py-1.5 rounded-xl disabled:opacity-40"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            Older →
          </button>
        </div>
      ) : null}
    </>
  );
};

/**
 * Every approved field photo for the brand in one place: search in plain
 * words or by tag, filter, select in a tactile bottom filmstrip dock,
 * reorder lead shots, download as a zip, or export an editorial buyer lookbook.
 */
const SparkPhotoGallery: React.FC = () => {
  const { tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { isAdmin, isClient } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const resetToNational = useCallback(() => setMode("national"), [setMode]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialSnap] = useState<PhotoViewSnapshot>(() =>
    parsePhotoViewSearchParams(searchParams),
  );
  const lastWrittenSearchRef = useRef<string>(searchParams.toString());

  const [library, setLibrary] = useState<LibraryFilters>(() =>
    hydratePhotoLibraryFilters(initialSnap.library),
  );
  const [libraryOptions, setLibraryOptions] = useState<LibraryOptions>(EMPTY_OPTIONS);
  const [includePending, setIncludePending] = useState(
    () => Boolean(initialSnap.includePending),
  );
  const [isFilterPending, startFilterTransition] = useTransition();
  const searching = isSearching(library);
  const changeLibrary = (next: LibraryFilters) => {
    startFilterTransition(() => {
      setLibrary(next);
      setPage(0);
    });
  };
  const [filters, setFilters] = useState<Filters>(() => ({
    range: initialSnap.range,
    state: initialSnap.state,
    category: initialSnap.category,
    store: initialSnap.store,
  }));
  const [storeDraft, setStoreDraft] = useState(() => initialSnap.store);
  const [page, setPage] = useState(0);
  const [view, setView] = useState<GalleryViewState>(() => ({
    view: initialSnap.view,
    chosen: Boolean(initialSnap.viewChosen),
  }));
  const [noBestNote, setNoBestNote] = useState(false);
  const showAll = useCallback(() => {
    setView({ view: "all", chosen: false });
    setNoBestNote(true);
  }, []);
  const chooseView = (next: GalleryViewState["view"]) => {
    startFilterTransition(() => {
      setView({ view: next, chosen: true });
      setNoBestNote(false);
      setPage(0);
    });
  };

  const currentViewSnapshot = useMemo<PhotoViewSnapshot>(
    () => ({
      range: filters.range,
      state: filters.state,
      category: filters.category,
      store: filters.store,
      view: view.view,
      viewChosen: view.chosen,
      includePending: isAdmin ? includePending : false,
      library: isSearching(library) ? library : undefined,
    }),
    [filters, view, isAdmin, includePending, library],
  );

  // Sync local filter changes into the URL so any filtered view can be copied
  // or bookmarked directly.
  useEffect(() => {
    const nextParams = writePhotoViewSearchParams(
      searchParams,
      currentViewSnapshot,
    );
    const nextStr = nextParams.toString();
    if (nextStr !== searchParams.toString()) {
      lastWrittenSearchRef.current = nextStr;
      setSearchParams(nextParams, { replace: true });
    }
  }, [currentViewSnapshot, searchParams, setSearchParams]);

  // Apply external URL navigations (e.g. clicking a shared permalink or
  // Back/Forward) without colliding with local edits.
  useEffect(() => {
    const currentStr = searchParams.toString();
    if (currentStr === lastWrittenSearchRef.current) return;
    lastWrittenSearchRef.current = currentStr;
    const parsed = parsePhotoViewSearchParams(searchParams);
    startFilterTransition(() => {
      setFilters({
        range: parsed.range,
        state: parsed.state,
        category: parsed.category,
        store: parsed.store,
      });
      setStoreDraft(parsed.store);
      setView({ view: parsed.view, chosen: Boolean(parsed.viewChosen) });
      setNoBestNote(false);
      setIncludePending(isAdmin ? Boolean(parsed.includePending) : false);
      setLibrary(hydratePhotoLibraryFilters(parsed.library));
      setPage(0);
    });
  }, [searchParams, isAdmin]);

  const applyPhotoViewSnapshot = useCallback(
    (snap: PhotoViewSnapshot) => {
      const normalized = normalizePhotoViewSnapshot(snap);
      startFilterTransition(() => {
        setFilters({
          range: normalized.range,
          state: normalized.state,
          category: normalized.category,
          store: normalized.store,
        });
        setStoreDraft(normalized.store);
        setView({
          view: normalized.view,
          chosen: Boolean(normalized.viewChosen ?? true),
        });
        setNoBestNote(false);
        setIncludePending(isAdmin ? Boolean(normalized.includePending) : false);
        setLibrary(hydratePhotoLibraryFilters(normalized.library));
        setPage(0);
      });
    },
    [isAdmin],
  );

  const buildPhotoShareUrl = useCallback(
    (snap: PhotoViewSnapshot) => {
      const originAndPath =
        typeof window !== "undefined"
          ? `${isClient ? clientOrigin() : window.location.origin}${window.location.pathname}`
          : "/photos";
      return buildPhotoViewShareUrl(originAndPath, searchParams, snap);
    },
    [isClient, searchParams],
  );

  const clearGalleryFilters = useCallback(() => {
    startFilterTransition(() => {
      setFilters({ range: "90", state: "", category: "", store: "" });
      setStoreDraft("");
      setPage(0);
    });
  }, []);
  const [choices, setChoices] = useState<{
    categories: readonly string[];
    states: readonly string[];
  }>({ categories: [], states: [] });

  // Ordered filmstrip array preserves curation order (lead shot #1 = cover hero).
  const [chosen, setChosen] = useState<GalleryPhoto[]>([]);
  const selected = useMemo(
    () => new Map(chosen.map((p) => [p.id, p])),
    [chosen],
  );

  const [preview, setPreview] = useState<{
    photos: readonly GalleryPhoto[];
    index: number;
  } | null>(null);
  const [perPage, setPerPage] = useState<DeckLayout>(4);
  const [deckTheme, setDeckTheme] = useState<DeckTheme>("paper");
  const [includeCover, setIncludeCover] = useState(true);
  const [zipping, setZipping] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  useEscapeClose(compareOpen, () => setCompareOpen(false), {
    priority: LAYER_PRIORITY.SHEET,
    disabled: chosen.length !== 2,
  });
  const [pinningDeck, setPinningDeck] = useState(false);
  const [albumComposerOpen, setAlbumComposerOpen] = useState(false);
  const [albumTitle, setAlbumTitle] = useState("");
  const [albumNote, setAlbumNote] = useState("");
  const albumComposerRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    albumComposerOpen,
    () => setAlbumComposerOpen(false),
    albumComposerRef,
    { priority: LAYER_PRIORITY.POPOVER },
  );
  const [dockMoreOpen, setDockMoreOpen] = useState(false);
  const dockMoreRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    dockMoreOpen,
    () => setDockMoreOpen(false),
    dockMoreRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  const [deckOptionsOpen, setDeckOptionsOpen] = useState(false);
  const deckOptionsRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(
    deckOptionsOpen,
    () => setDeckOptionsOpen(false),
    deckOptionsRef,
    { priority: LAYER_PRIORITY.POPOVER },
  );
  const [collageAspect, setCollageAspect] = useState<PhotoCollageAspect>("landscape");
  const [renderingCollage, setRenderingCollage] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(() => new Set());
  const [pinningPhotoIds, setPinningPhotoIds] = useState<Set<string>>(() => new Set());
  const [commitAlbumShare, sharingAlbum] = useMutation<CreateAlbumType>(
    CreatePhotoAlbumShareLinkMutation,
  );
  const [commitPin] = useMutation<TogglePinType>(
    PitchDeckMutationsTogglePinMutation,
  );

  useEffect(() => {
    if (!tenantId) {
      setPinnedIds(new Set());
      return;
    }
    let cancelled = false;
    executeAuthenticatedGraphQL<{
      photoWall?: { photos?: ReadonlyArray<{ id: string }> } | null;
    }>(GALLERY_PINNED_IDS_QUERY, {}, { operationKind: "query" })
      .then((res) => {
        if (cancelled) return;
        const ids = (res.data?.photoWall?.photos ?? []).map((p) => p.id);
        setPinnedIds(new Set(ids));
      })
      .catch(() => {
        /* non-blocking: local toggle still works */
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const handleTogglePinPhoto = useCallback(
    (photo: GalleryPhoto) => {
      if (pinningPhotoIds.has(photo.id)) return;
      const nextPinned = !pinnedIds.has(photo.id);
      setPinnedIds((prev) => {
        const next = new Set(prev);
        if (nextPinned) next.add(photo.id);
        else next.delete(photo.id);
        return next;
      });
      setPinningPhotoIds((prev) => {
        const next = new Set(prev);
        next.add(photo.id);
        return next;
      });
      commitPin({
        variables: { photoId: photo.id, pinned: nextPinned },
        onCompleted: (res) => {
          setPinningPhotoIds((prev) => {
            const next = new Set(prev);
            next.delete(photo.id);
            return next;
          });
          const out = res.togglePhotoWallPin;
          if (!out?.ok) {
            setPinnedIds((prev) => {
              const next = new Set(prev);
              if (nextPinned) next.delete(photo.id);
              else next.add(photo.id);
              return next;
            });
            showAlert(
              out?.error || "Only store recap photos can be pinned for Buyer Pitch Decks.",
              "warning",
            );
            return;
          }
          setPinnedIds((prev) => {
            const next = new Set(prev);
            if (out.isPinned) next.add(photo.id);
            else next.delete(photo.id);
            return next;
          });
          showAlert(
            out.isPinned
              ? "Pinned for Buyer Pitch Decks."
              : "Removed from pitch-deck pins.",
            "success",
          );
        },
        onError: () => {
          setPinningPhotoIds((prev) => {
            const next = new Set(prev);
            next.delete(photo.id);
            return next;
          });
          setPinnedIds((prev) => {
            const next = new Set(prev);
            if (nextPinned) next.delete(photo.id);
            else next.add(photo.id);
            return next;
          });
          showAlert("Could not update deck pin.", "error");
        },
      });
    },
    [commitPin, pinnedIds, pinningPhotoIds, showAlert],
  );

  const update = (patch: Partial<Filters>) => {
    startFilterTransition(() => {
      setFilters((f) => ({ ...f, ...patch }));
      setPage(0);
    });
  };
  const changePage = useCallback((nextPage: number) => {
    startFilterTransition(() => {
      setPage(nextPage);
    });
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (storeDraft.trim() !== filters.store) update({ store: storeDraft.trim() });
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeDraft]);

  const toggle = useCallback((p: GalleryPhoto) => {
    setChosen((cur) => toggleOrderedPhoto(cur, p));
  }, []);

  const selectMany = useCallback((photos: readonly GalleryPhoto[], on: boolean) => {
    setChosen((cur) => selectManyOrderedPhotos(cur, photos, on));
  }, []);

  const movePhoto = useCallback((id: string, delta: -1 | 1) => {
    setChosen((cur) => moveOrderedPhoto(cur, id, delta));
  }, []);

  const deckSummary = useMemo(
    () => summarizeDeckSelection(chosen, perPage, includeCover),
    [chosen, perPage, includeCover],
  );

  const brandName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);

  const makeDeck = () => {
    const rangeLabel = DATE_RANGES.find((r) => r.key === filters.range)?.label ?? "";
    const ok = openDeck(
      buildDeckHtml({
        title: brandName ? `${brandName} · Field Lookbook` : "Field Execution Lookbook",
        brandName: brandName || "FIELD EXECUTION LOOKBOOK",
        subtitle: [rangeLabel, filters.state, filters.category].filter(Boolean).join(" · "),
        photos: chosen,
        perPage,
        theme: deckTheme,
        includeCover,
      }),
    );
    if (!ok) {
      showAlert(
        "Your browser blocked the deck window. Allow pop-ups for Spark and try again.",
        "error",
      );
    }
  };

  const defaultAlbumTitle = brandName
    ? `${brandName} · Curated Photo Album`
    : "Curated Field Photo Album";

  const openShareAlbumComposer = () => {
    if (chosen.length === 0 || !tenantId) return;
    setAlbumTitle(defaultAlbumTitle);
    setAlbumComposerOpen(true);
  };

  const handleShareAlbum = () => {
    if (sharingAlbum || chosen.length === 0 || !tenantId) return;
    const cleanedTitle = (albumTitle.trim() || defaultAlbumTitle).slice(0, 140);
    const cleanedNote = albumNote.trim().slice(0, 500);
    commitAlbumShare({
      variables: {
        tenantId: String(tenantId),
        title: cleanedTitle,
        photoIds: chosen.map((p) => p.id),
        note: cleanedNote,
      },
      onCompleted: (res) => {
        const out = res.createPhotoAlbumShareLink;
        if (!out?.ok || !out.token) {
          showAlert(out?.message || "Could not create photo album share link.", "error");
          return;
        }
        setAlbumComposerOpen(false);
        setAlbumNote("");
        const url = photoAlbumPublicUrl(out.token);
        void navigator.clipboard
          ?.writeText(url)
          .then(() => {
            showAlert(`Curated photo album link copied (${out.photoCount} photos).`, "success");
          })
          .catch(() => {
            showAlert(`Curated photo album ready: ${url}`, "success");
          });
      },
      onError: () => showAlert("Could not create photo album share link.", "error"),
    });
  };

  const canBuildCollage = chosen.length >= 2 && chosen.length <= 4;

  const handleExportCollage = (mode: "copy" | "download") => {
    if (renderingCollage || !canBuildCollage) return;
    const subtitleParts = [
      deckSummary.uniqueStores > 0
        ? `${deckSummary.uniqueStores} ${deckSummary.uniqueStores === 1 ? "store" : "stores"}`
        : null,
      deckSummary.dateWindowLabel || null,
    ].filter(Boolean);
    const spec: PhotoCollageCardSpec = {
      kind: "photo-collage",
      brandName: brandName || "Brand Partner",
      brandLogoUrl: tenantMeta?.logo ?? null,
      brandLogoCandidates: tenantLogoCandidates({
        requestUrlName: tenantMeta?.requestUrlName,
        tenantSlug,
        image: tenantMeta?.logo,
      }),
      title: brandName ? `${brandName} · Field Highlights` : "Field Activation Highlights",
      subtitle: subtitleParts.join(" · ") || undefined,
      photos: chosen.slice(0, 4).map((p) => ({
        url: p.url,
        fallbackUrl: directThumbUrl(p.url, 800),
        caption: photoCaption(p) || p.category || null,
      })),
      aspect: collageAspect,
    };

    setRenderingCollage(true);
    const task =
      mode === "download"
        ? downloadBrandedCard(spec)
        : copyOrDownloadBrandedCard(spec);
    void task
      .then((res) => {
        showAlert(
          res.outcome === "copied"
            ? "2×2 collage PNG copied to clipboard."
            : "Downloaded 2×2 collage PNG.",
          "success",
        );
      })
      .catch(() => {
        showAlert("Could not generate 2×2 collage PNG.", "error");
      })
      .finally(() => {
        setRenderingCollage(false);
      });
  };

  const handlePinSelectedForDeck = async () => {
    if (pinningDeck || chosen.length === 0) return;
    setPinningDeck(true);
    const newlyPinned: string[] = [];
    try {
      await Promise.all(
        chosen.slice(0, 24).map(
          (p) =>
            new Promise<void>((resolve) => {
              commitPin({
                variables: { photoId: p.id, pinned: true },
                onCompleted: (r) => {
                  if (r.togglePhotoWallPin?.ok) newlyPinned.push(p.id);
                  resolve();
                },
                onError: () => resolve(),
              });
            }),
        ),
      );
      if (newlyPinned.length > 0) {
        setPinnedIds((prev) => {
          const next = new Set(prev);
          for (const id of newlyPinned) next.add(id);
          return next;
        });
      }
      const pinnedOk = newlyPinned.length;
      showAlert(
        pinnedOk > 0
          ? `Pinned ${pinnedOk} photo${pinnedOk === 1 ? "" : "s"} for Buyer Pitch Decks.`
          : "Selected photos could not be pinned (only store recap photos can be pinned).",
        pinnedOk > 0 ? "success" : "warning",
      );
    } finally {
      setPinningDeck(false);
    }
  };

  const downloadZip = async () => {
    if (zipping || chosen.length === 0) return;
    setZipping(true);
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: brandName || tenantSlug,
        store: filters.state || filters.category || "field_gallery",
        fallback: "field_photos",
      });
      const added = await downloadRecapPhotosZip(
        chosen.map((p, i) => ({
          url: p.url,
          name: photoFileName(p, i),
        })),
        zipName,
      );
      if (added === 0) {
        showAlert("None of those photos could be downloaded.", "error");
        return;
      }
      showAlert(
        added === chosen.length
          ? `Downloaded ${added} photo${added === 1 ? "" : "s"}.`
          : `Downloaded ${added} of ${chosen.length} (duplicates or unreachable URLs skipped).`,
        added > 0 ? "success" : "warning",
      );
    } finally {
      setZipping(false);
    }
  };

  return (
    <Layout>
      <div
        className={`space-y-4 w-full max-w-[1600px] spark-scale ${
          chosen.length > 0 ? "pb-56 md:pb-44" : ""
        }`.trim()}
      >
        {!isClient ? (
          <SparkHubTabs
            tabs={recapsHubTabsFor(
              showsMissingRecaps(tenantSlug, tenantMeta?.requestUrlName),
            )}
            ariaLabel="Recaps sections"
          />
        ) : null}
        <SparkHubTabs tabs={PHOTOS_HUB_TABS} ariaLabel="Photo views" />
        <SparkPageHeader
          eyebrow="Recaps · Field gallery"
          title="Photos"
          infoTip="Approved recap photos, best shots first. Search by content, curate an ordered filmstrip, or export an editorial buyer deck."
        />

        <TerritoryScopeBadge
          scope={scope}
          onResetToNational={resetToNational}
        />

        {tenantId ? (
          <LibrarySearchBar
            tenantId={String(tenantId)}
            filters={library}
            options={libraryOptions}
            onFilters={changeLibrary}
            storeDraft={storeDraft}
            onStoreDraftChange={setStoreDraft}
            leadingSlot={
              !searching ? (
                <LeafTabs
                  options={GALLERY_VIEW_TABS}
                  value={view.view}
                  onChange={chooseView}
                  ariaLabel="Which photos to show"
                />
              ) : null
            }
            inlineFiltersSlot={
              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  aria-label="Date range"
                  style={fieldStyle}
                  value={filters.range}
                  onChange={(e) => update({ range: e.target.value as DateRangeKey })}
                >
                  {DATE_RANGES.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
                </select>
                {!searching ? (
                  <>
                    <select
                      aria-label="State"
                      style={fieldStyle}
                      value={filters.state}
                      onChange={(e) => update({ state: e.target.value })}
                    >
                      <option value="">All states</option>
                      {filters.state && !choices.states.includes(filters.state) ? (
                        <option value={filters.state}>{filters.state}</option>
                      ) : null}
                      {choices.states.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Photo type"
                      style={fieldStyle}
                      value={filters.category}
                      onChange={(e) => update({ category: e.target.value })}
                    >
                      <option value="">All photo types</option>
                      {filters.category &&
                      !choices.categories.includes(filters.category) ? (
                        <option value={filters.category}>{filters.category}</option>
                      ) : null}
                      {choices.categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    {hasActivePhotoGalleryFilters(filters) ? (
                      <button
                        type="button"
                        onClick={clearGalleryFilters}
                        className="text-xs underline px-1 cursor-pointer"
                        style={{
                          color: "var(--spark-text-secondary)",
                          background: "none",
                          border: 0,
                        }}
                      >
                        Clear filters
                      </button>
                    ) : null}
                  </>
                ) : null}
                <SavedFilterViews
                  prefsKey={
                    tenantId ? `photoViews:${String(tenantId)}` : "photoViews"
                  }
                  fallbackPrefsKey="photoViews"
                  showInlineChips
                  snapshot={currentViewSnapshot}
                  onApply={applyPhotoViewSnapshot}
                  buildShareUrl={buildPhotoShareUrl}
                  placeholder="e.g. TX H-E-B Endcaps — Last 30d"
                />
              </div>
            }
            extraRowSlot={
              searching && isAdmin ? (
                <div className="px-1">
                  <InkSwitch
                    size="sm"
                    checked={includePending}
                    onChange={(next) => {
                      setIncludePending(next);
                      setPage(0);
                    }}
                    label={
                      <span
                        className="text-xs font-medium"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        Include recaps waiting for approval
                      </span>
                    }
                    ariaLabel="Include recaps waiting for approval"
                  />
                </div>
              ) : null
            }
            statusNote={
              !searching && noBestNote
                ? "No best photos picked for these filters yet, so all photos are shown."
                : null
            }
          />
        ) : null}

        {isFilterPending ? (
          <div className="spark-transition-hairline" aria-hidden />
        ) : null}

        {tenantId ? (
          <Suspense fallback={<PhotoGridSkeleton />}>
            <div className={isFilterPending ? "spark-pending-dim" : undefined}>
            {searching ? (
              <LibraryGrid
                tenantId={String(tenantId)}
                filters={library}
                dates={rangeDates(filters.range)}
                territoryStates={isClient && scope.active ? scope.states : undefined}
                territoryChains={isClient && scope.active ? scope.chains : undefined}
                onResetToNational={resetToNational}
                approvedOnly={!(isAdmin && includePending)}
                picksOnly={false}
                showApproval={isAdmin}
                page={page}
                onPage={changePage}
                onOptions={setLibraryOptions}
                selected={selected}
                onToggle={toggle}
                onSelectMany={selectMany}
                onPreview={(photos, index) => setPreview({ photos, index })}
              />
            ) : isClient && scope.active ? (
              <TerritoryPhotoGrid
                tenantId={String(tenantId)}
                filters={filters}
                scope={scope}
                view={view}
                onNoBestPhotos={showAll}
                onResetToNational={resetToNational}
                page={page}
                onPage={changePage}
                onChoices={setChoices}
                selected={selected}
                onToggle={toggle}
                onSelectMany={selectMany}
                onPreview={(photos, index) => setPreview({ photos, index })}
                pinnedIds={pinnedIds}
                pinningPhotoIds={pinningPhotoIds}
                onTogglePin={handleTogglePinPhoto}
              />
            ) : (
              <Grid
                tenantId={String(tenantId)}
                filters={filters}
                view={view}
                onNoBestPhotos={showAll}
                page={page}
                onPage={changePage}
                onChoices={setChoices}
                selected={selected}
                onToggle={toggle}
                onSelectMany={selectMany}
                onPreview={(photos, index) => setPreview({ photos, index })}
                pinnedIds={pinnedIds}
                pinningPhotoIds={pinningPhotoIds}
                onTogglePin={handleTogglePinPhoto}
              />
            )}
            </div>
          </Suspense>
        ) : (
          <SparkEmptyState
            illustration="photos"
            title="Select a brand workspace"
            body="Choose a client to see its photos."
          />
        )}

        {/* Floating Bottom Filmstrip Selection Dock */}
        {chosen.length > 0 ? (
          <div
            role="region"
            aria-label="Actions for selected photos"
            className="fixed bottom-[4.5rem] md:bottom-4 left-4 right-4 md:left-72 md:right-6 z-40 mx-auto max-w-5xl rounded-2xl p-3 space-y-2.5 spark-fade-in"
            style={{
              background: "rgba(var(--spark-bg-rgb), 0.94)",
              border: "1px solid var(--spark-border)",
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.42)",
              backdropFilter: "saturate(180%) blur(14px)",
              WebkitBackdropFilter: "saturate(180%) blur(14px)",
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap xl:flex-nowrap text-xs">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold tab-num whitespace-nowrap"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <Layers size={12.5} strokeWidth={2} />
                  {deckSummary.photoCount} selected → {deckSummary.slideCount}{" "}
                  {deckSummary.slideCount === 1 ? "slide" : "slides"}
                </span>
                {deckSummary.uniqueStores > 0 ? (
                  <span className="tab-num whitespace-nowrap" style={{ color: "var(--spark-text-meta)" }}>
                    {deckSummary.uniqueStores}{" "}
                    {deckSummary.uniqueStores === 1 ? "store" : "stores"}
                    {deckSummary.uniqueStates > 0
                      ? ` · ${deckSummary.uniqueStates} ${
                          deckSummary.uniqueStates === 1 ? "state" : "states"
                        }`
                      : ""}
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap xl:flex-nowrap shrink-0">
                <div ref={deckOptionsRef} className="relative">
                  <button
                    type="button"
                    data-testid="photo-dock-deck-options-btn"
                    aria-haspopup="dialog"
                    aria-expanded={deckOptionsOpen}
                    onClick={() => {
                      setDockMoreOpen(false);
                      setAlbumComposerOpen(false);
                      setDeckOptionsOpen((v) => !v);
                    }}
                    className="px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90 whitespace-nowrap"
                    style={{
                      border: deckOptionsOpen
                        ? "1px solid var(--spark-lime)"
                        : "1px solid var(--spark-border)",
                      background: deckOptionsOpen ? "var(--spark-surface-2)" : "transparent",
                      color: "var(--spark-text)",
                    }}
                  >
                    <SlidersHorizontal size={13} strokeWidth={1.9} aria-hidden />
                    <span>Deck options</span>
                  </button>
                  {deckOptionsOpen ? (
                    <div
                      role="dialog"
                      aria-label="Deck options"
                      data-testid="photo-dock-deck-options-popover"
                      className="absolute right-0 bottom-full mb-2 w-60 rounded-xl p-3 z-50 space-y-2.5 text-xs"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        boxShadow: "0 14px 32px rgba(0, 0, 0, 0.32)",
                      }}
                    >
                      <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                        <span className="font-medium" style={{ color: "var(--spark-text)" }}>
                          Cover slide
                        </span>
                        <input
                          type="checkbox"
                          checked={includeCover}
                          onChange={(e) => setIncludeCover(e.target.checked)}
                          style={{ accentColor: "var(--spark-lime)" }}
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2">
                        <span className="font-medium" style={{ color: "var(--spark-text-secondary)" }}>
                          Deck theme
                        </span>
                        <select
                          aria-label="Deck theme"
                          style={{ ...fieldStyle, minHeight: 30, padding: "3px 8px", fontSize: 12 }}
                          value={deckTheme}
                          onChange={(e) => setDeckTheme(e.target.value as DeckTheme)}
                        >
                          <option value="paper">Warm paper</option>
                          <option value="dark">Dark gallery</option>
                        </select>
                      </label>

                      <label className="flex items-center justify-between gap-2">
                        <span className="font-medium" style={{ color: "var(--spark-text-secondary)" }}>
                          Per slide
                        </span>
                        <select
                          aria-label="Photos per page"
                          style={{ ...fieldStyle, minHeight: 30, padding: "3px 8px", fontSize: 12 }}
                          value={perPage}
                          onChange={(e) => setPerPage(Number(e.target.value) as DeckLayout)}
                        >
                          {DECK_LAYOUTS.map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={makeDeck}
                  className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer transition hover:opacity-90 whitespace-nowrap"
                  style={{
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }}
                >
                  Build photo deck
                </button>

                <div
                  data-testid="gallery-collage-controls"
                  className="inline-flex items-center gap-1 rounded-xl p-0.5"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface)",
                  }}
                >
                  <button
                    type="button"
                    data-testid="gallery-collage-copy-btn"
                    disabled={renderingCollage || !canBuildCollage}
                    onClick={() => handleExportCollage("copy")}
                    title={
                      canBuildCollage
                        ? `Copy ${chosen.length}-photo highlight collage PNG (${collageAspect === "square" ? "1080×1080" : "1200×900"})`
                        : "Select 2–4 photos to build a 2×2 highlight collage PNG"
                    }
                    className="px-2 py-1 rounded-lg inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer transition hover:opacity-85"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <LayoutGrid size={13} strokeWidth={1.9} aria-hidden />
                    <span>{renderingCollage ? "Rendering…" : "2×2 Collage PNG"}</span>
                  </button>
                  {canBuildCollage ? (
                    <>
                      <div
                        role="group"
                        aria-label="Collage aspect ratio"
                        className="inline-flex items-center rounded-lg p-0.5"
                        style={{ background: "var(--spark-surface-2)" }}
                      >
                        <button
                          type="button"
                          aria-pressed={collageAspect === "landscape"}
                          onClick={() => setCollageAspect("landscape")}
                          className="px-1.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                          style={
                            collageAspect === "landscape"
                              ? {
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                }
                              : { color: "var(--spark-text-meta)" }
                          }
                        >
                          4:3
                        </button>
                        <button
                          type="button"
                          aria-pressed={collageAspect === "square"}
                          onClick={() => setCollageAspect("square")}
                          className="px-1.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                          style={
                            collageAspect === "square"
                              ? {
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                }
                              : { color: "var(--spark-text-meta)" }
                          }
                        >
                          1:1
                        </button>
                      </div>
                      <button
                        type="button"
                        data-testid="gallery-collage-download-btn"
                        disabled={renderingCollage}
                        onClick={() => handleExportCollage("download")}
                        title="Download 2×2 collage PNG"
                        aria-label="Download 2×2 collage PNG"
                        className="p-1.5 rounded-lg inline-flex items-center justify-center disabled:opacity-45 cursor-pointer transition hover:opacity-85"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        <Download size={13} strokeWidth={1.9} aria-hidden />
                      </button>
                    </>
                  ) : null}
                </div>

                <button
                  type="button"
                  data-testid="gallery-share-album-btn"
                  disabled={sharingAlbum}
                  aria-expanded={albumComposerOpen}
                  onClick={() =>
                    albumComposerOpen
                      ? setAlbumComposerOpen(false)
                      : openShareAlbumComposer()
                  }
                  className="px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                  style={{
                    border: albumComposerOpen
                      ? "1px solid var(--spark-lime)"
                      : "1px solid var(--spark-border)",
                    background: albumComposerOpen ? "var(--spark-surface-2)" : "transparent",
                    color: "var(--spark-text)",
                  }}
                >
                  <Link2 size={13} strokeWidth={1.9} />
                  {sharingAlbum ? "Sharing…" : "Share album"}
                </button>

                {chosen.length === 2 ? (
                  <button
                    type="button"
                    onClick={() => setCompareOpen(true)}
                    className="px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  >
                    <Columns2 size={13} strokeWidth={1.9} />
                    Compare 2
                  </button>
                ) : null}

                <div ref={dockMoreRef} className="relative">
                  <button
                    type="button"
                    data-testid="photo-dock-export-more-btn"
                    aria-label="Export and more selected photo actions"
                    aria-haspopup="menu"
                    aria-expanded={dockMoreOpen}
                    onClick={() => setDockMoreOpen((v) => !v)}
                    className="px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90"
                    style={{
                      border: dockMoreOpen
                        ? "1px solid var(--spark-lime)"
                        : "1px solid var(--spark-border)",
                      background: dockMoreOpen ? "var(--spark-surface-2)" : "transparent",
                      color: "var(--spark-text)",
                    }}
                  >
                    <MoreHorizontal size={13} strokeWidth={1.9} aria-hidden />
                    <span>Export &amp; more</span>
                  </button>
                  {dockMoreOpen ? (
                    <div
                      role="menu"
                      aria-label="Export and more photo actions"
                      className="absolute right-0 bottom-full mb-2 w-64 rounded-xl p-1.5 z-50 space-y-1"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        boxShadow: "0 14px 32px rgba(0, 0, 0, 0.32)",
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={pinningDeck}
                        onClick={() => {
                          setDockMoreOpen(false);
                          void handlePinSelectedForDeck();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] disabled:opacity-50 cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <Pin size={13} strokeWidth={1.9} aria-hidden />
                        <span>{pinningDeck ? "Pinning…" : "Pin for buyer deck"}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDockMoreOpen(false);
                          const rows: unknown[][] = [
                            ["Category", "Caption", "Store / Venue", "Date", "Pinned", "Photo URL"],
                            ...chosen.map((p) => [
                              p.category ?? "",
                              p.caption ?? "",
                              photoCaption(p),
                              p.eventDate ?? "",
                              pinnedIds.has(p.id) ? "Yes" : "No",
                              p.url,
                            ]),
                          ];
                          const csv = rows
                            .map((r) => r.map(escapeCsvCell).join(","))
                            .join("\r\n");
                          downloadCsvFile(
                            sanitizeCsvFilename(
                              `${tenantDisplayName(tenantSlug) || "spark"}-selected-photos`,
                              "manifest",
                            ),
                            csv,
                          );
                          showAlert(
                            `Exported manifest for ${chosen.length} selected photo${chosen.length === 1 ? "" : "s"}.`,
                            "success",
                          );
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <FileDown size={13} strokeWidth={1.9} aria-hidden />
                        <span>Export Photo Manifest CSV</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDockMoreOpen(false);
                          void downloadZip();
                        }}
                        disabled={zipping}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] disabled:opacity-50 cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <FileDown size={13} strokeWidth={1.9} aria-hidden />
                        <span>{zipping ? "Zipping…" : "Download photos (.zip)"}</span>
                      </button>
                      {isAdmin && tenantId ? (
                        <div
                          role="none"
                          className="pt-1 mt-1 border-t"
                          style={{ borderColor: "var(--spark-border)" }}
                        >
                          <AddToDeck
                            tenantId={String(tenantId)}
                            photoIds={chosen.map((p) => p.id)}
                            onDone={(message, ok) => {
                              setDockMoreOpen(false);
                              showAlert(message, ok ? "success" : "warning");
                            }}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setChosen([]);
                    setAlbumComposerOpen(false);
                    setDockMoreOpen(false);
                    setDeckOptionsOpen(false);
                  }}
                  className="underline px-1 cursor-pointer whitespace-nowrap"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Clear
                </button>
              </div>
            </div>

            {albumComposerOpen ? (
              <div
                ref={albumComposerRef}
                data-testid="share-album-composer"
                role="dialog"
                aria-label="Share curated photo album"
                className="rounded-xl p-3.5 space-y-2.5 text-xs"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 size={13.5} strokeWidth={2} style={{ color: "var(--spark-lime)" }} aria-hidden />
                    <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
                      Share Curated Album
                    </span>
                    <span
                      className="mono text-[11px] px-1.5 py-0.5 rounded-full tab-num"
                      style={{
                        background: "var(--spark-surface-2)",
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      {chosen.length} {chosen.length === 1 ? "photo" : "photos"}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Close album composer"
                    onClick={() => setAlbumComposerOpen(false)}
                    className="p-1 rounded-lg cursor-pointer bg-transparent border-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="block font-medium" style={{ color: "var(--spark-text-secondary)" }}>
                      Album title
                    </span>
                    <input
                      type="text"
                      maxLength={140}
                      value={albumTitle}
                      onChange={(e) => setAlbumTitle(e.target.value)}
                      placeholder={defaultAlbumTitle}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs"
                      style={{
                        background: "var(--spark-field-bg, var(--spark-surface-2))",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="block font-medium" style={{ color: "var(--spark-text-secondary)" }}>
                      Intro note for buyer / broker{" "}
                      <span style={{ color: "var(--spark-text-meta)" }}>(optional)</span>
                    </span>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={albumNote}
                      onChange={(e) => setAlbumNote(e.target.value)}
                      placeholder="Highlights from this month's top-performing doors…"
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs resize-none"
                      style={{
                        background: "var(--spark-field-bg, var(--spark-surface-2))",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] tab-num" style={{ color: "var(--spark-text-meta)" }}>
                    {albumNote.length}/500 chars
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAlbumComposerOpen(false)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                      style={{
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-secondary)",
                        background: "transparent",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={sharingAlbum || !albumTitle.trim()}
                      onClick={handleShareAlbum}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 transition hover:opacity-90"
                      style={{
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }}
                    >
                      {sharingAlbum ? "Creating link…" : "Create & copy link"}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Filmstrip Thumbnails with ‹ / › Reorder & × Unpin */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 spark-scroll-fade">
              {chosen.map((p, idx) => (
                <div
                  key={p.id}
                  className="group relative shrink-0 rounded-lg overflow-hidden"
                  style={{
                    width: 68,
                    height: 50,
                    border:
                      idx === 0 && includeCover
                        ? "1.5px solid var(--spark-lime)"
                        : "1px solid var(--spark-border)",
                    background: "var(--spark-surface-2)",
                  }}
                  title={`${idx === 0 && includeCover ? "Cover hero · " : `#${idx + 1} · `}${
                    photoCaption(p) || p.category || "Field photo"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPreview({ photos: chosen, index: idx })}
                    className="block w-full h-full cursor-zoom-in"
                    aria-label={`Preview selected photo ${idx + 1}`}
                  >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    preferDirectThumb
                    alt={p.caption || p.category || "Selected photo"}
                    className="w-full h-full"
                  />
                  </button>
                  <span
                    aria-hidden
                    className="absolute bottom-0.5 left-0.5 px-1 rounded text-[11px] leading-tight mono font-semibold"
                    style={{
                      background: "rgba(10, 11, 13, 0.76)",
                      color: idx === 0 && includeCover ? "#f2f3ee" : "#ffffff",
                    }}
                  >
                    {idx === 0 && includeCover ? "COVER" : idx + 1}
                  </span>
                  <div className="absolute inset-x-0 top-0.5 flex items-center justify-between px-0.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePhoto(p.id, -1)}
                        aria-label={`Move photo ${idx + 1} earlier`}
                        className="min-w-[28px] min-h-[28px] p-1.5 rounded flex items-center justify-center disabled:opacity-30 cursor-pointer"
                        style={{ background: "rgba(10, 11, 13, 0.78)", color: "#ffffff" }}
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === chosen.length - 1}
                        onClick={() => movePhoto(p.id, 1)}
                        aria-label={`Move photo ${idx + 1} later`}
                        className="min-w-[28px] min-h-[28px] p-1.5 rounded flex items-center justify-center disabled:opacity-30 cursor-pointer"
                        style={{ background: "rgba(10, 11, 13, 0.78)", color: "#ffffff" }}
                      >
                        <ChevronRight size={12} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggle(p)}
                      aria-label={`Remove photo ${idx + 1} from deck`}
                      className="min-w-[28px] min-h-[28px] p-1.5 rounded flex items-center justify-center cursor-pointer"
                      style={{ background: "rgba(10, 11, 13, 0.82)", color: "#ffffff" }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {compareOpen && chosen.length === 2 ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Compare two photos side by side"
            onClick={() => setCompareOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
            style={{ background: "rgba(0, 0, 0, 0.7)", backdropFilter: "blur(3px)" }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-5xl rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="display text-base font-bold m-0">Side-by-side comparison</h2>
                <button
                  type="button"
                  onClick={() => setCompareOpen(false)}
                  className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {chosen.slice(0, 2).map((photo, idx) => (
                  <figure key={photo.id} className="m-0 space-y-2">
                    <div
                      className="rounded-xl overflow-hidden"
                      style={{ border: "1px solid var(--spark-border)", background: "var(--spark-surface-2)" }}
                    >
                      <RecapPhotoImg
                        displayUrl={photo.url}
                        rawUrl={photo.url}
                        width={800}
                        preferDirectThumb
                        eager
                        alt={photo.caption || photo.category || `Comparison photo ${idx + 1}`}
                        className="w-full aspect-[4/3]"
                      />
                    </div>
                    <figcaption className="text-xs space-y-0.5">
                      <p className="font-semibold m-0">{photoCaption(photo) || photo.category || `Photo ${idx + 1}`}</p>
                      {photo.caption ? (
                        <p className="m-0" style={{ color: "var(--spark-text-secondary)" }}>
                          {photo.caption}
                        </p>
                      ) : null}
                      <p className="m-0" style={{ color: "var(--spark-text-meta)" }}>
                        {photo.category || "Field photo"}
                      </p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {preview && preview.photos[preview.index] ? (() => {
          const activePhoto = preview.photos[preview.index];
          const isSelected = selected.has(activePhoto.id);
          return (
            <Suspense fallback={null}>
              <PhotoLightbox
                photos={preview.photos.map((p) => ({
                  url: p.url,
                  thumb: directThumbUrl(p.url, 400),
                  name: photoCaption(p) || p.category || undefined,
                  caption: p.caption || p.category || undefined,
                }))}
                index={preview.index}
                onClose={() => setPreview(null)}
                onStep={(next) =>
                  setPreview((cur) => (cur ? { ...cur, index: next } : null))
                }
                loop
                headerAction={
                  <LikeBurst active={isSelected} className="rounded-lg">
                    <button
                      type="button"
                      onClick={() => toggle(activePhoto)}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                      style={{
                        background: isSelected ? "#f2f3ee" : "rgba(10, 13, 9, 0.72)",
                        color: isSelected ? "#14160f" : "#f2f3ee",
                        border: "1px solid rgba(255, 255, 255, 0.34)",
                      }}
                    >
                      {isSelected ? "✓ Selected for deck" : "+ Select for deck"}
                    </button>
                  </LikeBurst>
                }
              />
            </Suspense>
          );
        })() : null}
      </div>
    </Layout>
  );
};

export default SparkPhotoGallery;

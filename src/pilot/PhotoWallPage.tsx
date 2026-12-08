import React, { Suspense, useEffect, useMemo, useState } from "react";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link, useSearchParams } from "react-router";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { PHOTOS_HUB_TABS } from "@/shared/sparkHubNav";
import environment from "@/api/relay/environment";
import { PitchDeckQueriesPhotoWallQuery } from "@/api/queries/PitchDeckQueries";
import type { PitchDeckQueriesPhotoWallQuery as PhotoWallQueryType } from "@/api/queries/__generated__/PitchDeckQueriesPhotoWallQuery.graphql";
import { PitchDeckMutationsTogglePinMutation } from "@/api/mutations/PitchDeckMutations";
import type { PitchDeckMutationsTogglePinMutation as TogglePinType } from "@/api/mutations/__generated__/PitchDeckMutationsTogglePinMutation.graphql";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { directThumbUrl, thumbSources } from "@/utils/thumb";
import SparkThumb from "@/shared/SparkThumb";
import { cleanEventName, formatEventDate, joinDistinct } from "@/utils/eventLabel";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import {
  DATE_RANGES,
  rangeDates,
  type DateRangeKey,
} from "@/components/pages/photos/photoGallery";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";

const PAGE_SIZE = 60;

const META = { color: "var(--spark-text-meta)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN_STYLE = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;
const PINNED_BTN_STYLE = {
  background: "var(--spark-surface-2, var(--spark-surface))",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
} as const;

type PhotoRow = PhotoWallQueryType["response"]["photoWall"]["photos"][number];

const photoTitle = (p: PhotoRow): string =>
  cleanEventName(p.store) || cleanEventName(p.retailer) || "Store";

/** Retailer and market only where they add to the title, then the date once. */
const photoSubline = (p: PhotoRow): string => {
  const title = photoTitle(p);
  const extra = joinDistinct([title, cleanEventName(p.retailer), p.market])
    .split(" · ")
    .slice(1);
  return [...extra, p.eventDate ? formatEventDate(p.eventDate) : ""]
    .filter(Boolean)
    .join(" · ");
};

const PhotoWallBody: React.FC<{
  scope: ActiveTerritoryScope;
  startDate: string | null;
  endDate: string | null;
  retailer: string;
  market: string;
  sku: string;
  category: string;
  search: string;
  pinnedOnly: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  fetchKey: number;
  bump: () => void;
}> = ({
  scope,
  startDate,
  endDate,
  retailer,
  market,
  sku,
  category,
  search,
  pinnedOnly,
  hasActiveFilters,
  onResetFilters,
  fetchKey,
  bump,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const vars = {
    startDate,
    endDate,
    retailer: retailer || null,
    market: market || null,
    sku: sku || null,
    category: category || null,
    search: search || null,
    pinnedOnly,
    first: PAGE_SIZE,
    offset: 0,
  };
  const data = useLazyLoadQuery<PhotoWallQueryType>(
    PitchDeckQueriesPhotoWallQuery,
    vars,
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const wall = data.photoWall;
  const [photos, setPhotos] = useState<PhotoRow[]>(() => [...wall.photos]);
  const [total, setTotal] = useState(wall.total);
  const [pinnedCount, setPinnedCount] = useState(wall.pinnedCount);
  const [loadingMore, setLoadingMore] = useState(false);
  const [commitPin, pinInFlight] = useMutation<TogglePinType>(
    PitchDeckMutationsTogglePinMutation,
  );
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const downloadWallZip = async () => {
    if (photos.length === 0 || zipProgress) return;
    setZipProgress({ done: 0, total: photos.length });
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: tenantSlug,
        store: pinnedOnly ? "pinned_deck_photos" : market || retailer || "photo_wall",
        date: endDate ?? new Date().toISOString().slice(0, 10),
        fallback: "photo_wall",
      });
      const added = await downloadRecapPhotosZip(
        photos.map((p) => ({
          url: p.url,
          prefix: [p.eventDate?.slice(0, 10), photoTitle(p), p.category]
            .filter(Boolean)
            .join("_"),
        })),
        zipName,
        {
          onProgress: (done, totalCount) =>
            setZipProgress({ done, total: totalCount }),
        },
      );
      if (added === 0) {
        showAlert("None of the visible photos could be downloaded.", "warning");
      } else {
        showAlert(
          `Downloaded ${added} photo${added === 1 ? "" : "s"} (.zip).`,
          "success",
        );
      }
    } catch (e) {
      showAlert(`Photo zip failed: ${(e as Error).message}`, "error");
    } finally {
      setZipProgress(null);
    }
  };

  useEffect(() => {
    setPhotos([...wall.photos]);
    setTotal(wall.total);
    setPinnedCount(wall.pinnedCount);
    setLightboxIndex(null);
  }, [wall, fetchKey]);

  const visiblePhotos = useMemo(
    () =>
      scope.active
        ? photos.filter((p) =>
            matchesTerritoryScope(scope, {
              market: p.market,
              retailer: p.retailer,
              storeLabel: p.store,
              text: p.caption,
            }),
          )
        : photos,
    [photos, scope],
  );

  const lightboxPhotos: PhotoLightboxItem[] = useMemo(
    () =>
      visiblePhotos.map((p) => ({
        url: p.url,
        thumb: directThumbUrl(p.url, 400) || p.url,
        caption: [photoTitle(p), p.category, p.caption].filter(Boolean).join(" · "),
        name: p.store || p.category,
      })),
    [visiblePhotos],
  );

  const togglePin = (photoId: string, currentlyPinned: boolean) => {
    commitPin({
      variables: { photoId, pinned: !currentlyPinned },
      onCompleted: (res) => {
        const out = res.togglePhotoWallPin;
        if (!out?.ok) {
          setBanner(out?.error || "Could not update pin.");
          return;
        }
        setBanner(
          out.isPinned
            ? "Pinned for Buyer Pitch Decks."
            : "Removed from pitch-deck pins.",
        );
        bump();
      },
      onError: () => setBanner("Could not update pin."),
    });
  };

  const loadMore = async () => {
    if (loadingMore || photos.length >= total) return;
    setLoadingMore(true);
    try {
      const res = await fetchQuery<PhotoWallQueryType>(
        environment,
        PitchDeckQueriesPhotoWallQuery,
        { ...vars, offset: photos.length, first: PAGE_SIZE },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const next = res?.photoWall;
      if (next) {
        setTotal(next.total);
        setPinnedCount(next.pinnedCount);
        setPhotos((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const appended = next.photos.filter((p) => !seen.has(p.id));
          return [...prev, ...appended];
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const hasMore = photos.length < total;
  const buildDeckHref = useMemo(() => {
    const qs = new URLSearchParams({ deck: "1" });
    if (retailer.trim()) qs.set("retailer", retailer.trim());
    if (market.trim()) qs.set("market", market.trim());
    return `/buyer-report?${qs.toString()}`;
  }, [retailer, market]);

  return (
    <div className="space-y-5 max-w-7xl spark-scale">
      <SparkPageHeader
        title="Curate demo proof for buyer decks"
        support={
          <>
            Showing <strong className="mono">{photos.length}</strong> of{" "}
            <strong className="mono">{total}</strong> photos ·{" "}
            <strong className="mono">{pinnedCount}</strong> pinned for QBR decks
          </>
        }
        action={
          <div className="flex items-center gap-2 flex-wrap">
            {photos.length > 0 ? (
              <button
                type="button"
                disabled={Boolean(zipProgress)}
                onClick={() => void downloadWallZip()}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={PINNED_BTN_STYLE}
              >
                {zipProgress
                  ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                  : `↓ Photos .zip (${photos.length})`}
              </button>
            ) : null}
            <Link
              to={buildDeckHref}
              className="px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 no-underline"
              style={PRIMARY_BTN_STYLE}
            >
              Build Buyer Deck ({pinnedCount} {pinnedCount === 1 ? "pin" : "pins"}) →
            </Link>
          </div>
        }
      />

      {banner && (
        <div
          className="p-3 rounded-xl text-xs"
          style={{
            background: "var(--spark-ok-bg)",
            color: "var(--spark-ok-ink)",
            border: "1px solid var(--spark-ok-border)",
          }}
        >
          {banner}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {visiblePhotos.map((photo, idx) => (
          <article
            key={photo.id}
            className="rounded-xl overflow-hidden flex flex-col group"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            <div className="relative aspect-[4/3] overflow-hidden" style={{ background: "rgba(var(--spark-ink-rgb),0.05)" }}>
              <button
                type="button"
                className="absolute inset-0 w-full h-full block"
                onClick={() => setLightboxIndex(idx)}
              >
                <SparkThumb
                  sources={thumbSources(photo.url, 400)}
                  alt={photo.caption || photo.store || "In-store photo"}
                  className="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                />
              </button>
              <button
                type="button"
                disabled={pinInFlight}
                onClick={() => togglePin(photo.id, photo.isPinned)}
                title={photo.isPinned ? "Unpin from Buyer Pitch Deck" : "Pin to Buyer Pitch Deck"}
                className={`absolute top-2 right-2 px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                  photo.isPinned
                    ? "opacity-100"
                    : "opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                }`}
                style={
                  photo.isPinned
                    ? PINNED_BTN_STYLE
                    : {
                        background: "rgba(20, 22, 15, 0.78)",
                        color: "#fff",
                        backdropFilter: "blur(6px)",
                      }
                }
              >
                {photo.isPinned ? "★ Pinned" : "+ Pin"}
              </button>
            </div>
            <div className="p-2.5 space-y-1 flex-1 flex flex-col">
              {/* Walk-in titles embed the date ("11/23/2026 - 42nd St…"),
                  and store / retailer / market often repeat each other.
                  Say each thing once; print the date once. */}
              <p className="text-xs font-semibold leading-snug line-clamp-2">
                {photoTitle(photo)}
              </p>
              <p className="text-xs line-clamp-1" style={META}>
                {photoSubline(photo)}
              </p>
              <p className="text-xs line-clamp-1" style={META}>
                {photo.category}
                {photo.skus.length ? ` · ${photo.skus.slice(0, 2).join(", ")}` : ""}
              </p>
            </div>
          </article>
        ))}
      </div>

      {photos.length === 0 && (
        <SparkEmptyState
          title="No in-store photos match these filters"
          body={
            hasActiveFilters
              ? "Broaden your retailer, market, category, or date range to see approved field photos."
              : "Approved recap photos appear here automatically once activations are reviewed."
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="spark-press px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                style={PRIMARY_BTN_STYLE}
              >
                Reset filters
              </button>
            ) : undefined
          }
        />
      )}

      {hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="px-4 py-2 rounded-xl text-xs font-bold"
            style={PRIMARY_BTN_STYLE}
          >
            {loadingMore
              ? "Loading…"
              : `Load more (${Math.min(PAGE_SIZE, total - photos.length)} of ${
                  total - photos.length
                } remaining)`}
          </button>
        </div>
      )}

      {lightboxIndex !== null && lightboxPhotos[lightboxIndex] && (
        <PhotoLightbox
          photos={lightboxPhotos}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onStep={setLightboxIndex}
        />
      )}
    </div>
  );
};

export const PhotoWallPage: React.FC = () => {
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const [range, setRange] = useState<DateRangeKey>("all");
  const [retailerInput, setRetailerInput] = useState(
    () => searchParams.get("retailer") ?? "",
  );
  const [marketInput, setMarketInput] = useState(
    () => searchParams.get("market") ?? "",
  );
  const [skuInput, setSkuInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const [debounced, setDebounced] = useState(() => ({
    retailer: searchParams.get("retailer") ?? "",
    market: searchParams.get("market") ?? "",
    sku: "",
    category: "",
    search: "",
  }));

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebounced({
        retailer: retailerInput.trim(),
        market: marketInput.trim(),
        sku: skuInput.trim(),
        category: categoryInput.trim(),
        search: searchInput.trim(),
      });
    }, 250);
    return () => window.clearTimeout(t);
  }, [retailerInput, marketInput, skuInput, categoryInput, searchInput]);

  const [pinnedOnly, setPinnedOnly] = useState(
    () => searchParams.get("pinned") === "1",
  );
  const [fetchKey, setFetchKey] = useState(0);
  const dates = useMemo(() => rangeDates(range), [range]);

  useEffect(() => {
    const nextPinned = searchParams.get("pinned") === "1";
    setPinnedOnly((prev) => {
      if (prev !== nextPinned) {
        setFetchKey((k) => k + 1);
      }
      return nextPinned;
    });
  }, [searchParams]);

  const hasActiveFilters = Boolean(
    range !== "all" ||
      retailerInput.trim() ||
      marketInput.trim() ||
      skuInput.trim() ||
      categoryInput.trim() ||
      searchInput.trim() ||
      pinnedOnly,
  );

  const resetAllFilters = () => {
    setRange("all");
    setRetailerInput("");
    setMarketInput("");
    setSkuInput("");
    setCategoryInput("");
    setSearchInput("");
    setDebounced({
      retailer: "",
      market: "",
      sku: "",
      category: "",
      search: "",
    });
    setPinnedOnly(false);
    const next = new URLSearchParams(searchParams);
    next.delete("retailer");
    next.delete("market");
    next.delete("pinned");
    setSearchParams(next, { replace: true });
    setFetchKey((k) => k + 1);
  };

  return (
    <div className="space-y-5 max-w-7xl spark-scale">
      <SparkHubTabs tabs={PHOTOS_HUB_TABS} ariaLabel="Photo views" />
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => setMode("national")}
      />
      <div className="spark-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <select
          aria-label="Date range"
          value={range}
          onChange={(e) => setRange(e.target.value as DateRangeKey)}
          className="px-3 py-2 rounded-xl"
          style={FIELD_STYLE}
        >
          {DATE_RANGES.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
        <input
          value={retailerInput}
          onChange={(e) => setRetailerInput(e.target.value)}
          placeholder="Retailer / store…"
          className="px-3 py-2 rounded-xl"
          style={FIELD_STYLE}
        />
        <input
          value={marketInput}
          onChange={(e) => setMarketInput(e.target.value)}
          placeholder="Market / state…"
          className="px-3 py-2 rounded-xl"
          style={FIELD_STYLE}
        />
        <input
          value={skuInput}
          onChange={(e) => setSkuInput(e.target.value)}
          placeholder="SKU / product…"
          className="px-3 py-2 rounded-xl"
          style={FIELD_STYLE}
        />
        <input
          value={categoryInput}
          onChange={(e) => setCategoryInput(e.target.value)}
          placeholder="Photo category…"
          className="px-3 py-2 rounded-xl"
          style={FIELD_STYLE}
        />
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search captions / stores…"
          className="px-3 py-2 rounded-xl lg:col-span-2"
          style={FIELD_STYLE}
        />
        <label className="flex items-center gap-2 px-1 text-xs" style={META}>
          <input
            type="checkbox"
            checked={pinnedOnly}
            onChange={(e) => {
              const on = e.target.checked;
              setPinnedOnly(on);
              const next = new URLSearchParams(searchParams);
              if (on) next.set("pinned", "1");
              else next.delete("pinned");
              setSearchParams(next, { replace: true });
            }}
          />
          Pinned only
        </label>
      </div>

      <Suspense
        fallback={
          <div
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
            aria-busy="true"
            aria-label="Loading photo wall"
          >
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div
                key={i}
                className="rounded-xl overflow-hidden"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="skeleton-block aspect-[4/3] w-full" />
                <div className="p-2.5 space-y-1.5">
                  <div className="skeleton-block h-3.5 w-3/4 rounded" />
                  <div className="skeleton-block h-3 w-1/2 rounded" />
                </div>
              </div>
            ))}
          </div>
        }
      >
        <PhotoWallBody
          scope={scope}
          startDate={dates.startDate}
          endDate={dates.endDate}
          retailer={debounced.retailer}
          market={debounced.market}
          sku={debounced.sku}
          category={debounced.category}
          search={debounced.search}
          pinnedOnly={pinnedOnly}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={resetAllFilters}
          fetchKey={fetchKey}
          bump={() => setFetchKey((k) => k + 1)}
        />
      </Suspense>
    </div>
  );
};

export default PhotoWallPage;

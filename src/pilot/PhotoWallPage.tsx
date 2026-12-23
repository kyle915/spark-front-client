import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link, useSearchParams } from "react-router";
import {
  ArrowRight,
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Pin,
  Search,
  Square,
  X,
} from "lucide-react";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { LikeBurst } from "@/motion/LikeBurst";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { PHOTOS_HUB_TABS } from "@/shared/sparkHubNav";
import environment from "@/api/relay/environment";
import { PitchDeckQueriesPhotoWallQuery } from "@/api/queries/PitchDeckQueries";
import type { PitchDeckQueriesPhotoWallQuery as PhotoWallQueryType } from "@/api/queries/__generated__/PitchDeckQueriesPhotoWallQuery.graphql";
import { PitchDeckMutationsTogglePinMutation } from "@/api/mutations/PitchDeckMutations";
import type { PitchDeckMutationsTogglePinMutation as TogglePinType } from "@/api/mutations/__generated__/PitchDeckMutationsTogglePinMutation.graphql";
import { CreatePhotoAlbumShareLinkMutation } from "@/api/mutations/DataPortabilityMutations";
import type { DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation as CreateAlbumType } from "@api/mutations/__generated__/DataPortabilityMutationsCreatePhotoAlbumShareLinkMutation.graphql";
import { clientOrigin, photoAlbumPublicUrl } from "@/utils/publicHosts";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { directThumbUrl } from "@/utils/thumb";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { foldLabels, marketLabelKey, spellingKey } from "@/lib/placeNames";
import { storePlace } from "@/recap/storePlace";
import { cleanEventName, formatEventDate, joinDistinct } from "@/utils/eventLabel";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import {
  DATE_RANGES,
  rangeDates,
  type DateRangeKey,
} from "@/components/pages/photos/photoGallery";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { CanEdit } from "@/shared/ViewOnly";
import { useViewOnly } from "@/hooks/useViewOnly";

const PAGE_SIZE = 60;

const META = { color: "var(--spark-text-meta)" } as const;

const DATE_RANGE_OPTIONS: readonly LeafTabOption<DateRangeKey>[] = DATE_RANGES.map(
  (r) => ({ key: r.key, label: r.label }),
);

const VALID_RANGE_KEYS = new Set<string>(DATE_RANGES.map((r) => r.key));

const parseDateRangeKey = (raw: string | null): DateRangeKey =>
  raw && VALID_RANGE_KEYS.has(raw) ? (raw as DateRangeKey) : "all";

const buildWallQueryParams = (filters: {
  range: DateRangeKey;
  retailer: string;
  market: string;
  sku: string;
  category: string;
  search: string;
  pinnedOnly: boolean;
}): URLSearchParams => {
  const qs = new URLSearchParams();
  if (filters.range !== "all") qs.set("range", filters.range);
  if (filters.retailer.trim()) qs.set("retailer", filters.retailer.trim());
  if (filters.market.trim()) qs.set("market", filters.market.trim());
  if (filters.sku.trim()) qs.set("sku", filters.sku.trim());
  if (filters.category.trim()) qs.set("category", filters.category.trim());
  if (filters.search.trim()) qs.set("search", filters.search.trim());
  if (filters.pinnedOnly) qs.set("pinned", "1");
  return qs;
};

type PhotoRow = PhotoWallQueryType["response"]["photoWall"]["photos"][number];

type WallFilterOptions = {
  retailers: string[];
  markets: string[];
  skus: string[];
  categories: string[];
};

type WallHeaderSummary = {
  loaded: boolean;
  visibleCount: number;
  loadedCount: number;
  total: number;
  pinnedCount: number;
  zipProgress: { done: number; total: number } | null;
  sharingAlbum: boolean;
};

const EMPTY_WALL_OPTIONS: WallFilterOptions = {
  retailers: [],
  markets: [],
  skus: [],
  categories: [],
};

const asWritten = (value: string): string => value;

const photoStore = (p: PhotoRow, brandName: string) =>
  storePlace({
    title: p.store,
    retailerName: p.retailer,
    state: p.state,
    brandName,
  });

const photoTitle = (p: PhotoRow, brandName: string): string =>
  photoStore(p, brandName).name || "Store";

/** Place, market when it says something else, then the date once. */
const photoSubline = (p: PhotoRow, brandName: string): string => {
  const place = photoStore(p, brandName).place;
  return joinDistinct([
    place,
    p.market && marketLabelKey(p.market) !== marketLabelKey(place ?? "") ? p.market : "",
    p.eventDate ? formatEventDate(p.eventDate) : "",
  ]);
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
  selectMode: boolean;
  onExitSelectMode: () => void;
  onResetFilters: () => void;
  onResetToNational: () => void;
  onSummary: (summary: WallHeaderSummary) => void;
  onOptions: (opts: WallFilterOptions) => void;
  zipTriggerRef: React.MutableRefObject<(() => void) | null>;
  shareTriggerRef: React.MutableRefObject<(() => void) | null>;
  csvTriggerRef: React.MutableRefObject<(() => void) | null>;
  fetchKey: number;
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
  selectMode,
  onExitSelectMode,
  onResetFilters,
  onResetToNational,
  onSummary,
  onOptions,
  zipTriggerRef,
  shareTriggerRef,
  csvTriggerRef,
  fetchKey,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantMeta = useAuthStore((s) => s.tenantMeta);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const brandName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);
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
    { fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network", fetchKey },
  );
  const wall = data.photoWall;
  const [photos, setPhotos] = useState<PhotoRow[]>(() => [...wall.photos]);
  const [total, setTotal] = useState(wall.total);
  const [pinnedCount, setPinnedCount] = useState(wall.pinnedCount);
  const [loadingMore, setLoadingMore] = useState(false);
  const [commitPin, pinInFlight] = useMutation<TogglePinType>(
    PitchDeckMutationsTogglePinMutation,
  );
  const [commitAlbumShare, sharingAlbum] = useMutation<CreateAlbumType>(
    CreatePhotoAlbumShareLinkMutation,
  );
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchPinning, setBatchPinning] = useState(false);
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
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    setPhotos([...wall.photos]);
    setTotal(wall.total);
    setPinnedCount(wall.pinnedCount);
    setLightboxIndex(null);
    const validIds = new Set(wall.photos.map((p) => p.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [wall, fetchKey]);

  useEffect(() => {
    if (!selectMode) {
      setSelectedIds((prev) => (prev.size > 0 ? new Set() : prev));
    }
  }, [selectMode]);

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

  // Derive filter suggestions from both server facets and currently loaded photos.
  useEffect(() => {
    const retailers = foldLabels(
      [
        ...(wall.retailers ?? []),
        ...photos.map((p) => cleanEventName(p.retailer) || cleanEventName(p.store)),
      ],
      spellingKey,
    );
    const markets = foldLabels(
      [...(wall.markets ?? []), ...photos.map((p) => p.market || p.state || "")],
      marketLabelKey,
    );
    const skus = foldLabels(
      [...(wall.skus ?? []), ...photos.flatMap((p) => p.skus ?? [])],
      asWritten,
    );
    const categories = foldLabels(
      [...(wall.categories ?? []), ...photos.map((p) => p.category || "")],
      asWritten,
    );
    onOptions({ retailers, markets, skus, categories });
  }, [wall.retailers, wall.markets, wall.skus, wall.categories, photos, onOptions]);

  const selectedPhotos = useMemo(
    () => visiblePhotos.filter((p) => selectedIds.has(p.id)),
    [visiblePhotos, selectedIds],
  );

  const toggleSelected = useCallback((photoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelectedIds(new Set(visiblePhotos.map((p) => p.id)));
  }, [visiblePhotos]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const downloadPhotosZip = useCallback(
    async (items: readonly PhotoRow[], storeSlug: string) => {
      if (items.length === 0 || zipProgress) return;
      setZipProgress({ done: 0, total: items.length });
      try {
        const zipName = buildRecapPhotosZipFilename({
          brand: tenantSlug,
          store: storeSlug,
          date: endDate ?? new Date().toISOString().slice(0, 10),
          fallback: "photo_wall",
        });
        const added = await downloadRecapPhotosZip(
          items.map((p) => ({
            url: p.url,
            prefix: [p.eventDate?.slice(0, 10), photoTitle(p, brandName), p.category]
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
          showAlert("None of the selected photos could be downloaded.", "warning");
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
    },
    [zipProgress, tenantSlug, endDate, showAlert, brandName],
  );

  const downloadWallZip = useCallback(async () => {
    await downloadPhotosZip(
      visiblePhotos,
      pinnedOnly ? "pinned_deck_photos" : market || retailer || "photo_wall",
    );
  }, [downloadPhotosZip, visiblePhotos, pinnedOnly, market, retailer]);

  const downloadSelectedZip = useCallback(async () => {
    await downloadPhotosZip(selectedPhotos, "selected_wall_photos");
  }, [downloadPhotosZip, selectedPhotos]);

  const albumTargets = useMemo(() => {
    if (selectedPhotos.length > 0) {
      return {
        photos: selectedPhotos.slice(0, 48),
        scopeLabel: "selected" as const,
      };
    }
    const pinnedInView = visiblePhotos.filter((p) => p.isPinned);
    return {
      photos: (pinnedInView.length > 0 ? pinnedInView : visiblePhotos).slice(0, 48),
      scopeLabel: pinnedInView.length > 0 ? ("pinned" as const) : ("visible" as const),
    };
  }, [selectedPhotos, visiblePhotos]);

  const defaultAlbumTitle = brandName
    ? `${brandName} · Curated Photo Album`
    : "Curated Field Photo Album";

  const openAlbumComposer = useCallback(() => {
    if (visiblePhotos.length === 0 || !tenantId) return;
    setAlbumTitle(defaultAlbumTitle);
    setAlbumComposerOpen((prev) => !prev);
  }, [visiblePhotos.length, tenantId, defaultAlbumTitle]);

  const shareCuratedAlbum = useCallback(() => {
    if (sharingAlbum || albumTargets.photos.length === 0 || !tenantId) return;
    const cleanedTitle = (albumTitle.trim() || defaultAlbumTitle).slice(0, 140);
    const cleanedNote = albumNote.trim().slice(0, 500);

    commitAlbumShare({
      variables: {
        tenantId: String(tenantId),
        title: cleanedTitle,
        photoIds: albumTargets.photos.map((p) => p.id),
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
            showAlert(
              `Curated album link copied (${out.photoCount} photo${out.photoCount === 1 ? "" : "s"}).`,
              "success",
            );
          })
          .catch(() => {
            showAlert(`Curated album link ready: ${url}`, "success");
          });
      },
      onError: () => showAlert("Could not create photo album share link.", "error"),
    });
  }, [
    sharingAlbum,
    albumTargets.photos,
    tenantId,
    albumTitle,
    defaultAlbumTitle,
    albumNote,
    commitAlbumShare,
    showAlert,
  ]);

  useEffect(() => {
    zipTriggerRef.current = () => {
      void downloadWallZip();
    };
    return () => {
      zipTriggerRef.current = null;
    };
  }, [downloadWallZip, zipTriggerRef]);

  const exportManifestCsv = useCallback(() => {
    if (visiblePhotos.length === 0) return;
    const rows: unknown[][] = [
      ["Store", "Retailer", "Market", "State", "Event Date", "Category", "SKUs", "Pinned", "Caption", "Photo URL"],
      ...visiblePhotos.map((p) => [
        p.store ?? "",
        p.retailer ?? "",
        p.market ?? "",
        p.state ?? "",
        p.eventDate ?? "",
        p.category ?? "",
        (p.skus ?? []).join("; "),
        p.isPinned ? "Yes" : "No",
        p.caption ?? "",
        p.url,
      ]),
    ];
    const csv = rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
    downloadCsvFile(
      sanitizeCsvFilename(
        `${tenantSlug || "spark"}-${pinnedOnly ? "pinned-photos" : "photo-wall"}`,
        "manifest",
      ),
      csv,
    );
    showAlert(`Exported manifest for ${visiblePhotos.length} photo${visiblePhotos.length === 1 ? "" : "s"}.`, "success");
  }, [visiblePhotos, tenantSlug, pinnedOnly, showAlert]);

  useEffect(() => {
    csvTriggerRef.current = exportManifestCsv;
    return () => {
      csvTriggerRef.current = null;
    };
  }, [exportManifestCsv, csvTriggerRef]);

  useEffect(() => {
    shareTriggerRef.current = () => {
      openAlbumComposer();
    };
    return () => {
      shareTriggerRef.current = null;
    };
  }, [openAlbumComposer, shareTriggerRef]);

  useEffect(() => {
    onSummary({
      loaded: true,
      visibleCount: visiblePhotos.length,
      loadedCount: photos.length,
      total,
      pinnedCount,
      zipProgress,
      sharingAlbum,
    });
  }, [
    visiblePhotos.length,
    photos.length,
    total,
    pinnedCount,
    zipProgress,
    sharingAlbum,
    onSummary,
  ]);

  const lightboxPhotos: PhotoLightboxItem[] = useMemo(
    () =>
      visiblePhotos.map((p) => ({
        url: p.url,
        thumb: directThumbUrl(p.url, 400) || p.url,
        caption: [photoTitle(p, brandName), p.category, p.caption].filter(Boolean).join(" · "),
        name: p.store || p.category,
      })),
    [visiblePhotos, brandName],
  );

  const commitPinAsync = useCallback(
    (photoId: string, pinned: boolean) =>
      new Promise<{ ok: boolean; isPinned: boolean; error?: string | null }>((resolve) => {
        commitPin({
          variables: { photoId, pinned },
          onCompleted: (res) => {
            const out = res.togglePhotoWallPin;
            if (!out?.ok) {
              resolve({ ok: false, isPinned: !pinned, error: out?.error });
              return;
            }
            resolve({ ok: true, isPinned: Boolean(out.isPinned) });
          },
          onError: () => resolve({ ok: false, isPinned: !pinned, error: "Could not update pin." }),
        });
      }),
    [commitPin],
  );

  const batchSetPin = useCallback(
    async (targetPinned: boolean) => {
      if (batchPinning || selectedPhotos.length === 0) return;
      const targets = selectedPhotos.filter((p) => p.isPinned !== targetPinned);
      if (targets.length === 0) {
        showAlert(
          targetPinned
            ? "All selected photos are already pinned."
            : "None of the selected photos are pinned.",
          "info",
        );
        return;
      }

      const targetIds = new Set(targets.map((p) => p.id));
      const snapshotPhotos = photos;
      const snapshotPinnedCount = pinnedCount;
      const snapshotTotal = total;

      setBatchPinning(true);
      setPhotos((cur) =>
        pinnedOnly && !targetPinned
          ? cur.filter((p) => !targetIds.has(p.id))
          : cur.map((p) => (targetIds.has(p.id) ? { ...p, isPinned: targetPinned } : p)),
      );
      setPinnedCount((c) =>
        Math.max(0, c + (targetPinned ? targets.length : -targets.length)),
      );
      if (pinnedOnly && !targetPinned) {
        setTotal((t) => Math.max(0, t - targets.length));
        setSelectedIds((prev) => {
          const next = new Set(prev);
          targetIds.forEach((id) => next.delete(id));
          return next;
        });
      }

      const failedIds = new Set<string>();
      const verifiedState = new Map<string, boolean>();
      const CHUNK = 4;
      for (let i = 0; i < targets.length; i += CHUNK) {
        const slice = targets.slice(i, i + CHUNK);
        const results = await Promise.all(
          slice.map(async (photo) => ({
            photo,
            res: await commitPinAsync(photo.id, targetPinned),
          })),
        );
        for (const { photo, res } of results) {
          if (!res.ok) {
            failedIds.add(photo.id);
          } else {
            verifiedState.set(photo.id, res.isPinned);
          }
        }
      }

      if (failedIds.size > 0) {
        if (failedIds.size === targets.length) {
          setPhotos(snapshotPhotos);
          setPinnedCount(snapshotPinnedCount);
          setTotal(snapshotTotal);
          showAlert("Could not update pins for the selected photos.", "error");
        } else {
          const rollbackRows = new Map(
            snapshotPhotos
              .filter((p) => failedIds.has(p.id))
              .map((p) => [p.id, p]),
          );
          setPhotos((cur) => {
            if (pinnedOnly && !targetPinned) {
              const present = new Set(cur.map((p) => p.id));
              const restored = Array.from(rollbackRows.values()).filter(
                (p) => !present.has(p.id),
              );
              return [...restored, ...cur];
            }
            return cur.map((p) => {
              if (failedIds.has(p.id)) {
                return rollbackRows.get(p.id) ?? { ...p, isPinned: !targetPinned };
              }
              if (verifiedState.has(p.id)) {
                return { ...p, isPinned: Boolean(verifiedState.get(p.id)) };
              }
              return p;
            });
          });
          setPinnedCount((c) =>
            Math.max(0, c + (targetPinned ? -failedIds.size : failedIds.size)),
          );
          if (pinnedOnly && !targetPinned) {
            setTotal((t) => t + failedIds.size);
          }
          const okCount = targets.length - failedIds.size;
          showAlert(
            `Updated ${okCount} of ${targets.length} photos; ${failedIds.size} could not be saved.`,
            "warning",
          );
        }
      } else {
        setPhotos((cur) =>
          cur.map((p) =>
            verifiedState.has(p.id)
              ? { ...p, isPinned: Boolean(verifiedState.get(p.id)) }
              : p,
          ),
        );
        const msg = targetPinned
          ? `Pinned ${targets.length} photo${targets.length === 1 ? "" : "s"} for Buyer Pitch Decks.`
          : `Unpinned ${targets.length} photo${targets.length === 1 ? "" : "s"} from Buyer Pitch Decks.`;
        setBanner(msg);
        showAlert(msg, "success");
      }
      setBatchPinning(false);
    },
    [
      batchPinning,
      selectedPhotos,
      photos,
      pinnedCount,
      total,
      pinnedOnly,
      commitPinAsync,
      showAlert,
    ],
  );

  const togglePin = (photoId: string, currentlyPinned: boolean) => {
    const nextPinned = !currentlyPinned;
    const prevPhotos = photos;
    const prevPinnedCount = pinnedCount;
    const prevTotal = total;

    // Optimistically update local photo state so pagination and any open
    // lightbox stay intact without triggering a full query reset.
    setPhotos((cur) =>
      pinnedOnly && !nextPinned
        ? cur.filter((p) => p.id !== photoId)
        : cur.map((p) => (p.id === photoId ? { ...p, isPinned: nextPinned } : p)),
    );
    setPinnedCount((c) => Math.max(0, c + (nextPinned ? 1 : -1)));
    if (pinnedOnly && !nextPinned) {
      setTotal((t) => Math.max(0, t - 1));
    }

    commitPin({
      variables: { photoId, pinned: nextPinned },
      onCompleted: (res) => {
        const out = res.togglePhotoWallPin;
        if (!out?.ok) {
          setPhotos(prevPhotos);
          setPinnedCount(prevPinnedCount);
          setTotal(prevTotal);
          setBanner(out?.error || "Could not update pin.");
          return;
        }
        setPhotos((cur) =>
          pinnedOnly && !out.isPinned
            ? cur.filter((p) => p.id !== photoId)
            : cur.map((p) =>
                p.id === photoId ? { ...p, isPinned: Boolean(out.isPinned) } : p,
              ),
        );
        setBanner(
          out.isPinned
            ? "Pinned for Buyer Pitch Decks."
            : "Removed from pitch-deck pins.",
        );
      },
      onError: () => {
        setPhotos(prevPhotos);
        setPinnedCount(prevPinnedCount);
        setTotal(prevTotal);
        setBanner("Could not update pin.");
      },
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
  const territoryFilteredAllOut =
    scope.active && photos.length > 0 && visiblePhotos.length === 0;

  return (
    <div className="space-y-4 w-full">
      {albumComposerOpen ? (
        <div
          ref={albumComposerRef}
          data-testid="share-album-composer"
          role="dialog"
          aria-label="Share curated photo album"
          className="spark-card p-4 space-y-3 text-xs"
          style={{
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Link2 size={14} strokeWidth={2} style={{ color: "var(--spark-lime)" }} aria-hidden />
              <span className="font-semibold text-sm" style={{ color: "var(--spark-text)" }}>
                Share Curated Album
              </span>
              <span
                className="mono text-xs px-2 py-0.5 rounded-full tab-num"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text-meta)",
                }}
              >
                {albumTargets.photos.length} {albumTargets.scopeLabel}{" "}
                {albumTargets.photos.length === 1 ? "photo" : "photos"}
              </span>
            </div>
            <button
              type="button"
              aria-label="Close album composer"
              onClick={() => setAlbumComposerOpen(false)}
              className="p-1 rounded-lg bg-transparent border-0 cursor-pointer"
              style={META}
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                className="spark-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="block font-medium" style={{ color: "var(--spark-text-secondary)" }}>
                Intro note for buyer / broker{" "}
                <span style={META}>(optional)</span>
              </span>
              <textarea
                rows={2}
                maxLength={500}
                value={albumNote}
                onChange={(e) => setAlbumNote(e.target.value)}
                placeholder="Highlights from this month's top-performing doors…"
                className="spark-input w-full px-3 py-2 rounded-lg text-xs resize-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-xs tab-num" style={META}>
              {albumNote.length}/500 chars
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAlbumComposerOpen(false)}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sharingAlbum || !albumTitle.trim() || albumTargets.photos.length === 0}
                onClick={shareCuratedAlbum}
                className="spark-btn-primary !px-3.5 !py-1.5 !text-xs font-bold"
              >
                {sharingAlbum ? "Creating link…" : "Create & copy link"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {selectMode || selectedPhotos.length > 0 ? (
        <div
          data-testid="photo-wall-batch-bar"
          role="region"
          aria-label="Batch photo actions"
          className="spark-card p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
          style={{
            border: "1px solid var(--spark-border)",
            background: "var(--spark-surface)",
          }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="mono text-xs font-semibold px-2.5 py-1 rounded-full tab-num"
              style={{
                background:
                  selectedPhotos.length > 0
                    ? "var(--spark-ok-bg)"
                    : "var(--spark-surface-2)",
                color:
                  selectedPhotos.length > 0
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text-meta)",
                border: `1px solid ${
                  selectedPhotos.length > 0
                    ? "var(--spark-ok-border)"
                    : "var(--spark-border)"
                }`,
              }}
            >
              {selectedPhotos.length} selected
            </span>
            <button
              type="button"
              disabled={
                visiblePhotos.length === 0 ||
                selectedPhotos.length === visiblePhotos.length
              }
              onClick={selectAllVisible}
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-medium disabled:opacity-45"
            >
              Select visible
            </button>
            <button
              type="button"
              disabled={selectedPhotos.length === 0}
              onClick={clearSelection}
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-medium disabled:opacity-45"
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <CanEdit>
            <button
              type="button"
              disabled={
                batchPinning ||
                selectedPhotos.length === 0 ||
                selectedPhotos.every((p) => p.isPinned)
              }
              onClick={() => void batchSetPin(true)}
              className="spark-btn-primary !px-3 !py-1.5 !text-xs font-semibold"
            >
              <Pin size={12.5} strokeWidth={2} aria-hidden />
              <span>{batchPinning ? "Updating…" : "Pin for Buyer Deck"}</span>
            </button>
            </CanEdit>
            <CanEdit>
            <button
              type="button"
              disabled={
                batchPinning ||
                selectedPhotos.length === 0 ||
                selectedPhotos.every((p) => !p.isPinned)
              }
              onClick={() => void batchSetPin(false)}
              className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-45"
            >
              <span>Unpin</span>
            </button>
            </CanEdit>
            <button
              type="button"
              disabled={Boolean(zipProgress) || selectedPhotos.length === 0}
              onClick={() => void downloadSelectedZip()}
              className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-45"
            >
              <Download size={12.5} strokeWidth={1.9} aria-hidden />
              <span>
                {zipProgress
                  ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                  : "Download selected ZIP"}
              </span>
            </button>
            <button
              type="button"
              onClick={onExitSelectMode}
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-medium"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}

      {banner && (
        <div
          className="p-3 rounded-xl text-xs font-medium"
          style={{
            background: "var(--spark-ok-bg)",
            color: "var(--spark-ok-ink)",
            border: "1px solid var(--spark-ok-border)",
          }}
        >
          {banner}
        </div>
      )}

      {visiblePhotos.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3">
          {visiblePhotos.map((photo, idx) => {
            const isSelected = selectedIds.has(photo.id);
            return (
              <article
                key={photo.id}
                className={`rounded-xl overflow-hidden flex flex-col group transition ${
                  isSelected ? "ring-2 ring-[var(--spark-lime)]" : ""
                }`}
                style={{
                  border: `1px solid ${
                    isSelected ? "var(--spark-lime)" : "var(--spark-border)"
                  }`,
                  background: "var(--spark-surface)",
                }}
              >
                <div
                  className="relative aspect-[4/3] overflow-hidden"
                  style={{ background: "rgba(var(--spark-ink-rgb),0.05)" }}
                >
                  <button
                    type="button"
                    aria-pressed={selectMode ? isSelected : undefined}
                    className={`absolute inset-0 w-full h-full block border-0 p-0 bg-transparent ${
                      selectMode ? "cursor-pointer" : "cursor-zoom-in"
                    }`}
                    onClick={() => {
                      if (selectMode) {
                        toggleSelected(photo.id);
                      } else {
                        setLightboxIndex(idx);
                      }
                    }}
                    aria-label={
                      selectMode
                        ? `${isSelected ? "Deselect" : "Select"} photo from ${photoTitle(photo, brandName)}`
                        : `Inspect photo from ${photoTitle(photo, brandName)}`
                    }
                  >
                    <RecapPhotoImg
                      displayUrl={photo.url}
                      rawUrl={photo.url}
                      width={400}
                      preferDirectThumb
                      eager={idx < 12}
                      alt={photo.caption || photo.store || "In-store photo"}
                      className="w-full h-full"
                      imgClassName="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                    />
                  </button>
                  {selectMode ? (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute top-2 left-2 z-10 inline-flex items-center justify-center w-6 h-6 rounded-md transition"
                      style={
                        isSelected
                          ? {
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                              border: "1px solid var(--spark-lime)",
                            }
                          : {
                              background: "rgba(15, 19, 16, 0.72)",
                              color: "#f6f6f2",
                              border: "1px solid rgba(255, 255, 255, 0.35)",
                              backdropFilter: "blur(6px)",
                            }
                      }
                    >
                      {isSelected ? (
                        <Check size={14} strokeWidth={2.5} />
                      ) : (
                        <Square size={13} strokeWidth={1.9} />
                      )}
                    </span>
                  ) : null}
                  <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                    {!selectMode ? (
                      <div className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                        <CopyBrandedCardButton
                          variant="overlay"
                          card={{
                            kind: "field-photo",
                            photoUrl: photo.url,
                            fallbackPhotoUrl: directThumbUrl(photo.url, 800) || photo.url,
                            title: photoTitle(photo, brandName),
                            subtitle: photoSubline(photo, brandName) || null,
                            caption: photo.caption || photo.category || null,
                            badge: photo.isPinned ? "Pinned for deck" : null,
                          }}
                        />
                      </div>
                    ) : null}
                    <LikeBurst active={photo.isPinned} className="rounded-full">
                      <CanEdit>
                      <button
                        type="button"
                        disabled={pinInFlight || batchPinning}
                        aria-pressed={photo.isPinned}
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePin(photo.id, photo.isPinned);
                        }}
                        title={
                          photo.isPinned
                            ? "Unpin from Buyer Pitch Deck"
                            : "Pin to Buyer Pitch Deck"
                        }
                        className={
                          photo.isPinned
                            ? "spark-btn-primary !px-2.5 !py-1 !rounded-full !text-xs font-semibold opacity-100"
                            : "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer disabled:opacity-60 active:scale-[0.97] opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus:opacity-100"
                        }
                        style={
                          photo.isPinned
                            ? undefined
                            : {
                                background: "rgba(15, 19, 16, 0.78)",
                                color: "#f6f6f2",
                                border: "1px solid rgba(255, 255, 255, 0.24)",
                                backdropFilter: "blur(6px)",
                              }
                        }
                      >
                        <Pin size={11.5} strokeWidth={2.1} aria-hidden />
                        <span>{photo.isPinned ? "Pinned" : "Pin"}</span>
                      </button>
                      </CanEdit>
                    </LikeBurst>
                  </div>
                </div>
                <div className="p-2.5 space-y-1 flex-1 flex flex-col">
                  {/* Walk-in titles embed the date ("11/23/2026 - 42nd St…"),
                      and store / retailer / market often repeat each other.
                      Say each thing once; print the date once. */}
                  <p
                    className="text-xs font-semibold leading-snug line-clamp-2 m-0"
                    style={{ color: "var(--spark-text)" }}
                    title={cleanEventName(photo.store) || undefined}
                  >
                    {photoTitle(photo, brandName)}
                  </p>
                  {photoSubline(photo, brandName) ? (
                    <p className="text-xs line-clamp-1 m-0" style={META}>
                      {photoSubline(photo, brandName)}
                    </p>
                  ) : null}
                  <p className="text-xs line-clamp-1 m-0" style={META}>
                    {photo.category}
                    {photo.skus.length ? ` · ${photo.skus.slice(0, 2).join(", ")}` : ""}
                  </p>
                  {photo.recapUuid ? (
                    <div className="pt-1 mt-auto">
                      <Link
                        to={`/recap/view-custom/${photo.recapUuid}`}
                        className="inline-flex items-center gap-1 text-xs font-medium no-underline hover:underline"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        <span>Open recap</span>
                        <ExternalLink size={11} strokeWidth={1.9} aria-hidden />
                      </Link>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <SparkEmptyState
          illustration="photos"
          title={
            territoryFilteredAllOut
              ? `No photos in ${scope.summaryLabel || "My Territory"}`
              : "No in-store photos match these filters"
          }
          body={
            territoryFilteredAllOut
              ? `All ${photos.length} matching photo${photos.length === 1 ? " is" : "s are"} outside your active My Territory scope. Turn off My Territory or widen your filters to see them.`
              : hasActiveFilters || scope.active
                ? "Broaden your retailer, market, SKU, category, or date range — or turn off My Territory — to see approved field photos."
                : "Approved recap photos appear here automatically once activations are reviewed."
          }
          action={
            hasActiveFilters || scope.active ? (
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {scope.active ? (
                  <button
                    type="button"
                    onClick={onResetToNational}
                    className="spark-btn-primary spark-press !px-4 !py-2 !text-xs"
                  >
                    Turn off My Territory
                  </button>
                ) : null}
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className={`${
                      scope.active ? "spark-btn-ghost" : "spark-btn-primary"
                    } spark-press !px-4 !py-2 !text-xs font-semibold`}
                  >
                    Reset filters
                  </button>
                ) : null}
              </div>
            ) : undefined
          }
        />
      )}

      {hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="spark-btn-primary !px-4 !py-2 !text-xs font-bold"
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
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const [searchParams, setSearchParams] = useSearchParams();
  const [range, setRange] = useState<DateRangeKey>(() =>
    parseDateRangeKey(searchParams.get("range")),
  );
  const [retailerInput, setRetailerInput] = useState(
    () => searchParams.get("retailer") ?? "",
  );
  const [marketInput, setMarketInput] = useState(
    () => searchParams.get("market") ?? "",
  );
  const [skuInput, setSkuInput] = useState(
    () => searchParams.get("sku") ?? "",
  );
  const [categoryInput, setCategoryInput] = useState(
    () => searchParams.get("category") ?? "",
  );
  const [searchInput, setSearchInput] = useState(
    () => searchParams.get("search") ?? "",
  );

  const [debounced, setDebounced] = useState(() => ({
    retailer: (searchParams.get("retailer") ?? "").trim(),
    market: (searchParams.get("market") ?? "").trim(),
    sku: (searchParams.get("sku") ?? "").trim(),
    category: (searchParams.get("category") ?? "").trim(),
    search: (searchParams.get("search") ?? "").trim(),
  }));

  const [selectMode, setSelectMode] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const [summary, setSummary] = useState<WallHeaderSummary>({
    loaded: false,
    visibleCount: 0,
    loadedCount: 0,
    total: 0,
    pinnedCount: 0,
    zipProgress: null,
    sharingAlbum: false,
  });
  const [filterOptions, setFilterOptions] = useState<WallFilterOptions>(EMPTY_WALL_OPTIONS);
  const zipTriggerRef = useRef<(() => void) | null>(null);
  const shareTriggerRef = useRef<(() => void) | null>(null);
  const csvTriggerRef = useRef<(() => void) | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastWrittenQsRef = useRef<string>(searchParams.toString());

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const mergeOptions = useCallback((next: WallFilterOptions) => {
    setFilterOptions((prev) => ({
      retailers: foldLabels([...prev.retailers, ...next.retailers], spellingKey),
      markets: foldLabels([...prev.markets, ...next.markets], marketLabelKey),
      skus: foldLabels([...prev.skus, ...next.skus], asWritten),
      categories: foldLabels([...prev.categories, ...next.categories], asWritten),
    }));
  }, []);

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

  // Sync external URL query param changes (e.g. shared wall links or back/forward)
  useEffect(() => {
    const currentQs = searchParams.toString();
    if (currentQs === lastWrittenQsRef.current) return;
    lastWrittenQsRef.current = currentQs;

    const nextRange = parseDateRangeKey(searchParams.get("range"));
    const nextRetailer = searchParams.get("retailer") ?? "";
    const nextMarket = searchParams.get("market") ?? "";
    const nextSku = searchParams.get("sku") ?? "";
    const nextCategory = searchParams.get("category") ?? "";
    const nextSearch = searchParams.get("search") ?? "";
    const nextPinned = searchParams.get("pinned") === "1";

    setRange(nextRange);
    setRetailerInput(nextRetailer);
    setMarketInput(nextMarket);
    setSkuInput(nextSku);
    setCategoryInput(nextCategory);
    setSearchInput(nextSearch);
    setDebounced({
      retailer: nextRetailer.trim(),
      market: nextMarket.trim(),
      sku: nextSku.trim(),
      category: nextCategory.trim(),
      search: nextSearch.trim(),
    });
    setPinnedOnly((prev) => {
      if (prev !== nextPinned) {
        setFetchKey((k) => k + 1);
      }
      return nextPinned;
    });
  }, [searchParams]);

  // Keep browser URL query params synced with active filters for clean bookmarking & sharing
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    for (const key of ["range", "retailer", "market", "sku", "category", "search", "pinned"]) {
      next.delete(key);
    }
    const activeQs = buildWallQueryParams({
      range,
      retailer: debounced.retailer,
      market: debounced.market,
      sku: debounced.sku,
      category: debounced.category,
      search: debounced.search,
      pinnedOnly,
    });
    activeQs.forEach((val, key) => next.set(key, val));
    const nextStr = next.toString();
    if (nextStr !== searchParams.toString()) {
      lastWrittenQsRef.current = nextStr;
      setSearchParams(next, { replace: true });
    }
  }, [range, debounced, pinnedOnly, searchParams, setSearchParams]);

  const hasActiveFilters = Boolean(
    range !== "all" ||
      retailerInput.trim() ||
      marketInput.trim() ||
      skuInput.trim() ||
      categoryInput.trim() ||
      searchInput.trim() ||
      pinnedOnly,
  );

  const resetAllFilters = useCallback(() => {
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
    for (const key of ["range", "retailer", "market", "sku", "category", "search", "pinned"]) {
      next.delete(key);
    }
    lastWrittenQsRef.current = next.toString();
    setSearchParams(next, { replace: true });
    setFetchKey((k) => k + 1);
  }, [searchParams, setSearchParams]);

  const togglePinnedOnly = () => {
    setPinnedOnly((prev) => !prev);
  };

  const copyWallLink = useCallback(async () => {
    const qs = buildWallQueryParams({
      range,
      retailer: retailerInput,
      market: marketInput,
      sku: skuInput,
      category: categoryInput,
      search: searchInput,
      pinnedOnly,
    }).toString();
    const origin =
      typeof window !== "undefined" &&
      window.location.hostname !== "spark.igniteproductions.co"
        ? window.location.origin
        : clientOrigin();
    const url = `${origin}/photo-wall${qs ? `?${qs}` : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
      showAlert("Filtered photo wall link copied.", "success");
    } catch {
      showAlert(`Photo wall link ready: ${url}`, "info");
    }
  }, [
    range,
    retailerInput,
    marketInput,
    skuInput,
    categoryInput,
    searchInput,
    pinnedOnly,
    showAlert,
  ]);

  const viewOnly = useViewOnly();
  const buildDeckHref = useMemo(() => {
    const qs = new URLSearchParams({ deck: "1" });
    if (debounced.retailer) qs.set("retailer", debounced.retailer);
    if (debounced.market) qs.set("market", debounced.market);
    return `/buyer-report?${qs.toString()}`;
  }, [debounced.retailer, debounced.market]);

  return (
    <div className="space-y-5 w-full max-w-[1600px] spark-scale">
      <SparkHubTabs tabs={PHOTOS_HUB_TABS} ariaLabel="Photo views" />

      <SparkPageHeader
        eyebrow={viewOnly ? "Photos" : "Photos · Buyer pitch curation"}
        title={viewOnly ? "Photo wall" : "Curate demo proof for buyer decks"}
        support={
          viewOnly ? (
            summary.loaded ? (
              `${summary.visibleCount} of ${summary.total} approved demo photos.`
            ) : undefined
          ) : summary.loaded ? (
            scope.active ? (
              <>
                Showing <strong className="mono tab-num">{summary.visibleCount}</strong> in{" "}
                {scope.summaryLabel || "My Territory"} (
                <strong className="mono tab-num">{summary.total}</strong> total) ·{" "}
                <strong className="mono tab-num">{summary.pinnedCount}</strong> pinned for QBR decks
              </>
            ) : (
              <>
                Showing <strong className="mono tab-num">{summary.visibleCount}</strong> of{" "}
                <strong className="mono tab-num">{summary.total}</strong> photos ·{" "}
                <strong className="mono tab-num">{summary.pinnedCount}</strong> pinned for QBR decks
              </>
            )
          ) : (
            "Pin top in-store execution photos to include directly in Buyer Pitch Decks."
          )
        }
        action={
          <div className="flex items-center gap-2 flex-wrap">
            {summary.visibleCount > 0 ? (
              <CanEdit>
              <button
                type="button"
                data-testid="photo-wall-share-album-btn"
                disabled={summary.sharingAlbum}
                onClick={() => shareTriggerRef.current?.()}
                className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold disabled:opacity-60"
              >
                <Link2 size={13.5} strokeWidth={1.9} aria-hidden />
                <span>
                  {summary.sharingAlbum ? "Creating link…" : "Share Album"}
                </span>
              </button>
              </CanEdit>
            ) : null}
            {summary.visibleCount > 0 ? (
              <button
                type="button"
                onClick={() => csvTriggerRef.current?.()}
                className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold"
              >
                <FileSpreadsheet size={13.5} strokeWidth={1.9} aria-hidden />
                <span>Export Photo Manifest CSV</span>
              </button>
            ) : null}
            {summary.visibleCount > 0 ? (
              <button
                type="button"
                disabled={Boolean(summary.zipProgress)}
                onClick={() => zipTriggerRef.current?.()}
                className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold disabled:opacity-60"
              >
                <Download size={13.5} strokeWidth={1.9} aria-hidden />
                <span>
                  {summary.zipProgress
                    ? `Zipping ${summary.zipProgress.done}/${summary.zipProgress.total}…`
                    : `Photos .zip (${summary.visibleCount})`}
                </span>
              </button>
            ) : null}
            <Link
              to={buildDeckHref}
              className="spark-btn-primary !px-4 !py-2 !text-xs font-bold"
            >
              <span>
                Build Buyer Deck ({summary.pinnedCount}{" "}
                {summary.pinnedCount === 1 ? "pin" : "pins"})
              </span>
              <ArrowRight size={13.5} strokeWidth={2.1} aria-hidden />
            </Link>
          </div>
        }
      />

      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => setMode("national")}
      />

      {/* Styled filter toolbar with derived dropdown/datalist options */}
      <div className="spark-card p-3.5 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={13.5}
              strokeWidth={1.9}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              style={META}
            />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="Search captions or stores"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search captions, stores, or notes… (/)"
              className="spark-input w-full pl-8 pr-8 py-2 rounded-lg text-xs"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded bg-transparent border-0 cursor-pointer"
                style={META}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          <div className="overflow-x-auto max-w-full">
            <LeafTabs
              size="sm"
              ariaLabel="Date range"
              options={DATE_RANGE_OPTIONS}
              value={range}
              onChange={setRange}
            />
          </div>

          <button
            type="button"
            aria-pressed={pinnedOnly}
            onClick={togglePinnedOnly}
            className={`${
              pinnedOnly ? "spark-btn-primary" : "spark-btn-ghost"
            } !px-3 !py-1.5 !text-xs font-semibold whitespace-nowrap`}
          >
            <Pin size={12.5} strokeWidth={2} aria-hidden />
            <span>Pinned only</span>
            {summary.loaded ? (
              <span className="mono text-xs opacity-80 tab-num">
                ({summary.pinnedCount})
              </span>
            ) : null}
          </button>

          <button
            type="button"
            data-testid="photo-wall-select-mode-btn"
            aria-pressed={selectMode}
            disabled={summary.loaded && summary.visibleCount === 0}
            onClick={() => setSelectMode((prev) => !prev)}
            className={`${
              selectMode ? "spark-btn-primary" : "spark-btn-ghost"
            } !px-3 !py-1.5 !text-xs font-semibold whitespace-nowrap disabled:opacity-45`}
          >
            <CheckSquare size={12.5} strokeWidth={2} aria-hidden />
            <span>{selectMode ? "Done selecting" : "Select photos"}</span>
          </button>

          <button
            type="button"
            data-testid="photo-wall-copy-link-btn"
            onClick={() => void copyWallLink()}
            className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold whitespace-nowrap"
          >
            {linkCopied ? (
              <Check size={12.5} strokeWidth={2.2} aria-hidden />
            ) : (
              <Copy size={12.5} strokeWidth={1.9} aria-hidden />
            )}
            <span>{linkCopied ? "Link copied" : "Copy wall link"}</span>
          </button>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetAllFilters}
              className="spark-btn-ghost !border-transparent !px-2.5 !py-1.5 !text-xs font-medium whitespace-nowrap"
            >
              <X size={12.5} strokeWidth={2} aria-hidden />
              <span>Clear filters</span>
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <input
            aria-label="Filter by retailer or store"
            list="photo-wall-retailers"
            value={retailerInput}
            onChange={(e) => setRetailerInput(e.target.value)}
            placeholder="All retailers / stores…"
            className="spark-input w-full px-3 py-2 rounded-lg text-xs"
          />
          <datalist id="photo-wall-retailers">
            {filterOptions.retailers.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>

          <input
            aria-label="Filter by market or state"
            list="photo-wall-markets"
            value={marketInput}
            onChange={(e) => setMarketInput(e.target.value)}
            placeholder="All markets / states…"
            className="spark-input w-full px-3 py-2 rounded-lg text-xs"
          />
          <datalist id="photo-wall-markets">
            {filterOptions.markets.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>

          <input
            aria-label="Filter by SKU or product"
            list="photo-wall-skus"
            value={skuInput}
            onChange={(e) => setSkuInput(e.target.value)}
            placeholder="All SKUs / products…"
            className="spark-input w-full px-3 py-2 rounded-lg text-xs"
          />
          <datalist id="photo-wall-skus">
            {filterOptions.skus.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          <select
            aria-label="Filter by photo category"
            value={categoryInput}
            onChange={(e) => setCategoryInput(e.target.value)}
            className="spark-input w-full px-3 py-2 rounded-lg text-xs"
          >
            <option value="">All photo categories</option>
            {categoryInput && !filterOptions.categories.includes(categoryInput) ? (
              <option value={categoryInput}>{categoryInput}</option>
            ) : null}
            {filterOptions.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <Suspense fallback={<PanelSkeleton label="Loading photo wall" />}>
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
          selectMode={selectMode}
          onExitSelectMode={() => setSelectMode(false)}
          onResetFilters={resetAllFilters}
          onResetToNational={() => setMode("national")}
          onSummary={setSummary}
          onOptions={mergeOptions}
          zipTriggerRef={zipTriggerRef}
          shareTriggerRef={shareTriggerRef}
          csvTriggerRef={csvTriggerRef}
          fetchKey={fetchKey}
        />
      </Suspense>
    </div>
  );
};

export default PhotoWallPage;

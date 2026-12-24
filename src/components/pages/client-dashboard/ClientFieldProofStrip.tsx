import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { Link, useNavigate } from "react-router";
import { Eye, FileText, Maximize2, Pin, Share2 } from "lucide-react";
import { ReportsFieldPhotosQuery } from "@/api/queries/ReportsFieldPhotosQuery";
import type { ReportsFieldPhotosQuery as ReportsFieldPhotosQueryType } from "@api/queries/__generated__/ReportsFieldPhotosQuery.graphql";
import { TenantPhotoGalleryQuery } from "@/api/queries/TenantPhotoGalleryQuery";
import type { TenantPhotoGalleryQuery as TenantPhotoGalleryQueryType } from "@api/queries/__generated__/TenantPhotoGalleryQuery.graphql";
import { PinnedPhotoRefsQuery } from "@/api/queries/PinnedPhotoRefsQuery";
import type { PinnedPhotoRefsQuery as PinnedPhotoRefsQueryType } from "@api/queries/__generated__/PinnedPhotoRefsQuery.graphql";
import environment, { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import SparkThumb from "@/shared/SparkThumb";
import type { PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { LikeBurst } from "@/motion/LikeBurst";
import { buildPublicRecapShareUrl } from "@/recap/recapQuickPeek";

const loadPhotoLightbox = () =>
  import("@/shared/PhotoLightbox").then((m) => ({ default: m.PhotoLightbox }));
const PhotoLightbox = lazy(loadPhotoLightbox);
const loadRecapQuickPeekSheet = () =>
  import("@/recap/RecapQuickPeekSheet").then((m) => ({
    default: m.RecapQuickPeekSheet,
  }));
const RecapQuickPeekSheet = lazy(loadRecapQuickPeekSheet);
import { recapShareOrigin } from "@/utils/publicHosts";
import { useAlertStore } from "@/store/alertStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { formatEventDate } from "@/utils/eventLabel";
import { formatEventDisplayTitle } from "@/utils/eventDisplayTitle";
import {
  FIELD_PHOTO_PAGE,
  leadLastToEnd,
  pickFieldPhotoFile,
} from "@/utils/fieldPhoto";
import { directThumbUrl, thumbSources } from "@/utils/thumb";
import {
  buildClientProofQuickPeekItem,
  loadLocalPinnedUrls,
  photosByRecap,
  RECENT_PHOTO_CARDS,
  recentPhotoLimit,
  saveLocalPinnedUrls,
  type ProofRecapMetrics,
} from "./clientProofHelpers";
import {
  computeSnapshotHorizon,
  type ClientSnapshotHorizon,
} from "./clientSnapshotHelpers";
import { RecentPhotosCarousel } from "./RecentPhotosCarousel";
import { useFailedPhotos } from "@/shared/useFailedPhotos";
import { CanEdit } from "@/shared/ViewOnly";
import { useViewOnly, useViewOnlyPending } from "@/hooks/useViewOnly";

const MENU_ICON = { size: 14, strokeWidth: 1.75, "aria-hidden": true } as const;
const MENU_ITEM = "spark-row-overflow-item [@media(hover:none)]:min-h-11 max-md:min-h-11";

type ProofFrame = {
  recapId: string;
  uuid: string;
  url: string;
  original: string;
  retailerName: string;
  stateCode: string | null;
  storeLabel: string;
  cityState: string | null;
  rawDate: string;
  dateLabel: string;
  categoryLabel: string;
  fileCount: number;
  leadLast: boolean;
};

const TOGGLE_PIN_MUTATION = `
  mutation ClientProofTogglePin($photoId: String!, $pinned: Boolean) {
    togglePhotoWallPin(photoId: $photoId, pinned: $pinned) {
      ok
      isPinned
    }
  }
`;

const PROOF_RECAP_METRICS_QUERY = `
  query ClientProofRecapPeek($uuid: ID) {
    customRecap(uuid: $uuid) {
      id
      name
      approved
      totalEngagements
      consumersSampled
      soldUnits
      customRecapFilesCount
      shareToken
      sharedAt
    }
  }
`;

export interface ClientFieldProofStripProps {
  tenantId: string;
  /** Controlled start/end window from Client Home's shared horizon switcher. */
  startDate?: string;
  endDate?: string;
  /** Fallback horizon when rendered standalone without explicit startDate/endDate. */
  horizon?: ClientSnapshotHorizon;
  /** Compact 2x2 grid, full-width 4-up strip, or the dashboard's row of recent photos. */
  layout?: "strip4" | "grid2x2" | "showcase";
  /** The reader asked for every photo, so the Photos section can open on all of them. */
  onSeeAll?: () => void;
  /** Above 0, asks the server again after a failure. */
  attempt?: number;
}

/**
 * One photo per approved demo. On the dashboard ("showcase") it is the row of
 * recent photos: a press opens the viewer, and each card's menu holds quick look,
 * the recap, copy card, pin and share. The two older layouts are a 4-up strip and
 * a 2x2 grid with those actions in each card's footer.
 */
export function ClientFieldProofStrip({
  tenantId,
  startDate: propStartDate,
  endDate: propEndDate,
  horizon = "30d",
  layout = "strip4",
  onSeeAll,
  attempt = 0,
}: ClientFieldProofStripProps) {
  const freshness = {
    fetchPolicy: attempt > 0 ? "network-only" : "store-or-network",
    fetchKey: attempt,
  } as const;
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const { startDate, endDate } = useMemo(() => {
    if (propStartDate && propEndDate) {
      return { startDate: propStartDate, endDate: propEndDate };
    }
    const w = computeSnapshotHorizon(horizon);
    return { startDate: w.startDate, endDate: w.endDate };
  }, [propStartDate, propEndDate, horizon]);

  // The same photos as the report's Photos section, so the two always agree.
  const gallery = useLazyLoadQuery<TenantPhotoGalleryQueryType>(
    TenantPhotoGalleryQuery,
    {
      tenantId,
      startDate,
      endDate,
      picksOnly: false,
      first: FIELD_PHOTO_PAGE,
      offset: 0,
      ...territoryArgs,
    },
    freshness,
  );
  // Only for what the gallery does not carry: the address and the file count.
  const recapData = useLazyLoadQuery<ReportsFieldPhotosQueryType>(
    ReportsFieldPhotosQuery,
    {
      first: RECENT_PHOTO_CARDS,
      filters: {
        tenantId,
        startDate,
        endDate,
        approved: true,
        ...territoryArgs,
      },
    },
    freshness,
  );

  const { failed: failedNow, noteFailed } = useFailedPhotos();
  // Held by recap: a photo that turns out not to load moves the others up a place.
  // The row stays as it was while the viewer is open, so the viewer can say what
  // happened to its photo in place of closing by itself.
  const [enlarged, setEnlarged] = useState<{ uuid: string; failed: ReadonlySet<string> } | null>(
    null,
  );
  const failed = enlarged?.failed ?? failedNow;
  const frames = useMemo(() => {
    const candidates: ProofFrame[] = [];
    const recaps = new Map(
      (recapData.customRecaps?.edges ?? []).map((edge) => [String(edge.node.uuid), edge.node]),
    );
    for (const shot of photosByRecap(gallery.tenantPhotoGallery.photos)) {
      const { files } = shot;
      const node = recaps.get(shot.uuid);
      const store = node?.eventRetailer || shot.store;
      const state = node?.eventState || shot.state || null;
      const picked = pickFieldPhotoFile(files, failed);
      if (!picked) continue;
      const { src, file } = picked;
      const rawCat = file.fileRecapCategory?.name?.trim() ?? "";
      const display = formatEventDisplayTitle({
        rawName: store,
        retailerName: store,
        address: node?.eventAddress,
        state,
        forClient: true,
      });
      const cleanStore = display.title || "";
      const storeLabel =
        [cleanStore, display.subtitle].filter(Boolean).join(" · ") ||
        "Field activation";
      candidates.push({
        recapId: node ? String(node.id) : "",
        uuid: shot.uuid,
        url: directThumbUrl(src, 800) || src,
        original: src,
        retailerName: cleanStore || "Field activation",
        stateCode: state,
        storeLabel,
        cityState: display.subtitle || null,
        rawDate: shot.eventDate,
        dateLabel: formatEventDate(shot.eventDate),
        categoryLabel: rawCat && !/receipt|expense/i.test(rawCat) ? rawCat : "",
        fileCount: node?.customRecapFiles?.length ?? files.length,
        leadLast: Boolean(file.leadLast),
      });
    }

    if (layout === "showcase") {
      // A receipt, a screenshot or a blurry photo only when there is nothing better to show.
      return leadLastToEnd(
        candidates.sort((a, b) => b.rawDate.localeCompare(a.rawDate)),
      ).slice(0, recentPhotoLimit(candidates.length, gallery.tenantPhotoGallery.total));
    }

    const distinct: ProofFrame[] = [];
    const overflow: ProofFrame[] = [];
    const seenStores = new Set<string>();
    for (const item of leadLastToEnd(candidates)) {
      const key = item.storeLabel.toLowerCase();
      if (seenStores.has(key)) {
        overflow.push(item);
      } else {
        seenStores.add(key);
        distinct.push(item);
      }
    }
    return leadLastToEnd([...distinct, ...overflow]).slice(0, 4);
  }, [gallery, recapData, layout, failed]);

  const [peeked, setPeeked] = useState<string | null>(null);
  const placeOf = (uuid: string | null) => {
    const at = uuid === null ? -1 : frames.findIndex((frame) => frame.uuid === uuid);
    return at === -1 ? null : at;
  };
  const lightboxIndex = placeOf(enlarged?.uuid ?? null);
  const peekIndex = placeOf(peeked);
  const setLightboxIndex = (at: number) => {
    const frame = frames[at];
    setEnlarged(frame ? { uuid: frame.uuid, failed } : null);
  };
  const [peekMounted, setPeekMounted] = useState(false);
  useEffect(() => {
    if (peekIndex !== null) setPeekMounted(true);
  }, [peekIndex]);
  const [metricsByUuid, setMetricsByUuid] = useState<
    Record<string, ProofRecapMetrics>
  >({});
  const [wallMap, setWallMap] = useState<
    Record<string, { photoId: string; isPinned: boolean }>
  >({});
  const [localPins, setLocalPins] = useState<Set<string>>(() =>
    loadLocalPinnedUrls(tenantId),
  );
  const [hasLocalOnlyPin, setHasLocalOnlyPin] = useState(false);

  useEffect(() => {
    setLocalPins(loadLocalPinnedUrls(tenantId));
    setHasLocalOnlyPin(false);
  }, [tenantId]);

  useEffect(() => {
    setEnlarged(null);
    setPeeked(null);
  }, [startDate, endDate]);

  // Single indexed lookup of pinned Photo Wall refs so Pin to Deck badges sync without hydrating 600 rows.
  // A view-only login cannot pin, and the server turns its question down.
  const viewOnly = useViewOnly();
  const viewOnlyPending = useViewOnlyPending();
  const canPin = !viewOnly && !viewOnlyPending;
  useEffect(() => {
    if (frames.length === 0 || !canPin) return;
    let cancelled = false;
    fetchQuery<PinnedPhotoRefsQueryType>(
      environment,
      PinnedPhotoRefsQuery,
      { tenantId },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled) return;
        const next: Record<string, { photoId: string; isPinned: boolean }> = {};
        for (const p of res?.pinnedPhotoRefs ?? []) {
          if (p.recapUuid && !next[p.recapUuid]) {
            next[p.recapUuid] = { photoId: p.photoId, isPinned: true };
          }
          if (p.url) {
            next[p.url] = { photoId: p.photoId, isPinned: true };
          }
        }
        setWallMap(next);
      })
      .catch(() => {
        /* localStorage fallback still works */
      });
    return () => {
      cancelled = true;
    };
  }, [frames.length, tenantId, canPin]);

  const isFramePinned = useCallback(
    (frame: ProofFrame): boolean => {
      const serverMatch = wallMap[frame.original] ?? wallMap[frame.uuid];
      if (serverMatch) {
        return serverMatch.isPinned || localPins.has(frame.original);
      }
      return localPins.has(frame.original);
    },
    [wallMap, localPins],
  );

  const togglePinFrame = useCallback(
    async (frame: ProofFrame) => {
      const currentlyPinned = isFramePinned(frame);
      const nextPinned = !currentlyPinned;

      setLocalPins((prev) => {
        const next = new Set(prev);
        if (nextPinned) next.add(frame.original);
        else next.delete(frame.original);
        saveLocalPinnedUrls(tenantId, next);
        return next;
      });

      const serverMatch = wallMap[frame.original] ?? wallMap[frame.uuid];
      let savedOnDeviceOnly = false;
      if (serverMatch?.photoId) {
        setWallMap((prev) => ({
          ...prev,
          [frame.original]: { ...serverMatch, isPinned: nextPinned },
          [frame.uuid]: { ...serverMatch, isPinned: nextPinned },
        }));
        try {
          await executeAuthenticatedGraphQL(
            TOGGLE_PIN_MUTATION,
            { photoId: serverMatch.photoId, pinned: nextPinned },
            { operationKind: "mutation" },
          );
        } catch {
          savedOnDeviceOnly = true;
        }
      } else {
        savedOnDeviceOnly = true;
      }

      if (savedOnDeviceOnly && nextPinned) {
        setHasLocalOnlyPin(true);
      }

      showAlert(
        nextPinned
          ? savedOnDeviceOnly
            ? "Pinned — saved on this device."
            : "Pinned to buyer pack."
          : "No longer pinned for buyer packs.",
        "success",
      );
    },
    [isFramePinned, tenantId, wallMap, showAlert],
  );

  const activePeekFrame = peekIndex != null ? (frames[peekIndex] ?? null) : null;

  useEffect(() => {
    if (!activePeekFrame) return;
    const uuid = activePeekFrame.uuid;
    if (metricsByUuid[uuid]) return;
    let cancelled = false;
    executeAuthenticatedGraphQL<{ customRecap?: ProofRecapMetrics | null }>(
      PROOF_RECAP_METRICS_QUERY,
      { uuid },
      { operationKind: "query" },
    )
      .then((res) => {
        const cr = res.data?.customRecap;
        if (!cancelled && cr) {
          setMetricsByUuid((prev) => ({ ...prev, [uuid]: cr }));
        }
      })
      .catch(() => {
        /* fallback frame fields still render */
      });
    return () => {
      cancelled = true;
    };
  }, [activePeekFrame, metricsByUuid]);

  const copyPublicShareLink = useCallback(
    async (shareToken?: string | null): Promise<boolean> => {
      const url = buildPublicRecapShareUrl(recapShareOrigin(), shareToken);
      if (!url) return false;
      try {
        await navigator.clipboard.writeText(url);
        showAlert("Public recap share link copied.", "success");
      } catch {
        showAlert(url, "info");
      }
      return true;
    },
    [showAlert],
  );

  const shareFrameRecap = useCallback(
    async (frame: ProofFrame) => {
      let token = metricsByUuid[frame.uuid]?.shareToken ?? null;
      if (!token) {
        try {
          const res = await executeAuthenticatedGraphQL<{
            customRecap?: ProofRecapMetrics | null;
          }>(
            PROOF_RECAP_METRICS_QUERY,
            { uuid: frame.uuid },
            { operationKind: "query" },
          );
          const cr = res.data?.customRecap;
          if (cr) {
            setMetricsByUuid((prev) => ({ ...prev, [frame.uuid]: cr }));
            token = cr.shareToken ?? null;
          }
        } catch {
          /* fall back to quick peek below */
        }
      }
      const copied = await copyPublicShareLink(token);
      if (!copied) {
        setPeeked(frame.uuid);
      }
    },
    [metricsByUuid, copyPublicShareLink],
  );

  const lightboxPhotos: PhotoLightboxItem[] = useMemo(
    () =>
      frames.map((f) => ({
        url: f.original,
        thumb: directThumbUrl(f.original, 400) || f.url,
        name: f.storeLabel,
        caption: [f.storeLabel, f.dateLabel, f.categoryLabel]
          .filter(Boolean)
          .join(" · "),
      })),
    [frames],
  );

  if (frames.length === 0 && layout !== "showcase") return null;

  const savedHere = hasLocalOnlyPin ? (
    <span
      className="text-xs font-medium px-2 py-0.5 rounded-full"
      style={{
        background: "var(--spark-surface-2)",
        color: "var(--spark-text-meta)",
        border: "1px solid var(--spark-border)",
      }}
    >
      Saved on this device
    </span>
  ) : null;

  const menu = (index: number, close: () => void) => {
    const frame = frames[index];
    const pinned = isFramePinned(frame);
    const pick = (run: () => void) => () => {
      close();
      run();
    };
    return (
      <>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={pick(() => setPeeked(frame.uuid))}
        >
          <Eye {...MENU_ICON} />
          Quick look
        </button>
        <Link
          to={`/recap/view-custom/${frame.uuid}`}
          role="menuitem"
          className={MENU_ITEM}
          onClick={close}
        >
          <FileText {...MENU_ICON} />
          Open recap
        </Link>
        <CopyBrandedCardButton
          variant="menu"
          className={MENU_ITEM}
          onStart={close}
          card={{
            kind: "field-photo",
            photoUrl: frame.original,
            fallbackPhotoUrl: frame.url,
            title: frame.storeLabel,
            subtitle: frame.dateLabel || null,
            caption: frame.categoryLabel || null,
          }}
        />
        <CanEdit>
          <button
            type="button"
            role="menuitem"
            className={MENU_ITEM}
            onClick={pick(() => void togglePinFrame(frame))}
          >
            <Pin {...MENU_ICON} />
            {pinned ? "Unpin" : "Pin"}
          </button>
          <button
            type="button"
            role="menuitem"
            className={MENU_ITEM}
            onClick={pick(() => void shareFrameRecap(frame))}
          >
            <Share2 {...MENU_ICON} />
            Share
          </button>
        </CanEdit>
      </>
    );
  };

  const peekItem = activePeekFrame
    ? buildClientProofQuickPeekItem(
        activePeekFrame,
        metricsByUuid[activePeekFrame.uuid],
      )
    : null;

  const stepPeek = (by: -1 | 1) => {
    const next = peekIndex === null ? undefined : frames[peekIndex + by];
    if (next) setPeeked(next.uuid);
  };

  const overlays = (
    <>
      {lightboxIndex != null && lightboxPhotos.length > 0 ? (
        <Suspense fallback={null}>
          <PhotoLightbox
            photos={lightboxPhotos}
            index={lightboxIndex}
            loop={lightboxPhotos.length > 1}
            onClose={() => setEnlarged(null)}
            onStep={setLightboxIndex}
          />
        </Suspense>
      ) : null}

      {peekMounted || peekItem !== null ? (
        <Suspense fallback={null}>
          <RecapQuickPeekSheet
            recap={peekItem}
            open={peekItem !== null}
            onOpenChange={(next) => {
              if (!next) setPeeked(null);
            }}
            index={peekIndex ?? 0}
            total={frames.length}
            onPrev={() => stepPeek(-1)}
            onNext={() => stepPeek(1)}
            isClient
            onCopyShareLink={async (item) => {
              await copyPublicShareLink(item.shareToken);
            }}
            onOpenFull={(item) => {
              setPeeked(null);
              navigate(`/recap/view-custom/${item.uuid}`);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );

  if (layout === "showcase") {
    return (
      <>
        <RecentPhotosCarousel
          photos={frames.map((frame) => ({
            key: frame.uuid,
            url: frame.original,
            store: frame.retailerName,
            place: [frame.cityState ?? frame.stateCode ?? "", frame.dateLabel],
            pinned: isFramePinned(frame),
          }))}
          total={gallery.tenantPhotoGallery.total}
          note={savedHere}
          onOpen={setLightboxIndex}
          onNear={() => {
            void loadPhotoLightbox().catch(() => {});
          }}
          onSeeAll={onSeeAll}
          onFailed={noteFailed}
          noneLoaded={frames.length === 0 && failed.size > 0}
          menu={menu}
        />
        {overlays}
      </>
    );
  }

  return (
    <>
      <section
        className={layout === "grid2x2" ? "spark-card p-4 sm:p-5" : "spark-card p-5 sm:p-6"}
        aria-label="Recent field proof"
      >
        <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="spark-section-title">Recent field proof</h2>
            {savedHere}
          </div>
          <div className="flex items-center gap-3.5 text-xs font-medium">
            <Link
              to="/photos"
              className="no-underline hover:underline"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Photo wall
            </Link>
            <Link
              to="/recaps/list"
              className="no-underline hover:underline"
              style={{ color: "var(--spark-text-meta)" }}
            >
              All recaps
            </Link>
          </div>
        </div>

        <div
          className={
            layout === "grid2x2"
              ? "grid grid-cols-2 gap-2.5 sm:gap-3"
              : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          }
        >
          {frames.map((frame, idx) => {
            const pinned = isFramePinned(frame);
            const isGrid = layout === "grid2x2";
            return (
              <article
                key={frame.uuid}
                className={`group flex flex-col min-w-0 ${isGrid ? "gap-1.5" : "gap-2.5"}`}
              >
                <div
                  className="relative w-full overflow-hidden rounded-[8px]"
                  style={{
                    aspectRatio: "4 / 3",
                    background: "var(--spark-surface-2)",
                    boxShadow:
                      "inset 0 0 0 1px var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <button
                    data-print-keep
                    type="button"
                    onClick={() => setPeeked(frame.uuid)}
                    aria-label={`Quick peek recap from ${frame.storeLabel}`}
                    className="block w-full h-full p-0 border-0 bg-transparent cursor-pointer"
                  >
                    <SparkThumb
                      sources={thumbSources(frame.original, 800)}
                      alt={`${frame.storeLabel}${frame.dateLabel ? ` on ${frame.dateLabel}` : ""}`}
                      className="transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                    />
                  </button>
                  {isGrid ? (
                    <button
                      type="button"
                      onPointerEnter={() => {
                        void loadPhotoLightbox().catch(() => {});
                      }}
                      onFocus={() => {
                        void loadPhotoLightbox().catch(() => {});
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxIndex(idx);
                      }}
                      aria-label={`Enlarge photo from ${frame.storeLabel}`}
                      title="Open full-screen photo lightbox"
                      className="absolute top-0 right-0 z-10 h-11 w-11 inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer transition active:scale-[0.96]"
                    >
                      <span
                        className="w-7 h-7 rounded-[8px] inline-flex items-center justify-center"
                        style={{
                          background: "rgba(15, 19, 16, 0.72)",
                          color: "#f6f6f2",
                          border: "1px solid rgba(255, 255, 255, 0.22)",
                          backdropFilter: "blur(4px)",
                        }}
                      >
                        <Maximize2 size={13} strokeWidth={2} aria-hidden />
                      </span>
                    </button>
                  ) : null}
                </div>

                {isGrid ? (
                  <div className="flex flex-col gap-1.5 min-w-0 px-0.5">
                    <button
                      type="button"
                      onPointerEnter={() => {
                        void loadRecapQuickPeekSheet().catch(() => {});
                      }}
                      onFocus={() => {
                        void loadRecapQuickPeekSheet().catch(() => {});
                      }}
                      onClick={() => setPeeked(frame.uuid)}
                      className="flex items-baseline justify-between gap-2 min-w-0 w-full text-left bg-transparent border-0 p-0 cursor-pointer"
                      title={`Quick peek recap · ${frame.storeLabel}`}
                    >
                      <span
                        className="text-xs font-medium break-words min-w-0 hover:underline"
                        style={{
                          color: "var(--spark-text)",
                          textUnderlineOffset: "3px",
                        }}
                      >
                        {frame.storeLabel}
                      </span>
                      <span
                        className="text-xs tab-num shrink-0 whitespace-nowrap"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {frame.dateLabel || "Approved"}
                      </span>
                    </button>

                    <div
                      role="group"
                      aria-label={`Actions for ${frame.storeLabel}`}
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <LikeBurst active={pinned}>
                        <CanEdit>
                        <button
                          type="button"
                          aria-pressed={pinned}
                          aria-label={
                            pinned
                              ? `Unpin photo from ${frame.storeLabel}`
                              : `Pin photo from ${frame.storeLabel} to buyer pack`
                          }
                          title={
                            pinned
                              ? "Pinned to buyer pack (click to unpin)"
                              : "Pin photo to buyer pack"
                          }
                          onClick={() => void togglePinFrame(frame)}
                          className="h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90 active:scale-[0.96]"
                          style={
                            pinned
                              ? {
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                  border: "1px solid var(--spark-lime)",
                                }
                              : {
                                  background: "var(--spark-surface-2)",
                                  color: "var(--spark-text-secondary)",
                                  border: "1px solid var(--spark-border)",
                                }
                          }
                        >
                          <Pin size={12.5} strokeWidth={2} aria-hidden />
                          <span>{pinned ? "Pinned" : "Pin"}</span>
                        </button>
                        </CanEdit>
                      </LikeBurst>
                      <CanEdit>
                      <button
                        type="button"
                        onClick={() => void shareFrameRecap(frame)}
                        aria-label={`Copy share link for ${frame.storeLabel}`}
                        title="Copy public recap share link"
                        className="h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90 active:scale-[0.96]"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-secondary)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <Share2 size={12.5} strokeWidth={2} aria-hidden />
                        <span>Share</span>
                      </button>
                      </CanEdit>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 min-w-0 px-0.5">
                    <button
                      type="button"
                      onClick={() => setPeeked(frame.uuid)}
                      className="min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                      title={`Quick peek recap · ${frame.storeLabel}`}
                    >
                      <p
                        className="text-[13px] font-medium break-words hover:underline m-0"
                        style={{
                          color: "var(--spark-text)",
                          textUnderlineOffset: "3px",
                        }}
                      >
                        {frame.storeLabel}
                      </p>
                      <p
                        className="text-xs tab-num mt-0.5 mb-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {[frame.dateLabel, frame.categoryLabel]
                          .filter(Boolean)
                          .join(" · ") || "Approved recap"}
                      </p>
                    </button>

                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      role="group"
                      aria-label={`Actions for ${frame.storeLabel}`}
                    >
                      <button
                        type="button"
                        onPointerEnter={() => {
                          void loadRecapQuickPeekSheet().catch(() => {});
                        }}
                        onFocus={() => {
                          void loadRecapQuickPeekSheet().catch(() => {});
                        }}
                        onClick={() => setPeeked(frame.uuid)}
                        title="Quick peek recap KPIs & multi-photo filmstrip"
                        className="h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition hover:opacity-85 active:scale-[0.98]"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <Eye size={12.5} strokeWidth={1.9} aria-hidden />
                        <span>Quick peek</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        aria-label={`Enlarge photo from ${frame.storeLabel}`}
                        title="Open full-screen photo lightbox"
                        className="w-8 h-8 rounded-[8px] text-xs font-semibold inline-flex items-center justify-center cursor-pointer transition hover:opacity-85 active:scale-[0.98]"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <Maximize2 size={13} strokeWidth={1.9} aria-hidden />
                      </button>

                      <LikeBurst active={pinned}>
                        <CanEdit>
                        <button
                          type="button"
                          aria-pressed={pinned}
                          onClick={() => void togglePinFrame(frame)}
                          title={
                            pinned
                              ? "Pinned to buyer pack (click to unpin)"
                              : "Pin photo to buyer pack"
                          }
                          className="h-8 px-2.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90 active:scale-[0.98]"
                          style={
                            pinned
                              ? {
                                  background: "var(--spark-lime)",
                                  color: "var(--spark-on-accent)",
                                  border: "1px solid var(--spark-lime)",
                                }
                              : {
                                  background: "var(--spark-surface-2)",
                                  color: "var(--spark-text)",
                                  border: "1px solid var(--spark-border)",
                                }
                          }
                        >
                          <Pin size={12.5} strokeWidth={2} aria-hidden />
                          <span>{pinned ? "Pinned" : "Pin"}</span>
                        </button>
                        </CanEdit>
                      </LikeBurst>

                      <CopyBrandedCardButton
                        variant="compact"
                        className="!h-8 !px-2.5"
                        card={{
                          kind: "field-photo",
                          photoUrl: frame.original,
                          fallbackPhotoUrl:
                            directThumbUrl(frame.original, 800) || frame.url,
                          title: frame.storeLabel,
                          subtitle: frame.dateLabel || null,
                          caption: frame.categoryLabel || null,
                        }}
                      />
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
      {overlays}
    </>
  );
}

export default ClientFieldProofStrip;

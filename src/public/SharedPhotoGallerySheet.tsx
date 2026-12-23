import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { useInBody } from "@/shared/useInBody";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import SparkThumb from "@/shared/SparkThumb";
import { thumbSources } from "@/utils/thumb";

export interface SharedPhotoGalleryItem {
  id?: string;
  url: string;
  title?: string | null;
  caption?: string | null;
  group?: string | null;
  meta?: string | null;
}

export interface IndexedGalleryPhoto extends SharedPhotoGalleryItem {
  originalIndex: number;
  resolvedGroup: string;
}

export interface PhotoGalleryGroup {
  name: string;
  photos: IndexedGalleryPhoto[];
}

export interface SharedPhotoGallerySheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  photos: ReadonlyArray<SharedPhotoGalleryItem>;
  /** Initial active group filter (defaults to "all"). */
  initialGroup?: string;
  /**
   * Called with the 0-based index into `photos` when a photo is clicked.
   * When omitted, `SharedPhotoGallerySheet` opens its own `PhotoLightbox`.
   */
  onSelectPhoto?: (index: number) => void;
  /** Optional Photos .zip download trigger rendered in the top bar. */
  onDownloadZip?: () => void | Promise<void>;
  zipBusy?: boolean;
  zipLabel?: string;
}

const STUDIO = {
  backdrop: "#f6f6f2",
  sheet: "#ffffff",
  surfaceSubtle: "#fafaf6",
  border: "#e2e4d8",
  ink: "#14160f",
  muted: "#5c6154",
  faint: "#5f6457",
} as const;

const DEFAULT_GROUP = "Field photos";

/**
 * Derive clean visual sections (category or store groups) while preserving
 * first-seen order and attaching each item's original index in `photos`.
 */
function buildPhotoGalleryGroups(
  photos: ReadonlyArray<SharedPhotoGalleryItem>,
  fallbackGroup = DEFAULT_GROUP,
): PhotoGalleryGroup[] {
  const map = new Map<string, IndexedGalleryPhoto[]>();
  photos.forEach((photo, originalIndex) => {
    const resolvedGroup = (photo.group || "").trim() || fallbackGroup;
    const list = map.get(resolvedGroup) ?? [];
    list.push({ ...photo, originalIndex, resolvedGroup });
    map.set(resolvedGroup, list);
  });
  return Array.from(map.entries()).map(([name, groupPhotos]) => ({
    name,
    photos: groupPhotos,
  }));
}

/**
 * Full-width light-paper photo gallery sheet inspired by KAYAK's category-first
 * media explorer, calibrated to Spark studio tokens (#f6f6f2 / #ffffff / #e2e4d8 / #14160f).
 *
 * Clicking any photo opens `PhotoLightbox` directly at the chosen photo's index
 * in the source `photos` array.
 */
export function SharedPhotoGallerySheet({
  open,
  onClose,
  title = "Activation photos",
  photos,
  initialGroup = "all",
  onSelectPhoto,
  onDownloadZip,
  zipBusy = false,
  zipLabel,
}: SharedPhotoGallerySheetProps) {
  const [activeGroup, setActiveGroup] = useState<string>(initialGroup || "all");
  const [query, setQuery] = useState("");
  const [internalLightboxIndex, setInternalLightboxIndex] = useState<
    number | null
  >(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveGroup(initialGroup || "all");
      setQuery("");
      setInternalLightboxIndex(null);
    }
  }, [open, initialGroup]);

  useEscapeClose(open, onClose, { priority: LAYER_PRIORITY.SHEET });
  const inBody = useInBody(open);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open || internalLightboxIndex != null || typeof document === "undefined") {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !root.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, internalLightboxIndex]);

  const allGroups = useMemo(() => buildPhotoGalleryGroups(photos), [photos]);

  const trimmedQuery = query.trim().toLowerCase();
  const showSearch = photos.length > 8;

  const filteredGroups = useMemo(() => {
    const byGroup =
      activeGroup === "all"
        ? allGroups
        : allGroups.filter((g) => g.name === activeGroup);

    if (!trimmedQuery) return byGroup;

    return byGroup
      .map((g) => ({
        ...g,
        photos: g.photos.filter((p) => {
          const haystack = [p.title, p.caption, p.group, p.meta]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(trimmedQuery);
        }),
      }))
      .filter((g) => g.photos.length > 0);
  }, [allGroups, activeGroup, trimmedQuery]);

  const visibleCount = useMemo(
    () => filteredGroups.reduce((sum, g) => sum + g.photos.length, 0),
    [filteredGroups],
  );

  const mosaicPhotos = useMemo(() => photos.slice(0, 4), [photos]);

  const internalLightboxItems = useMemo<PhotoLightboxItem[]>(
    () =>
      photos.map((p) => ({
        url: p.url,
        name: p.title || p.group || undefined,
        caption: [p.caption, p.meta].filter(Boolean).join(" · ") || undefined,
      })),
    [photos],
  );

  const handlePhotoClick = useCallback(
    (originalIndex: number) => {
      if (onSelectPhoto) {
        onSelectPhoto(originalIndex);
      } else {
        setInternalLightboxIndex(originalIndex);
      }
    },
    [onSelectPhoto],
  );

  const scrollStrip = (dir: -1 | 1) => {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  if (!open) return null;

  const isFiltered = activeGroup !== "all" || Boolean(trimmedQuery);
  const countText = isFiltered
    ? `${visibleCount.toLocaleString("en-US")} of ${photos.length.toLocaleString("en-US")} photos`
    : `${photos.length.toLocaleString("en-US")} ${photos.length === 1 ? "photo" : "photos"}`;

  return inBody(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${title} gallery`}
      className="spark-scale fixed inset-0 m-0 z-[60] flex flex-col p-0 sm:p-4 md:p-6"
      style={{
        background: STUDIO.backdrop,
        color: STUDIO.ink,
        colorScheme: "light",
      }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="relative flex flex-col w-full max-w-7xl mx-auto h-full overflow-hidden sm:rounded-2xl"
        style={{
          background: STUDIO.sheet,
          border: `1px solid ${STUDIO.border}`,
          boxShadow: "0 18px 48px rgba(20, 22, 15, 0.1)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Single clean top bar */}
        <header
          className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5"
          style={{
            background: STUDIO.sheet,
            borderBottom: `1px solid ${STUDIO.border}`,
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close photo gallery"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
              style={{
                background: STUDIO.backdrop,
                border: `1px solid ${STUDIO.border}`,
                color: STUDIO.ink,
              }}
            >
              <X size={14} strokeWidth={2} />
              Close
            </button>
            <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
              <h2
                className="display text-base sm:text-lg font-semibold truncate m-0"
                style={{ color: STUDIO.ink, letterSpacing: "-0.02em" }}
              >
                {title}
              </h2>
              <span
                className="text-xs font-medium tab-num shrink-0"
                style={{ color: STUDIO.muted }}
              >
                {countText}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {showSearch ? (
              <label className="relative inline-flex items-center">
                <Search
                  size={13}
                  strokeWidth={1.9}
                  aria-hidden
                  className="pointer-events-none absolute left-2.5"
                  style={{ color: STUDIO.faint }}
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search stores or captions…"
                  aria-label="Search gallery photos"
                  className="pl-8 pr-3 py-1.5 rounded-lg text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1 w-48 sm:w-56"
                  style={{
                    background: STUDIO.surfaceSubtle,
                    border: `1px solid ${STUDIO.border}`,
                    color: STUDIO.ink,
                  }}
                />
              </label>
            ) : null}

            {onDownloadZip && photos.length > 0 ? (
              <button
                type="button"
                disabled={zipBusy}
                onClick={() => void onDownloadZip()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90 disabled:opacity-55 cursor-pointer shrink-0"
                style={{
                  background: STUDIO.ink,
                  color: "#ffffff",
                  border: `1px solid ${STUDIO.ink}`,
                }}
              >
                <Download size={13} strokeWidth={1.9} />
                {zipBusy ? "Zipping…" : zipLabel || "Photos .zip"}
              </button>
            ) : null}
          </div>
        </header>

        {/* Horizontal clickable strip of visual category/store thumbnail tiles */}
        {photos.length > 0 ? (
          <div
            className="shrink-0 relative px-4 sm:px-6 py-3"
            style={{
              background: STUDIO.sheet,
              borderBottom: `1px solid ${STUDIO.border}`,
            }}
          >
            <div className="flex items-center gap-2">
              {allGroups.length > 4 ? (
                <button
                  type="button"
                  onClick={() => scrollStrip(-1)}
                  aria-label="Scroll photo categories left"
                  className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0 cursor-pointer transition hover:opacity-80"
                  style={{
                    background: STUDIO.sheet,
                    border: `1px solid ${STUDIO.border}`,
                    color: STUDIO.ink,
                  }}
                >
                  <ChevronLeft size={14} />
                </button>
              ) : null}

              <div
                ref={stripRef}
                role="tablist"
                aria-label="Photo categories"
                className="flex items-start gap-2.5 overflow-x-auto pb-0.5 flex-1 min-w-0"
              >
                {/* All photos 2x2 mosaic tile */}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeGroup === "all"}
                  onClick={() => setActiveGroup("all")}
                  className="group shrink-0 w-[108px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                >
                  <div
                    className="w-[108px] h-[68px] rounded-lg overflow-hidden transition"
                    style={{
                      border:
                        activeGroup === "all"
                          ? `2px solid ${STUDIO.ink}`
                          : `1px solid ${STUDIO.border}`,
                      background: STUDIO.backdrop,
                    }}
                  >
                    {mosaicPhotos.length >= 2 ? (
                      <div
                        className={`grid grid-cols-2 ${
                          mosaicPhotos.length >= 3 ? "grid-rows-2" : "grid-rows-1"
                        } gap-[1.5px] w-full h-full`}
                      >
                        {mosaicPhotos.map((mp, idx) => (
                          <div
                            key={`${mp.url}-${idx}`}
                            className={`w-full h-full overflow-hidden ${
                              mosaicPhotos.length === 3 && idx === 0
                                ? "row-span-2"
                                : ""
                            }`}
                          >
                            <SparkThumb
                              sources={thumbSources(mp.url, 400)}
                              alt=""
                            />
                          </div>
                        ))}
                      </div>
                    ) : mosaicPhotos[0] ? (
                      <SparkThumb
                        sources={thumbSources(mosaicPhotos[0].url, 400)}
                        alt=""
                      />
                    ) : null}
                  </div>
                  <p
                    className="mt-1.5 text-xs truncate m-0"
                    style={{
                      color: activeGroup === "all" ? STUDIO.ink : STUDIO.muted,
                      fontWeight: activeGroup === "all" ? 700 : 500,
                    }}
                  >
                    All photos
                  </p>
                  <p
                    className="text-xs tab-num m-0"
                    style={{ color: STUDIO.faint }}
                  >
                    {photos.length.toLocaleString("en-US")}
                  </p>
                </button>

                {/* Individual visual category / store thumbnail tiles */}
                {allGroups.map((group) => {
                  const selected = activeGroup === group.name;
                  const cover = group.photos[0];
                  return (
                    <button
                      key={group.name}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() =>
                        setActiveGroup((prev) =>
                          prev === group.name ? "all" : group.name,
                        )
                      }
                      className="group shrink-0 w-[108px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                    >
                      <div
                        className="w-[108px] h-[68px] rounded-lg overflow-hidden transition"
                        style={{
                          border: selected
                            ? `2px solid ${STUDIO.ink}`
                            : `1px solid ${STUDIO.border}`,
                          background: STUDIO.backdrop,
                        }}
                      >
                        {cover ? (
                          <SparkThumb
                            sources={thumbSources(cover.url, 400)}
                            alt={group.name}
                            className="transition-transform duration-200 group-hover:scale-[1.04]"
                          />
                        ) : null}
                      </div>
                      <p
                        className="mt-1.5 text-xs truncate m-0"
                        style={{
                          color: selected ? STUDIO.ink : STUDIO.muted,
                          fontWeight: selected ? 700 : 500,
                        }}
                        title={group.name}
                      >
                        {group.name}
                      </p>
                      <p
                        className="text-xs tab-num m-0"
                        style={{ color: STUDIO.faint }}
                      >
                        {group.photos.length.toLocaleString("en-US")}
                      </p>
                    </button>
                  );
                })}
              </div>

              {allGroups.length > 4 ? (
                <button
                  type="button"
                  onClick={() => scrollStrip(1)}
                  aria-label="Scroll photo categories right"
                  className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0 cursor-pointer transition hover:opacity-80"
                  style={{
                    background: STUDIO.sheet,
                    border: `1px solid ${STUDIO.border}`,
                    color: STUDIO.ink,
                  }}
                >
                  <ChevronRight size={14} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Left-labeled grouped 2-up / wide photo sections */}
        <div
          className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-2"
          style={{ background: STUDIO.sheet }}
        >
          {filteredGroups.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-semibold m-0" style={{ color: STUDIO.ink }}>
                No matching photos
              </p>
              <p className="text-xs m-0" style={{ color: STUDIO.muted }}>
                Try another search term or view all photos.
              </p>
              {isFiltered ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup("all");
                    setQuery("");
                  }}
                  className="mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    background: STUDIO.backdrop,
                    border: `1px solid ${STUDIO.border}`,
                    color: STUDIO.ink,
                  }}
                >
                  Show all photos
                </button>
              ) : null}
            </div>
          ) : (
            filteredGroups.map((group, groupIdx) => (
              <section
                key={group.name}
                aria-label={group.name}
                className="grid grid-cols-1 md:grid-cols-[190px_minmax(0,1fr)] gap-4 md:gap-7 py-6"
                style={
                  groupIdx > 0
                    ? { borderTop: `1px solid ${STUDIO.border}` }
                    : undefined
                }
              >
                <div className="md:sticky md:top-5 self-start space-y-0.5">
                  <h3
                    className="display text-sm sm:text-base font-semibold m-0"
                    style={{ color: STUDIO.ink, letterSpacing: "-0.015em" }}
                  >
                    {group.name}
                  </h3>
                  <p
                    className="text-xs tab-num m-0"
                    style={{ color: STUDIO.muted }}
                  >
                    {group.photos.length.toLocaleString("en-US")}{" "}
                    {group.photos.length === 1 ? "photo" : "photos"}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {group.photos.map((photo, idx) => {
                    const isWide =
                      group.photos.length === 1 ||
                      idx % 3 === 2 ||
                      (idx === group.photos.length - 1 && idx % 3 === 0);
                    const label =
                      photo.caption ||
                      photo.title ||
                      `${group.name} photo ${idx + 1}`;
                    return (
                      <figure
                        key={photo.id || `${photo.url}-${photo.originalIndex}`}
                        className={`group m-0 rounded-xl overflow-hidden flex flex-col ${
                          isWide ? "sm:col-span-2" : ""
                        }`}
                        style={{
                          background: STUDIO.sheet,
                          border: `1px solid ${STUDIO.border}`,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handlePhotoClick(photo.originalIndex)}
                          aria-label={`Open photo ${photo.originalIndex + 1}: ${label}`}
                          className={`relative block w-full p-0 border-0 bg-transparent cursor-zoom-in overflow-hidden ${
                            isWide
                              ? "aspect-[16/10] max-h-[440px]"
                              : "aspect-[4/3]"
                          }`}
                        >
                          <div className="absolute inset-0 w-full h-full">
                            <SparkThumb
                              sources={thumbSources(photo.url, isWide ? 800 : 400)}
                              alt={label}
                              className="object-[center_30%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                            />
                          </div>
                        </button>
                        {photo.title || photo.caption || photo.meta ? (
                          <figcaption
                            className="px-3 py-2 flex items-baseline justify-between gap-2 flex-wrap"
                            style={{
                              borderTop: `1px solid ${STUDIO.border}`,
                              background: STUDIO.surfaceSubtle,
                            }}
                          >
                            <span
                              className="text-xs font-medium truncate"
                              style={{ color: STUDIO.ink }}
                            >
                              {photo.caption || photo.title}
                            </span>
                            {photo.meta ? (
                              <span
                                className="text-xs tab-num shrink-0"
                                style={{ color: STUDIO.muted }}
                              >
                                {photo.meta}
                              </span>
                            ) : null}
                          </figcaption>
                        ) : null}
                      </figure>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>

      {!onSelectPhoto &&
      internalLightboxIndex !== null &&
      internalLightboxItems[internalLightboxIndex] ? (
        <PhotoLightbox
          photos={internalLightboxItems}
          index={internalLightboxIndex}
          loop={internalLightboxItems.length > 1}
          onClose={() => setInternalLightboxIndex(null)}
          onStep={setInternalLightboxIndex}
        />
      ) : null}
    </div>,
  );
}

export default SharedPhotoGallerySheet;

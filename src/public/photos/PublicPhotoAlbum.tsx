import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { Check, Copy, Download, Printer } from "lucide-react";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { RecapDocument } from "@/recap/RecapDocument";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { directThumbUrl } from "@/utils/thumb";
import type { CssVariablesMap } from "@/utils/tenantThemeConfig";
import {
  normalizePhotoAlbumPayload,
  type NormalizedPhotoAlbum,
  type RawPhotoAlbumPayload,
} from "./publicPhotoAlbumHelpers";

type NormalizedPhotoAlbumItem = NormalizedPhotoAlbum["photos"][number];

const INK = "var(--recap-text, #14160f)";
const MUTED = "var(--recap-muted, #5c6154)";
const BORDER = "var(--recap-border, #e2e4d8)";

/**
 * Asymmetric editorial lookbook hero spread for shared photo albums:
 * - 3+ photos: 2-column hero plate on the left + 2 stacked proof stills on the right (md+).
 * - 2 photos: balanced 2-column editorial spread.
 * - 1 photo: wide single feature plate.
 * Every still triggers the parent PhotoLightbox at its exact index.
 */
export function PublicPhotoAlbumHeroSpread({
  photos,
  onOpen,
}: {
  photos: readonly NormalizedPhotoAlbumItem[];
  onOpen: (idx: number) => void;
}) {
  const lead = photos.slice(0, 3);
  if (lead.length === 0) return null;

  const renderTile = (
    p: NormalizedPhotoAlbumItem,
    idx: number,
    options: { aspectClass: string; prominent?: boolean; className?: string },
  ) => (
    <article
      key={p.id || `${p.url}-${idx}`}
      className={`rounded-2xl overflow-hidden flex flex-col editorial-photo-frame break-inside-avoid ${options.className ?? ""}`.trim()}
      style={{
        background: "#ffffff",
        border: `1px solid ${BORDER}`,
      }}
    >
      <button
        type="button"
        onClick={() => onOpen(idx)}
        aria-label={p.caption || p.store || p.retailer || `Inspect field photo ${idx + 1}`}
        className="group block w-full flex-1 text-left cursor-zoom-in p-0 border-0 overflow-hidden"
        style={{ background: "#f2f3ec" }}
      >
        <RecapPhotoImg
          displayUrl={p.url}
          rawUrl={p.url}
          width={options.prominent ? "full" : 800}
          preferDirectThumb
          eager
          alt={p.caption || p.store || p.retailer || "Field photo"}
          className={`w-full ${options.aspectClass}`}
          imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
        />
      </button>
      <div
        className={options.prominent ? "p-4 space-y-1 text-xs" : "p-3 space-y-0.5 text-xs"}
        style={{ borderTop: `1px solid ${BORDER}` }}
      >
        <p
          className={options.prominent ? "font-semibold text-sm m-0" : "font-semibold m-0 truncate"}
          style={{ color: INK }}
        >
          {p.store || p.retailer || p.category || "Verified door"}
        </p>
        <p className="m-0 tab-num truncate" style={{ color: MUTED }}>
          {[p.market, p.eventDate, p.category].filter(Boolean).join(" · ")}
        </p>
        {p.caption ? (
          <p
            className="m-0 pt-1 leading-snug line-clamp-2"
            style={{ color: INK }}
          >
            {p.caption}
          </p>
        ) : null}
      </div>
    </article>
  );

  if (lead.length === 1) {
    return (
      <section
        aria-label="Editorial highlight spread"
        data-testid="public-photo-album-hero-spread"
        className="max-w-3xl"
      >
        {renderTile(lead[0], 0, {
          aspectClass: "aspect-[16/10]",
          prominent: true,
        })}
      </section>
    );
  }

  if (lead.length === 2) {
    return (
      <section
        aria-label="Editorial highlight spread"
        data-testid="public-photo-album-hero-spread"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        {lead.map((p, idx) =>
          renderTile(p, idx, {
            aspectClass: "aspect-[4/3]",
            prominent: idx === 0,
          }),
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Editorial highlight spread"
      data-testid="public-photo-album-hero-spread"
      className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch"
    >
      {renderTile(lead[0], 0, {
        aspectClass: "aspect-[4/3] md:h-full md:aspect-auto md:min-h-[340px]",
        prominent: true,
        className: "md:col-span-2",
      })}
      <div className="grid grid-cols-2 md:grid-cols-1 gap-4">
        {renderTile(lead[1], 1, { aspectClass: "aspect-[4/3]" })}
        {renderTile(lead[2], 2, { aspectClass: "aspect-[4/3]" })}
      </div>
    </section>
  );
}

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

export const PublicPhotoAlbum: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<NormalizedPhotoAlbum | null>(null);
  const [brandStyle, setBrandStyle] = useState<{
    primary?: string | null;
    cssVariables?: CssVariablesMap | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [marketFilter, setMarketFilter] = useState<string>("all");
  const [copiedLink, setCopiedLink] = useState(false);
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!token) {
      setError("This photo album link isn't valid. Double-check it or ask for a new one.");
      setLoading(false);
      return;
    }
    const base = apiOrigin();
    fetch(`${base}/api/public/photo-album/${encodeURIComponent(token)}`, {
      credentials: "omit",
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 410
              ? "This photo album link has expired. Ask your Ignite contact for a fresh one."
              : "This photo album link has expired or is invalid.",
          );
        }
        return (await res.json()) as RawPhotoAlbumPayload;
      })
      .then((json) => {
        if (active) {
          setData(normalizePhotoAlbumPayload(json));
          const rawBrand = json.brand as
            | (NonNullable<RawPhotoAlbumPayload["brand"]> & {
                primary?: string | null;
                cssVariables?: CssVariablesMap | null;
              })
            | null
            | undefined;
          setBrandStyle(
            rawBrand
              ? {
                  primary: rawBrand.primary ?? rawBrand.primaryColor ?? null,
                  cssVariables: rawBrand.cssVariables ?? null,
                }
              : null,
          );
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message || "Could not load photo album.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const categories = useMemo(() => {
    if (!data) return [];
    return Array.from(
      new Set(data.photos.map((p) => p.category).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const markets = useMemo(() => {
    if (!data) return [];
    return Array.from(
      new Set(data.photos.map((p) => p.market).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const visiblePhotos = useMemo(() => {
    if (!data) return [];
    return data.photos.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
      if (marketFilter !== "all" && p.market !== marketFilter) return false;
      return true;
    });
  }, [data, categoryFilter, marketFilter]);

  const lightboxItems: PhotoLightboxItem[] = useMemo(
    () =>
      visiblePhotos.map((p) => ({
        url: p.url,
        thumb: directThumbUrl(p.url, 400) || p.url,
        name: p.store || p.retailer || p.category || "Field photo",
        caption: [p.store || p.retailer, p.market, p.eventDate, p.caption]
          .filter(Boolean)
          .join(" · "),
      })),
    [visiblePhotos],
  );

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard unavailable in restricted embeds
    }
  };

  const handleDownloadZip = async () => {
    if (!data || visiblePhotos.length === 0 || zipProgress) return;
    setZipProgress({ done: 0, total: visiblePhotos.length });
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: data.brandName,
        store: marketFilter !== "all" ? marketFilter : "curated_album",
        date: new Date().toISOString().slice(0, 10),
        fallback: "curated_photo_album",
      });
      await downloadRecapPhotosZip(
        visiblePhotos.map((p) => ({
          url: p.url,
          prefix: [p.eventDate?.slice(0, 10), p.store || p.retailer, p.category]
            .filter(Boolean)
            .join("_"),
        })),
        zipName,
        {
          onProgress: (done, totalCount) =>
            setZipProgress({ done, total: totalCount }),
        },
      );
    } finally {
      setZipProgress(null);
    }
  };

  if (loading) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <TenantBrandedRecap className="min-h-dvh">
          <RecapDocument page>
            <main
              className="recap-doc-body space-y-6"
              aria-busy="true"
              aria-label="Loading curated photo album"
            >
              <header className="px-1 pt-1 space-y-2">
                <div
                  className="skeleton-block rounded"
                  style={{ height: 12, width: 170 }}
                />
                <div
                  className="skeleton-block rounded-lg"
                  style={{ height: 36, width: "min(62%, 380px)" }}
                />
              </header>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="rounded-xl overflow-hidden"
                    style={{
                      background: "#ffffff",
                      border: `1px solid ${BORDER}`,
                    }}
                  >
                    <div
                      className="skeleton-block w-full"
                      style={{ aspectRatio: "4 / 3" }}
                    />
                    <div className="p-3 space-y-1.5">
                      <div
                        className="skeleton-block rounded"
                        style={{ height: 13, width: "68%" }}
                      />
                      <div
                        className="skeleton-block rounded"
                        style={{ height: 11, width: "45%" }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </main>
          </RecapDocument>
        </TenantBrandedRecap>
      </PublicPaperAppearanceGuard>
    );
  }

  if (error || !data) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Curated field album"
          title="This photo album is unavailable."
          message={error || "This link may have expired."}
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const showCategoryPills = categories.length >= 2;
  const showMarketPills = markets.length >= 2;

  return (
    <PublicPaperAppearanceGuard className="min-h-dvh">
      <TenantBrandedRecap
        cssVariables={brandStyle?.cssVariables}
        primary={brandStyle?.primary}
        className="min-h-dvh"
      >
        <RecapDocument
          page
          brandName={data.brandName}
          brandLogoUrl={data.brandLogoUrl}
          status={`${data.photoCount} ${data.photoCount === 1 ? "PHOTO" : "PHOTOS"}`}
      actions={
        <div className="no-print print:hidden flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-85 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            style={{
              background: "#ffffff",
              color: INK,
              border: `1px solid ${BORDER}`,
            }}
          >
            {copiedLink ? (
              <Check size={13} strokeWidth={2.1} aria-hidden="true" />
            ) : (
              <Copy size={13} strokeWidth={1.9} aria-hidden="true" />
            )}
            <span>{copiedLink ? "Copied" : "Copy link"}</span>
          </button>
          {visiblePhotos.length > 0 ? (
            <button
              type="button"
              disabled={Boolean(zipProgress)}
              onClick={() => void handleDownloadZip()}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-85 active:scale-[0.98] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              style={{
                background: "#ffffff",
                color: INK,
                border: `1px solid ${BORDER}`,
              }}
            >
              <Download size={13} strokeWidth={1.9} aria-hidden="true" />
              <span className="tab-num">
                {zipProgress
                  ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                  : `Photos .zip (${visiblePhotos.length})`}
              </span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            style={{
              background: "#14160f",
              color: "#ffffff",
              border: "1px solid #14160f",
            }}
          >
            <Printer size={13} strokeWidth={1.9} aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      }
    >
      <main className="recap-doc-body space-y-6">
        <header className="px-1 pt-1 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <p
              className="mono text-xs font-semibold uppercase tracking-widest m-0 tab-num"
              style={{ color: MUTED }}
            >
              {data.brandName} · Curated Field Album · {data.photoCount}{" "}
              {data.photoCount === 1 ? "photo" : "photos"}
            </p>
            <h1
              className="editorial-serif font-medium m-0"
              style={{
                fontSize: "clamp(1.8rem, 4vw, 2.75rem)",
                letterSpacing: "-0.02em",
                lineHeight: 1.08,
                color: INK,
              }}
            >
              {data.title}
            </h1>
            {data.subtitle ? (
              <p
                className="text-sm sm:text-base max-w-2xl leading-relaxed m-0"
                style={{ color: MUTED }}
              >
                {data.subtitle}
              </p>
            ) : null}
          </div>
        </header>

        {showCategoryPills || showMarketPills ? (
          <div
            className="no-print print:hidden flex flex-wrap items-center gap-2 pt-1"
            aria-label="Filter album photos"
          >
            {showCategoryPills ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter("all")}
                  className="rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition"
                  style={
                    categoryFilter === "all"
                      ? {
                          background: "#14160f",
                          color: "#ffffff",
                          border: "1px solid #14160f",
                        }
                      : {
                          background: "#ffffff",
                          color: INK,
                          border: `1px solid ${BORDER}`,
                        }
                  }
                >
                  All categories ({data.photos.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className="rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition"
                    style={
                      categoryFilter === cat
                        ? {
                            background: "#14160f",
                            color: "#ffffff",
                            border: "1px solid #14160f",
                          }
                        : {
                            background: "#ffffff",
                            color: INK,
                            border: `1px solid ${BORDER}`,
                          }
                    }
                  >
                    {cat}
                  </button>
                ))}
              </div>
            ) : null}

            {showMarketPills ? (
              <select
                aria-label="Filter album by market"
                value={marketFilter}
                onChange={(e) => setMarketFilter(e.target.value)}
                className="rounded-full px-3 py-1 text-xs font-semibold cursor-pointer"
                style={{
                  background: "#ffffff",
                  color: INK,
                  border: `1px solid ${BORDER}`,
                }}
              >
                <option value="all">All markets ({markets.length})</option>
                {markets.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : null}

        {visiblePhotos.length === 0 ? (
          <div
            className="rounded-xl p-8 text-center text-sm"
            style={{
              background: "#ffffff",
              border: `1px solid ${BORDER}`,
              color: MUTED,
            }}
          >
            No photos match the selected filter.
          </div>
        ) : (
          <div className="space-y-5">
            <PublicPhotoAlbumHeroSpread
              photos={visiblePhotos}
              onOpen={(idx) => setLightboxIdx(idx)}
            />

            {visiblePhotos.length > 3 ? (
              <section
                aria-label="Additional field photos"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {visiblePhotos.slice(3).map((p, offsetIdx) => {
                  const idx = offsetIdx + 3;
                  return (
                    <article
                      key={p.id || `${p.url}-${idx}`}
                      className="rounded-xl overflow-hidden flex flex-col editorial-photo-frame break-inside-avoid"
                      style={{
                        background: "#ffffff",
                        border: `1px solid ${BORDER}`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxIdx(idx)}
                        className="block w-full text-left cursor-zoom-in p-0 border-0"
                        style={{ background: "#f2f3ec" }}
                      >
                        <RecapPhotoImg
                          displayUrl={p.url}
                          rawUrl={p.url}
                          width={800}
                          preferDirectThumb
                          eager={idx < 9}
                          alt={p.caption || p.store || p.retailer || "Field photo"}
                          className="w-full aspect-[4/3]"
                        />
                      </button>
                      <div
                        className="p-3.5 space-y-1 text-xs"
                        style={{ borderTop: `1px solid ${BORDER}` }}
                      >
                        <p className="font-semibold m-0" style={{ color: INK }}>
                          {p.store || p.retailer || p.category || "Verified door"}
                        </p>
                        <p className="m-0 tab-num" style={{ color: MUTED }}>
                          {[p.market, p.eventDate, p.category]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {p.caption ? (
                          <p
                            className="m-0 pt-1 leading-snug"
                            style={{ color: INK }}
                          >
                            {p.caption}
                          </p>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </section>
            ) : null}
          </div>
        )}

        <footer
          className="pt-4 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ borderTop: `1px solid ${BORDER}`, color: MUTED }}
        >
          <span>
            Curated field photography verified on Spark by Ignite Productions.
          </span>
          <span className="tab-num">
            {visiblePhotos.length} of {data.photoCount} shown
          </span>
        </footer>

        {lightboxIdx !== null && lightboxItems[lightboxIdx] ? (
          <PhotoLightbox
            photos={lightboxItems}
            index={lightboxIdx}
            onClose={() => setLightboxIdx(null)}
            onStep={setLightboxIdx}
            loop
          />
        ) : null}
      </main>
        </RecapDocument>
      </TenantBrandedRecap>
    </PublicPaperAppearanceGuard>
  );
};

export default PublicPhotoAlbum;

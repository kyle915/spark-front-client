import { useCallback, useMemo, useState } from "react";
import type { CampaignReportPhoto } from "./CampaignReportView";
import {
  SharedPhotoGallerySheet,
  type SharedPhotoGalleryItem,
} from "@/public/SharedPhotoGallerySheet";
import { PhotoLightbox } from "@/shared/PhotoLightbox";
import SparkThumb from "@/shared/SparkThumb";
import { thumbSources } from "@/utils/thumb";

/**
 * Editorial 1+4 Hero Bento gallery for a campaign report.
 *
 * Rendered inside the shared <CampaignReportView>, so it surfaces on BOTH the
 * authenticated admin report (/report-view/:requestId) and the public/client
 * shareable page (/report/:token) from one mount point.
 */

const C = {
  surface: "var(--recap-surface, #ffffff)",
  border: "var(--recap-border, #e2e4d8)",
  text: "var(--recap-text, #14160f)",
  muted: "var(--recap-muted, #5c6154)",
  faint: "var(--recap-faint, #7a7f70)",
} as const;

const frameStyle: React.CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 12,
};

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    className="text-xs font-medium"
    style={{
      color: C.muted,
      margin: 0,
    }}
  >
    {children}
  </p>
);

function buildCampaignGalleryItems(
  photos: ReadonlyArray<CampaignReportPhoto>,
): SharedPhotoGalleryItem[] {
  const prefixes = photos.map((p) => {
    const raw = (p.caption || "").trim();
    if (!raw) return "";
    const parts = raw.split(/\s*(?:·|—|–|\s-\s)\s*/);
    return parts.length >= 2 ? parts[0].trim() : "";
  });
  const nonEmpty = prefixes.filter(Boolean);
  const uniquePrefixes = new Set(nonEmpty);
  const usePrefixes =
    nonEmpty.length >= 2 &&
    uniquePrefixes.size >= 2 &&
    uniquePrefixes.size <= 8 &&
    nonEmpty.length > uniquePrefixes.size;

  return photos.map((p, idx) => ({
    url: p.url,
    title: p.caption || `Activation photo ${idx + 1}`,
    caption: p.caption || undefined,
    group: usePrefixes ? prefixes[idx] || "Other photos" : "Photo highlights",
  }));
}

const CampaignPhotoHighlights: React.FC<{
  photos: ReadonlyArray<CampaignReportPhoto>;
}> = ({ photos }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);

  const close = useCallback(() => setOpenIndex(null), []);
  const step = useCallback((next: number) => setOpenIndex(next), []);
  const galleryItems = useMemo(
    () => buildCampaignGalleryItems(photos),
    [photos],
  );

  if (!photos || photos.length === 0) return null;

  const hero = photos[0];
  const secondary = photos.slice(1, 5);
  const overflowCount = Math.max(0, photos.length - 5);

  return (
    <section id="campaign-report-photos" style={{ marginBottom: 28 }}>
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <SectionLabel>
          Photo highlights · {photos.length.toLocaleString("en-US")}
        </SectionLabel>
        {photos.length > 5 ? (
          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="spark-press text-xs font-semibold cursor-pointer px-2.5 py-1 rounded-lg"
            style={{
              background: "transparent",
              border: `1px solid ${C.border}`,
              color: C.text,
            }}
          >
            Show all {photos.length.toLocaleString("en-US")} photos
          </button>
        ) : null}
      </div>

      {photos.length === 1 ? (
        <figure
          style={{ ...frameStyle, margin: 0, padding: 0, overflow: "hidden" }}
          className="group editorial-photo-frame max-w-[560px] w-full"
        >
          <button
            data-print-keep
            type="button"
            onClick={() => setOpenIndex(0)}
            aria-label={
              hero.caption ? `Enlarge photo: ${hero.caption}` : "Enlarge photo 1"
            }
            className="relative block w-full p-0 border-0 bg-transparent cursor-pointer overflow-hidden aspect-[4/3]"
          >
            <div className="absolute inset-0 w-full h-full">
              <SparkThumb
                sources={thumbSources(hero.url, 800)}
                alt={hero.caption || "Activation photo 1"}
                className="object-[center_22%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
            </div>
          </button>
          {hero.caption ? (
            <figcaption
              style={{
                padding: "0.65rem 0.9rem",
                fontSize: 12.5,
                color: C.muted,
                borderTop: `1px solid ${C.border}`,
              }}
            >
              {hero.caption}
            </figcaption>
          ) : null}
        </figure>
      ) : photos.length === 2 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-[920px]">
          {photos.map((p, idx) => (
            <figure
              key={`${p.url}-${idx}`}
              style={{ ...frameStyle, margin: 0, padding: 0, overflow: "hidden" }}
              className="group flex flex-col editorial-photo-frame"
            >
              <button
                data-print-keep
                type="button"
                onClick={() => setOpenIndex(idx)}
                aria-label={
                  p.caption ? `Enlarge photo: ${p.caption}` : `Enlarge photo ${idx + 1}`
                }
                className="relative block w-full aspect-[4/3] p-0 border-0 bg-transparent cursor-pointer overflow-hidden"
              >
                <div className="absolute inset-0 w-full h-full">
                  <SparkThumb
                    sources={thumbSources(p.url, 800)}
                    alt={p.caption || `Activation photo ${idx + 1}`}
                    className="object-[center_22%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                  />
                </div>
              </button>
              {p.caption ? (
                <figcaption
                  className="shrink-0 break-words"
                  style={{
                    padding: "0.55rem 0.8rem",
                    fontSize: 12,
                    color: C.muted,
                    borderTop: `1px solid ${C.border}`,
                  }}
                >
                  {p.caption}
                </figcaption>
              ) : null}
            </figure>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.32fr_1fr] gap-3 items-stretch">
          {/* Lead editorial hero shot: on desktop, absolute-fill keeps tall portrait
              photos from stretching the entire bento grid and leaving blank space
              under the supporting 2x2 cards. */}
          <figure
            style={{ ...frameStyle, margin: 0, padding: 0, overflow: "hidden" }}
            className="group flex flex-col editorial-photo-frame"
          >
            <button
              data-print-keep
              type="button"
              onClick={() => setOpenIndex(0)}
              aria-label={
                hero.caption
                  ? `Enlarge featured photo: ${hero.caption}`
                  : "Enlarge featured photo"
              }
              className="relative block w-full aspect-[4/3] lg:aspect-auto lg:flex-1 lg:min-h-[260px] p-0 border-0 bg-transparent cursor-pointer overflow-hidden"
            >
              <div className="absolute inset-0 w-full h-full">
                <SparkThumb
                  sources={thumbSources(hero.url, 800)}
                  alt={hero.caption || "Featured activation photo"}
                  className="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                />
              </div>
            </button>
            {hero.caption ? (
              <figcaption
                className="shrink-0 break-words"
                style={{
                  padding: "0.6rem 0.85rem",
                  fontSize: 12,
                  color: C.muted,
                  borderTop: `1px solid ${C.border}`,
                }}
              >
                {hero.caption}
              </figcaption>
            ) : null}
          </figure>

          {/* Supporting 2x2 photo tiles (or 1x2 stacked column when exactly 2 supporting photos) */}
          <div
            className={`grid gap-3 ${
              secondary.length === 1
                ? "grid-cols-1"
                : secondary.length === 2
                  ? "grid-cols-2 lg:grid-cols-1"
                  : "grid-cols-2"
            }`}
          >
            {secondary.map((p, idx) => {
              const photoIdx = idx + 1;
              const isLastBentoSlot =
                idx === secondary.length - 1 && overflowCount > 0;
              return (
                <figure
                  key={`${p.url}-${photoIdx}`}
                  style={{
                    ...frameStyle,
                    margin: 0,
                    padding: 0,
                    overflow: "hidden",
                  }}
                  className="group flex flex-col editorial-photo-frame"
                >
                  <button
                    data-print-keep
                    type="button"
                    onClick={() =>
                      isLastBentoSlot
                        ? setGalleryOpen(true)
                        : setOpenIndex(photoIdx)
                    }
                    aria-label={
                      isLastBentoSlot
                        ? `Show all ${photos.length} photos (${overflowCount} more)`
                        : p.caption
                          ? `Enlarge photo: ${p.caption}`
                          : `Enlarge photo ${photoIdx + 1}`
                    }
                    className={`relative block w-full grow ${
                      secondary.length === 2 ? "aspect-[4/3] lg:aspect-[16/9]" : "aspect-[4/3]"
                    } p-0 border-0 bg-transparent cursor-pointer overflow-hidden`}
                  >
                    <div className="absolute inset-0 w-full h-full">
                      <SparkThumb
                        sources={thumbSources(p.url, 400)}
                        alt={p.caption || `Activation photo ${photoIdx + 1}`}
                        className="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.025]"
                      />
                    </div>
                    {isLastBentoSlot ? (
                      <span
                        className="absolute inset-0 flex items-center justify-center font-semibold text-sm tab-num"
                        style={{
                          background: "rgba(20, 22, 15, 0.56)",
                          backdropFilter: "blur(4px)",
                          WebkitBackdropFilter: "blur(4px)",
                          color: "#f6f6f2",
                        }}
                      >
                        +{overflowCount} more
                      </span>
                    ) : null}
                  </button>
                  {p.caption && !isLastBentoSlot ? (
                    <figcaption
                      className="shrink-0 break-words"
                      style={{
                        padding: "0.45rem 0.65rem",
                        fontSize: 12.5,
                        color: C.muted,
                        borderTop: `1px solid ${C.border}`,
                      }}
                    >
                      {p.caption}
                    </figcaption>
                  ) : null}
                </figure>
              );
            })}
          </div>
        </div>
      )}

      <SharedPhotoGallerySheet
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title="Photo highlights"
        photos={galleryItems}
        onSelectPhoto={(idx) => setOpenIndex(idx)}
      />

      {openIndex !== null ? (
        <PhotoLightbox
          photos={photos.map((p) => ({
            url: p.url,
            caption: p.caption ?? undefined,
          }))}
          index={openIndex}
          onClose={close}
          onStep={step}
        />
      ) : null}
    </section>
  );
};

export default CampaignPhotoHighlights;

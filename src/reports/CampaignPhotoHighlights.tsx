import { useCallback, useState } from "react";
import type { CampaignReportPhoto } from "./CampaignReportView";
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
    className="mono"
    style={{
      fontSize: 10.5,
      fontWeight: 600,
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      color: C.faint,
      margin: 0,
    }}
  >
    {children}
  </p>
);

const CampaignPhotoHighlights: React.FC<{
  photos: ReadonlyArray<CampaignReportPhoto>;
}> = ({ photos }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [expandedAll, setExpandedAll] = useState(false);

  const close = useCallback(() => setOpenIndex(null), []);
  const step = useCallback((next: number) => setOpenIndex(next), []);

  if (!photos || photos.length === 0) return null;

  const hero = photos[0];
  const secondary = photos.slice(1, 5);
  const overflowCount = Math.max(0, photos.length - 5);
  const remaining = expandedAll ? photos.slice(5) : [];

  return (
    <section style={{ marginBottom: 28 }}>
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <SectionLabel>
          Photo highlights · {photos.length.toLocaleString("en-US")}
        </SectionLabel>
        {photos.length > 5 ? (
          <button
            type="button"
            onClick={() => setExpandedAll((v) => !v)}
            className="spark-press text-xs font-semibold cursor-pointer px-2.5 py-1 rounded-lg"
            style={{
              background: "transparent",
              border: `1px solid ${C.border}`,
              color: C.text,
            }}
          >
            {expandedAll
              ? "Collapse grid"
              : `Show all ${photos.length.toLocaleString("en-US")} photos`}
          </button>
        ) : null}
      </div>

      {photos.length === 1 ? (
        <figure
          style={{ ...frameStyle, margin: 0, padding: 0, overflow: "hidden" }}
          className="group"
        >
          <button
            type="button"
            onClick={() => setOpenIndex(0)}
            aria-label={
              hero.caption ? `Enlarge photo: ${hero.caption}` : "Enlarge photo 1"
            }
            className="block w-full p-0 border-0 bg-transparent cursor-pointer overflow-hidden aspect-[16/10] max-h-[420px]"
          >
            <SparkThumb
              sources={thumbSources(hero.url, 800)}
              alt={hero.caption || "Activation photo 1"}
              className="object-[center_30%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
            />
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.32fr_1fr] gap-3 items-stretch">
          {/* Lead 4:3 editorial hero shot */}
          <figure
            style={{ ...frameStyle, margin: 0, padding: 0, overflow: "hidden" }}
            className="group flex flex-col"
          >
            <button
              type="button"
              onClick={() => setOpenIndex(0)}
              aria-label={
                hero.caption
                  ? `Enlarge featured photo: ${hero.caption}`
                  : "Enlarge featured photo"
              }
              className="relative block w-full flex-1 min-h-[240px] sm:min-h-[310px] p-0 border-0 bg-transparent cursor-pointer overflow-hidden aspect-[4/3] lg:aspect-auto"
            >
              <SparkThumb
                sources={thumbSources(hero.url, 800)}
                alt={hero.caption || "Featured activation photo"}
                className="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
            </button>
            {hero.caption ? (
              <figcaption
                className="truncate"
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

          {/* Supporting 2x2 photo tiles */}
          <div
            className={`grid gap-3 ${
              secondary.length === 1 ? "grid-cols-1" : "grid-cols-2"
            }`}
          >
            {secondary.map((p, idx) => {
              const photoIdx = idx + 1;
              const isLastBentoSlot =
                idx === secondary.length - 1 && overflowCount > 0 && !expandedAll;
              return (
                <figure
                  key={`${p.url}-${photoIdx}`}
                  style={{
                    ...frameStyle,
                    margin: 0,
                    padding: 0,
                    overflow: "hidden",
                  }}
                  className="group flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setOpenIndex(photoIdx)}
                    aria-label={
                      isLastBentoSlot
                        ? `Open lightbox (${overflowCount + 1} more photos)`
                        : p.caption
                          ? `Enlarge photo: ${p.caption}`
                          : `Enlarge photo ${photoIdx + 1}`
                    }
                    className="relative block w-full aspect-[4/3] p-0 border-0 bg-transparent cursor-pointer overflow-hidden"
                  >
                    <SparkThumb
                      sources={thumbSources(p.url, 400)}
                      alt={p.caption || `Activation photo ${photoIdx + 1}`}
                      className="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.025]"
                    />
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
                      className="truncate"
                      style={{
                        padding: "0.45rem 0.65rem",
                        fontSize: 11.5,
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

      {remaining.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mt-3">
          {remaining.map((p, idx) => {
            const photoIdx = idx + 5;
            return (
              <figure
                key={`${p.url}-${photoIdx}`}
                style={{
                  ...frameStyle,
                  margin: 0,
                  padding: 0,
                  overflow: "hidden",
                }}
                className="group flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(photoIdx)}
                  aria-label={
                    p.caption
                      ? `Enlarge photo: ${p.caption}`
                      : `Enlarge photo ${photoIdx + 1}`
                  }
                  className="block w-full aspect-[4/3] p-0 border-0 bg-transparent cursor-pointer overflow-hidden"
                >
                  <SparkThumb
                    sources={thumbSources(p.url, 400)}
                    alt={p.caption || `Activation photo ${photoIdx + 1}`}
                    className="object-[center_28%] transition-transform duration-300 ease-out group-hover:scale-[1.025]"
                  />
                </button>
                {p.caption ? (
                  <figcaption
                    className="truncate"
                    style={{
                      padding: "0.45rem 0.65rem",
                      fontSize: 11.5,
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
      ) : null}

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

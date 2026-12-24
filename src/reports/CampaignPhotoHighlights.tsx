import { useMemo, useState } from "react";
import type { CampaignReportPhoto } from "./CampaignReportView";
import { campaignGalleryItems } from "./campaignGalleryItems";
import { SharedPhotoGallerySheet } from "@/public/SharedPhotoGallerySheet";
import { PhotoLightbox } from "@/shared/PhotoLightbox";
import { UprightPhoto } from "@/shared/UprightPhoto";
import { useFailedPhotos } from "@/shared/useFailedPhotos";

/**
 * The photos of a campaign report: the same even, upright cards as the dashboard's
 * Photos section. Rendered inside the shared <CampaignReportView>, so both the
 * signed-in report (/report-view/:requestId) and the link a client opens
 * (/report/:token) show it.
 */

const C = {
  border: "var(--recap-border, #e2e4d8)",
  text: "var(--recap-text, #14160f)",
  muted: "var(--recap-muted, #5c6154)",
} as const;

/** Two full rows on a wide page. A phone and a tablet show the first six. */
const SHOWN = 12;
const SHOWN_WHEN_NARROW = 6;

/** The report keeps its own ink on its own paper, whatever the app around it wears. */
const PAPER = {
  "--spark-text": C.text,
  "--spark-text-secondary": C.muted,
  marginBottom: 28,
} as React.CSSProperties;

const CampaignPhotoHighlights: React.FC<{
  photos: ReadonlyArray<CampaignReportPhoto>;
}> = ({ photos }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const { failed, noteFailed } = useFailedPhotos();
  const galleryItems = useMemo(() => campaignGalleryItems(photos), [photos]);

  if (!photos || photos.length === 0) return null;

  const shown = photos
    .map((photo, index) => ({ ...photo, index }))
    .filter((photo) => !failed.has(photo.url))
    .slice(0, SHOWN);
  const count = photos.length.toLocaleString("en-US");

  return (
    <section id="campaign-report-photos" style={PAPER}>
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <p className="m-0 text-xs font-medium" style={{ color: C.muted }}>
          Photo highlights · {count}
        </p>
        {photos.length > 5 ? (
          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="dash-btn spark-press text-xs font-semibold cursor-pointer px-2.5 py-1"
            style={{
              background: "transparent",
              border: `1px solid ${C.border}`,
              borderRadius: "var(--spark-radius-control)",
              color: C.text,
            }}
          >
            Show all {count} photos
          </button>
        ) : null}
      </div>

      {shown.length > 0 ? (
        <ul className="spark-photo-grid">
          {shown.map((photo, at) => (
            <li
              key={`${photo.url}-${photo.index}`}
              className={at >= SHOWN_WHEN_NARROW ? "max-lg:hidden print:block" : undefined}
            >
              <UprightPhoto
                url={photo.url}
                store={photo.caption?.trim() ?? ""}
                unnamed={`photo ${photo.index + 1}`}
                onOpen={() => setOpenIndex(photo.index)}
                onFailed={noteFailed}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm" style={{ color: C.muted }}>
          These photos did not load.
        </p>
      )}

      <SharedPhotoGallerySheet
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title="Photo highlights"
        photos={galleryItems}
        onSelectPhoto={setOpenIndex}
      />

      {openIndex !== null ? (
        <PhotoLightbox
          photos={photos.map((p) => ({
            url: p.url,
            caption: p.caption ?? undefined,
          }))}
          index={openIndex}
          onClose={() => setOpenIndex(null)}
          onStep={setOpenIndex}
        />
      ) : null}
    </section>
  );
};

export default CampaignPhotoHighlights;

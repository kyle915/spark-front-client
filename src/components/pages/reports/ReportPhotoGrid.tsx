import { useMemo, useState } from "react";
import { Link } from "react-router";
import { SharedPhotoGallerySheet } from "@/public/SharedPhotoGallerySheet";
import { campaignGalleryItems } from "@/reports/campaignGalleryItems";
import { PhotoLightbox } from "@/shared/PhotoLightbox";
import { UprightPhoto } from "@/shared/UprightPhoto";
import { useFailedPhotos } from "@/shared/useFailedPhotos";
import { photoCount, type ReportPhoto } from "./fieldPhotos";

/** Two full rows on a wide page. A phone and a tablet show the first six. */
const SHOWN = 12;
const SHOWN_WHEN_NARROW = 6;
/** From here on the gallery, with its search and categories, is worth opening. */
const GALLERY_FROM = 6;

/** The report's photos: equal upright cards, no lead picture, words under each. */
export const ReportPhotoGrid: React.FC<{
  photos: ReadonlyArray<ReportPhoto>;
  /** How many there are in all, when `photos` does not hold every one. */
  total?: number;
}> = ({ photos, total = photos.length }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const { failed, noteFailed } = useFailedPhotos();
  // A photo that does not load leaves no gap: the next one moves up. The viewer still lists it.
  const shown = photos
    .map((photo, index) => ({ ...photo, index }))
    .filter((photo) => !failed.has(photo.url))
    .slice(0, SHOWN);
  const viewerPhotos = useMemo(
    () => photos.map(({ url, caption }) => ({ url, caption: caption || undefined })),
    [photos],
  );
  const galleryItems = useMemo(() => campaignGalleryItems(viewerPhotos), [viewerPhotos]);

  return (
    <>
      {shown.length > 0 ? (
        <ul className="spark-photo-grid">
          {shown.map((photo, at) => (
            <li
              key={photo.id}
              className={at >= SHOWN_WHEN_NARROW ? "max-lg:hidden print:block" : undefined}
            >
              <UprightPhoto
                url={photo.url}
                store={photo.store}
                place={photo.place}
                about={photo.about}
                onOpen={() => setOpenIndex(photo.index)}
                onFailed={noteFailed}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="spark-section-line m-0">The photos from these dates did not load.</p>
      )}
      {photos.length >= GALLERY_FROM ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="dash-btn spark-press text-xs font-semibold"
          >
            Show {total > photos.length ? "" : "all "}
            {photoCount(photos.length)}
          </button>
          {total > photos.length ? (
            <p className="m-0 text-xs text-spark-meta">
              {photoCount(total)} in these dates.{" "}
              <Link to="/photos" className="text-spark-text underline underline-offset-2">
                See them all on the Photos page
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
      <SharedPhotoGallerySheet
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title="Photos"
        photos={galleryItems}
        onSelectPhoto={setOpenIndex}
      />
      {openIndex !== null ? (
        <PhotoLightbox
          photos={viewerPhotos}
          index={openIndex}
          onClose={() => setOpenIndex(null)}
          onStep={setOpenIndex}
        />
      ) : null}
    </>
  );
};

export default ReportPhotoGrid;

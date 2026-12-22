import { Link } from "react-router";
import { formatPhotoDate, photoStore, type GalleryPhoto } from "./photoGallery";

/** Under a photo tile: the store, then its place and date. The link to the
 *  recap shows on hover or focus where there is a pointer. */
export const PhotoTileCaption: React.FC<{
  photo: GalleryPhoto;
  brandName: string;
  /** Everything known about the photo, for the hover title. */
  title: string;
  /** Say so when the photo is a best photo in a list that mixes both. */
  markBest?: boolean;
}> = ({ photo, brandName, title, markBest = false }) => {
  const { name, place } = photoStore(photo, brandName);
  const category = photo.category || "Field photo";
  const meta = [
    place,
    formatPhotoDate(photo.eventDate),
    markBest && photo.isPick ? "Best" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="mt-1.5 min-w-0 text-xs" title={title}>
      <p className="font-medium truncate m-0" style={{ color: "var(--spark-text)" }}>
        {name || category}
      </p>
      <div className="mt-0.5 flex items-baseline justify-between gap-2 min-w-0">
        <span className="truncate tab-num" style={{ color: "var(--spark-text-meta)" }}>
          {meta || (name ? category : "")}
        </span>
        <Link
          to={`/recap/view-custom/${photo.recapUuid}`}
          style={{ color: "var(--spark-text-secondary)" }}
          className="shrink-0 whitespace-nowrap hover:underline sm:sr-only sm:group-hover:not-sr-only sm:focus:not-sr-only"
        >
          Open recap
        </Link>
      </div>
    </div>
  );
};

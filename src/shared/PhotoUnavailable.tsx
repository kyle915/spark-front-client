import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { ImageOff } from "lucide-react";

export const PHOTO_UNAVAILABLE = "Photo unavailable";

/**
 * Stands where one photo of a record did not load. A small tile has no room for
 * words, so it shows a sign and keeps the words for a screen reader. A row or a
 * grid of photos should leave the photo out instead.
 */
export const PhotoUnavailable: React.FC<{
  alt: string;
  /** Other words for the tile, such as a product's initials. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  /** Only the word Retry is the button, so a tile that is a link still opens. Under 48px it is the whole tile. */
  onRetry?: () => void;
  retryColor?: string;
}> = ({ alt, label = PHOTO_UNAVAILABLE, className = "", style, onRetry, retryColor }) => {
  const usual = label === PHOTO_UNAVAILABLE;
  const said = [alt, usual || onRetry ? PHOTO_UNAVAILABLE : ""].filter(Boolean).join(". ");
  const again = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onRetry?.();
  };
  return (
    <div
      className={`spark-photo-missing ${className}`.trim()}
      style={style}
      role={onRetry ? "group" : "img"}
      aria-label={said || PHOTO_UNAVAILABLE}
    >
      {usual || onRetry ? (
        <div className="spark-photo-missing-in">
          <ImageOff size={16} strokeWidth={1.75} aria-hidden="true" className="spark-photo-missing-sign" />
          <span className="spark-photo-missing-words">{label}</span>
          {onRetry ? (
            // Not a button element: the tile often stands inside one.
            <span
              role="button"
              tabIndex={0}
              aria-label="Retry the photo"
              title="Retry"
              onClick={again}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") again(e);
              }}
              className="spark-photo-missing-retry"
              style={{ color: retryColor }}
            >
              Retry
            </span>
          ) : null}
        </div>
      ) : (
        label
      )}
    </div>
  );
};

export default PhotoUnavailable;

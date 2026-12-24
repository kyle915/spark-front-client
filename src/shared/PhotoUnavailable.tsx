import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import { ImageOff } from "lucide-react";

export const PHOTO_UNAVAILABLE = "Photo unavailable";

/**
 * Stands where one photo of a record did not load. A small tile has no room for
 * words, so it shows a sign and keeps the words for a screen reader; with a
 * retry, the whole small tile is the button. A row or a grid of photos should
 * leave the photo out instead.
 */
export const PhotoUnavailable: React.FC<{
  alt: string;
  /** Other words for the tile, such as a product's initials. They show at every size. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  onRetry?: () => void;
  retryColor?: string;
}> = ({ alt, label = PHOTO_UNAVAILABLE, className = "", style, onRetry, retryColor }) => {
  const said = [alt, label === PHOTO_UNAVAILABLE ? label : ""].filter(Boolean).join(". ");
  const again = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onRetry?.();
  };
  // Not a button element: the tile often stands inside one.
  const retry = onRetry
    ? {
        role: "button",
        tabIndex: 0,
        onClick: again,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") again(e);
        },
      }
    : null;
  const sign = <ImageOff size={16} strokeWidth={1.75} aria-hidden="true" />;
  return (
    <div
      className={`spark-photo-missing ${className}`.trim()}
      style={style}
      role={retry ? "group" : "img"}
      aria-label={said || PHOTO_UNAVAILABLE}
    >
      {label === PHOTO_UNAVAILABLE ? (
        <>
          {retry ? (
            <span
              {...retry}
              aria-label={`${PHOTO_UNAVAILABLE}. Try again`}
              title="Try again"
              className="spark-photo-missing-sign is-button"
            >
              {sign}
            </span>
          ) : (
            <span className="spark-photo-missing-sign">{sign}</span>
          )}
          <span className="spark-photo-missing-words">
            {label}
            {retry ? (
              <span
                {...retry}
                className="cursor-pointer underline underline-offset-2"
                style={{ color: retryColor }}
              >
                Retry
              </span>
            ) : null}
          </span>
        </>
      ) : (
        label
      )}
    </div>
  );
};

export default PhotoUnavailable;

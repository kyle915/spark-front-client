import React, { useEffect } from "react";
import type { ThumbWidth } from "@/utils/thumb";
import { PHOTO_UNAVAILABLE, PhotoUnavailable } from "@/shared/PhotoUnavailable";
import { useRecapPhotoSrc } from "./recapPhotoLoader";

export interface RecapPhotoImgProps {
  displayUrl?: string | null;
  rawUrl?: string | null;
  width?: ThumbWidth | "full";
  preferDirectThumb?: boolean;
  eager?: boolean;
  alt: string;
  className?: string;
  imgClassName?: string;
  style?: React.CSSProperties;
  imgStyle?: React.CSSProperties;
  fit?: "cover" | "contain";
  darkSurface?: boolean;
  unavailableLabel?: string;
  /** False for a small photo in a strip: choosing it shows it large, with its own Retry. */
  retryHere?: boolean;
  retryDelayMs?: number;
  onClick?: React.MouseEventHandler<HTMLImageElement>;
  /** Told when every address failed, so a grid can leave the photo out. */
  onFailed?: () => void;
}

/**
 * Resilient recap photo renderer:
 * - Walks the full thumbnail + display + raw candidate ladder.
 * - Automatically decodes unconverted iPhone `.heic`/`.heif` files in-browser
 *   via pure-WASM `libheif-js` and caches the resulting `blob:` URL across the
 *   recap grid and lightbox.
 * - Uses a tinted ground while it loads. A photo that never does says so, with
 *   Retry where there is room for it.
 */
export const RecapPhotoImg: React.FC<RecapPhotoImgProps> = ({
  displayUrl,
  rawUrl,
  width = 400,
  preferDirectThumb = false,
  eager = false,
  alt,
  className = "",
  imgClassName = "",
  style,
  imgStyle,
  fit = "cover",
  darkSurface = false,
  unavailableLabel = PHOTO_UNAVAILABLE,
  retryHere = true,
  retryDelayMs = 800,
  onClick,
  onFailed,
}) => {
  const {
    src,
    loaded,
    instant,
    failed,
    handleLoad,
    handleError,
    retry,
    attachRef,
  } = useRecapPhotoSrc({
    displayUrl,
    rawUrl,
    width,
    preferDirectThumb,
    retryDelayMs,
  });

  useEffect(() => {
    if (failed) onFailed?.();
  }, [failed, onFailed]);

  const groundBg = darkSurface
    ? "rgba(255, 255, 255, 0.06)"
    : "var(--spark-surface-2, rgba(23, 26, 28, 0.05))";
  const metaColor = darkSurface
    ? "rgba(255, 255, 255, 0.65)"
    : "var(--recap-muted, var(--spark-text-meta, #5b6469))";

  if (failed) {
    return (
      <PhotoUnavailable
        alt={alt}
        label={unavailableLabel}
        className={className}
        style={{ background: groundBg, color: metaColor, ...style }}
        onRetry={retryHere ? retry : undefined}
        retryColor={darkSurface ? "#f2f3ee" : "var(--recap-text, var(--spark-text, #171a1c))"}
      />
    );
  }

  const fitClass = fit === "contain" ? "object-contain" : "object-cover";
  const opacityClass = instant
    ? "opacity-100 transition-none"
    : loaded
      ? "opacity-100 transition-opacity duration-150 ease-out motion-reduce:transition-none"
      : "opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none";

  return (
    <div
      className={`relative overflow-hidden ${className}`.trim()}
      style={{ background: groundBg, ...style }}
    >
      {!loaded && (
        <div
          className="absolute inset-0 spark-skeleton-bar"
          style={{ position: "absolute" }}
        >
          <span className="sr-only">Loading photo</span>
        </div>
      )}
      {src ? (
        <img
          ref={attachRef}
          key={src}
          src={src}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onLoad={handleLoad}
          onError={handleError}
          onClick={onClick}
          style={imgStyle}
          className={`block w-full h-full ${fitClass} ${opacityClass} ${imgClassName}`.trim()}
        />
      ) : null}
    </div>
  );
};

export default RecapPhotoImg;

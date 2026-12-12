import React from "react";
import type { ThumbWidth } from "@/utils/thumb";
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
  retryDelayMs?: number;
  onClick?: React.MouseEventHandler<HTMLImageElement>;
}

/**
 * Resilient recap photo renderer:
 * - Walks the full thumbnail + display + raw candidate ladder.
 * - Automatically decodes unconverted iPhone `.heic`/`.heif` files in-browser
 *   via pure-WASM `libheif-js` and caches the resulting `blob:` URL across the
 *   recap grid and lightbox.
 * - Uses subtle tinted loading ground + visible Retry fallback so tiles never
 *   sit as unexplained blank white boxes.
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
  unavailableLabel = "Photo unavailable",
  retryDelayMs = 800,
  onClick,
}) => {
  const {
    src,
    loaded,
    instant,
    resolving,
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

  const groundBg = darkSurface
    ? "rgba(255, 255, 255, 0.06)"
    : "var(--spark-surface-2, rgba(20, 22, 15, 0.05))";
  const metaColor = darkSurface
    ? "rgba(255, 255, 255, 0.65)"
    : "var(--recap-muted, var(--spark-text-meta, #5c6154))";

  if (failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center gap-1.5 px-2 text-center select-none ${className}`.trim()}
        style={{ background: groundBg, color: metaColor, ...style }}
        role="img"
        aria-label={alt}
      >
        <span className="text-[11px] font-medium leading-tight">
          {unavailableLabel}
        </span>
        <span
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            retry();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              retry();
            }
          }}
          className="px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition hover:opacity-85"
          style={{
            border: darkSurface
              ? "1px solid rgba(255,255,255,0.28)"
              : "1px solid var(--spark-border)",
            background: darkSurface
              ? "rgba(255,255,255,0.08)"
              : "var(--spark-surface, #ffffff)",
            color: darkSurface ? "#f2f3ee" : "var(--spark-text, #14160f)",
          }}
        >
          Retry
        </span>
      </div>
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
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center animate-pulse"
          style={{
            background:
              "linear-gradient(120deg, var(--spark-surface-2, rgba(20,22,15,0.05)) 25%, rgba(var(--spark-ink-rgb, 20,22,15), 0.08) 50%, var(--spark-surface-2, rgba(20,22,15,0.05)) 75%)",
          }}
        >
          <span
            className="text-[11px] font-medium"
            style={{ color: metaColor, opacity: 0.7 }}
          >
            Loading photo…
          </span>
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
      ) : resolving ? (
        <div
          className="absolute inset-0 flex items-center justify-center text-[10px] mono"
          style={{ color: metaColor, letterSpacing: "0.08em" }}
        >
          LOADING…
        </div>
      ) : null}
    </div>
  );
};

export default RecapPhotoImg;

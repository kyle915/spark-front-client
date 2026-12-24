import { useEffect, useRef, useState } from "react";
import { PHOTO_UNAVAILABLE, PhotoUnavailable } from "./PhotoUnavailable";

/**
 * A grid thumbnail that never sits there as a blank gray box.
 *
 * - While the image loads, the tile shows the shared shimmer
 *   (`.skeleton-block`) instead of an empty placeholder.
 * - If the thumbnail fails (resize endpoint, expired private-media token,
 *   a HEIC rewrite with no JPEG twin), it retries the next source in
 *   `sources` — usually the full-resolution original.
 * - When every source fails, it says so ("Photo unavailable", or a small sign
 *   where there is no room for words) rather than leaving an empty tile.
 *
 * Fills its parent: give the parent the size / aspect ratio.
 */
export type SparkThumbProps = {
  /** Candidate URLs, best first (e.g. thumbnail, then original). */
  sources: readonly (string | null | undefined)[];
  alt: string;
  className?: string;
  /** Text shown when no source loads. */
  unavailableLabel?: string;
  /** Called when no source loads, for a caller that has another photo to try. */
  onUnavailable?: () => void;
};

const nextThumbSource = (
  sources: readonly (string | null | undefined)[],
  failed: number,
): string | null => {
  const usable = Array.from(
    new Set(sources.filter((s): s is string => Boolean(s && s.trim()))),
  );
  return usable[failed] ?? null;
};

export function SparkThumb({
  sources,
  alt,
  className = "",
  unavailableLabel = PHOTO_UNAVAILABLE,
  onUnavailable,
}: SparkThumbProps) {
  const [failed, setFailed] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [instant, setInstant] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const key = sources.join("|");

  // New photo → start over.
  useEffect(() => {
    setFailed(0);
    setLoaded(false);
    setInstant(false);
  }, [key]);

  const src = nextThumbSource(sources, failed);

  // A cached image finishes before React attaches onLoad: skip fade-in altogether.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setInstant(true);
      setLoaded(true);
    }
  }, [src]);

  if (!src) {
    return <PhotoUnavailable alt={alt} label={unavailableLabel} className="w-full h-full" />;
  }

  const opacityClass = instant
    ? "opacity-100 transition-none"
    : loaded
      ? "opacity-100 transition-opacity duration-150 ease-out motion-reduce:transition-none"
      : "opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none";

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{ background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))" }}
    >
      {!loaded && !instant ? (
        <div
          aria-hidden="true"
          className="skeleton-block absolute inset-0 w-full h-full rounded-none"
        />
      ) : null}
      <img
        ref={(el) => {
          imgRef.current = el;
          if (el && el.complete && el.naturalWidth > 0 && !loaded) {
            setInstant(true);
            setLoaded(true);
          }
        }}
        key={src}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!nextThumbSource(sources, failed + 1)) onUnavailable?.();
          setInstant(false);
          setLoaded(false);
          setFailed((n) => n + 1);
        }}
        className={`w-full h-full object-cover ${opacityClass} ${className}`}
      />
    </div>
  );
}

export default SparkThumb;

import React, { useEffect, useRef, useState } from "react";

export interface CalmImgProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
}

/**
 * Calm image renderer with zero pop-in:
 * - If the image is already decoded in browser cache (`complete && naturalWidth > 0`),
 *   renders immediately at `opacity-100` with `transition-none`.
 * - Otherwise fades in smoothly over `120ms` (`duration-150 ease-out`) from a
 *   subtle `var(--spark-surface-2)` container ground without harsh shimmer flashes.
 */
export const CalmImg: React.FC<CalmImgProps> = ({
  src,
  className = "",
  onLoad,
  onError,
  loading = "lazy",
  decoding = "async",
  ...rest
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [instant, setInstant] = useState(false);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setInstant(true);
      setLoaded(true);
      return;
    }
    setInstant(false);
    setLoaded(false);
  }, [src]);

  const fadeClass = instant
    ? "opacity-100 transition-none"
    : loaded
      ? "opacity-100 transition-opacity duration-150 ease-out motion-reduce:transition-none"
      : "opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none";

  return (
    <img
      {...rest}
      ref={(el) => {
        imgRef.current = el;
        if (el && el.complete && el.naturalWidth > 0 && !loaded) {
          setInstant(true);
          setLoaded(true);
        }
      }}
      src={src}
      loading={loading}
      decoding={decoding}
      onLoad={(e) => {
        setLoaded(true);
        onLoad?.(e);
      }}
      onError={(e) => {
        const before = e.currentTarget.src;
        onError?.(e);
        if (
          e.currentTarget.src === before ||
          e.currentTarget.dataset.sparkThumbStep === "done"
        ) {
          setLoaded(true);
        }
      }}
      className={`${fadeClass} ${className}`.trim()}
    />
  );
};

export default CalmImg;

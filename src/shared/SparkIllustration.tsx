import type { CSSProperties } from "react";
import {
  SPARK_ILLUSTRATIONS,
  type SparkIllustrationKind,
  type SparkIllustrationSize,
} from "./sparkIllustrationRegistry";

const DISPLAY_DIMS: Readonly<
  Record<SparkIllustrationSize, { width: number; height: number }>
> = {
  xs: { width: 88, height: 66 },
  sm: { width: 136, height: 102 },
  md: { width: 176, height: 132 },
  lg: { width: 200, height: 150 },
};

/**
 * Lightweight (<20 kB) transparent-WebP editorial spot illustration for empty
 * states, 404 screens, and dead public links. Reserves fixed 4:3 dimensions to
 * prevent layout shift (CLS = 0) and renders cleanly on both Light and Dark
 * surfaces.
 */
export function SparkIllustration({
  kind,
  size = "md",
  className = "",
  style,
}: {
  kind: SparkIllustrationKind;
  size?: SparkIllustrationSize;
  className?: string;
  style?: CSSProperties;
}) {
  const spec = SPARK_ILLUSTRATIONS[kind];
  const dims = DISPLAY_DIMS[size];
  return (
    <img
      src={spec.src}
      alt=""
      aria-hidden="true"
      width={dims.width}
      height={dims.height}
      loading="lazy"
      decoding="async"
      draggable={false}
      data-spark-illustration={kind}
      className={`block select-none pointer-events-none object-contain ${className}`.trim()}
      style={{
        width: dims.width,
        height: dims.height,
        maxWidth: "100%",
        aspectRatio: "4 / 3",
        filter: "drop-shadow(0 8px 16px rgba(10, 13, 9, 0.14))",
        ...style,
      }}
    />
  );
}

export default SparkIllustration;

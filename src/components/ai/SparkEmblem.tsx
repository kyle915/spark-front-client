import React, { memo } from "react";

/**
 * Crisp 4-point Spark emblem — optically balanced geometric star + subtle
 * secondary glint (zero runtime animation deps so cold-boot shell stays light).
 */
export const SparkEmblem: React.FC<{ size?: number; className?: string }> = memo(
  function SparkEmblem({ size = 16, className }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <path d="M10.5 2.25c.55 4.7 3.05 7.2 7.75 7.75-4.7.55-7.2 3.05-7.75 7.75-.55-4.7-3.05-7.2-7.75-7.75 4.7-.55 7.2-3.05 7.75-7.75Z" />
        <path
          d="M18.75 15.25c.24 1.65 1.1 2.51 2.75 2.75-1.65.24-2.51 1.1-2.75 2.75-.24-1.65-1.1-2.51-2.75-2.75 1.65-.24 2.51-1.1 2.75-2.75Z"
          opacity={0.78}
        />
      </svg>
    );
  },
);

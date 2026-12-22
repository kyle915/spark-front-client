import type { CSSProperties } from "react";

/** The shared sticky bar class is translucent; page content must not show through. */
export const SOLID_STICKY_BAR: CSSProperties = {
  background: "var(--spark-bg)",
  backdropFilter: "none",
  WebkitBackdropFilter: "none",
};

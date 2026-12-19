import type { CSSProperties } from "react";

export function recapBrandBtn(): CSSProperties {
  return {
    background: "var(--recap-brand, var(--spark-lime))",
    color: "var(--recap-brand-ink, var(--spark-on-accent))",
    borderRadius: "var(--spark-radius-control, 8px)",
    boxShadow: "none",
  };
}

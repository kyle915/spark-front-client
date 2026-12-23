import type { ReactNode } from "react";

/** One short sentence where a chart or list has nothing to draw, under its title. */
export const EmptyChart: React.FC<{
  title: string;
  /** The caller already shows the title. */
  hideTitle?: boolean;
  children: ReactNode;
}> = ({ title, hideTitle = false, children }) => (
  <figure className="m-0">
    <figcaption
      className={hideTitle ? "sr-only" : "mb-1 text-sm font-semibold"}
      style={{ color: "var(--spark-text)" }}
    >
      {title}
    </figcaption>
    <p className="text-sm py-3 m-0" style={{ color: "var(--spark-text-meta)" }}>
      {children}
    </p>
  </figure>
);

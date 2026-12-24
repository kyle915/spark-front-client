import type { ReactNode } from "react";

/**
 * A section with nothing to show: its name and one plain line, no card. Every
 * `spark-fills` section that holds a `data-section-empty` line looks like this.
 */
export const EmptySection: React.FC<{
  title: string;
  id?: string;
  /** Kept when they are the way back to something to show, such as a year picker. */
  controls?: ReactNode;
  children: ReactNode;
}> = ({ title, id, controls, children }) => (
  <section id={id} aria-label={title} className="spark-fills spark-print-keep">
    <h2 className="spark-section-title" data-fold-title>{title}</h2>
    <p className="spark-section-line" data-section-empty>{children}</p>
    {controls ? <div className="spark-fills-controls">{controls}</div> : null}
  </section>
);

export default EmptySection;

import type { ReactNode } from "react";

/** A section with nothing to show: its name and one plain line, no card. */
export const EmptySection: React.FC<{
  title: string;
  id?: string;
  /** Kept when they are the way back to something to show, such as a year picker. */
  controls?: ReactNode;
  children: ReactNode;
}> = ({ title, id, controls, children }) => (
  <section id={id} aria-label={title} className="spark-print-keep">
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div>
        <h2 className="spark-section-title" data-fold-title>{title}</h2>
        <p className="spark-section-line">{children}</p>
      </div>
      {controls}
    </div>
  </section>
);

export default EmptySection;

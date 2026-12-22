import React, { useEffect, useState } from "react";

export interface ReportNavItem {
  id: string;
  label: string;
}

/** Every report section, in page order. The page adds its own first link. */
const REPORT_NAV: readonly ReportNavItem[] = [
  { id: "report-velocity", label: "Stores & products" },
  { id: "report-cohorts", label: "Repeat visits" },
  { id: "report-markets", label: "Map" },
  { id: "report-efficiency", label: "Best times" },
  { id: "report-themes", label: "Shoppers" },
  { id: "report-shelf", label: "Shelf" },
  { id: "report-totals", label: "All numbers" },
  { id: "report-photos", label: "Photos" },
];

/** Links that scroll one long report, with the section on screen marked. */
export const ReportSectionNav: React.FC<{ first: ReportNavItem; className?: string }> = ({
  first,
  className = "",
}) => {
  const [current, setCurrent] = useState(first.id);
  const items = [first, ...REPORT_NAV];

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      let next = first.id;
      for (const { id } of REPORT_NAV) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top < window.innerHeight * 0.35) next = id;
      }
      setCurrent(next);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    // The page scrolls inside <main> on desktop and on the window on phones.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [first.id]);

  return (
    <nav
      aria-label="Report sections"
      className={`flex items-center gap-1 max-w-full overflow-x-auto spark-scroll-fade ${className}`.trim()}
    >
      {items.map(({ id, label }) => {
        const on = id === current;
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={on ? "location" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-[8px] px-2.5 py-1.5 text-xs no-underline transition max-sm:min-h-[44px] max-sm:inline-flex max-sm:items-center ${
              on
                ? "bg-spark-surface-2 text-spark-text font-semibold"
                : "text-spark-secondary font-medium hover:bg-spark-surface-2 hover:text-spark-text"
            }`}
          >
            {label}
          </a>
        );
      })}
    </nav>
  );
};

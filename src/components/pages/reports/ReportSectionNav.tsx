import React, { useEffect, useRef, useState } from "react";

export interface ReportNavItem {
  id: string;
  label: string;
  /** Left out while the page is presented. */
  staffOnly?: boolean;
}

/** Every report section, in page order. The page adds its own first link, and any last ones. */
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

const NONE: readonly ReportNavItem[] = [];

/** Links that scroll one long report, with the section on screen marked. */
export const ReportSectionNav: React.FC<{
  first: ReportNavItem;
  last?: readonly ReportNavItem[];
  className?: string;
}> = ({ first, last = NONE, className = "" }) => {
  const items = [first, ...REPORT_NAV, ...last];
  const [linked] = useState(() => {
    const id = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    return items.some((item) => item.id === id) ? id : null;
  });
  const [current, setCurrent] = useState(linked ?? first.id);
  const navRef = useRef<HTMLElement | null>(null);
  /** The link that was followed. It stays marked until the reader scrolls. */
  const followedRef = useRef(linked);

  const follow = (id: string) => {
    followedRef.current = id;
    setCurrent(id);
  };

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      if (followedRef.current) return;
      // A followed link lands its section this far down, just under the sticky bar.
      const pageTop = Math.max(0, navRef.current?.closest("main")?.getBoundingClientRect().top ?? 0);
      let next = first.id;
      for (const { id } of [...REPORT_NAV, ...last]) {
        const section = document.getElementById(id);
        // A section with nothing in it takes no space, so it has no place on the page.
        if (!section?.getClientRects().length) continue;
        const landsAt = pageTop + (parseFloat(getComputedStyle(section).scrollMarginTop) || 0);
        if (section.getBoundingClientRect().top <= landsAt + 24) next = id;
      }
      setCurrent(next);
    };
    const release = () => {
      followedRef.current = null;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    // The page scrolls inside <main> on desktop and on the window on phones.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const byHand = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const type of byHand) window.addEventListener(type, release, { passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      for (const type of byHand) window.removeEventListener(type, release);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [first.id, last]);

  return (
    <nav
      ref={navRef}
      aria-label="Report sections"
      className={`flex items-center gap-1 max-w-full overflow-x-auto spark-scroll-fade ${className}`.trim()}
    >
      {items.map(({ id, label, staffOnly }) => {
        const on = id === current;
        return (
          <a
            key={id}
            href={`#${id}`}
            data-present-hide={staffOnly || undefined}
            onClick={() => follow(id)}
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

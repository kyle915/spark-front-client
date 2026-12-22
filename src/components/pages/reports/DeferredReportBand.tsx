import { useEffect, useRef, useState, type ReactNode } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";

export interface DeferredReportBandProps {
  forceMount?: boolean;
  minHeight?: number;
  anchorId?: string;
  /** A change here retries a band whose query failed, such as the date range. */
  resetKey?: string;
  children: ReactNode;
}

/**
 * Viewport-gates below-the-fold report bands so heavy lazy Relay queries and
 * charts defer mounting until within 600px of the viewport (or immediately when
 * `forceMount` is true for lens switches, section jumps, or PDF printing).
 */
export function DeferredReportBand({
  forceMount = false,
  minHeight = 260,
  anchorId,
  resetKey,
  children,
}: DeferredReportBandProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState<boolean>(
    () => Boolean(forceMount) || typeof IntersectionObserver === "undefined",
  );

  useEffect(() => {
    if (forceMount) {
      setMounted(true);
      return;
    }
    if (mounted) return;
    if (typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [forceMount, mounted]);

  if (mounted || forceMount) {
    // One failed query must not take the whole report down with it.
    return (
      <ErrorBoundary
        key={resetKey}
        fallback={
          <p className="text-sm m-0 text-spark-meta">
            This part of the report could not load. Reload the page to try again.
          </p>
        }
      >
        {children}
      </ErrorBoundary>
    );
  }

  return (
    <div
      ref={sentinelRef}
      id={anchorId}
      style={{ minHeight }}
      data-deferred-report-band="pending"
      aria-hidden="true"
    />
  );
}

export default DeferredReportBand;

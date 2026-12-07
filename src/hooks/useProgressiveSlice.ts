import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface ProgressiveSliceResult<T> {
  items: T[];
  visibleCount: number;
  totalCount: number;
  remaining: number;
  hasMore: boolean;
  showMore: () => void;
  showAll: () => void;
  sentinelRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Lightweight progressive DOM windowing for large Relay/client lists.
 *
 * Keeps initial paint fast (renders `initial` items first) and appends `step`
 * more rows automatically via `IntersectionObserver` as the user scrolls down,
 * with explicit `showMore` / `showAll` fallbacks for keyboard/non-IO contexts.
 */
export function useProgressiveSlice<T>(
  allItems: readonly T[],
  options?: { initial?: number; step?: number; resetKey?: string | number },
): ProgressiveSliceResult<T> {
  const initial = options?.initial ?? 60;
  const step = options?.step ?? 60;
  const resetKey = options?.resetKey ?? allItems.length;

  const [limit, setLimit] = useState(initial);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLimit(initial);
  }, [initial, resetKey]);

  const totalCount = allItems.length;
  const visibleCount = Math.min(limit, totalCount);
  const hasMore = visibleCount < totalCount;
  const remaining = Math.max(0, totalCount - visibleCount);

  const showMore = useCallback(() => {
    setLimit((prev) => Math.min(totalCount, prev + step));
  }, [step, totalCount]);

  const showAll = useCallback(() => {
    setLimit(totalCount);
  }, [totalCount]);

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === "undefined") return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setLimit((prev) => Math.min(totalCount, prev + step));
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, step, totalCount]);

  const items = useMemo(
    () => allItems.slice(0, visibleCount),
    [allItems, visibleCount],
  );

  return {
    items,
    visibleCount,
    totalCount,
    remaining,
    hasMore,
    showMore,
    showAll,
    sentinelRef,
  };
}

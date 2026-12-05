export type RequestQuickPeekPrefetchTarget = {
  uuid: string;
  eventId?: string | null;
  venue?: string | null;
};

let prefetcherImpl: ((item: RequestQuickPeekPrefetchTarget) => void) | null =
  null;

export function registerRequestQuickPeekPrefetcher(
  fn: (item: RequestQuickPeekPrefetchTarget) => void,
): void {
  prefetcherImpl = fn;
}

/**
 * Hover-intent (`120ms`) + queue `i + 1` preloader so Request Quick-Peek
 * opens and steps with zero loading spinner.
 */
export function prefetchRequestQuickPeekDetail(
  item: RequestQuickPeekPrefetchTarget | null | undefined,
): void {
  if (!item?.uuid) return;
  prefetcherImpl?.(item);
}

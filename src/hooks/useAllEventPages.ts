import { useEffect, useMemo, useState } from "react";
import { fetchQuery, useLazyLoadQuery, useRelayEnvironment } from "react-relay";
import { EventsQuery } from "@/api/queries/EventsQuery";
import type {
  EventFiltersInput,
  EventsQuery as EventsQueryType,
} from "@api/queries/__generated__/EventsQuery.graphql";

/**
 * Every event matching `filters`, page by page.
 *
 * The events list returns at most 100 rows a request, whatever `first` asks
 * for, so a single `first: 200` / `first: 500` quietly stopped at 100 (and the
 * list is newest-date first, so the near days were the ones dropped). The
 * first page suspends like any query; the rest are fetched after it and added
 * as they arrive (`loadingMore` while they do).
 */

export const EVENTS_PAGE_SIZE = 100;
export const EVENTS_BOUNDED_PAGE_SIZE = 500;
export const EVENTS_BOUNDED_MAX_DAYS = 62;
// A guard, not a target: 20 pages = 2,000+ events in one window.
export const EVENTS_MAX_PAGES = 20;

/**
 * Use `first: 500` when `filters` restricts events to a single day (`eventDate`)
 * or a `<= 62` day date window (`startDate` + `endDate`), matching the backend's
 * bounded `max_limit=500` fast path so `SparkToday` and `SparkCalendar` load
 * in a single round-trip instead of 3-5 serial cursor pages.
 */
export function eventPageSizeForFilters(
  filters: EventFiltersInput | null | undefined,
): number {
  if (!filters) return EVENTS_PAGE_SIZE;
  if (filters.date) return EVENTS_BOUNDED_PAGE_SIZE;
  const rawStart = filters.startDate ? String(filters.startDate).trim().slice(0, 10) : "";
  const rawEnd = filters.endDate ? String(filters.endDate).trim().slice(0, 10) : "";
  if (!rawStart || !rawEnd) return EVENTS_PAGE_SIZE;
  const startMs = Date.parse(`${rawStart}T00:00:00Z`);
  const endMs = Date.parse(`${rawEnd}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return EVENTS_PAGE_SIZE;
  }
  const spanDays = Math.round((endMs - startMs) / 86_400_000);
  return spanDays <= EVENTS_BOUNDED_MAX_DAYS
    ? EVENTS_BOUNDED_PAGE_SIZE
    : EVENTS_PAGE_SIZE;
}

type Connection = EventsQueryType["response"]["events"];
export type EventNode = NonNullable<Connection["edges"][number]>["node"];

export function nodesOf(connection: Connection | null | undefined): EventNode[] {
  return (connection?.edges ?? [])
    .map((e) => e?.node)
    .filter((n): n is EventNode => Boolean(n));
}

/** Append pages, keeping the first copy of each event. */
export function mergeEventPages(pages: ReadonlyArray<ReadonlyArray<EventNode>>): EventNode[] {
  const seen = new Set<string>();
  const out: EventNode[] = [];
  for (const page of pages) {
    for (const n of page) {
      const key = String(n.uuid ?? n.id);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(n);
    }
  }
  return out;
}

export function useAllEventPages(
  filters: EventFiltersInput | null,
  options?: {
    fetchKey?: number;
    fetchPolicy?: "store-or-network" | "store-and-network" | "network-only";
  },
): {
  events: EventNode[];
  loadingMore: boolean;
  totalCount: number;
} {
  const environment = useRelayEnvironment();
  const fetchKey = options?.fetchKey ?? 0;
  const pageSize = eventPageSizeForFilters(filters);
  const first = useLazyLoadQuery<EventsQueryType>(
    EventsQuery,
    { first: pageSize, filters },
    {
      fetchPolicy:
        options?.fetchPolicy ??
        (fetchKey > 0 ? "network-only" : "store-or-network"),
      fetchKey,
    },
  );
  const [rest, setRest] = useState<EventNode[][]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const filtersKey = JSON.stringify(filters ?? null);

  useEffect(() => {
    let cancelled = false;
    setRest([]);
    const info = first.events.pageInfo;
    if (!info.hasNextPage || !info.endCursor) {
      setLoadingMore(false);
      return;
    }
    setLoadingMore(true);
    (async () => {
      let cursor: string | null = info.endCursor ?? null;
      let more = info.hasNextPage;
      const seenCursors = new Set<string>();
      const pages: EventNode[][] = [];
      for (let page = 1; more && cursor && page < EVENTS_MAX_PAGES; page += 1) {
        if (seenCursors.has(cursor)) break;
        seenCursors.add(cursor);
        const res: EventsQueryType["response"] | undefined =
          await fetchQuery<EventsQueryType>(
            environment,
            EventsQuery,
            { first: pageSize, after: cursor, filters },
            { fetchPolicy: "network-only" },
          ).toPromise();
        if (cancelled) return;
        if (!res) break;
        const pageNodes = nodesOf(res.events);
        if (pageNodes.length === 0) break;
        pages.push(pageNodes);
        setRest([...pages]);
        const nextCursor = res.events.pageInfo.endCursor ?? null;
        if (!nextCursor || nextCursor === cursor) break;
        cursor = nextCursor;
        more = res.events.pageInfo.hasNextPage;
      }
      if (!cancelled) setLoadingMore(false);
    })().catch(() => {
      if (!cancelled) setLoadingMore(false);
    });
    return () => {
      cancelled = true;
    };
    // filtersKey stands in for `filters` (a new object every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment, first, filtersKey]);

  const events = useMemo(
    () => mergeEventPages([nodesOf(first.events), ...rest]),
    [first, rest],
  );
  return { events, loadingMore, totalCount: first.events.totalCount ?? events.length };
}

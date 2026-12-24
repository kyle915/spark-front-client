import { useAllConnectionPages } from "@/hooks/useAllConnectionPages";
import { HomeAttentionQuery } from "@/api/queries/HomeAttentionQuery";
import type { HomeAttentionQuery as HomeAttentionQueryType } from "@api/queries/__generated__/HomeAttentionQuery.graphql";

/**
 * Request queues that need someone, for the dashboard's "Needs attention"
 * panel.
 *
 * Two filtered request reads — pending/queue, and the next 7 days —
 * instead of one unfiltered tracker page. Sidebar badges stay on
 * server scalars and do not use this document.
 */

const ATTENTION_CAP = 2000;

const ageHours = (dateStr: string): number => {
  try {
    const t = new Date(dateStr).getTime();
    return (Date.now() - t) / 3_600_000;
  } catch {
    return 0;
  }
};

const isUpcomingWithin = (raw: string | null | undefined, days: number) => {
  if (!raw) return false;
  try {
    const d = new Date(raw);
    const now = new Date();
    const ms = d.getTime() - now.getTime();
    return ms > 0 && ms < days * 86_400_000;
  } catch {
    return false;
  }
};

const isoLocalDay = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

type AttentionRow = NonNullable<
  NonNullable<HomeAttentionQueryType["response"]["requests"]["edges"][number]>["node"]
>;

const statusSlug = (node: {
  status?: { slug?: string | null; name?: string | null } | null;
}) => (node.status?.slug ?? node.status?.name ?? "").toLowerCase();

/**
 * Requests pending or queued for more than 24 hours. Suspends while it loads.
 *
 * Each count is its own hook, so the two can be read side by side: two reads
 * in one component run one after the other.
 */
export function useStaleRequestCount(tenantId: string | null): number {
  // Brand users get 200 rows a request; the hook walks the rest by cursor
  // (admins still get one request of ATTENTION_CAP).
  const { nodes: pending } = useAllConnectionPages<
    HomeAttentionQueryType,
    AttentionRow
  >(
    HomeAttentionQuery,
    {
      first: ATTENTION_CAP,
      filters: {
        ...(tenantId ? { tenantId } : {}),
        statusSlugs: ["pending", "queue"],
      },
    },
    (response) => response.requests,
  );

  return pending.filter((r) => {
    const slug = statusSlug(r);
    if (!(slug === "pending" || slug === "queue")) return false;
    return ageHours(r.createdAt) > 24;
  }).length;
}

/** Requests dated in the next 7 days and not scheduled yet. Suspends while it loads. */
export function useUnscheduledRequestCount(tenantId: string | null): number {
  const today = new Date();
  const end = new Date(today);
  end.setDate(today.getDate() + 7);
  const startDate = isoLocalDay(today);
  const endDate = isoLocalDay(end);

  const { nodes: upcoming } = useAllConnectionPages<
    HomeAttentionQueryType,
    AttentionRow
  >(
    HomeAttentionQuery,
    {
      first: ATTENTION_CAP,
      filters: {
        ...(tenantId ? { tenantId } : {}),
        startDate,
        endDate,
      },
    },
    (response) => response.requests,
  );

  return upcoming.filter((r) => {
    if (!isUpcomingWithin(r.date, 7)) return false;
    const slug = statusSlug(r);
    return slug !== "scheduled" && slug !== "done" && slug !== "completed";
  }).length;
}

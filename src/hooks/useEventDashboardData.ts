import { useLazyLoadQuery } from "react-relay";
import { EventDashboardQuery } from "@/api/queries/EventDashboardQuery";
import type { EventDashboardQuery as EventDashboardQueryType } from "@/api/queries/__generated__/EventDashboardQuery.graphql";

export function useEventDashboardData(
  tenantId: string,
  filters: EventDashboardQueryType["variables"]["filters"] | null,
  fetchKey: number,
) {
  const tenantFilter = {
    tenantId,
    ...(filters ?? {}),
  };

  const data = useLazyLoadQuery<EventDashboardQueryType>(
    EventDashboardQuery,
    { filters: tenantFilter },
    {
      // store-or-network on initial load (fetchKey === 0) so KPI cards paint
      // instantly from cache on Master Tracker / Dashboard visits. Bumping
      // `fetchKey` switches to network-only so Relay v20 actually refetches
      // instead of satisfying from store.
      fetchKey,
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network",
    },
  );

  return {
    dashboard: data.eventDashboard,
    filterOptions: data.eventDashboardFilterOptions,
  };
}

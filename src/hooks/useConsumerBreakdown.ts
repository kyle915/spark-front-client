import { useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ConsumerBreakdownQuery } from "@/api/queries/ConsumerBreakdownQuery";
import type { ConsumerBreakdownQuery as ConsumerBreakdownQueryType } from "@api/queries/__generated__/ConsumerBreakdownQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

export type ConsumerBreakdown = NonNullable<
  ConsumerBreakdownQueryType["response"]["tenantConsumerBreakdown"]
> & {
  /** Every approved recap; `recaps` is only those with a sampled number. */
  readonly approvedRecaps?: number;
};

/**
 * Consumers sampled by week, store and state for one client and window.
 * Automatically honors the active Territory scope so headlines and charts
 * stay 100% consistent when pinned to specific states or chains.
 */
export function useConsumerBreakdown(
  tenantId: string,
  startDate: string,
  endDate: string,
): ConsumerBreakdown | null {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<ConsumerBreakdownQueryType>(
    ConsumerBreakdownQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  return data.tenantConsumerBreakdown ?? null;
}

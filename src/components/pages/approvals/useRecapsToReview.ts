import { useCallback, useEffect, useState } from "react";
import { fetchQuery } from "react-relay/hooks";
import environment from "@/api/relay/environment";
import { ClientApprovalsOverviewQuery } from "@/api/queries/ClientApprovalsOverviewQuery";
import type { ClientApprovalsOverviewQuery as ClientApprovalsOverviewQueryType } from "@api/queries/__generated__/ClientApprovalsOverviewQuery.graphql";
import { subscribeRecapApprovalChanged } from "@/recap/recapApprovalSync";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import { recapsToReviewCount, type RecapsToReview } from "./recapsToReview";

type State = { key: string; recaps: RecapsToReview | null };

/**
 * Approved recaps still waiting for the client's sign-off: the request behind
 * the Recaps tab on Approvals, asked for its totals only. `undefined` while it
 * loads and `null` when it did not load.
 */
export function useRecapsToReview(tenantId: string | null | undefined): {
  recaps: RecapsToReview | null | undefined;
  retry: () => void;
} {
  const scope = useActiveTerritoryScope();
  const territory = JSON.stringify(territoryFilterArgs(scope));
  const key = `${tenantId ?? ""}|${territory}`;
  const [asked, setAsked] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const retry = useCallback(() => setAsked((n) => n + 1), []);

  // Signing one off, here or in another tab, changes the number.
  useEffect(() => subscribeRecapApprovalChanged(retry), [retry]);

  useEffect(() => {
    if (!tenantId) return;
    let live = true;
    const filters = {
      tenantId,
      approved: true,
      hasClientFeedback: false,
      ...JSON.parse(territory),
    };
    fetchQuery<ClientApprovalsOverviewQueryType>(environment, ClientApprovalsOverviewQuery, {
      tenantId,
      first: 1,
      recapFilters: filters,
      customRecapFilters: filters,
    })
      .toPromise()
      .then((data) => {
        if (live) setState({ key, recaps: recapsToReviewCount(data) });
      })
      .catch(() => {
        if (live) setState({ key, recaps: null });
      });
    return () => {
      live = false;
    };
  }, [tenantId, territory, key, asked]);

  return { recaps: state?.key === key ? state.recaps : undefined, retry };
}

import { useEffect, useMemo, useState } from "react";
import { fetchQuery, useLazyLoadQuery } from "react-relay/hooks";
import type { IEnvironment } from "relay-runtime";
import environment from "@/api/relay/environment";
import { SidebarCountsQuery } from "@/api/queries/SidebarCountsQuery";
import type { SidebarCountsQuery as SidebarCountsQueryType } from "@api/queries/__generated__/SidebarCountsQuery.graphql";
import { ApprovalsTerritoryCountQuery } from "@/api/queries/ApprovalsTerritoryCountQuery";
import type { ApprovalsTerritoryCountQuery as ApprovalsTerritoryCountQueryType } from "@api/queries/__generated__/ApprovalsTerritoryCountQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import { subscribeRequestApprovalChanged } from "@/requests/requestApprovalSync";
import {
  isAlertUnread,
  loadAlertReadState,
  subscribeAlertsReadChanged,
} from "@/components/pages/alerts/alertsReadSync";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

/**
 * Live chip badges in the sidebar. Server scalars for tracker / approvals /
 * recaps-due (and pending walk-ups); a tiny 48h candidate list for the
 * unread-alerts chip so we still honor localStorage read keys.
 */
export type SidebarCounts = {
  tracker: number;
  approvals: number;
  approvalsSlaBreach: number;
  upcoming: number;
  done30d: number;
  alertsUnread: number;
  recapsDue: number;
  recapsNeedsReview: number;
  pendingWalkups: number;
};

const sidebarCountsVariables = (tenantId: string | null | undefined) => ({
  tenantId: tenantId || null,
});

/** Re-pull the badge counts into the store after a mutation changes them. */
export function refreshSidebarCounts(
  environment: IEnvironment,
  tenantId: string | null | undefined,
): Promise<unknown> {
  return fetchQuery<SidebarCountsQueryType>(
    environment,
    SidebarCountsQuery,
    sidebarCountsVariables(tenantId),
  )
    .toPromise()
    .catch(() => undefined);
}

/** `attempt` above 0 asks the server again after a failure. */
export function useSidebarCounts(attempt = 0): SidebarCounts {
  const { tenantId } = useAuthStore();
  const { isClient } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const data = useLazyLoadQuery<SidebarCountsQueryType>(
    SidebarCountsQuery,
    sidebarCountsVariables(tenantId),
    attempt > 0
      ? { fetchPolicy: "network-only", fetchKey: attempt }
      : { fetchPolicy: "store-or-network" },
  );

  const baseApprovals = data?.sidebarRequestCounts?.approvals ?? 0;
  const [approvalEpoch, setApprovalEpoch] = useState(0);
  const [alertsReadEpoch, setAlertsReadEpoch] = useState(0);

  useEffect(
    () =>
      subscribeRequestApprovalChanged(() =>
        setApprovalEpoch((e) => e + 1),
      ),
    [],
  );

  useEffect(
    () => subscribeAlertsReadChanged(() => setAlertsReadEpoch((e) => e + 1)),
    [],
  );

  const scopeKey = scope.active
    ? `${tenantId ?? ""}:${scope.states.join(",")}:${scope.chains.join(",")}`
    : "";
  const [territoryApprovals, setTerritoryApprovals] = useState<{
    key: string;
    count: number;
  } | null>(null);

  useEffect(() => {
    if (!isClient || !scope.active || !scopeKey) {
      return;
    }
    let cancelled = false;
    const args = territoryFilterArgs(scope);
    fetchQuery<ApprovalsTerritoryCountQueryType>(
      environment,
      ApprovalsTerritoryCountQuery,
      {
        filters: {
          ...(tenantId ? { tenantId } : {}),
          statusSlugs: ["pending", "queue"],
          ...args,
        },
      },
    )
      .toPromise()
      .then((res) => {
        if (cancelled) return;
        const count = res?.requests?.totalCount;
        if (typeof count === "number") {
          setTerritoryApprovals({ key: scopeKey, count });
        }
      })
      .catch(() => {
        /* keep server fallback count if offline/mocked */
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClient, scopeKey, tenantId, baseApprovals, approvalEpoch]);

  return useMemo(() => {
    void alertsReadEpoch;
    const counts = data?.sidebarRequestCounts;
    let alertsUnread = 0;
    const { readKeys, clearedAtMs } = loadAlertReadState(tenantId);
    for (const row of data?.sidebarAlertCandidates ?? []) {
      if (!row) continue;
      const slug = (row.statusSlug ?? "").toLowerCase();
      const id = String(row.id);
      if (slug === "pending") {
        if (
          isAlertUnread({
            kind: "request",
            id,
            timestamp: row.createdAt,
            readKeys,
            clearedAtMs,
          })
        ) {
          alertsUnread += 1;
        }
      }
      if (slug === "approved" || slug === "declined") {
        const kind = slug === "approved" ? "approval" : "decline";
        if (
          isAlertUnread({
            kind,
            id,
            timestamp: row.updatedAt,
            readKeys,
            clearedAtMs,
          })
        ) {
          alertsUnread += 1;
        }
      }
    }
    const approvals =
      isClient && scope.active && territoryApprovals?.key === scopeKey
        ? territoryApprovals.count
        : baseApprovals;
    return {
      tracker: counts?.tracker ?? 0,
      approvals,
      approvalsSlaBreach: counts?.approvalsSlaBreach ?? 0,
      upcoming: counts?.upcoming ?? 0,
      done30d: counts?.done30d ?? 0,
      alertsUnread,
      recapsDue: counts?.recapsDue ?? 0,
      recapsNeedsReview: data?.recapsNeedsReview?.total ?? 0,
      pendingWalkups: data?.pendingWalkupCount ?? 0,
    };
  }, [
    data,
    tenantId,
    alertsReadEpoch,
    isClient,
    scope.active,
    scopeKey,
    territoryApprovals,
    baseApprovals,
  ]);
}

export default useSidebarCounts;

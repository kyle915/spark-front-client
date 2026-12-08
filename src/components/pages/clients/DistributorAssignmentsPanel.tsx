import React, { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Building2, Plus, X } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { UserDistributorsQuery } from "@/api/queries/DistributorScopeQueries";
import type { DistributorScopeQueriesUserDistributorsQuery as UserDistQueryType } from "@api/queries/__generated__/DistributorScopeQueriesUserDistributorsQuery.graphql";
import {
  AssignUserDistributorMutation,
  RemoveUserDistributorMutation,
} from "@/api/mutations/DistributorScopeMutations";
import type { DistributorScopeMutationsAssignMutation as AssignMutType } from "@api/mutations/__generated__/DistributorScopeMutationsAssignMutation.graphql";
import type { DistributorScopeMutationsRemoveMutation as RemoveMutType } from "@api/mutations/__generated__/DistributorScopeMutationsRemoveMutation.graphql";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { useAlertStore } from "@/store/alertStore";

type DistributorOption = { id: string; name: string };
type StakeholderOption = { id: string; name: string; email: string };

const TENANT_DISTRIBUTORS_GQL = `
  query TenantDistributorsForScope($filters: DistributorFiltersInput) {
    distributors(first: 100, filters: $filters) {
      edges {
        node {
          id
          name
        }
      }
    }
  }
`;

const Inner: React.FC<{
  tenantId: string;
  stakeholders: readonly StakeholderOption[];
}> = ({ tenantId, stakeholders }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [distributors, setDistributors] = useState<DistributorOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedDistId, setSelectedDistId] = useState("");

  React.useEffect(() => {
    let active = true;
    executeAuthenticatedGraphQL<{
      distributors?: {
        edges?: Array<{ node?: { id: string; name: string } | null } | null>;
      } | null;
    }>(
      TENANT_DISTRIBUTORS_GQL,
      { filters: { tenantId } },
      { operationKind: "query" },
    )
      .then((res) => {
        if (!active) return;
        const rows = (res.data?.distributors?.edges ?? [])
          .map((e) => e?.node)
          .filter((n): n is DistributorOption => Boolean(n && n.id && n.name));
        setDistributors(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tenantId]);

  const data = useLazyLoadQuery<UserDistQueryType>(
    UserDistributorsQuery,
    { tenantId, userId: null },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const assignments = useMemo(
    () => data.userDistributors ?? [],
    [data.userDistributors],
  );

  const [commitAssign, assigning] = useMutation<AssignMutType>(
    AssignUserDistributorMutation,
  );
  const [commitRemove, removing] = useMutation<RemoveMutType>(
    RemoveUserDistributorMutation,
  );

  if (stakeholders.length === 0 && assignments.length === 0) return null;

  return (
    <section
      className="spark-card p-5 space-y-4"
      aria-label="Distributor view assignments"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p
            className="mono text-[10px]"
            style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
          >
            BROKER &amp; DISTRIBUTOR SCOPING
          </p>
          <h2
            className="display text-lg font-bold mt-1 flex items-center gap-2"
            style={{ letterSpacing: "-0.02em" }}
          >
            <Building2 size={17} />
            <span>Distributor-scoped read views</span>
          </h2>
          <p className="text-xs mt-1" style={{ color: "var(--spark-text-meta)" }}>
            Assign a distributor (e.g. UNFI, KeHE, RNDC) to a client user to restrict their portal view strictly to events and recaps tied to that distributor.
          </p>
        </div>
      </div>

      {distributors.length > 0 && stakeholders.length > 0 ? (
        <form
          className="flex flex-wrap items-center gap-2 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedUserId || !selectedDistId) return;
            commitAssign({
              variables: {
                userId: selectedUserId,
                distributorId: selectedDistId,
              },
              onCompleted: (resp) => {
                if (resp.assignUserDistributor?.success) {
                  showAlert(
                    resp.assignUserDistributor.message ||
                      "Assigned distributor scope.",
                    "success",
                  );
                  setSelectedDistId("");
                  setFetchKey((k) => k + 1);
                } else {
                  showAlert(
                    resp.assignUserDistributor?.message ||
                      "Could not assign distributor.",
                    "error",
                  );
                }
              },
              onError: (err) => showAlert(err.message, "error"),
            });
          }}
        >
          <select
            aria-label="Choose brand stakeholder"
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="px-3 py-2 rounded-lg min-w-[200px]"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <option value="">Select client user…</option>
            {stakeholders.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
          <select
            aria-label="Choose distributor"
            value={selectedDistId}
            onChange={(e) => setSelectedDistId(e.target.value)}
            className="px-3 py-2 rounded-lg min-w-[180px]"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <option value="">Select distributor…</option>
            {distributors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={assigning || !selectedUserId || !selectedDistId}
            className="px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            <Plus size={13} />
            <span>Assign scope</span>
          </button>
        </form>
      ) : null}

      {assignments.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {assignments.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <span className="font-semibold">{a.userName || a.userEmail}</span>
              <span style={{ color: "var(--spark-text-meta)" }}>→</span>
              <span className="chip chip-sm chip-lime">{a.distributorName}</span>
              <button
                type="button"
                disabled={removing}
                aria-label={`Remove ${a.distributorName} scope from ${a.userName || a.userEmail}`}
                onClick={() => {
                  commitRemove({
                    variables: {
                      userId: a.userId,
                      distributorId: a.distributorId,
                    },
                    onCompleted: (resp) => {
                      if (resp.removeUserDistributor?.success) {
                        showAlert("Removed distributor scope.", "success");
                        setFetchKey((k) => k + 1);
                      } else {
                        showAlert(
                          resp.removeUserDistributor?.message ||
                            "Could not remove scope.",
                          "error",
                        );
                      }
                    },
                  });
                }}
                className="p-0.5 rounded hover:opacity-75 cursor-pointer bg-transparent border-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <X size={12.5} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          No distributor-scoped client users assigned yet. All brand logins see the full workspace until assigned here.
        </p>
      )}
    </section>
  );
};

export const DistributorAssignmentsPanel: React.FC<{
  tenantId: string;
  stakeholders: readonly StakeholderOption[];
}> = ({ tenantId, stakeholders }) => (
  <ErrorBoundary key={`dist-scope-${tenantId}`} fallback={null}>
    <Suspense fallback={null}>
      <Inner tenantId={tenantId} stakeholders={stakeholders} />
    </Suspense>
  </ErrorBoundary>
);

export default DistributorAssignmentsPanel;

import { Suspense, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { IgniteStaffingRequestsQuery } from "@/api/queries/IgniteStaffingRequestsQuery";
import type { IgniteStaffingRequestsQuery as IgniteStaffingRequestsQueryType } from "@api/queries/__generated__/IgniteStaffingRequestsQuery.graphql";
import { UpdateIgniteStaffingRequestStatusMutation } from "@/api/mutations/UpdateIgniteStaffingRequestStatusMutation";
import type { UpdateIgniteStaffingRequestStatusMutation as UpdateIgniteStaffingRequestStatusMutationType } from "@api/mutations/__generated__/UpdateIgniteStaffingRequestStatusMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";

type Row =
  IgniteStaffingRequestsQueryType["response"]["igniteStaffingRequests"][number];

const STATUS_FLOW: Record<string, string[]> = {
  pending: ["accepted", "declined"],
  accepted: ["assigned", "declined"],
  assigned: ["completed", "declined"],
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  accepted: "Accepted",
  assigned: "Assigned",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

const Inner: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  onBumped: () => void;
}> = ({ tenantId, refreshKey, onBumped }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitStatus, busy] =
    useMutation<UpdateIgniteStaffingRequestStatusMutationType>(
      UpdateIgniteStaffingRequestStatusMutation,
    );

  const data = useLazyLoadQuery<IgniteStaffingRequestsQueryType>(
    IgniteStaffingRequestsQuery,
    { tenantId, first: 80 },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );

  const rows = useMemo(
    () => (data.igniteStaffingRequests ?? []).filter(Boolean) as Row[],
    [data],
  );

  const updateStatus = (uuid: string, status: string) => {
    commitStatus({
      variables: { input: { uuid, status } },
      onCompleted: (resp) => {
        const r = resp.updateIgniteStaffingRequestStatus;
        if (!r?.success) {
          showAlert(r?.message ?? "Could not update request.", "error");
          return;
        }
        showAlert(r.message ?? "Updated.", "success");
        onBumped();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  if (rows.length === 0) {
    return null;
  }

  return (
    <section
      className="spark-card p-4 md:p-5"
      aria-label="Ignite overflow staffing request queue"
    >
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <div>
          <h2 className="text-base font-semibold">Overflow request queue</h2>
          <p
            className="text-xs font-medium mt-1"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Ignite staffing
          </p>
        </div>
        <button
          type="button"
          onClick={onBumped}
          className="spark-btn-ghost text-xs"
        >
          Refresh
        </button>
      </div>
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {rows.map((row) => {
          const next = STATUS_FLOW[row.status] ?? [];
          return (
            <li
              key={row.uuid}
              className="rounded-lg px-4 py-3"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2)",
              }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{row.title}</p>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {row.tenantName}
                    {row.activationType ? ` · ${row.activationType}` : ""}
                    {` · ${row.requestedShiftCount} shift${
                      row.requestedShiftCount === 1 ? "" : "s"
                    }`}
                  </p>
                  {row.requestedStores.length > 0 ? (
                    <p
                      className="text-xs mt-1 line-clamp-2"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {row.requestedStores.slice(0, 6).join(" · ")}
                      {row.requestedStores.length > 6
                        ? ` +${row.requestedStores.length - 6} more`
                        : ""}
                    </p>
                  ) : null}
                </div>
                <span
                  className="chip chip-sm shrink-0"
                  style={{
                    color: "var(--spark-ok-ink)",
                    background: "var(--spark-ok-bg)",
                    border: "1px solid var(--spark-ok-border)",
                  }}
                >
                  {STATUS_LABEL[row.status] ?? row.status}
                </span>
              </div>
              {next.length > 0 ? (
                <div className="flex flex-wrap gap-2 mt-3">
                  {next.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={busy}
                      onClick={() => updateStatus(row.uuid, st)}
                      className="spark-btn-ghost text-xs font-semibold inline-flex items-center gap-1"
                      style={
                        st === "declined"
                          ? { color: "var(--spark-orange)" }
                          : { color: "var(--spark-ok-ink)" }
                      }
                    >
                      <ArrowRight size={12} strokeWidth={2} aria-hidden="true" />
                      <span>{STATUS_LABEL[st] ?? st}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/**
 * Staff queue for Ignite overflow staffing requests (no client billing).
 * Returns null when empty so the Staffing Board starts immediately above the fold.
 */
export default function IgniteStaffingQueuePanel({
  tenantId,
}: {
  tenantId?: string | null;
}) {
  const { canToggleRole } = useSparkRole();
  const [refreshKey, setRefreshKey] = useState(0);

  if (!canToggleRole) return null;

  return (
    <Suspense fallback={null}>
      <Inner
        tenantId={tenantId ?? null}
        refreshKey={refreshKey}
        onBumped={() => setRefreshKey((k) => k + 1)}
      />
    </Suspense>
  );
}
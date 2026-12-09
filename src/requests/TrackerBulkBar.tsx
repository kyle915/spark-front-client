import { lazy, Suspense, useState, type ReactNode } from "react";
import { useMutation, useRelayEnvironment } from "react-relay/hooks";
import { commitLocalUpdate } from "relay-runtime";
import { Calendar, Check, UserPlus, X } from "lucide-react";
import { BulkAssignAmbassadorMutation } from "@/api/mutations/BulkAssignAmbassadorMutation";
import type { BulkAssignAmbassadorMutation as BulkAssignType } from "@api/mutations/__generated__/BulkAssignAmbassadorMutation.graphql";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";

const loadBulkBaPicker = () =>
  import("@/components/pages/staffing/SparkStaffingBoard").then((m) => ({
    default: m.BulkBaPicker,
  }));
const BulkBaPicker = lazy(loadBulkBaPicker);
const loadBulkRescheduleModal = () => import("./BulkRescheduleModal");
const BulkRescheduleModal = lazy(loadBulkRescheduleModal);
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
} from "./requestApprovalSync";
import { runBoundedConcurrentApprovals } from "@/components/pages/approvals/clientApprovalTriage";
import { bulkTargets, type BulkRow } from "./trackerBulkTargets";

const APPROVE_MUTATION =
  "mutation Approve($input: ApproveRequestInput!) { approveRequest(input: $input) { success message } }";

async function approveOne(id: string): Promise<boolean> {
  try {
    const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
      },
      body: JSON.stringify({
        query: APPROVE_MUTATION,
        variables: { input: { id } },
      }),
    });
    const json = await res.json();
    return !json.errors?.length && Boolean(json?.data?.approveRequest?.success);
  } catch {
    return false;
  }
}

/**
 * Unified floating bottom selection pill for ticked Master Tracker rows:
 * approve pending requests, book an ambassador onto selected events, and
 * attach/detach from an activation plan without shifting the table layout.
 */
export const TrackerBulkBar: React.FC<{
  rows: BulkRow[];
  onDone: () => void;
  onClear?: () => void;
  planSlot?: ReactNode;
}> = ({ rows, onDone, onClear, planSlot }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const showUndoable = useAlertStore((s) => s.showUndoable);
  const { tenantId } = useAuthStore();
  const environment = useRelayEnvironment();
  const { approvable, assignable } = bulkTargets(rows);
  const [approving, setApproving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [commitAssign, assigning] = useMutation<BulkAssignType>(
    BulkAssignAmbassadorMutation,
  );

  const runApprove = async (targets: typeof approvable) => {
    const { succeeded } = await runBoundedConcurrentApprovals(
      targets,
      (r) => approveOne(r.id),
      4,
    );
    const approvedIds = succeeded.map((r) => r.id);
    const ok = approvedIds.length;
    setApproving(false);
    const failed = targets.length - ok;
    showAlert(
      failed === 0
        ? `Approved ${ok} request${ok === 1 ? "" : "s"}.`
        : `Approved ${ok}. ${failed} could not be approved — try those again.`,
      failed === 0 ? "success" : "error",
    );
    if (ok > 0) {
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, approvedIds, "approved"),
      );
      notifyRequestApprovalChanged({
        ids: approvedIds,
        decision: "approved",
        source: "tracker-bulk",
      });
      void refreshSidebarCounts(environment, tenantId);
      onDone();
    }
  };

  const runAssign = (ambassadorId: string, name: string) => {
    const eventIds = assignable.map((r) => r.eventId as string);
    commitAssign({
      variables: { input: { ambassadorId, eventIds } },
      onCompleted: (res) => {
        const r = res.bulkAssignAmbassadorToEvents;
        setPickerOpen(false);
        showAlert(
          r?.message ||
            `Assigned ${name} to ${eventIds.length} event${eventIds.length === 1 ? "" : "s"}.`,
          r?.success ? "success" : "error",
        );
        if (r?.success) onDone();
      },
      onError: () => {
        setPickerOpen(false);
        showAlert("Couldn't assign. Please try again.", "error");
      },
    });
  };

  if (rows.length === 0) return null;

  const approveIsPrimary = approvable.length > 0;
  const assignIsPrimary = !approveIsPrimary && assignable.length > 0;

  return (
    <>
      <div
        className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
        role="region"
        aria-label="Bulk actions for selected events"
      >
        <div className="spark-floating-bulk-pill">
          <span className="spark-floating-bulk-count tab-num">
            {rows.length} selected
          </span>
          <button
            type="button"
            onClick={onClear ?? onDone}
            disabled={approving || assigning}
            aria-label="Clear selection"
            title="Clear selection"
            className="spark-floating-bulk-clear"
          >
            <X size={13} strokeWidth={2} aria-hidden />
          </button>

          <span className="spark-floating-bulk-divider" aria-hidden="true" />

          <button
            type="button"
            onClick={() => {
              // No "are you sure?" — hold it for a few seconds with Undo.
              const targets = approvable;
              setApproving(true);
              showUndoable(
                `Approving ${targets.length} request${targets.length === 1 ? "" : "s"} — each sends its usual confirmation email.`,
                () => void runApprove(targets),
                { onUndo: () => setApproving(false) },
              );
            }}
            disabled={approving || approvable.length === 0}
            title={
              approvable.length === 0
                ? "None of the selected rows are pending approval"
                : undefined
            }
            className={
              approveIsPrimary
                ? "spark-floating-bulk-primary"
                : "spark-floating-bulk-secondary"
            }
          >
            <Check size={13} strokeWidth={2} aria-hidden />
            <span className="tab-num">
              {approving ? "Approving…" : `Approve (${approvable.length})`}
            </span>
          </button>

          <button
            type="button"
            onPointerEnter={() => {
              void loadBulkBaPicker().catch(() => {});
            }}
            onFocus={() => {
              void loadBulkBaPicker().catch(() => {});
            }}
            onClick={() => setPickerOpen(true)}
            disabled={assigning || assignable.length === 0}
            title={
              assignable.length === 0
                ? "None of the selected rows have an event to staff yet"
                : undefined
            }
            className={
              assignIsPrimary
                ? "spark-floating-bulk-primary"
                : "spark-floating-bulk-secondary"
            }
          >
            <UserPlus size={13} strokeWidth={1.75} aria-hidden />
            <span className="tab-num">Assign BA ({assignable.length})</span>
          </button>

          {assignable.length > 0 ? (
            <button
              type="button"
              onPointerEnter={() => {
                void loadBulkRescheduleModal().catch(() => {});
              }}
              onFocus={() => {
                void loadBulkRescheduleModal().catch(() => {});
              }}
              onClick={() => setRescheduleOpen(true)}
              disabled={approving || assigning}
              title="Shift dates for selected events"
              className="spark-floating-bulk-secondary"
            >
              <Calendar size={13} strokeWidth={1.75} aria-hidden />
              <span>Shift dates</span>
            </button>
          ) : null}

          {planSlot ? (
            <>
              <span className="spark-floating-bulk-divider" aria-hidden="true" />
              {planSlot}
            </>
          ) : null}
        </div>
      </div>

      {pickerOpen ? (
        <Suspense fallback={null}>
          <BulkBaPicker
            count={assignable.length}
            busy={assigning}
            onPick={runAssign}
            onClose={() => setPickerOpen(false)}
          />
        </Suspense>
      ) : null}

      {rescheduleOpen && assignable.length > 0 ? (
        <Suspense fallback={null}>
          <BulkRescheduleModal
            eventIds={assignable.map((r) => r.eventId as string)}
            onClose={() => setRescheduleOpen(false)}
            onMoved={onDone}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export default TrackerBulkBar;

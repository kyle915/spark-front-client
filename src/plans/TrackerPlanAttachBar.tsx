/**
 * Master Tracker plan attach control — adds selected rows to a plan, or removes
 * them when the tracker is scoped with ?plan=. Designed to embed cleanly inside
 * the unified bottom floating selection pill (and also renders as a floating
 * pill if mounted standalone).
 */

import { Suspense, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { ChevronUp, FolderPlus, X } from "lucide-react";
import { ActivationPlansQuery } from "@/api/queries/ActivationPlansQuery";
import type { ActivationPlansQuery as ActivationPlansQueryType } from "@api/queries/__generated__/ActivationPlansQuery.graphql";
import { AttachRequestsToPlanMutation } from "@/api/mutations/AttachRequestsToPlanMutation";
import type { AttachRequestsToPlanMutation as AttachRequestsToPlanMutationType } from "@api/mutations/__generated__/AttachRequestsToPlanMutation.graphql";
import { DetachRequestsFromPlanMutation } from "@/api/mutations/DetachRequestsFromPlanMutation";
import type { DetachRequestsFromPlanMutation as DetachRequestsFromPlanMutationType } from "@api/mutations/__generated__/DetachRequestsFromPlanMutation.graphql";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useAlertStore } from "@/store/alertStore";

function PlanPickerInner({
  tenantId,
  value,
  onChange,
}: {
  tenantId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const data = useLazyLoadQuery<ActivationPlansQueryType>(
    ActivationPlansQuery,
    { tenantId, first: 200 },
    { fetchPolicy: "store-or-network" },
  );
  const plans = data.activationPlans ?? [];
  if (plans.length === 0) {
    return (
      <span
        className="text-xs"
        style={{ color: "var(--spark-text-meta)" }}
      >
        No plans yet — create one under Plans.
      </span>
    );
  }
  return (
    <select
      aria-label="Choose activation plan"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg text-xs"
      style={{
        padding: "0.42rem 0.65rem",
        background: "var(--spark-bg)",
        border: "1px solid var(--spark-border)",
        color: "var(--spark-text)",
        outline: "none",
      }}
    >
      <option value="">Choose plan…</option>
      {plans.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

export default function TrackerPlanAttachBar({
  tenantId,
  planId,
  selectedIds,
  onClear,
  onDone,
  embedded = false,
}: {
  tenantId: string;
  planId: string | null;
  selectedIds: string[];
  onClear: () => void;
  onDone: () => void;
  embedded?: boolean;
}) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [pickedPlanId, setPickedPlanId] = useState("");
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [commitAttach, attaching] =
    useMutation<AttachRequestsToPlanMutationType>(AttachRequestsToPlanMutation);
  const [commitDetach, detaching] =
    useMutation<DetachRequestsFromPlanMutationType>(
      DetachRequestsFromPlanMutation,
    );

  useDismissableLayer(popoverOpen, () => setPopoverOpen(false), popoverRef, {
    priority: LAYER_PRIORITY.MENU,
    saving: attaching || detaching,
  });

  const targetPlanId = planId || pickedPlanId || null;
  const busy = attaching || detaching;
  const count = selectedIds.length;

  const label = useMemo(() => {
    if (count === 0) return null;
    return `${count} selected`;
  }, [count]);

  if (count === 0) return null;

  const attach = () => {
    if (!targetPlanId || selectedIds.length === 0) return;
    commitAttach({
      variables: {
        input: {
          activationPlanId: targetPlanId,
          requestIds: selectedIds,
        },
      },
      onCompleted: (resp) => {
        if (!resp.attachRequestsToPlan?.success) {
          showAlert(
            resp.attachRequestsToPlan?.message || "Attach failed",
            "error",
          );
          return;
        }
        showAlert(
          `Added ${resp.attachRequestsToPlan.updatedCount} to plan`,
          "success",
        );
        setPopoverOpen(false);
        onClear();
        onDone();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const detach = () => {
    if (selectedIds.length === 0) return;
    commitDetach({
      variables: { input: { requestIds: selectedIds } },
      onCompleted: (resp) => {
        if (!resp.detachRequestsFromPlan?.success) {
          showAlert(
            resp.detachRequestsFromPlan?.message || "Remove failed",
            "error",
          );
          return;
        }
        showAlert(
          `Removed ${resp.detachRequestsFromPlan.updatedCount} from plan`,
          "success",
        );
        setPopoverOpen(false);
        onClear();
        onDone();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const planControls = planId ? (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={attach}
        className="spark-floating-bulk-secondary"
      >
        <FolderPlus size={13} strokeWidth={1.75} aria-hidden />
        {attaching ? "Adding…" : "Add to plan"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={detach}
        className="spark-floating-bulk-secondary"
      >
        {detaching ? "Removing…" : "Remove from plan"}
      </button>
    </div>
  ) : (
    <div ref={popoverRef} className="relative">
      <button
        type="button"
        disabled={busy}
        onClick={() => setPopoverOpen((v) => !v)}
        aria-expanded={popoverOpen}
        aria-haspopup="dialog"
        className="spark-floating-bulk-secondary"
      >
        <FolderPlus size={13} strokeWidth={1.75} aria-hidden />
        <span>Plan</span>
        <ChevronUp
          size={12}
          strokeWidth={1.75}
          aria-hidden
          style={{
            transform: popoverOpen ? "rotate(180deg)" : "none",
            transition: "transform 140ms ease",
          }}
        />
      </button>
      {popoverOpen ? (
        <div
          role="dialog"
          aria-label="Attach selected requests to plan"
          className="spark-floating-bulk-popover space-y-2.5"
        >
          <p className="text-xs font-semibold" style={{ color: "var(--spark-text)" }}>
            Add <span className="tab-num">{count}</span> to activation plan
          </p>
          <Suspense
            fallback={
              <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Loading plans…
              </span>
            }
          >
            <PlanPickerInner
              tenantId={tenantId}
              value={pickedPlanId}
              onChange={setPickedPlanId}
            />
          </Suspense>
          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPopoverOpen(false)}
              className="spark-floating-bulk-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !targetPlanId}
              onClick={attach}
              className="spark-floating-bulk-primary text-xs"
            >
              {attaching ? "Adding…" : "Add to plan"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );

  if (embedded) {
    return planControls;
  }

  return (
    <div
      className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
      role="region"
      aria-label="Activation plan selection actions"
    >
      <div className="spark-floating-bulk-pill">
        <span className="spark-floating-bulk-count tab-num">{label}</span>
        <button
          type="button"
          disabled={busy}
          onClick={onClear}
          aria-label="Clear selection"
          title="Clear selection"
          className="spark-floating-bulk-clear"
        >
          <X size={13} strokeWidth={2} aria-hidden />
        </button>
        <span className="spark-floating-bulk-divider" aria-hidden="true" />
        {planControls}
      </div>
    </div>
  );
}

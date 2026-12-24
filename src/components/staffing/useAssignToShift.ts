import { useEffect, useRef, useState } from "react";
import { useMutation } from "react-relay/hooks";
import { InviteAmbassadorToShiftMutation } from "@/api/mutations/InviteAmbassadorToShiftMutation";
import type { InviteAmbassadorToShiftMutation as InviteAmbassadorToShiftMutationType } from "@api/mutations/__generated__/InviteAmbassadorToShiftMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { ambassadorKey } from "./ambassadorKey";
import {
  isDoubleBookingConflictMessage,
  stripForceOverlapHint,
  type CandidateConflictInput,
} from "./conflictHelpers";

export type AssignTarget = {
  baId: string;
  name: string;
  /** What is already known about their other shifts, if anything. */
  conflict?: CandidateConflictInput | null;
};

/** Somebody who already works at that time, waiting for a yes or no. */
export type OverlapTarget = { baId: string; name: string; summary: string | null };

type Outcome =
  | { kind: "assigned" }
  | { kind: "overlap"; summary: string | null }
  | { kind: "failed"; message: string };

const bas = (n: number) => `${n} BA${n === 1 ? "" : "s"}`;

/**
 * Books people on a shift. The Assign window and the Smart staffing panel both
 * use it: they are booked right away, and anybody who already works at that
 * time is held back until the double-booking question is answered (see
 * DoubleBookConfirm).
 *
 * `onAssigned` is told once, after the last person is done and the question is
 * answered, because some pages close the window when they hear it.
 */
export function useAssignToShift(eventId: string, onAssigned?: () => void) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commit] = useMutation<InviteAmbassadorToShiftMutationType>(
    InviteAmbassadorToShiftMutation,
  );
  // Both sets hold `ambassadorKey`s.
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [assigned, setAssigned] = useState<ReadonlySet<string>>(() => new Set());
  const [overlaps, setOverlaps] = useState<ReadonlyArray<OverlapTarget>>([]);
  const [running, setRunning] = useState(0);

  const toldOf = useRef(0);
  useEffect(() => {
    if (running > 0 || overlaps.length > 0 || assigned.size === toldOf.current) return;
    toldOf.current = assigned.size;
    onAssigned?.();
  }, [running, overlaps, assigned, onAssigned]);

  const assignOne = ({ baId }: AssignTarget, forceOverlap: boolean) => {
    const key = ambassadorKey(baId);
    setPending((prev) => new Set(prev).add(key));
    return new Promise<Outcome>((resolve) => {
      const finish = (outcome: Outcome) => {
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
        if (outcome.kind === "assigned") {
          setAssigned((prev) => new Set(prev).add(key));
        }
        resolve(outcome);
      };
      commit({
        variables: {
          input: { ambassadorId: baId, eventId, approved: true, forceOverlap },
        },
        onCompleted: (resp) => {
          const r = resp.inviteAmbassadorToShift;
          if (r?.success) finish({ kind: "assigned" });
          else if (!forceOverlap && isDoubleBookingConflictMessage(r?.message)) {
            finish({ kind: "overlap", summary: stripForceOverlapHint(r?.message) || null });
          } else finish({ kind: "failed", message: r?.message ?? "" });
        },
        onError: (err) => finish({ kind: "failed", message: err.message }),
      });
    });
  };

  /** One after another, so a long list never floods the server. */
  const assignAll = async (targets: ReadonlyArray<AssignTarget>, forceOverlap: boolean) => {
    const overlapping: OverlapTarget[] = [];
    let done = 0;
    let failed = 0;
    let reason = "";
    setRunning((n) => n + 1);
    for (const target of targets) {
      const known = (target.conflict?.conflictSummary ?? "").trim() || null;
      const outcome: Outcome =
        !forceOverlap && target.conflict?.hasTimeConflict
          ? { kind: "overlap", summary: known }
          : await assignOne(target, forceOverlap);
      if (outcome.kind === "assigned") done += 1;
      else if (outcome.kind === "overlap") {
        const { baId, name } = target;
        overlapping.push({ baId, name, summary: outcome.summary ?? known });
      } else {
        failed += 1;
        reason = outcome.message;
      }
    }

    const only = targets.length === 1 ? targets[0].name : null;
    if (done > 0) {
      showAlert(
        `Assigned ${only ?? bas(done)}` +
          (failed > 0 ? ` (${failed} failed).` : forceOverlap ? " (double-booked)." : "."),
        failed > 0 ? "warning" : "success",
      );
    } else if (failed > 0) {
      showAlert(
        only ? reason || `Couldn't assign ${only}.` : `Couldn't assign ${bas(failed)}.`,
        "error",
      );
    }
    setOverlaps((prev) => [
      ...(forceOverlap ? prev.filter((t) => !targets.includes(t)) : prev),
      ...overlapping,
    ]);
    setRunning((n) => n - 1);
    return { asking: overlapping.length > 0 };
  };

  return {
    pending,
    assigned,
    busy: running > 0,
    overlaps,
    assign: (targets: ReadonlyArray<AssignTarget>) => assignAll(targets, false),
    confirmOverlaps: () => void assignAll(overlaps, true),
    cancelOverlaps: () => setOverlaps([]),
  };
}

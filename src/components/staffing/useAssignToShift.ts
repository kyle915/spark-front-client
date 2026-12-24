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

/** Who was not assigned and why, one sentence for each reason. */
const notAssigned = (failed: ReadonlyMap<string, string[]>) =>
  [...failed]
    .map(([reason, names]) => {
      const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
      return `Couldn't assign ${who}${reason ? `: ${reason}` : "."}`;
    })
    .join(" ");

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
  // Both sets hold `ambassadorKey`s. Everybody in a run is pending from its
  // start, so nobody who waits for their turn can be unticked or sent twice.
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [assigned, setAssigned] = useState<ReadonlySet<string>>(() => new Set());
  const [overlaps, setOverlaps] = useState<ReadonlyArray<OverlapTarget>>([]);
  const [running, setRunning] = useState(0);
  // Pending or assigned, known at once and not only after the next render.
  const taken = useRef(new Set<string>());

  const toldOf = useRef(0);
  useEffect(() => {
    if (running > 0 || overlaps.length > 0 || assigned.size === toldOf.current) return;
    toldOf.current = assigned.size;
    onAssigned?.();
  }, [running, overlaps, assigned, onAssigned]);

  const assignOne = ({ baId }: AssignTarget, forceOverlap: boolean) =>
    new Promise<Outcome>((finish) => {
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

  /** One after another, so a long list never floods the server. */
  const assignAll = async (targets: ReadonlyArray<AssignTarget>, forceOverlap: boolean) => {
    const overlapping: OverlapTarget[] = [];
    const failed = new Map<string, string[]>();
    let done = 0;
    let lastName = "";
    const run = targets.filter(({ baId }) => {
      const key = ambassadorKey(baId);
      if (taken.current.has(key)) return false;
      taken.current.add(key);
      return true;
    });
    setPending((prev) => new Set([...prev, ...run.map((t) => ambassadorKey(t.baId))]));
    setRunning((n) => n + 1);
    for (const target of run) {
      const key = ambassadorKey(target.baId);
      const known = (target.conflict?.conflictSummary ?? "").trim() || null;
      const outcome: Outcome =
        !forceOverlap && target.conflict?.hasTimeConflict
          ? { kind: "overlap", summary: known }
          : await assignOne(target, forceOverlap);
      const { baId, name } = target;
      if (outcome.kind === "assigned") {
        done += 1;
        lastName = name;
        setAssigned((prev) => new Set(prev).add(key));
      } else {
        taken.current.delete(key);
        if (outcome.kind === "overlap") {
          overlapping.push({ baId, name, summary: outcome.summary ?? known });
        } else {
          const reason = outcome.message.trim();
          failed.set(reason, [...(failed.get(reason) ?? []), name]);
        }
      }
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }

    const good = done === 0 ? "" : `Assigned ${done === 1 ? lastName : bas(done)}${forceOverlap ? " (double-booked)" : ""}.`;
    const bad = notAssigned(failed);
    if (good || bad) {
      showAlert([good, bad].filter(Boolean).join(" "), !bad ? "success" : good ? "warning" : "error");
    }
    setOverlaps((prev) => [
      ...(forceOverlap ? prev.filter((t) => !targets.includes(t)) : prev),
      ...overlapping,
    ]);
    setRunning((n) => n - 1);
  };

  return {
    pending,
    assigned,
    busy: running > 0,
    overlaps,
    assign: (targets: ReadonlyArray<AssignTarget>) => void assignAll(targets, false),
    confirmOverlaps: () => void assignAll(overlaps, true),
    cancelOverlaps: () => setOverlaps([]),
  };
}

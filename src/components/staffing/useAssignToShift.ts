import { useEffect, useRef, useState } from "react";
import { useMutation } from "react-relay/hooks";
import { InviteAmbassadorToShiftMutation } from "@/api/mutations/InviteAmbassadorToShiftMutation";
import type { InviteAmbassadorToShiftMutation as InviteAmbassadorToShiftMutationType } from "@api/mutations/__generated__/InviteAmbassadorToShiftMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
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
  /** The server said no. An empty reason means that it did not say why. */
  | { kind: "refused"; reason: string }
  /** The answer was lost or made no sense: they may be booked all the same. */
  | { kind: "unanswered" };

const bas = (n: number) => `${n} BA${n === 1 ? "" : "s"}`;

const listed = (names: ReadonlyArray<string>) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];

/**
 * Everybody who is being sent to a shift right now, as "shift|person". Shared,
 * because the panel and the Assign window can both be on one page.
 */
const underWay = new Set<string>();

// Once the sign-in has ended, no answer comes any more. What was under way then
// is over, so the next person who signs in can assign the same people.
let signIn = 0;
useAuthStore.subscribe?.((now, before) => {
  if (!before.token || now.token) return;
  signIn += 1;
  underWay.clear();
});

/**
 * Books people on a shift. The Assign window and the Smart staffing panel both
 * use it: they are booked right away, and anybody who already works at that
 * time is held back until the double-booking question is answered (see
 * DoubleBookConfirm).
 *
 * `onAssigned` is told once, after the last person is done and the question is
 * answered, with everybody assigned so far. It is also told when an answer was
 * lost, so the page can look who is on the shift.
 */
export function useAssignToShift(
  eventId: string,
  onAssigned?: (assigned: ReadonlySet<string>) => void,
) {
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
  // Known at once and not only after the next render: who was assigned from
  // here, and who is being sent from here.
  const done = useRef(new Set<string>());
  const mine = useRef(new Set<string>());

  const [news, setNews] = useState(0);
  const toldOf = useRef(0);
  useEffect(() => {
    if (running > 0 || overlaps.length > 0 || news === toldOf.current) return;
    toldOf.current = news;
    onAssigned?.(assigned);
  }, [running, overlaps, news, assigned, onAssigned]);

  // A run goes on when somebody leaves the page, but then nobody sees the question.
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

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
          } else finish({ kind: "refused", reason: (r?.message ?? "").trim() });
        },
        onError: () => finish({ kind: "unanswered" }),
      });
    }).catch((): Outcome => ({ kind: "unanswered" }));

  /** One after another, so a long list never floods the server. */
  const assignAll = async (targets: ReadonlyArray<AssignTarget>, forceOverlap: boolean) => {
    const sent = (key: string) => `${ambassadorKey(eventId)}|${key}`;
    const booked: string[] = [];
    const overlapping: OverlapTarget[] = [];
    const refused = new Map<string, string[]>();
    const unanswered: string[] = [];
    const elsewhere: string[] = [];
    const startedIn = signIn;
    const run = targets.filter(({ baId, name }) => {
      const key = ambassadorKey(baId);
      if (done.current.has(key) || mine.current.has(key)) return false;
      if (underWay.has(sent(key))) {
        elsewhere.push(name);
        return false;
      }
      underWay.add(sent(key));
      mine.current.add(key);
      return true;
    });
    setPending((prev) => new Set([...prev, ...run.map((t) => ambassadorKey(t.baId))]));
    setRunning((n) => n + 1);
    for (const target of run) {
      const { baId, name } = target;
      const key = ambassadorKey(baId);
      const known = (target.conflict?.conflictSummary ?? "").trim() || null;
      const outcome: Outcome =
        !forceOverlap && target.conflict?.hasTimeConflict
          ? { kind: "overlap", summary: known }
          : await assignOne(target, forceOverlap);
      // Somebody else may be signed in by now: this run is not theirs.
      if (signIn !== startedIn) return;
      if (outcome.kind === "assigned") {
        booked.push(name);
        done.current.add(key);
        setAssigned((prev) => new Set(prev).add(key));
      } else if (outcome.kind === "overlap") {
        overlapping.push({ baId, name, summary: outcome.summary ?? known });
      } else if (outcome.kind === "refused") {
        refused.set(outcome.reason, [...(refused.get(outcome.reason) ?? []), name]);
      } else {
        unanswered.push(name);
      }
      underWay.delete(sent(key));
      mine.current.delete(key);
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }

    const good =
      booked.length === 0
        ? null
        : `Assigned ${booked.length === 1 ? booked[0] : bas(booked.length)}${forceOverlap ? " (double-booked)" : ""}.`;
    const bad = [...refused].map(
      ([reason, names]) => `Couldn't assign ${listed(names)}${reason ? `: ${reason}` : "."}`,
    );
    if (unanswered.length > 0) {
      bad.push(
        `Something went wrong for ${listed(unanswered)}. Check who is on the shift, then try again.`,
      );
    }
    const failed = bad.length > 0;
    if (elsewhere.length > 0) {
      bad.push(`${listed(elsewhere)} ${elsewhere.length === 1 ? "is" : "are"} already being assigned.`);
    }
    if (overlapping.length > 0 && !onScreen.current) {
      bad.push(
        `${listed(overlapping.map((t) => t.name))} ${overlapping.length === 1 ? "was" : "were"} not assigned: already on another shift at that time.`,
      );
    }
    if (good || bad.length > 0) {
      showAlert(
        [good, ...bad].filter(Boolean).join(" "),
        bad.length === 0 ? "success" : good || !failed ? "warning" : "error",
      );
    }
    if (booked.length > 0 || unanswered.length > 0) setNews((n) => n + 1);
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

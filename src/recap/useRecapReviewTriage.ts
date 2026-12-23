import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { RecapReviewTriageQuery } from "@/api/queries/RecapReviewTriageQuery";
import type { RecapReviewTriageQuery as RecapReviewTriageQueryType } from "@api/queries/__generated__/RecapReviewTriageQuery.graphql";
import {
  parseRecapTriageLabel,
  type RecapTriageReason,
  type RecapTriageSummary,
} from "./recapTriage";

type FlagTarget = {
  id: string;
  kind: "legacy" | "custom";
};

/** The most recaps the server scores in one request. */
const MAX_BATCH = 50;
/** A scoring pass that takes longer than this is treated as failed so the
 *  toolbar never sits on "Scoring Clean…" forever. */
const SETTLE_TIMEOUT_MS = 20_000;

type TriageRows = RecapReviewTriageQueryType["response"]["recapReviewTriage"];

function readScores(rows: TriageRows): Map<string, RecapTriageSummary> {
  const scores = new Map<string, RecapTriageSummary>();
  for (const row of rows) {
    if (!row?.recapId) continue;
    const reasons: RecapTriageReason[] = [];
    for (const r of row.reasons ?? []) {
      if (!r?.code || !r.label || !r.source) continue;
      reasons.push({ code: r.code, label: r.label, source: r.source });
    }
    scores.set(String(row.recapId), {
      label: parseRecapTriageLabel(row.label),
      reasons,
      why: row.why ?? null,
      whySource: row.whySource ?? "",
    });
  }
  return scores;
}

/**
 * Staff-only batched Clean / Needs Eyes labels for the Needs-review page.
 * Pass the unfiltered review set (not the Clean/Needs Eyes-filtered list).
 * Every recap in it is asked about, 50 to a request. When the set grows only
 * the new ones are asked about, and the answers already here stay.
 * Quiet-fails to missing ids — callers must treat those as unresolved, never
 * as Clean. Never call with isClient — the resolver refuses brand users.
 */
export function useRecapReviewTriage(
  targets: readonly FlagTarget[],
  enabled: boolean,
): {
  byId: Map<string, RecapTriageSummary>;
  settled: boolean;
  /** A request errored or timed out; labels may be missing. */
  failed: boolean;
  /** Ask about every recap still without a score, and about `ids` again. */
  retry: (ids?: readonly string[]) => void;
} {
  const environment = useRelayEnvironment();
  const [byId, setById] = useState<Map<string, RecapTriageSummary>>(
    () => new Map(),
  );
  // False only while a request is in flight. A finished request,
  // including a quiet failure, is settled so the toolbar can drop
  // "Scoring Clean…".
  const [settled, setSettled] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const signature = useMemo(() => {
    if (!enabled) return "";
    return targets.map((t) => `${t.kind}:${t.id}`).join("|");
  }, [enabled, targets]);
  // Which request each recap was last asked about in. Only that request's
  // answer counts for it, so a late one never replaces a newer score.
  const askedRef = useRef(new Map<string, readonly string[]>());
  const openRef = useRef(new Set<readonly string[]>());
  // Targets ride in a ref so a new array with the same ids (every parent
  // re-render) does not re-run the effect.
  const targetsRef = useRef(targets);
  targetsRef.current = targets;

  useEffect(() => {
    const asked = askedRef.current;
    const open = openRef.current;
    if (!enabled) {
      asked.clear();
      open.clear();
      setById((prev) => (prev.size === 0 ? prev : new Map()));
      setSettled(true);
      setFailed(false);
      return;
    }

    const ask = async (batch: readonly string[], isCustom: boolean) => {
      let rows: TriageRows | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        rows = await Promise.race([
          fetchQuery<RecapReviewTriageQueryType>(environment, RecapReviewTriageQuery, {
            recapIds: [...batch],
            isCustom,
          })
            .toPromise()
            .then((data) => data?.recapReviewTriage ?? []),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), SETTLE_TIMEOUT_MS);
          }),
        ]);
      } catch {
        /* quiet fail — leave unresolved; never invent Clean */
      }
      clearTimeout(timer);
      if (!open.delete(batch)) return;
      const scores = readScores(rows ?? []);
      const current = batch.filter((id) => asked.get(id) === batch);
      // No answer leaves a recap without a score, to be asked about next time.
      for (const id of current) if (!scores.has(id)) asked.delete(id);
      setById((prev) => {
        const next = new Map(prev);
        for (const id of current) {
          const score = scores.get(id);
          if (score) next.set(id, score);
          else next.delete(id);
        }
        return next;
      });
      if (!rows) setFailed(true);
      setSettled(open.size === 0);
    };

    setFailed(false);
    const missing = targetsRef.current.filter((t) => !asked.has(t.id));
    for (const kind of ["legacy", "custom"] as const) {
      const ids = missing.filter((t) => t.kind === kind).map((t) => t.id);
      for (let i = 0; i < ids.length; i += MAX_BATCH) {
        const batch = ids.slice(i, i + MAX_BATCH);
        for (const id of batch) asked.set(id, batch);
        open.add(batch);
        void ask(batch, kind === "custom");
      }
    }
    setSettled(open.size === 0);
  }, [enabled, environment, signature, attempt]);

  const retry = useCallback((ids: readonly string[] = []) => {
    for (const id of ids) askedRef.current.delete(id);
    setAttempt((n) => n + 1);
  }, []);

  return { byId, settled, failed, retry };
}

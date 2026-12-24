import { useCallback, useEffect, useState } from "react";
import { fetchQuery, type GraphQLTaggedNode, type OperationType } from "relay-runtime";
import environment from "@/api/relay/environment";

/**
 * Asks the server, and again whenever `readAgain` changes. The last answer stays
 * while the next one is on its way, so nothing blinks and ticks are kept.
 *
 * Relay's own hook can show what it has on file and stay silent when the new
 * read fails. Here `failed` always says so, and nothing old passes for new.
 */
export function useAnswer<Q extends OperationType>(
  query: GraphQLTaggedNode,
  variables: Q["variables"] | null,
  readAgain = 0,
): { answer: Q["response"] | null; failed: boolean; tryAgain: () => void } {
  const asked = variables ? JSON.stringify(variables) : null;
  const [tries, setTries] = useState(0);
  const [got, setGot] = useState<{
    asked: string;
    answer: Q["response"] | null;
    failed: boolean;
  } | null>(null);
  useEffect(() => {
    if (!asked) return;
    const sub = fetchQuery<Q>(environment, query, JSON.parse(asked) as Q["variables"], {
      fetchPolicy: "network-only",
    }).subscribe({
      next: (answer: Q["response"]) => setGot({ asked, answer, failed: false }),
      error: () =>
        setGot((last) => ({
          asked,
          answer: last?.asked === asked ? last.answer : null,
          failed: true,
        })),
    });
    return () => sub.unsubscribe();
  }, [asked, query, readAgain, tries]);
  const tryAgain = useCallback(() => {
    setGot(null);
    setTries((n) => n + 1);
  }, []);
  const now = got?.asked === asked ? got : null;
  return { answer: now?.answer ?? null, failed: now?.failed ?? false, tryAgain };
}

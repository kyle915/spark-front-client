import { useCallback, useEffect, useState } from "react";
import { postGql } from "@/api/httpClient";
import { AMBASSADOR_SIGN_IN_ENABLED } from "@/shared/ambassadorAppTools";

/**
 * The uuids of people whose role is ambassador but who still sign in, such as
 * someone who is also a client of a brand. For staff pages: the server refuses
 * anyone else. Nobody is listed when it can't answer, which only hides their
 * sign-in buttons.
 */
export async function fetchAmbassadorsWhoSignIn(): Promise<ReadonlySet<string>> {
  try {
    const data = await postGql<{ ambassadorsWhoSignIn?: string[] | null }>(
      "query AmbassadorsWhoSignIn { ambassadorsWhoSignIn }",
    );
    return new Set(data?.ambassadorsWhoSignIn ?? []);
  } catch {
    return new Set();
  }
}

/** The same list, loaded with the page, and a way to load it again. */
export function useAmbassadorsWhoSignIn(): [ReadonlySet<string>, () => void] {
  const [uuids, setUuids] = useState<ReadonlySet<string>>(() => new Set());
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (AMBASSADOR_SIGN_IN_ENABLED) return; // Everyone is offered a sign-in.
    let live = true;
    void fetchAmbassadorsWhoSignIn().then((next) => {
      if (live) setUuids(next);
    });
    return () => {
      live = false;
    };
  }, [round]);
  return [uuids, useCallback(() => setRound((n) => n + 1), [])];
}

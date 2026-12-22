import { useEffect, useRef } from "react";

export const QUIET_REFRESH_MS = 120_000;
/** Coming back to a tab older than this refreshes at once. */
export const RETURN_REFRESH_MS = 60_000;

/** Runs `refresh` every two minutes while the page is visible, and on return to a stale tab. */
export function useQuietRefresh(enabled: boolean, refresh: () => void): void {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const run = () => {
      last = Date.now();
      refreshRef.current();
    };
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, QUIET_REFRESH_MS);
    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - last >= RETURN_REFRESH_MS
      ) {
        run();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled]);
}

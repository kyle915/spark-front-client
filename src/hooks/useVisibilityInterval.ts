import { useEffect, useRef } from "react";

/**
 * Interval hook that pauses background polling while the browser tab is hidden
 * (`document.visibilityState === "hidden"`) and immediately catches up once
 * the user returns to the tab if a tick was missed or `intervalMs` elapsed.
 */
export function useVisibilityInterval(
  callback: () => void,
  intervalMs: number,
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (typeof window === "undefined" || intervalMs <= 0) return;

    let lastFiredAt = Date.now();
    let missedTick = false;

    const fire = () => {
      missedTick = false;
      lastFiredAt = Date.now();
      callbackRef.current();
    };

    const id = window.setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        missedTick = true;
        return;
      }
      fire();
    }, intervalMs);

    const onVisibilityChange = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible" &&
        (missedTick || Date.now() - lastFiredAt >= intervalMs)
      ) {
        fire();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    return () => {
      window.clearInterval(id);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
  }, [intervalMs]);
}

export default useVisibilityInterval;

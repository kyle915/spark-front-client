import { useCallback, useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Screen Wake Lock hook for live sample-tallying on mobile check-in.
 * Automatically re-acquires when returning from the background while enabled,
 * releases cleanly on unmount, and degrades silently when unsupported.
 */
export function useWakeLock() {
  const supported =
    typeof navigator !== "undefined" &&
    Boolean((navigator as unknown as NavigatorWithWakeLock).wakeLock?.request);

  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const acquire = useCallback(async () => {
    if (!supported) return false;
    try {
      const nav = navigator as unknown as NavigatorWithWakeLock;
      const sentinel = await nav.wakeLock!.request("screen");
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener?.("release", () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setActive(false);
        }
      });
      return true;
    } catch {
      setActive(false);
      return false;
    }
  }, [supported]);

  const release = useCallback(async () => {
    const cur = sentinelRef.current;
    sentinelRef.current = null;
    setActive(false);
    if (cur && !cur.released) {
      try {
        await cur.release();
      } catch {
        /* already released */
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      void release();
      return;
    }
    void acquire();

    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void acquire();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
      void release();
    };
  }, [enabled, acquire, release]);

  return {
    supported,
    enabled,
    active,
    enable: () => setEnabled(true),
    disable: () => setEnabled(false),
    toggle: () => setEnabled((v) => !v),
  };
}

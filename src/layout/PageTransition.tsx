import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { canStartViewTransition } from "./routeViewTransition";

/**
 * 140ms subtle CSS opacity settle fallback for browsers without native
 * `document.startViewTransition` (and sub-route switches within a hub).
 * Uses pure CSS rather than `framer-motion` so `Layout.js` stays 116 kB lighter
 * and never mounts duplicate exit DOM trees during route switches.
 */
export const PageTransition = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const nativeVtSupported = canStartViewTransition();
  const reduceMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (nativeVtSupported || reduceMotion) {
    return <>{children}</>;
  }

  return (
    <div key={location.pathname} className="spark-page-fade-fallback">
      {children}
    </div>
  );
};

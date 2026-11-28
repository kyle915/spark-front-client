import { useEffect, useMemo, useState } from "react";
import { resolveLoadingPhrases } from "./loadingCopy";

export interface SparkWorkingIndicatorProps {
  /** Contextual aria/panel label used to pick domain-appropriate copy. */
  label?: string | null;
  /** Also inspect `window.location.pathname` when rendered as a route fallback. */
  usePathname?: boolean;
  /** Delay before revealing text so cached/fast loads (<280ms) never flash. */
  delayMs?: number;
  /** Interval between progressive status phrases on longer queries. */
  stepIntervalMs?: number;
  /** Compact inline treatment for narrow strips and nested cards. */
  compact?: boolean;
}

/**
 * Hardware-accelerated 4-bar telemetry pulse + progressive status copy
 * ("One second — crunching the numbers…") for Suspense & analytics skeletons.
 */
export function SparkWorkingIndicator({
  label,
  usePathname = false,
  delayMs = 280,
  stepIntervalMs = 2200,
  compact = false,
}: SparkWorkingIndicatorProps) {
  const pathname =
    usePathname && typeof window !== "undefined"
      ? window.location.pathname
      : null;

  const phrases = useMemo(
    () => resolveLoadingPhrases(label, pathname),
    [label, pathname],
  );

  const [visible, setVisible] = useState(() => delayMs <= 0);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (delayMs <= 0) {
      setVisible(true);
      return;
    }
    const showTimer = globalThis.setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => globalThis.clearTimeout(showTimer);
  }, [delayMs]);

  useEffect(() => {
    if (!visible) return;
    const interval = globalThis.setInterval(() => {
      setStep((prev) => (prev + 1) % phrases.length);
    }, stepIntervalMs);
    return () => globalThis.clearInterval(interval);
  }, [visible, phrases.length, stepIntervalMs]);

  if (!visible) {
    return <span className="sr-only">{phrases[0]}</span>;
  }

  const activePhrase = phrases[step] ?? phrases[0];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`spark-working-pill ${compact ? "is-compact" : ""}`}
    >
      <svg
        width={compact ? 14 : 16}
        height={compact ? 12 : 14}
        viewBox="0 0 16 14"
        fill="none"
        aria-hidden="true"
        className="spark-working-bars shrink-0"
      >
        <rect
          x="1"
          y="3"
          width="2.4"
          height="10"
          rx="1.2"
          className="spark-working-bar spark-working-bar-1"
        />
        <rect
          x="5.2"
          y="1"
          width="2.4"
          height="12"
          rx="1.2"
          className="spark-working-bar spark-working-bar-2"
        />
        <rect
          x="9.4"
          y="4"
          width="2.4"
          height="9"
          rx="1.2"
          className="spark-working-bar spark-working-bar-3"
        />
        <rect
          x="13.6"
          y="2"
          width="2.4"
          height="11"
          rx="1.2"
          className="spark-working-bar spark-working-bar-4"
        />
      </svg>
      <span key={step} className="spark-working-copy">
        {activePhrase}
      </span>
    </div>
  );
}

export default SparkWorkingIndicator;

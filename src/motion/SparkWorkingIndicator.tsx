import { useEffect, useState } from "react";
import {
  resolveLoadingLabel,
  SLOW_LOAD_DELAY_MS,
  STILL_LOADING_LABEL,
} from "./loadingCopy";

export interface SparkWorkingIndicatorProps {
  /** Contextual label announced to screen readers (defaults to "Loading"). */
  label?: string | null;
  /** Kept optional for caller compatibility; loading uses calm uniform copy. */
  usePathname?: boolean;
  /** Delay before revealing the quiet "Still loading" text (defaults to 5000ms). */
  delayMs?: number;
  /** Kept optional for caller compatibility. */
  stepIntervalMs?: number;
  /** Compact spacing for narrow strips and nested cards. */
  compact?: boolean;
  /** Plain-language error reason to show in place of the loading indicator. */
  error?: string | null;
  /** Optional retry callback rendered alongside `error`. */
  onRetry?: () => void;
}

/**
 * Quiet loading status companion for skeletons.
 *
 * Renders an `sr-only` polite live announcement immediately, reveals a quiet
 * 12px "Still loading" label only after `delayMs` (5 seconds by default), and
 * renders a plain error reason + Retry button when `error` is set.
 */
export function SparkWorkingIndicator({
  label,
  delayMs = SLOW_LOAD_DELAY_MS,
  compact = false,
  error,
  onRetry,
}: SparkWorkingIndicatorProps) {
  const accessibleLabel = resolveLoadingLabel(label);
  const errorMessage = (error ?? "").trim();
  const [slow, setSlow] = useState(() => !errorMessage && delayMs <= 0);

  useEffect(() => {
    if (errorMessage) {
      setSlow(false);
      return;
    }
    if (delayMs <= 0) {
      setSlow(true);
      return;
    }
    setSlow(false);
    const timer = globalThis.setTimeout(() => {
      setSlow(true);
    }, delayMs);
    return () => globalThis.clearTimeout(timer);
  }, [delayMs, errorMessage]);

  if (errorMessage) {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-center gap-2 text-xs ${compact ? "py-1" : "py-2"}`}
        style={{ color: "var(--spark-text-secondary)" }}
      >
        <span>{errorMessage}</span>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  }

  if (!slow) {
    return (
      <span role="status" aria-live="polite" className="sr-only">
        {accessibleLabel}
      </span>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center justify-center"
    >
      <span className="sr-only">{accessibleLabel}. </span>
      <span
        className="text-xs font-medium"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {STILL_LOADING_LABEL}
      </span>
    </div>
  );
}

export default SparkWorkingIndicator;

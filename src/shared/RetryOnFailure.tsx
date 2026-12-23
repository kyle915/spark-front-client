import React, { useCallback, useLayoutEffect, useState, type ReactNode } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useFoldNumber } from "./foldOnPhone";

interface DidNotLoadProps {
  what: string;
  onRetry: () => void;
  /** Told true while this is on the page, and false when it goes. */
  onFailed?: (failed: boolean) => void;
  className?: string;
}

/** Stands in for figures that could not be read, so a miss never looks like a zero. */
export const DidNotLoad: React.FC<DidNotLoadProps> = ({ what, onRetry, onFailed, className = "" }) => {
  useLayoutEffect(() => {
    onFailed?.(true);
    return () => onFailed?.(false);
  }, [onFailed]);
  return (
    <div role="status" className={`text-sm text-spark-secondary ${className}`.trim()}>
      {what} did not load.{" "}
      <button
        type="button"
        onClick={onRetry}
        className="p-0 bg-transparent border-0 text-sm font-medium underline underline-offset-2 cursor-pointer text-spark-text print:hidden"
      >
        Try again
      </button>
    </div>
  );
};

/** The same for a whole section, which on a phone may be folded to its title. */
export const SectionDidNotLoad: React.FC<DidNotLoadProps> = (props) => {
  useFoldNumber("Did not load");
  return <DidNotLoad {...props} />;
};

// The next try for each section that has failed. Kept outside the section, so one
// drawn again after a failure asks the server instead of repeating that failure.
const nextTry = new Map<string, number>();
const firstTry = (key: string) => ({ key, count: nextTry.get(key) ?? 0 });

/**
 * Keeps one section's failed request to that section, and lets the reader ask
 * again. Relay remembers a failure, so the section must put `attempt` in its
 * `fetchKey` for "Try again" to reach the server. `waiting` says a second try
 * is under way, for a section that shows nothing while it first loads.
 */
export const RetryOnFailure: React.FC<{
  what: string;
  /** New dates or another brand start over without a click. */
  resetKey?: string;
  onFailed?: (failed: boolean) => void;
  className?: string;
  children: (attempt: number, waiting: ReactNode) => ReactNode;
}> = ({ what, resetKey = "", onFailed, className = "", children }) => {
  const key = `${what}|${resetKey}`;
  const [kept, setTries] = useState(() => firstTry(key));
  let tries = kept;
  if (tries.key !== key) {
    tries = firstTry(key);
    setTries(tries);
  }
  const attempt = tries.count;
  const tellFailed = useCallback(
    (failed: boolean) => {
      if (failed) nextTry.set(key, attempt + 1);
      onFailed?.(failed);
    },
    [key, attempt, onFailed],
  );
  return (
    <ErrorBoundary
      resetKey={`${key}|${attempt}`}
      fallback={
        <SectionDidNotLoad
          what={what}
          onFailed={tellFailed}
          className={className}
          onRetry={() => setTries({ key, count: attempt + 1 })}
        />
      }
    >
      {children(
        attempt,
        attempt > 0 ? (
          <p role="status" className={`text-sm m-0 text-spark-secondary ${className}`.trim()}>
            Loading {what.charAt(0).toLowerCase() + what.slice(1)}…
          </p>
        ) : null,
      )}
    </ErrorBoundary>
  );
};

export default RetryOnFailure;

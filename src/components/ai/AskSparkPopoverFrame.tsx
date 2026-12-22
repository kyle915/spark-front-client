import React, { memo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { SparkEmblem } from "./SparkEmblem";

export { SparkEmblem };

/**
 * Animated three-dot thinking indicator (replaces generic spinners).
 */
export const SparkThinkingDots: React.FC<{ label: string }> = memo(
  function SparkThinkingDots({ label }) {
    return (
      <div
        className="inline-flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-xs font-medium"
        style={{
          background: "var(--spark-surface-2)",
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
        }}
        role="status"
        aria-live="polite"
      >
        <span className="inline-flex items-center gap-1" aria-hidden="true">
          {[0, 1, 2].map((idx) => (
            <span
              key={idx}
              className="spark-thinking-dot block h-1.5 w-1.5 rounded-full"
              style={{
                background: "var(--spark-text-meta)",
                animationDelay: `${idx * 160}ms`,
              }}
            />
          ))}
        </span>
        <span>{label}</span>
      </div>
    );
  },
);

export interface AskSparkSizeToggle {
  expanded: boolean;
  label: string;
  toggle: () => void;
}

interface AskSparkPopoverFrameProps {
  open?: boolean;
  title?: string;
  /** The one header control besides close. */
  menu?: (size: AskSparkSizeToggle) => ReactNode;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Floating bottom-right studio pop-up shell for Ask Spark (Client & Admin).
 * Non-blocking on desktop so users can keep reading dashboards, reports, or
 * maps while chatting; shows a subtle scrim and top drag-handle cue on mobile.
 */
export default function AskSparkPopoverFrame({
  open = true,
  title = "Ask Spark",
  menu,
  onClose,
  children,
}: AskSparkPopoverFrameProps) {
  const [expanded, setExpanded] = useState(false);

  useEscapeClose(open, onClose, { priority: LAYER_PRIORITY.SHEET });

  const widthClass = expanded
    ? "md:w-[560px] md:h-[min(760px,calc(100dvh-4.25rem))]"
    : "md:w-[400px] md:h-[min(520px,calc(100dvh-5.5rem))]";

  return (
    <>
      {open ? (
        <div
          data-testid="ask-spark-mobile-scrim"
          aria-hidden="true"
          onClick={onClose}
          className="sm:hidden fixed inset-0 z-30 print:hidden"
          style={{
            background: "rgba(10, 11, 13, 0.42)",
            backdropFilter: "blur(2px)",
            WebkitBackdropFilter: "blur(2px)",
          }}
        />
      ) : null}

      <section
        role="dialog"
        aria-label={title}
        aria-modal="false"
        aria-hidden={!open || undefined}
        data-ask-spark-open={open ? "true" : "false"}
        style={{
          transformOrigin: "bottom right",
          background: "var(--spark-surface)",
          color: "var(--spark-text)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-2)",
        }}
        className={`${open ? "spark-ask-popover-enter flex" : "hidden"} fixed z-40 print:hidden left-3 right-3 bottom-[70px] h-[min(66dvh,520px)] md:left-auto md:right-6 md:bottom-6 ${widthClass} max-w-[calc(100vw-1.5rem)] md:max-w-[calc(100vw-2.5rem)] rounded-xl overflow-hidden flex-col`}
      >
        {/* Mobile drag-handle cue */}
        <div
          data-testid="ask-spark-mobile-handle"
          className="sm:hidden shrink-0 flex justify-center pt-2 pb-0.5"
          aria-hidden="true"
        >
          <span
            className="block h-1 w-9 rounded-full"
            style={{ background: "rgba(var(--spark-ink-rgb), 0.2)" }}
          />
        </div>

        {/* Header strip */}
        <header
          className="shrink-0 px-3.5 py-2"
          style={{
            borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px]"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                <SparkEmblem size={13} />
              </span>
              <h2
                className="text-sm font-semibold tracking-tight truncate"
                style={{ color: "var(--spark-text)" }}
              >
                {title}
              </h2>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {menu?.({
                expanded,
                label: expanded ? "Compact size" : "Expand pop-up",
                toggle: () => setExpanded((prev) => !prev),
              })}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg transition hover:opacity-80 active:scale-95 cursor-pointer"
                style={{
                  background: "rgba(var(--spark-ink-rgb),0.05)",
                  color: "var(--spark-text-secondary)",
                  border: "none",
                }}
                title="Minimize Ask Spark (Esc)"
                aria-label="Close Ask Spark"
              >
                <X size={14} strokeWidth={2} />
              </button>
            </div>
          </div>
        </header>

        {/* Body + Sticky Composer supplied by children */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
      </section>
    </>
  );
}

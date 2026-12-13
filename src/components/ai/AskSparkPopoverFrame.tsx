import React, { memo, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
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
        className="inline-flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-medium"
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

interface AskSparkPopoverFrameProps {
  open?: boolean;
  title?: string;
  contextLabel?: string;
  roleBadge?: string | null;
  subtitle?: string;
  headerExtra?: ReactNode;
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
  contextLabel,
  roleBadge,
  subtitle,
  headerExtra,
  onClose,
  children,
}: AskSparkPopoverFrameProps) {
  const [expanded, setExpanded] = useState(false);

  useEscapeClose(open, onClose, { priority: LAYER_PRIORITY.SHEET });

  const widthClass = expanded
    ? "md:w-[560px] md:h-[min(760px,calc(100dvh-4.25rem))]"
    : "md:w-[424px] md:h-[min(600px,calc(100dvh-5.5rem))]";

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
        className={`${open ? "spark-ask-popover-enter flex" : "hidden"} fixed z-40 print:hidden left-3 right-3 bottom-[70px] h-[min(74dvh,580px)] md:left-auto md:right-6 md:bottom-6 ${widthClass} max-w-[calc(100vw-1.5rem)] md:max-w-[calc(100vw-2.5rem)] rounded-2xl overflow-hidden flex-col`}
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
          className="shrink-0 px-3.5 py-2.5"
          style={{
            background:
              "linear-gradient(180deg, rgba(var(--spark-ink-rgb),0.035) 0%, transparent 100%)",
            borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <span
                className="inline-flex h-7 w-7 mt-0.5 shrink-0 items-center justify-center rounded-lg"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.16)",
                }}
              >
                <SparkEmblem size={14} />
              </span>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2
                    className="text-[14.5px] font-semibold tracking-tight truncate"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {title}
                  </h2>
                  {contextLabel ? (
                    <span
                      className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10.5px] font-medium truncate max-w-[130px]"
                      style={{
                        background: "var(--spark-surface-2)",
                        color: "var(--spark-text-secondary)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {contextLabel}
                    </span>
                  ) : null}
                  {roleBadge ? (
                    <span
                      className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider shrink-0"
                      style={{
                        background: "rgba(var(--spark-ink-rgb),0.08)",
                        color: "var(--spark-text)",
                      }}
                    >
                      {roleBadge}
                    </span>
                  ) : null}
                </div>
                {subtitle ? (
                  <p
                    title={subtitle}
                    className="text-xs leading-snug line-clamp-2 mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {subtitle}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-lg transition hover:opacity-80 active:scale-95 cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-meta)",
                  border: "1px solid transparent",
                }}
                title={expanded ? "Compact size" : "Expand pop-up"}
                aria-label={expanded ? "Compact Ask Spark pop-up" : "Expand Ask Spark pop-up"}
              >
                {expanded ? (
                  <Minimize2 size={14} strokeWidth={1.85} />
                ) : (
                  <Maximize2 size={14} strokeWidth={1.85} />
                )}
              </button>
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

          {headerExtra ? <div className="mt-2">{headerExtra}</div> : null}
        </header>

        {/* Body + Sticky Composer supplied by children */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
      </section>
    </>
  );
}

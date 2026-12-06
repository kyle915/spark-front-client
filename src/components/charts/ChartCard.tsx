import { cn } from "@/lib/utils";
import { useEffect, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BarChart3, Maximize2, X } from "lucide-react";

interface ChartCardProps {
  title: string;
  icon?: ComponentType<{ className?: string; style?: CSSProperties }>;
  iconColor?: string;
  children: ReactNode;
  className?: string;
  fixedHeight?: boolean;
  empty?: boolean;
  emptyMessage?: string;
  /** Optional dense subtitle under the title (Tremor chart-card pattern). */
  subtitle?: string;
  /** Optional scrubbable KPI readout rendered under the header. */
  headline?: ReactNode;
  /** Optional leave handler on the plot body container. */
  onPlotMouseLeave?: () => void;
  /** Optional header action rendered opposite the title. */
  headerAction?: ReactNode;
  /** Allow opening this card's plot in a spacious centered modal dialog. */
  expandable?: boolean;
  defaultExpanded?: boolean;
}

/**
 * Shared chart shell — spark-card chrome + Tremor-style empty hatch +
 * optional fullscreen expand modal for dense plots.
 * Keep Chart.js inside; this only frames the chart.
 */
export default function ChartCard({
  title,
  icon: Icon,
  iconColor = "text-[var(--spark-lime)]",
  children,
  className,
  fixedHeight = false,
  empty = false,
  emptyMessage = "No data for this range yet.",
  subtitle,
  headline,
  onPlotMouseLeave,
  headerAction,
  expandable = false,
  defaultExpanded = false,
}: ChartCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const canExpand = expandable && !empty;

  useEffect(() => {
    if (!expanded || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [expanded]);

  const heightCls = fixedHeight
    ? "h-[220px] sm:h-[280px] md:h-[340px] lg:h-[400px]"
    : "min-h-[180px]";

  const modalNode =
    expanded && !empty ? (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={() => setExpanded(false)}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
        style={{
          background: "rgba(0, 0, 0, 0.62)",
          backdropFilter: "blur(2px)",
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl p-5 sm:p-6 overflow-hidden"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-3)",
          }}
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                {Icon ? (
                  <Icon className={cn(iconColor, "w-5 h-5 shrink-0")} />
                ) : null}
                <h2 className="spark-title text-lg font-semibold">{title}</h2>
              </div>
              {subtitle ? (
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {subtitle}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0 print:hidden">
              {headerAction}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label={`Close ${title} expanded view`}
                className="px-2 py-1 rounded-md text-xs font-medium transition inline-flex items-center gap-1 cursor-pointer"
                style={{
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                  background: "transparent",
                }}
              >
                <X size={13} strokeWidth={1.75} aria-hidden />
                <span>Close</span>
              </button>
            </div>
          </div>
          {headline ? <div className="mb-3">{headline}</div> : null}
          <div
            className="w-full overflow-y-auto"
            style={{ maxHeight: "65vh" }}
            onMouseLeave={onPlotMouseLeave}
          >
            {children}
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div
      className={cn("spark-card p-5 w-full", className)}
      style={{ borderRadius: 20 }}
    >
      <div
        className={cn(
          "flex items-start justify-between gap-3",
          headline ? "mb-2.5" : "mb-4",
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            {Icon ? (
              <Icon className={cn(iconColor, "w-5 h-5 shrink-0")} />
            ) : null}
            <h2 className="spark-title text-lg font-semibold">
              {title}
            </h2>
          </div>
          {subtitle ? (
            <p
              className="text-xs mt-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {subtitle}
            </p>
          ) : null}
        </div>
        {headerAction || canExpand ? (
          <div className="flex items-center gap-2 shrink-0 print:hidden">
            {headerAction}
            {canExpand ? (
              <button
                type="button"
                onClick={() => setExpanded(true)}
                aria-label={`Expand ${title}`}
                title={`Expand ${title}`}
                className="px-2 py-1 rounded-md text-xs font-medium transition inline-flex items-center gap-1 cursor-pointer"
                style={{
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                  background: "transparent",
                }}
              >
                <Maximize2 size={12} strokeWidth={1.75} aria-hidden />
                <span>Expand</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {headline ? <div className="mb-3">{headline}</div> : null}

      {empty ? (
        <div className={cn("spark-chart-empty", heightCls)}>
          <div className="flex flex-col items-center gap-2 max-w-[220px]">
            <BarChart3
              className="w-5 h-5 opacity-50"
              style={{ color: "var(--spark-lime)" }}
              aria-hidden
            />
            <span>{emptyMessage}</span>
          </div>
        </div>
      ) : expanded ? (
        <div
          className={cn("w-full rounded-lg", heightCls)}
          style={{ background: "rgba(var(--spark-ink-rgb), 0.025)" }}
          aria-hidden
        />
      ) : (
        <div
          className={cn(
            "w-full",
            fixedHeight && `${heightCls} overflow-y-auto pr-1`,
          )}
          onMouseLeave={onPlotMouseLeave}
        >
          {children}
        </div>
      )}

      {modalNode
        ? typeof document !== "undefined"
          ? createPortal(modalNode, document.body)
          : modalNode
        : null}
    </div>
  );
}

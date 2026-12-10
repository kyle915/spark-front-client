import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { MessageSquare, TrendingUp, Package, ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";
import type { AIInsightItem } from "./types";

interface Props {
  insight: AIInsightItem;
  compact?: boolean;
}

const PRIORITY_STYLE: Record<
  AIInsightItem["priority"],
  { pill: React.CSSProperties; label: string }
> = {
  High: {
    pill: {
      background: "rgba(239, 90, 42, 0.1)",
      color: "var(--spark-flag-ink, #a8340f)",
      border: "1px solid rgba(239, 90, 42, 0.28)",
    },
    label: "High priority",
  },
  Medium: {
    pill: {
      background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
      color: "var(--spark-text)",
      border: "1px solid var(--spark-border)",
    },
    label: "Medium priority",
  },
  Low: {
    pill: {
      background: "transparent",
      color: "var(--spark-text-meta)",
      border: "1px solid var(--spark-hairline, var(--spark-border))",
    },
    label: "Standard",
  },
};

export function AiInsightCard({ insight, compact = false }: Props) {
  const [expanded, setExpanded] = useState(false);

  const Icon: LucideIcon =
    { MessageSquare, TrendingUp, Package }[insight.iconLucide] ?? MessageSquare;

  const priorityMeta = PRIORITY_STYLE[insight.priority] ?? PRIORITY_STYLE.Low;

  return (
    <article
      className={cn(
        "spark-card flex flex-col justify-between gap-3 transition-colors",
        compact ? "p-4" : "p-5",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
            style={{
              background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
              border: "1px solid var(--spark-hairline, var(--spark-border))",
              color: "var(--spark-text-secondary)",
            }}
            aria-hidden="true"
          >
            <Icon size={15} strokeWidth={1.8} />
          </span>
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap"
            style={priorityMeta.pill}
          >
            {priorityMeta.label}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse insight details" : "Expand insight details"}
          className="spark-btn-ghost !p-1 rounded-lg cursor-pointer"
        >
          <ChevronDown
            size={16}
            className={cn(
              "transition-transform duration-200",
              expanded && "rotate-180",
            )}
          />
        </button>
      </div>

      <div className="space-y-1.5">
        <h4
          className="display font-semibold text-sm sm:text-[15px] m-0 leading-snug"
          style={{ color: "var(--spark-text)" }}
        >
          {insight.title}
        </h4>
        <div
          className={cn(
            "text-xs sm:text-sm leading-relaxed",
            !expanded && "line-clamp-3",
          )}
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {insight.description}
        </div>
      </div>
    </article>
  );
}

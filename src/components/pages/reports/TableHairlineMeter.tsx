import React from "react";
import { cn } from "@/lib/utils";

export interface TableHairlineMeterProps {
  pct: number;
  name: string;
  tone?: "default" | "ok" | "warn";
  align?: "right" | "left";
  className?: string;
}

const TONE_COLORS: Record<NonNullable<TableHairlineMeterProps["tone"]>, string> = {
  default: "rgba(var(--spark-ink-rgb), 0.42)",
  ok: "var(--spark-ok-ink, #2b4c08)",
  warn: "var(--spark-orange, #ef5a2a)",
};

export const TableHairlineMeter: React.FC<TableHairlineMeterProps> = ({
  pct,
  name,
  tone = "default",
  align = "right",
  className,
}) => {
  const safePct = Number.isFinite(pct) ? pct : 0;
  const clamped = Math.max(0, Math.min(1, safePct / 100));
  const toneColor = TONE_COLORS[tone];

  return (
    <div
      aria-hidden="true"
      className={cn(
        "h-[2px] w-full rounded-full mt-1 overflow-hidden bg-[rgba(var(--spark-ink-rgb),0.08)]",
        className,
      )}
    >
      {safePct > 0 ? (
        <div
          data-magnitude-bar={name}
          className={cn(
            "h-full w-full rounded-full transition-transform duration-200",
            align === "right" ? "origin-right" : "origin-left",
          )}
          style={{
            transform: `scaleX(${clamped})`,
            background: toneColor,
          }}
        />
      ) : null}
    </div>
  );
};

export default TableHairlineMeter;

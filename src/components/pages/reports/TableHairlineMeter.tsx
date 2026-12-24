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
  default: "var(--spark-text)",
  ok: "var(--spark-ok-ink, #17683e)",
  warn: "var(--spark-orange, #ab3a0c)",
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
        "spark-bar w-full mt-1",
        className,
      )}
    >
      {safePct > 0 ? (
        <div
          data-magnitude-bar={name}
          className={cn(
            "h-full w-full transition-transform duration-200",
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

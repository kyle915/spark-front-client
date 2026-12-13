import { cn } from "../../lib/utils";
import type { ReactNode } from "react";

interface BadgeProps {
  children: ReactNode;
  variant?: "success" | "error" | "warning" | "neutral" | "outline";
  className?: string;
}

export default function Badge({
  children,
  variant = "neutral",
  className = "",
}: BadgeProps) {
  const baseStyles =
    "px-3 py-1 text-xs font-semibold rounded-full border inline-flex items-center justify-center";

  const variants = {
    success:
      "bg-[var(--spark-ok-bg)] text-[var(--spark-ok-ink)] border-[var(--spark-ok-border)]",
    error:
      "bg-[rgba(239,90,42,0.14)] text-[var(--spark-flag-ink,#ef5a2a)] border-[rgba(239,90,42,0.32)]",
    warning:
      "bg-[rgba(239,90,42,0.12)] text-[var(--spark-warn-ink,#b45309)] border-[rgba(239,90,42,0.28)]",
    neutral: "bg-spark-surface-2 text-spark-secondary border-spark-border",
    outline: "bg-transparent text-spark-text border-spark-border",
  };

  return (
    <span className={cn(baseStyles, variants[variant], className)}>
      {children}
    </span>
  );
}

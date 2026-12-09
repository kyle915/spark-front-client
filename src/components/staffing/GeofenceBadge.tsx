import type { CSSProperties } from "react";
import { classifyGeofenceMismatch } from "./geofenceHelpers";

export type GeofenceBadgeProps = {
  miles: number | null | undefined;
  title?: string;
  compact?: boolean;
};

/**
 * High-contrast, theme-aware out-of-range GPS badge for ops boards, payroll
 * timesheets, and recap quick peek.
 *
 * Uses `--spark-danger-*` tokens at `>= 2 mi` and `--spark-warn-*` tokens below
 * `2 mi`, staying legible in both Light and Dark Mode.
 */
export const GeofenceBadge: React.FC<GeofenceBadgeProps> = ({
  miles,
  title,
  compact = false,
}) => {
  const info = classifyGeofenceMismatch(miles);
  if (!info.show) return null;

  const isDanger = info.severity === "danger";
  const style: CSSProperties = {
    color: isDanger
      ? "var(--spark-danger-ink)"
      : "var(--spark-warn-badge-ink)",
    background: isDanger ? "var(--spark-danger-bg)" : "var(--spark-warn-bg)",
    border: `1px solid ${
      isDanger ? "var(--spark-danger-border)" : "var(--spark-warn-border)"
    }`,
    borderRadius: 999,
    padding: compact ? "1px 6px" : "2px 8px",
    letterSpacing: "0.04em",
    lineHeight: 1.35,
  };

  return (
    <span
      className="mono text-[10px] font-semibold tab-num whitespace-nowrap inline-flex items-center shrink-0"
      style={style}
      title={
        title ??
        `Clock-in GPS recorded ${info.miles?.toFixed(1)} miles from the scheduled venue.`
      }
      data-geofence-severity={info.severity}
    >
      {info.label}
    </span>
  );
};

export default GeofenceBadge;

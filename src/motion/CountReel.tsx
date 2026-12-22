import type { CSSProperties } from "react";

/** A KPI count: the number with separators, in tabular figures. */
export function CountReel({
  value,
  className,
  style,
}: {
  value: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`spark-ops-reel ${className ?? ""}`.trim()} style={style}>
      {value.toLocaleString("en-US")}
    </span>
  );
}

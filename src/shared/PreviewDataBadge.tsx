import React from "react";

interface PreviewDataBadgeProps {
  label?: string;
  title?: string;
  className?: string;
}

/**
 * Quiet badge marking records seeded by Spark's outbound-suppressed preview
 * launcher so clients and reviewers can distinguish sample rows from live data.
 */
const PreviewDataBadge: React.FC<PreviewDataBadgeProps> = ({
  label = "Preview data",
  title = "Sample review record created with outbound alerts suppressed.",
  className = "",
}) => (
  <span
    title={title}
    data-testid="preview-data-badge"
    className={`inline-flex items-center rounded-md border border-spark-border bg-spark-surface-2 px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.08em] text-spark-meta whitespace-nowrap ${className}`.trim()}
  >
    {label}
  </span>
);

export default PreviewDataBadge;

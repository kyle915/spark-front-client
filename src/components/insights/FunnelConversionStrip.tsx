import React from "react";
import { ArrowRight } from "lucide-react";
import { computeFunnelSteps } from "./pacingAndFunnelMath";

export interface FunnelConversionStripProps {
  engaged?: number | null;
  sampled?: number | null;
  sold?: number | null;
  explicitConvPct?: number | null;
  rangeLabel?: string;
  compact?: boolean;
  /** When true and engaged <= sampled (no dry engagements), collapse to Sampled → Sold. */
  collapseEqualEngaged?: boolean;
  className?: string;
}

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Step-to-step shopper conversion funnel (`Engaged → Sampled → Sold`) with
 * inline conversion rate pills so funnel drop-off reads without mental math.
 */
export const FunnelConversionStrip: React.FC<FunnelConversionStripProps> = ({
  engaged,
  sampled,
  sold,
  explicitConvPct,
  rangeLabel,
  compact = false,
  collapseEqualEngaged = false,
  className = "",
}) => {
  const funnel = computeFunnelSteps({
    engaged,
    sampled,
    sold,
    explicitConvPct,
  });

  if (!funnel.hasData) return null;

  const [stepEngaged, stepSampled, stepSold] = funnel.steps;
  const collapseToTwoSteps =
    collapseEqualEngaged && (engaged ?? 0) <= (sampled ?? 0);

  const renderBadge = (label: string | null, ariaDesc: string) => (
    <div
      className="flex items-center justify-center shrink-0"
      aria-label={ariaDesc}
    >
      <span
        data-funnel-badge="true"
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tab-num whitespace-nowrap"
        style={{
          background: label ? "var(--spark-ok-bg)" : "var(--spark-surface-2)",
          color: label ? "var(--spark-ok-ink)" : "var(--spark-text-meta)",
          border: `1px solid ${
            label
              ? "var(--spark-ok-border, var(--spark-border))"
              : "var(--spark-border)"
          }`,
        }}
      >
        <ArrowRight size={11} strokeWidth={2.2} aria-hidden="true" />
        <span>{label ?? "—"}</span>
      </span>
    </div>
  );

  const renderStep = (step: typeof stepEngaged, accentFill: string) => (
    <div
      key={step.key}
      className="flex-1 min-w-[100px] rounded-[10px] px-3 py-2.5"
      style={{
        background: "var(--spark-surface-2)",
        border: "1px solid var(--spark-hairline, var(--spark-border))",
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span
          className="text-xs font-medium"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {step.label}
        </span>
        {step.note && !compact ? (
          <span
            className="text-[10.5px] truncate"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {step.note}
          </span>
        ) : null}
      </div>
      <p
        className="display tab-num text-lg sm:text-xl font-semibold m-0 mt-1 leading-none"
        style={{ color: "var(--spark-text)", letterSpacing: "-0.025em" }}
      >
        {fmt(step.count)}
      </p>
      <div
        className="mt-2 h-1.5 w-full rounded-full overflow-hidden"
        style={{ background: "rgba(var(--spark-ink-rgb), 0.07)" }}
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{
            width: `${step.barPct}%`,
            background: accentFill,
          }}
        />
      </div>
    </div>
  );

  return (
    <div
      data-funnel-conversion-strip="true"
      className={`space-y-2 ${className}`.trim()}
      aria-label="Shopper conversion funnel"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p
          className="text-xs font-semibold m-0"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {collapseToTwoSteps
            ? "Sample-to-sale conversion · Sampled → Sold"
            : "Shopper funnel · Engaged → Sampled → Sold"}
        </p>
        {rangeLabel ? (
          <span
            className="text-[11px] tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {rangeLabel}
          </span>
        ) : null}
      </div>

      {collapseToTwoSteps ? (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {renderStep(
            { ...stepSampled, label: "Consumers sampled", barPct: 100 },
            "rgba(var(--spark-ink-rgb), 0.65)",
          )}
          {renderBadge(
            funnel.sampledToSoldBadge
              ? `${funnel.sampledToSoldBadge} converted`
              : null,
            `Sampled to sold conversion rate: ${funnel.sampledToSoldBadge ?? "unavailable"}`,
          )}
          {renderStep(
            { ...stepSold, label: "Units sold" },
            "var(--spark-ok-ink)",
          )}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {renderStep(stepEngaged, "rgba(var(--spark-ink-rgb), 0.35)")}
          {renderBadge(
            funnel.engagedToSampledBadge,
            `Engaged to sampled rate: ${funnel.engagedToSampledBadge ?? "unavailable"}`,
          )}
          {renderStep(stepSampled, "rgba(var(--spark-ink-rgb), 0.65)")}
          {renderBadge(
            funnel.sampledToSoldBadge,
            `Sampled to sold conversion rate: ${funnel.sampledToSoldBadge ?? "unavailable"}`,
          )}
          {renderStep(stepSold, "var(--spark-ok-ink)")}
        </div>
      )}
    </div>
  );
};

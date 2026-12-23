import React from "react";
import { ArrowRight } from "lucide-react";
import { conversionSteps } from "./pacingAndFunnelMath";

export interface FunnelConversionStripProps {
  /** People or samples counted for conversion. */
  counted?: number | null;
  sold?: number | null;
  /** The rate the server worked out from those two counts. */
  pct?: number | null;
  /** Consumers sampled at every demo, said in words because it is a different total. */
  sampled?: number | null;
  rangeLabel?: string;
}

const fmt = (n: number) => n.toLocaleString("en-US");

/** The two counts the conversion rate is made from, and the rate between them. */
export const FunnelConversionStrip: React.FC<FunnelConversionStripProps> = ({
  counted,
  sold,
  pct,
  sampled,
  rangeLabel,
}) => {
  const steps = conversionSteps({ counted, sold, pct });
  if (!steps) return null;

  const step = (label: string, value: number) => (
    <div
      className="flex-1 min-w-[100px] rounded-[10px] px-3 py-2.5"
      style={{
        background: "var(--spark-surface-2)",
        border: "1px solid var(--spark-hairline, var(--spark-border))",
      }}
    >
      <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-secondary)" }}>
        {label}
      </p>
      <p
        className="display tab-num text-lg sm:text-xl font-semibold m-0 mt-1 leading-none"
        style={{ color: "var(--spark-text)", letterSpacing: "-0.025em" }}
      >
        {fmt(value)}
      </p>
    </div>
  );

  return (
    <section
      data-funnel-conversion-strip="true"
      className="space-y-2 pt-5"
      style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
      aria-label="How conversion is counted"
    >
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h3 className="spark-section-subtitle">How conversion is counted</h3>
        {rangeLabel ? (
          <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
            {rangeLabel}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        {step("Counted for conversion", steps.counted)}
        <span
          data-funnel-badge="true"
          className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold tab-num whitespace-nowrap sm:px-2"
          style={{ color: "var(--spark-text)" }}
        >
          <ArrowRight
            size={13}
            strokeWidth={1.9}
            aria-hidden="true"
            className="max-sm:rotate-90"
            style={{ color: "var(--spark-text-meta)" }}
          />
          {steps.pct ?? "—"}
        </span>
        {step("Units sold", steps.sold)}
      </div>
      {sampled != null && sampled > 0 && sampled !== steps.counted ? (
        <p className="text-xs m-0 tab-num" style={{ color: "var(--spark-text-meta)" }}>
          All demos together sampled {fmt(sampled)}. Conversion counts only retail and on-premise
          recaps, using the count each one recorded.
        </p>
      ) : null}
    </section>
  );
};

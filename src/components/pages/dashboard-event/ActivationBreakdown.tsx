import React from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { TenantActivationBreakdownQuery } from "@/api/queries/TenantActivationBreakdownQuery";
import type { TenantActivationBreakdownQuery as TenantActivationBreakdownQueryType } from "@api/queries/__generated__/TenantActivationBreakdownQuery.graphql";
import { computeStackedMixSegments } from "@/components/insights/pacingAndFunnelMath";
import { CountReel } from "@/motion/CountReel";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { SectionFinding } from "@/components/pages/reports/SectionFinding";
import { mixFinding } from "@/components/pages/reports/sectionFindings";

/** Steps of ink, dark to light. Orange would read as something to act on. */
const BUCKET_COLORS: Record<string, string> = {
  retail: "var(--spark-text)",
  onprem: "rgba(var(--spark-ink-rgb),0.58)",
  event: "rgba(var(--spark-ink-rgb),0.36)",
  other: "rgba(var(--spark-ink-rgb),0.2)",
};

const MUTED_BUCKET = "rgba(var(--spark-ink-rgb),0.12)";

export const ActivationBreakdownView: React.FC<{
  buckets: ReadonlyArray<{ key: string; label: string; count: number }>;
  rangeLabel: string;
}> = ({ buckets, rangeLabel }) => {
  const { segments, total } = computeStackedMixSegments(buckets);
  useFoldNumber(
    `${total.toLocaleString("en-US")} ${total === 1 ? "activation" : "activations"}`,
  );

  return (
    <div
      data-activation-stacked-bar="true"
      className="spark-card p-5 sm:p-6"
    >
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h2 className="spark-section-title" data-fold-title>By activation type</h2>
          <SectionFinding
            text={mixFinding(
              segments.map((s) => ({ label: s.label, value: s.count })),
              "activation",
            )}
          />
          <p className="spark-section-note tab-num">
            Confirmed &amp; completed · {rangeLabel}
          </p>
        </div>
        <p className="display tab-num text-xl font-semibold m-0 text-spark-text tracking-[-0.025em]">
          <CountReel value={total} />{" "}
          <span className="text-xs font-normal text-spark-meta">
            {total === 1 ? "activation" : "activations"}
          </span>
        </p>
      </div>

      {/* One bar in parts */}
      <div
        className="spark-bar relative w-full"
        aria-label={`Activation mix across ${total} activations`}
      >
        {(() => {
          const activeSegments = segments.filter((s) => s.active && s.sharePct > 0);
          let offsetPct = 0;
          return activeSegments.map((s, idx) => {
            const color = BUCKET_COLORS[s.key] ?? BUCKET_COLORS.other;
            const leftPct = offsetPct;
            offsetPct += s.sharePct;
            return (
              <div
                key={s.key}
                role="progressbar"
                aria-valuenow={s.sharePct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${s.label} ${s.sharePct}%`}
                title={`${s.label}: ${s.count.toLocaleString("en-US")} (${s.sharePct}%)`}
                className="absolute inset-y-0 w-full origin-left transition-transform duration-300"
                style={{
                  left: idx > 0 ? `calc(${leftPct}% + 2px)` : `${leftPct}%`,
                  transform: `scaleX(${Math.max(0, Math.min(1, s.sharePct / 100))})`,
                  background: color,
                }}
              />
            );
          });
        })()}
      </div>

      {/* Dot-keyed legend with aligned tabular counts and % share */}
      <ul className="m-0 p-0 list-none mt-4 flex flex-wrap items-center gap-x-6 gap-y-2.5">
        {segments.map((s) => {
          const color = s.active
            ? (BUCKET_COLORS[s.key] ?? BUCKET_COLORS.other)
            : MUTED_BUCKET;
          return (
            <li
              key={s.key}
              className="inline-flex items-center gap-2 min-w-0"
              style={{ opacity: s.active ? 1 : 0.55 }}
            >
              <span
                className="spark-dot shrink-0"
                style={{ background: color }}
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-spark-secondary">
                {s.label}
              </span>
              <span className="display tab-num text-sm font-semibold text-spark-text">
                <CountReel value={s.count} />
              </span>
              {total > 0 ? (
                <span className="text-xs font-medium tab-num text-spark-meta">
                  {s.sharePct}%
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** Confirmed and completed work in these dates, split by retail, on-premise and event. */
export const ActivationBreakdown: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
}> = ({ tenantId, startDate, endDate, rangeLabel }) => {
  const data = useLazyLoadQuery<TenantActivationBreakdownQueryType>(
    TenantActivationBreakdownQuery,
    { tenantId, startDate, endDate },
    { fetchPolicy: "store-or-network" },
  );

  return (
    <ActivationBreakdownView
      buckets={data.tenantActivationBreakdown?.buckets ?? []}
      rangeLabel={rangeLabel}
    />
  );
};

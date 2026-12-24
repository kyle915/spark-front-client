import { lazy, Suspense } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PhoneFold } from "@/shared/PhoneFold";
import { useChannelLensStore } from "@/store/channelLensStore";

const ExecutiveInsightsStrip = lazy(
  () => import("@/components/insights/ExecutiveInsightsStrip"),
);

/**
 * What moved the results, for the place beside their chart. It asks for its own
 * data and fails on its own, so the tiles and the chart never wait for it.
 */
export const WhatChangedBeside: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
}> = ({ tenantId, startDate, endDate, rangeLabel }) => {
  const oneChannel = useChannelLensStore((s) => s.lens !== "all");
  return (
    <PhoneFold title="What changed" note="These dates beside the ones before" eager>
      <ErrorBoundary key={`${tenantId}|${startDate}|${endDate}`} fallback={null}>
        <Suspense fallback={<div data-beside className="min-h-[280px]" aria-hidden="true" />}>
          <ExecutiveInsightsStrip
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            rangeLabel={rangeLabel}
            comparisonPeriod="quarter"
            mode="what-changed"
            beside
            allChannelsNote={oneChannel}
          />
        </Suspense>
      </ErrorBoundary>
    </PhoneFold>
  );
};

export default WhatChangedBeside;

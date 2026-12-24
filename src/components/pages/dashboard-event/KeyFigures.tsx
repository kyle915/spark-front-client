import { useSyncExternalStore } from "react";
import type { ProgramStageSummary } from "@/components/charts/ProgramPerformanceStage";
import { summaryCardTiles } from "./programSummary";
import type { Flag } from "./flag";

/**
 * The headline figures beside the page's title, in the bar that stays on
 * screen, whenever the result tiles are out of sight: further down, as on the
 * staff page when it opens, or scrolled past. The same figures under the same
 * names, for the same dates: nothing here is read or worked out again.
 */
export const KeyFigures: React.FC<{
  summary: ProgramStageSummary | null;
  tilesAway: Flag;
}> = ({ summary, tilesAway }) => {
  const away = useSyncExternalStore(tilesAway.subscribe, tilesAway.get, () => false);
  // Without an approved event there is no headline, and a row of zeros says less than nothing.
  if (!away || !summary || summary.totalEvents === 0) return null;
  return (
    <dl
      data-testid="dashboard-key-figures"
      aria-label="Key figures"
      className="spark-dash-figures tab-num"
    >
      {summary.channelLabel ? (
        <div className="spark-dash-figures-scope">
          <dt className="sr-only">Sales channel</dt>
          <dd>{summary.channelLabel}</dd>
        </div>
      ) : null}
      {summaryCardTiles(summary).map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt> <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
};

export default KeyFigures;

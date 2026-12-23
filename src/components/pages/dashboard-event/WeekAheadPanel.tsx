import React, { useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { TenantRequestsRollupQuery } from "@/api/queries/TenantRequestsRollupQuery";
import type { TenantRequestsRollupQuery as TenantRequestsRollupQueryType } from "@api/queries/__generated__/TenantRequestsRollupQuery.graphql";
import {
  retailerBarFillPct,
  type ClientAheadHorizon,
} from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import type { RankedRetailer } from "@/components/pages/client-dashboard/topRetailers";
import { requestDateKey } from "@/lib/requestDateKey";
import { CountReel } from "@/motion/CountReel";
import { buildTrackerUrlParams } from "@/requests/masterTrackerFilters";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";

interface DayBucket {
  key: string; // YYYY-MM-DD
  label: string; // "Mon May 26"
  count: number;
  /** Inclusive YYYY-MM-DD bounds this bucket counts, for the tracker link. */
  startDate: string;
  endDate: string;
}

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const dayKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** What is booked ahead, by week or month, and which stores have the most of it. */
export const WeekAheadPanel: React.FC<{
  tenantId: string | null;
  horizonDays: ClientAheadHorizon;
  /** Above 0, asks the server again after a failure. */
  attempt?: number;
}> = ({ tenantId, horizonDays, attempt = 0 }) => {
  const navigate = useNavigate();
  const dateWindow = useMemo(() => {
    const end = startOfDay(new Date());
    end.setDate(end.getDate() + horizonDays);
    return { startDate: dayKey(new Date()), endDate: dayKey(end) };
  }, [horizonDays]);
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const rollupData = useLazyLoadQuery<TenantRequestsRollupQueryType>(
    TenantRequestsRollupQuery,
    {
      tenantId: tenantId || null,
      startDate: dateWindow.startDate,
      endDate: dateWindow.endDate,
      dateField: "date",
      ...territoryArgs,
    },
    {
      fetchPolicy: attempt > 0 ? "network-only" : "store-or-network",
      fetchKey: `${tenantId ?? ""}|${horizonDays}|${dateWindow.startDate}|${scope.states.join(",")}|${scope.chains.join(",")}|${attempt}`,
    },
  );
  const rollup = rollupData.tenantRequestsRollup;

  // Bucket strategy: weekly for 30d, monthly for 90d.
  const aheadBuckets: DayBucket[] = useMemo(() => {
    const today = startOfDay(new Date());
    const buckets: DayBucket[] = [];
    const horizonEnd = new Date(today);
    horizonEnd.setDate(today.getDate() + horizonDays - 1);
    if (horizonDays === 30) {
      for (let w = 0; w < 5; w++) {
        const start = new Date(today);
        start.setDate(today.getDate() + w * 7);
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        // Last weekly bucket is partial — clamp to the counted horizon.
        const clampedEnd = end > horizonEnd ? horizonEnd : end;
        buckets.push({
          key: `w${w}-${dayKey(start)}`,
          label: `${start.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
          count: 0,
          startDate: dayKey(start),
          endDate: dayKey(clampedEnd),
        });
      }
    } else {
      for (let m = 0; m < 3; m++) {
        const start = new Date(today.getFullYear(), today.getMonth() + m, 1);
        const monthEnd = new Date(
          today.getFullYear(),
          today.getMonth() + m + 1,
          0,
        );
        // Clamp to the counted horizon (today → today+horizon-1) so the
        // drill-down shows exactly the events this bucket counted.
        const clampedStart = start < today ? today : start;
        const clampedEnd = monthEnd > horizonEnd ? horizonEnd : monthEnd;
        buckets.push({
          key: `m-${start.getFullYear()}-${start.getMonth()}`,
          label: start.toLocaleDateString("en-US", { month: "short" }),
          count: 0,
          startDate: dayKey(clampedStart),
          endDate: dayKey(clampedEnd),
        });
      }
    }
    const endExclusive = new Date(today);
    endExclusive.setDate(today.getDate() + horizonDays);
    for (const dayRow of rollup.byDay) {
      const k = requestDateKey(dayRow.date);
      if (!k || dayRow.count <= 0) continue;
      const [y, mo, d] = k.split("-").map(Number);
      const ms = new Date(y, mo - 1, d).getTime();
      if (!Number.isFinite(ms)) continue;
      if (ms < today.getTime() || ms >= endExclusive.getTime()) continue;
      if (horizonDays === 30) {
        const dayOffset = Math.floor(
          (ms - today.getTime()) / (24 * 60 * 60 * 1000),
        );
        const wi = Math.min(4, Math.max(0, Math.floor(dayOffset / 7)));
        buckets[wi].count += dayRow.count;
      } else {
        const mi = Math.min(
          2,
          Math.max(0, (y - today.getFullYear()) * 12 + (mo - 1 - today.getMonth())),
        );
        buckets[mi].count += dayRow.count;
      }
    }
    return buckets;
  }, [rollup.byDay, horizonDays]);

  // Top retailers in the selected horizon (server-grouped, no row cap).
  const topRetailers: RankedRetailer[] = useMemo(
    () =>
      rollup.topRetailers
        .filter((r) => {
          const trimmed = r.name.trim();
          return Boolean(trimmed) && !["—", "–", "-", "−"].includes(trimmed) && r.count > 0;
        })
        .slice(0, 5)
        .map((r) => ({
          key: r.name.trim().toLowerCase(),
          name: r.name.trim(),
          count: r.count,
        })),
    [rollup.topRetailers],
  );

  const maxWeekCount = Math.max(1, ...aheadBuckets.map((b) => b.count));
  const totalThisWeek = aheadBuckets.reduce((s, b) => s + b.count, 0);
  const trackerWhen = horizonDays === 30 ? "next30" : "next90";
  const hasTopRetailers = topRetailers.length > 0;
  const maxRetailerCount = Math.max(1, ...topRetailers.map((r) => r.count));

  useFoldNumber(
    totalThisWeek > 0
      ? `${totalThisWeek} ${totalThisWeek === 1 ? "event" : "events"} in the next ${horizonDays} days`
      : null,
  );

  if (totalThisWeek === 0) {
    return null;
  }

  return (
    <div
      className={
        hasTopRetailers
          ? "spark-card overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-spark-hairline items-stretch"
          : "spark-card overflow-hidden"
      }
    >
      {/* Schedule-ahead bars */}
      <div className="p-5 sm:p-6 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="spark-section-title" data-fold-title>Coming up</h2>
            <p className="spark-section-note tab-num">
              <CountReel value={totalThisWeek} /> {totalThisWeek === 1 ? "event" : "events"} in the
              next {horizonDays} days
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/requests/list?when=${trackerWhen}`)}
            className="text-xs font-medium px-2.5 py-1.5 rounded-[8px] transition cursor-pointer hover:bg-spark-surface-2 text-spark-secondary border border-spark-border bg-transparent"
          >
            Open tracker
          </button>
        </div>
        <div
          className={`grid gap-2 items-end ${
            horizonDays === 30 ? "grid-cols-5" : "grid-cols-3"
          }`}
        >
          {aheadBuckets.map((b) => {
            // A slim bar up to 56px tall. Scaled to the busiest bucket, so one
            // event in the only busy period no longer paints a solid block.
            const barHeight = b.count > 0 ? Math.max(6, (b.count / maxWeekCount) * 56) : 3;
            return (
              <button
                data-print-keep
                key={b.key}
                type="button"
                onClick={() => {
                  const params = buildTrackerUrlParams(
                    new URLSearchParams(),
                    {
                      dateRange: "custom",
                      customRange: {
                        startDate: b.startDate,
                        endDate: b.endDate,
                      },
                    },
                  );
                  navigate(`/requests/list?${params.toString()}`);
                }}
                aria-label={`${b.count} event${b.count === 1 ? "" : "s"} · ${b.label} (${b.startDate} to ${b.endDate}). View in Master Tracker`}
                title={`${b.count} event${b.count === 1 ? "" : "s"} — view in Master Tracker`}
                className="flex flex-col items-stretch gap-2 rounded-md text-left transition hover:opacity-80 focus-visible:outline-2 bg-transparent border-0 cursor-pointer p-0"
              >
                <div
                  className="flex items-end justify-center h-[56px]"
                  title={`${b.count} event${b.count === 1 ? "" : "s"}`}
                >
                  <div
                    className={`w-[min(44px,60%)] rounded-[4px] ${
                      b.count > 0
                        ? "bg-[rgba(var(--spark-ink-rgb),0.82)]"
                        : "bg-[rgba(var(--spark-ink-rgb),0.12)]"
                    }`}
                    style={{ height: barHeight }}
                  />
                </div>
                <div className="text-center">
                  <p
                    className={`tab-num text-sm font-bold ${
                      b.count > 0
                        ? "text-spark-text"
                        : "text-[rgba(var(--spark-ink-rgb),0.35)]"
                    }`}
                  >
                    {b.count}
                  </p>
                  <p className="text-xs text-spark-meta">
                    {b.label}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top retailers — fused beside Schedule-ahead on desktop with Seline-style
          GPU-composited proportional surface-2 bar fills and right-aligned tabular counts. */}
      {hasTopRetailers ? (
        <div className="p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <div>
              <h2 className="spark-section-title">Retailers coming up</h2>
              <p className="spark-section-note">Next {horizonDays} days</p>
            </div>
            <span className="text-xs font-medium text-spark-meta">
              Events
            </span>
          </div>
          <ul className="space-y-1.5 m-0 p-0 list-none">
            {topRetailers.map((row) => {
              const fillPct = row.quiet
                ? 0
                : retailerBarFillPct(row.count, maxRetailerCount);
              return (
                <li key={row.key} className="min-w-0">
                  <button
                    data-print-keep
                    type="button"
                    onClick={() =>
                      navigate(
                        `/requests/list?when=${trackerWhen}&chain=${encodeURIComponent(row.name)}`,
                      )
                    }
                    aria-label={`${row.name}: ${row.count} ${row.count === 1 ? "event" : "events"}. Filter My Requests`}
                    title={`View ${row.name} requests for the next ${horizonDays} days`}
                    className="relative w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[8px] overflow-hidden min-w-0 text-left transition hover:opacity-85 active:scale-[0.995] cursor-pointer focus-visible:outline-2 bg-transparent border-0"
                  >
                    {fillPct > 0 ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[8px] pointer-events-none origin-left transition-transform duration-300"
                        style={{
                          transform: `scaleX(${Math.max(0, Math.min(1, fillPct / 100))})`,
                          background: "var(--spark-surface-2)",
                        }}
                      />
                    ) : null}
                    <span
                      className={`relative z-10 text-sm font-medium truncate min-w-0 ${
                        row.quiet ? "text-spark-meta" : "text-spark-text"
                      }`}
                    >
                      {row.name}
                    </span>
                    <span
                      className={`relative z-10 tab-num text-xs font-semibold shrink-0 whitespace-nowrap ${
                        row.quiet ? "text-spark-meta" : "text-spark-secondary"
                      }`}
                    >
                      {row.count.toLocaleString()}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
};

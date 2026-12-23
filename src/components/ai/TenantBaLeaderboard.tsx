import { useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { ArrowDown, ArrowUp, ArrowUpDown, Star } from "lucide-react";
import { TenantBaLeaderboardQuery } from "@/api/queries/TenantBaLeaderboardQuery";
import type { TenantBaLeaderboardQuery as TenantBaLeaderboardQueryType } from "@api/queries/__generated__/TenantBaLeaderboardQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

/**
 * "Top performers" BA leaderboard with banner-normalized conversion benchmarking.
 * Range- and territory-scoped when `startDate`/`endDate`/`states`/`chains` are passed.
 * Row click → /recaps/list filtered by BA name (via location state).
 */

const VISIBLE_LIMIT = 10;
const CONVERSION_COLUMN_TIP =
  "Retail and on-premise recaps only, so it can differ from units ÷ consumers here.";
const BANNER_BENCHMARK_TOOLTIP =
  "Conversion compared to brand average at the same retailer banners this ambassador worked";

const GOLD = "var(--spark-gold)";
const STAR_EMPTY = "rgba(var(--spark-ink-rgb),0.18)";

export type BaLeaderboardEntryRow =
  TenantBaLeaderboardQueryType["response"]["tenantBaLeaderboard"][number];

export type BaLeaderboardSortKey =
  | "unitsSold"
  | "conversionPct"
  | "conversionVsBannerAvgPts"
  | "samplesPerHour"
  | "reliabilityPct"
  | "avgRating";

type SortState = {
  key: BaLeaderboardSortKey;
  direction: "asc" | "desc";
};

const SortGlyph: React.FC<{
  column: BaLeaderboardSortKey;
  sort: SortState | null;
}> = ({ column, sort }) => {
  if (sort?.key === column) {
    return sort.direction === "asc" ? (
      <ArrowUp size={12} strokeWidth={2} aria-hidden="true" />
    ) : (
      <ArrowDown size={12} strokeWidth={2} aria-hidden="true" />
    );
  }
  return (
    <ArrowUpDown
      size={11}
      strokeWidth={1.75}
      className="opacity-45"
      aria-hidden="true"
    />
  );
};

const RatingCell: React.FC<{
  avgRating: number | null | undefined;
  ratingsCount: number;
}> = ({ avgRating, ratingsCount }) => {
  if (avgRating == null) {
    return (
      <span
        className="text-[13px]"
        style={{ color: "var(--spark-text-meta)" }}
        title="Unrated"
      >
        —
      </span>
    );
  }
  const filled = Math.round(avgRating);
  return (
    <span
      className="inline-flex items-center justify-end gap-1"
      title={`${avgRating.toFixed(1)} / 5 · ${ratingsCount} rating${ratingsCount === 1 ? "" : "s"}`}
    >
      <span aria-hidden="true" className="hidden sm:inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            size={11}
            strokeWidth={1.75}
            fill={n <= filled ? GOLD : "none"}
            style={{ color: n <= filled ? GOLD : STAR_EMPTY }}
          />
        ))}
      </span>
      <span
        className="mono tab-num text-[12px]"
        style={{ color: "var(--spark-text)" }}
      >
        {avgRating.toFixed(1)}
      </span>
      <span
        className="mono tab-num text-xs"
        style={{ color: "var(--spark-text-meta)" }}
      >
        ({ratingsCount})
      </span>
    </span>
  );
};

const VsBannerAvgPill: React.FC<{
  deltaPts: number | null | undefined;
}> = ({ deltaPts }) => {
  if (deltaPts == null || !Number.isFinite(deltaPts)) {
    return (
      <span
        className="text-[12px]"
        style={{ color: "var(--spark-text-meta)" }}
        title={BANNER_BENCHMARK_TOOLTIP}
      >
        —
      </span>
    );
  }
  const isPositive = deltaPts >= 0.1;
  const isNegative = deltaPts <= -0.1;
  const formatted = `${deltaPts > 0 ? "+" : ""}${deltaPts.toFixed(1)} pts`;

  return (
    <span
      data-testid="ba-vs-banner-pill"
      data-direction={isPositive ? "up" : isNegative ? "down" : "flat"}
      title={BANNER_BENCHMARK_TOOLTIP}
      className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold tab-num whitespace-nowrap"
      style={
        isPositive
          ? {
              background: "var(--spark-ok-bg)",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-border)",
            }
          : isNegative
            ? {
                background: "rgba(var(--spark-orange-rgb, 239, 90, 42), 0.10)",
                color: "var(--spark-orange)",
                border: "1px solid rgba(var(--spark-orange-rgb, 239, 90, 42), 0.28)",
              }
            : {
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
              }
      }
    >
      {formatted}
    </span>
  );
};

const ReliabilityPill: React.FC<{
  reliabilityPct: number | null | undefined;
}> = ({ reliabilityPct }) => {
  if (reliabilityPct == null || !Number.isFinite(reliabilityPct)) {
    return (
      <span className="text-[12px]" style={{ color: "var(--spark-text-meta)" }}>
        —
      </span>
    );
  }
  const label = Number.isInteger(reliabilityPct)
    ? `${reliabilityPct}%`
    : `${reliabilityPct.toFixed(1)}%`;
  const high = reliabilityPct >= 90;
  const low = reliabilityPct < 80;
  return (
    <span
      data-testid="ba-reliability-pill"
      className="inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold tab-num whitespace-nowrap"
      style={
        high
          ? {
              background: "var(--spark-ok-bg)",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-border)",
            }
          : low
            ? {
                background: "rgba(var(--spark-orange-rgb, 239, 90, 42), 0.10)",
                color: "var(--spark-orange)",
                border: "1px solid rgba(var(--spark-orange-rgb, 239, 90, 42), 0.28)",
              }
            : {
                background: "var(--spark-surface-2)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
              }
      }
    >
      {label}
    </span>
  );
};

export const TenantBaLeaderboardView: React.FC<{
  items: ReadonlyArray<BaLeaderboardEntryRow>;
  rangeLabel?: string;
  onSelectBa?: (entry: BaLeaderboardEntryRow) => void;
}> = ({ items, rangeLabel, onSelectBa }) => {
  const [sort, setSort] = useState<SortState | null>(null);
  const [showAll, setShowAll] = useState(false);

  const showReach = useMemo(
    () =>
      items.some(
        (i) => (i.consumersReached ?? 0) > 0 || (i.samplesDistributed ?? 0) > 0,
      ),
    [items],
  );

  const sortedItems = useMemo(() => {
    if (!sort) return items;
    const { key, direction } = sort;
    const dir = direction === "asc" ? 1 : -1;
    return items
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => {
        const av = a.entry[key];
        const bv = b.entry[key];
        const aMissing = av == null || !Number.isFinite(av);
        const bMissing = bv == null || !Number.isFinite(bv);
        if (aMissing && bMissing) return a.index - b.index;
        if (aMissing) return 1;
        if (bMissing) return -1;
        if (av !== bv) return (av - bv) * dir;
        return a.index - b.index;
      })
      .map(({ entry }) => entry);
  }, [items, sort]);

  const toggleSort = (key: BaLeaderboardSortKey) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "desc" };
      if (prev.direction === "desc") return { key, direction: "asc" };
      return null;
    });
  };

  const ariaSortFor = (
    key: BaLeaderboardSortKey,
  ): "ascending" | "descending" | "none" => {
    if (sort?.key !== key) return "none";
    return sort.direction === "asc" ? "ascending" : "descending";
  };

  const renderSortHeader = (
    key: BaLeaderboardSortKey,
    label: string,
    tooltip?: string,
  ) => (
    <th
      scope="col"
      aria-sort={ariaSortFor(key)}
      title={tooltip}
      className="text-right text-xs font-medium py-2.5 px-2.5 whitespace-nowrap"
      style={{ color: "var(--spark-text-meta)" }}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className="inline-flex items-center justify-end gap-1 font-medium cursor-pointer bg-transparent border-0 p-0 transition-colors hover:text-[var(--spark-text)]"
        style={{
          color:
            sort?.key === key ? "var(--spark-text)" : "var(--spark-text-meta)",
        }}
      >
        <span>{label}</span>
        <SortGlyph column={key} sort={sort} />
      </button>
    </th>
  );

  const visible = showAll ? sortedItems : sortedItems.slice(0, VISIBLE_LIMIT);
  const overflow = sortedItems.length - VISIBLE_LIMIT;

  return (
    <div className="spark-card p-6 lg:p-8" style={{ borderRadius: 22 }}>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h2
            className="display text-lg lg:text-xl font-bold m-0"
            style={{ letterSpacing: "-0.02em" }}
          >
            Top performers
          </h2>
          <p
            className="text-xs m-0 mt-0.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Banner-normalized conversion compares each ambassador against brand average at the same retailer banners.
          </p>
        </div>
        {items.length > 0 && (
          <p
            className="mono text-xs m-0"
            style={{ letterSpacing: "0.18em", color: "var(--spark-text-meta)" }}
          >
            BA LEADERBOARD
            {rangeLabel ? ` · ${rangeLabel.toUpperCase()}` : ""}
            {showReach ? " · BY REACH" : " · BY RATING"}
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <p
          className="text-sm py-10 text-center"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No BA performance data yet.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto -mx-1 px-1 max-h-[420px] overflow-y-auto">
            <table
              className="w-full text-sm"
              style={{ borderCollapse: "collapse" }}
              aria-label="Brand ambassador performance leaderboard"
            >
              <thead>
                <tr
                  className="sticky top-0 z-[2]"
                  style={{
                    borderBottom: "1px solid var(--spark-border)",
                    background: "var(--spark-surface)",
                  }}
                >
                  <th
                    scope="col"
                    className="text-right text-xs font-medium py-2.5 pr-2 w-7"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    #
                  </th>
                  <th
                    scope="col"
                    className="text-left text-xs font-medium py-2.5 pr-3 whitespace-nowrap"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Ambassador
                  </th>
                  {renderSortHeader("unitsSold", "Units Sold")}
                  {renderSortHeader("conversionPct", "Conversion %", CONVERSION_COLUMN_TIP)}
                  {renderSortHeader(
                    "conversionVsBannerAvgPts",
                    "vs Banner Avg",
                    BANNER_BENCHMARK_TOOLTIP,
                  )}
                  {renderSortHeader("samplesPerHour", "Samples / hr")}
                  {renderSortHeader("reliabilityPct", "Reliability %")}
                  {renderSortHeader("avgRating", "Rating")}
                </tr>
              </thead>
              <tbody>
                {visible.map((entry, idx) => {
                  const handleSelect = () => onSelectBa?.(entry);
                  const unitsLabel =
                    entry.unitsSold > 0 || entry.conversionPct != null
                      ? entry.unitsSold.toLocaleString("en-US")
                      : "—";
                  const convLabel =
                    entry.conversionPct != null && Number.isFinite(entry.conversionPct)
                      ? `${entry.conversionPct.toFixed(1)}%`
                      : "—";
                  const sphLabel =
                    entry.samplesPerHour != null && Number.isFinite(entry.samplesPerHour)
                      ? entry.samplesPerHour.toFixed(1)
                      : "—";
                  return (
                    <tr
                      key={entry.baId}
                      data-testid="ba-leaderboard-row"
                      onClick={handleSelect}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelect();
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      title={`Open recaps for ${entry.name}`}
                      className="cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)]"
                      style={
                        idx === 0
                          ? undefined
                          : { borderTop: "1px solid rgba(var(--spark-ink-rgb),0.06)" }
                      }
                    >
                      <td
                        className="mono tab-num text-[12px] py-2.5 pr-2 text-right align-middle"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 min-w-[160px] max-w-[240px] align-middle">
                        <p
                          className="text-[13.5px] font-medium truncate m-0"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {entry.name}
                        </p>
                        <p
                          className="mono text-xs m-0 mt-0.5 truncate"
                          style={{ color: "var(--spark-text-meta)", letterSpacing: "0.02em" }}
                        >
                          <span className="tab-num">{entry.shiftsWorked}</span>
                          {entry.shiftsWorked === 1 ? " shift" : " shifts"}
                          <span aria-hidden="true" className="mx-1">·</span>
                          <span className="tab-num">{entry.recapsFiled}</span>
                          {entry.recapsFiled === 1 ? " recap" : " recaps"}
                          {showReach &&
                            (entry.consumersReached > 0 || entry.samplesDistributed > 0) && (
                              <>
                                <span aria-hidden="true" className="mx-1">·</span>
                                <span className="tab-num">
                                  {entry.consumersReached.toLocaleString("en-US")}
                                </span>{" "}
                                sampled
                              </>
                            )}
                          {entry.hoursWorked > 0 && (
                            <>
                              <span aria-hidden="true" className="mx-1">·</span>
                              <span className="tab-num">{entry.hoursWorked.toFixed(1)}</span>h
                            </>
                          )}
                        </p>
                      </td>
                      <td
                        className="py-2.5 px-2.5 text-right tab-num font-semibold whitespace-nowrap align-middle"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {unitsLabel}
                      </td>
                      <td
                        className="py-2.5 px-2.5 text-right tab-num font-medium whitespace-nowrap align-middle"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {convLabel}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap align-middle">
                        <VsBannerAvgPill deltaPts={entry.conversionVsBannerAvgPts} />
                      </td>
                      <td
                        className="py-2.5 px-2.5 text-right tab-num whitespace-nowrap align-middle"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {sphLabel}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap align-middle">
                        <ReliabilityPill reliabilityPct={entry.reliabilityPct} />
                      </td>
                      <td className="py-2.5 pl-2.5 text-right whitespace-nowrap align-middle">
                        <RatingCell
                          avgRating={entry.avgRating}
                          ratingsCount={entry.ratingsCount}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {overflow > 0 && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="mono text-xs bg-transparent border-0 p-0 cursor-pointer hover:underline"
                style={{ letterSpacing: "0.06em", color: "var(--spark-text-meta)" }}
              >
                {showAll ? "Show top 10" : `+${overflow} more`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

const TenantBaLeaderboard: React.FC<{
  tenantId: string;
  startDate?: string | null;
  endDate?: string | null;
  states?: string[];
  chains?: string[];
  rangeLabel?: string;
}> = ({
  tenantId,
  startDate = null,
  endDate = null,
  states,
  chains,
  rangeLabel,
}) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(states ? { states } : base.states ? { states: base.states } : {}),
      ...(chains ? { chains } : base.chains ? { chains: base.chains } : {}),
    };
  }, [scope, states, chains]);

  const data = useLazyLoadQuery<TenantBaLeaderboardQueryType>(
    TenantBaLeaderboardQuery,
    {
      tenantId,
      startDate: startDate || null,
      endDate: endDate || null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const items = useMemo(
    () => data?.tenantBaLeaderboard ?? [],
    [data],
  );

  return (
    <TenantBaLeaderboardView
      items={items}
      rangeLabel={rangeLabel}
      onSelectBa={(entry) =>
        navigate("/recaps/list", {
          state: { baName: entry.name },
        })
      }
    />
  );
};

export default TenantBaLeaderboard;

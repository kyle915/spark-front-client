import { Suspense, useMemo, useRef, useState } from "react";
import { graphql } from "react-relay";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, useInRouterContext } from "react-router";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, X } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { RowRevealAction } from "@/components/charts/RowRevealAction";
import { RebookTopStoresBar } from "@/components/charts/RebookTopStoresBar";
import { pickTopStoresForWave } from "@/components/charts/rebookTopStores";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { ScrollTable } from "@/shared/ScrollTable";
import { TitleNote } from "@/shared/TitleNote";
import { NO_RECAPS_LINE } from "@/shared/emptyLine";
import { soldOfCounted } from "@/lib/resultLabels";
import type { FieldEfficiencySectionQuery as QueryType } from "./__generated__/FieldEfficiencySectionQuery.graphql";
import {
  SAMPLES_PER_HOUR_CEILING,
  UNITS_PER_HOUR_CEILING,
  LEAST_DEMOS,
  amongEnoughDemos,
  bestAnswer,
  cleanRates,
  efficiencyHeadline,
  formatStoreEfficiencyLabel,
  publishRate,
  samplesPerHourText,
  unitsPerHourText,
  unitsSoldText,
  type EfficiencyRow,
} from "./fieldEfficiency";
import {
  computeEfficiencyTableFooter,
  computeMicroBarPct,
  computeNumericRange,
  computeRateTintAlpha,
  rateCellTintStyle,
} from "./tableMagnitudeMath";
import { CanEdit } from "@/shared/ViewOnly";
import { SectionFinding } from "./SectionFinding";

const Query = graphql`
  query FieldEfficiencySectionQuery(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantFieldEfficiency(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      total {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
        conversionSold
        conversionBase
        conversionPct
      }
      byWeekday {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
        conversionSold
        conversionBase
        conversionPct
        avgUnitsPerVisit
        avgConsumersPerVisit
      }
      byDaypart {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
        conversionSold
        conversionBase
        conversionPct
        avgUnitsPerVisit
        avgConsumersPerVisit
      }
      topStores {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
        conversionSold
        conversionBase
        conversionPct
        avgUnitsPerVisit
      }
      heatmap {
        weekday
        daypart
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
        conversionPct
        avgUnitsPerVisit
        avgConsumersPerVisit
      }
      retailers
      recapsWithoutHours
      headline
      ratesHeld
    }
  }
`;

const meta = { color: "var(--spark-text-meta)" } as const;

export type ExtendedEfficiencyRow = EfficiencyRow & {
  /** The program's own conversion: units and people from the recaps it counts. */
  conversionSold?: number;
  conversionBase?: number;
  conversionPct?: number | null;
  avgUnitsPerVisit?: number | null;
  avgConsumersPerVisit?: number | null;
};

export type EfficiencySortKey =
  | "recaps"
  | "sampled"
  | "sold"
  | "conversionPct"
  | "avgUnitsPerVisit"
  | "samplesPerHour"
  | "unitsPerHour";

/** One rate over all the rows, from the same two counts each row's own rate has. */
function rowsConversionPct(rows: readonly ExtendedEfficiencyRow[]): number | null {
  const base = rows.reduce((sum, r) => sum + (r.conversionBase ?? 0), 0);
  const sold = rows.reduce((sum, r) => sum + (r.conversionSold ?? 0), 0);
  return base > 0 ? Math.round((sold / base) * 1000) / 10 : null;
}

function resolveRowAvgUnitsPerVisit(row: ExtendedEfficiencyRow): number | null {
  if (row.avgUnitsPerVisit !== undefined) {
    return typeof row.avgUnitsPerVisit === "number" && Number.isFinite(row.avgUnitsPerVisit)
      ? row.avgUnitsPerVisit
      : null;
  }
  return row.recaps > 0 ? Math.round((row.sold / row.recaps) * 10) / 10 : null;
}

export interface EfficiencySortState {
  key: EfficiencySortKey;
  direction: "asc" | "desc";
}

const SortGlyph: React.FC<{
  column: EfficiencySortKey;
  sort: EfficiencySortState | null;
}> = ({ column, sort }) => {
  if (sort?.key === column) {
    return sort.direction === "asc" ? (
      <ArrowUp size={12} strokeWidth={2} aria-hidden />
    ) : (
      <ArrowDown size={12} strokeWidth={2} aria-hidden />
    );
  }
  return <ArrowUpDown size={11} strokeWidth={1.75} className="opacity-45" aria-hidden />;
};

export const EfficiencyTable: React.FC<{
  title: string;
  first: string;
  rows: readonly ExtendedEfficiencyRow[];
  showSold?: boolean;
  showVelocityMetrics?: boolean;
  soldColumnLabel?: string;
  showHourlyRates?: boolean;
  cleanStoreLabels?: boolean;
  initialSort?: EfficiencySortState | null;
  initialShowRateColors?: boolean;
  /** What the last row adds up. */
  totalLabel?: string;
  tenantId?: string;
  startDate?: string;
  endDate?: string;
}> = ({
  title,
  first,
  rows,
  showSold = false,
  showVelocityMetrics = false,
  soldColumnLabel,
  showHourlyRates = true,
  cleanStoreLabels = false,
  initialSort = null,
  initialShowRateColors = false,
  totalLabel = "All rows",
  tenantId,
  startDate,
  endDate,
}) => {
  const [sort, setSort] = useState<EfficiencySortState | null>(initialSort);
  const [showRateColors, setShowRateColors] = useState(initialShowRateColors);

  const includeSampled = showVelocityMetrics;
  const includeSold = showSold || showVelocityMetrics;
  const resolvedSoldHeader =
    soldColumnLabel ?? (showSold && !showVelocityMetrics ? "Units sold" : "Sold");

  const normalizedRows = useMemo(
    () =>
      rows.map((raw) => {
        const cleaned = cleanRates(raw);
        return {
          ...cleaned,
          conversionPct: cleaned.conversionPct ?? null,
          avgUnitsPerVisit: resolveRowAvgUnitsPerVisit(cleaned),
        };
      }),
    [rows],
  );

  const sortedRows = useMemo(() => {
    if (!sort) return normalizedRows;
    const { key, direction } = sort;
    const dir = direction === "asc" ? 1 : -1;
    return normalizedRows
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const av = a.row[key];
        const bv = b.row[key];
        const aMissing = av == null || !Number.isFinite(av);
        const bMissing = bv == null || !Number.isFinite(bv);
        if (aMissing && bMissing) return a.index - b.index;
        if (aMissing) return 1;
        if (bMissing) return -1;
        if (av !== bv) return (av - bv) * dir;
        return a.index - b.index;
      })
      .map(({ row }) => row);
  }, [normalizedRows, sort]);

  const {
    maxRecaps,
    maxSampled,
    maxSold,
    bestSamplesPerHour,
    bestUnitsPerHour,
    bestConversionPct,
    sphRange,
    uphRange,
    convRange,
    footer,
    footerConversionPct,
    footerAvgUnitsPerVisit,
  } = useMemo(() => {
    let maxR = 0;
    let maxSample = 0;
    let maxS = 0;
    let bestSph: number | null = null;
    let bestUph: number | null = null;
    let bestConv: number | null = null;
    const hasConfidentRows = normalizedRows.some((r) => r.recaps >= 3);
    const confidentPool = hasConfidentRows
      ? normalizedRows.filter((r) => r.recaps >= 3)
      : normalizedRows;
    for (const r of normalizedRows) {
      if (r.recaps > maxR) maxR = r.recaps;
      if (r.sampled > maxSample) maxSample = r.sampled;
      if (r.sold > maxS) maxS = r.sold;
    }
    for (const r of confidentPool) {
      if (r.samplesPerHour != null && r.samplesPerHour > 0) {
        bestSph = bestSph == null ? r.samplesPerHour : Math.max(bestSph, r.samplesPerHour);
      }
      if (r.unitsPerHour != null && r.unitsPerHour > 0) {
        bestUph = bestUph == null ? r.unitsPerHour : Math.max(bestUph, r.unitsPerHour);
      }
      if (r.conversionPct != null && r.conversionPct > 0) {
        bestConv = bestConv == null ? r.conversionPct : Math.max(bestConv, r.conversionPct);
      }
    }
    const baseFooter = computeEfficiencyTableFooter(normalizedRows);
    const weightedUnitsPerDemo =
      baseFooter.totalRecaps > 0
        ? Math.round((baseFooter.totalSold / baseFooter.totalRecaps) * 10) / 10
        : null;
    return {
      maxRecaps: maxR,
      maxSampled: maxSample,
      maxSold: maxS,
      bestSamplesPerHour: bestSph,
      bestUnitsPerHour: bestUph,
      bestConversionPct: bestConv,
      sphRange: computeNumericRange(confidentPool.map((r) => r.samplesPerHour)),
      uphRange: computeNumericRange(confidentPool.map((r) => r.unitsPerHour)),
      convRange: computeNumericRange(confidentPool.map((r) => r.conversionPct)),
      footer: baseFooter,
      footerConversionPct: rowsConversionPct(normalizedRows),
      footerAvgUnitsPerVisit: weightedUnitsPerDemo,
    };
  }, [normalizedRows]);

  const toggleSort = (key: EfficiencySortKey) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "desc" };
      if (prev.direction === "desc") return { key, direction: "asc" };
      return null;
    });
  };

  const ariaSortFor = (
    key: EfficiencySortKey,
  ): "ascending" | "descending" | "none" => {
    if (sort?.key !== key) return "none";
    return sort.direction === "asc" ? "ascending" : "descending";
  };

  const renderSortHeader = (key: EfficiencySortKey, label: string) => (
    <th
      scope="col"
      aria-sort={ariaSortFor(key)}
      className="text-right text-xs font-medium py-2.5 px-3 whitespace-nowrap"
      style={meta}
    >
      <button
        data-print-keep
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

  return (
    <section className="spark-card p-5 overflow-hidden" aria-label={title}>
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <h3 className="spark-section-subtitle">{title}</h3>
        <button
          type="button"
          aria-pressed={showRateColors}
          onClick={() => setShowRateColors((v) => !v)}
          className="spark-shade-switch print:hidden"
          title="Shade every rate in the table by how high it is"
        >
          Shade by value
        </button>
      </div>
      <ScrollTable className="-mx-1 px-1">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
              <th
                scope="col"
                className="text-left text-xs font-medium py-2.5 pr-4 whitespace-nowrap"
                style={meta}
              >
                {first}
              </th>
              {renderSortHeader("recaps", "Activations")}
              {includeSampled ? renderSortHeader("sampled", "Sampled") : null}
              {includeSold ? renderSortHeader("sold", resolvedSoldHeader) : null}
              {showVelocityMetrics ? renderSortHeader("conversionPct", "Conv %") : null}
              {showVelocityMetrics ? renderSortHeader("avgUnitsPerVisit", "Units / demo") : null}
              {showHourlyRates ? renderSortHeader("samplesPerHour", "Samples / hr") : null}
              {showHourlyRates ? renderSortHeader("unitsPerHour", "Sold / hr") : null}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((r, idx) => {
              const displayLabel = cleanStoreLabels
                ? formatStoreEfficiencyLabel(r.label) || r.label
                : r.label;
              const isLowSample = r.recaps > 0 && r.recaps < 3;
              const recapsBarPct = computeMicroBarPct(r.recaps, maxRecaps);
              const sampledBarPct = computeMicroBarPct(r.sampled, maxSampled);
              const soldBarPct = computeMicroBarPct(r.sold, maxSold);
              const isSamplesLeader =
                !isLowSample &&
                bestSamplesPerHour != null &&
                r.samplesPerHour != null &&
                r.samplesPerHour === bestSamplesPerHour;
              const isUnitsLeader =
                !isLowSample &&
                bestUnitsPerHour != null &&
                r.unitsPerHour != null &&
                r.unitsPerHour === bestUnitsPerHour;
              const isConversionLeader =
                !isLowSample &&
                bestConversionPct != null &&
                r.conversionPct != null &&
                r.conversionPct === bestConversionPct;
              const sphTint = isLowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(r.samplesPerHour, sphRange),
                    showRateColors,
                  );
              const uphTint = isLowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(r.unitsPerHour, uphRange),
                    showRateColors,
                  );
              const convTint = isLowSample
                ? undefined
                : rateCellTintStyle(
                    computeRateTintAlpha(r.conversionPct, convRange),
                    showRateColors,
                  );
              return (
                <tr
                  key={`${idx}-${r.label}`}
                  className="group/row"
                  style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                >
                  <td
                    className={
                      cleanStoreLabels
                        ? "py-2.5 pr-4 max-w-[180px] sm:max-w-[320px] md:max-w-[460px] font-medium"
                        : "py-2.5 pr-4 font-medium"
                    }
                    title={displayLabel}
                  >
                    {cleanStoreLabels ? (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-44 sm:min-w-64">
                        <button
                          data-print-keep
                          type="button"
                          onClick={() =>
                            useStoreSheetStore.getState().openStoreSheet({
                              storeName: displayLabel,
                              fallbackTitle: displayLabel,
                            })
                          }
                          className="text-left font-medium underline decoration-[var(--spark-border)] hover:decoration-[var(--spark-text)] underline-offset-2 min-w-28 sm:min-w-20 flex-1 transition bg-transparent border-0 p-0 cursor-pointer"
                          style={{ color: "var(--spark-text)" }}
                          title={`Open store profile for ${displayLabel}`}
                        >
                          {displayLabel}
                        </button>
                        {extractRetailerBannerName(displayLabel) ? (
                          <RowRevealAction label={displayLabel}>
                            <CanEdit>
                            <button
                              type="button"
                              onClick={() =>
                                useBuyerPackStore.getState().openBuyerPack({
                                  retailer: extractRetailerBannerName(displayLabel),
                                  tenantId: tenantId ?? null,
                                  startDate,
                                  endDate,
                                  autoGenerate: true,
                                })
                              }
                              className="spark-btn-ghost !py-0.5 !px-2 !text-xs whitespace-nowrap shrink-0 cursor-pointer"
                              title={`Build buyer pack for ${extractRetailerBannerName(displayLabel)}`}
                            >
                              Build buyer pack
                            </button>
                            </CanEdit>
                          </RowRevealAction>
                        ) : null}
                      </div>
                    ) : (
                      <span className="truncate block">{displayLabel}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right tab-num whitespace-nowrap align-top">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <span>{r.recaps}</span>
                      {isLowSample ? (
                        <span
                          data-testid="efficiency-low-sample-badge"
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                          style={{
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-meta)",
                            border: "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                          title="Fewer than 3 activations, so read this row with care"
                        >
                          few demos
                        </span>
                      ) : null}
                    </div>
                    {recapsBarPct > 0 ? (
                      <div
                        className="spark-bar mt-1 ml-auto max-w-[68px]"
                        aria-hidden="true"
                      >
                        <div
                          style={{ width: `${recapsBarPct}%` }}
                        />
                      </div>
                    ) : null}
                  </td>
                  {includeSampled ? (
                    <td className="py-2.5 px-3 text-right tab-num whitespace-nowrap align-top">
                      <div>{r.sampled.toLocaleString("en-US")}</div>
                      {sampledBarPct > 0 ? (
                        <div
                          className="spark-bar mt-1 ml-auto max-w-[72px]"
                          aria-hidden="true"
                        >
                          <div
                            style={{ width: `${sampledBarPct}%` }}
                          />
                        </div>
                      ) : null}
                    </td>
                  ) : null}
                  {includeSold ? (
                    <td className="py-2.5 px-3 text-right tab-num font-semibold whitespace-nowrap align-top">
                      <div>{unitsSoldText(r)}</div>
                      {soldBarPct > 0 ? (
                        <div
                          className="spark-bar mt-1 ml-auto max-w-[76px]"
                          aria-hidden="true"
                        >
                          <div
                            style={{ width: `${soldBarPct}%` }}
                          />
                        </div>
                      ) : null}
                    </td>
                  ) : null}
                  {showVelocityMetrics ? (
                    <td
                      className="py-2.5 px-3 text-right tab-num font-semibold whitespace-nowrap align-top"
                      style={convTint}
                    >
                      {isConversionLeader && r.conversionPct != null ? (
                        <span
                          data-leader="conversionPct"
                          title="Top conversion % in this table (3+ activations)"
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }}
                        >
                          {`${r.conversionPct.toFixed(1)}%`}
                        </span>
                      ) : r.conversionPct != null ? (
                        <span style={isLowSample ? meta : undefined}>
                          {`${r.conversionPct.toFixed(1)}%`}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  ) : null}
                  {showVelocityMetrics ? (
                    <td className="py-2.5 px-3 text-right tab-num whitespace-nowrap align-top">
                      {r.avgUnitsPerVisit != null ? (
                        <span style={isLowSample ? meta : undefined}>
                          {r.avgUnitsPerVisit.toFixed(1)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  ) : null}
                  {showHourlyRates ? (
                    <td
                      className="py-2.5 px-3 text-right tab-num whitespace-nowrap align-top"
                      style={sphTint}
                    >
                      {isSamplesLeader ? (
                        <span
                          data-leader="samplesPerHour"
                          title="Top samples/hr in this table"
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }}
                        >
                          {samplesPerHourText(r)}
                        </span>
                      ) : (
                        samplesPerHourText(r)
                      )}
                    </td>
                  ) : null}
                  {showHourlyRates ? (
                    <td
                      className="py-2.5 px-3 text-right tab-num font-semibold whitespace-nowrap align-top"
                      style={uphTint}
                    >
                      {isUnitsLeader ? (
                        <span
                          data-leader="unitsPerHour"
                          title="Top units sold/hr in this table"
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }}
                        >
                          {unitsPerHourText(r)}
                        </span>
                      ) : (
                        unitsPerHourText(r)
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
          {sortedRows.length > 0 ? (
            <tfoot>
              <tr
                className="tab-num font-semibold text-xs"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <td className="py-2.5 pr-4 text-left whitespace-nowrap">
                  {totalLabel}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  {footer.totalRecaps.toLocaleString("en-US")}
                </td>
                {includeSampled ? (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {footer.totalSampled.toLocaleString("en-US")}
                  </td>
                ) : null}
                {includeSold ? (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {footer.totalSold.toLocaleString("en-US")}
                  </td>
                ) : null}
                {showVelocityMetrics ? (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {footerConversionPct != null
                      ? `${footerConversionPct.toFixed(1)}%`
                      : "—"}
                  </td>
                ) : null}
                {showVelocityMetrics ? (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {footerAvgUnitsPerVisit != null
                      ? footerAvgUnitsPerVisit.toFixed(1)
                      : "—"}
                  </td>
                ) : null}
                {showHourlyRates ? (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {footer.avgSamplesPerHour != null
                      ? `${footer.avgSamplesPerHour.toFixed(1)}`
                      : "—"}
                  </td>
                ) : null}
                {showHourlyRates ? (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {footer.avgUnitsPerHour != null
                      ? `${footer.avgUnitsPerHour.toFixed(1)}`
                      : "—"}
                  </td>
                ) : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ScrollTable>
    </section>
  );
};

const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const HEATMAP_PARTS = ["Morning", "Midday", "Afternoon", "Evening"] as const;
const FULL_WEEKDAY_NAMES: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};
type HeatmapMetric =
  | "conversionPct"
  | "avgUnitsPerVisit"
  | "samplesPerHour"
  | "unitsPerHour";

export type HeatmapCellData = {
  readonly weekday: string;
  readonly daypart: string;
  readonly recaps: number;
  readonly sampled: number;
  readonly sold: number;
  readonly hours: number;
  readonly samplesPerHour?: number | null | undefined;
  readonly unitsPerHour: number | null | undefined;
  readonly conversionPct: number | null | undefined;
  readonly avgUnitsPerVisit: number | null | undefined;
  readonly avgConsumersPerVisit: number | null | undefined;
};

export const DayTimeHeatmap: React.FC<{
  cells: ReadonlyArray<HeatmapCellData>;
  retailers: readonly string[];
  selectedRetailer: string;
  onSelectRetailer: (v: string) => void;
  periodLabel?: string;
  hasHours?: boolean;
}> = ({
  cells,
  retailers,
  selectedRetailer,
  onSelectRetailer,
  periodLabel,
  hasHours,
}) => {
  const [metric, setMetric] = useState<HeatmapMetric>("conversionPct");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const inRouter = useInRouterContext();

  const hasClockedHours = useMemo(
    () => (typeof hasHours === "boolean" ? hasHours : cells.some((c) => c.hours > 0)),
    [hasHours, cells],
  );
  const effectiveMetric: HeatmapMetric =
    !hasClockedHours && (metric === "samplesPerHour" || metric === "unitsPerHour")
      ? "conversionPct"
      : metric;

  const cellMap = useMemo(() => {
    const m = new Map<string, HeatmapCellData>();
    for (const c of cells) {
      m.set(`${c.weekday}|${c.daypart}`, c);
    }
    return m;
  }, [cells]);

  const metricValueOf = (cell: HeatmapCellData | undefined, m: HeatmapMetric): number | null => {
    if (!cell) return null;
    if (m === "samplesPerHour") {
      return publishRate(cell.samplesPerHour, SAMPLES_PER_HOUR_CEILING);
    }
    if (m === "unitsPerHour") {
      return publishRate(cell.unitsPerHour, UNITS_PER_HOUR_CEILING);
    }
    const v = cell[m];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };

  // Anchor heatmap color scaling and peak detection to slots with 3+ demos
  // so 1-2 demo outliers never wash out 30-demo weekend slots.
  const confidentCells = useMemo(
    () => cells.filter((c) => c.recaps >= 3),
    [cells],
  );

  const maxVal = useMemo(() => {
    const pool = confidentCells.length > 0 ? confidentCells : cells;
    let best = 0;
    for (const c of pool) {
      const v = metricValueOf(c, effectiveMetric);
      if (v != null && v > best) best = v;
    }
    return best;
  }, [cells, confidentCells, effectiveMetric]);

  const bestSlot = useMemo(() => {
    const pool = confidentCells.length > 0 ? confidentCells : cells;
    let winner: HeatmapCellData | null = null;
    let winnerVal = -1;
    for (const c of pool) {
      if (c.recaps <= 0) continue;
      const v = metricValueOf(c, effectiveMetric);
      if (v == null) continue;
      if (!winner || winnerVal < v) {
        winner = c;
        winnerVal = v;
      }
    }
    return winner;
  }, [cells, confidentCells, effectiveMetric]);

  const selectedCell = selectedKey ? (cellMap.get(selectedKey) ?? null) : null;
  useDismissableLayer(Boolean(selectedCell), () => setSelectedKey(null), sectionRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const activeCells = cells.filter((c) => c.recaps > 0);
  if (activeCells.length === 0) return null;

  const bestVal = metricValueOf(bestSlot ?? undefined, effectiveMetric);
  const bestSlotLabel =
    bestSlot && bestVal != null
      ? `Peak: ${bestSlot.weekday} ${bestSlot.daypart} (${
          effectiveMetric === "conversionPct" ? `${bestVal.toFixed(1)}%` : bestVal.toFixed(1)
        })`
      : null;

  const selectedFullDay = selectedCell
    ? (FULL_WEEKDAY_NAMES[selectedCell.weekday] ?? selectedCell.weekday)
    : "";
  const selectedSph = selectedCell
    ? publishRate(selectedCell.samplesPerHour, SAMPLES_PER_HOUR_CEILING)
    : null;
  const selectedUph = selectedCell
    ? publishRate(selectedCell.unitsPerHour, UNITS_PER_HOUR_CEILING)
    : null;
  const scheduleHref = selectedCell
    ? `/requests/create?day=${encodeURIComponent(selectedFullDay)}&daypart=${encodeURIComponent(selectedCell.daypart)}`
    : "/requests/create";

  return (
    <section
      ref={sectionRef}
      className="spark-card p-5 overflow-hidden mb-4"
      aria-label="Day and time conversion heatmap"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="spark-section-subtitle">Day × time-of-day heatmap</h3>
            {bestSlotLabel ? (
              <span className="text-xs font-semibold tab-num" style={{ color: "var(--spark-text)" }}>
                {bestSlotLabel}
              </span>
            ) : null}
          </div>
          <p className="text-xs mt-0.5 m-0" style={meta}>
            Click any active window to inspect hourly rates and schedule more demos.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <CopyBrandedCardButton
            variant="compact"
            label="Slide card"
            card={{
              kind: "daypart-heatmap",
              periodLabel: periodLabel || "Program Window",
              headline: bestSlotLabel,
              cells: cells.map((c) => ({
                weekday: Math.max(
                  0,
                  HEATMAP_DAYS.indexOf(
                    c.weekday as (typeof HEATMAP_DAYS)[number],
                  ),
                ),
                daypart: c.daypart,
                recaps: c.recaps,
                conversionPct: c.conversionPct ?? null,
                unitsPerHour: c.unitsPerHour ?? null,
              })),
            }}
          />
          {retailers.length > 1 ? (
            <select
              aria-label="Filter heatmap by retailer"
              value={selectedRetailer}
              onChange={(e) => onSelectRetailer(e.target.value)}
              className="rounded-lg px-2 py-1 text-xs"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-field-bg, var(--spark-surface))",
                color: "var(--spark-text)",
              }}
            >
              <option value="">All retailers</option>
              {retailers.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          ) : null}
          <div
            className="pill-group"
          >
            {(hasClockedHours
              ? ([
                  ["conversionPct", "Conv %"],
                  ["avgUnitsPerVisit", "Units/demo"],
                  ["samplesPerHour", "Samples/hr"],
                  ["unitsPerHour", "Sold/hr"],
                ] as const)
              : ([
                  ["conversionPct", "Conv %"],
                  ["avgUnitsPerVisit", "Units/demo"],
                ] as const)
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={effectiveMetric === key}
                onClick={() => setMetric(key)}
                className={`pill-btn ${effectiveMetric === key ? "on" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ScrollTable>
        <table className="w-full text-xs border-separate" style={{ borderSpacing: "4px" }}>
          <thead>
            <tr>
              <th className="text-left font-medium py-1 pr-2" style={meta}>Shift start</th>
              {HEATMAP_DAYS.map((day) => (
                <th key={day} className="text-center font-medium py-1 px-1.5" style={meta}>
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {HEATMAP_PARTS.map((part) => (
              <tr key={part}>
                <th scope="row" className="text-left font-medium py-2 pr-2 whitespace-nowrap" style={meta}>
                  {part}
                </th>
                {HEATMAP_DAYS.map((day) => {
                  const cellKey = `${day}|${part}`;
                  const cell = cellMap.get(cellKey);
                  const raw = metricValueOf(cell, effectiveMetric);
                  const hasData = Boolean(cell && cell.recaps > 0);
                  const isLowSample = Boolean(cell && cell.recaps > 0 && cell.recaps < 3);
                  const isSelected = selectedKey === cellKey;
                  const ratio =
                    typeof raw === "number" && maxVal > 0 ? Math.min(1, raw / maxVal) : 0;
                  const alpha =
                    hasData && typeof raw === "number" && raw > 0
                      ? isLowSample
                        ? Math.min(0.1, 0.04 + ratio * 0.06)
                        : 0.1 + ratio * 0.48
                      : 0;
                  const display =
                    !hasData || raw == null
                      ? "—"
                      : effectiveMetric === "conversionPct"
                        ? `${raw.toFixed(1)}%`
                        : raw.toFixed(1);
                  const cellSph = cell
                    ? publishRate(cell.samplesPerHour, SAMPLES_PER_HOUR_CEILING)
                    : null;
                  return (
                    <td key={`${day}-${part}`} className="p-0 align-stretch">
                      {hasData && cell ? (
                        <button
                          data-print-keep
                          type="button"
                          data-testid="heatmap-cell-btn"
                          data-weekday={day}
                          data-daypart={part}
                          data-low-confidence={isLowSample ? "true" : undefined}
                          aria-expanded={isSelected}
                          aria-controls={isSelected ? "heatmap-cell-popover" : undefined}
                          onClick={() =>
                            setSelectedKey((prev) => (prev === cellKey ? null : cellKey))
                          }
                          className="w-full h-full text-center whitespace-nowrap rounded-lg px-2 py-2 tab-num transition cursor-pointer hover:opacity-90 active:scale-[0.98]"
                          style={{
                            background:
                              alpha > 0
                                ? `rgba(var(--spark-ok-rgb), ${alpha.toFixed(2)})`
                                : "var(--spark-surface-2)",
                            border: isSelected
                              ? "1.5px solid var(--spark-text)"
                              : isLowSample
                                ? "1px dashed var(--spark-border)"
                                : "1px solid var(--spark-hairline, var(--spark-border))",
                            color: isLowSample
                              ? "var(--spark-text-secondary)"
                              : "var(--spark-text)",
                          }}
                          title={`${day} ${part}: ${cell.recaps} ${cell.recaps === 1 ? "demo" : "demos"}${isLowSample ? " (fewer than 3)" : ""} · ${cell.sampled} sampled · ${cell.sold} sold${cell.conversionPct != null ? ` · ${cell.conversionPct}% conv` : ""}${cellSph != null ? ` · ${cellSph.toFixed(1)} samples/hr` : ""}`}
                        >
                          <div className="font-semibold text-[12px] leading-tight">{display}</div>
                          <div
                            className="text-xs mt-0.5"
                            style={{
                              color: isLowSample
                                ? "var(--spark-text-meta)"
                                : "inherit",
                              opacity: isLowSample ? 0.9 : 0.78,
                            }}
                          >
                            {cell.recaps} {cell.recaps === 1 ? "demo" : "demos"}
                          </div>
                        </button>
                      ) : (
                        <div
                          className="w-full h-full text-center rounded-lg px-2 py-2 tab-num"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-hairline, var(--spark-border))",
                            color: "var(--spark-text-meta)",
                          }}
                          title={`${day} ${part}: no demos`}
                        >
                          <div className="font-semibold text-[12px] leading-tight">—</div>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>

      {selectedCell ? (
        <div
          id="heatmap-cell-popover"
          role="dialog"
          aria-label={`${selectedFullDay} ${selectedCell.daypart} performance details`}
          data-testid="heatmap-cell-popover"
          className="mt-3 rounded-md p-4 space-y-3"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-1)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h5
                className="display text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)", letterSpacing: "-0.01em" }}
              >
                {selectedFullDay} · {selectedCell.daypart}
              </h5>
              <p className="text-xs m-0 mt-0.5 tab-num" style={meta}>
                {selectedCell.recaps.toLocaleString("en-US")}{" "}
                {selectedCell.recaps === 1 ? "event" : "events"}
                {selectedCell.hours > 0
                  ? ` · ${selectedCell.hours.toFixed(1)} clocked hrs`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedKey(null)}
              aria-label="Close slot details"
              className="inline-flex items-center justify-center w-6 h-6 rounded-md cursor-pointer border-0 bg-transparent hover:bg-[var(--spark-surface)]"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <dl className="m-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tab-num">
            <div>
              <dt className="text-xs font-medium" style={meta}>Sampled</dt>
              <dd className="m-0 mt-0.5 text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                {selectedCell.sampled.toLocaleString("en-US")}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium" style={meta}>Units sold</dt>
              <dd className="m-0 mt-0.5 text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                {selectedCell.sold.toLocaleString("en-US")}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium" style={meta}>Conversion %</dt>
              <dd className="m-0 mt-0.5 text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                {selectedCell.conversionPct != null
                  ? `${selectedCell.conversionPct.toFixed(1)}%`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium" style={meta}>Samples / hr</dt>
              <dd className="m-0 mt-0.5 text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                {selectedSph != null ? selectedSph.toFixed(1) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium" style={meta}>Units / hr</dt>
              <dd className="m-0 mt-0.5 text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                {selectedUph != null ? selectedUph.toFixed(1) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium" style={meta}>Events</dt>
              <dd className="m-0 mt-0.5 text-sm font-semibold" style={{ color: "var(--spark-text)" }}>
                {selectedCell.recaps.toLocaleString("en-US")}
              </dd>
            </div>
          </dl>

          <div
            className="pt-2.5 flex items-center justify-between gap-2 flex-wrap print:hidden"
            style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
          >
            {inRouter ? (
              <Link
                to={scheduleHref}
                data-testid="heatmap-schedule-cta"
                className="inline-flex items-center gap-1.5 text-xs font-semibold no-underline hover:underline"
                style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
              >
                Schedule more {selectedFullDay} {selectedCell.daypart} demos →
              </Link>
            ) : (
              <a
                href={scheduleHref}
                data-testid="heatmap-schedule-cta"
                className="inline-flex items-center gap-1.5 text-xs font-semibold no-underline hover:underline"
                style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
              >
                Schedule more {selectedFullDay} {selectedCell.daypart} demos →
              </a>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
};

export const FieldEfficiencySkeleton: React.FC = () => (
  <div
    data-testid="field-efficiency-skeleton"
    className="space-y-4"
    aria-busy="true"
    aria-label="Loading timing and velocity analytics"
  >
    <div className="spark-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1.5">
          <div className="skeleton-block h-3.5 w-44" />
          <div className="skeleton-block h-3 w-64" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-7 w-24 rounded-lg" />
          <div className="skeleton-block h-7 w-40 rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5 pt-1">
        {Array.from({ length: 28 }, (_, idx) => (
          <div key={idx} className="skeleton-block h-11 rounded-lg" />
        ))}
      </div>
    </div>
    <div className="grid gap-4">
      {[0, 1].map((col) => (
        <div key={col} className="spark-card p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="skeleton-block h-3.5 w-32" />
            <div className="skeleton-block h-6 w-24 rounded-md" />
          </div>
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="skeleton-block h-7 w-full rounded" />
          ))}
        </div>
      ))}
    </div>
  </div>
);

const TABLES_ID = "best-times-tables";

const METHOD_NOTE = `Conversion and units sold by day, time and store. Conversion counts retail and on-premise recaps only, as in the results above. Each best day, time and store is the best of those with ${LEAST_DEMOS} or more demos.`;

/** What the per-hour figures leave out, in the words the page used to print under them. */
function hoursNote(recapsWithoutHours: number, ratesHeld: number): string {
  const one = recapsWithoutHours === 1;
  return [
    "Demos with clocked hours only. Hours are clocked ambassador time.",
    recapsWithoutHours > 0
      ? `${recapsWithoutHours} activation${one ? " has" : "s have"} no clock times and ${one ? "is" : "are"} left out of the per-hour figures.`
      : "",
    ratesHeld > 0 ? "A per-hour figure is held when the clocked time cannot support it." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const Body: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
  extraStates?: string[];
  extraChains?: string[];
  periodLabel?: string;
  /** The merged report already offers a rebook under its store ranking. */
  hideRebook?: boolean;
  /** The full report keeps the tables open; the dashboard keeps them behind a button. */
  tablesOpen?: boolean;
}> = (props) => {
  const scope = useActiveTerritoryScope();
  const [bannerFilter, setBannerFilter] = useState("");
  const [showTables, setShowTables] = useState(false);
  const resolvedStates =
    props.states && props.states.length > 0 ? props.states : props.extraStates;
  const resolvedChains =
    props.chains && props.chains.length > 0 ? props.chains : props.extraChains;
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    const mergedStates =
      resolvedStates && resolvedStates.length > 0 ? resolvedStates : base.states;
    const mergedChains = bannerFilter
      ? [bannerFilter]
      : resolvedChains && resolvedChains.length > 0
        ? resolvedChains
        : base.chains;
    return {
      ...(mergedStates ? { states: mergedStates } : {}),
      ...(mergedChains ? { chains: mergedChains } : {}),
    };
  }, [scope, bannerFilter, resolvedStates, resolvedChains]);
  const data = useLazyLoadQuery<QueryType>(
    Query,
    {
      tenantId: props.tenantId,
      startDate: props.startDate,
      endDate: props.endDate,
      ...territoryArgs,
    },
    { fetchPolicy: "store-and-network" },
  );
  const eff = data.tenantFieldEfficiency;
  const overallConversionPct = eff?.total.conversionPct ?? null;
  const overallUnitsPerDemo =
    eff && eff.total.recaps > 0
      ? Math.round((eff.total.sold / eff.total.recaps) * 10) / 10
      : null;
  const hasHeatmap = (eff?.heatmap ?? []).some((c) => c.recaps > 0);
  const hasAnyTimingData = Boolean(
    eff &&
      (eff.total.recaps > 0 ||
        eff.byWeekday.length > 0 ||
        eff.byDaypart.length > 0 ||
        eff.topStores.length > 0 ||
        hasHeatmap),
  );
  useFoldNumber(
    eff && eff.total.hours > 0
      ? `${samplesPerHourText(eff.total)} samples per staffed hour`
      : overallUnitsPerDemo != null
        ? `${overallUnitsPerDemo.toFixed(1)} units sold per activation`
        : hasAnyTimingData
          ? null
          : NO_RECAPS_LINE,
  );
  if (!eff || !hasAnyTimingData) {
    return (
      <p className="spark-section-line" data-section-empty>
        {NO_RECAPS_LINE}
      </p>
    );
  }
  const hasHours = eff.total.hours > 0;
  const weekdays = eff.byWeekday.map(cleanRates);
  const dayparts = eff.byDaypart.map(cleanRates);
  const stores = eff.topStores.map(cleanRates);
  /** The server's own sentence. It may be about samples where the first is about sales. */
  const headline = eff.headline.trim();
  const hasTables =
    weekdays.length > 0 ||
    dayparts.length > 0 ||
    stores.length > 0 ||
    hasHeatmap;
  const bestDay = bestAnswer(weekdays, hasHours);
  const bestTime = bestAnswer(dayparts, hasHours);
  const answers = [
    { what: "Best day", best: bestDay },
    { what: "Best time of day", best: bestTime },
    // Only the best sellers are listed, so this is the best of those.
    { what: "Best of the top stores", best: bestAnswer(stores, hasHours) },
  ].flatMap(({ what, best }) => (best ? [{ what, ...best }] : []));
  // Said from the same rows as the answers under it, so the two always agree.
  const best = hasHours
    ? efficiencyHeadline(bestDay ? weekdays : [], bestTime ? dayparts : [])
    : bestDay
      ? `${FULL_WEEKDAY_NAMES[bestDay.row.label] ?? bestDay.row.label} demos sold the most units each.`
      : null;
  const finding =
    best &&
    amongEnoughDemos(
      best,
      hasHours && bestDay && bestTime ? "days and times" : bestDay ? "days" : "times of day",
    );
  const heatmap = (
    <DayTimeHeatmap
      cells={eff.heatmap ?? []}
      retailers={eff.retailers ?? []}
      selectedRetailer={bannerFilter}
      onSelectRetailer={setBannerFilter}
      periodLabel={props.periodLabel}
      hasHours={hasHours}
    />
  );
  const tables = (
    <>
      {heatmap}
      {weekdays.length > 0 || dayparts.length > 0 ? (
        <div className="grid gap-4">
          {weekdays.length > 0 ? (
            <EfficiencyTable
              title="By day of week"
              first="Day"
              rows={weekdays}
              showVelocityMetrics
              soldColumnLabel="Sold"
              showHourlyRates={hasHours}
            />
          ) : null}
          {dayparts.length > 0 ? (
            <EfficiencyTable
              title="By time of day"
              first="Shift start"
              rows={dayparts}
              showVelocityMetrics
              soldColumnLabel="Sold"
              showHourlyRates={hasHours}
            />
          ) : null}
        </div>
      ) : null}
      {stores.length > 0 ? (
        <div
          className={
            weekdays.length > 0 || dayparts.length > 0
              ? "mt-4 space-y-3"
              : "space-y-3"
          }
        >
          <EfficiencyTable
            title="Top stores by units sold"
            first="Store"
            rows={stores}
            showSold
            showVelocityMetrics
            soldColumnLabel="Units sold"
            showHourlyRates={hasHours}
            cleanStoreLabels
            totalLabel={stores.length === 1 ? "This store" : `These ${stores.length} stores`}
            tenantId={props.tenantId}
            startDate={props.startDate}
            endDate={props.endDate}
          />
          {props.hideRebook ? null : (
            <CanEdit>
            <RebookTopStoresBar
              storeNames={pickTopStoresForWave(
                stores.map((s) => ({
                  label: formatStoreEfficiencyLabel(s.label) || s.label,
                  sold: s.sold,
                  unitsPerHour: s.unitsPerHour,
                })),
              )}
              noun="top-converting stores"
            />
            </CanEdit>
          )}
        </div>
      ) : null}
    </>
  );
  const overall = hasHours
    ? {
        title: "Per staffed hour",
        note: hoursNote(eff.recapsWithoutHours, eff.ratesHeld),
        figures: [
          { what: "Samples per staffed hour", value: samplesPerHourText(eff.total), detail: null },
          { what: "Units sold per staffed hour", value: unitsPerHourText(eff.total), detail: null },
        ],
      }
    : {
        title: "All activations",
        note: `Per-hour rates need clocked shifts, so this shows conversion and units per demo across ${eff.total.recaps.toLocaleString("en-US")} ${eff.total.recaps === 1 ? "activation" : "activations"}.`,
        figures: [
          ...(overallConversionPct != null
            ? [
                {
                  what: "Conversion",
                  value: `${overallConversionPct.toFixed(1)}%`,
                  detail: soldOfCounted(eff.total.conversionSold, eff.total.conversionBase),
                },
              ]
            : []),
          ...(overallUnitsPerDemo != null
            ? [
                {
                  what: "Units sold per activation",
                  value: overallUnitsPerDemo.toFixed(1),
                  detail: null,
                },
              ]
            : []),
        ],
      };
  return (
    <>
      <SectionFinding text={finding || headline} />
      {finding && headline && !finding.startsWith(headline.replace(/\.$/, "")) ? (
        <p className="spark-section-note" data-testid="best-times-server-line">{headline}</p>
      ) : null}
      {answers.length > 0 ? (
        <dl className="spark-answers mt-5" data-testid="best-times-answers">
          {answers.map(({ what, row, figure }) => (
            <div key={what}>
              <dt>{what}</dt>
              <dd>
                <span className="spark-answer">
                  {FULL_WEEKDAY_NAMES[row.label] ?? (formatStoreEfficiencyLabel(row.label) || row.label)}
                </span>
                <span className="spark-answer-figure tab-num">
                  {figure}, {row.recaps.toLocaleString("en-US")} {row.recaps === 1 ? "demo" : "demos"}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {overall.figures.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-x-1 mt-5 mb-2">
            <h3 className="spark-section-subtitle">{overall.title}</h3>
            <TitleNote note={overall.note} label="How these are counted" />
          </div>
          <dl className="spark-answers">
            {overall.figures.map(({ what, value, detail }) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>
                  <span className="spark-answer tab-num">{value}</span>
                  {detail ? <span className="spark-answer-figure tab-num">{detail}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {hasTables && props.tablesOpen ? <div className="mt-6">{tables}</div> : null}
      {hasTables && !props.tablesOpen ? (
        <>
          <button
            type="button"
            aria-expanded={showTables}
            aria-controls={TABLES_ID}
            onClick={() => setShowTables((v) => !v)}
            className="spark-btn-ghost mt-2 print:hidden"
          >
            {showTables ? "Hide the full tables" : "Show the full tables by day, time and store"}
            <ChevronDown
              size={14}
              strokeWidth={2}
              aria-hidden="true"
              className={`transition-transform motion-reduce:transition-none ${showTables ? "rotate-180" : ""}`}
            />
          </button>
          <div id={TABLES_ID} className={showTables ? "mt-4" : "hidden print:block"}>
            {tables}
          </div>
        </>
      ) : null}
    </>
  );
};

/**
 * Which stores, days and times produce the most conversion, velocity, and
 * per-staffed-hour results (needs tenantFieldEfficiency on the server — spark-api #1361).
 */
const FieldEfficiencySection: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
  extraStates?: string[];
  extraChains?: string[];
  periodLabel?: string;
  /** The merged report already offers a rebook under its store ranking. */
  hideRebook?: boolean;
  /** The full report keeps the tables open; the dashboard keeps them behind a button. */
  tablesOpen?: boolean;
}> = (props) => (
  <div className="spark-fills pb-6">
    <div className="flex flex-wrap items-center gap-x-1">
      <h2 className="spark-section-title" data-fold-title>What works best</h2>
      <span className="contents" data-when-filled>
        <TitleNote note={METHOD_NOTE} />
      </span>
    </div>
    <Suspense
      fallback={
        <div className="mt-4">
          <FieldEfficiencySkeleton />
        </div>
      }
    >
      <Body {...props} />
    </Suspense>
  </div>
);

export default FieldEfficiencySection;

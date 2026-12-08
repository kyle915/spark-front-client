import { Suspense, useMemo, useState } from "react";
import { graphql } from "react-relay";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ArrowDown, ArrowUp, ArrowUpDown, Palette } from "lucide-react";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { RebookTopStoresBar } from "@/components/charts/RebookTopStoresBar";
import { pickTopStoresForWave } from "@/components/charts/rebookTopStores";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import type { FieldEfficiencySectionQuery as QueryType } from "./__generated__/FieldEfficiencySectionQuery.graphql";
import {
  cleanRates,
  efficiencyHeadline,
  formatStoreEfficiencyLabel,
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
      }
      byWeekday {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
      }
      byDaypart {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
      }
      topStores {
        label
        recaps
        sampled
        sold
        hours
        samplesPerHour
        unitsPerHour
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

export type EfficiencySortKey =
  | "recaps"
  | "sold"
  | "samplesPerHour"
  | "unitsPerHour";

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
  rows: readonly EfficiencyRow[];
  showSold?: boolean;
  cleanStoreLabels?: boolean;
  initialSort?: EfficiencySortState | null;
  initialShowRateColors?: boolean;
  tenantId?: string;
  startDate?: string;
  endDate?: string;
}> = ({
  title,
  first,
  rows,
  showSold = false,
  cleanStoreLabels = false,
  initialSort = null,
  initialShowRateColors = true,
  tenantId,
  startDate,
  endDate,
}) => {
  const [sort, setSort] = useState<EfficiencySortState | null>(initialSort);
  const [showRateColors, setShowRateColors] = useState(initialShowRateColors);

  const normalizedRows = useMemo(() => rows.map(cleanRates), [rows]);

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
    maxSold,
    bestSamplesPerHour,
    bestUnitsPerHour,
    sphRange,
    uphRange,
    footer,
  } = useMemo(() => {
    let maxR = 0;
    let maxS = 0;
    let bestSph: number | null = null;
    let bestUph: number | null = null;
    for (const r of normalizedRows) {
      if (r.recaps > maxR) maxR = r.recaps;
      if (r.sold > maxS) maxS = r.sold;
      if (r.samplesPerHour != null && r.samplesPerHour > 0) {
        bestSph = bestSph == null ? r.samplesPerHour : Math.max(bestSph, r.samplesPerHour);
      }
      if (r.unitsPerHour != null && r.unitsPerHour > 0) {
        bestUph = bestUph == null ? r.unitsPerHour : Math.max(bestUph, r.unitsPerHour);
      }
    }
    return {
      maxRecaps: maxR,
      maxSold: maxS,
      bestSamplesPerHour: bestSph,
      bestUnitsPerHour: bestUph,
      sphRange: computeNumericRange(normalizedRows.map((r) => r.samplesPerHour)),
      uphRange: computeNumericRange(normalizedRows.map((r) => r.unitsPerHour)),
      footer: computeEfficiencyTableFooter(normalizedRows),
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
      className="text-right text-xs font-medium py-2.5 px-3 sm:px-4 whitespace-nowrap"
      style={meta}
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

  return (
    <section className="spark-card p-5 overflow-hidden" aria-label={title}>
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <h4 className="label-mini m-0">{title}</h4>
        <button
          type="button"
          aria-pressed={showRateColors}
          onClick={() => setShowRateColors((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[7px] text-[11px] font-medium cursor-pointer transition"
          style={
            showRateColors
              ? {
                  background: "var(--spark-ok-bg)",
                  color: "var(--spark-ok-ink)",
                  border: "1px solid var(--spark-ok-border)",
                }
              : {
                  background: "var(--spark-surface)",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }
          }
          title="Toggle single-hue magnitude tinting on hourly rate columns"
        >
          <Palette size={11.5} strokeWidth={1.9} aria-hidden="true" />
          <span>{showRateColors ? "Values & colors" : "Values only"}</span>
        </button>
      </div>
      <div className="overflow-x-auto -mx-1 px-1 max-h-[420px] overflow-y-auto">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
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
                className="text-left text-xs font-medium py-2.5 pr-4 whitespace-nowrap"
                style={meta}
              >
                {first}
              </th>
              {renderSortHeader("recaps", "Activations")}
              {showSold ? renderSortHeader("sold", "Units sold") : null}
              {renderSortHeader("samplesPerHour", "Samples / hr")}
              {renderSortHeader("unitsPerHour", "Sold / hr")}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((r, idx) => {
              const displayLabel = cleanStoreLabels
                ? formatStoreEfficiencyLabel(r.label) || r.label
                : r.label;
              const recapsBarPct = computeMicroBarPct(r.recaps, maxRecaps);
              const soldBarPct = computeMicroBarPct(r.sold, maxSold);
              const isSamplesLeader =
                bestSamplesPerHour != null &&
                r.samplesPerHour != null &&
                r.samplesPerHour === bestSamplesPerHour;
              const isUnitsLeader =
                bestUnitsPerHour != null &&
                r.unitsPerHour != null &&
                r.unitsPerHour === bestUnitsPerHour;
              const sphTint = rateCellTintStyle(
                computeRateTintAlpha(r.samplesPerHour, sphRange),
                showRateColors,
              );
              const uphTint = rateCellTintStyle(
                computeRateTintAlpha(r.unitsPerHour, uphRange),
                showRateColors,
              );
              return (
                <tr
                  key={`${idx}-${r.label}`}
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
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            useStoreSheetStore.getState().openStoreSheet({
                              storeName: displayLabel,
                              fallbackTitle: displayLabel,
                            })
                          }
                          className="text-left font-medium underline decoration-[var(--spark-border)] hover:decoration-[var(--spark-text)] underline-offset-2 truncate min-w-0 flex-1 transition bg-transparent border-0 p-0 cursor-pointer"
                          style={{ color: "var(--spark-text)" }}
                          title={`Open store profile for ${displayLabel}`}
                        >
                          {displayLabel}
                        </button>
                        {extractRetailerBannerName(displayLabel) ? (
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
                            className="spark-btn-ghost !py-0.5 !px-2 !text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
                            title={`Build Buyer Pitch Pack for ${extractRetailerBannerName(displayLabel)}`}
                          >
                            Build Buyer Pack
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <span className="truncate block">{displayLabel}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 sm:px-4 text-right tab-num whitespace-nowrap align-top">
                    <div>{r.recaps}</div>
                    {recapsBarPct > 0 ? (
                      <div
                        className="mt-1 h-1 w-full rounded-full overflow-hidden ml-auto max-w-[68px]"
                        style={{ background: "rgba(var(--spark-ink-rgb),0.07)" }}
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${recapsBarPct}%`,
                            background: "rgba(var(--spark-ink-rgb),0.32)",
                          }}
                        />
                      </div>
                    ) : null}
                  </td>
                  {showSold ? (
                    <td className="py-2.5 px-3 sm:px-4 text-right tab-num font-semibold whitespace-nowrap align-top">
                      <div>{unitsSoldText(r)}</div>
                      {soldBarPct > 0 ? (
                        <div
                          className="mt-1 h-1 w-full rounded-full overflow-hidden ml-auto max-w-[76px]"
                          style={{ background: "rgba(var(--spark-ink-rgb),0.07)" }}
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${soldBarPct}%`,
                              background: "rgba(var(--spark-ok-rgb),0.72)",
                            }}
                          />
                        </div>
                      ) : null}
                    </td>
                  ) : null}
                  <td
                    className="py-2.5 px-3 sm:px-4 text-right tab-num whitespace-nowrap align-top"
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
                  <td
                    className="py-2.5 px-3 sm:px-4 text-right tab-num font-semibold whitespace-nowrap align-top"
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
                </tr>
              );
            })}
          </tbody>
          {sortedRows.length > 0 ? (
            <tfoot>
              <tr
                className="sticky bottom-0 z-[2] tab-num font-semibold text-xs"
                style={{
                  background: "var(--spark-surface-2)",
                  borderTop: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <td className="py-2.5 pr-4 text-left whitespace-nowrap">
                  Total / Avg
                </td>
                <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                  {footer.totalRecaps.toLocaleString("en-US")}
                </td>
                {showSold ? (
                  <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                    {footer.totalSold.toLocaleString("en-US")}
                  </td>
                ) : null}
                <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                  {footer.avgSamplesPerHour != null
                    ? `${footer.avgSamplesPerHour.toFixed(1)}`
                    : "—"}
                </td>
                <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                  {footer.avgUnitsPerHour != null
                    ? `${footer.avgUnitsPerHour.toFixed(1)}`
                    : "—"}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
};

const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const HEATMAP_PARTS = ["Morning", "Midday", "Afternoon", "Evening"] as const;
type HeatmapMetric = "conversionPct" | "avgUnitsPerVisit" | "unitsPerHour";

const DayTimeHeatmap: React.FC<{
  cells: ReadonlyArray<{
    readonly weekday: string;
    readonly daypart: string;
    readonly recaps: number;
    readonly sampled: number;
    readonly sold: number;
    readonly hours: number;
    readonly unitsPerHour: number | null | undefined;
    readonly conversionPct: number | null | undefined;
    readonly avgUnitsPerVisit: number | null | undefined;
    readonly avgConsumersPerVisit: number | null | undefined;
  }>;
  retailers: readonly string[];
  selectedRetailer: string;
  onSelectRetailer: (v: string) => void;
  periodLabel?: string;
}> = ({ cells, retailers, selectedRetailer, onSelectRetailer, periodLabel }) => {
  const [metric, setMetric] = useState<HeatmapMetric>("conversionPct");

  const cellMap = useMemo(() => {
    const m = new Map<string, (typeof cells)[number]>();
    for (const c of cells) {
      m.set(`${c.weekday}|${c.daypart}`, c);
    }
    return m;
  }, [cells]);

  const maxVal = useMemo(() => {
    let best = 0;
    for (const c of cells) {
      const v = c[metric];
      if (typeof v === "number" && Number.isFinite(v) && v > best) best = v;
    }
    return best;
  }, [cells, metric]);

  const bestSlot = useMemo(() => {
    let winner: (typeof cells)[number] | null = null;
    for (const c of cells) {
      if (c.recaps <= 0) continue;
      const v = c[metric];
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      if (!winner || (winner[metric] ?? -1) < v) winner = c;
    }
    return winner;
  }, [cells, metric]);

  const activeCells = cells.filter((c) => c.recaps > 0);
  if (activeCells.length === 0) return null;

  const bestSlotLabel =
    bestSlot && bestSlot[metric] != null
      ? `Peak: ${bestSlot.weekday} ${bestSlot.daypart} (${
          metric === "conversionPct"
            ? `${bestSlot[metric]!.toFixed(1)}%`
            : `${bestSlot[metric]!.toFixed(1)}`
        })`
      : null;

  return (
    <section className="spark-card p-5 overflow-hidden mb-4" aria-label="Day and time conversion heatmap">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="label-mini m-0">Day × time-of-day heatmap</h4>
            {bestSlotLabel ? (
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold tab-num"
                style={{
                  background: "var(--spark-ok-bg)",
                  color: "var(--spark-ok-ink)",
                  border: "1px solid var(--spark-ok-border)",
                }}
              >
                {bestSlotLabel}
              </span>
            ) : null}
          </div>
          <p className="text-xs mt-0.5 m-0" style={meta}>
            Find the highest-converting weekday and shift-start windows across your approved demos.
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
              aria-label="Filter heatmap by retailer banner"
              value={selectedRetailer}
              onChange={(e) => onSelectRetailer(e.target.value)}
              className="rounded-lg px-2 py-1 text-xs"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-field-bg, var(--spark-surface))",
                color: "var(--spark-text)",
              }}
            >
              <option value="">All banners</option>
              {retailers.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          ) : null}
          <div
            className="inline-flex rounded-lg p-0.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {(
              [
                ["conversionPct", "Conv %"],
                ["avgUnitsPerVisit", "Units/demo"],
                ["unitsPerHour", "Sold/hr"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer"
                style={
                  metric === key
                    ? { background: "var(--spark-lime)", color: "var(--spark-on-accent)" }
                    : { color: "var(--spark-text-secondary)" }
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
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
                  const cell = cellMap.get(`${day}|${part}`);
                  const raw = cell ? cell[metric] : null;
                  const hasData = Boolean(cell && cell.recaps > 0);
                  const ratio =
                    typeof raw === "number" && maxVal > 0 ? Math.min(1, raw / maxVal) : 0;
                  const alpha = hasData && typeof raw === "number" && raw > 0 ? 0.1 + ratio * 0.48 : 0;
                  const display =
                    !hasData || raw == null
                      ? "—"
                      : metric === "conversionPct"
                        ? `${raw.toFixed(1)}%`
                        : raw.toFixed(1);
                  return (
                    <td
                      key={`${day}-${part}`}
                      className="text-center rounded-lg px-2 py-2 tab-num transition"
                      style={{
                        background:
                          alpha > 0
                            ? `rgba(var(--spark-ok-rgb), ${alpha.toFixed(2)})`
                            : "var(--spark-surface-2)",
                        border: "1px solid var(--spark-hairline, var(--spark-border))",
                        color: hasData ? "var(--spark-text)" : "var(--spark-text-meta)",
                      }}
                      title={
                        hasData && cell
                          ? `${day} ${part}: ${cell.recaps} demos · ${cell.sampled} sampled · ${cell.sold} sold${cell.conversionPct != null ? ` · ${cell.conversionPct}% conv` : ""}`
                          : `${day} ${part}: no demos`
                      }
                    >
                      <div className="font-semibold text-[12px] leading-tight">{display}</div>
                      {hasData && cell ? (
                        <div className="text-[10px] mt-0.5 opacity-75">
                          {cell.recaps} {cell.recaps === 1 ? "demo" : "demos"}
                        </div>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const Body: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  extraStates?: string[];
  extraChains?: string[];
  periodLabel?: string;
}> = (props) => {
  const scope = useActiveTerritoryScope();
  const [bannerFilter, setBannerFilter] = useState("");
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    const mergedStates =
      props.extraStates && props.extraStates.length > 0
        ? props.extraStates
        : base.states;
    const mergedChains = bannerFilter
      ? [bannerFilter]
      : props.extraChains && props.extraChains.length > 0
        ? props.extraChains
        : base.chains;
    return {
      ...(mergedStates ? { states: mergedStates } : {}),
      ...(mergedChains ? { chains: mergedChains } : {}),
    };
  }, [scope, bannerFilter, props.extraStates, props.extraChains]);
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
  if (!eff || eff.total.recaps === 0) {
    return (
      <p className="text-sm" style={meta}>
        No approved recaps in this range yet.
      </p>
    );
  }
  const hasHours = eff.total.hours > 0;
  const weekdays = eff.byWeekday.map(cleanRates);
  const dayparts = eff.byDaypart.map(cleanRates);
  const stores = eff.topStores.map(cleanRates);
  const headline =
    eff.headline.trim() || efficiencyHeadline(weekdays, dayparts) || "";
  return (
    <>
      <DayTimeHeatmap
        cells={eff.heatmap ?? []}
        retailers={eff.retailers ?? []}
        selectedRetailer={bannerFilter}
        onSelectRetailer={setBannerFilter}
        periodLabel={props.periodLabel}
      />
      {!hasHours ? (
        <p className="text-sm" style={meta}>
          Per-hour rates need clocked shifts. None of the {eff.total.recaps} activations in
          this range have clock-in and clock-out times yet.
        </p>
      ) : (
        <>
          <div className="flex items-end gap-10 flex-wrap mb-4">
            <div>
              <p className="text-3xl font-semibold tabular-nums" style={{ letterSpacing: "-0.03em" }}>
                {samplesPerHourText(eff.total)}
              </p>
              <p className="label-mini mt-1">Samples per staffed hour</p>
            </div>
            <div>
              <p className="text-3xl font-semibold tabular-nums" style={{ letterSpacing: "-0.03em" }}>
                {unitsPerHourText(eff.total)}
              </p>
              <p className="label-mini mt-1">Units sold per staffed hour</p>
            </div>
            {headline ? <p className="text-sm max-w-md">{headline}</p> : null}
          </div>
          {weekdays.length > 0 || dayparts.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {weekdays.length > 0 ? (
                <EfficiencyTable title="By day of week" first="Day" rows={weekdays} />
              ) : null}
              {dayparts.length > 0 ? (
                <EfficiencyTable title="By time of day" first="Shift start" rows={dayparts} />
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
                cleanStoreLabels
                tenantId={props.tenantId}
                startDate={props.startDate}
                endDate={props.endDate}
              />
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
            </div>
          ) : null}
          <p className="text-xs mt-3" style={meta}>
            Hours are clocked ambassador time.
            {eff.recapsWithoutHours > 0
              ? ` ${eff.recapsWithoutHours} activation${eff.recapsWithoutHours === 1 ? " has" : "s have"} no clock times and ${eff.recapsWithoutHours === 1 ? "is" : "are"} left out of the per-hour figures.`
              : ""}
            {eff.ratesHeld > 0
              ? " A per-hour figure is held when the clocked time cannot support it."
              : ""}
          </p>
        </>
      )}
    </>
  );
};

/**
 * Which stores, days and times produce the most per staffed hour
 * (needs tenantFieldEfficiency on the server — spark-api #1361).
 */
const FieldEfficiencySection: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  extraStates?: string[];
  extraChains?: string[];
  periodLabel?: string;
}> = (props) => (
  <div>
    <h3 className="display font-bold mb-1" style={{ letterSpacing: "-0.02em" }}>
      What works best
    </h3>
    <p className="text-sm mb-3" style={meta}>
      Samples and sales per staffed hour, by day, time and store.
    </p>
    <Suspense
      fallback={
        <p className="text-sm" style={meta}>
          Working out per-hour results…
        </p>
      }
    >
      <Body {...props} />
    </Suspense>
  </div>
);

export default FieldEfficiencySection;

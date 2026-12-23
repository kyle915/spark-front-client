import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  ImageDown,
  Maximize2,
  Table2,
  X,
} from "lucide-react";
import {
  analyzeChartTableTotals,
  buildChartTableCsv,
  computeChartDistributionStats,
  escapeCsvCell,
  exportChartCanvasPng,
  formatDistributionStatValue,
  nextChartTableSort,
  slugifyChartFilename,
  sortChartTableRows,
  type ChartTableSortColumn,
  type ChartTableSortState,
} from "@/lib/sparkChart";
import {
  downloadBrandedCard,
  type RankedBarCardRow,
} from "@/shared/copyBrandedCard";
import { useAuthStore } from "@/store/authStore";
import { ChartToolsMenu, type ChartTool } from "./ChartToolsMenu";

export interface ChartTableRow {
  label: string;
  value: string | number;
  secondary?: string | number | null;
  /** One cell per `extraColumns` header. */
  extra?: ReadonlyArray<string | number | null>;
  /** Shown on screen when `value` is empty because nothing was recorded. */
  emptyNote?: string | null;
}

const SortGlyph: React.FC<{
  column: ChartTableSortColumn;
  sort: ChartTableSortState | null;
}> = ({ column, sort }) => {
  if (sort?.column === column) {
    return sort.direction === "asc" ? (
      <ArrowUp size={12} strokeWidth={2} aria-hidden />
    ) : (
      <ArrowDown size={12} strokeWidth={2} aria-hidden />
    );
  }
  return <ArrowUpDown size={11} strokeWidth={1.75} className="opacity-45" aria-hidden />;
};

/**
 * One small titled chart with an optional `Chart ⇄ Table` studio toggle,
 * sortable columns, inline share-of-total bars, sticky totals footer,
 * and one More menu for PNG, TSV copy, CSV and the fullscreen view.
 */
const NO_TOOLS: readonly ChartTool[] = [];
const NO_COLUMNS: readonly string[] = [];

export default function ChartBlock({
  title,
  height,
  headerAction,
  headline,
  onModeChange,
  onPlotMouseLeave,
  tableRows,
  rankedRows,
  brandName,
  brandLogoUrl,
  subtitle,
  categoryHeader = "Item",
  valueHeader = "Value",
  secondaryHeader,
  defaultMode = "chart",
  defaultExpanded = false,
  initialSort = null,
  expandable = true,
  autoHeight = false,
  phoneTools = NO_TOOLS,
  menuTools = NO_TOOLS,
  toolsSlot,
  plotClassName,
  extraColumns = NO_COLUMNS,
  tableStats = true,
  children,
}: {
  title: string;
  /** Height of the plot in px. Chart.js needs a sized, positioned box. */
  height: number;
  headerAction?: ReactNode;
  /** Optional scrubbable KPI readout rendered above the plot/table. */
  headline?: ReactNode;
  onModeChange?: (mode: "chart" | "table") => void;
  onPlotMouseLeave?: () => void;
  tableRows?: ReadonlyArray<ChartTableRow>;
  /** Optional pre-computed ranked bar rows (for crisp branded PNG export when no canvas is mounted). */
  rankedRows?: ReadonlyArray<RankedBarCardRow>;
  /** Optional brand display name override for exported slide cards. */
  brandName?: string | null;
  /** Optional brand logo URL override for exported slide cards. */
  brandLogoUrl?: string | null;
  /** Optional subtitle rendered on exported slide cards. */
  subtitle?: string | null;
  categoryHeader?: string;
  valueHeader?: string;
  secondaryHeader?: string;
  defaultMode?: "chart" | "table";
  defaultExpanded?: boolean;
  initialSort?: ChartTableSortState | null;
  expandable?: boolean;
  /** Allow HTML visualizations (e.g. ranked bar lists) to size to their content height. */
  autoHeight?: boolean;
  /** Controls the caller hides on phones; offered in this chart's More menu instead. */
  phoneTools?: readonly ChartTool[];
  /** This chart's own options, listed first in its More menu at every width. */
  menuTools?: readonly ChartTool[];
  /** The caller already shows a title row: put this chart's controls in it, not in a second row. */
  toolsSlot?: HTMLElement | null;
  /** Height classes for a plot that is shorter on phones. `height` then sizes only the table and the expanded view. */
  plotClassName?: string;
  /** Further table columns, after the secondary one. */
  extraColumns?: readonly string[];
  /** Share, totals and the mean/median strip. Off for rates and for rows with gaps. */
  tableStats?: boolean;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<"chart" | "table">(defaultMode);
  const [copied, setCopied] = useState(false);
  const [sort, setSort] = useState<ChartTableSortState | null>(initialSort);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [hasCanvas, setHasCanvas] = useState(false);
  const inlinePlotRef = useRef<HTMLDivElement | null>(null);
  const modalPlotRef = useRef<HTMLDivElement | null>(null);

  const hasTable = Boolean(tableRows && tableRows.length > 0);
  const canExportRankedPng = Boolean(
    (rankedRows && rankedRows.length > 0) || hasTable,
  );
  const canSavePng = hasCanvas || canExportRankedPng;
  const hasSecondary = Boolean(
    secondaryHeader && tableRows?.some((r) => r.secondary != null && r.secondary !== ""),
  );

  const sortedRows = useMemo(
    () => (tableRows ? sortChartTableRows(tableRows, sort) : []),
    [tableRows, sort],
  );

  const { showShare, valueTotal, secondaryTotal } = useMemo(
    () =>
      analyzeChartTableTotals(
        tableStats ? (tableRows ?? []) : [],
        valueHeader,
        hasSecondary ? secondaryHeader : undefined,
      ),
    [tableRows, tableStats, valueHeader, secondaryHeader, hasSecondary],
  );

  const distributionStats = useMemo(
    () => (tableStats ? computeChartDistributionStats(tableRows ?? [], valueHeader) : null),
    [tableRows, tableStats, valueHeader],
  );

  useEffect(() => {
    if (mode !== "chart" || typeof window === "undefined") {
      setHasCanvas((prev) => (prev ? false : prev));
      return;
    }
    const container = expanded ? modalPlotRef.current : inlinePlotRef.current;
    if (!container) {
      setHasCanvas((prev) => (prev ? false : prev));
      return;
    }
    const syncCanvas = () => {
      const found = Boolean(container.querySelector("canvas"));
      setHasCanvas((prev) => (prev === found ? prev : found));
    };
    syncCanvas();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(syncCanvas);
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [mode, expanded]);

  useEffect(() => {
    if (!expanded || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [expanded]);

  const switchMode = (next: "chart" | "table") => {
    setMode(next);
    onModeChange?.(next);
  };

  const toggleSort = (column: ChartTableSortColumn) => {
    setSort((prev) => nextChartTableSort(prev, column));
  };

  const ariaSortFor = (
    column: ChartTableSortColumn,
  ): "ascending" | "descending" | "none" => {
    if (sort?.column !== column) return "none";
    return sort.direction === "asc" ? "ascending" : "descending";
  };

  /** Header row, then every row as shown, for copying and for CSV with extra columns. */
  const tableCells = (): Array<Array<string | number>> => [
    [
      categoryHeader,
      valueHeader,
      ...(showShare ? ["Share"] : []),
      ...(hasSecondary ? [secondaryHeader!] : []),
      ...extraColumns,
    ],
    ...sortedRows.map((r) => {
      const shareStr =
        showShare && typeof r.value === "number" && valueTotal > 0
          ? `${((r.value / valueTotal) * 100).toFixed(1)}%`
          : "";
      return [
        r.label,
        r.value,
        ...(showShare ? [shareStr] : []),
        ...(hasSecondary ? [r.secondary ?? ""] : []),
        ...extraColumns.map((_, i) => r.extra?.[i] ?? ""),
      ];
    }),
  ];

  const copyTable = async () => {
    if (!sortedRows.length) return;
    const body = tableCells().map((row) =>
      row.map((c) => String(c).replace(/\t|\r|\n/g, " ")).join("\t"),
    );
    try {
      await navigator.clipboard.writeText(body.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };

  const downloadCsv = () => {
    if (!sortedRows.length || typeof document === "undefined") return;
    const csv = extraColumns.length
      ? tableCells()
          .map((row) => row.map(escapeCsvCell).join(","))
          .join("\n")
      : buildChartTableCsv({
      rows: sortedRows,
      categoryHeader,
      valueHeader,
      secondaryHeader,
      hasSecondary,
      showShare,
      valueTotal,
      secondaryTotal,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyChartFilename(title)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const savePng = () => {
    if (typeof document === "undefined") return;
    const container = expanded ? modalPlotRef.current : inlinePlotRef.current;
    const canvas = container?.querySelector("canvas");
    if (canvas) {
      const dataUrl = exportChartCanvasPng(canvas, title);
      if (!dataUrl) return;
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${slugifyChartFilename(title)}.png`;
      a.click();
      return;
    }

    const cardRows: RankedBarCardRow[] =
      rankedRows && rankedRows.length > 0
        ? [...rankedRows]
        : sortedRows.map((r) => {
            const numericVal =
              typeof r.value === "number"
                ? r.value
                : Number(String(r.value).replace(/[^0-9.-]/g, ""));
            const safeVal = Number.isFinite(numericVal) ? numericVal : 0;
            return {
              label: r.label,
              value: safeVal,
              valueFormatted:
                typeof r.value === "number"
                  ? r.value.toLocaleString("en-US")
                  : String(r.value),
              sharePct:
                showShare && typeof r.value === "number" && valueTotal > 0
                  ? (r.value / valueTotal) * 100
                  : null,
              secondary:
                r.secondary != null && r.secondary !== ""
                  ? String(r.secondary)
                  : null,
            };
          });
    if (cardRows.length === 0) return;

    const auth = useAuthStore.getState();
    const resolvedBrand =
      brandName ??
      auth.tenantMeta?.requestUrlName ??
      auth.tenantSlug ??
      undefined;
    const resolvedLogo = brandLogoUrl ?? auth.tenantMeta?.logo ?? undefined;

    void downloadBrandedCard({
      kind: "ranked-bars",
      title,
      subtitle:
        subtitle ??
        `${valueHeader} · ${cardRows.length} ${categoryHeader.toLowerCase()}${cardRows.length === 1 ? "" : "s"}`,
      valueHeader,
      rows: cardRows,
      total: showShare ? valueTotal : null,
      nonAdditive: !showShare,
      brandName: resolvedBrand,
      brandLogoUrl: resolvedLogo,
      fileSlug: slugifyChartFilename(title),
    });
  };

  const renderDistributionStrip = () => {
    if (!distributionStats) return null;
    return (
      <div
        data-testid="chart-distribution-strip"
        className="mb-2 rounded-lg px-3 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tab-num"
        style={{
          background: "var(--spark-surface-2)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
          color: "var(--spark-text-meta)",
        }}
      >
        {distributionStats.mean != null ? (
          <span>
            Mean{" "}
            <strong style={{ color: "var(--spark-text)" }}>
              {formatDistributionStatValue(distributionStats.mean, valueHeader)}
            </strong>
          </span>
        ) : null}
        <span>
          Median{" "}
          <strong style={{ color: "var(--spark-text)" }}>
            {formatDistributionStatValue(distributionStats.median, valueHeader)}
          </strong>
        </span>
        <span className="truncate max-w-[260px]" title={`${distributionStats.peakLabel} (${formatDistributionStatValue(distributionStats.peakValue, valueHeader)})`}>
          Peak{" "}
          <strong style={{ color: "var(--spark-text)" }}>
            {distributionStats.peakLabel} (
            {formatDistributionStatValue(
              distributionStats.peakValue,
              valueHeader,
            )}
            )
          </strong>
        </span>
        {distributionStats.top3SharePct != null ? (
          <span>
            Top-3{" "}
            <strong style={{ color: "var(--spark-text)" }}>
              {distributionStats.top3SharePct.toFixed(1)}%
            </strong>
          </span>
        ) : null}
      </div>
    );
  };

  const inCallerRow = toolsSlot !== undefined;

  const renderControls = (inModal: boolean) => {
    const tableInMenu = inCallerRow && !inModal;
    const viewAction = mode === "chart" ? headerAction : null;
    const tools: ChartTool[] = [
      ...(inModal ? NO_TOOLS : menuTools),
      ...phoneTools.map((tool) => ({ ...tool, phoneOnly: true })),
    ];
    if (hasTable) {
      tools.push({
        key: "view",
        label: mode === "chart" ? "Show table" : "Show chart",
        icon: <Table2 size={13.5} strokeWidth={1.75} />,
        onSelect: () => switchMode(mode === "chart" ? "table" : "chart"),
        phoneOnly: !tableInMenu,
      });
    }
    if (canSavePng) {
      tools.push({
        key: "png",
        label: "Save PNG",
        icon: <ImageDown size={13.5} strokeWidth={1.75} />,
        onSelect: savePng,
        ariaLabel: `Save ${title} as PNG`,
        testId: "chart-save-png-btn",
      });
    }
    if (hasTable) {
      tools.push(
        {
          key: "copy",
          label: copied ? "Copied" : "Copy rows",
          icon: copied ? (
            <Check size={13.5} strokeWidth={2} />
          ) : (
            <Copy size={13.5} strokeWidth={1.75} />
          ),
          onSelect: () => void copyTable(),
          keepOpen: true,
        },
        {
          key: "csv",
          label: "CSV",
          icon: <Download size={13.5} strokeWidth={1.75} />,
          onSelect: downloadCsv,
        },
      );
    }
    if (!inModal && expandable) {
      tools.push({
        key: "expand",
        label: "Expand",
        icon: <Maximize2 size={13.5} strokeWidth={1.75} />,
        onSelect: () => setExpanded(true),
      });
    }

    return (
      <div className="flex items-center gap-1.5 flex-wrap shrink-0 print:hidden">
        {viewAction ? <div className="max-sm:hidden">{viewAction}</div> : null}
        {hasTable && !tableInMenu ? (
          <div className="pill-group max-sm:!hidden" role="group" aria-label={`${title} view`}>
            <button
              type="button"
              onClick={() => switchMode("chart")}
              className={`pill-btn ${mode === "chart" ? "on" : ""}`}
            >
              Chart
            </button>
            <button
              type="button"
              onClick={() => switchMode("table")}
              className={`pill-btn ${mode === "table" ? "on" : ""}`}
            >
              Table
            </button>
          </div>
        ) : null}
        {tools.length > 0 ? (
          <ChartToolsMenu title={title} tools={tools} phoneExtra={viewAction} />
        ) : null}
        {inModal ? (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label={`Close ${title} expanded view`}
            className="px-2 py-1 rounded-md text-xs font-medium transition inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
              background: "transparent",
            }}
          >
            <X size={13} strokeWidth={1.75} aria-hidden />
            <span>Close</span>
          </button>
        ) : null}
      </div>
    );
  };

  const renderTable = (inModal: boolean) => (
    <div>
      {renderDistributionStrip()}
      <div
        className="overflow-x-auto overflow-y-auto rounded-lg"
        style={{
          maxHeight: inModal ? "65vh" : Math.max(height, 220),
          border: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
      <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr
            className="sticky top-0 z-[2]"
            style={{
              borderBottom: "1px solid var(--spark-border)",
              background: "var(--spark-surface-2)",
            }}
          >
            <th
              scope="col"
              aria-sort={ariaSortFor("label")}
              className="text-left font-medium py-2 px-3"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <button
                type="button"
                onClick={() => toggleSort("label")}
                className="inline-flex items-center gap-1 font-medium cursor-pointer transition-colors hover:text-[var(--spark-text)]"
                style={{
                  color:
                    sort?.column === "label"
                      ? "var(--spark-text)"
                      : "var(--spark-text-meta)",
                }}
              >
                <span>{categoryHeader}</span>
                <SortGlyph column="label" sort={sort} />
              </button>
            </th>
            <th
              scope="col"
              aria-sort={ariaSortFor("value")}
              className="text-right font-medium py-2 px-3 whitespace-nowrap"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <button
                type="button"
                onClick={() => toggleSort("value")}
                className="inline-flex items-center justify-end gap-1 font-medium cursor-pointer transition-colors hover:text-[var(--spark-text)]"
                style={{
                  color:
                    sort?.column === "value"
                      ? "var(--spark-text)"
                      : "var(--spark-text-meta)",
                }}
              >
                <span>{valueHeader}</span>
                <SortGlyph column="value" sort={sort} />
              </button>
            </th>
            {showShare ? (
              <th
                scope="col"
                className="text-right font-medium py-2 px-3 whitespace-nowrap"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Share
              </th>
            ) : null}
            {hasSecondary ? (
              <th
                scope="col"
                aria-sort={ariaSortFor("secondary")}
                className="text-right font-medium py-2 px-3 whitespace-nowrap"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("secondary")}
                  className="inline-flex items-center justify-end gap-1 font-medium cursor-pointer transition-colors hover:text-[var(--spark-text)]"
                  style={{
                    color:
                      sort?.column === "secondary"
                        ? "var(--spark-text)"
                        : "var(--spark-text-meta)",
                  }}
                >
                  <span>{secondaryHeader}</span>
                  <SortGlyph column="secondary" sort={sort} />
                </button>
              </th>
            ) : null}
            {extraColumns.map((header) => (
              <th
                key={header}
                scope="col"
                className="text-right font-medium py-2 px-3 whitespace-nowrap"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((r, idx) => {
            const sharePct =
              showShare && typeof r.value === "number" && valueTotal > 0
                ? (r.value / valueTotal) * 100
                : 0;
            return (
              <tr
                key={`${idx}-${r.label}`}
                style={
                  idx > 0
                    ? { borderTop: "1px solid var(--spark-hairline)" }
                    : undefined
                }
              >
                <td
                  className={`py-1.5 px-3 font-medium ${
                    inModal ? "break-words" : "truncate max-w-[240px]"
                  }`}
                  style={{ color: "var(--spark-text)" }}
                  title={r.label}
                >
                  {r.label}
                </td>
                <td
                  className="py-1.5 px-3 text-right tab-num font-semibold whitespace-nowrap"
                  style={{ color: "var(--spark-text)" }}
                >
                  {typeof r.value === "number" ? (
                    r.value.toLocaleString("en-US")
                  ) : r.value === "" && r.emptyNote ? (
                    <span className="font-medium" style={{ color: "var(--spark-text-meta)" }}>
                      {r.emptyNote}
                    </span>
                  ) : (
                    r.value
                  )}
                </td>
                {showShare ? (
                  <td className="py-1.5 px-3 text-right tab-num whitespace-nowrap w-[92px]">
                    <div className="relative inline-flex w-full items-center justify-end px-1.5 py-0.5 rounded-[4px] overflow-hidden">
                      {sharePct > 0 ? (
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-y-0 right-0 rounded-[4px]"
                          style={{
                            width: `${Math.min(100, Math.max(4, sharePct))}%`,
                            background: "rgba(var(--spark-ink-rgb), 0.14)",
                          }}
                        />
                      ) : null}
                      <span
                        className="relative z-[1] text-xs font-medium"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {sharePct.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                ) : null}
                {hasSecondary ? (
                  <td
                    className={`py-1.5 px-3 text-right tab-num ${
                      inModal ? "whitespace-normal" : "whitespace-nowrap"
                    }`}
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {typeof r.secondary === "number"
                      ? r.secondary.toLocaleString("en-US")
                      : (r.secondary ?? "—")}
                  </td>
                ) : null}
                {extraColumns.map((header, i) => {
                  const cell = r.extra?.[i];
                  return (
                    <td
                      key={header}
                      className="py-1.5 px-3 text-right tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {typeof cell === "number" ? cell.toLocaleString("en-US") : (cell ?? "—")}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {showShare ? (
          <tfoot>
            <tr
              className="sticky bottom-0 z-[2] tab-num font-semibold"
              style={{
                background: "var(--spark-surface-2)",
                borderTop: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <td className="py-2 px-3 text-left">Total</td>
              <td className="py-2 px-3 text-right whitespace-nowrap">
                {valueTotal.toLocaleString("en-US")}
              </td>
              <td
                className="py-2 px-3 text-right whitespace-nowrap text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                100%
              </td>
              {hasSecondary ? (
                <td
                  className="py-2 px-3 text-right whitespace-nowrap"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {secondaryTotal != null
                    ? secondaryTotal.toLocaleString("en-US")
                    : "—"}
                </td>
              ) : null}
            </tr>
          </tfoot>
        ) : null}
      </table>
      </div>
    </div>
  );

  const modalNode = expanded ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => setExpanded(false)}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{
        background: "rgba(0, 0, 0, 0.62)",
        backdropFilter: "blur(2px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl p-5 sm:p-6 overflow-hidden"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-3)",
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-3 flex-wrap">
          <h3
            className="display text-base sm:text-lg font-semibold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            {title}
          </h3>
          {renderControls(true)}
        </div>
        {headline ? <div className="mb-3">{headline}</div> : null}
        {hasTable && mode === "table" ? (
          renderTable(true)
        ) : (
          <>
            {renderDistributionStrip()}
            <div
              ref={modalPlotRef}
              className={`relative w-full ${autoHeight ? "overflow-y-auto max-h-[65vh]" : ""}`.trim()}
              style={
                autoHeight
                  ? undefined
                  : { height: Math.min(540, Math.max(height * 1.65, 360)) }
              }
              onMouseLeave={onPlotMouseLeave}
            >
              {children}
            </div>
          </>
        )}
      </div>
    </div>
  ) : null;

  return (
    <figure className="m-0">
      {inCallerRow ? (
        <>
          <figcaption className="sr-only">{title}</figcaption>
          {toolsSlot ? createPortal(renderControls(false), toolsSlot) : null}
        </>
      ) : (
        <div className="mb-1.5 flex items-center justify-between gap-x-2 gap-y-1.5 flex-wrap">
          <figcaption
            className="text-[13px] font-medium min-w-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {title}
          </figcaption>
          {headerAction || hasTable || expandable || canSavePng || phoneTools.length > 0 || menuTools.length > 0 ? renderControls(false) : null}
        </div>
      )}

      {headline ? <div className="mb-2">{headline}</div> : null}

      {hasTable && mode === "table" ? (
        renderTable(false)
      ) : expanded ? (
        <div
          className={`relative w-full rounded-lg ${plotClassName ?? ""}`.trim()}
          style={{
            height: plotClassName ? undefined : height,
            background: "rgba(var(--spark-ink-rgb), 0.025)",
          }}
          aria-hidden
        />
      ) : (
        <div
          ref={inlinePlotRef}
          className={`relative w-full ${autoHeight ? "min-h-[64px]" : (plotClassName ?? "")}`.trim()}
          style={autoHeight || plotClassName ? undefined : { height }}
          onMouseLeave={onPlotMouseLeave}
        >
          {children}
        </div>
      )}

      {modalNode
        ? typeof document !== "undefined"
          ? createPortal(modalNode, document.body)
          : modalNode
        : null}
    </figure>
  );
}

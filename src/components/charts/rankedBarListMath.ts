export type RankedDisplayMode = "absolute" | "relative";

export interface RankedBarListInputRow {
  key: string;
  label: string;
  value: number;
  quiet?: boolean;
  venue?: boolean;
  sublabel?: string;
  href?: string | null;
  /** Second figure to show instead of the row's share ("41 per demo"). */
  secondaryText?: string | null;
}

export interface ComputedRankedBarItem extends RankedBarListInputRow {
  /** Proportional horizontal background bar width (0–100%). */
  fillPct: number;
  /** Share of total (0–100, 1 decimal), or null when non-additive (e.g. averages). */
  sharePct: number | null;
  /** Formatted count string (e.g. "1,284"). */
  countText: string;
  /** Formatted share string (e.g. "28.4%"), or null when non-additive. */
  shareText: string | null;
  /** Primary right-aligned value according to display mode. */
  primaryText: string;
  /** Secondary right-aligned value according to display mode. */
  secondaryText: string | null;
  /** Whether this row is the #1 non-context leader. */
  isLeader: boolean;
}

/**
 * Pure math shaping for HTML ranked bar-list rows.
 * Computes proportional background fill widths and aligned tabular count / % share labels
 * for both `# Absolute` and `% Relative` modes.
 */
export function computeRankedBarItems(
  rows: ReadonlyArray<RankedBarListInputRow>,
  opts: {
    total?: number;
    mode: RankedDisplayMode;
    nonAdditive?: boolean;
    formatValue?: (n: number) => string;
  },
): ComputedRankedBarItem[] {
  const {
    total,
    mode,
    nonAdditive = false,
    formatValue = (n: number) => Math.round(n).toLocaleString("en-US"),
  } = opts;

  const safeVals = rows.map((r) =>
    typeof r.value === "number" && Number.isFinite(r.value) && r.value > 0
      ? r.value
      : 0,
  );
  const maxVal = safeVals.reduce((m, v) => (v > m ? v : m), 0);
  const sumVals = safeVals.reduce((s, v) => s + v, 0);
  const denom =
    typeof total === "number" && Number.isFinite(total) && total > 0
      ? Math.max(total, sumVals)
      : sumVals;

  let topRankedVal = -1;
  rows.forEach((r, idx) => {
    if (!r.quiet && safeVals[idx] > topRankedVal) {
      topRankedVal = safeVals[idx];
    }
  });

  return rows.map((row, idx) => {
    const val = safeVals[idx];
    const sharePct =
      !nonAdditive && denom > 0
        ? Math.round((val / denom) * 1000) / 10
        : null;
    const fillPct =
      val <= 0
        ? 0
        : mode === "relative" && !nonAdditive && denom > 0
          ? Math.min(100, Math.max(2, Math.round((val / denom) * 100)))
          : maxVal > 0
            ? Math.min(100, Math.max(3, Math.round((val / maxVal) * 100)))
            : 0;

    const countText = formatValue(val);
    const shareText = sharePct != null ? `${sharePct.toFixed(1)}%` : null;
    const effectiveMode: RankedDisplayMode = nonAdditive ? "absolute" : mode;
    const primaryText =
      effectiveMode === "relative" && shareText != null ? shareText : countText;
    const secondaryText =
      row.secondaryText !== undefined
        ? row.secondaryText
        : effectiveMode === "relative"
          ? countText
          : shareText;
    const isLeader = !row.quiet && topRankedVal > 0 && val === topRankedVal;

    return {
      ...row,
      fillPct,
      sharePct,
      countText,
      shareText,
      primaryText,
      secondaryText,
      isLeader,
    };
  });
}

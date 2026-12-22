/** Pure helpers for budget pacing UI — kept free of Relay so Vitest can
 * exercise them without `__generated__` artifacts. */

import { isUnknownGroup } from "@/utils/unknownGroup";

/**
 * False while any past visit has no labor cost: spend is then receipts only,
 * so every figure divided by it must stay hidden.
 *
 * CONNECT HERE: add `laborMissingVisits` to `RoiPacingPageQuery` once the
 * schema has it. Until then it is undefined and this returns true.
 */
export function laborCostsComplete(
  pacing:
    | { readonly visitCount: number; readonly laborMissingVisits?: number | null }
    | null
    | undefined,
): boolean {
  return (pacing?.laborMissingVisits ?? 0) === 0;
}

export type PaceStatus =
  | "on_track"
  | "under_booked"
  | "over_booked"
  | "no_target"
  | string;

export function formatPaceMoney(raw: string | null | undefined): string {
  if (raw == null || raw === "") return "—";
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(raw);
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

export function formatPaceRate(raw: string | null | undefined): string {
  if (raw == null || raw === "") return "—";
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(raw);
  return n.toFixed(2);
}

export function paceStatusLabel(status: PaceStatus): string {
  switch (status) {
    case "under_booked":
      return "Under-booked";
    case "over_booked":
      return "Over-booked";
    case "on_track":
      return "On track";
    case "no_target":
      return "No target set";
    default:
      return status;
  }
}

export function spendBarPct(projected: number, target: number): number {
  if (!(target > 0) || !Number.isFinite(projected)) return 0;
  return Math.min(Math.max(projected / target, 0), 1.25);
}

/** Value for the monthly target input after a month/server refetch.
 * Always adopts the server target for the selected month (empty when unset)
 * so a prior month's draft cannot be saved into a newly selected month. */
export function syncedTargetEditorAmount(args: {
  selectedMonth: string;
  serverMonth: string | null | undefined;
  serverTarget: string | null | undefined;
}): string {
  const selected = (args.selectedMonth || "").slice(0, 7);
  const server = (args.serverMonth || "").slice(0, 7);
  if (server && selected && server !== selected) {
    // Query still resolving the previous month — keep blank until match.
    return "";
  }
  return args.serverTarget ?? "";
}

export function flattenAttentionRows(
  buckets: Array<{
    key: string;
    label: string;
    items: Array<{
      bucket: string;
      title: string;
      refId: string;
      actionUrl: string;
    }>;
  }>,
): Array<{ key: string; title: string; actionUrl: string; bucketLabel: string }> {
  return buckets.flatMap((b) =>
    (b.items ?? []).map((item) => ({
      key: `${item.bucket}-${item.refId}`,
      title: item.title,
      actionUrl: item.actionUrl,
      bucketLabel: b.label || item.bucket,
    })),
  );
}

export type RoiEfficiencyBasis = "units_per_dollar" | "revenue_per_dollar";

export type RoiSortColumn =
  | "groupLabel"
  | "visitCount"
  | "demoDollars"
  | "units"
  | "salesDollars"
  | "unitsPerDollar"
  | "revenuePerDollar"
  | "ntbSharePct"
  | "costPerNtbTrier";

export type RoiSortDir = "asc" | "desc";

export interface RoiLeaderboardRowLike {
  readonly groupKey: string;
  readonly groupLabel: string;
  readonly visitCount: number;
  readonly demoDollars?: string | null;
  readonly units?: number | null;
  readonly salesDollars?: string | null;
  readonly unitsPerDollar?: string | null;
  readonly revenuePerDollar?: string | null;
  readonly note?: string | null;
  readonly ntbConsumers?: number | null;
  readonly ntbSharePct?: number | null;
  readonly costPerNtbTrier?: string | null;
}

export interface MonthEndVarianceReadout {
  eomVariance: number;
  direction: "under" | "over" | "on_target";
  headline: string;
  sublabel: string;
  expectedToDate: number;
  paceDelta: number;
  paceNote: string;
}

export interface WorkspaceEfficiencyBaseline {
  activeBasis: RoiEfficiencyBasis;
  baselineAvg: number;
  unitsPerDollarAvg: number;
  revenuePerDollarAvg: number;
  maxRate: number;
}

export interface RowEfficiencyIndex {
  badgeLabel: string | null;
  tone: "positive" | "neutral" | "below";
  barPct: number;
  ratio: number | null;
}

function parseFiniteNumber(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function formatRoiGroupDisplayLabel(label: string): string {
  return isUnknownGroup(label) ? "Store not matched" : label;
}

/**
 * Computes the Projected Month-End Variance (`$X under` / `$X over target`)
 * alongside spent-to-date vs. elapsed-month pace. Returns `null` when no
 * monthly target is configured.
 */
export function computeMonthEndVarianceReadout(args: {
  targetAmount?: string | number | null;
  spentAmount?: string | number | null;
  committedAmount?: string | number | null;
  projectedAmount?: string | number | null;
  expectedSpendToDate?: string | number | null;
  elapsedDays?: number | null;
  daysInMonth?: number | null;
}): MonthEndVarianceReadout | null {
  const target = parseFiniteNumber(args.targetAmount);
  if (target == null || target <= 0) return null;

  const spent = Math.max(0, parseFiniteNumber(args.spentAmount) ?? 0);
  const committed = Math.max(0, parseFiniteNumber(args.committedAmount) ?? 0);
  const projected = Math.max(
    0,
    parseFiniteNumber(args.projectedAmount) ?? spent + committed,
  );
  const daysInMonth = Math.max(1, args.daysInMonth ?? 30);
  const elapsedDays = Math.min(
    daysInMonth,
    Math.max(0, args.elapsedDays ?? 0),
  );

  const eomVariance = projected - target;
  const absVar = Math.abs(eomVariance);
  const pctOfTarget = Math.round((absVar / target) * 100);

  let direction: MonthEndVarianceReadout["direction"] = "on_target";
  let headline = "On target";
  let sublabel = "100% allocated";
  if (eomVariance < -0.5) {
    direction = "under";
    headline = `${formatPaceMoney(String(absVar))} under target`;
    sublabel = `${pctOfTarget}% unallocated`;
  } else if (eomVariance > 0.5) {
    direction = "over";
    headline = `${formatPaceMoney(String(absVar))} over target`;
    sublabel = `+${pctOfTarget}% vs target`;
  }

  const expectedRaw = parseFiniteNumber(args.expectedSpendToDate);
  const expectedToDate =
    expectedRaw != null && expectedRaw >= 0
      ? expectedRaw
      : target * (elapsedDays / daysInMonth);
  const paceDelta = spent - expectedToDate;

  const paceDeltaCopy =
    paceDelta > 0.5
      ? `+${formatPaceMoney(String(paceDelta))} ahead of pace`
      : paceDelta < -0.5
        ? `${formatPaceMoney(String(Math.abs(paceDelta)))} under pace`
        : "right on pace";

  const paceNote = `Spent ${formatPaceMoney(String(spent))} vs. ${formatPaceMoney(String(expectedToDate))} elapsed-month pace (${paceDeltaCopy} · day ${elapsedDays} of ${daysInMonth})`;

  return {
    eomVariance,
    direction,
    headline,
    sublabel,
    expectedToDate,
    paceDelta,
    paceNote,
  };
}

/**
 * Computes weighted workspace average `Units/$` and `Rev/$` across ROI
 * leaderboard rows so each row can display an honest Efficiency Index vs. Avg.
 */
export function computeWorkspaceEfficiencyBaseline(
  rows: readonly RoiLeaderboardRowLike[],
  preferredBasis: RoiEfficiencyBasis,
): WorkspaceEfficiencyBaseline {
  let sumUnits = 0;
  let sumDemoForUnits = 0;
  let sumSales = 0;
  let sumDemoForSales = 0;

  let fallbackUnitsRateSum = 0;
  let fallbackUnitsRateCount = 0;
  let fallbackRevRateSum = 0;
  let fallbackRevRateCount = 0;

  for (const r of rows) {
    const demo = parseFiniteNumber(r.demoDollars);
    const units = parseFiniteNumber(r.units);
    const sales = parseFiniteNumber(r.salesDollars);
    const upd = parseFiniteNumber(r.unitsPerDollar);
    const rpd = parseFiniteNumber(r.revenuePerDollar);

    if (demo != null && demo > 0 && units != null && units >= 0) {
      sumUnits += units;
      sumDemoForUnits += demo;
    }
    if (demo != null && demo > 0 && sales != null && sales >= 0) {
      sumSales += sales;
      sumDemoForSales += demo;
    }
    if (upd != null && upd > 0) {
      fallbackUnitsRateSum += upd;
      fallbackUnitsRateCount += 1;
    }
    if (rpd != null && rpd > 0) {
      fallbackRevRateSum += rpd;
      fallbackRevRateCount += 1;
    }
  }

  const unitsPerDollarAvg =
    sumDemoForUnits > 0 && sumUnits > 0
      ? sumUnits / sumDemoForUnits
      : fallbackUnitsRateCount > 0
        ? fallbackUnitsRateSum / fallbackUnitsRateCount
        : 0;
  const revenuePerDollarAvg =
    sumDemoForSales > 0 && sumSales > 0
      ? sumSales / sumDemoForSales
      : fallbackRevRateCount > 0
        ? fallbackRevRateSum / fallbackRevRateCount
        : 0;

  const activeBasis: RoiEfficiencyBasis =
    preferredBasis === "revenue_per_dollar"
      ? revenuePerDollarAvg > 0
        ? "revenue_per_dollar"
        : "units_per_dollar"
      : unitsPerDollarAvg > 0
        ? "units_per_dollar"
        : "revenue_per_dollar";

  const baselineAvg =
    activeBasis === "revenue_per_dollar"
      ? revenuePerDollarAvg
      : unitsPerDollarAvg;

  let maxRate = 0;
  for (const r of rows) {
    const val = parseFiniteNumber(
      activeBasis === "revenue_per_dollar"
        ? r.revenuePerDollar
        : r.unitsPerDollar,
    );
    if (val != null && val > maxRate) maxRate = val;
  }

  return {
    activeBasis,
    baselineAvg,
    unitsPerDollarAvg,
    revenuePerDollarAvg,
    maxRate,
  };
}

/**
 * Formats one leaderboard row's Efficiency Index vs. Workspace Avg
 * (`1.4× avg`, `1.0× avg`, `-25% vs avg`) and bar width (`0..100`).
 */
export function computeRowEfficiencyIndex(
  row: RoiLeaderboardRowLike,
  baseline: WorkspaceEfficiencyBaseline,
): RowEfficiencyIndex {
  const rowRate = parseFiniteNumber(
    baseline.activeBasis === "revenue_per_dollar"
      ? row.revenuePerDollar
      : row.unitsPerDollar,
  );
  if (rowRate == null || rowRate <= 0 || baseline.baselineAvg <= 0) {
    return { badgeLabel: null, tone: "neutral", barPct: 0, ratio: null };
  }

  const ratio = rowRate / baseline.baselineAvg;
  const barPct =
    baseline.maxRate > 0
      ? Math.min(100, Math.max(4, Math.round((rowRate / baseline.maxRate) * 100)))
      : 0;

  if (ratio >= 1.05) {
    return {
      badgeLabel: `${ratio.toFixed(1)}× avg`,
      tone: "positive",
      barPct,
      ratio,
    };
  }
  if (ratio >= 0.95) {
    return {
      badgeLabel: "1.0× avg",
      tone: "neutral",
      barPct,
      ratio,
    };
  }
  const pctDiff = Math.round((ratio - 1) * 100);
  return {
    badgeLabel: `${pctDiff}% vs avg`,
    tone: "below",
    barPct,
    ratio,
  };
}

/**
 * Filters and sorts ROI leaderboard rows across all 9 columns.
 * Missing (`null` / empty / non-finite) metric values always sort last in
 * both `asc` and `desc` order, and the unmatched group sorts below everything.
 */
export function sortAndFilterRoiLeaderboard<T extends RoiLeaderboardRowLike>(
  rows: readonly T[],
  search: string,
  sortKey: RoiSortColumn,
  sortDir: RoiSortDir,
): T[] {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? rows.filter((r) => {
        const display = formatRoiGroupDisplayLabel(r.groupLabel).toLowerCase();
        const note = (r.note ?? "").toLowerCase();
        return (
          display.includes(q) ||
          r.groupLabel.toLowerCase().includes(q) ||
          note.includes(q)
        );
      })
    : [...rows];

  const dir = sortDir === "asc" ? 1 : -1;

  const numericValueOf = (r: T, key: Exclude<RoiSortColumn, "groupLabel">): number | null => {
    switch (key) {
      case "visitCount":
        return parseFiniteNumber(r.visitCount);
      case "demoDollars":
        return parseFiniteNumber(r.demoDollars);
      case "units":
        return parseFiniteNumber(r.units);
      case "salesDollars":
        return parseFiniteNumber(r.salesDollars);
      case "unitsPerDollar":
        return parseFiniteNumber(r.unitsPerDollar);
      case "revenuePerDollar":
        return parseFiniteNumber(r.revenuePerDollar);
      case "ntbSharePct":
        return parseFiniteNumber(r.ntbSharePct);
      case "costPerNtbTrier":
        return parseFiniteNumber(r.costPerNtbTrier);
    }
  };

  filtered.sort((a, b) => {
    const unknownDiff =
      Number(isUnknownGroup(a.groupLabel)) - Number(isUnknownGroup(b.groupLabel));
    if (unknownDiff !== 0) return unknownDiff;
    if (sortKey === "groupLabel") {
      const cmp = formatRoiGroupDisplayLabel(a.groupLabel).localeCompare(
        formatRoiGroupDisplayLabel(b.groupLabel),
        undefined,
        { sensitivity: "base" },
      );
      if (cmp !== 0) return cmp * dir;
      return (b.visitCount || 0) - (a.visitCount || 0);
    }

    const av = numericValueOf(a, sortKey);
    const bv = numericValueOf(b, sortKey);
    if (av == null && bv == null) {
      return (b.visitCount || 0) - (a.visitCount || 0);
    }
    if (av == null) return 1;
    if (bv == null) return -1;
    if (av !== bv) return (av - bv) * dir;
    return (b.visitCount || 0) - (a.visitCount || 0);
  });

  return filtered;
}

/** Formats a clipboard-ready ROI & Budget Reallocation executive brief. */
export function formatRoiReallocationBrief(args: {
  month: string;
  groupBy: string;
  targetAmount?: string | null;
  spentAmount?: string | null;
  committedAmount?: string | null;
  projectedAmount?: string | null;
  expectedSpendToDate?: string | null;
  elapsedDays?: number | null;
  daysInMonth?: number | null;
  ntbSharePct?: number | null;
  costPerNtbTrier?: string | null;
  rows: readonly RoiLeaderboardRowLike[];
  baseline: WorkspaceEfficiencyBaseline;
  costsComplete?: boolean;
}): string {
  const {
    month,
    groupBy,
    targetAmount,
    spentAmount,
    committedAmount,
    projectedAmount,
    expectedSpendToDate,
    elapsedDays,
    daysInMonth,
    ntbSharePct,
    costPerNtbTrier,
    rows,
    baseline,
    costsComplete = true,
  } = args;

  const variance = computeMonthEndVarianceReadout({
    targetAmount,
    spentAmount,
    committedAmount,
    projectedAmount,
    expectedSpendToDate,
    elapsedDays,
    daysInMonth,
  });

  const groupTitle =
    groupBy === "market" ? "Market" : groupBy === "sku" ? "SKU" : "Retailer";
  const lines: string[] = [
    `Budget Pacing & ROI Reallocation Brief — ${month.slice(0, 7)} (By ${groupTitle})`,
    `Budget: Target ${formatPaceMoney(targetAmount)} · Spent ${formatPaceMoney(spentAmount)}${costsComplete ? "" : " (labor not included)"} · Committed ${formatPaceMoney(committedAmount)} · Projected ${formatPaceMoney(projectedAmount)}`,
  ];

  if (variance) {
    lines.push(
      `Projected Month-End Variance: ${variance.headline} (${variance.sublabel})`,
      `Pace: ${variance.paceNote}`,
    );
  }

  const avgParts: string[] = [];
  if (baseline.unitsPerDollarAvg > 0) {
    avgParts.push(`${baseline.unitsPerDollarAvg.toFixed(2)} units/$`);
  }
  if (baseline.revenuePerDollarAvg > 0) {
    avgParts.push(`$${baseline.revenuePerDollarAvg.toFixed(2)} rev/$`);
  }
  if (ntbSharePct != null) {
    avgParts.push(`${ntbSharePct.toFixed(1)}% NTB`);
  }
  if (costsComplete && costPerNtbTrier) {
    avgParts.push(`${formatPaceMoney(costPerNtbTrier)} / NTB trier`);
  }
  if (avgParts.length > 0) {
    lines.push(`Workspace Baseline: ${avgParts.join(" · ")}`);
  }

  if (!costsComplete) {
    lines.push("Cost figures appear once pay rates are set.");
    return lines.join("\n");
  }

  const scored = rows
    .map((r) => ({ row: r, eff: computeRowEfficiencyIndex(r, baseline) }))
    .filter((x) => x.eff.ratio != null);

  const leaders = scored
    .filter((x) => !isUnknownGroup(x.row.groupLabel))
    .filter((x) => (x.eff.ratio ?? 0) >= 1.05)
    .sort((a, b) => (b.eff.ratio ?? 0) - (a.eff.ratio ?? 0))
    .slice(0, 3);

  const laggards = [...scored]
    .filter((x) => (x.eff.ratio ?? 1) < 0.95)
    .sort((a, b) => (a.eff.ratio ?? 1) - (b.eff.ratio ?? 1))
    .slice(0, 3);

  if (leaders.length > 0) {
    lines.push("", `Scale / Rebook Leaders (${groupTitle}s above avg):`);
    for (const { row, eff } of leaders) {
      lines.push(
        `- ${formatRoiGroupDisplayLabel(row.groupLabel)} (${eff.badgeLabel}): ${row.visitCount} visits · ${formatPaceMoney(row.demoDollars)} spend · ${formatPaceRate(row.unitsPerDollar)} u/$ · ${formatPaceRate(row.revenuePerDollar)} rev/$`,
      );
    }
  }

  if (laggards.length > 0) {
    lines.push("", `Reallocate / Audit Candidates (${groupTitle}s below avg):`);
    for (const { row, eff } of laggards) {
      lines.push(
        `- ${formatRoiGroupDisplayLabel(row.groupLabel)} (${eff.badgeLabel}): ${row.visitCount} visits · ${formatPaceMoney(row.demoDollars)} spend · ${formatPaceRate(row.unitsPerDollar)} u/$ · ${formatPaceRate(row.revenuePerDollar)} rev/$`,
      );
    }
  }

  return lines.join("\n");
}

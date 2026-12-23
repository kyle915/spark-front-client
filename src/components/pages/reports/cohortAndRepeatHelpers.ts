import {
  US_STATES,
  US_STATE_CODES,
  extractStateCodeFromAddress,
} from "@/shared/usStates";

export type CohortSortKey =
  | "label"
  | "visits"
  | "uniqueStores"
  | "consumers"
  | "unitsSold"
  | "conversionPct"
  | "avgUnitsPerDemo"
  | "osaRatePct"
  | "avgShelfPrice"
  | "posLiftPct"
  | "costPerUnit";

export type CohortSortDir = "asc" | "desc";

export interface CohortRowLike {
  readonly cohortKey: string;
  readonly label: string;
  readonly visits: number;
  readonly uniqueStores: number;
  readonly consumers: number;
  readonly unitsSold: number;
  readonly conversionPct?: number | null;
  readonly avgUnitsPerDemo?: number | null;
  readonly avgConsumersPerDemo?: number | null;
  readonly osaRatePct?: number | null;
  readonly auditedVisits?: number | null;
  readonly avgShelfPrice?: number | null;
  readonly priceVariancePct?: number | null;
  readonly posLiftPct?: number | null;
  readonly demoSpend?: number | null;
  readonly costPerUnit?: number | null;
}

export interface CohortMatrixLike {
  readonly totalVisits?: number | null;
  readonly totalConsumers?: number | null;
  readonly totalUnitsSold?: number | null;
  readonly overallConversionPct?: number | null;
  readonly targetMsrp?: number | null;
  readonly rows: readonly CohortRowLike[];
}

export interface CohortBenchmarkSummary {
  cohortCount: number;
  visits: number;
  uniqueStores: number;
  consumers: number;
  unitsSold: number;
  conversionPct: number | null;
  avgUnitsPerDemo: number | null;
  osaRatePct: number | null;
  avgShelfPrice: number | null;
  priceVariancePct: number | null;
  posLiftPct: number | null;
  costPerUnit: number | null;
}

export interface RepeatBucketLike {
  readonly key: string;
  readonly label: string;
  readonly visits: number;
  readonly uniqueStores?: number | null;
  readonly consumers?: number | null;
  readonly unitsSold?: number | null;
  readonly avgConsumers?: number | null;
  readonly avgUnitsSold?: number | null;
  readonly conversionPct?: number | null;
  readonly firstTimePct?: number | null;
}

export interface OneVisitWinnerLike {
  readonly storeKey: string;
  readonly storeName: string;
  readonly address?: string | null;
  readonly city?: string | null;
  readonly state?: string | null;
  readonly retailer?: string | null;
  readonly visits?: number | null;
  readonly lastVisitDate?: string | null;
  readonly consumers?: number | null;
  readonly unitsSold: number;
  readonly conversionPct?: number | null;
}

export interface RepeatCurveLike {
  readonly totalVisits: number;
  readonly repeatStoreCount: number;
  readonly headline?: string | null;
  readonly recommendedCadence?: string | null;
  readonly sweetSpotCallout?: string | null;
  readonly byVisitOrdinal: readonly RepeatBucketLike[];
  readonly byCadence: readonly RepeatBucketLike[];
  readonly oneVisitWinners: readonly OneVisitWinnerLike[];
}

const STATE_NAME_TO_CODE = new Map<string, string>(
  US_STATES.map((s) => [s.name.toLowerCase(), s.code]),
);

const UNASSIGNED_STATE_RE =
  /^(?:unassigned|unknown|no state(?: recorded)?|other|n\/a|none|—|–|-)$/i;

/**
 * Normalizes a state or market label (e.g. `"TX"`, `"Texas"`, `"Austin, TX"`,
 * `"TX — South"`) into a 2-letter US state code for in-place Program Report
 * cross-filtering, returning `null` for unassigned/non-state labels.
 */
export function normalizeCrossFilterStateCode(
  raw: string | null | undefined,
): string | null {
  const cleaned = (raw ?? "").trim();
  if (!cleaned || UNASSIGNED_STATE_RE.test(cleaned)) return null;

  const upper = cleaned.toUpperCase();
  if (upper.length === 2 && US_STATE_CODES.has(upper)) {
    return upper;
  }

  const byFullName = STATE_NAME_TO_CODE.get(cleaned.toLowerCase());
  if (byFullName) return byFullName;

  const fromAddr = extractStateCodeFromAddress(cleaned);
  if (fromAddr) return fromAddr;

  const leadingCode = /^([A-Za-z]{2})(?:\s*[-–—:,/]\s*|\s+)/.exec(cleaned);
  if (leadingCode) {
    const code = leadingCode[1].toUpperCase();
    if (US_STATE_CODES.has(code)) return code;
  }

  return null;
}

/**
 * Strips the category prefix from `tenantSkuPulse` labels such as
 * `"Iced Tea — Rest-in-Peach"` -> `"Rest-in-Peach"` so `skuFocus` and
 * Flavor & SKU Scorecard links match the clean catalog SKU name.
 */
export function extractCleanSkuFocusName(
  pulseLabel: string | null | undefined,
): string {
  const cleaned = (pulseLabel ?? "").trim();
  if (!cleaned) return "";
  const sepIdx = cleaned.indexOf(" — ");
  if (sepIdx >= 0) {
    const after = cleaned.slice(sepIdx + 3).trim();
    if (after) return after;
  }
  return cleaned;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * Filters and sorts Cohort Matrix rows across all 11 columns.
 * Missing (`null` / `undefined` / `NaN`) metric values always sink to the
 * bottom in both `asc` and `desc` order so unmeasured rows never look like #1.
 */
export function sortAndFilterCohortRows<T extends CohortRowLike>(
  rows: readonly T[],
  search: string,
  sortKey: CohortSortKey,
  sortDir: CohortSortDir,
): T[] {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? rows.filter(
        (r) =>
          r.label.toLowerCase().includes(q) ||
          r.cohortKey.toLowerCase().includes(q),
      )
    : [...rows];

  const dir = sortDir === "asc" ? 1 : -1;

  filtered.sort((a, b) => {
    if (sortKey === "label") {
      const cmp = a.label.localeCompare(b.label, undefined, {
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp * dir;
      return b.visits - a.visits;
    }

    const av = a[sortKey];
    const bv = b[sortKey];
    const aValid = typeof av === "number" && Number.isFinite(av);
    const bValid = typeof bv === "number" && Number.isFinite(bv);

    if (!aValid && !bValid) {
      return b.visits - a.visits || a.label.localeCompare(b.label);
    }
    if (!aValid) return 1;
    if (!bValid) return -1;

    if (av !== bv) return (av - bv) * dir;
    return b.visits - a.visits || a.label.localeCompare(b.label);
  });

  return filtered;
}

/**
 * Computes a weighted `Program Benchmark & Totals` summary row across cohort
 * rows (never a naive average-of-averages).
 */
export function computeCohortBenchmarkSummary(
  matrix: CohortMatrixLike,
): CohortBenchmarkSummary {
  const rows = matrix.rows ?? [];
  let sumVisits = 0;
  let sumStores = 0;
  let sumConsumers = 0;
  let sumUnits = 0;

  let osaWeighted = 0;
  let osaWeight = 0;

  let priceWeighted = 0;
  let priceWeight = 0;

  let posLiftWeighted = 0;
  let posLiftWeight = 0;

  let spendSum = 0;
  let unitsWithSpend = 0;
  let fallbackCpuWeighted = 0;
  let fallbackCpuUnits = 0;

  for (const r of rows) {
    const visits = Math.max(0, r.visits || 0);
    const units = Math.max(0, r.unitsSold || 0);
    sumVisits += visits;
    sumStores += Math.max(0, r.uniqueStores || 0);
    sumConsumers += Math.max(0, r.consumers || 0);
    sumUnits += units;

    const auditWeight =
      typeof r.auditedVisits === "number" && r.auditedVisits > 0
        ? r.auditedVisits
        : Math.max(1, visits);

    if (typeof r.osaRatePct === "number" && Number.isFinite(r.osaRatePct)) {
      osaWeighted += r.osaRatePct * auditWeight;
      osaWeight += auditWeight;
    }

    if (
      typeof r.avgShelfPrice === "number" &&
      Number.isFinite(r.avgShelfPrice) &&
      r.avgShelfPrice > 0
    ) {
      priceWeighted += r.avgShelfPrice * auditWeight;
      priceWeight += auditWeight;
    }

    if (typeof r.posLiftPct === "number" && Number.isFinite(r.posLiftPct)) {
      const w = Math.max(1, visits);
      posLiftWeighted += r.posLiftPct * w;
      posLiftWeight += w;
    }

    if (
      typeof r.demoSpend === "number" &&
      Number.isFinite(r.demoSpend) &&
      r.demoSpend > 0 &&
      units > 0
    ) {
      spendSum += r.demoSpend;
      unitsWithSpend += units;
    } else if (
      typeof r.costPerUnit === "number" &&
      Number.isFinite(r.costPerUnit) &&
      r.costPerUnit > 0 &&
      units > 0
    ) {
      fallbackCpuWeighted += r.costPerUnit * units;
      fallbackCpuUnits += units;
    }
  }

  const visits =
    typeof matrix.totalVisits === "number" && matrix.totalVisits > 0
      ? matrix.totalVisits
      : sumVisits;
  const consumers =
    typeof matrix.totalConsumers === "number" && matrix.totalConsumers > 0
      ? matrix.totalConsumers
      : sumConsumers;
  const unitsSold =
    typeof matrix.totalUnitsSold === "number" && matrix.totalUnitsSold > 0
      ? matrix.totalUnitsSold
      : sumUnits;

  const conversionPct =
    typeof matrix.overallConversionPct === "number" &&
    Number.isFinite(matrix.overallConversionPct)
      ? round1(matrix.overallConversionPct)
      : consumers > 0 && unitsSold > 0
        ? round1((unitsSold / consumers) * 100)
        : null;

  const avgUnitsPerDemo = visits > 0 ? round1(unitsSold / visits) : null;
  const osaRatePct = osaWeight > 0 ? round1(osaWeighted / osaWeight) : null;
  const avgShelfPrice =
    priceWeight > 0 ? round2(priceWeighted / priceWeight) : null;
  const targetMsrp =
    typeof matrix.targetMsrp === "number" && matrix.targetMsrp > 0
      ? matrix.targetMsrp
      : null;
  const priceVariancePct =
    avgShelfPrice != null && targetMsrp != null
      ? round1(((avgShelfPrice - targetMsrp) / targetMsrp) * 100)
      : null;
  const posLiftPct =
    posLiftWeight > 0 ? round1(posLiftWeighted / posLiftWeight) : null;
  const costPerUnit =
    unitsWithSpend > 0
      ? round2(spendSum / unitsWithSpend)
      : fallbackCpuUnits > 0
        ? round2(fallbackCpuWeighted / fallbackCpuUnits)
        : null;

  return {
    cohortCount: rows.length,
    visits,
    uniqueStores: sumStores,
    consumers,
    unitsSold,
    conversionPct,
    avgUnitsPerDemo,
    osaRatePct,
    avgShelfPrice,
    priceVariancePct,
    posLiftPct,
    costPerUnit,
  };
}

/** Formula-injection-safe CSV cell encoder. */
export function escapeCsvFormulaCell(
  v: string | number | null | undefined,
): string {
  const s = v == null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Builds a formula-safe CSV covering Visit Ordinals, Cadence Gaps, and 1-Visit Winners. */
export function buildRepeatCurveCsv(curve: RepeatCurveLike): string {
  const headers = [
    "Section",
    "Bucket / Store",
    "State",
    "Retailer",
    "Demos / Visits",
    "Unique Stores",
    "Consumers Sampled",
    "Units Sold",
    "Avg Units / Demo",
    "Conversion %",
    "First-Time %",
    "Last Demo Date",
  ];

  const rows: Array<Array<string | number | null | undefined>> = [];

  for (const b of curve.byVisitOrdinal) {
    rows.push([
      "Visit Ordinal",
      b.label,
      "",
      "",
      b.visits,
      b.uniqueStores ?? "",
      b.consumers ?? "",
      b.unitsSold ?? "",
      b.avgUnitsSold != null ? b.avgUnitsSold.toFixed(1) : "",
      b.conversionPct != null ? b.conversionPct : "",
      b.firstTimePct != null ? b.firstTimePct : "",
      "",
    ]);
  }

  for (const c of curve.byCadence) {
    rows.push([
      "Weeks between demos",
      c.label,
      "",
      "",
      c.visits,
      c.uniqueStores ?? "",
      c.consumers ?? "",
      c.unitsSold ?? "",
      c.avgUnitsSold != null ? c.avgUnitsSold.toFixed(1) : "",
      c.conversionPct != null ? c.conversionPct : "",
      c.firstTimePct != null ? c.firstTimePct : "",
      "",
    ]);
  }

  for (const w of curve.oneVisitWinners) {
    rows.push([
      "1-Visit Winner",
      w.storeName,
      w.state ?? "",
      w.retailer ?? "",
      w.visits ?? 1,
      1,
      w.consumers ?? "",
      w.unitsSold,
      "",
      w.conversionPct != null ? w.conversionPct : "",
      "",
      w.lastVisitDate ?? "",
    ]);
  }

  return [
    headers.map(escapeCsvFormulaCell).join(","),
    ...rows.map((r) => r.map(escapeCsvFormulaCell).join(",")),
  ].join("\n");
}

/** What one row of the comparison is: "retailer" or "market". */
export const cohortNoun = (groupBy: "retailer" | "market", count: number): string =>
  `${groupBy}${count === 1 ? "" : "s"}`;

/** Builds an executive Cohort Benchmark & Repeat-Demo Cadence brief for clipboard copy. */
export function formatCohortAndCadenceBrief(args: {
  startDate: string;
  endDate: string;
  groupBy: "retailer" | "market";
  matrix?: CohortMatrixLike | null;
  curve?: RepeatCurveLike | null;
}): string {
  const { startDate, endDate, groupBy, matrix, curve } = args;
  const lines: string[] = [
    `Cohort & Repeat-Visit Performance Brief (${startDate} to ${endDate})`,
  ];

  if (matrix && matrix.rows.length > 0) {
    const bench = computeCohortBenchmarkSummary(matrix);
    const noun = cohortNoun(groupBy, bench.cohortCount);
    const benchParts = [
      `${bench.cohortCount} ${noun}`,
      `${bench.visits.toLocaleString("en-US")} demos`,
      `${bench.consumers.toLocaleString("en-US")} sampled`,
      `${bench.unitsSold.toLocaleString("en-US")} units sold`,
    ];
    if (bench.conversionPct != null) {
      benchParts.push(`${bench.conversionPct}% conv`);
    }
    if (bench.avgUnitsPerDemo != null) {
      benchParts.push(`${bench.avgUnitsPerDemo.toFixed(1)} u/demo`);
    }
    if (bench.osaRatePct != null) {
      benchParts.push(`${bench.osaRatePct}% OSA`);
    }
    if (bench.posLiftPct != null) {
      benchParts.push(
        `${bench.posLiftPct > 0 ? "+" : ""}${bench.posLiftPct}% POS lift`,
      );
    }
    if (bench.costPerUnit != null) {
      benchParts.push(`$${bench.costPerUnit.toFixed(2)}/unit`);
    }

    lines.push("", `Program Benchmark: ${benchParts.join(" · ")}`);

    const topPerformers = sortAndFilterCohortRows(
      matrix.rows,
      "",
      "unitsSold",
      "desc",
    ).slice(0, 3);
    if (topPerformers.length > 0) {
      lines.push(
        `Top ${groupBy === "market" ? "Markets" : "Retailers"}:`,
      );
      for (const r of topPerformers) {
        const metrics = [
          `${r.unitsSold.toLocaleString("en-US")} units across ${r.visits} demos`,
        ];
        if (r.conversionPct != null) metrics.push(`${r.conversionPct}% conv`);
        if (r.osaRatePct != null) metrics.push(`${r.osaRatePct}% OSA`);
        if (r.posLiftPct != null) {
          metrics.push(`${r.posLiftPct > 0 ? "+" : ""}${r.posLiftPct}% POS lift`);
        }
        if (r.costPerUnit != null) {
          metrics.push(`$${r.costPerUnit.toFixed(2)}/unit`);
        }
        lines.push(`- ${r.label}: ${metrics.join(" · ")}`);
      }
    }
  }

  if (curve && curve.byVisitOrdinal.length > 0) {
    lines.push(
      "",
      `Repeat-Visit Curve (${curve.repeatStoreCount} repeat stores · ${curve.totalVisits} demos):`,
    );
    if (curve.sweetSpotCallout || curve.headline) {
      lines.push(`- Sweet Spot: ${curve.sweetSpotCallout || curve.headline}`);
    }
    if (curve.recommendedCadence) {
      lines.push(`- When to go back: ${curve.recommendedCadence}`);
    }
    const ordinalSummary = curve.byVisitOrdinal
      .map((b) => {
        const demos = `${b.visits} ${b.visits === 1 ? "demo" : "demos"}`;
        const stat =
          b.conversionPct != null
            ? `${b.conversionPct}% conv, `
            : b.avgUnitsSold != null
              ? `${b.avgUnitsSold.toFixed(1)} u/demo, `
              : "";
        return `${b.label} (${stat}${demos})`;
      })
      .join(" → ");
    if (ordinalSummary) {
      lines.push(`- Trajectory: ${ordinalSummary}`);
    }
    if (curve.oneVisitWinners.length > 0) {
      const winnerNames = curve.oneVisitWinners
        .slice(0, 5)
        .map((w) => {
          const loc = w.state ? ` (${w.state})` : "";
          const stat =
            w.conversionPct != null
              ? `${w.conversionPct}% conv`
              : `${w.unitsSold}u`;
          return `${w.storeName}${loc} — ${stat}`;
        })
        .join("; ");
      lines.push(
        `- Top 1-Visit Winners to Rebook (${curve.oneVisitWinners.length} total): ${winnerNames}`,
      );
    }
  }

  return lines.join("\n");
}

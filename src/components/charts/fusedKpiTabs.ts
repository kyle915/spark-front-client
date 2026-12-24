import type { ReactNode } from "react";
import type { KpiDirection } from "@/motion/StudioKpiCard";

export interface FusedKpiDelta {
  direction: KpiDirection;
  label: string;
  sublabel?: string;
  /** The change as a sentence ("Up 22% from 4,632 in the prior 30 days"), for the tooltip and screen readers. */
  explanation?: string;
  /** The earlier value ("1,204"), printed after the badge as "from 1,204". */
  previousText?: string;
}

export interface FusedKpiTabItem {
  key: string;
  label: string;
  figure: ReactNode;
  delta?: FusedKpiDelta | null;
  note?: ReactNode;
  untracked?: boolean;
  /** Optional title tooltip on the tab button. */
  title?: string;
  /** @deprecated Inline KPI tile sparklines are retired per DESIGN.md; ignored by FusedKpiHeaderBand. */
  sparkline?: readonly number[] | null;
}

export interface InlineSparklineGeometry {
  points: string;
  lastPoint: { x: number; y: number };
  trendingUp: boolean;
}

/**
 * Computes normalized SVG polyline points and final-dot coordinates for an inline
 * KPI micro-sparkline. Returns null when fewer than 2 finite points exist or every
 * point is zero so sparse/empty metrics never paint misleading flat lines.
 */
export function computeInlineSparklineGeometry(
  values: readonly number[] | null | undefined,
  width = 56,
  height = 18,
  pad = 2.5,
): InlineSparklineGeometry | null {
  if (!values || values.length < 2) return null;
  const clean = values.filter(
    (n): n is number => typeof n === "number" && Number.isFinite(n),
  );
  if (clean.length < 2 || !clean.some((n) => n !== 0)) return null;
  if (width <= pad * 2 || height <= pad * 2) return null;

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const pts = clean.map((v, idx) => {
    const x = pad + (idx / (clean.length - 1)) * innerW;
    const norm = span === 0 ? 0.5 : (v - min) / span;
    const y = pad + (1 - norm) * innerH;
    return {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
    };
  });

  return {
    points: pts.map((p) => `${p.x},${p.y}`).join(" "),
    lastPoint: pts[pts.length - 1],
    trendingUp: clean[clean.length - 1] > clean[0],
  };
}

export interface MonthlyRatePoint {
  labels: string[];
  values: Array<number | null>;
  hasData: boolean;
}

/**
 * Derives a monthly conversion % series (`unitsSold / consumersSampled * 100`)
 * from `TenantKpisQuery.monthlyTrend` rows, leaving months with zero sampled null.
 */
export function computeMonthlyConversionSeries(
  rows: ReadonlyArray<{
    month: string;
    consumersSampled: number;
    unitsSold: number;
  }>,
): MonthlyRatePoint {
  const labels = rows.map((r) => r.month);
  const values = rows.map((r) => {
    if (r.consumersSampled <= 0 || r.unitsSold < 0) return null;
    const pct = (r.unitsSold / r.consumersSampled) * 100;
    return Number.isFinite(pct) ? Math.round(pct * 10) / 10 : null;
  });
  return {
    labels,
    values,
    hasData: values.some((v) => v !== null && v > 0),
  };
}

/** Resolves responsive grid column classes based on tab count. */
export function fusedKpiGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1";
  if (count === 2) return "grid-cols-1 sm:grid-cols-2";
  if (count === 3) return "grid-cols-1 sm:grid-cols-3";
  if (count === 4) return "grid-cols-2 lg:grid-cols-4";
  return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";
}

/** Column count of the row under a big first tile, from the tablet width up. */
const LEAD_GRID: Record<number, string> = {
  2: "grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]",
  3: "grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_repeat(2,minmax(0,1fr))]",
  4: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))]",
  5: "grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_repeat(4,minmax(0,1fr))]",
};

/** Whether a band this size has a layout with one big first figure. */
export const fusedKpiHasLead = (count: number): boolean => count in LEAD_GRID;

/** The grid when the first tile is the lead: its own row, then beside the others on a wide screen. */
export const fusedKpiLeadGridClass = (count: number): string => LEAD_GRID[count] ?? "";

/** Span and hairlines of each cell in `fusedKpiLeadGridClass(count)`. */
export function fusedKpiLeadCellClass(idx: number, count: number): string {
  if (idx === 0) {
    return `col-span-2${count === 4 ? " sm:col-span-3" : ""} lg:col-span-1`;
  }
  const last = idx === count - 1;
  // An odd one out takes the whole last row on a phone.
  const alone = last && idx % 2 === 1;
  const span = !alone ? "" : count === 2 ? "col-span-2 lg:col-span-1 " : "col-span-2 sm:col-span-1 ";
  const firstInRow = idx % 2 === 0 ? " border-l" : count === 4 && idx > 1 ? " sm:border-l" : "";
  return `${span}border-t lg:border-t-0${firstInRow} lg:border-l`;
}

/**
 * Responsive hairline divider + mobile orphan-span classes for each cell inside
 * `FusedKpiHeaderBand`, matching `fusedKpiGridClass(count)` across mobile, tablet,
 * and desktop breakpoints so wrapped rows never inherit stray left/top borders.
 */
export function fusedKpiCellBorderClass(idx: number, count: number): string {
  if (idx === 0) return "";
  if (count <= 1) return "border-t";
  if (count === 2 || count === 3) {
    return "border-t sm:border-t-0 sm:border-l";
  }
  if (count === 4) {
    if (idx === 1) return "border-l";
    if (idx === 2) return "border-t lg:border-t-0 border-l-0 lg:border-l";
    return "border-t lg:border-t-0 border-l";
  }
  // 5+ tiles: grid-cols-2 sm:grid-cols-3 lg:grid-cols-5
  if (idx === 1) return "border-l";
  if (idx === 2) return "border-t sm:border-t-0 border-l-0 sm:border-l";
  if (idx === 3) return "border-t lg:border-t-0 border-l sm:border-l-0 lg:border-l";
  if (idx === 4) {
    return count === 5
      ? "col-span-2 sm:col-span-1 border-t lg:border-t-0 border-l-0 sm:border-l"
      : "border-t lg:border-t-0 border-l-0 sm:border-l";
  }
  const baseLeft = idx % 2 === 1 ? "border-l" : "border-l-0";
  const smLeft = idx % 3 === 0 ? "sm:border-l-0" : "sm:border-l";
  const lgLeft = idx % 5 === 0 ? "lg:border-l-0" : "lg:border-l";
  return `border-t ${baseLeft} ${smLeft} ${lgLeft}`;
}

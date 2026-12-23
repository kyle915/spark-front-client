import type { SplitRow } from "@/lib/consumerBreakdown";
import { mondayOf } from "@/lib/consumerBreakdown";
import { approvedRecapsLabel, countedForConversion } from "@/lib/resultLabels";

export type ReportChartMetric = "sampled" | "avg" | "activations";

export interface PriorDateWindow {
  startDate: string;
  endDate: string;
  spanDays: number;
  /** "prior 30d", or the month: "Sep 2026". */
  shortLabel: string;
  /** For a sentence: "the prior 30 days", or "September 2026". */
  longLabel: string;
}

const formatYmd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const parseLocalYmd = (v: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const out = new Date(y, m - 1, d);
  return Number.isNaN(out.getTime()) ? null : out;
};

/**
 * Computes an exact inclusive trailing calendar-day window ending on `now`
 * (`30` days subtracts `29` days → 30 inclusive calendar dates; `90` subtracts `89`).
 */
export function computeInclusiveTrailingWindow(
  days: number,
  now: Date = new Date(),
): { startDate: string; endDate: string; spanDays: number } {
  const safeDays = Math.max(1, Math.round(days));
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  start.setDate(end.getDate() - (safeDays - 1));
  return {
    startDate: formatYmd(start),
    endDate: formatYmd(end),
    spanDays: safeDays,
  };
}

/** 1, 3 or 12 when the dates are one whole calendar month, quarter or year, else 0. */
function wholeMonths(start: Date, end: Date): number {
  if (start.getDate() !== 1) return 0;
  const endsAfter = (months: number) =>
    end.getTime() === new Date(start.getFullYear(), start.getMonth() + months, 0).getTime();
  const spans = [1, ...(start.getMonth() % 3 === 0 ? [3] : []), ...(start.getMonth() === 0 ? [12] : [])];
  return spans.find(endsAfter) ?? 0;
}

/** A quarter. Nobody counts "1452d": past this the labels stop naming the days. */
const LONGEST_NAMED_SPAN = 92;

/**
 * The dates a period is compared with, by the server's rule
 * (recaps/period_change.py `previous_window`): a whole calendar month, quarter
 * or year against the one before it, anything else against the same number of
 * days ending the day before it starts.
 */
export function computePriorDateWindow(
  startDate: string,
  endDate: string,
): PriorDateWindow | null {
  const start = parseLocalYmd(startDate);
  const end = parseLocalYmd(endDate);
  if (!start || !end || end < start) return null;
  const msPerDay = 86_400_000;
  const spanDays = Math.max(
    1,
    Math.round((end.getTime() - start.getTime()) / msPerDay) + 1,
  );
  const prevEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);
  const months = wholeMonths(start, end);
  if (months) {
    const from = new Date(prevEnd.getFullYear(), prevEnd.getMonth() - (months - 1), 1);
    const name = (style: "short" | "long") => {
      if (months === 12) return String(prevEnd.getFullYear());
      const last = prevEnd.toLocaleDateString("en-US", { month: style, year: "numeric" });
      return months === 1
        ? last
        : `${from.toLocaleDateString("en-US", { month: style })} to ${last}`;
    };
    return {
      startDate: formatYmd(from),
      endDate: formatYmd(prevEnd),
      spanDays: Math.round((prevEnd.getTime() - from.getTime()) / msPerDay) + 1,
      shortLabel: name("short"),
      longLabel: name("long"),
    };
  }
  const prevStart = new Date(
    prevEnd.getFullYear(),
    prevEnd.getMonth(),
    prevEnd.getDate() - (spanDays - 1),
  );
  const countDays = spanDays <= LONGEST_NAMED_SPAN;
  return {
    startDate: formatYmd(prevStart),
    endDate: formatYmd(prevEnd),
    spanDays,
    shortLabel: countDays ? `prior ${spanDays}d` : "prior period",
    longLabel: countDays
      ? `the prior ${spanDays} ${spanDays === 1 ? "day" : "days"}`
      : "the prior period",
  };
}

export interface DeltaBadge {
  text: string;
  direction: "up" | "down" | "flat";
}

export function formatPercentDelta(
  current: number | null | undefined,
  previous: number | null | undefined,
  priorLabel = "prior window",
): DeltaBadge | null {
  if (
    typeof current !== "number" ||
    !Number.isFinite(current) ||
    typeof previous !== "number" ||
    !Number.isFinite(previous) ||
    previous <= 0
  ) {
    return null;
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  if (Math.abs(rounded) < 0.5) {
    return { text: `Flat vs ${priorLabel}`, direction: "flat" };
  }
  const sign = rounded > 0 ? "+" : "";
  const formatted = Math.abs(rounded) >= 10 ? Math.round(rounded) : rounded;
  return {
    text: `${sign}${formatted}% vs ${priorLabel}`,
    direction: rounded > 0 ? "up" : "down",
  };
}

export function formatPointDelta(
  currentPct: number | null | undefined,
  previousPct: number | null | undefined,
  priorLabel = "prior window",
): DeltaBadge | null {
  if (
    typeof currentPct !== "number" ||
    !Number.isFinite(currentPct) ||
    typeof previousPct !== "number" ||
    !Number.isFinite(previousPct)
  ) {
    return null;
  }
  const diff = Math.round((currentPct - previousPct) * 10) / 10;
  if (Math.abs(diff) < 0.2) {
    return { text: `Flat vs ${priorLabel}`, direction: "flat" };
  }
  const sign = diff > 0 ? "+" : "";
  return {
    text: `${sign}${diff.toFixed(1)} pts vs ${priorLabel}`,
    direction: diff > 0 ? "up" : "down",
  };
}

/** One week, store or state from the consumer breakdown. */
export interface ReportCountRow {
  consumers: number;
  /** Recaps with a sampled number. */
  recaps: number;
  approvedRecaps?: number;
  /** Events whose recap has a sampled number: only ever a divisor. */
  events?: number;
  /** Events with an approved recap: what an "Events" label prints. */
  approvedEvents?: number;
}

export function metricValueForRow(
  row: ReportCountRow,
  metric: ReportChartMetric,
): number {
  if (metric === "activations") {
    return Math.max(0, row.approvedEvents ?? row.events ?? row.recaps);
  }
  if (metric === "avg") {
    const events = row.events ?? row.recaps;
    return events > 0 ? Math.round(row.consumers / events) : 0;
  }
  return Math.max(0, row.consumers);
}

export function metricAxisTitle(
  baseNoun: "store" | "state" | "week",
  metric: ReportChartMetric,
): { title: string; measure: string } {
  if (baseNoun === "week") {
    if (metric === "activations") {
      return { title: "Events per week", measure: "Events" };
    }
    if (metric === "avg") {
      return {
        title: "Avg consumers sampled per event",
        measure: "Avg sampled / event",
      };
    }
    return { title: "Consumers sampled per week", measure: "Consumers sampled" };
  }
  const place = baseNoun === "store" ? "store" : "state";
  if (metric === "activations") {
    return {
      title: `Events by ${place}`,
      measure: "Events",
    };
  }
  if (metric === "avg") {
    return {
      title: `Avg sampled per event by ${place}`,
      measure: "Avg sampled / event",
    };
  }
  return {
    title: `Consumers sampled by ${place}`,
    measure: "Consumers sampled",
  };
}

export function transformWeeklyByMetric(
  weeks: ReadonlyArray<ReportCountRow & { weekStart: string }>,
  metric: ReportChartMetric,
  today: Date = new Date(),
): { labels: string[]; values: number[]; hasData: boolean } {
  const currentMonday = formatYmd(mondayOf(today));
  const labels = weeks.map((w) => {
    if (w.weekStart === currentMonday) return "This week";
    const [y, m, d] = w.weekStart.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  });
  const values = weeks.map((w) => metricValueForRow(w, metric));
  return { labels, values, hasData: values.some((v) => v > 0) };
}

export function alignPriorWeeklyValues(
  targetLength: number,
  priorWeeks: ReadonlyArray<ReportCountRow>,
  metric: ReportChartMetric,
): Array<number | null> {
  if (targetLength <= 0) return [];
  const out: Array<number | null> = [];
  for (let i = 0; i < targetLength; i += 1) {
    const row = priorWeeks[i];
    out.push(row ? metricValueForRow(row, metric) : null);
  }
  return out;
}

export function transformSplitRowsByMetric(
  rows: ReadonlyArray<ReportCountRow & { label: string; kind: string }>,
  metric: ReportChartMetric,
): SplitRow[] {
  return rows
    .filter((r) => (metric === "avg" ? r.kind === "named" || r.kind === "venue" : true))
    .map((r) => ({
      label: r.label,
      kind: r.kind,
      consumers: metricValueForRow(r, metric),
    }));
}

export interface ProgramReportExportInput {
  brandName: string;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  consumersSampled: number;
  approvedRecaps: number;
  unitsSold: number;
  conversionPct: number | null;
  /** What the conversion rate divides by. */
  conversionBase: number;
  eventsRun: number;
  samplesPerHour: number | null;
  unitsPerHour: number | null;
  byWeek: ReadonlyArray<ReportCountRow & { weekStart: string }>;
  byStore: ReadonlyArray<ReportCountRow & { label: string; kind: string }>;
  byState: ReadonlyArray<ReportCountRow & { label: string; kind: string }>;
  skus: ReadonlyArray<{ product: string; samples: number }>;
  topEfficiencyStores: ReadonlyArray<{
    label: string;
    recaps: number;
    sold: number;
    samplesPerHour?: number | null;
    unitsPerHour?: number | null;
  }>;
}

const csvCell = (val: string | number | null | undefined): string => {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/** Columns added after the original ones, so existing spreadsheets keep working. */
const EVENT_COLUMNS = ["Events", "Avg / Event with a sample count"];
const eventCells = (r: ReportCountRow): Array<number | null | undefined> => [
  r.approvedEvents,
  r.events ? Math.round(r.consumers / r.events) : null,
];

export function buildProgramReportCsv(input: ProgramReportExportInput): string {
  const lines: string[] = [];
  const row = (...cells: Array<string | number | null | undefined>) => {
    lines.push(cells.map(csvCell).join(","));
  };

  row("Program Performance Report", input.brandName);
  row("Window", `${input.rangeLabel} (${input.startDate} to ${input.endDate})`);
  lines.push("");

  row("Summary Metric", "Value");
  row("Consumers Sampled", input.consumersSampled);
  row("Approved Recaps", input.approvedRecaps);
  row("Units Sold (Retail & On-Premise)", input.unitsSold);
  row(
    "Conversion %",
    input.conversionPct != null ? `${input.conversionPct.toFixed(1)}%` : "",
  );
  row("Events Run", input.eventsRun);
  if (input.samplesPerHour != null) {
    row("Samples / Staffed Hour", input.samplesPerHour.toFixed(1));
  }
  if (input.unitsPerHour != null) {
    row("Units Sold / Staffed Hour", input.unitsPerHour.toFixed(1));
  }
  if (input.conversionPct != null) {
    row("Conversion base (retail and on-premise)", input.conversionBase);
  }
  lines.push("");

  if (input.byWeek.length > 0) {
    row(
      "Week Starting",
      "Consumers Sampled",
      "Approved Recaps",
      "Avg / Recap",
      ...EVENT_COLUMNS,
    );
    for (const w of input.byWeek) {
      row(
        w.weekStart,
        w.consumers,
        w.approvedRecaps ?? w.recaps,
        w.recaps > 0 ? Math.round(w.consumers / w.recaps) : 0,
        ...eventCells(w),
      );
    }
    lines.push("");
  }

  const namedStores = input.byStore.filter(
    (s) => (s.kind === "named" || s.kind === "venue") && s.consumers > 0,
  );
  if (namedStores.length > 0) {
    row(
      "Store / Venue",
      "Consumers Sampled",
      "Approved Recaps",
      "Avg / Recap",
      ...EVENT_COLUMNS,
    );
    for (const s of namedStores) {
      row(
        s.label,
        s.consumers,
        s.approvedRecaps ?? s.recaps,
        s.recaps > 0 ? Math.round(s.consumers / s.recaps) : 0,
        ...eventCells(s),
      );
    }
    lines.push("");
  }

  const namedStates = input.byState.filter(
    (s) => s.kind === "named" && s.consumers > 0,
  );
  if (namedStates.length > 0) {
    row("State", "Consumers Sampled", "Approved Recaps", ...EVENT_COLUMNS);
    for (const s of namedStates) {
      row(s.label, s.consumers, s.approvedRecaps ?? s.recaps, ...eventCells(s));
    }
    lines.push("");
  }

  if (input.skus.length > 0) {
    row("Product / SKU", "Samples Handed Out");
    for (const p of input.skus) {
      row(p.product, p.samples);
    }
    lines.push("");
  }

  if (input.topEfficiencyStores.length > 0) {
    row("Store (Sales Velocity)", "Activations", "Units Sold", "Samples / Hr", "Sold / Hr");
    for (const st of input.topEfficiencyStores) {
      row(
        st.label,
        st.recaps,
        st.sold,
        st.samplesPerHour != null ? st.samplesPerHour.toFixed(1) : "",
        st.unitsPerHour != null ? st.unitsPerHour.toFixed(1) : "",
      );
    }
  }

  return lines.join("\n");
}

export function buildProgramExecutiveBrief(input: ProgramReportExportInput): string {
  const counted = countedForConversion(input.conversionBase);
  const soldLine = [
    input.unitsSold.toLocaleString("en-US"),
    counted && input.conversionPct != null
      ? ` ${counted}, ${input.conversionPct.toFixed(1)}%`
      : "",
  ].join("");
  const topStores = input.byStore
    .filter((s) => s.kind === "named" && s.consumers > 0)
    .slice(0, 5);
  const topStates = input.byState
    .filter((s) => s.kind === "named" && s.consumers > 0)
    .slice(0, 5);
  const topSkus = input.skus.slice(0, 4);

  const lines: string[] = [
    `${input.brandName} — Program Report (${input.rangeLabel}: ${input.startDate} → ${input.endDate})`,
    `• Consumers sampled: ${input.consumersSampled.toLocaleString("en-US")}`,
    `• Events run: ${input.eventsRun.toLocaleString("en-US")}, ${approvedRecapsLabel(input.approvedRecaps)}`,
    `• Retail and on-premise units sold: ${soldLine}`,
  ];

  if (input.samplesPerHour != null || input.unitsPerHour != null) {
    const rateParts = [
      input.samplesPerHour != null
        ? `${input.samplesPerHour.toFixed(1)} samples/hr`
        : null,
      input.unitsPerHour != null
        ? `${input.unitsPerHour.toFixed(1)} units sold/hr`
        : null,
    ].filter(Boolean);
    lines.push(`• Hourly velocity: ${rateParts.join(" · ")}`);
  }

  if (topStores.length > 0) {
    lines.push(
      `• Top accounts: ${topStores
        .map((s) => `${s.label} (${s.consumers.toLocaleString("en-US")})`)
        .join(", ")}`,
    );
  }
  if (topStates.length > 0) {
    lines.push(
      `• Top markets: ${topStates
        .map((s) => `${s.label} (${s.consumers.toLocaleString("en-US")})`)
        .join(", ")}`,
    );
  }
  if (topSkus.length > 0) {
    lines.push(
      `• Leading SKUs: ${topSkus
        .map((p) => `${p.product} (${p.samples.toLocaleString("en-US")})`)
        .join(", ")}`,
    );
  }

  return lines.join("\n");
}

export type WeeklyOverlayMetric =
  | "none"
  | "sold"
  | "conversion"
  | "activations"
  | "avg";

export interface WeeklySalesSeriesPoint {
  weekStart: string;
  unitsSold: number;
  conversionPct?: number | null;
  avgUnitsPerDemo?: number | null;
  demosCount?: number;
}

export function alignWeeklyOverlayValues(
  weeks: ReadonlyArray<ReportCountRow & { weekStart: string }>,
  overlayMetric: WeeklyOverlayMetric,
  weeklyUnitsSeries?: ReadonlyArray<WeeklySalesSeriesPoint>,
): { label: string; isPercent: boolean; values: Array<number | null> } | null {
  if (!overlayMetric || overlayMetric === "none" || weeks.length === 0) {
    return null;
  }
  const salesMap = new Map<string, WeeklySalesSeriesPoint>();
  for (const pt of weeklyUnitsSeries ?? []) {
    if (pt.weekStart) salesMap.set(pt.weekStart, pt);
  }

  let label = "";
  let isPercent = false;
  const values: Array<number | null> = weeks.map((w) => {
    if (overlayMetric === "activations" || overlayMetric === "avg") {
      return metricValueForRow(w, overlayMetric);
    }
    const match = salesMap.get(w.weekStart);
    if (overlayMetric === "sold") {
      return match ? Math.max(0, match.unitsSold) : 0;
    }
    if (overlayMetric === "conversion") {
      return match?.conversionPct != null ? match.conversionPct : null;
    }
    return null;
  });

  if (overlayMetric === "activations") label = "Events";
  else if (overlayMetric === "avg") label = "Avg sampled / event";
  else if (overlayMetric === "sold") label = "Units sold";
  else if (overlayMetric === "conversion") {
    label = "Conversion %";
    isPercent = true;
  }

  const hasAny = values.some((v) => typeof v === "number" && v > 0);
  if (!hasAny) return null;
  return { label, isPercent, values };
}

/** How long a buyer pack link works. Null when the server sends no end date. */
export function packLinkUntil(
  expiresAt: string | null | undefined,
  nowMs: number = Date.now(),
): string | null {
  const ends = Date.parse(expiresAt ?? "");
  if (!Number.isFinite(ends)) return null;
  const day = new Date(ends).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return ends > nowMs ? `Works until ${day}` : `Stopped working ${day}`;
}

export function formatDeckOpenStatus(
  viewCount?: number | null,
  lastViewedAt?: string | null,
  nowMs: number = Date.now(),
): { opened: boolean; label: string } {
  const views = Math.max(0, Number(viewCount ?? 0));
  if (views <= 0) {
    return { opened: false, label: "Awaiting first open" };
  }
  const viewWord = `${views} ${views === 1 ? "view" : "views"}`;
  if (!lastViewedAt) {
    return { opened: true, label: `Opened · ${viewWord}` };
  }
  const parsed = Date.parse(lastViewedAt);
  if (!Number.isFinite(parsed)) {
    return { opened: true, label: `Opened · ${viewWord}` };
  }
  const diffMin = Math.max(0, Math.floor((nowMs - parsed) / 60_000));
  let ago = "";
  if (diffMin < 1) ago = "just now";
  else if (diffMin < 60) ago = `${diffMin}m ago`;
  else if (diffMin < 24 * 60) ago = `${Math.floor(diffMin / 60)}h ago`;
  else if (diffMin < 14 * 24 * 60) ago = `${Math.floor(diffMin / (24 * 60))}d ago`;
  else {
    ago = new Date(parsed).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  }
  return { opened: true, label: `Opened · ${viewWord} · ${ago}` };
}

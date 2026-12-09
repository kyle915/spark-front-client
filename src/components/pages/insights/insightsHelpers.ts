import type { DashboardFilters } from "@/components/filters/FiltersPanel";
import {
  buildProgramPulseCopy,
  buildProgramPulseOneLiner,
} from "@/components/insights/programPulseCopy";

export type InsightsRangeKey = "7d" | "30d" | "qtd" | "ytd";

export const INSIGHTS_RANGES: ReadonlyArray<{
  key: InsightsRangeKey;
  label: string;
}> = [
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "qtd", label: "90d" },
  { key: "ytd", label: "YTD" },
];

/** Map page range → comparison period the year/month API can express. */
export function comparisonPeriodForRange(
  range: InsightsRangeKey,
): "month" | "quarter" | "year" {
  switch (range) {
    case "7d":
    case "30d":
      return "month";
    case "qtd":
      return "quarter";
    case "ytd":
      return "year";
    default: {
      const _exhaustive: never = range;
      return _exhaustive;
    }
  }
}

export function stageRangeForInsightsRange(
  range: InsightsRangeKey,
): "7d" | "30d" | "90d" | "ytd" {
  return range === "qtd" ? "90d" : range;
}

function localCalendarYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function computeInsightsDateWindow(
  range: InsightsRangeKey,
  now: Date = new Date(),
): {
  startDate: string;
  endDate: string;
  filters: DashboardFilters;
  rangeLabel: string;
  comparisonPeriod: "month" | "quarter" | "year";
  stageRange: "7d" | "30d" | "90d" | "ytd";
} {
  const today = new Date(now);
  const start = new Date(today);
  if (range === "ytd") {
    start.setMonth(0, 1);
    start.setHours(0, 0, 0, 0);
  } else {
    const daysBack = range === "7d" ? 7 : range === "30d" ? 30 : 90;
    start.setDate(today.getDate() - daysBack);
  }
  const startDate = localCalendarYmd(start);
  const endDate = localCalendarYmd(today);
  const filters: DashboardFilters = {
    distributorIds: [],
    rmmAsignedId: null,
    quarter: null,
    startDate,
    endDate,
  };
  const rangeLabel =
    INSIGHTS_RANGES.find((r) => r.key === range)?.label ?? range;
  return {
    startDate,
    endDate,
    filters,
    rangeLabel,
    comparisonPeriod: comparisonPeriodForRange(range),
    stageRange: stageRangeForInsightsRange(range),
  };
}

export function filterTimelineEventsByState<
  T extends { readonly location?: string | null },
>(events: readonly T[], selectedState: string | null): T[] {
  if (!selectedState) return [...events];
  const needle = selectedState.trim().toUpperCase();
  if (!needle) return [...events];
  return events.filter((e) =>
    (e.location ?? "").toUpperCase().includes(needle),
  );
}

export interface NormalizedActivationBucket {
  key: "retail" | "onprem" | "event";
  label: string;
  count: number;
}

export function normalizeActivationMixBuckets(
  buckets: ReadonlyArray<{ key: string; count: number }> | null | undefined,
): NormalizedActivationBucket[] {
  const source = buckets ?? [];
  return (["retail", "onprem", "event"] as const).map((key) => {
    const row = source.find((b) => b.key === key);
    const label =
      key === "retail"
        ? "Retail demos"
        : key === "onprem"
          ? "On-prem samplings"
          : "Events";
    return { key, label, count: row?.count ?? 0 };
  });
}

export interface InsightsSummaryCopyInput {
  rangeLabel: string;
  startDate: string;
  endDate: string;
  conversion?: {
    sold?: number | null;
    engagements?: number | null;
    pct?: number | null;
  } | null;
  activationBuckets?: ReadonlyArray<{ key: string; count: number }> | null;
  skuItems?: ReadonlyArray<{ product: string; samples: number }> | null;
  totalSamples?: number | null;
  executiveSummary?: {
    periodLabel: string;
    recapCount: number;
    recapCountDeltaChip?: string | null;
    consumerReach: number;
    samplesDistributed: number;
    consumerReachDeltaChip?: string | null;
  } | null;
  goalYear?: number | string | null;
  goalItems?: ReadonlyArray<{
    label: string;
    current: number;
    target: number;
    pacePct: number;
  }> | null;
}

export function formatInsightsSummaryCopy(
  opts: InsightsSummaryCopyInput,
): string {
  const { rangeLabel, startDate, endDate } = opts;
  const lines: string[] = [
    `*Insights summary — ${rangeLabel.toUpperCase()} (${startDate} → ${endDate})*`,
    "",
  ];

  const sold = opts.conversion?.sold ?? 0;
  const sampled = opts.conversion?.engagements ?? 0;
  const convPct =
    opts.conversion?.pct != null && sold > 0 && sampled > 0
      ? opts.conversion.pct
      : null;

  const mixBuckets = normalizeActivationMixBuckets(opts.activationBuckets);
  const topSkus = (opts.skuItems ?? []).map((i) => ({
    product: i.product,
    samples: i.samples,
  }));
  const totalSamples = opts.totalSamples ?? 0;

  const oneLiner = buildProgramPulseOneLiner({
    rangeLabel,
    convPct,
    sold,
    sampled,
    mix: mixBuckets,
    topSkus,
    totalSamples,
  });

  lines.push(
    buildProgramPulseCopy({
      rangeLabel,
      startDate,
      endDate,
      convPct,
      sold,
      sampled,
      mix: mixBuckets,
      topSkus,
      totalSamples,
      oneLiner,
    }),
    "",
  );

  if (opts.executiveSummary) {
    const summary = opts.executiveSummary;
    lines.push(
      `*Last 7 days* (${summary.periodLabel})`,
      `• Recaps: ${summary.recapCount}${summary.recapCountDeltaChip ? ` · ${summary.recapCountDeltaChip}` : ""}`,
      `• Consumers: ${(summary.consumerReach || summary.samplesDistributed).toLocaleString()}${summary.consumerReachDeltaChip ? ` · ${summary.consumerReachDeltaChip}` : ""}`,
      "",
    );
  }

  const withTargets = (opts.goalItems ?? []).filter((i) => i.target > 0);
  if (withTargets.length > 0) {
    lines.push(`*Pace to goal · ${opts.goalYear ?? ""}*`);
    for (const item of withTargets) {
      lines.push(
        `• ${item.label}: ${item.current.toLocaleString()} / ${item.target.toLocaleString()} (${Math.round(item.pacePct)}%)`,
      );
    }
    lines.push("");
  }

  lines.push("Open Dashboard or /reports for the full view.");
  return lines.join("\n");
}

export function resolveInsightsRedirectTarget(isClient: boolean): {
  pathname: "/client-dashboard" | "/";
  hash: "performance";
} {
  return isClient
    ? { pathname: "/client-dashboard", hash: "performance" }
    : { pathname: "/", hash: "performance" };
}

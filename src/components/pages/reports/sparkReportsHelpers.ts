import type { WeeklyOverlayMetric } from "@/components/charts/ConsumerCharts";
import type { ofSampled } from "@/lib/consumerBreakdown";
import type { PeriodChange } from "@/lib/periodDelta";
import { countedForConversion } from "@/lib/resultLabels";

export const ymdLocal = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const isoWeekKey = (d: Date): string => {
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  const dow = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - dow);
  return ymdLocal(start);
};

export const formatWeekAxisLabel = (d: Date): string =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

const fullDay = (d: Date): string =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export type RangeKey = "30" | "90" | "180" | "ytd" | "custom";
export type ReportsRange = { start: Date; end: Date; label: string };
export type SharedReportHorizon = "30d" | "90d" | "ytd";

/** Maps Client Home's shared horizon (`30d` / `90d` / `ytd`) to ProgramReportBody's RangeKey. */
export function mapHorizonToReportRangeKey(
  horizon?: SharedReportHorizon,
): RangeKey | null {
  if (horizon === "30d") return "30";
  if (horizon === "90d") return "90";
  if (horizon === "ytd") return "ytd";
  return null;
}

export const parseYmd = (v: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const out = new Date(y, m - 1, d);
  return Number.isNaN(out.getTime()) ? null : out;
};

export function parseYmdLocal(ymd: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function buildReportsRange(
  key: RangeKey,
  customFrom: string,
  customTo: string,
  now: Date = new Date(),
): ReportsRange {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const startOf = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  if (key === "custom") {
    const from = parseYmd(customFrom);
    const to = parseYmd(customTo);
    if (from && to && from <= to) {
      const e = new Date(to);
      e.setHours(23, 59, 59, 999);
      return {
        start: startOf(from),
        end: e,
        label: `${fullDay(from)} to ${fullDay(to)}`,
      };
    }
    key = "90";
  }
  if (key === "ytd") {
    return {
      start: new Date(now.getFullYear(), 0, 1),
      end,
      label: "Year to date",
    };
  }
  const days = Number(key);
  const start = startOf(now);
  start.setDate(start.getDate() - Math.max(0, days - 1));
  return { start, end, label: `Last ${days} days` };
}

export const weekBuckets = (range: ReportsRange) => {
  const start = new Date(range.start);
  start.setHours(0, 0, 0, 0);
  const dow = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - dow);
  const weeks = Math.min(
    53,
    Math.max(
      4,
      Math.ceil((range.end.getTime() - start.getTime()) / (7 * 86_400_000)),
    ),
  );
  const buckets: { key: string; label: string; count: number }[] = [];
  for (let i = 0; i < weeks; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i * 7);
    buckets.push({
      key: ymdLocal(d),
      label: formatWeekAxisLabel(d),
      count: 0,
    });
  }
  return buckets;
};

export const fmtNum = (v: number | null | undefined) =>
  typeof v === "number" ? v.toLocaleString() : "—";

export type VelocityKpiTab =
  | "sampled"
  | "sold"
  | "conversion"
  | "activations"
  | "avg";
export type AccountBreakdownTab = "stores" | "retailers" | "states";
export type ProductBreakdownTab = "skus" | "funnel";

export const HERO_PRIMARY_SERIES: ReadonlyArray<{
  key: VelocityKpiTab;
  label: string;
}> = [
  { key: "sampled", label: "Consumers sampled" },
  { key: "sold", label: "Units sold" },
  { key: "conversion", label: "Conversion %" },
  { key: "activations", label: "Activations" },
  { key: "avg", label: "Avg / demo" },
];

export const HERO_OVERLAY_OPTIONS: ReadonlyArray<{
  key: WeeklyOverlayMetric;
  label: string;
}> = [
  { key: "none", label: "None" },
  { key: "sold", label: "Units sold" },
  { key: "conversion", label: "Conversion %" },
  { key: "activations", label: "Activations" },
  { key: "avg", label: "Avg / demo" },
];

export const REPORT_SECTIONS: ReadonlyArray<{ id: string }> = [
  { id: "report-kpis" },
  { id: "report-velocity" },
  { id: "report-cohorts" },
  { id: "report-markets" },
  { id: "report-efficiency" },
  { id: "report-themes" },
  { id: "report-competitors" },
  { id: "report-shelf" },
  { id: "report-totals" },
  { id: "report-photos" },
];

export const SHARE_READINESS_CLIENT_QUERY = `
  query SparkReportsShareReadinessClient(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantPhotoGallery(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      first: 1
      offset: 0
      picksOnly: false
    ) {
      total
    }
    tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      approvedRecaps
    }
  }
`;

export const SHARE_READINESS_STAFF_QUERY = `
  query SparkReportsShareReadinessStaff(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantPhotoGallery(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      first: 1
      offset: 0
      picksOnly: false
    ) {
      total
    }
    tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
    ) {
      approvedRecaps
    }
    tenantProgramHealth(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
    ) {
      filed
      approved
      missing
    }
  }
`;

export const SHARE_READINESS_CLIENT_NO_BREAKDOWN_QUERY = `
  query SparkReportsShareReadinessClientPhotosOnly(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantPhotoGallery(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      first: 1
      offset: 0
      picksOnly: false
    ) {
      total
    }
  }
`;

export const SHARE_READINESS_STAFF_NO_BREAKDOWN_QUERY = `
  query SparkReportsShareReadinessStaffNoBreakdown(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $states: [String!]
    $chains: [String!]
  ) {
    tenantPhotoGallery(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      states: $states
      chains: $chains
      first: 1
      offset: 0
      picksOnly: false
    ) {
      total
    }
    tenantProgramHealth(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
    ) {
      filed
      approved
      missing
    }
  }
`;

export interface ShareReadinessResult {
  tenantPhotoGallery?: { total?: number | null } | null;
  tenantConsumerBreakdown?: { approvedRecaps?: number | null } | null;
  tenantProgramHealth?: {
    filed?: number | null;
    approved?: number | null;
    missing?: number | null;
  } | null;
}

type SampledRate = NonNullable<ReturnType<typeof ofSampled>>;

/** " (up 18% from 1,204 in the prior 90 days)", or nothing when no change is shown. */
const changeInBrackets = (change: PeriodChange | null | undefined): string =>
  change?.text && change.kind !== "new"
    ? ` (${change.explanation.charAt(0).toLowerCase()}${change.explanation.slice(1)})`
    : "";

export function buildReportsKeyTakeawaysBullets({
  consumersSampled,
  approvedRecaps,
  unitsSold,
  conversionPct,
  conversionBase,
  eventsRun,
  intent,
  awareness,
  consumersChange,
  soldChange,
  conversionChange,
  eventsChange,
}: {
  consumersSampled: number | null;
  approvedRecaps?: number | null;
  unitsSold?: number | null;
  conversionPct?: number | null;
  conversionBase?: number | null;
  eventsRun?: number | null;
  intent?: SampledRate | null;
  awareness?: SampledRate | null;
  consumersChange?: PeriodChange | null;
  soldChange?: PeriodChange | null;
  conversionChange?: PeriodChange | null;
  eventsChange?: PeriodChange | null;
}): string[] {
  const bullets: string[] = [];

  if (typeof consumersSampled === "number" && consumersSampled > 0) {
    const recapsPart =
      typeof approvedRecaps === "number" && approvedRecaps > 0
        ? ` across ${approvedRecaps.toLocaleString("en-US")} approved ${approvedRecaps === 1 ? "recap" : "recaps"}`
        : typeof eventsRun === "number" && eventsRun > 0
          ? ` across ${eventsRun.toLocaleString("en-US")} ${eventsRun === 1 ? "event" : "events"}`
          : "";
    const deltaPart = changeInBrackets(consumersChange);
    bullets.push(
      `${consumersSampled.toLocaleString("en-US")} consumers sampled${recapsPart}${deltaPart}.`,
    );
  } else if (typeof eventsRun === "number" && eventsRun > 0) {
    const deltaPart = changeInBrackets(eventsChange);
    bullets.push(
      `${eventsRun.toLocaleString("en-US")} ${eventsRun === 1 ? "event" : "events"} with an approved recap${deltaPart}.`,
    );
  }

  if (typeof unitsSold === "number" && unitsSold > 0) {
    const counted = countedForConversion(conversionBase);
    const convPart =
      counted && typeof conversionPct === "number"
        ? `, ${conversionPct.toFixed(1)}% ${counted}`
        : "";
    const deltaPart =
      (convPart ? changeInBrackets(conversionChange) : "") ||
      changeInBrackets(soldChange);
    bullets.push(
      `${unitsSold.toLocaleString("en-US")} retail and on-premise units sold${convPart}${deltaPart}.`,
    );
  }

  for (const [label, rate] of [
    ["Purchase intent", intent],
    ["Brand awareness", awareness],
  ] as const) {
    if (!rate) continue;
    bullets.push(
      `${label}: ${[rate.rate, rate.basis].filter(Boolean).join(" ")}.`,
    );
  }

  return bullets;
}

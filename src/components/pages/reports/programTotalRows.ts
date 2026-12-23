import type { ProgramTotalsQuery$data } from "@api/queries/__generated__/ProgramTotalsQuery.graphql";
import { averagePerEvent, perEvent } from "@/lib/consumerBreakdown";
import { collapseSamplingKpis, previousForSamplingTile } from "@/lib/collapseSamplingKpis";
import type { KpiMetric } from "@/lib/kpiExplain";
import { audienceGapLabel, percentChange, type PeriodChange } from "@/lib/periodDelta";

type Comparison = NonNullable<ProgramTotalsQuery$data["tenantKpiComparison"]>;
type Totals = Comparison["current"];
/** People sampled, over the events that recorded a count. */
export type SampledTotal = { total: number; events: number; recaps: number };
type SampledMonth = { readonly monthStart: string; readonly consumers: number };
type SalesMonth = {
  readonly monthStart: string;
  readonly sold: number;
  readonly base: number;
  readonly pct?: number | null;
};

export interface TotalRow {
  key: string;
  label: string;
  note?: string;
  value: number;
  /** Null when there were no approved recaps to compare with. */
  previous: number | null;
  /** Null when the two periods cannot be compared. */
  change: PeriodChange | null;
  /** What "how it is counted" explains. */
  metric?: KpiMetric;
}

/** Totals the results card does not print, with the dates before them. */
export function totalRows(
  { current, previous, previousLabel }: Comparison,
  sampled?: { now: SampledTotal | null | undefined; before: SampledTotal | null | undefined },
): TotalRow[] {
  const now = current.program ?? current;
  const was = previous.program ?? previous;
  const counts = {
    currentCount: now.recaps,
    previousCount: was.recaps,
    priorLabel: previousLabel,
  };
  const row = (
    key: string,
    label: string,
    value: number,
    before: number | null,
    more: Partial<TotalRow> = {},
  ): TotalRow => ({
    key,
    label,
    value,
    previous: was.recaps > 0 ? before : null,
    change: percentChange({ current: value, previous: before, ...counts }),
    ...more,
  });
  const sampling = (side: Totals) => ({
    consumersReached: side.program?.consumersSampled ?? side.consumersReached,
    samplesDistributed: side.samplesDistributed,
    totalEngagements: side.totalEngagements,
  });
  const seen = (r: TotalRow) => r.value > 0 || (r.previous ?? 0) > 0;
  // A period whose forms did not all ask cannot be read as growth.
  const audience = audienceGap({ current, previous, previousLabel }) ? { change: null } : {};
  const program = current.program;
  const before = previous.program;
  const eachEvent = (count: typeof perEvent, side: SampledTotal | null | undefined) =>
    count(side?.total ?? 0, side?.events ?? 0);
  const average = eachEvent(perEvent, sampled?.now);
  const averageBefore = eachEvent(perEvent, sampled?.before);

  return [
    ...(average == null
      ? []
      : [
          row("perEvent", "Consumers sampled per event", average, averageBefore, {
            note: `Across ${sampled?.now?.events.toLocaleString("en-US")} events that recorded a count`,
            change: percentChange({
              current: eachEvent(averagePerEvent, sampled?.now),
              previous: eachEvent(averagePerEvent, sampled?.before) ?? 0,
              currentCount: sampled?.now?.recaps ?? 0,
              previousCount: sampled?.before?.recaps ?? 0,
              priorLabel: previousLabel,
            }),
          }),
        ]),
    row("firstTime", "First-time consumers", now.firstTimeConsumers, was.firstTimeConsumers, {
      metric: "first_time_consumers",
      ...audience,
    }),
    row("brandAware", "Brand-aware consumers", now.brandAwareConsumers, was.brandAwareConsumers, {
      metric: "brand_aware_consumers",
      ...audience,
    }),
    row("willing", "Willing to purchase", now.willingToPurchase, was.willingToPurchase, {
      metric: "willing_to_purchase",
      ...audience,
    }),
    ...[
      ...(program
        ? []
        : [
            row("sold", "Products sold", current.productsSold, previous.productsSold, {
              metric: "products_sold",
            }),
          ]),
      row("cans", "Cans sold", now.cansSold, was.cansSold, {
        note: "Each can is one unit sold",
      }),
      row("packs", "Packs sold", now.packsSold, was.packsSold, {
        note: "Each pack is one unit sold",
      }),
      ...collapseSamplingKpis(sampling(current))
        .filter((tile) => tile.key !== "consumersSampled")
        .map((tile) =>
          row(tile.key, tile.label, tile.value, previousForSamplingTile(tile, sampling(previous)), {
            note: tile.note,
            metric:
              tile.key === "samplesDistributed" ? "samples_distributed" : "total_engagements",
          }),
        ),
    ].filter(seen),
    // Every approved recap, not only those counted for conversion.
    row("recaps", "Approved recaps", current.recaps, previous.recaps, {
      previous: previous.recaps > 0 ? previous.recaps : null,
      change: percentChange({
        current: current.recaps,
        previous: previous.recaps,
        currentCount: current.recaps,
        previousCount: previous.recaps,
        priorLabel: previousLabel,
      }),
    }),
    ...(program
      ? [
          row("counted", "Recaps counted for conversion", program.recaps, before?.recaps ?? 0, {
            note: `Retail and on-premise recaps that recorded people or samples, on ${program.demos.toLocaleString("en-US")} ${program.demos === 1 ? "event" : "events"}`,
          }),
          row("dry", "Dry demos", program.dryDemos, before?.dryDemos ?? 0, {
            note: `No product to sample. ${program.dryPeopleEngaged.toLocaleString("en-US")} people engaged are counted for conversion instead`,
          }),
        ].filter((r) => r.key !== "dry" || program.dryDemos > 0)
      : []),
  ];
}

/** The period whose forms did not all ask about first-time, awareness and intent. */
export function audienceGap({
  current,
  previous,
  previousLabel,
}: Pick<Comparison, "current" | "previous" | "previousLabel">): string | null {
  return audienceGapLabel(current.program, previous.program, "These dates", previousLabel);
}

export interface MonthTable {
  columns: string[];
  rows: Array<{ month: string; cells: string[] }>;
}

/** Calendar months, counted by event date. A column nobody recorded is left out. */
export function monthTable(
  months: Comparison["months"],
  sampled: ReadonlyArray<SampledMonth>,
  sales: ReadonlyArray<SalesMonth>,
): MonthTable | null {
  const people = new Map(sampled.map((m) => [m.monthStart.slice(0, 7), m]));
  const sold = new Map(sales.map((m) => [m.monthStart.slice(0, 7), m]));
  const n = (value: number) => (value > 0 ? value.toLocaleString("en-US") : "—");
  const all = [
    {
      label: "Consumers sampled",
      value: (m: Comparison["months"][number]) => people.get(m.month)?.consumers ?? 0,
    },
    {
      label: "Units sold",
      value: (m: Comparison["months"][number]) => sold.get(m.month)?.sold ?? 0,
    },
    // Not Consumers sampled: only retail and on-premise recaps, each with the count it recorded.
    {
      label: "Counted for conversion",
      value: (m: Comparison["months"][number]) => sold.get(m.month)?.base ?? 0,
    },
    {
      label: "Conversion %",
      value: (m: Comparison["months"][number]) => sold.get(m.month)?.pct ?? 0,
      show: (value: number) => (value > 0 ? `${value.toFixed(1)}%` : "—"),
    },
    {
      label: "Approved recaps",
      value: (m: Comparison["months"][number]) => m.recaps,
      show: (value: number) => value.toLocaleString("en-US"),
    },
    { label: "Total engagements", value: (m: Comparison["months"][number]) => m.engagements },
    { label: "Samples logged by product", value: (m: Comparison["months"][number]) => m.samples },
  ];
  const first = months.findIndex((m) => all.some((c) => c.value(m) > 0));
  const used = first < 0 ? [] : months.slice(first);
  if (used.length < 2) return null;
  const columns = all.filter((c) => used.some((m) => c.value(m) > 0));
  return {
    columns: columns.map((c) => c.label),
    rows: used.map((m) => ({
      month: new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      }),
      cells: columns.map((c) => (c.show ?? n)(c.value(m))),
    })),
  };
}

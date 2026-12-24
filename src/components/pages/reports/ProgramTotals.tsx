import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ProgramTotalsQuery } from "@/api/queries/ProgramTotalsQuery";
import { UntrackedMetricsQuery } from "@/api/queries/UntrackedMetricsQuery";
import type { ProgramTotalsQuery as ProgramTotalsQueryType } from "@api/queries/__generated__/ProgramTotalsQuery.graphql";
import type { UntrackedMetricsQuery as UntrackedMetricsQueryType } from "@api/queries/__generated__/UntrackedMetricsQuery.graphql";
import { KpiExplainTrigger } from "@/components/ai/KpiExplanation";
import { NOT_TRACKED_TEXT, type KpiMetric } from "@/lib/kpiExplain";
import { changeBadge, hiddenChangeNote } from "@/lib/periodDelta";
import { KpiDeltaBadge } from "@/motion/StudioKpiCard";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { computePriorDateWindow } from "./programReportHelpers";
import { audienceGap, monthTable, totalRows, type MonthTable } from "./programTotalRows";
import { DidNotLoad } from "@/shared/RetryOnFailure";
import { SectionFinding } from "./SectionFinding";
import { perEventFinding } from "./sectionFindings";
import { ScrollTable } from "@/shared/ScrollTable";
import { NO_RECAPS_LINE } from "@/shared/emptyLine";

const META = { color: "var(--spark-text-meta)" } as const;
const ROW_LINE = { borderBottom: "1px solid var(--spark-hairline)" } as const;
const MONTHS_FIRST = 12;
/** Whole numbers, except an average small enough for its decimal to matter. */
const figure = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: value < 10 ? 1 : 0 });

/** A zero nobody could have filled in is said in words. */
const Zero: React.FC<{ tenantId: string; metric: KpiMetric }> = ({ tenantId, metric }) => {
  const { tenantKpiStatus } = useLazyLoadQuery<UntrackedMetricsQueryType>(
    UntrackedMetricsQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  return tenantKpiStatus.untrackedMetrics.includes(metric) ? (
    <span className="text-xs font-normal" style={META}>
      {NOT_TRACKED_TEXT}
    </span>
  ) : (
    <>0</>
  );
};

const ByMonth: React.FC<{ table: MonthTable }> = ({ table }) => {
  const [all, setAll] = useState(false);
  const hidden = table.rows.length - MONTHS_FIRST;
  return (
    <div className="mt-5">
      <h4 className="text-sm font-semibold m-0">By month</h4>
      <p className="text-xs m-0 mt-0.5 mb-1" style={META}>
        Counted by event date. The first and last months cover only the dates picked.
      </p>
      <ScrollTable>
        <table className="w-full text-sm tab-num border-collapse">
          <thead>
            <tr>
              {["Month", ...table.columns].map((column, i) => (
                <th
                  key={column}
                  scope="col"
                  className={`py-2 text-xs font-medium align-bottom ${i === 0 ? "text-left" : "text-right pl-2 sm:pl-3"}`}
                  style={{ ...META, ...ROW_LINE }}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map(({ month, cells }, r) => (
              <tr key={month} className={!all && r < hidden ? "hidden print:table-row" : undefined}>
                <th
                  scope="row"
                  className="py-2 text-left font-normal whitespace-nowrap"
                  style={ROW_LINE}
                >
                  {month}
                </th>
                {cells.map((cell, i) => (
                  <td key={table.columns[i]} className="py-2 pl-2 sm:pl-3 text-right" style={ROW_LINE}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {hidden > 0 ? (
        <button
          type="button"
          className="spark-btn-text mt-3 print:hidden"
          onClick={() => setAll((v) => !v)}
        >
          {all ? "Show the last 12 months" : `Show all ${table.rows.length} months`}
        </button>
      ) : null}
    </div>
  );
};

/** Shown in place of the totals when they could not be read, so a miss never looks like a zero. */
export const TotalsNotLoaded: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <DidNotLoad what="Program totals" onRetry={onRetry} className="mb-4" />
);

/**
 * The program's totals for the page's dates: who was sampled, what was sold
 * and how many recaps are behind it, beside the dates before them.
 */
const ProgramTotals: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
  /** How many times the reader has asked again; each one goes back to the server. */
  attempt?: number;
  onRetry: () => void;
}> = ({ tenantId, attempt = 0, onRetry, ...period }) => {
  const prior = computePriorDateWindow(period.startDate, period.endDate);
  const data = useLazyLoadQuery<ProgramTotalsQueryType>(
    ProgramTotalsQuery,
    {
      tenantId,
      ...period,
      priorStartDate: prior?.startDate ?? period.startDate,
      priorEndDate: prior?.endDate ?? period.startDate,
    },
    { fetchPolicy: attempt > 0 ? "network-only" : "store-or-network", fetchKey: attempt },
  );
  const comparison = data.tenantKpiComparison;
  const sampled = data.tenantConsumerBreakdown;
  const sampledBefore = data.priorBreakdown;
  const sales = data.tenantConversionKpis;
  const rows = useMemo(
    () => (comparison ? totalRows(comparison, { now: sampled, before: sampledBefore }) : []),
    [comparison, sampled, sampledBefore],
  );
  const table = useMemo(
    () =>
      comparison
        ? monthTable(comparison.months, sampled?.byMonth ?? [], sales?.byMonth ?? [])
        : null,
    [comparison, sampled, sales],
  );
  const recaps = rows.find((row) => row.key === "recaps");
  useFoldNumber(
    recaps?.value
      ? `${recaps.value.toLocaleString("en-US")} ${recaps.label.toLowerCase()}`
      : recaps
        ? NO_RECAPS_LINE
        : null,
  );
  // The server answers with nothing when it could not add them up; no recaps comes back as zeros.
  if (!comparison) return <TotalsNotLoaded onRetry={onRetry} />;
  if (rows.every((row) => !row.value && !row.previous)) return null;
  const gap = audienceGap(comparison);
  const hidden = hiddenChangeNote(rows.map((row) => row.change));
  // Said only where the row below prints a change against the dates before.
  const perEvent = rows.find((row) => row.key === "perEvent");
  const finding =
    perEvent?.change && changeBadge(perEvent.change) && perEvent.previous
      ? perEventFinding(
          figure(perEvent.value),
          figure(perEvent.previous),
          perEvent.value > perEvent.previous,
        )
      : null;

  return (
    <section className="spark-card p-5 mb-4" aria-label="Program totals">
      <h3 className="spark-section-subtitle">Program totals</h3>
      <SectionFinding text={finding} />
      <p className="text-xs m-0 mt-0.5 tab-num" style={META}>
        {comparison.currentLabel}, compared with {comparison.previousLabel}
        {hidden ? `. ${hidden}` : ""}
      </p>
      {gap ? (
        <p className="text-xs m-0 mt-0.5" style={META}>
          {gap}: not every recap form asked about first-time, brand-aware and willing to purchase, so
          no change is shown for those.
        </p>
      ) : null}
      <dl className="m-0 mt-2 grid lg:grid-cols-2 lg:gap-x-8">
        {rows.map((row) => {
          const badge = row.change ? changeBadge(row.change) : null;
          return (
            <div
              key={row.key}
              className="flex items-start justify-between gap-4 py-2 min-w-0"
              style={ROW_LINE}
            >
              <dt className="text-sm min-w-0">
                {row.label}
                {row.note ? (
                  <span className="block text-xs" style={META}>
                    {row.note}
                  </span>
                ) : null}
                {row.metric ? (
                  <KpiExplainTrigger
                    tenantId={tenantId}
                    metric={row.metric}
                    period={period}
                    label={row.label}
                    className="!w-auto block print:hidden"
                  >
                    <span className="spark-btn-text">
                      How it is counted
                    </span>
                  </KpiExplainTrigger>
                ) : null}
              </dt>
              <dd className="m-0 text-right shrink-0">
                <span className="inline-flex flex-wrap items-center justify-end gap-2 text-base font-semibold tab-num">
                  {badge ? <KpiDeltaBadge {...badge} /> : null}
                  <span>
                    {row.value === 0 && row.metric ? (
                      <Suspense fallback="0">
                        <Zero tenantId={tenantId} metric={row.metric} />
                      </Suspense>
                    ) : (
                      figure(row.value)
                    )}
                  </span>
                </span>
                {row.value || row.previous ? (
                  <span className="block text-xs tab-num" style={META}>
                    {row.previous == null ? "" : `was ${figure(row.previous)}`}
                  </span>
                ) : null}
              </dd>
            </div>
          );
        })}
      </dl>
      {table ? <ByMonth table={table} /> : null}
    </section>
  );
};

export default ProgramTotals;

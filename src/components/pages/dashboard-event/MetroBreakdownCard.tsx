import { useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { TenantMetroBreakdownQuery } from "@/api/queries/TenantMetroBreakdownQuery";
import type { TenantMetroBreakdownQuery as TenantMetroBreakdownQueryType } from "@api/queries/__generated__/TenantMetroBreakdownQuery.graphql";
import { EventTypeQuery } from "@/api/queries/EventTypeQuery";
import type { EventTypeQuery as EventTypeQueryType } from "@api/queries/__generated__/EventTypeQuery.graphql";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { useActiveTerritoryScope } from "@/store/territoryStore";
import { ScrollTable } from "@/shared/ScrollTable";

/**
 * Week by market, for brands whose events are named
 * "<Market> — <Corridor> · <date>" and have no city field to group by (see
 * `tenantMetroBreakdown` in spark-api's recaps/tenant_overview.py). It covers
 * the page's dates.
 *
 * Draws nothing with fewer than two markets, so brands that name their events
 * another way never see it.
 */

type MetricKey =
  | "consumersReached"
  | "samplesDistributed"
  | "productsSold"
  | "totalEngagements"
  | "eventCount";

const METRICS: { key: MetricKey; label: string }[] = [
  { key: "consumersReached", label: "Consumers reached" },
  { key: "samplesDistributed", label: "Samples distributed" },
  { key: "productsSold", label: "Products sold" },
  { key: "totalEngagements", label: "Total engagements" },
  { key: "eventCount", label: "Events" },
];

const WEEKS_FIRST = 12;

// "2026-07-02" -> "Jul 2" (local, no UTC shift — see wallDate in
// ImportConnecteamPdfModal.tsx for the same construction rationale).
const shortDate = (iso: string): string => {
  const [y, m, d] = iso.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

const fmtNum = (v: number) => v.toLocaleString();

type Props = { tenantId: string; startDate: string; endDate: string };

const MetroBreakdownCard: React.FC<Props> = ({ tenantId, startDate, endDate }) => {
  const territory = useActiveTerritoryScope();
  const [showAll, setShowAll] = useState(false);
  // undefined = "no explicit choice yet, use the smart default (first metric
  // with data)"; set = the user picked this metric and it sticks.
  const [metricOverride, setMetricOverride] = useState<MetricKey | undefined>(
    undefined,
  );
  // undefined = "no user override yet, use the auto-detected Field Sampling
  // type"; null = "user explicitly chose All event types."
  const [eventTypeOverride, setEventTypeOverride] = useState<
    string | null | undefined
  >(undefined);

  const eventTypesData = useLazyLoadQuery<EventTypeQueryType>(
    EventTypeQuery,
    { filters: { tenantId: tenantId ?? "" }, first: 50 },
    { fetchPolicy: "store-or-network" },
  );
  const eventTypes = useMemo(
    () =>
      (eventTypesData?.eventTypes?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [eventTypesData],
  );
  const defaultEventTypeId = useMemo(() => {
    const match = eventTypes.find(
      (t) => (t.name ?? "").trim().toLowerCase() === "field sampling",
    );
    return match ? String(match.id) : null;
  }, [eventTypes]);
  const effectiveEventTypeId =
    eventTypeOverride !== undefined ? eventTypeOverride : defaultEventTypeId;

  const data = useLazyLoadQuery<TenantMetroBreakdownQueryType>(
    TenantMetroBreakdownQuery,
    {
      tenantId,
      startDate,
      endDate,
      eventTypeId: effectiveEventTypeId,
    },
    { fetchPolicy: "store-or-network" },
  );

  const breakdown = data?.tenantMetroBreakdown;
  const metros = breakdown?.metros ?? [];
  const weeks = useMemo(() => breakdown?.weeks ?? [], [breakdown?.weeks]);

  // Smart default: keep the historical "Consumers reached" default when it
  // actually has data, but fall through to the first KPI that does — so a
  // samples-only program (Feel Free tracks structured samples, not per-metro
  // consumers) opens on "Samples distributed" instead of an all-zero table.
  // A user's explicit pick (metricOverride) always wins.
  const smartDefaultMetric = useMemo<MetricKey>(() => {
    const sumOf = (key: MetricKey) =>
      weeks.reduce(
        (wsum, week) =>
          wsum + week.cells.reduce((csum, c) => csum + (c[key] ?? 0), 0),
        0,
      );
    const preference: MetricKey[] = [
      "consumersReached",
      "samplesDistributed",
      "productsSold",
      "totalEngagements",
    ];
    for (const key of preference) {
      if (sumOf(key) > 0) return key;
    }
    return "consumersReached";
  }, [weeks]);
  const metric = metricOverride ?? smartDefaultMetric;

  // One market, or nothing recorded, is not a breakdown.
  const hasAnyValue = weeks.some((week) =>
    week.cells.some((c) =>
      METRICS.some((m) => Number(c[m.key] ?? 0) > 0),
    ),
  );
  const markets = `${metros.length} ${metros.length === 1 ? "market" : "markets"}`;
  useFoldNumber(metros.length > 0 ? markets : null);
  // Keep the card up after a choice of event type, or there is no way back.
  if ((metros.length < 2 || !hasAnyValue) && eventTypeOverride === undefined) return null;
  const hiddenWeeks = showAll ? 0 : Math.max(0, weeks.length - WEEKS_FIRST);

  return (
    <div className="spark-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="spark-section-title" data-fold-title>By metro area</h2>
          <p className="spark-section-note">
            Week by week, {markets}
            {territory.active ? ". Every territory: the territory filter does not apply here." : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {eventTypes.length > 1 && (
            <select
              value={effectiveEventTypeId ?? ""}
              onChange={(e) => setEventTypeOverride(e.target.value || null)}
              aria-label="Event type"
              className="text-xs"
              style={{
                padding: "6px 8px",
                borderRadius: "var(--spark-radius-control)",
                background: "rgba(var(--spark-ink-rgb),0.04)",
                border: "1px solid rgba(var(--spark-ink-rgb),0.12)",
                color: "var(--spark-text)",
              }}
            >
              <option value="">All event types</option>
              {eventTypes.map((t) => (
                <option key={String(t.id)} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={metric}
            onChange={(e) => setMetricOverride(e.target.value as MetricKey)}
            aria-label="Number shown"
            className="text-xs"
            style={{
              padding: "6px 8px",
              borderRadius: "var(--spark-radius-control)",
              background: "rgba(var(--spark-ink-rgb),0.04)",
              border: "1px solid rgba(var(--spark-ink-rgb),0.12)",
              color: "var(--spark-text)",
            }}
          >
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {weeks.length === 0 ? (
        <div
          className="text-xs py-6 text-center"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No activity in this date range.
        </div>
      ) : (
        <ScrollTable>
          <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--spark-border, #24292b)" }}>
                <th
                  className="text-left py-2 pr-3 font-normal text-spark-meta"
                >
                  Week of
                </th>
                {metros.map((metro) => (
                  <th
                    key={metro}
                    className="text-right py-2 px-3 font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {metro}
                  </th>
                ))}
                <th
                  className="text-right py-2 pl-3 font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  All markets
                </th>
              </tr>
            </thead>
            <tbody>
              {weeks.slice(hiddenWeeks).map((week) => {
                const total = week.cells.reduce(
                  (sum, c) => sum + (c[metric] ?? 0),
                  0,
                );
                return (
                  <tr
                    key={`${week.isoYear}-${week.isoWeek}`}
                    style={{ borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.05)" }}
                  >
                    <td className="py-2 pr-3" style={{ color: "var(--spark-text-secondary)" }}>
                      {shortDate(week.weekStart)}
                    </td>
                    {metros.map((metro) => {
                      const cell = week.cells.find((c) => c.metro === metro);
                      return (
                        <td
                          key={metro}
                          className="text-right py-2 px-3 tabular-nums"
                          style={{
                            color: cell
                              ? "rgba(var(--spark-ink-rgb),0.9)"
                              : "rgba(var(--spark-ink-rgb),0.25)",
                          }}
                        >
                          {cell ? fmtNum(cell[metric] ?? 0) : "—"}
                        </td>
                      );
                    })}
                    <td
                      className="text-right py-2 pl-3 tabular-nums font-semibold"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {fmtNum(total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {weeks.length > WEEKS_FIRST ? (
            <button
              type="button"
              className="mt-3 text-sm underline print:hidden"
              style={{ color: "var(--spark-text-secondary)" }}
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? `Show the last ${WEEKS_FIRST} weeks` : `Show all ${weeks.length} weeks`}
            </button>
          ) : null}
        </ScrollTable>
      )}
    </div>
  );
};

export default MetroBreakdownCard;

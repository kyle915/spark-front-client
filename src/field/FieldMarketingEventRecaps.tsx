import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/store/authStore";
import { clientOrigin } from "@/utils/publicHosts";
import { postGql } from "./fieldMarketingGql";
import PushToPlanSheet from "./PushToPlanSheet";
import type { RecapKind } from "./planResultsApi";

type Manager = { market: string; marketLabel: string; name: string };

type EventRecapRow = {
  id: string;
  kind: RecapKind;
  uuid: string;
  date: string;
  type: string;
  typeLabel: string;
  name: string;
  place: string;
  cityState: string;
  market: string;
  marketLabel: string;
  baName: string;
  consumersSampled: number | null;
  samples: number | null;
  samplesLabel: string;
  sampleFormat: string;
  /** 4oz pours served — separate from cans; null on recaps that didn't ask. */
  pours: number | null;
  emails: number | null;
  planId: string | null;
  planName: string;
  planCode: string | null;
  href: string;
};

type EventRecaps = {
  start: string;
  end: string;
  canAttach: boolean;
  truncated: boolean;
  rows: EventRecapRow[];
};

type Attached = "" | "attached" | "unattached";

const TYPES = [
  { id: "event", label: "Event" },
  { id: "guerilla", label: "Guerilla" },
  { id: "seeding", label: "Seeding" },
];

const QUERY = `
  query FieldMarketingEventRecaps(
    $tenantId: ID, $month: String, $start: String, $end: String,
    $markets: [String!], $types: [String!], $attached: String
  ) {
    fieldMarketingEventRecaps(
      tenantId: $tenantId, month: $month, start: $start, end: $end,
      markets: $markets, types: $types, attached: $attached
    ) {
      start end canAttach truncated
      rows {
        id kind uuid date type typeLabel name place cityState market marketLabel
        baName consumersSampled samples samplesLabel sampleFormat pours emails
        planId planName planCode href
      }
    }
  }
`;

function fmtNum(value: number | null): string {
  return value == null ? "—" : value.toLocaleString();
}

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function toggle(set: string[], id: string): string[] {
  return set.includes(id) ? set.filter((v) => v !== id) : [...set, id];
}

/**
 * Approved Event / Guerilla / Seeding recaps in the selected RMM's markets
 * for the scorecard's month. Rows are listed, never summed — several BAs on
 * one event each report that event's numbers.
 */
export default function FieldMarketingEventRecaps({
  month,
  market,
  managers,
  onAttached,
}: {
  month: string;
  market: string;
  managers: Manager[];
  onAttached?: () => void;
}) {
  const { tenantId } = useAuthStore();
  const [markets, setMarkets] = useState<string[]>(market ? [market] : []);
  const [types, setTypes] = useState<string[]>([]);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [attached, setAttached] = useState<Attached>("");
  const [data, setData] = useState<EventRecaps | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<EventRecapRow | null>(null);

  const [scopedTo, setScopedTo] = useState(market);
  if (scopedTo !== market) {
    setScopedTo(market);
    setMarkets(market ? [market] : []);
  }

  useEffect(() => {
    setStart("");
    setEnd("");
  }, [month]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await postGql<{ fieldMarketingEventRecaps: EventRecaps }>(
        QUERY,
        {
          tenantId: tenantId || null,
          month,
          start: start || null,
          end: end || null,
          markets: markets.length ? markets : null,
          types: types.length ? types : null,
          attached: attached || null,
        },
      );
      setData(res.fieldMarketingEventRecaps);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load recaps.");
    } finally {
      setLoading(false);
    }
  }, [tenantId, month, start, end, markets, types, attached]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = data?.rows ?? [];
  const onPlan = rows.filter((r) => r.planId).length;
  const recapUrl = (row: EventRecapRow) =>
    data?.canAttach ? row.href : `${clientOrigin()}${row.href}`;
  const marketChips = [
    ...managers.map((m) => ({ id: m.market, label: m.marketLabel })),
    { id: "unassigned", label: "No market" },
  ];

  return (
    <section className="space-y-3" aria-label="Event recaps">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="spark-title text-lg font-semibold">Event recaps</p>
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Approved Event, Guerilla and Seeding recaps
            {data ? ` · ${dayLabel(data.start)} – ${dayLabel(data.end)}` : ""}.
            Retail sampling recaps stay on the Recaps tab.
          </p>
        </div>
        {data ? (
          <p className="mono text-[11px] font-medium" style={{ color: "var(--spark-text-meta)" }}>
            {rows.length} recap{rows.length === 1 ? "" : "s"} · {onPlan} on a
            plan
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 items-center" aria-label="Markets">
        <button
          type="button"
          className={`pill-btn ${markets.length === 0 ? "on" : ""}`}
          onClick={() => setMarkets([])}
        >
          All markets
        </button>
        {marketChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            aria-pressed={markets.includes(chip.id)}
            className={`pill-btn ${markets.includes(chip.id) ? "on" : ""}`}
            onClick={() => setMarkets((cur) => toggle(cur, chip.id))}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={types.includes(t.id)}
            className={`pill-btn ${types.includes(t.id) ? "on" : ""}`}
            onClick={() => setTypes((cur) => toggle(cur, t.id))}
          >
            {t.label}
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-xs opacity-80">
          From
          <input
            type="date"
            className="input input-xs input-bordered bg-transparent"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs opacity-80">
          To
          <input
            type="date"
            className="input input-xs input-bordered bg-transparent"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        {start || end ? (
          <button
            type="button"
            className="spark-btn-ghost text-xs"
            onClick={() => {
              setStart("");
              setEnd("");
            }}
          >
            Use month
          </button>
        ) : null}
        <select
          className="select select-xs select-bordered bg-transparent"
          value={attached}
          onChange={(e) => setAttached(e.target.value as Attached)}
          aria-label="Attached to a plan"
        >
          <option value="">On a plan or not</option>
          <option value="attached">On a plan</option>
          <option value="unattached">Not on a plan</option>
        </select>
      </div>

      {error ? (
        <p className="text-sm font-medium" style={{ color: "var(--spark-flag-ink, #a8340f)" }}>
          {error}
        </p>
      ) : null}

      <div className="spark-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table table-sm w-full border-collapse">
            <thead>
              <tr
                className="text-left text-[11px] font-semibold uppercase tracking-[0.08em]"
                style={{
                  background: "var(--spark-surface-2)",
                  borderBottom: "1px solid var(--spark-border)",
                  color: "var(--spark-text-meta)",
                }}
              >
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Event / venue</th>
                <th className="px-3 py-2.5">Market</th>
                <th className="px-3 py-2.5">BA</th>
                <th className="px-3 py-2.5 text-right">Consumers sampled</th>
                <th className="px-3 py-2.5 text-right">Cans sampled</th>
                <th className="px-3 py-2.5 text-right">Emails</th>
                <th className="px-3 py-2.5">Plan</th>
                <th className="px-3 py-2.5 text-right" />
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-6 text-sm"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Loading…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-6 text-sm"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    No approved event recaps for this filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={`${row.kind}-${row.id}`}
                    className="spark-row-hover transition-colors"
                    style={{ borderBottom: "1px solid var(--spark-hairline)" }}
                  >
                    <td
                      className="px-3 py-2.5 align-top whitespace-nowrap tab-num font-medium"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {dayLabel(row.date)}
                    </td>
                    <td
                      className="px-3 py-2.5 align-top whitespace-nowrap"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {row.typeLabel}
                    </td>
                    <td className="px-3 py-2.5 align-top min-w-[12rem]">
                      <p
                        className="font-semibold leading-snug"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {row.name}
                      </p>
                      {row.cityState || row.place ? (
                        <p
                          className="text-[11px] leading-snug mt-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {row.cityState || row.place}
                        </p>
                      ) : null}
                    </td>
                    <td
                      className="px-3 py-2.5 align-top whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {row.marketLabel}
                    </td>
                    <td
                      className="px-3 py-2.5 align-top whitespace-nowrap"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {row.baName || "—"}
                    </td>
                    <td
                      className={`px-3 py-2.5 align-top text-right tab-num ${row.consumersSampled != null ? "font-semibold" : ""}`}
                      style={{
                        color:
                          row.consumersSampled != null
                            ? "var(--spark-text)"
                            : "var(--spark-faint)",
                      }}
                    >
                      {fmtNum(row.consumersSampled)}
                    </td>
                    <td
                      className="px-3 py-2.5 align-top text-right tab-num"
                      title={
                        [row.samplesLabel, row.sampleFormat]
                          .filter(Boolean)
                          .join(" · ") || undefined
                      }
                    >
                      <span
                        className={row.samples != null ? "font-semibold" : ""}
                        style={{
                          color:
                            row.samples != null
                              ? "var(--spark-text)"
                              : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(row.samples)}
                      </span>
                      {row.sampleFormat ? (
                        <p
                          className="text-[10px] whitespace-nowrap"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {row.sampleFormat}
                        </p>
                      ) : null}
                      {row.pours != null ? (
                        <p
                          className="text-[10px] font-medium whitespace-nowrap"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          + {row.pours.toLocaleString()} 4oz pours
                        </p>
                      ) : null}
                    </td>
                    <td
                      className={`px-3 py-2.5 align-top text-right tab-num ${row.emails != null ? "font-semibold" : ""}`}
                      style={{
                        color:
                          row.emails != null
                            ? "var(--spark-text)"
                            : "var(--spark-faint)",
                      }}
                    >
                      {fmtNum(row.emails)}
                    </td>
                    <td className="px-3 py-2.5 align-top min-w-[9rem]">
                      {row.planId ? (
                        <span className="text-xs" style={{ color: "var(--spark-text)" }}>
                          {row.planName}
                          {row.planCode ? (
                            <span style={{ color: "var(--spark-text-meta)" }}>
                              {" "}
                              · {row.planCode}
                            </span>
                          ) : null}
                        </span>
                      ) : data?.canAttach ? (
                        <button
                          type="button"
                          className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-medium"
                          onClick={() => setTarget(row)}
                        >
                          Attach
                        </button>
                      ) : (
                        <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                          Not on a plan
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                      <a
                        href={recapUrl(row)}
                        className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-medium inline-flex items-center"
                      >
                        Open recap
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {data?.truncated ? (
        <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
          Showing the newest 300. Narrow the dates or markets to see the rest.
        </p>
      ) : null}
      <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
        Each BA files their own recap, so one event can show several rows with
        the same event numbers — rows aren't added up. Market comes from the
        recap's own address, else the plan it's on.
      </p>

      {target ? (
        <PushToPlanSheet
          open
          onOpenChange={(next) => {
            if (!next) setTarget(null);
          }}
          recapId={target.id}
          kind={target.kind}
          recapName={target.name}
          onChanged={() => {
            void load();
            onAttached?.();
          }}
        />
      ) : null}
    </section>
  );
}

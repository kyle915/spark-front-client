import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import {
  inkAccentOnLight,
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import LiveShiftMapPanel from "./LiveShiftMapPanel";
import {
  buildLiveShiftMapPoints,
  countLiveBoardFilterBuckets,
  filterLiveBoardShifts,
  type LiveBoardFilterKey,
} from "./liveBoardFilters";

/**
 * Public, no-login client-live page. The signed token in the URL is the auth;
 * it fetches the branded live JSON from the backend public endpoint and shows
 * the client "who's working my campaign right now." Auto-refreshes every 60s.
 * No Relay/JWT — a plain fetch, so it works for a logged-out client.
 */
type BA = { name: string; status: string; clockInAt: string | null };
type Shift = {
  venue: string;
  startTime: string | null;
  endTime: string | null;
  lat?: number | null;
  lng?: number | null;
  assigned: BA[];
};
type Payload = {
  brand: { name: string; primaryColor: string | null };
  date: string;
  onClock: number;
  noShows: number;
  shiftsToday: number;
  shiftsThisMonth: number;
  shifts: Shift[];
  error?: string;
  message?: string;
};

const STATUS_LABEL: Record<string, string> = {
  clocked_in: "On the clock",
  clocked_out: "Done",
  no_show: "Not arrived",
  missed: "No-show",
  awaiting: "Arriving",
  upcoming: "Upcoming",
};

const fmtTime = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).replace(":00", "");
};

function apiOrigin(): string {
  try {
    return new URL(import.meta.env.VITE_GRAPHQL_ENDPOINT as string).origin;
  } catch {
    return "";
  }
}

export default function SparkClientLive() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Payload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${apiOrigin()}/api/public/client-live/${token}`);
        const json = (await res.json()) as Payload;
        if (cancelled) return;
        if (!res.ok || json.error) {
          setErr(json.message || "This link isn't valid.");
          setData(null);
        } else {
          setData(json);
          setErr(null);
        }
      } catch {
        if (!cancelled) setErr("Couldn't load the live view.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, tick]);

  const accent = safeButtonAccent(data?.brand.primaryColor || "#C4D82E");
  const accentInk = inkOnAccent(accent);
  const [statusFilter, setStatusFilter] = useState<LiveBoardFilterKey>("all");
  const [venueQuery, setVenueQuery] = useState("");
  const allShifts = useMemo(() => data?.shifts ?? [], [data?.shifts]);
  const filterCounts = useMemo(
    () => countLiveBoardFilterBuckets(allShifts),
    [allShifts],
  );
  const visibleShifts = useMemo(
    () =>
      filterLiveBoardShifts(allShifts, {
        filter: statusFilter,
        query: venueQuery,
      }),
    [allShifts, statusFilter, venueQuery],
  );
  const mapPoints = useMemo(
    () => buildLiveShiftMapPoints(visibleShifts, { includeBaFixes: false }),
    [visibleShifts],
  );
  const today = useMemo(
    () =>
      data?.date
        ? new Date(`${data.date}T00:00:00`).toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })
        : "",
    [data?.date],
  );

  if (err) {
    return (
      <div style={wrap}>
        <div style={{ ...card, textAlign: "center", maxWidth: 420 }}>
          <p style={{ fontSize: 15, opacity: 0.8 }}>{err}</p>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div style={wrap}>
        <p style={{ opacity: 0.6 }}>Loading…</p>
      </div>
    );
  }

  return (
    <div style={wrap}>
      <div style={{ width: "100%", maxWidth: 720 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0 }}>{data.brand.name}</h1>
          <span style={{ fontSize: 13, opacity: 0.6 }}>Live · {today}</span>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "16px 0 22px" }}>
          <Stat label="On the clock" value={data.onClock} accent={accent} big />
          <Stat label="Shifts today" value={data.shiftsToday} accent={accent} />
          <Stat label="This month" value={data.shiftsThisMonth} accent={accent} />
          {data.noShows > 0 ? <Stat label="Not arrived" value={data.noShows} accent="#EF5A2A" /> : null}
        </div>

        {data.shifts.length === 0 ? (
          <div style={{ ...card, textAlign: "center" }}>
            <p style={{ opacity: 0.7 }}>No shifts scheduled today.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {data.shifts.length > 1 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {(
                    [
                      { id: "all", label: `All (${filterCounts.all})` },
                      { id: "clocked_in", label: `On the clock (${filterCounts.clocked_in})` },
                      { id: "late", label: `Not arrived (${filterCounts.late})` },
                      { id: "awaiting", label: `Starting (${filterCounts.awaiting})` },
                      { id: "done", label: `Done (${filterCounts.done})` },
                    ] as const
                  ).map((pillItem) => {
                    const active = statusFilter === pillItem.id;
                    return (
                      <button
                        key={pillItem.id}
                        type="button"
                        onClick={() => setStatusFilter(pillItem.id)}
                        style={{
                          padding: "5px 11px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          border: active ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.12)",
                          background: active ? accent : "#ffffff",
                          color: active ? accentInk : "#14181a",
                        }}
                      >
                        {pillItem.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="search"
                  value={venueQuery}
                  onChange={(e) => setVenueQuery(e.target.value)}
                  placeholder="Filter venues…"
                  aria-label="Filter venues"
                  style={{
                    padding: "6px 11px",
                    borderRadius: 10,
                    border: "1px solid rgba(0,0,0,0.14)",
                    background: "#ffffff",
                    fontSize: 13,
                    color: "#14181a",
                    minWidth: 170,
                  }}
                />
              </div>
            ) : null}

            <LiveShiftMapPanel points={mapPoints} tone="light" />

            {visibleShifts.length === 0 ? (
              <div style={{ ...card, textAlign: "center" }}>
                <p style={{ opacity: 0.7, margin: 0 }}>
                  No shifts match that filter.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("all");
                      setVenueQuery("");
                    }}
                    style={{
                      background: "none",
                      border: 0,
                      textDecoration: "underline",
                      fontWeight: 600,
                      cursor: "pointer",
                      color: "inherit",
                    }}
                  >
                    Reset
                  </button>
                </p>
              </div>
            ) : (
              visibleShifts.map((s, i) => (
              <div key={i} style={card}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                  <strong style={{ fontSize: 15 }}>{s.venue}</strong>
                  <span style={{ fontSize: 12, opacity: 0.55 }}>
                    {fmtTime(s.startTime)}
                    {s.endTime ? `–${fmtTime(s.endTime)}` : ""}
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {s.assigned.map((ba, j) => {
                    const on = ba.status === "clocked_in";
                    const bad = ba.status === "no_show" || ba.status === "missed";
                    return (
                      <span
                        key={j}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 13,
                          padding: "4px 10px",
                          borderRadius: 999,
                          background: on ? accent : bad ? "rgba(239,90,42,0.14)" : "rgba(0,0,0,0.05)",
                          color: on ? accentInk : bad ? "#EF5A2A" : "inherit",
                          border: on ? "none" : "1px solid rgba(0,0,0,0.12)",
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: 999, background: on ? accentInk : bad ? "#EF5A2A" : "#999", opacity: 0.8 }} />
                        {ba.name}
                        <span style={{ opacity: 0.7, fontSize: 11 }}>· {STATUS_LABEL[ba.status] ?? ba.status}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
              ))
            )}
          </div>
        )}

        <p style={{ fontSize: 11, opacity: 0.4, marginTop: 20, textAlign: "center" }}>
          Live field view · powered by Spark by Ignite · refreshes automatically
        </p>
      </div>
    </div>
  );
}

const Stat: React.FC<{ label: string; value: number; accent: string; big?: boolean }> = ({
  label,
  value,
  accent,
  big,
}) => (
  <div
    style={{
      flex: big ? "1 1 140px" : "1 1 100px",
      padding: "14px 16px",
      borderRadius: 16,
      background: "#ffffff",
      border: "1px solid rgba(0,0,0,0.08)",
      borderTop: `3px solid ${safeButtonAccent(accent)}`,
    }}
  >
    <div style={{ fontSize: big ? 34 : 24, fontWeight: 800, color: inkAccentOnLight(accent), lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    <div style={{ fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.55, marginTop: 4 }}>
      {label}
    </div>
  </div>
);

const wrap: React.CSSProperties = {
  minHeight: "100vh",
  background: "#fafafa",
  color: "#14181a",
  display: "flex",
  justifyContent: "center",
  alignItems: "flex-start",
  padding: "40px 20px",
  fontFamily: "system-ui, -apple-system, sans-serif",
};

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid rgba(0,0,0,0.08)",
  borderRadius: 18,
  padding: 16,
};

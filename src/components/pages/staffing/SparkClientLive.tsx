import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import { useVisibilityInterval } from "@/hooks/useVisibilityInterval";
import {
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import {
  tenantLogoCandidates,
  tenantLogoPlate,
} from "@/layout/tenantLogo";
import { SparkMark } from "@/recap/SparkMark";
import {
  FusedKpiHeaderBand,
  type FusedKpiTile,
} from "@/components/charts/FusedKpiHeaderBand";
import {
  buildLiveShiftMapPoints,
  countLiveBoardFilterBuckets,
  filterLiveBoardShifts,
  type LiveBoardFilterKey,
} from "./liveBoardFilters";

const LazyLiveShiftMapPanel = lazy(() => import("./LiveShiftMapPanel"));

/**
 * Public, no-login client-live page. The signed token in the URL is the auth;
 * it fetches the branded live JSON from the backend public endpoint and shows
 * the client "who's working my campaign right now." Auto-refreshes every 60s.
 * No Relay/JWT — a plain fetch, so it works for a logged-out client.
 */
type BA = {
  id?: string | number | null;
  uuid?: string | null;
  name: string;
  status: string;
  clockInAt: string | null;
};
type Shift = {
  id?: string | number | null;
  uuid?: string | null;
  eventUuid?: string | null;
  venue: string;
  startTime: string | null;
  endTime: string | null;
  lat?: number | null;
  lng?: number | null;
  assigned: BA[];
};

const shiftStableKey = (s: Shift, occurrence: number): string => {
  const explicit = s.uuid ?? s.eventUuid ?? (s.id != null ? String(s.id) : null);
  if (explicit) return occurrence > 0 ? `${explicit}#${occurrence}` : explicit;
  const base = `${s.venue}|${s.startTime ?? ""}|${s.endTime ?? ""}|${s.assigned
    .map((a) => a.name)
    .join(",")}`;
  return occurrence > 0 ? `${base}#${occurrence}` : base;
};

const baStableKey = (ba: BA, occurrence: number): string => {
  const explicit = ba.uuid ?? (ba.id != null ? String(ba.id) : null);
  if (explicit) return occurrence > 0 ? `${explicit}#${occurrence}` : explicit;
  const base = `${ba.name}|${ba.clockInAt ?? ""}|${ba.status}`;
  return occurrence > 0 ? `${base}#${occurrence}` : base;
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
  const [logoFailed, setLogoFailed] = useState(false);

  useVisibilityInterval(() => {
    setTick((t) => t + 1);
  }, 60_000);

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

  const accent = safeButtonAccent(data?.brand.primaryColor || "#14160f");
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

  const brandLogoUrl = useMemo(
    () =>
      data?.brand.name
        ? (tenantLogoCandidates({ name: data.brand.name })[0] ?? null)
        : null,
    [data?.brand.name],
  );
  const brandLogoPlate = useMemo(
    () =>
      data?.brand.name
        ? tenantLogoPlate({ name: data.brand.name }, true)
        : "light",
    [data?.brand.name],
  );

  if (err) {
    return (
      <div
        data-theme="spark-v2"
        data-spark-mode="light"
        style={wrap}
      >
        <div style={{ ...card, textAlign: "center", maxWidth: 440, padding: "28px 24px" }}>
          <div style={{ marginBottom: 14, display: "flex", justifyContent: "center" }}>
            <SparkMark height={30} />
          </div>
          <p style={{ fontSize: 15, fontWeight: 600, margin: "0 0 6px", color: "#14160f" }}>
            Live link unavailable
          </p>
          <p style={{ fontSize: 13.5, color: "#5c6154", margin: 0 }}>{err}</p>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div
        data-theme="spark-v2"
        data-spark-mode="light"
        style={wrap}
        aria-busy="true"
        aria-label="Loading live campaign shifts"
      >
        <div style={{ width: "100%", maxWidth: 760 }} className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="skeleton-block rounded-lg" style={{ height: 32, width: 220 }} />
            <div className="skeleton-block rounded-full" style={{ height: 24, width: 112 }} />
          </div>
          <div
            className="grid grid-cols-2 sm:grid-cols-4 overflow-hidden"
            style={{
              background: "#ffffff",
              border: "1px solid #e2e4d8",
              borderRadius: 12,
            }}
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="px-4 py-3.5 space-y-2"
                style={{
                  borderLeft: i > 0 ? "1px solid #e2e4d8" : undefined,
                }}
              >
                <div className="skeleton-block rounded" style={{ height: 11, width: 76 }} />
                <div className="skeleton-block rounded" style={{ height: 26, width: 44 }} />
              </div>
            ))}
          </div>
          <div className="skeleton-block rounded-2xl w-full" style={{ height: 220 }} />
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} style={card} className="space-y-2.5">
                <div className="skeleton-block rounded" style={{ height: 16, width: "54%" }} />
                <div className="skeleton-block rounded-full" style={{ height: 24, width: 148 }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-theme="spark-v2"
      data-spark-mode="light"
      style={wrap}
    >
      <div style={{ width: "100%", maxWidth: 760 }}>
        {/* Co-branded editorial header */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            paddingBottom: 16,
            marginBottom: 18,
            borderBottom: "1px solid #e2e4d8",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            {brandLogoUrl && !logoFailed ? (
              <>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: brandLogoPlate === "dark" ? "5px 9px" : 0,
                    borderRadius: 8,
                    background: brandLogoPlate === "dark" ? "#0A0B0D" : "transparent",
                  }}
                >
                  <img
                    src={brandLogoUrl}
                    alt={data.brand.name}
                    onError={() => setLogoFailed(true)}
                    style={{ height: 28, maxWidth: 132, width: "auto", objectFit: "contain" }}
                  />
                </span>
                <span aria-hidden style={{ width: 1, height: 22, background: "#dcddd5" }} />
                <SparkMark height={32} />
              </>
            ) : (
              <SparkMark height={32} />
            )}
          </div>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "5px 11px",
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              background: data.onClock > 0 ? "rgba(43, 76, 8, 0.1)" : "rgba(20, 22, 15, 0.05)",
              color: data.onClock > 0 ? "#2b4c08" : "#5c6154",
              border: `1px solid ${data.onClock > 0 ? "rgba(43, 76, 8, 0.24)" : "#dcddd5"}`,
            }}
          >
            <span
              className={data.onClock > 0 ? "spark-live-pulse" : undefined}
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                background: data.onClock > 0 ? "#2b4c08" : "#7a7f70",
                color: data.onClock > 0 ? "#2b4c08" : "#7a7f70",
              }}
            />
            {data.onClock > 0 ? "Live in field" : "Scheduled"}
          </span>
        </header>

        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
          <h1
            className="display"
            style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.025em", margin: 0, color: "#14160f" }}
          >
            {data.brand.name}
          </h1>
          <span className="tab-num" style={{ fontSize: 13, color: "#5c6154" }}>
            {today}
          </span>
        </div>

        {(() => {
          const kpiItems: FusedKpiTile[] = [
            {
              key: "on-clock",
              label: "On the clock",
              figure: (
                <span className="inline-flex items-center gap-2">
                  {data.onClock > 0 ? (
                    <span
                      className="spark-live-pulse shrink-0"
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 999,
                        background: "#2b4c08",
                        color: "#2b4c08",
                      }}
                    />
                  ) : null}
                  <span>{data.onClock}</span>
                </span>
              ),
            },
            {
              key: "shifts-today",
              label: "Shifts today",
              figure: data.shiftsToday,
            },
            {
              key: "this-month",
              label: "This month",
              figure: data.shiftsThisMonth,
            },
            ...(data.noShows > 0
              ? [
                  {
                    key: "not-arrived",
                    label: "Not arrived",
                    figure: (
                      <span style={{ color: "#d2481b" }}>{data.noShows}</span>
                    ),
                  },
                ]
              : []),
          ];
          return (
            <div
              className="overflow-hidden"
              style={{
                background: "#ffffff",
                border: "1px solid #e2e4d8",
                borderRadius: 12,
                margin: "16px 0 22px",
              }}
            >
              <FusedKpiHeaderBand
                items={kpiItems}
                ariaLabel="Live campaign summary"
                className="!border-b-0"
              />
            </div>
          );
        })()}

        {data.shifts.length === 0 ? (
          <div style={{ ...card, textAlign: "center", padding: "32px 20px" }}>
            <p style={{ fontWeight: 600, margin: "0 0 4px", color: "#14160f" }}>
              No shifts scheduled today
            </p>
            <p style={{ fontSize: 13, color: "#5c6154", margin: 0 }}>
              Active shifts appear here automatically as ambassadors check in.
            </p>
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
                        className="spark-press tab-num"
                        style={{
                          padding: "6px 12px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          border: active ? `1px solid ${accent}` : "1px solid #dcddd5",
                          background: active ? accent : "#ffffff",
                          color: active ? accentInk : "#14160f",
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
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: "1px solid #dcddd5",
                    background: "#ffffff",
                    fontSize: 13,
                    color: "#14160f",
                    minWidth: 180,
                  }}
                />
              </div>
            ) : null}

            {mapPoints.length > 0 ? (
              <Suspense fallback={null}>
                <LazyLiveShiftMapPanel points={mapPoints} tone="light" />
              </Suspense>
            ) : null}

            {visibleShifts.length === 0 ? (
              <div style={{ ...card, textAlign: "center", padding: "24px 16px" }}>
                <p style={{ color: "#5c6154", margin: 0, fontSize: 13.5 }}>
                  No shifts match that filter.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("all");
                      setVenueQuery("");
                    }}
                    className="spark-press"
                    style={{
                      background: "none",
                      border: 0,
                      textDecoration: "underline",
                      fontWeight: 600,
                      cursor: "pointer",
                      color: "#14160f",
                    }}
                  >
                    Reset filters
                  </button>
                </p>
              </div>
            ) : (() => {
              const seenShiftKeys = new Map<string, number>();
              return visibleShifts.map((s) => {
                const rawShiftKey = shiftStableKey(s, 0);
                const occ = seenShiftKeys.get(rawShiftKey) ?? 0;
                seenShiftKeys.set(rawShiftKey, occ + 1);
                const sKey = shiftStableKey(s, occ);
                const seenBaKeys = new Map<string, number>();
                return (
                  <div key={sKey} style={card}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                      <strong style={{ fontSize: 15, letterSpacing: "-0.01em", color: "#14160f" }}>{s.venue}</strong>
                      <span className="tab-num" style={{ fontSize: 12, color: "#5c6154" }}>
                        {fmtTime(s.startTime)}
                        {s.endTime ? `–${fmtTime(s.endTime)}` : ""}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {s.assigned.map((ba) => {
                        const rawBaKey = baStableKey(ba, 0);
                        const baOcc = seenBaKeys.get(rawBaKey) ?? 0;
                        seenBaKeys.set(rawBaKey, baOcc + 1);
                        const bKey = baStableKey(ba, baOcc);
                        const on = ba.status === "clocked_in";
                        const bad = ba.status === "no_show" || ba.status === "missed";
                        return (
                          <span
                            key={bKey}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              fontSize: 13,
                              fontWeight: 500,
                              padding: "4px 10px",
                              borderRadius: 999,
                              background: on ? accent : bad ? "rgba(210, 72, 27, 0.1)" : "#f6f6f2",
                              color: on ? accentInk : bad ? "#a8340f" : "#14160f",
                              border: on ? "none" : `1px solid ${bad ? "rgba(210, 72, 27, 0.28)" : "#e2e4d8"}`,
                            }}
                          >
                            <span
                              className={on ? "spark-live-pulse" : undefined}
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: 999,
                                background: on ? accentInk : bad ? "#d2481b" : "#7a7f70",
                                color: on ? accentInk : bad ? "#d2481b" : "#7a7f70",
                              }}
                            />
                            {ba.name}
                            <span style={{ opacity: 0.78, fontSize: 11 }}>· {STATUS_LABEL[ba.status] ?? ba.status}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        <p
          className="mono"
          style={{
            fontSize: 11,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "#7a7f70",
            marginTop: 24,
            textAlign: "center",
          }}
        >
          Live field view · Spark by Ignite · Refreshes every 60s
        </p>
      </div>
    </div>
  );
}

const wrap: React.CSSProperties = {
  minHeight: "100dvh",
  background: "#f6f6f2",
  color: "#14160f",
  display: "flex",
  justifyContent: "center",
  alignItems: "flex-start",
  padding: "32px 18px calc(40px + env(safe-area-inset-bottom, 0px))",
  fontFamily: "var(--font-body, 'Space Grotesk', system-ui, -apple-system, sans-serif)",
};

const card: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #e2e4d8",
  borderRadius: 12,
  padding: 16,
};

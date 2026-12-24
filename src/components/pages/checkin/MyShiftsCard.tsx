import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
} from "lucide-react";
import { downloadShiftsIcs } from "@/public/jobs/shiftCalendar";
import { card } from "./checkinStyles";
import { apiOrigin, fetchWithTimeout, fmtDay, fmtTime } from "./checkinHelpers";
import {
  buildUpcomingShiftDirectionsUrl,
  formatHours,
  formatUpcomingShiftLocation,
  formatUpcomingShiftTimeRange,
  parseShiftHistory,
  shiftStatusView,
  upcomingShiftToCalendarData,
  type ParsedShiftHistory,
  type ShiftHistory,
  type UpcomingShiftStatus,
} from "./shiftHistory";

const TONE: Record<"wait" | "ok" | "done", { bg: string; fg: string }> = {
  wait: { bg: "#fef3c7", fg: "#78350f" },
  ok: { bg: "#e0f2fe", fg: "#0c4a6e" },
  done: { bg: "#dcfce7", fg: "#14532d" },
};

const UPCOMING_STATUS_STYLE: Record<
  UpcomingShiftStatus,
  { label: string; bg: string; fg: string }
> = {
  confirmed: { label: "Confirmed", bg: "#dcfce7", fg: "#14532d" },
  assigned: { label: "Assigned", bg: "#e0f2fe", fg: "#0c4a6e" },
};

const actionPillStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  minHeight: 44,
  padding: "0 12px",
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(23, 26, 28, 0.16)",
  background: "#ffffff",
  color: "#171a1c",
  fontSize: 13,
  fontWeight: 600,
  textDecoration: "none",
  cursor: "pointer",
  flex: "1 1 auto",
  boxSizing: "border-box",
};

const feedBtnStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  minHeight: 44,
  padding: "0 12px",
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(23, 26, 28, 0.16)",
  background: "#ffffff",
  color: "#171a1c",
  fontSize: 13,
  fontWeight: 600,
  textDecoration: "none",
  cursor: "pointer",
  flex: "1 1 auto",
  boxSizing: "border-box",
};

type ShiftsTab = "upcoming" | "past";

function normalizeInitialHistory(
  initialHistory: ShiftHistory | null | undefined,
): ParsedShiftHistory | null {
  if (!initialHistory) return null;
  return parseShiftHistory(initialHistory);
}

/**
 * "My hours & shifts" — collapsed by default so it never gets in the way of
 * clocking in or filing a recap. Opening it loads the BA's upcoming shifts,
 * personal live calendar feed, and recent worked hours for this brand
 * (strictly rate-free — no dollar amounts).
 */
export const MyShiftsCard: React.FC<{
  code: string;
  token: string | null;
  initialOpen?: boolean;
  initialHistory?: ShiftHistory | null;
  initialTab?: ShiftsTab;
}> = ({ code, token, initialOpen = false, initialHistory = null, initialTab }) => {
  const initialParsed = normalizeInitialHistory(initialHistory);
  const [open, setOpen] = useState(initialOpen);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ParsedShiftHistory | null>(initialParsed);
  const [activeTab, setActiveTab] = useState<ShiftsTab>(() => {
    if (initialTab) return initialTab;
    return initialParsed && initialParsed.upcomingShifts.length > 0 ? "upcoming" : "past";
  });
  const [userPickedTab, setUserPickedTab] = useState(Boolean(initialTab));
  const [copiedFeed, setCopiedFeed] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithTimeout(
        `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/my-shifts`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session: token }),
        },
        15000,
      );
      if (!res.ok) {
        setError(
          res.status === 401
            ? "Your session expired. Reload the link to see your shifts."
            : "Couldn't load your shifts. Check your signal and try again.",
        );
        return;
      }
      const parsed = parseShiftHistory(await res.json());
      setHistory(parsed);
      if (!userPickedTab) {
        setActiveTab(parsed.upcomingShifts.length > 0 ? "upcoming" : "past");
      }
    } catch {
      setError("Couldn't load your shifts. Check your signal and try again.");
    } finally {
      setLoading(false);
    }
  }, [code, token, userPickedTab]);

  if (!token) return null;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !history && !loading) void load();
  };

  const selectTab = (tab: ShiftsTab) => {
    setUserPickedTab(true);
    setActiveTab(tab);
  };

  const handleCopyFeedLink = async (icsUrl: string) => {
    try {
      await navigator.clipboard?.writeText(icsUrl);
      setCopiedFeed(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedFeed(false);
        copyTimerRef.current = null;
      }, 2500);
    } catch {
      setCopiedFeed(false);
    }
  };

  const upcomingShifts = history?.upcomingShifts ?? [];
  const pastShifts = history?.shifts ?? [];
  const calendarFeed = history?.calendarFeed ?? null;
  const normalizedCurrentCode = code.trim().toUpperCase();

  return (
    <div style={card}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          background: "transparent",
          border: "none",
          padding: 0,
          cursor: "pointer",
          textAlign: "left",
          color: "#171a1c",
          minHeight: 44,
        }}
      >
        <span>
          <span style={{ display: "block", fontSize: 16, fontWeight: 700 }}>
            My hours &amp; shifts
          </span>
          <span style={{ display: "block", fontSize: 13, color: "#434a4e", marginTop: 2 }}>
            See upcoming shifts, calendar links, and worked hours.
          </span>
        </span>
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#434a4e",
            flexShrink: 0,
          }}
        >
          {open ? <ChevronUp size={18} strokeWidth={2.1} /> : <ChevronDown size={18} strokeWidth={2.1} />}
        </span>
      </button>

      {open ? (
        <div style={{ marginTop: 14 }}>
          {loading ? (
            <p style={{ fontSize: 14, color: "#434a4e", margin: 0 }}>Loading your shifts…</p>
          ) : error ? (
            <div>
              <p role="alert" style={{ fontSize: 14, color: "#7f1d1d", margin: 0 }}>
                {error}
              </p>
              <button
                type="button"
                onClick={() => void load()}
                style={{
                  marginTop: 10,
                  minHeight: 44,
                  padding: "0 16px",
                  borderRadius: "var(--spark-radius-control)",
                  border: "1px solid rgba(23, 26, 28, 0.2)",
                  background: "#ffffff",
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#171a1c",
                  cursor: "pointer",
                }}
              >
                Try again
              </button>
            </div>
          ) : history ? (
            <>
              {/* Segmented pill switcher: Upcoming (N) | Past & hours (M) */}
              <div
                role="tablist"
                aria-label="Shift views"
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 6,
                  padding: 4,
                  borderRadius: "var(--spark-radius-control)",
                  background: "#f2f4f4",
                  border: "1px solid rgba(23, 26, 28, 0.08)",
                  marginBottom: 14,
                }}
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="my-shifts-tab-upcoming"
                  aria-selected={activeTab === "upcoming"}
                  onClick={() => selectTab("upcoming")}
                  style={{
                    minHeight: 44,
                    padding: "8px 10px",
                    borderRadius: "var(--spark-radius-control)",
                    border: "none",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    background: activeTab === "upcoming" ? "#171a1c" : "transparent",
                    color: activeTab === "upcoming" ? "#ffffff" : "#434a4e",
                  }}
                >
                  <span>Upcoming</span>
                  <span
                    className="tab-num"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: "var(--spark-radius-control)",
                      background:
                        activeTab === "upcoming"
                          ? "rgba(255, 255, 255, 0.18)"
                          : "rgba(23, 26, 28, 0.08)",
                      color: activeTab === "upcoming" ? "#ffffff" : "#171a1c",
                    }}
                  >
                    {upcomingShifts.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="my-shifts-tab-past"
                  aria-selected={activeTab === "past"}
                  onClick={() => selectTab("past")}
                  style={{
                    minHeight: 44,
                    padding: "8px 10px",
                    borderRadius: "var(--spark-radius-control)",
                    border: "none",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    background: activeTab === "past" ? "#171a1c" : "transparent",
                    color: activeTab === "past" ? "#ffffff" : "#434a4e",
                  }}
                >
                  <span>Past &amp; hours</span>
                  <span
                    className="tab-num"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: "var(--spark-radius-control)",
                      background:
                        activeTab === "past"
                          ? "rgba(255, 255, 255, 0.18)"
                          : "rgba(23, 26, 28, 0.08)",
                      color: activeTab === "past" ? "#ffffff" : "#171a1c",
                    }}
                  >
                    {pastShifts.length}
                  </span>
                </button>
              </div>

              {activeTab === "upcoming" ? (
                <div style={{ display: "grid", gap: 12 }}>
                  {upcomingShifts.length === 0 ? (
                    <p style={{ fontSize: 14, color: "#434a4e", margin: 0 }}>
                      No upcoming shifts scheduled in the next 60 days.
                    </p>
                  ) : (
                    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                      {upcomingShifts.map((shift, idx) => {
                        const statusStyle = UPCOMING_STATUS_STYLE[shift.status];
                        const timeRange = formatUpcomingShiftTimeRange(
                          shift.startTime,
                          shift.endTime,
                        );
                        const placeLine = formatUpcomingShiftLocation(shift);
                        const directionsUrl = buildUpcomingShiftDirectionsUrl(shift);
                        const showOpenShift = Boolean(
                          shift.eventCode &&
                            shift.eventCode.trim().toUpperCase() !== normalizedCurrentCode,
                        );
                        return (
                          <li
                            key={`${shift.eventUuid || shift.date}-${idx}`}
                            data-testid="upcoming-shift-card"
                            style={{
                              border: "1px solid rgba(23, 26, 28, 0.1)",
                              borderRadius: "var(--spark-radius-control)",
                              padding: 14,
                              background: "#ffffff",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 8,
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 15, fontWeight: 700, color: "#171a1c" }}>
                                  {fmtDay(shift.date) || shift.date || "Upcoming shift"}
                                </div>
                                {timeRange ? (
                                  <div
                                    className="tab-num"
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      fontSize: 13,
                                      fontWeight: 600,
                                      color: "#434a4e",
                                      marginTop: 2,
                                    }}
                                  >
                                    <Clock size={13} strokeWidth={2} aria-hidden="true" />
                                    <span>{timeRange}</span>
                                  </div>
                                ) : null}
                              </div>
                              <span
                                style={{
                                  flexShrink: 0,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  padding: "4px 10px",
                                  borderRadius: "var(--spark-radius-control)",
                                  background: statusStyle.bg,
                                  color: statusStyle.fg,
                                }}
                              >
                                {statusStyle.label}
                              </span>
                            </div>

                            <div style={{ marginTop: 8 }}>
                              <div
                                style={{
                                  fontSize: 14,
                                  fontWeight: 700,
                                  color: "#171a1c",
                                  lineHeight: 1.35,
                                }}
                              >
                                {shift.venueName || "Scheduled shift"}
                              </div>
                              {placeLine ? (
                                <div
                                  style={{
                                    fontSize: 13,
                                    color: "#434a4e",
                                    marginTop: 2,
                                    lineHeight: 1.4,
                                  }}
                                >
                                  {placeLine}
                                </div>
                              ) : null}
                            </div>

                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 8,
                                marginTop: 12,
                              }}
                            >
                              {directionsUrl ? (
                                <a
                                  href={directionsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid="upcoming-shift-directions-btn"
                                  style={actionPillStyle}
                                >
                                  <MapPin size={15} strokeWidth={2} aria-hidden="true" />
                                  <span>Directions</span>
                                </a>
                              ) : null}

                              {shift.icsDownloadUrl ? (
                                <a
                                  href={shift.icsDownloadUrl}
                                  download
                                  rel="noopener noreferrer"
                                  data-testid="upcoming-shift-ics-btn"
                                  style={actionPillStyle}
                                >
                                  <CalendarPlus size={15} strokeWidth={2} aria-hidden="true" />
                                  <span>Add to Calendar</span>
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  data-testid="upcoming-shift-ics-btn"
                                  onClick={() =>
                                    downloadShiftsIcs([upcomingShiftToCalendarData(shift)])
                                  }
                                  style={actionPillStyle}
                                >
                                  <CalendarPlus size={15} strokeWidth={2} aria-hidden="true" />
                                  <span>Add to Calendar</span>
                                </button>
                              )}

                              {showOpenShift && shift.eventCode ? (
                                <a
                                  href={`/checkin/${encodeURIComponent(shift.eventCode)}`}
                                  data-testid="upcoming-shift-open-btn"
                                  style={{
                                    ...actionPillStyle,
                                    background: "#171a1c",
                                    color: "#ffffff",
                                    border: "1px solid #171a1c",
                                  }}
                                >
                                  <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
                                  <span>Open shift</span>
                                </a>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {calendarFeed ? (
                    <div
                      data-testid="ba-calendar-feed-card"
                      style={{
                        borderRadius: "var(--spark-radius-control)",
                        border: "1px solid rgba(23, 26, 28, 0.12)",
                        background: "#f2f4f4",
                        padding: 14,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          color: "#171a1c",
                          fontSize: 14,
                          fontWeight: 700,
                        }}
                      >
                        <Calendar size={16} strokeWidth={2} aria-hidden="true" />
                        <span>Subscribe to my shifts calendar</span>
                      </div>
                      <p style={{ fontSize: 12.5, color: "#434a4e", margin: "4px 0 10px", lineHeight: 1.4 }}>
                        Auto-updates on your phone whenever new shifts are confirmed.
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <a
                          href={calendarFeed.webcalUrl}
                          data-testid="ba-calendar-feed-apple"
                          style={feedBtnStyle}
                        >
                          <Calendar size={14} strokeWidth={2} aria-hidden="true" />
                          <span>Apple / iPhone</span>
                        </a>
                        <a
                          href={calendarFeed.googleCalendarUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="ba-calendar-feed-google"
                          style={feedBtnStyle}
                        >
                          <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
                          <span>Google Calendar</span>
                        </a>
                        <button
                          type="button"
                          data-testid="ba-calendar-feed-copy"
                          onClick={() => void handleCopyFeedLink(calendarFeed.icsUrl)}
                          style={feedBtnStyle}
                        >
                          {copiedFeed ? (
                            <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                          ) : (
                            <Copy size={14} strokeWidth={2} aria-hidden="true" />
                          )}
                          <span>{copiedFeed ? "Copied link" : "Copy feed link"}</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : pastShifts.length === 0 ? (
                <p style={{ fontSize: 14, color: "#434a4e", margin: 0 }}>
                  No clocked shifts in the last {history.windowDays} days yet.
                </p>
              ) : (
                <>
                  <p style={{ fontSize: 14, color: "#171a1c", margin: "0 0 10px" }}>
                    <strong className="tab-num">{formatHours(history.totalHours) || "0 min"}</strong>{" "}
                    worked in the last <span className="tab-num">{history.windowDays}</span> days
                  </p>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
                    {pastShifts.map((s, i) => {
                      const view = shiftStatusView(s);
                      const tone = TONE[view.tone];
                      return (
                        <li
                          key={`${s.eventDate}-${s.clockInAt}-${i}`}
                          style={{
                            border: "1px solid rgba(23, 26, 28, 0.08)",
                            borderRadius: "var(--spark-radius-control)",
                            padding: 12,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start",
                              gap: 8,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 15, fontWeight: 700, color: "#171a1c" }}>
                                {fmtDay(s.eventDate) || "Shift"}
                              </div>
                              <div
                                style={{
                                  fontSize: 13,
                                  color: "#434a4e",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {s.address || s.name}
                              </div>
                            </div>
                            <span
                              style={{
                                flexShrink: 0,
                                fontSize: 12,
                                fontWeight: 700,
                                padding: "4px 10px",
                                borderRadius: "var(--spark-radius-control)",
                                background: tone.bg,
                                color: tone.fg,
                              }}
                            >
                              {view.label}
                            </span>
                          </div>
                          <div
                            className="tab-num"
                            style={{ fontSize: 13, color: "#171a1c", marginTop: 6 }}
                          >
                            {!s.clockInAt && s.recapFiled ? (
                              <span style={{ color: "#78350f", fontWeight: 600 }}>
                                No clock punch · recap filed
                              </span>
                            ) : (
                              <>
                                {s.clockInAt ? `In ${fmtTime(s.clockInAt)}` : ""}
                                {s.clockOutAt ? ` · Out ${fmtTime(s.clockOutAt)}` : ""}
                              </>
                            )}
                            {formatHours(s.hours) ? (
                              <strong>
                                {" "}
                                · {formatHours(s.hours)}
                              </strong>
                            ) : null}
                          </div>
                          <div style={{ fontSize: 13, color: "#434a4e", marginTop: 4 }}>
                            {view.detail}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <p style={{ fontSize: 12, color: "#434a4e", margin: "10px 0 0" }}>
                    Questions about pay? Reply to your Ignite staffing contact.
                  </p>
                </>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default MyShiftsCard;

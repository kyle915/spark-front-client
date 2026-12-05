import { Link } from "react-router";
import { shiftTime } from "@/components/dashboard/todayAttention";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { NoShowCascadeAlertsQuery } from "@/api/queries/NoShowCascadeAlertsQuery";
import type { NoShowCascadeAlertsQuery as NoShowCascadeAlertsQueryType } from "@api/queries/__generated__/NoShowCascadeAlertsQuery.graphql";
import { TriggerNoShowCascadeMutation } from "@/api/mutations/TriggerNoShowCascadeMutation";
import type { TriggerNoShowCascadeMutation as TriggerNoShowCascadeMutationType } from "@api/mutations/__generated__/TriggerNoShowCascadeMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import { RotateCw } from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import AdminPunchControls from "@/components/staffing/AdminPunchControls";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { checkinUrl } from "@/utils/publicHosts";
import LiveShiftMapPanel from "./LiveShiftMapPanel";
import {
  buildLiveShiftMapPoints,
  cleanDialablePhone,
  countLiveBoardFilterBuckets,
  filterLiveBoardShifts,
  type LiveBoardFilterKey,
} from "./liveBoardFilters";

/**
 * Live "on the clock" board — today's shifts and who's actually working right
 * now. One row per BA: status dot (green = on the clock, blue = done, red =
 * no-show, amber = not clocked in yet, grey = upcoming), clock times, worked
 * hours, and their last GPS fix. The read-side companion to the no-show
 * radar. Auto-refreshes every 60s.
 *
 * Scoped to the tenant you're currently viewing. It used to pass no tenantId
 * at all, which for an Ignite admin meant "every client" — so the Total
 * Wireless tab showed Feel Free shifts.
 */
type Shift = LiveShiftBoardQueryType["response"]["liveShiftBoard"][number];
type BA = Shift["assigned"][number];

const STATUS: Record<
  string,
  { label: string; fg: string }
> = {
  // `fg` is drawn straight on the page surface (status dot + label), so it
  // has to be the accent itself, which flips with the appearance, not the
  // on-accent ink.
  clocked_in: { label: "On the clock", fg: "var(--spark-lime)" },
  clocked_out: { label: "Done", fg: "var(--spark-sky, #6db3f2)" },
  no_show: { label: "No-show", fg: "var(--spark-orange)" },
  missed: { label: "Missed", fg: "var(--spark-orange)" },
  awaiting: { label: "Not in yet", fg: "var(--spark-gold)" },
  upcoming: { label: "Upcoming", fg: "rgba(var(--spark-ink-rgb),0.6)" },
};

const fmtTime = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(":00", "");
};

/** "just now" / "12m ago" / "3h ago" — how stale the GPS fix is. */
const fmtAgo = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (isNaN(t)) return "";
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

/** Clock times as one readable span: "3:55p → 7:02p" / "in at 3:55p". */
const clockLabel = (ba: BA): string => {
  const inAt = fmtTime(ba.clockInAt);
  const outAt = fmtTime(ba.clockOutAt);
  if (inAt && outAt) return `${inAt} → ${outAt}`;
  if (inAt) return `in at ${inAt}`;
  return "";
};

const ACTIVE_CASCADE = new Set(["open", "dispatched"]);

const TriggerBackupAlertButton: React.FC<{
  eventUuid: string;
  eventName: string;
  hasCascade: boolean;
  onDone: () => void;
}> = ({ eventUuid, eventName, hasCascade, onDone }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commit, busy] = useMutation<TriggerNoShowCascadeMutationType>(
    TriggerNoShowCascadeMutation,
  );

  return (
    <div className="flex items-center gap-2 shrink-0">
      {hasCascade ? (
        <span
          className="mono text-[9px]"
          style={{
            letterSpacing: "0.1em",
            color: "var(--spark-orange)",
            border: "1px solid rgba(239,90,42,0.45)",
            borderRadius: 999,
            padding: "2px 8px",
          }}
          title="Backup cascade open for this shift"
        >
          CASCADE
        </span>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          commit({
            variables: { input: { eventId: eventUuid } },
            onCompleted: (resp) => {
              const r = resp.triggerNoShowCascade;
              if (!r?.success) {
                showAlert(r?.message ?? "Could not trigger cascade.", "error");
                return;
              }
              showAlert(r.message ?? "Backup alert sent.", "success");
              onDone();
            },
            onError: (err) => showAlert(err.message, "error"),
          })
        }
        className="mono text-[9px] uppercase"
        style={{
          letterSpacing: "0.08em",
          padding: "3px 8px",
          borderRadius: 6,
          border: "1px solid var(--spark-border)",
          background: "transparent",
          color: "var(--spark-text-secondary)",
          cursor: busy ? "wait" : "pointer",
        }}
        title={`Trigger backup BA cascade for ${eventName}`}
      >
        {busy ? "…" : "Backup alert"}
      </button>
    </div>
  );
};

const BARow: React.FC<{
  ba: BA;
  eventUuid: string;
  onPunchChange: () => void;
}> = ({ ba, eventUuid, onPunchChange }) => {
  const s = STATUS[ba.status] ?? STATUS.upcoming;
  const times = clockLabel(ba);
  const hasFix = ba.lat != null && ba.lng != null;
  return (
    <div
      className="flex items-center gap-3 flex-wrap py-1.5"
      style={{ borderTop: "1px solid var(--spark-border)" }}
    >
      <span
        className="inline-flex items-center gap-1.5 text-[13px] min-w-0"
        style={{ flex: "1 1 11rem" }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: 999,
            background: s.fg,
            flexShrink: 0,
            opacity: ba.status === "clocked_in" ? 1 : 0.75,
          }}
        />
        <span className="truncate">{ba.name}</span>
      </span>

      <span
        className="mono text-[10px] whitespace-nowrap"
        style={{ letterSpacing: "0.1em", color: s.fg }}
      >
        {s.label.toUpperCase()}
      </span>

      {times && (
        <span
          className="mono text-[11px] whitespace-nowrap tabular-nums"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {times}
        </span>
      )}

      {ba.workedHours != null && (
        <span
          className="mono text-[11px] whitespace-nowrap tabular-nums"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {ba.workedHours}h
        </span>
      )}

      {hasFix ? (
        <a
          href={`https://www.google.com/maps?q=${ba.lat},${ba.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mono text-[11px] whitespace-nowrap"
          style={{ color: "var(--spark-lime)", textDecoration: "underline" }}
          title={`${ba.lat}, ${ba.lng}${
            ba.locationSource ? ` · ${ba.locationSource}` : ""
          }`}
        >
          Map
          {ba.locationAt ? (
            <span style={{ opacity: 0.65 }}> · {fmtAgo(ba.locationAt)}</span>
          ) : null}
        </a>
      ) : (
        <span
          className="mono text-[11px] whitespace-nowrap"
          style={{ color: "var(--spark-text-meta)" }}
          title="No GPS fix — the BA declined location or the browser never got one"
        >
          no GPS
        </span>
      )}

      {ba.pendingApproval && (
        <span
          className="mono text-[9px] whitespace-nowrap"
          style={{
            letterSpacing: "0.12em",
            color: "var(--spark-gold)",
            border: "1px solid rgba(255,196,0,0.4)",
            borderRadius: 999,
            padding: "2px 7px",
          }}
          title="Walk-up — hours log when you approve their recap"
        >
          PENDING RECAP
        </span>
      )}

      {(() => {
        const dial = cleanDialablePhone(ba.phone);
        if (!dial) return null;
        return (
          <span className="inline-flex items-center gap-1.5">
            <a
              href={dial.smsHref}
              className="mono text-[10px] px-2 py-0.5 rounded-md no-underline"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
              title={`Text ${ba.name} (${dial.display})`}
            >
              Text
            </a>
            <a
              href={dial.telHref}
              className="mono text-[10px] px-2 py-0.5 rounded-md no-underline"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
              title={`Call ${ba.name} (${dial.display})`}
            >
              Call
            </a>
          </span>
        );
      })()}

      <Link
        to={`/chat?q=${encodeURIComponent(ba.name)}`}
        className="mono text-[10px] px-2 py-0.5 rounded-md no-underline"
        style={{
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text-meta)",
        }}
        title={`Open chat threads for ${ba.name}`}
      >
        DM
      </Link>

      <AdminPunchControls
        eventUuid={eventUuid}
        ambassadorUuid={ba.ambassadorUuid}
        status={ba.status}
        clockInAt={ba.clockInAt}
        clockOutAt={ba.clockOutAt}
        onDone={onPunchChange}
      />
    </div>
  );
};

const Inner: React.FC<{
  refreshKey: number;
  tenantId: string;
  bump: () => void;
  staffTools: boolean;
}> = ({
  refreshKey,
  tenantId,
  bump,
  staffTools,
}) => {
  const data = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    { tenantId },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );
  const shifts: Shift[] = (data?.liveShiftBoard ?? []).filter(Boolean) as Shift[];

  const cascadeData = useLazyLoadQuery<NoShowCascadeAlertsQueryType>(
    NoShowCascadeAlertsQuery,
    { tenantId, first: 100 },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );

  const cascadeEventKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const a of cascadeData?.noShowCascadeAlerts ?? []) {
      if (!a || !ACTIVE_CASCADE.has(a.status)) continue;
      if (a.eventUuid) keys.add(String(a.eventUuid));
      else if (a.eventName) keys.add(a.eventName.trim().toLowerCase());
    }
    return keys;
  }, [cascadeData]);

  const { onClock, noShows, pending } = useMemo(() => {
    let oc = 0;
    let ns = 0;
    let pa = 0;
    for (const s of shifts) {
      oc += s.onClock;
      ns += s.noShows;
      pa += s.pendingApproval;
    }
    return { onClock: oc, noShows: ns, pending: pa };
  }, [shifts]);

  const [statusFilter, setStatusFilter] = useState<LiveBoardFilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const filterCounts = useMemo(
    () => countLiveBoardFilterBuckets(shifts),
    [shifts],
  );
  const visibleShifts = useMemo(
    () =>
      filterLiveBoardShifts(shifts, {
        filter: statusFilter,
        query: searchQuery,
      }),
    [shifts, statusFilter, searchQuery],
  );
  const mapPoints = useMemo(
    () => buildLiveShiftMapPoints(visibleShifts, { includeBaFixes: true }),
    [visibleShifts],
  );

  return (
    <>
      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <span
          className="mono text-[11px]"
          style={{
            letterSpacing: "0.12em",
            color: "var(--spark-lime)",
            background: "rgba(var(--spark-accent-rgb),0.1)",
            border: "1px solid rgba(var(--spark-accent-rgb),0.3)",
            padding: "4px 12px",
            borderRadius: 999,
          }}
        >
          {onClock} ON THE CLOCK
        </span>
        <span
          className="mono text-[11px]"
          style={{
            letterSpacing: "0.12em",
            color: noShows > 0 ? "var(--spark-orange)" : "rgba(var(--spark-ink-rgb),0.45)",
            background: noShows > 0 ? "rgba(239,90,42,0.12)" : "transparent",
            border: `1px solid ${noShows > 0 ? "rgba(239,90,42,0.4)" : "var(--spark-border)"}`,
            padding: "4px 12px",
            borderRadius: 999,
          }}
        >
          {noShows} NO-SHOW{noShows === 1 ? "" : "S"}
        </span>
        {pending > 0 && (
          <span
            className="mono text-[11px]"
            style={{
              letterSpacing: "0.12em",
              color: "var(--spark-gold)",
              background: "rgba(255,196,0,0.1)",
              border: "1px solid rgba(255,196,0,0.35)",
              padding: "4px 12px",
              borderRadius: 999,
            }}
            title="Walk-ups from the check-in link — hours log when you approve their recap"
          >
            {pending} AWAITING RECAP
          </span>
        )}
      </div>

      {shifts.length > 0 ? (
        <div className="space-y-3 mb-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="pill-group">
              {(
                [
                  { id: "all", label: `All (${filterCounts.all})` },
                  { id: "late", label: `Late / No-show (${filterCounts.late})` },
                  { id: "awaiting", label: `Not in yet (${filterCounts.awaiting})` },
                  { id: "clocked_in", label: `On the clock (${filterCounts.clocked_in})` },
                  { id: "done", label: `Done (${filterCounts.done})` },
                  { id: "upcoming", label: `Upcoming (${filterCounts.upcoming})` },
                ] as const
              ).map((pillItem) => (
                <button
                  key={pillItem.id}
                  type="button"
                  onClick={() => setStatusFilter(pillItem.id)}
                  className={`pill-btn ${statusFilter === pillItem.id ? "on" : ""}`}
                >
                  {pillItem.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search store, BA, phone, or address…"
              aria-label="Search today's shifts"
              className="px-3 py-1.5 rounded-xl text-xs"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
                minWidth: 225,
              }}
            />
          </div>

          <LiveShiftMapPanel points={mapPoints} tone="dark" />
        </div>
      ) : null}

      {shifts.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm" style={{ color: "var(--spark-text-secondary)" }}>
            No staffed shifts today.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link
              to="/schedule"
              className="px-4 py-2 rounded-xl text-sm font-semibold"
              style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
            >
              Open the Staffing Board
            </Link>
            <Link
              to="/upcoming"
              className="px-4 py-2 rounded-xl text-sm font-semibold"
              style={{ color: "var(--spark-text)", border: "1px solid var(--spark-border)" }}
            >
              See upcoming events
            </Link>
          </div>
        </div>
      ) : visibleShifts.length === 0 ? (
        <div
          className="spark-card p-8 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No shifts match this filter.{" "}
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setSearchQuery("");
            }}
            className="underline font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visibleShifts.map((s) => (
            <div
              key={s.eventUuid}
              className="rounded-2xl p-4"
              style={{
                background: "var(--spark-panel, rgba(var(--spark-ink-rgb),0.02))",
                border: `1px solid ${s.noShows > 0 ? "rgba(239,90,42,0.3)" : "var(--spark-border)"}`,
              }}
            >
              <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {s.store || s.eventName}
                  </p>
                  <p
                    className="mono text-[10px]"
                    style={{ letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}
                  >
                    {s.brandName}
                    {s.startTime ? ` · ${shiftTime(s.startLocal ?? s.startTime)}` : ""}
                    {s.endTime ? `–${shiftTime(s.endLocal ?? s.endTime)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {s.checkinCode ? (
                    <CopyMorphButton
                      text={checkinUrl(s.checkinCode)}
                      label="Check-in link"
                      copiedLabel="Copied link"
                      className="mono text-[9px] uppercase cursor-pointer"
                      style={{
                        letterSpacing: "0.08em",
                        padding: "3px 8px",
                        borderRadius: 6,
                        border: "1px solid var(--spark-border)",
                        background: "transparent",
                        color: "var(--spark-text-secondary)",
                      }}
                    />
                  ) : null}
                  {staffTools && s.noShows > 0 ? (
                    <TriggerBackupAlertButton
                      eventUuid={s.eventUuid}
                      eventName={s.eventName}
                      hasCascade={
                        cascadeEventKeys.has(s.eventUuid) ||
                        cascadeEventKeys.has((s.eventName ?? "").trim().toLowerCase())
                      }
                      onDone={bump}
                    />
                  ) : null}
                </div>
              </div>
              <div className="flex flex-col">
                {s.assigned.map((ba) => (
                  <BARow
                    key={ba.ambassadorUuid}
                    ba={ba}
                    eventUuid={s.eventUuid}
                    onPunchChange={bump}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

export default function SparkLiveBoard() {
  const [refreshKey, setRefreshKey] = useState(0);
  const { tenantId } = useAuthStore();
  const { canToggleRole } = useSparkRole();

  // Live board: auto-refresh every 60s so it stays current without a reload.
  useEffect(() => {
    const id = window.setInterval(() => setRefreshKey((k) => k + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const today = useMemo(
    () =>
      new Date().toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      }),
    [],
  );

  return (
    <div className="space-y-5 spark-scale">
      <SparkHubTabs tabs={SCHEDULE_HUB_TABS} ariaLabel="Schedule views" />
      <SparkPageHeader
        title="On the clock"
        support={`Who's working right now — ${today}. Live, refreshes automatically.`}
        action={
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <RotateCw size={14} strokeWidth={1.75} aria-hidden />
            Refresh
          </button>
        }
      />

      {!tenantId ? (
        <p
          className="p-10 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Pick a client to see who's on the clock.
        </p>
      ) : (
        <Suspense
          fallback={
            <p
              className="p-10 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading today…
            </p>
          }
        >
          <Inner
            refreshKey={refreshKey}
            tenantId={tenantId}
            bump={() => setRefreshKey((k) => k + 1)}
            staffTools={canToggleRole}
          />
        </Suspense>
      )}
    </div>
  );
}

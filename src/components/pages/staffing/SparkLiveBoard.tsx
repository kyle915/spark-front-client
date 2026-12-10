import { Link } from "react-router";
import { shiftTime } from "@/components/dashboard/todayAttention";
import { lazy, Suspense, startTransition, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { NoShowCascadeAlertsQuery } from "@/api/queries/NoShowCascadeAlertsQuery";
import type { NoShowCascadeAlertsQuery as NoShowCascadeAlertsQueryType } from "@api/queries/__generated__/NoShowCascadeAlertsQuery.graphql";
import { UpcomingLowStockShiftsQuery } from "@/api/queries/UpcomingLowStockShiftsQuery";
import type { UpcomingLowStockShiftsQuery as UpcomingLowStockShiftsQueryType } from "@api/queries/__generated__/UpcomingLowStockShiftsQuery.graphql";
import { TriggerNoShowCascadeMutation } from "@/api/mutations/TriggerNoShowCascadeMutation";
import type { TriggerNoShowCascadeMutation as TriggerNoShowCascadeMutationType } from "@api/mutations/__generated__/TriggerNoShowCascadeMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import type { LowStockShiftItem } from "@/components/pages/today/lowStockGuardrail";
import { MessageCircle, MessageSquare, MoreHorizontal, Phone, RotateCw } from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useAppearance } from "@/theme/appearance";
import AdminPunchControls from "@/components/staffing/AdminPunchControls";
import GeofenceBadge from "@/components/staffing/GeofenceBadge";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { checkinUrl } from "@/utils/publicHosts";
import {
  buildLiveShiftMapPoints,
  cleanDialablePhone,
  countLiveBoardFilterBuckets,
  filterLiveBoardShifts,
  type LiveBoardFilterKey,
} from "./liveBoardFilters";

const LazyLiveShiftMapPanel = lazy(() => import("./LiveShiftMapPanel"));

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
  clocked_in: { label: "On the clock", fg: "var(--spark-ok-ink)" },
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
  const dial = cleanDialablePhone(ba.phone);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  return (
    <div className="spark-live-ba-row">
      <div className="spark-live-ba-name text-[13px]">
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
        <span className="truncate font-medium">{ba.name}</span>
        {ba.certStatus === "certified" ? (
          <span
            className="mono text-[9px] whitespace-nowrap"
            style={{
              letterSpacing: "0.08em",
              color: "var(--spark-ok-ink)",
              border: "1px solid var(--spark-ok-border, rgba(197,245,70,0.4))",
              borderRadius: 999,
              padding: "1px 6px",
            }}
            title="Verified Brand Certified"
          >
            CERTIFIED
          </span>
        ) : ba.certStatus === "needs_recert" ? (
          <span
            className="mono text-[9px] whitespace-nowrap"
            style={{
              letterSpacing: "0.08em",
              color: "var(--spark-gold)",
              border: "1px solid rgba(255,196,0,0.4)",
              borderRadius: 999,
              padding: "1px 6px",
            }}
            title="Brand updated quiz — re-certification needed"
          >
            RE-CERT
          </span>
        ) : ba.certStatus === "uncertified" ? (
          <span
            className="mono text-[9px] whitespace-nowrap"
            style={{
              letterSpacing: "0.08em",
              color: "var(--spark-orange)",
              border: "1px solid rgba(239,90,42,0.45)",
              borderRadius: 999,
              padding: "1px 6px",
            }}
            title="Has not passed this brand's readiness check yet"
          >
            UNCERTIFIED
          </span>
        ) : null}
        {ba.pendingApproval ? (
          <span
            className="mono text-[9px] whitespace-nowrap"
            style={{
              letterSpacing: "0.1em",
              color: "var(--spark-gold)",
              border: "1px solid rgba(255,196,0,0.4)",
              borderRadius: 999,
              padding: "1px 6px",
            }}
            title="Walk-up — hours log when you approve their recap"
          >
            PENDING RECAP
          </span>
        ) : null}
        <GeofenceBadge miles={ba.geofenceMismatchMiles} compact />
        {!ba.isComplianceReady && ba.readinessMissing.length > 0 ? (
          <span
            className="mono text-[9px] whitespace-nowrap"
            style={{
              letterSpacing: "0.08em",
              color: "var(--spark-warn-badge-ink)",
              background: "var(--spark-warn-bg)",
              border: "1px solid var(--spark-warn-border)",
              borderRadius: 999,
              padding: "1px 6px",
            }}
            title={`Pre-shift readiness missing: ${ba.readinessMissing.join(", ")}`}
          >
            {ba.readinessMissing[0].toUpperCase()}
            {ba.readinessMissing.length > 1 ? ` +${ba.readinessMissing.length - 1}` : ""}
          </span>
        ) : null}
      </div>

      <span
        className="spark-live-ba-status mono text-[10px]"
        style={{ letterSpacing: "0.1em", color: s.fg }}
      >
        {s.label.toUpperCase()}
      </span>

      <span
        className="spark-live-ba-clock mono text-[11px] tab-num"
        style={{ color: times ? "var(--spark-text-secondary)" : "var(--spark-text-meta)" }}
      >
        {times || "—"}
        {ba.workedHours != null ? (
          <span style={{ color: "var(--spark-text-meta)" }}> · {ba.workedHours}h</span>
        ) : null}
      </span>

      <div className="spark-live-ba-gps">
        {hasFix ? (
          <a
            href={`https://www.google.com/maps?q=${ba.lat},${ba.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mono text-[11px] whitespace-nowrap"
            style={{ color: "var(--spark-ok-ink)", textDecoration: "underline" }}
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
      </div>

      <div className="spark-live-ba-punch">
        <AdminPunchControls
          eventUuid={eventUuid}
          ambassadorUuid={ba.ambassadorUuid}
          status={ba.status}
          clockInAt={ba.clockInAt}
          clockOutAt={ba.clockOutAt}
          onDone={onPunchChange}
        />
      </div>

      <div ref={menuRef} className="spark-live-ba-more">
        <button
          type="button"
          className="spark-row-overflow-btn"
          aria-label={`Contact actions for ${ba.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={`Text, call, or DM ${ba.name}`}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {menuOpen ? (
          <div
            role="menu"
            aria-label={`Contact ${ba.name}`}
            className="spark-row-overflow-menu absolute right-0 top-full mt-1 z-30"
          >
            {dial ? (
              <>
                <a
                  href={dial.smsHref}
                  role="menuitem"
                  className="spark-row-overflow-item"
                  title={`Text ${ba.name} (${dial.display})`}
                  onClick={() => setMenuOpen(false)}
                >
                  <MessageSquare size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Text</span>
                  <span
                    className="ml-auto text-[11px] tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {dial.display}
                  </span>
                </a>
                <a
                  href={dial.telHref}
                  role="menuitem"
                  className="spark-row-overflow-item"
                  title={`Call ${ba.name} (${dial.display})`}
                  onClick={() => setMenuOpen(false)}
                >
                  <Phone size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Call</span>
                  <span
                    className="ml-auto text-[11px] tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {dial.display}
                  </span>
                </a>
              </>
            ) : null}
            <Link
              to={`/chat?q=${encodeURIComponent(ba.name)}`}
              role="menuitem"
              className="spark-row-overflow-item"
              title={`Open chat threads for ${ba.name}`}
              onClick={() => setMenuOpen(false)}
            >
              <MessageCircle size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>DM</span>
            </Link>
          </div>
        ) : null}
      </div>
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

  const { cascadeEventKeys, cascadeSummaryByEvent } = useMemo(() => {
    const keys = new Set<string>();
    const summary = new Map<
      string,
      { status: string; rescueCount: number; claimedByName: string | null }
    >();
    for (const a of cascadeData?.noShowCascadeAlerts ?? []) {
      if (!a) continue;
      const key = a.eventUuid
        ? String(a.eventUuid)
        : (a.eventName ?? "").trim().toLowerCase();
      if (!key) continue;
      if (ACTIVE_CASCADE.has(a.status)) {
        keys.add(key);
      }
      const notified = Array.isArray(a.notifiedBackupBas)
        ? (a.notifiedBackupBas as Array<Record<string, unknown>>)
        : [];
      const rescueCount = notified.filter((row) => Boolean(row?.rescueUrl)).length;
      const audit =
        a.deliveryAudit && typeof a.deliveryAudit === "object"
          ? (a.deliveryAudit as Record<string, unknown>)
          : null;
      const claimedByName =
        typeof audit?.claimedByName === "string" && audit.claimedByName.trim()
          ? audit.claimedByName.trim()
          : null;
      if (ACTIVE_CASCADE.has(a.status) || claimedByName) {
        summary.set(key, { status: a.status, rescueCount, claimedByName });
      }
    }
    return { cascadeEventKeys: keys, cascadeSummaryByEvent: summary };
  }, [cascadeData]);

  const appearance = useAppearance();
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
      {shifts.length > 0 ? (
        <div className="space-y-3 mb-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="pill-group flex-wrap">
              {(
                [
                  { id: "all", label: "All", count: filterCounts.all },
                  { id: "late", label: "Late / No-show", count: filterCounts.late },
                  { id: "awaiting", label: "Not in yet", count: filterCounts.awaiting },
                  { id: "clocked_in", label: "On the clock", count: filterCounts.clocked_in },
                  { id: "done", label: "Done", count: filterCounts.done },
                  { id: "upcoming", label: "Upcoming", count: filterCounts.upcoming },
                ] as const
              ).map((pillItem) => {
                const isLateAlert = pillItem.id === "late" && pillItem.count > 0;
                return (
                  <button
                    key={pillItem.id}
                    type="button"
                    onClick={() => setStatusFilter(pillItem.id)}
                    className={`pill-btn inline-flex items-center gap-1.5 ${statusFilter === pillItem.id ? "on" : ""}`}
                    style={
                      isLateAlert
                        ? { color: "var(--spark-orange)" }
                        : undefined
                    }
                  >
                    <span>{pillItem.label}</span>
                    <span
                      className="tab-num"
                      style={{
                        opacity: isLateAlert ? 1 : 0.72,
                        fontWeight: isLateAlert ? 700 : undefined,
                      }}
                    >
                      {pillItem.count}
                    </span>
                  </button>
                );
              })}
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

          {mapPoints.length > 0 ? (
            <Suspense fallback={null}>
              <LazyLiveShiftMapPanel points={mapPoints} tone={appearance} />
            </Suspense>
          ) : null}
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
                  <Link
                    to={`/event/view/${s.eventUuid}`}
                    className="text-sm font-semibold truncate block hover:underline"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {s.store || s.eventName}
                  </Link>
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
                  <GeofenceBadge miles={s.geofenceMismatchMiles} />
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
                  {(() => {
                    const cInfo =
                      cascadeSummaryByEvent.get(s.eventUuid) ??
                      cascadeSummaryByEvent.get(
                        (s.eventName ?? "").trim().toLowerCase(),
                      );
                    if (!cInfo) return null;
                    if (cInfo.claimedByName) {
                      return (
                        <span
                          className="chip chip-sm chip-lime"
                          title="Claimed via 1-tap backup rescue link"
                        >
                          Covered by {cInfo.claimedByName}
                        </span>
                      );
                    }
                    if (cInfo.rescueCount > 0) {
                      return (
                        <span
                          className="chip chip-sm chip-gold"
                          title="Backup ambassadors received 1-tap SMS/email claim links"
                        >
                          1-tap rescue link sent ({cInfo.rescueCount})
                        </span>
                      );
                    }
                    return null;
                  })()}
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

const LiveBoardLowStockSlot: React.FC<{
  tenantId: string;
  refreshKey: number;
}> = ({ tenantId, refreshKey }) => {
  const lowStockData = useLazyLoadQuery<UpcomingLowStockShiftsQueryType>(
    UpcomingLowStockShiftsQuery,
    { tenantId, hours: 72 },
    { fetchPolicy: "store-or-network", fetchKey: refreshKey },
  );
  const alerts = useMemo<LowStockShiftItem[]>(
    () =>
      (lowStockData?.upcomingLowStockShifts ?? []).map((a) => ({
        eventUuid: a.eventUuid,
        brandName: a.brandName,
        storeKey: a.storeKey,
        store: a.store,
        retailerName: a.retailerName,
        address: a.address,
        city: a.city,
        state: a.state,
        startTime: a.startTime,
        startLocal: a.startLocal,
        localDate: a.localDate,
        hoursUntilStart: a.hoursUntilStart,
        riskSource: a.riskSource,
        riskDetail: a.riskDetail,
        lastAuditDate: a.lastAuditDate,
        latestFacings: a.latestFacings,
        distributorName: a.distributorName,
      })),
    [lowStockData?.upcomingLowStockShifts],
  );
  if (alerts.length === 0) return null;
  return <LowStockGuardrailBanner alerts={alerts} />;
};

export default function SparkLiveBoard() {
  const [refreshKey, setRefreshKey] = useState(0);
  const { tenantId } = useAuthStore();
  const { canToggleRole } = useSparkRole();

  const triggerRefresh = () => {
    startTransition(() => setRefreshKey((k) => k + 1));
  };

  // Live board: auto-refresh every 60s inside startTransition so the live list
  // and open contact menus stay mounted without flashing a loading fallback.
  useEffect(() => {
    const id = window.setInterval(
      () => startTransition(() => setRefreshKey((k) => k + 1)),
      60_000,
    );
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
            onClick={triggerRefresh}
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
        <>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <LiveBoardLowStockSlot
                tenantId={tenantId}
                refreshKey={refreshKey}
              />
            </Suspense>
          </ErrorBoundary>
          <Suspense fallback={<PanelSkeleton label="Loading today's shifts" />}>
            <Inner
              refreshKey={refreshKey}
              tenantId={tenantId}
              bump={triggerRefresh}
              staffTools={canToggleRole}
            />
          </Suspense>
        </>
      )}
    </div>
  );
}

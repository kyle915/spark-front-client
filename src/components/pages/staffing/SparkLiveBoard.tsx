import { Link } from "react-router";
import { shiftTime } from "@/components/dashboard/todayAttention";
import { lazy, Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useLazyLoadQuery,
  useMutation,
} from "react-relay/hooks";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { NoShowCascadeAlertsQuery } from "@/api/queries/NoShowCascadeAlertsQuery";
import type { NoShowCascadeAlertsQuery as NoShowCascadeAlertsQueryType } from "@api/queries/__generated__/NoShowCascadeAlertsQuery.graphql";
import { UpcomingLowStockShiftsQuery } from "@/api/queries/UpcomingLowStockShiftsQuery";
import type { UpcomingLowStockShiftsQuery as UpcomingLowStockShiftsQueryType } from "@api/queries/__generated__/UpcomingLowStockShiftsQuery.graphql";
import { TriggerNoShowCascadeMutation } from "@/api/mutations/TriggerNoShowCascadeMutation";
import type { TriggerNoShowCascadeMutation as TriggerNoShowCascadeMutationType } from "@api/mutations/__generated__/TriggerNoShowCascadeMutation.graphql";
import { ResolveNoShowCascadeMutation } from "@/api/mutations/ResolveNoShowCascadeMutation";
import type { ResolveNoShowCascadeMutation as ResolveNoShowCascadeMutationType } from "@api/mutations/__generated__/ResolveNoShowCascadeMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import type { LowStockShiftItem } from "@/components/pages/today/lowStockGuardrail";
import { BadgeCheck, Check, Clock, Copy, Download, MessageCircle, MessageSquare, MoreHorizontal, Phone, RotateCw } from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useVisibilityInterval } from "@/hooks/useVisibilityInterval";
import { useAppearance } from "@/theme/appearance";
import AdminPunchControls from "@/components/staffing/AdminPunchControls";
import GeofenceBadge from "@/components/staffing/GeofenceBadge";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { LeafTabs } from "@/motion/LeafTabs";
import { checkinUrl } from "@/utils/publicHosts";
import {
  buildLiveShiftMapPoints,
  cleanDialablePhone,
  countLiveBoardFilterBuckets,
  filterLiveBoardShifts,
  type LiveBoardFilterKey,
} from "./liveBoardFilters";
import {
  filterActiveCascadeAlerts,
  formatCascadeStatusLabel,
  formatCascadeTriggerReason,
  isActiveCascadeAlert,
  summarizeCascadeAlert,
  type CascadeCloseStatus,
} from "./noShowCascadeHelpers";
import { AMBASSADOR_APP_TOOLS_ENABLED } from "@/shared/ambassadorAppTools";

const LazyLiveShiftMapPanel = lazy(() => import("./LiveShiftMapPanel"));
const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));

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
  clocked_in: { label: "Checked in", fg: "var(--spark-ok-ink)" },
  clocked_out: { label: "Done", fg: "var(--spark-sky, #6db3f2)" },
  no_show: { label: "No-show", fg: "var(--spark-orange)" },
  missed: { label: "Missed", fg: "var(--spark-orange)" },
  awaiting: { label: "Not in yet", fg: "var(--spark-gold)" },
  upcoming: { label: "Upcoming", fg: "rgba(var(--spark-ink-rgb),0.6)" },
};

/**
 * Parse an explicit UTC offset in minutes from an ISO-8601 timestamp suffix
 * (`±HH:MM`, `±HHMM`, or `Z`). Returns null for naive timestamps.
 */
const extractIsoUtcOffsetMinutes = (
  localIso: string | null | undefined,
): number | null => {
  if (!localIso) return null;
  const trimmed = String(localIso).trim();
  if (/[zZ]$/.test(trimmed)) return 0;
  const m = trimmed.match(/([+-])(\d{2}):?(\d{2})$/);
  if (!m) return null;
  const sign = m[1] === "-" ? -1 : 1;
  const hours = Number(m[2]);
  const mins = Number(m[3]);
  if (hours > 14 || mins >= 60) return null;
  const total = sign * (hours * 60 + mins);
  return total === 0 ? 0 : total;
};

/**
 * Derive venue UTC offset in minutes from `startLocal` (explicit offset suffix,
 * or naive wall-clock ISO paired with the UTC instant `startTime`).
 */
const resolveVenueUtcOffsetMinutes = (
  localIso: string | null | undefined,
  instantIso?: string | null,
): number | null => {
  const explicit = extractIsoUtcOffsetMinutes(localIso);
  if (explicit !== null) return explicit;
  if (!localIso || !instantIso) return null;
  const wallMatch = String(localIso)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!wallMatch) return null;
  const trimmedInstant = String(instantIso).trim();
  if (!/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmedInstant)) return null;
  const instantMs = Date.parse(trimmedInstant);
  if (Number.isNaN(instantMs)) return null;
  const wallAsUtcMs = Date.UTC(
    Number(wallMatch[1]),
    Number(wallMatch[2]) - 1,
    Number(wallMatch[3]),
    Number(wallMatch[4]),
    Number(wallMatch[5]),
    Number(wallMatch[6] ?? "0"),
  );
  const diffMin = Math.round((wallAsUtcMs - instantMs) / 60_000);
  if (diffMin < -720 || diffMin > 840 || diffMin % 15 !== 0) return null;
  return diffMin === 0 ? 0 : diffMin;
};

const formatUtcOffsetLabel = (offsetMinutes: number): string => {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0
    ? `UTC${sign}${h}`
    : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
};

const fmtTime = (
  iso: string | null | undefined,
  venueOffsetMinutes?: number | null,
): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  if (typeof venueOffsetMinutes === "number" && Number.isFinite(venueOffsetMinutes)) {
    const shifted = new Date(d.getTime() + venueOffsetMinutes * 60_000);
    const hh = shifted.getUTCHours();
    const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
    const ampm = hh >= 12 ? "PM" : "AM";
    const h12 = ((hh + 11) % 12) + 1;
    return mm === "00" ? `${h12} ${ampm}` : `${h12}:${mm} ${ampm}`;
  }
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

/** Clock times as one readable span: "3:55 PM → 7:02 PM" / "in at 3:55 PM". */
const clockLabel = (
  ba: BA,
  venueOffsetMinutes?: number | null,
): string => {
  const inAt = fmtTime(ba.clockInAt, venueOffsetMinutes);
  const outAt = fmtTime(ba.clockOutAt, venueOffsetMinutes);
  if (inAt && outAt) return `${inAt} → ${outAt}`;
  if (inAt) return `in at ${inAt}`;
  return "";
};

const TriggerBackupAlertButton: React.FC<{
  eventUuid: string;
  eventName: string;
  hasCascade: boolean;
  onDone: () => void;
}> = ({ eventUuid, eventName, hasCascade, onDone }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [commit, busy] = useMutation<TriggerNoShowCascadeMutationType>(
    TriggerNoShowCascadeMutation,
  );

  const runCascade = () => {
    setConfirmOpen(false);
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
    });
  };

  return (
    <div className="flex items-center gap-2 shrink-0">
      {hasCascade ? (
        <span
          className="chip chip-sm chip-orange whitespace-nowrap"
          title="Backup cascade open for this shift"
        >
          CASCADE
        </span>
      ) : null}
      <button
        type="button"
        disabled={busy || hasCascade}
        onClick={() => setConfirmOpen(true)}
        className="mono text-xs uppercase disabled:opacity-50"
        style={{
          letterSpacing: "0.08em",
          padding: "3px 8px",
          borderRadius: 6,
          border: "1px solid var(--spark-border)",
          background: "transparent",
          color: "var(--spark-text-secondary)",
          cursor: busy || hasCascade ? "not-allowed" : "pointer",
        }}
        title={
          hasCascade
            ? "A backup cascade is already open for this shift"
            : `Trigger backup BA cascade for ${eventName}`
        }
      >
        {busy ? "…" : hasCascade ? "Alert open" : "Backup alert"}
      </button>
      {confirmOpen ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="Backup rescue blast"
            title={`Send backup SMS/email alerts for ${eventName}?`}
            body="Nearby eligible backup ambassadors will immediately receive 1-tap rescue claim links via SMS and email."
            confirmLabel="Send backup alerts"
            onCancel={() => setConfirmOpen(false)}
            onConfirm={runCascade}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

const BARow: React.FC<{
  ba: BA;
  eventUuid: string;
  shiftStartLocal?: string | null;
  shiftStartTime?: string | null;
  onPunchChange: () => void;
}> = ({ ba, eventUuid, shiftStartLocal, shiftStartTime, onPunchChange }) => {
  const s = STATUS[ba.status] ?? STATUS.upcoming;
  const venueOffsetMinutes = resolveVenueUtcOffsetMinutes(
    shiftStartLocal,
    shiftStartTime,
  );
  const times = clockLabel(ba, venueOffsetMinutes);
  const refInstant = ba.clockInAt ?? ba.clockOutAt ?? shiftStartTime ?? null;
  const refDate = refInstant ? new Date(refInstant) : new Date();
  const browserOffsetMinutes = Number.isNaN(refDate.getTime())
    ? -new Date().getTimezoneOffset()
    : -refDate.getTimezoneOffset();
  const venueOffsetTag =
    venueOffsetMinutes !== null && venueOffsetMinutes !== browserOffsetMinutes
      ? formatUtcOffsetLabel(venueOffsetMinutes)
      : null;
  const hasFix = ba.lat != null && ba.lng != null;
  const dial = cleanDialablePhone(ba.phone);
  const [menuOpen, setMenuOpen] = useState(false);
  const [punchEditKind, setPunchEditKind] = useState<"in" | "out" | null>(null);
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
            className="inline-flex items-center shrink-0"
            style={{ color: "var(--spark-ok-ink)", opacity: 0.85 }}
            title="Verified Brand Certified"
            aria-label="Verified Brand Certified"
          >
            <BadgeCheck size={14} strokeWidth={2} aria-hidden="true" />
          </span>
        ) : ba.certStatus === "needs_recert" ? (
          <span
            className="chip chip-sm chip-gold whitespace-nowrap"
            title="Brand updated quiz — re-certification needed"
          >
            RE-CERT
          </span>
        ) : ba.certStatus === "uncertified" ? (
          <span
            className="chip chip-sm chip-orange whitespace-nowrap"
            title="Has not passed this brand's readiness check yet"
          >
            UNCERTIFIED
          </span>
        ) : null}
        {ba.pendingApproval ? (
          <span
            className="chip chip-sm chip-gold whitespace-nowrap"
            title="Walk-up — hours log when you approve their recap"
          >
            PENDING RECAP
          </span>
        ) : null}
        <GeofenceBadge miles={ba.geofenceMismatchMiles} compact />
        {!ba.isComplianceReady && ba.readinessMissing.length > 0 ? (
          <span
            className="chip chip-sm whitespace-nowrap"
            style={{
              color: "var(--spark-warn-badge-ink)",
              background: "var(--spark-warn-bg)",
              borderColor: "var(--spark-warn-border)",
            }}
            title={`Pre-shift readiness missing: ${ba.readinessMissing.join(", ")}`}
          >
            {ba.readinessMissing[0].toUpperCase()}
            {ba.readinessMissing.length > 1 ? ` +${ba.readinessMissing.length - 1}` : ""}
          </span>
        ) : null}
      </div>

      <span
        className="spark-live-ba-status mono text-xs"
        style={{ letterSpacing: "0.1em", color: s.fg }}
      >
        {s.label.toUpperCase()}
      </span>

      <span
        className="spark-live-ba-clock mono text-xs tab-num"
        style={{ color: times ? "var(--spark-text-secondary)" : "var(--spark-text-meta)" }}
      >
        {times || "—"}
        {times && venueOffsetTag ? (
          <span
            style={{ color: "var(--spark-text-meta)" }}
            title={`Venue local time (${venueOffsetTag})`}
          >
            {" "}
            {venueOffsetTag}
          </span>
        ) : null}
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
            className="mono text-xs whitespace-nowrap"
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
            className="mono text-xs whitespace-nowrap"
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
          clockInAt={punchEditKind ? ba.clockInAt : null}
          clockOutAt={punchEditKind ? ba.clockOutAt : null}
          externalEditKind={punchEditKind}
          onCancelEdit={() => setPunchEditKind(null)}
          referenceLocalIso={shiftStartLocal}
          referenceInstantIso={shiftStartTime}
          utcOffsetMinutes={venueOffsetMinutes}
          onDone={() => {
            setPunchEditKind(null);
            onPunchChange();
          }}
        />
      </div>

      <div ref={menuRef} className="spark-live-ba-more">
        <button
          type="button"
          className="spark-row-overflow-btn"
          aria-label={`More actions for ${ba.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={
            ba.clockInAt || ba.clockOutAt
              ? `Contact ${ba.name} or edit punch times`
              : `Text or call ${ba.name}`
          }
          onClick={() => setMenuOpen((v) => !v)}
        >
          <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {menuOpen ? (
          <div
            role="menu"
            aria-label={`Actions for ${ba.name}`}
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
                    className="ml-auto text-xs tab-num"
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
                    className="ml-auto text-xs tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {dial.display}
                  </span>
                </a>
              </>
            ) : null}
            {AMBASSADOR_APP_TOOLS_ENABLED ? (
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
            ) : !dial ? (
              <p
                className="text-xs px-3 py-2 m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No phone number on file
              </p>
            ) : null}
            {(ba.clockInAt || ba.clockOutAt) ? (
              <>
                <div className="spark-row-overflow-divider" role="separator" />
                {ba.clockInAt ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="spark-row-overflow-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setPunchEditKind("in");
                    }}
                  >
                    <Clock size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Edit in</span>
                  </button>
                ) : null}
                {ba.clockOutAt ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="spark-row-overflow-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setPunchEditKind("out");
                    }}
                  >
                    <Clock size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Edit out</span>
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};

type CascadeAlertRow = NonNullable<
  NoShowCascadeAlertsQueryType["response"]["noShowCascadeAlerts"][number]
>;

const NoShowCascadeAlertsPanel: React.FC<{
  alerts: ReadonlyArray<CascadeAlertRow | null | undefined>;
  onResolved: () => void;
}> = ({ alerts, onResolved }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitResolve] = useMutation<ResolveNoShowCascadeMutationType>(
    ResolveNoShowCascadeMutation,
  );
  const [busyUuid, setBusyUuid] = useState<string | null>(null);
  const [noteOpenUuid, setNoteOpenUuid] = useState<string | null>(null);
  const [noteByUuid, setNoteByUuid] = useState<Record<string, string>>({});

  const activeAlerts = useMemo(
    () => filterActiveCascadeAlerts(alerts),
    [alerts],
  );

  if (activeAlerts.length === 0) return null;

  const resolveAlert = (alert: CascadeAlertRow, status: CascadeCloseStatus) => {
    if (busyUuid) return;
    const note = (noteByUuid[alert.uuid] ?? "").trim();
    setBusyUuid(alert.uuid);
    commitResolve({
      variables: {
        input: {
          alertUuid: alert.uuid,
          status,
          notes: note || null,
        },
      },
      onCompleted: (resp, errors) => {
        setBusyUuid(null);
        if (errors?.length) {
          showAlert(
            errors[0]?.message ?? "Could not update backup cascade alert.",
            "error",
          );
          return;
        }
        const r = resp.resolveNoShowCascade;
        if (!r?.success) {
          showAlert(
            r?.message ?? "Could not update backup cascade alert.",
            "error",
          );
          return;
        }
        setNoteOpenUuid((prev) => (prev === alert.uuid ? null : prev));
        setNoteByUuid((prev) => {
          if (!(alert.uuid in prev)) return prev;
          const next = { ...prev };
          delete next[alert.uuid];
          return next;
        });
        showAlert(
          r.message || `Cascade alert marked ${status}.`,
          "success",
        );
        onResolved();
      },
      onError: (err) => {
        setBusyUuid(null);
        showAlert(
          err?.message || "Could not update backup cascade alert.",
          "error",
        );
      },
    });
  };

  return (
    <section
      data-testid="live-board-cascade-alerts"
      aria-label="Active backup cascade alerts"
      className="spark-card p-4 space-y-3 mb-4"
      style={{
        borderColor: "rgba(239,90,42,0.38)",
        boxShadow: "inset 3px 0 0 var(--spark-orange)",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="chip chip-sm chip-orange whitespace-nowrap">
            {activeAlerts.length} active cascade
            {activeAlerts.length === 1 ? "" : "s"}
          </span>
          <h2 className="text-sm font-semibold m-0">
            No-show backup alerts
          </h2>
        </div>
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Mark covered once a replacement is confirmed, or dismiss if resolved offline.
        </p>
      </div>

      <div className="divide-y divide-[var(--spark-hairline,var(--spark-border))]">
        {activeAlerts.map((alert) => {
          const summary = summarizeCascadeAlert(alert);
          const isBusy = busyUuid === alert.uuid;
          const noteOpen = noteOpenUuid === alert.uuid;
          const noteVal = noteByUuid[alert.uuid] ?? "";
          return (
            <article
              key={alert.uuid}
              data-testid={`cascade-alert-card-${alert.uuid}`}
              className="py-3 first:pt-1 last:pb-0 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    {alert.eventUuid ? (
                      <Link
                        to={`/event/view/${alert.eventUuid}`}
                        className="text-sm font-semibold hover:underline truncate"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {alert.eventName || "Shift backup alert"}
                      </Link>
                    ) : (
                      <span
                        className="text-sm font-semibold truncate"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {alert.eventName || "Shift backup alert"}
                      </span>
                    )}
                    <span
                      className="mono text-xs uppercase px-2 py-0.5 rounded-md"
                      style={{
                        letterSpacing: "0.08em",
                        background: "var(--spark-surface-2)",
                        color: "var(--spark-text-meta)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {formatCascadeStatusLabel(alert.status)}
                    </span>
                    {summary.claimedByName ? (
                      <span className="chip chip-sm chip-lime whitespace-nowrap">
                        Claimed by {summary.claimedByName}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className="text-xs tab-num m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {alert.tenantName ? `${alert.tenantName} · ` : ""}
                    {formatCascadeTriggerReason(alert.triggerReason)}
                    {typeof alert.minutesPastStart === "number"
                      ? ` · ${alert.minutesPastStart}m past start`
                      : ""}
                    {summary.rescueCount > 0
                      ? ` · ${summary.rescueCount} rescue link${summary.rescueCount === 1 ? "" : "s"} sent`
                      : summary.notifiedCount > 0
                        ? ` · ${summary.notifiedCount} backup${summary.notifiedCount === 1 ? "" : "s"} notified`
                        : ""}
                  </p>
                  {alert.notes ? (
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {alert.notes}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setNoteOpenUuid((prev) =>
                        prev === alert.uuid ? null : alert.uuid,
                      )
                    }
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer disabled:opacity-45"
                  >
                    {noteOpen ? "Hide note" : "Add note"}
                  </button>
                  <button
                    type="button"
                    data-testid={`cascade-dismiss-btn-${alert.uuid}`}
                    disabled={isBusy}
                    onClick={() => resolveAlert(alert, "dismissed")}
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-semibold cursor-pointer disabled:opacity-45"
                  >
                    {isBusy ? "Saving…" : "Dismiss"}
                  </button>
                  <button
                    type="button"
                    data-testid={`cascade-covered-btn-${alert.uuid}`}
                    disabled={isBusy}
                    onClick={() => resolveAlert(alert, "covered")}
                    className="spark-btn-primary !py-1 !px-3 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                  >
                    <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>{isBusy ? "Saving…" : "Mark covered"}</span>
                  </button>
                </div>
              </div>

              {noteOpen ? (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={noteVal}
                    onChange={(e) =>
                      setNoteByUuid((prev) => ({
                        ...prev,
                        [alert.uuid]: e.target.value,
                      }))
                    }
                    placeholder="Optional closeout note (e.g. replacement BA confirmed by phone)…"
                    aria-label={`Closeout note for ${alert.eventName || "cascade alert"}`}
                    className="spark-input flex-1 px-3 py-1.5 rounded-lg text-xs"
                  />
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
};

const LiveBoardCascadeSlot: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  onData: (rows: ReadonlyArray<CascadeAlertRow | null | undefined>) => void;
}> = ({ tenantId, refreshKey, onData }) => {
  const cascadeData = useLazyLoadQuery<NoShowCascadeAlertsQueryType>(
    NoShowCascadeAlertsQuery,
    { tenantId, first: 100 },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );
  useEffect(() => {
    onData(cascadeData?.noShowCascadeAlerts ?? []);
  }, [cascadeData?.noShowCascadeAlerts, onData]);
  return null;
};

const STUCK_RECAP_THRESHOLD_MS = 4 * 60 * 60 * 1000;

interface StuckRecapRecoveryRow {
  key: string;
  eventUuid: string;
  shiftLabel: string;
  brandName: string;
  baName: string;
  clockOutAt: string;
  checkinCode: string | null;
}

const computeStuckRecapRows = (shifts: Shift[]): StuckRecapRecoveryRow[] => {
  const nowMs = Date.now();
  const out: StuckRecapRecoveryRow[] = [];
  for (const s of shifts) {
    if (s.pendingApproval) continue;
    for (const ba of s.assigned) {
      if (ba.status !== "clocked_out" || ba.pendingApproval || !ba.clockOutAt) {
        continue;
      }
      const outMs = Date.parse(ba.clockOutAt);
      if (!Number.isFinite(outMs)) continue;
      if (nowMs - outMs <= STUCK_RECAP_THRESHOLD_MS) continue;
      out.push({
        key: `${s.eventUuid}:${ba.ambassadorUuid}`,
        eventUuid: s.eventUuid,
        shiftLabel: s.store || s.eventName || "Shift",
        brandName: s.brandName,
        baName: ba.name,
        clockOutAt: ba.clockOutAt,
        checkinCode: s.checkinCode ?? null,
      });
    }
  }
  out.sort((a, b) => Date.parse(a.clockOutAt) - Date.parse(b.clockOutAt));
  return out;
};

const StuckRecapRecoveryStrip: React.FC<{
  rows: StuckRecapRecoveryRow[];
}> = ({ rows }) => {
  if (rows.length === 0) return null;
  return (
    <section
      data-testid="live-board-stuck-recap-strip"
      aria-label="Checked out more than 4 hours ago with no recap"
      className="spark-card p-3.5 sm:p-4 space-y-2.5 mb-4"
      style={{
        borderColor: "var(--spark-warn-border, rgba(245, 158, 11, 0.36))",
        background: "var(--spark-warn-bg, var(--spark-surface))",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="chip chip-sm whitespace-nowrap tab-num"
            style={{
              color: "var(--spark-warn-badge-ink, var(--spark-gold))",
              background: "var(--spark-surface)",
              borderColor: "var(--spark-warn-border, rgba(245, 158, 11, 0.36))",
            }}
          >
            {rows.length}
          </span>
          <h2
            className="text-xs sm:text-sm font-semibold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            Checked out &gt;4h ago · no recap
          </h2>
        </div>
        <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
          Follow up or file on behalf of the ambassador
        </span>
      </div>
      <div className="flex flex-col divide-y divide-[var(--spark-hairline,var(--spark-border))]">
        {rows.slice(0, 8).map((row) => (
          <div
            key={row.key}
            className="py-2 first:pt-0.5 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span
                className="font-semibold truncate"
                style={{ color: "var(--spark-text)" }}
              >
                {row.baName}
              </span>
              <span style={{ color: "var(--spark-text-secondary)" }}>
                {row.shiftLabel}
              </span>
              <span className="mono text-xs" style={{ color: "var(--spark-text-meta)" }}>
                {row.brandName} · out {fmtAgo(row.clockOutAt)}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {row.checkinCode ? (
                <a
                  href={checkinUrl(row.checkinCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium underline underline-offset-2"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Recap form
                </a>
              ) : null}
              <Link
                to={`/event/view/${row.eventUuid}`}
                className="text-xs font-semibold underline underline-offset-2"
                style={{ color: "var(--spark-text)" }}
              >
                Open shift →
              </Link>
            </div>
          </div>
        ))}
        {rows.length > 8 ? (
          <p className="pt-2 m-0 text-xs" style={{ color: "var(--spark-text-meta)" }}>
            +{rows.length - 8} more shift{rows.length - 8 === 1 ? "" : "s"} awaiting recap.
          </p>
        ) : null}
      </div>
    </section>
  );
};

const Inner: React.FC<{
  refreshKey: number;
  tenantId: string | null;
  bump: () => void;
  staffTools: boolean;
  cascadeAlerts: ReadonlyArray<CascadeAlertRow | null | undefined>;
}> = ({
  refreshKey,
  tenantId,
  bump,
  staffTools,
  cascadeAlerts,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [briefCopied, setBriefCopied] = useState(false);

  const data = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    { tenantId },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );
  const rawShifts: Shift[] = useMemo(
    () => (data?.liveShiftBoard ?? []).filter(Boolean) as Shift[],
    [data?.liveShiftBoard],
  );
  const shifts: Shift[] = useMemo(() => {
    if (!scope.active) return rawShifts;
    return rawShifts.filter((s) =>
      matchesTerritoryScope(scope, {
        storeLabel: s.store || s.eventName,
        market: s.address ?? "",
        text: s.address ?? "",
      }),
    );
  }, [rawShifts, scope]);

  const { cascadeEventKeys, cascadeSummaryByEvent } = useMemo(() => {
    const keys = new Set<string>();
    const summary = new Map<
      string,
      { status: string; rescueCount: number; claimedByName: string | null }
    >();
    for (const a of cascadeAlerts) {
      if (!a) continue;
      const key = a.eventUuid
        ? String(a.eventUuid)
        : (a.eventName ?? "").trim().toLowerCase();
      if (!key) continue;
      if (isActiveCascadeAlert(a)) {
        keys.add(key);
      }
      const summarized = summarizeCascadeAlert(a);
      if (isActiveCascadeAlert(a) || summarized.claimedByName) {
        summary.set(key, {
          status: summarized.status,
          rescueCount: summarized.rescueCount,
          claimedByName: summarized.claimedByName,
        });
      }
    }
    return { cascadeEventKeys: keys, cascadeSummaryByEvent: summary };
  }, [cascadeAlerts]);

  const appearance = useAppearance();
  const [statusFilter, setStatusFilter] = useState<LiveBoardFilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const filterCounts = useMemo(
    () => countLiveBoardFilterBuckets(shifts),
    [shifts],
  );
  const stuckRecapRows = useMemo(
    () => computeStuckRecapRows(shifts),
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleCopyLiveBrief = useCallback(() => {
    const lines = [
      `Live Ops Brief (${visibleShifts.length} shifts · ${filterCounts.clocked_in} on clock · ${filterCounts.late} late/no-show · ${filterCounts.awaiting} not in yet)`,
      ...visibleShifts.slice(0, 25).map((s) => {
        const roster = s.assigned
          .map((ba) => `${ba.name} (${STATUS[ba.status]?.label ?? ba.status})`)
          .join(", ");
        return `- ${s.store || s.eventName} [${s.brandName}]: ${roster || "Unassigned"}`;
      }),
    ];
    void navigator.clipboard?.writeText(lines.join("\n"));
    setBriefCopied(true);
    showAlert("Live Ops brief copied.", "success");
    window.setTimeout(() => setBriefCopied(false), 2000);
  }, [visibleShifts, filterCounts, showAlert]);

  const handleExportAttendanceCsv = useCallback(() => {
    const esc = (v: string) => {
      const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const rows: string[] = [
      ["Brand", "Store / Shift", "Address", "BA", "Status", "Check In", "Check Out", "Worked Hours"].join(","),
    ];
    for (const s of visibleShifts) {
      const venueOffset = resolveVenueUtcOffsetMinutes(s.startLocal, s.startTime);
      for (const ba of s.assigned) {
        rows.push(
          [
            s.brandName ?? "",
            s.store || s.eventName || "",
            s.address ?? "",
            ba.name ?? "",
            STATUS[ba.status]?.label ?? ba.status ?? "",
            fmtTime(ba.clockInAt, venueOffset),
            fmtTime(ba.clockOutAt, venueOffset),
            ba.workedHours != null ? String(ba.workedHours) : "",
          ]
            .map(esc)
            .join(","),
        );
      }
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`spark-live-attendance-${stamp}.csv`, `\uFEFF${rows.join("\n")}`);
    showAlert(`Exported ${rows.length - 1} attendance rows to CSV.`, "success");
  }, [visibleShifts, showAlert]);

  return (
    <>
      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => setTerritoryMode("national")}
      />
      {staffTools ? (
        <NoShowCascadeAlertsPanel alerts={cascadeAlerts} onResolved={bump} />
      ) : null}
      <StuckRecapRecoveryStrip rows={stuckRecapRows} />
      {shifts.length > 0 ? (
        <div className="space-y-3 mb-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <LeafTabs
              size="sm"
              ariaLabel="Filter today's shifts by status"
              className="flex-wrap"
              value={statusFilter}
              onChange={setStatusFilter}
              options={(
                [
                  { id: "all", label: "All", count: filterCounts.all },
                  { id: "late", label: "Late / No-show", count: filterCounts.late },
                  { id: "awaiting", label: "Not in yet", count: filterCounts.awaiting },
                  { id: "clocked_in", label: "Checked in", count: filterCounts.clocked_in },
                  { id: "done", label: "Done", count: filterCounts.done },
                  { id: "upcoming", label: "Upcoming", count: filterCounts.upcoming },
                ] as const
              ).map((pillItem) => {
                const isLateAlert = pillItem.id === "late" && pillItem.count > 0;
                return {
                  key: pillItem.id,
                  label: isLateAlert ? (
                    <span
                      className="font-semibold"
                      style={{ color: "var(--spark-orange)" }}
                    >
                      {pillItem.label}
                    </span>
                  ) : (
                    pillItem.label
                  ),
                  count: pillItem.count,
                };
              })}
            />
            <div className="flex items-center gap-2 flex-wrap">
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search store, BA, phone, or address… (/)"
                aria-label="Search today's shifts"
                className="px-3 py-1.5 rounded-xl text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                  minWidth: 225,
                }}
              />
              <button
                type="button"
                onClick={handleCopyLiveBrief}
                disabled={visibleShifts.length === 0}
                className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {briefCopied ? <Check size={13} /> : <Copy size={13} />}
                {briefCopied ? "Brief copied" : "Copy Live Ops Brief"}
              </button>
              <button
                type="button"
                onClick={handleExportAttendanceCsv}
                disabled={visibleShifts.length === 0}
                className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-xl cursor-pointer disabled:opacity-50"
              >
                <Download size={13} />
                Export Attendance CSV
              </button>
            </div>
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
              className="spark-card p-4"
              style={{
                borderColor: s.noShows > 0 ? "rgba(239,90,42,0.35)" : undefined,
                boxShadow:
                  s.noShows > 0 ? "inset 3px 0 0 var(--spark-orange)" : undefined,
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
                    className="mono text-xs"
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
                      className="mono text-xs uppercase cursor-pointer"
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
                    shiftStartLocal={s.startLocal}
                    shiftStartTime={s.startTime}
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
  tenantId: string | null;
  refreshKey: number;
}> = ({ tenantId, refreshKey }) => {
  const lowStockData = useLazyLoadQuery<UpcomingLowStockShiftsQueryType>(
    UpcomingLowStockShiftsQuery,
    { tenantId, hours: 72 },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: refreshKey,
    },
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
  const [cascadeAlerts, setCascadeAlerts] = useState<
    ReadonlyArray<CascadeAlertRow | null | undefined>
  >([]);
  const { tenantId, isAuthenticated, loading, user } = useAuthStore();
  const { canToggleRole, isAdmin } = useSparkRole();
  const authReady = isAuthenticated && !loading && Boolean(user);
  const canQueryLiveBoard = authReady && canToggleRole && isAdmin;

  const handleCascadeData = useCallback(
    (rows: ReadonlyArray<CascadeAlertRow | null | undefined>) => {
      setCascadeAlerts(rows);
    },
    [],
  );

  const triggerRefresh = () => {
    startTransition(() => setRefreshKey((k) => k + 1));
  };

  // Live board: auto-refresh every 60s when visible inside startTransition so
  // the live list and open contact menus stay mounted without background polling.
  useVisibilityInterval(() => {
    if (!canQueryLiveBoard) return;
    startTransition(() => setRefreshKey((k) => k + 1));
  }, 60_000);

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
        title="Checked in"
        support={`Who's working right now — ${today}. Live, refreshes automatically.`}
        action={
          <button
            type="button"
            onClick={triggerRefresh}
            disabled={!canQueryLiveBoard}
            className="px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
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

      {!authReady ? (
        <PanelSkeleton label="Loading today's shifts" />
      ) : !canQueryLiveBoard ? (
        <div
          className="spark-card p-8 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Staff view is required to view the live clock board.
        </div>
      ) : (
        <>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <LiveBoardLowStockSlot
                tenantId={tenantId || null}
                refreshKey={refreshKey}
              />
            </Suspense>
          </ErrorBoundary>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <LiveBoardCascadeSlot
                tenantId={tenantId || null}
                refreshKey={refreshKey}
                onData={handleCascadeData}
              />
            </Suspense>
          </ErrorBoundary>
          <ErrorBoundary key={`live-board-${tenantId ?? "all"}-${refreshKey}`}>
            <Suspense fallback={<PanelSkeleton label="Loading today's shifts" />}>
              <Inner
                refreshKey={refreshKey}
                tenantId={tenantId || null}
                bump={triggerRefresh}
                staffTools={canToggleRole}
                cascadeAlerts={cascadeAlerts}
              />
            </Suspense>
          </ErrorBoundary>
        </>
      )}
    </div>
  );
}

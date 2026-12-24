import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { RefreshCw, User } from "lucide-react";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { PayrollTimesheetQuery } from "@/api/queries/PayrollTimesheetQuery";
import type { PayrollTimesheetQuery as PayrollTimesheetQueryType } from "@api/queries/__generated__/PayrollTimesheetQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LeafTabs } from "@/motion/LeafTabs";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { SectionDidNotLoad } from "@/shared/RetryOnFailure";
import {
  AUTO_SYNC_INTERVAL_MS,
  formatElapsedSince,
  formatSyncAge,
} from "./clockSummaryHelpers";
import TodayCardSkeleton from "./TodayCardSkeleton";

const BAProfileModal = lazy(
  () => import("@/components/pages/talent/BAProfileModal"),
);

/**
 * Hours this pay week by ambassador, with today's check-ins one tab away. It
 * refreshes itself every minute while the tab is visible.
 */

/** Rows shown before the link to the full page. */
const SHOWN = 6;

const ymd = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Monday of the week containing `d`, in local time. */
const mondayOf = (d: Date): Date => {
  const out = new Date(d);
  const shift = (out.getDay() + 6) % 7;
  out.setDate(out.getDate() - shift);
  out.setHours(0, 0, 0, 0);
  return out;
};

const fmtHours = (h: number | null | undefined): string => {
  const n = Number(h ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0h";
  const whole = Math.floor(n);
  const mins = Math.round((n - whole) * 60);
  return mins ? `${whole}h ${String(mins).padStart(2, "0")}m` : `${whole}h`;
};

const fmtClock = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
};

type Tab = "today" | "week";

const CLOCK_TAB_OPTIONS = [
  { key: "week" as const, label: "Pay week" },
  { key: "today" as const, label: "Today" },
] as const;

const ClockFrame: React.FC<{
  tab: Tab;
  setTab: (t: Tab) => void;
  weekLabel: string;
  syncLabel: string;
  onRefresh: () => void;
  summary: React.ReactNode;
  /** Said in place of the rows when there are none. */
  empty: string | null;
  /** Said in place of the rows, and of when they were read, when they are not here. */
  missing?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ tab, setTab, weekLabel, syncLabel, onRefresh, summary, empty, missing, children }) => (
  <section
    aria-label={tab === "week" ? "Hours this pay week" : "Check-ins today"}
    data-rail-card=""
    className={`spark-card spark-panel flex flex-col${empty || missing ? " is-quiet" : ""}`}
  >
    <div className="spark-panel-head flex-wrap !gap-y-1">
      <h2 className="spark-section-title" data-fold-title={tab === "week" || undefined}>
        {tab === "week" ? "Hours" : "Check-ins"}
      </h2>
      <LeafTabs
        ariaLabel="Check-in view"
        value={tab}
        onChange={setTab}
        options={CLOCK_TAB_OPTIONS}
      />
      <p className="basis-full text-xs m-0 tab-num text-spark-meta">
        {tab === "week" ? weekLabel : null}
        {tab === "week" && summary ? " · " : null}
        {summary}
      </p>
    </div>
    {missing ? (
      <div className="px-5 pb-4">{missing}</div>
    ) : empty ? (
      <p className="spark-panel-empty !border-t-0 !pt-0">{empty}</p>
    ) : (
      children
    )}
    <div className="mt-auto px-5 py-3 flex items-center justify-between gap-3 border-t border-spark-hairline text-xs">
      <Link
        to={tab === "today" ? "/live-board" : "/timesheet"}
        className="dash-btn-text font-medium underline underline-offset-2 text-spark-secondary"
      >
        {tab === "today" ? "Open live board" : "Open timesheet"}
      </Link>
      {missing ? null : (
        <button
          type="button"
          onClick={onRefresh}
          title="Check again now"
          className="dash-btn-text inline-flex items-center gap-1.5 cursor-pointer bg-transparent border-0 p-1 -m-1 text-spark-meta tab-num"
        >
          Updated {syncLabel}
          <RefreshCw size={12} strokeWidth={1.9} aria-hidden="true" />
        </button>
      )}
    </div>
  </section>
);

// ── Today ───────────────────────────────────────────────────────────────────
const TodayView: React.FC<{
  tenantId: string;
  fetchKey: number;
  fresh: boolean;
  nowMs: number;
  syncLabel: string;
  onRefresh: () => void;
  setTab: (t: Tab) => void;
  weekLabel: string;
  onOpenBa: (uuid: string, name: string) => void;
}> = ({
  tenantId,
  fetchKey,
  fresh,
  nowMs,
  syncLabel,
  onRefresh,
  setTab,
  weekLabel,
  onOpenBa,
}) => {
  const data = useLazyLoadQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    { tenantId },
    { fetchPolicy: fresh ? "network-only" : "store-and-network", fetchKey },
  );
  const shifts = (data?.liveShiftBoard ?? []).filter(Boolean);

  const rows = shifts.flatMap((s) =>
    (s.assigned ?? []).filter(Boolean).map((a) => ({
      key: `${s.eventUuid}:${a!.ambassadorUuid}`,
      ambassadorUuid: String(a!.ambassadorUuid),
      name: a!.name || "Unknown BA",
      where: s.store || s.eventName || "—",
      status: (a!.status || "").toLowerCase(),
      clockInAt: a!.clockInAt,
      clockOutAt: a!.clockOutAt,
      hours: a!.workedHours,
    })),
  );
  const onClock = rows.filter((r) => r.clockInAt && !r.clockOutAt);
  const done = rows.filter((r) => r.clockOutAt);
  const notIn = rows.filter((r) => !r.clockInAt);
  const totalToday = done.reduce((sum, r) => sum + Number(r.hours ?? 0), 0);

  useFoldNumber(done.length > 0 ? `${fmtHours(totalToday)} logged today` : null);

  return (
    <ClockFrame
      tab="today"
      setTab={setTab}
      weekLabel={weekLabel}
      syncLabel={syncLabel}
      onRefresh={onRefresh}
      summary={
        rows.length > 0
          ? `${onClock.length} checked in · ${fmtHours(totalToday)} logged · ${notIn.length} not checked in`
          : null
      }
      empty={rows.length === 0 ? "Nobody is booked today." : null}
    >
      <Rows>
        {[...onClock, ...done, ...notIn].slice(0, SHOWN).map((r) => {
          const isLive = Boolean(r.clockInAt && !r.clockOutAt);
          const elapsed = isLive ? formatElapsedSince(r.clockInAt, nowMs) : "";
          const rightText = isLive
            ? `${elapsed ? `${elapsed} · ` : ""}in ${fmtClock(r.clockInAt)}`
            : r.clockOutAt
              ? `${fmtClock(r.clockInAt)}–${fmtClock(r.clockOutAt)} · ${fmtHours(r.hours)}`
              : "not checked in";
          return (
            <Row
              key={r.key}
              name={r.name}
              sub={r.where}
              right={rightText}
              live={isLive}
              dim={!r.clockInAt}
              onClick={() => onOpenBa(r.ambassadorUuid, r.name)}
              title={`Open ${r.name} profile & DM`}
            />
          );
        })}
      </Rows>
      <MoreRows hidden={rows.length - SHOWN} to="/live-board" />
    </ClockFrame>
  );
};

// ── Pay week ────────────────────────────────────────────────────────────────
const WeekView: React.FC<{
  tenantId: string;
  start: string;
  end: string;
  fetchKey: number;
  fresh: boolean;
  syncLabel: string;
  onRefresh: () => void;
  setTab: (t: Tab) => void;
  weekLabel: string;
  onOpenBa: (uuid: string, name: string) => void;
}> = ({
  tenantId,
  start,
  end,
  fetchKey,
  fresh,
  syncLabel,
  onRefresh,
  setTab,
  weekLabel,
  onOpenBa,
}) => {
  const navigate = useNavigate();
  const data = useLazyLoadQuery<PayrollTimesheetQueryType>(
    PayrollTimesheetQuery,
    { startDate: start, endDate: end, tenantId },
    { fetchPolicy: fresh ? "network-only" : "store-and-network", fetchKey },
  );
  const sheet = data?.payrollTimesheet;
  const rows = (sheet?.rows ?? []).filter(Boolean);

  const sorted = [...rows].sort(
    (a, b) => Number(b!.hours ?? 0) - Number(a!.hours ?? 0),
  );
  const needsReview = rows.filter((r) => r!.needsReview).length;

  useFoldNumber(rows.length > 0 ? `${fmtHours(sheet?.totalHours)} this pay week` : null);

  return (
    <ClockFrame
      tab="week"
      setTab={setTab}
      weekLabel={weekLabel}
      syncLabel={syncLabel}
      onRefresh={onRefresh}
      summary={
        rows.length > 0
          ? `${fmtHours(sheet?.totalHours)} total · ${rows.length} ${rows.length === 1 ? "ambassador" : "ambassadors"}${needsReview ? ` · ${needsReview} to review` : ""}`
          : null
      }
      empty={rows.length === 0 ? "No hours yet this pay week." : null}
    >
      <Rows>
        {sorted.slice(0, SHOWN).map((r) => {
          const displayName = r!.name || r!.email || "Unknown BA";
          const uuid = String(r!.ambassadorUuid);
          return (
            <Row
              key={uuid}
              name={displayName}
              sub={`${r!.shifts ?? 0} shift${Number(r!.shifts) === 1 ? "" : "s"}`}
              right={fmtHours(r!.hours)}
              warn={Boolean(r!.needsReview)}
              onClick={() =>
                navigate(`/timesheet?ba=${encodeURIComponent(uuid)}`)
              }
              title={`Open ${displayName} in Timesheet`}
              secondaryAction={{
                label: "Profile",
                onClick: () => onOpenBa(uuid, displayName),
              }}
            />
          );
        })}
      </Rows>
      <MoreRows hidden={rows.length - SHOWN} to="/timesheet" />
    </ClockFrame>
  );
};

// ── Bits ────────────────────────────────────────────────────────────────────
const Rows: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex flex-col">{children}</div>
);

const MoreRows: React.FC<{ hidden: number; to: string }> = ({ hidden, to }) =>
  hidden > 0 ? (
    <Link to={to} className="spark-panel-row spark-panel-more">
      {hidden} more
    </Link>
  ) : null;

const Row: React.FC<{
  name: string;
  sub: string;
  right: string;
  live?: boolean;
  warn?: boolean;
  dim?: boolean;
  title?: string;
  onClick?: () => void;
  secondaryAction?: { label: string; onClick: () => void };
}> = ({
  name,
  sub,
  right,
  live,
  warn,
  dim,
  title,
  onClick,
  secondaryAction,
}) => (
  <div
    role="button"
    tabIndex={0}
    title={title}
    onClick={onClick}
    onKeyDown={(e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onClick?.();
      }
    }}
    className="spark-panel-row group cursor-pointer"
  >
    <div className="spark-panel-row-main">
      <div className="flex items-center gap-1.5 min-w-0">
        {live ? <span className="spark-live-clock-dot" aria-hidden /> : null}
        <span className="spark-panel-row-title group-hover:underline underline-offset-2">
          {name}
        </span>
      </div>
      <div className="spark-panel-row-sub">{sub}</div>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {secondaryAction ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            secondaryAction.onClick();
          }}
          className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium cursor-pointer transition-opacity"
          style={{
            border: "1px solid var(--spark-border)",
            background: "var(--spark-surface)",
            color: "var(--spark-text)",
          }}
        >
          <User size={10.5} strokeWidth={1.9} />
          {secondaryAction.label}
        </button>
      ) : null}
      <div
        className={`text-xs whitespace-nowrap tab-num ${dim ? "text-spark-meta" : "text-spark-text"}`}
        style={warn ? { color: "var(--spark-flag-ink)" } : undefined}
      >
        {right}
      </div>
    </div>
  </div>
);

// ── Card ────────────────────────────────────────────────────────────────────
const ClockSummaryCard: React.FC = () => {
  const { tenantId, user } = useAuthStore();
  const { isClient } = useSparkRole();
  const [tab, setTab] = useState<Tab>("week");
  // `fresh` waits for the server: after a failure, older rows never stand in for new ones.
  const [{ fetchKey, fresh }, setSync] = useState({ fetchKey: 0, fresh: false });
  const failed = useRef(false);
  const noteFailed = useCallback((next: boolean) => {
    failed.current = next;
  }, []);
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedBa, setSelectedBa] = useState<{
    uuid: string;
    name: string;
  } | null>(null);

  const triggerSync = useCallback(() => {
    const t = Date.now();
    const afterFailure = failed.current;
    setSync((prev) => ({ fetchKey: prev.fetchKey + 1, fresh: afterFailure }));
    setLastSyncedAt(t);
    setNowMs(t);
  }, []);

  // 30s ticker so active elapsed durations ("2h 14m in") & sync age stay fresh.
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(tick);
  }, []);

  // 60s visibility-aware background refresh for second-monitor ops boards.
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        triggerSync();
      }
    }, AUTO_SYNC_INTERVAL_MS);

    const onVis = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastSyncedAt >= AUTO_SYNC_INTERVAL_MS
      ) {
        triggerSync();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [lastSyncedAt, triggerSync]);

  const { start, end, weekLabel } = useMemo(() => {
    const now = new Date();
    const mon = mondayOf(now);
    const sun = new Date(mon);
    sun.setDate(sun.getDate() + 6);
    const f = (d: Date) =>
      d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      start: ymd(mon),
      end: ymd(sun),
      weekLabel: `${f(mon)} – ${f(sun)}`,
    };
  }, []);

  // Wait for auth/role hydration so cold-load clients never fire staff-only
  // LiveShiftBoard / PayrollTimesheet queries.
  if (!user || isClient || !tenantId) return null;

  const syncLabel = formatSyncAge(lastSyncedAt, nowMs);
  const what = tab === "week" ? "Hours" : "Check-ins";
  /** The card without its rows. The tabs stay, so the other view is still a click away. */
  const frameWith = (missing: React.ReactNode) => (
    <ClockFrame
      tab={tab}
      setTab={setTab}
      weekLabel={weekLabel}
      syncLabel={syncLabel}
      onRefresh={triggerSync}
      summary={null}
      empty={null}
      missing={missing}
    />
  );

  return (
    <>
      {/* The refresh each minute asks again too. */}
      <ErrorBoundary
        resetKey={`${tenantId}|${tab}|${fetchKey}`}
        fallback={frameWith(
          <SectionDidNotLoad what={what} onRetry={triggerSync} onFailed={noteFailed} />,
        )}
      >
        <Suspense
          fallback={
            fresh ? (
              frameWith(
                <p role="status" className="text-sm m-0 text-spark-secondary">
                  Loading {what.toLowerCase()}…
                </p>,
              )
            ) : (
              <TodayCardSkeleton label="hours" />
            )
          }
        >
          {tab === "today" ? (
            <TodayView
              tenantId={tenantId}
              fetchKey={fetchKey}
              fresh={fresh}
              nowMs={nowMs}
              syncLabel={syncLabel}
              onRefresh={triggerSync}
              setTab={setTab}
              weekLabel={weekLabel}
              onOpenBa={(uuid, name) => setSelectedBa({ uuid, name })}
            />
          ) : (
            <WeekView
              tenantId={tenantId}
              start={start}
              end={end}
              fetchKey={fetchKey}
              fresh={fresh}
              syncLabel={syncLabel}
              onRefresh={triggerSync}
              setTab={setTab}
              weekLabel={weekLabel}
              onOpenBa={(uuid, name) => setSelectedBa({ uuid, name })}
            />
          )}
        </Suspense>
      </ErrorBoundary>

      {selectedBa ? (
        <Suspense fallback={null}>
          <BAProfileModal
            ambassadorUuid={selectedBa.uuid}
            fallbackName={selectedBa.name}
            onClose={() => setSelectedBa(null)}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export default ClockSummaryCard;

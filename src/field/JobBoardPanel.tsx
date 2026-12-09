/**
 * Admin job board controls: enable `/jobs/:token` for any brand (with optional
 * tagline & default hourly rate), copy the shareable BA link, manage open
 * shifts / pay rates / visibility per gig, cancel self-booked BAs, and inspect
 * backup waitlist entries for full gigs.
 *
 * Ignite staff only.
 */

import { useCallback, useEffect, useState } from "react";
import SparkConfirm from "@/shared/SparkConfirm";
import { jobBoardUrl } from "@/utils/publicHosts";
import { postGql } from "./fieldMarketingGql";

type JobBoardBooking = {
  id: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  createdAt: string;
};

export type JobBoardWaitlistEntry = {
  id: string;
  gigId: string;
  eventId: number | null;
  venue: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  ambassadorId: string | null;
  joinedAt: string;
};

export type JobBoardGig = {
  id: string;
  venue: string;
  dateLabel: string;
  timeLabel: string;
  market: string;
  typeLabel: string;
  shiftKind: string;
  hourlyRate: number | null;
  estimatedPayout: number | null;
  waitlistCount: number;
  requestCode: string;
  requestUrl: string;
  openShifts: number;
  defaultOpenShifts: number;
  listed: boolean;
  publicNotes: string;
  booked: number;
  spotsLeft: number;
  bookings: JobBoardBooking[];
};

type JobBoardPending = {
  id: string;
  name: string;
  startsOn: string | null;
  market: string;
  requestCode: string;
  requestUrl: string;
  reason: "no_status" | "pending" | "queue" | "no_event" | "other";
  reasonLabel: string;
  actionLabel: string | null;
  openShifts: number;
};

type JobBoard = {
  available: boolean;
  token: string | null;
  url?: string | null;
  gigs: JobBoardGig[];
  pending: JobBoardPending[];
};

const GIG_FIELDS = `
  id venue dateLabel timeLabel market typeLabel shiftKind
  hourlyRate estimatedPayout waitlistCount
  requestCode requestUrl
  openShifts defaultOpenShifts listed publicNotes booked spotsLeft
  bookings { id name phone email note createdAt }
`;

const BOARD_FIELDS = `
  available token url
  gigs { ${GIG_FIELDS} }
  pending { id name startsOn market requestCode requestUrl reason reasonLabel actionLabel openShifts }
`;

const BOARD_QUERY = `
  query JobBoard($tenantId: ID) {
    jobBoard(tenantId: $tenantId) {
      ${BOARD_FIELDS}
    }
  }
`;

const WAITLIST_QUERY = `
  query JobBoardWaitlist($tenantId: ID!, $gigId: ID) {
    jobBoardWaitlist(tenantId: $tenantId, gigId: $gigId) {
      id gigId eventId venue name phone email note ambassadorId joinedAt
    }
  }
`;

const ENABLE_BOARD = `
  mutation EnableJobBoard($input: EnableJobBoardInput!) {
    enableJobBoard(input: $input) {
      success
      message
      board { ${BOARD_FIELDS} }
    }
  }
`;

const POST_PLAN = `
  mutation PostJobBoardPlan($input: PostJobBoardPlanInput!) {
    postJobBoardPlan(input: $input) { success message }
  }
`;

const SET_GIG = `
  mutation SetJobBoardGig($input: SetJobBoardGigInput!) {
    setJobBoardGig(input: $input) { success message gig { ${GIG_FIELDS} } }
  }
`;

const CANCEL_BOOKING = `
  mutation CancelJobBoardBooking($input: CancelJobBoardBookingInput!) {
    cancelJobBoardBooking(input: $input) { success message }
  }
`;

const MUTED = "rgba(var(--spark-ink-rgb),0.45)";
const LIME = "var(--spark-lime, #f2f3ee)";
const ORANGE = "var(--spark-orange, #ef5a2a)";

function startsOnLabel(iso: string | null): string {
  if (!iso) return "Date TBD";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function fmtShiftKind(kind: string | null | undefined): string {
  if (kind === "retail_sampling") return "Retail Sampling";
  if (kind === "plan") return "Field Event";
  return "";
}

function fmtRate(rate: number | null | undefined): string {
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) return "";
  return `$${Number.isInteger(rate) ? rate : rate.toFixed(2)}/hr`;
}

function fmtPayout(payout: number | null | undefined): string {
  if (typeof payout !== "number" || !Number.isFinite(payout) || payout <= 0) return "";
  return `Est. $${Number.isInteger(payout) ? payout : payout.toFixed(2)}`;
}

function fmtJoinedAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function ShiftsInput({
  gig,
  busy,
  onSave,
}: {
  gig: JobBoardGig;
  busy: boolean;
  onSave: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(gig.openShifts));
  useEffect(() => setDraft(String(gig.openShifts)), [gig.openShifts]);
  const commit = () => {
    const value = Number.parseInt(draft, 10);
    if (!Number.isFinite(value) || value < 0) {
      setDraft(String(gig.openShifts));
      return;
    }
    if (value !== gig.openShifts) onSave(Math.min(value, 50));
  };
  return (
    <input
      type="number"
      min={0}
      max={50}
      inputMode="numeric"
      aria-label={`Open shifts for ${gig.venue}`}
      className="input input-bordered input-sm w-16 text-center mono"
      value={draft}
      disabled={busy}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function PublicNotesInput({
  gig,
  busy,
  onSave,
}: {
  gig: JobBoardGig;
  busy: boolean;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(gig.publicNotes);
  useEffect(() => setDraft(gig.publicNotes), [gig.publicNotes]);
  return (
    <label className="block text-xs space-y-1" style={{ color: MUTED }}>
      <span>Public gig notes · BAs see these on the board and in their booking email</span>
      <textarea
        rows={2}
        maxLength={2000}
        aria-label={`Public gig notes for ${gig.venue}`}
        className="textarea textarea-bordered textarea-sm w-full text-sm"
        placeholder="Optional. e.g. Park in lot C, wear black. Plan and request notes stay internal."
        value={draft}
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() !== gig.publicNotes) onSave(draft.trim());
        }}
      />
    </label>
  );
}

export default function JobBoardPanel({ tenantId }: { tenantId: string | null | undefined }) {
  const [board, setBoard] = useState<JobBoard | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyGig, setBusyGig] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [cancelling, setCancelling] = useState<{ gig: JobBoardGig; booking: JobBoardBooking } | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [approving, setApproving] = useState<JobBoardPending | null>(null);
  const [postingPlan, setPostingPlan] = useState<string | null>(null);

  // Enable / settings controls for multi-brand job board
  const [tagline, setTagline] = useState("");
  const [defaultHourlyRate, setDefaultHourlyRate] = useState("");
  const [togglingBoard, setTogglingBoard] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);

  // Backup waitlist entries keyed by gigId
  const [waitlistByGig, setWaitlistByGig] = useState<Record<string, JobBoardWaitlistEntry[]>>({});
  const [loadingWaitlistGig, setLoadingWaitlistGig] = useState<string | null>(null);
  const [expandedWaitlist, setExpandedWaitlist] = useState<Set<string>>(() => new Set());

  const loadWaitlistForBoard = useCallback(
    async (targetTenantId: string) => {
      try {
        const data = await postGql<{ jobBoardWaitlist: JobBoardWaitlistEntry[] }>(
          WAITLIST_QUERY,
          { tenantId: targetTenantId, gigId: null },
        );
        const grouped: Record<string, JobBoardWaitlistEntry[]> = {};
        for (const entry of data.jobBoardWaitlist ?? []) {
          if (!grouped[entry.gigId]) grouped[entry.gigId] = [];
          grouped[entry.gigId].push(entry);
        }
        setWaitlistByGig(grouped);
      } catch {
        // Non-blocking: waitlist count pill still renders from gig.waitlistCount.
      }
    },
    [],
  );

  const load = useCallback(async () => {
    if (!tenantId) {
      setBoard(null);
      setLoaded(false);
      return;
    }
    try {
      const data = await postGql<{ jobBoard: JobBoard }>(BOARD_QUERY, { tenantId });
      setBoard(data.jobBoard);
      setLoaded(true);
      setError("");
      if (data.jobBoard.available && data.jobBoard.gigs.some((g) => g.waitlistCount > 0)) {
        void loadWaitlistForBoard(tenantId);
      } else {
        setWaitlistByGig({});
      }
    } catch (e) {
      setLoaded(true);
      setError(e instanceof Error ? e.message : "Couldn't load the job board.");
    }
  }, [tenantId, loadWaitlistForBoard]);

  useEffect(() => {
    setBoard(null);
    setLoaded(false);
    setNotice("");
    setError("");
    setSettingsOpen(false);
    setWaitlistByGig({});
    setExpandedWaitlist(new Set());
    void load();
  }, [load]);

  const toggleWaitlist = async (gigId: string) => {
    const willOpen = !expandedWaitlist.has(gigId);
    setExpandedWaitlist((prev) => {
      const next = new Set(prev);
      if (next.has(gigId)) next.delete(gigId);
      else next.add(gigId);
      return next;
    });
    if (willOpen && tenantId && !waitlistByGig[gigId]) {
      setLoadingWaitlistGig(gigId);
      try {
        const data = await postGql<{ jobBoardWaitlist: JobBoardWaitlistEntry[] }>(
          WAITLIST_QUERY,
          { tenantId, gigId },
        );
        setWaitlistByGig((prev) => ({
          ...prev,
          [gigId]: data.jobBoardWaitlist ?? [],
        }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't load the backup waitlist.");
      } finally {
        setLoadingWaitlistGig((cur) => (cur === gigId ? null : cur));
      }
    }
  };

  const saveBoardConfig = async (enabled: boolean) => {
    if (!tenantId || togglingBoard) return;
    const rateTrim = defaultHourlyRate.trim();
    let parsedRate: number | null = null;
    if (enabled && rateTrim !== "") {
      const n = Number(rateTrim);
      if (!Number.isFinite(n) || n < 0) {
        setError("Default hourly rate must be a valid non-negative number.");
        return;
      }
      parsedRate = n;
    }
    setTogglingBoard(true);
    setNotice("");
    setError("");
    try {
      const data = await postGql<{
        enableJobBoard: { success: boolean; message: string; board: JobBoard | null };
      }>(ENABLE_BOARD, {
        input: {
          tenantId,
          enabled,
          tagline: enabled ? tagline.trim() || null : null,
          defaultHourlyRate: enabled ? parsedRate : null,
        },
      });
      const res = data.enableJobBoard;
      if (res.board) {
        setBoard(res.board);
      } else {
        await load();
      }
      setNotice(res.message);
      setSettingsOpen(false);
      setConfirmDisable(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update the job board settings.");
    } finally {
      setTogglingBoard(false);
    }
  };

  if (!tenantId || (!loaded && !error)) {
    return null;
  }

  if (!board?.available || !board.token) {
    return (
      <section className="spark-card p-5 space-y-4" aria-labelledby="job-board-enable-title">
        <div>
          <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: MUTED }}>
            JOB BOARD · BA SIGN-UPS
          </p>
          <h2 id="job-board-enable-title" className="spark-title text-lg mt-1">
            Enable public job board for this brand
          </h2>
          <p className="spark-support text-sm mt-1">
            Mint a shareable <span className="mono">/jobs/:token</span> link so BAs can claim upcoming
            field events and retail sampling shifts directly, see hourly pay, and join backup waitlists
            when shifts fill.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_180px] gap-3">
          <label className="block text-xs space-y-1" style={{ color: MUTED }}>
            <span>Board tagline (optional)</span>
            <input
              type="text"
              maxLength={240}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="e.g. Pick up upcoming retail demos and field events with Ignite."
              className="input input-bordered input-sm w-full text-sm"
            />
          </label>
          <label className="block text-xs space-y-1" style={{ color: MUTED }}>
            <span>Default hourly rate ($/hr)</span>
            <input
              type="number"
              min={0}
              step="0.5"
              inputMode="decimal"
              value={defaultHourlyRate}
              onChange={(e) => setDefaultHourlyRate(e.target.value)}
              placeholder="e.g. 28"
              className="input input-bordered input-sm w-full mono text-sm"
            />
          </label>
        </div>

        {error ? (
          <p className="text-sm" role="alert" style={{ color: ORANGE }}>
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="text-sm" style={{ color: LIME }}>
            {notice}
          </p>
        ) : null}

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={togglingBoard}
            onClick={() => void saveBoardConfig(true)}
          >
            {togglingBoard ? "Enabling…" : "Enable Job Board"}
          </button>
        </div>
      </section>
    );
  }

  const link = jobBoardUrl(board.token);

  const replaceGig = (gig: JobBoardGig) =>
    setBoard((prev) =>
      prev ? { ...prev, gigs: prev.gigs.map((g) => (g.id === gig.id ? gig : g)) } : prev,
    );

  const saveGig = async (
    gig: JobBoardGig,
    patch: { openShifts?: number; listed?: boolean; publicNotes?: string },
  ) => {
    setBusyGig(gig.id);
    setNotice("");
    try {
      const data = await postGql<{ setJobBoardGig: { gig: JobBoardGig } }>(SET_GIG, {
        input: { tenantId, gigId: gig.id, ...patch },
      });
      replaceGig(data.setJobBoardGig.gig);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that gig.");
    } finally {
      setBusyGig(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Couldn't copy. Select the link and copy it.");
    }
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    setCancelBusy(true);
    try {
      const data = await postGql<{ cancelJobBoardBooking: { message: string } }>(CANCEL_BOOKING, {
        input: { tenantId, bookingId: cancelling.booking.id },
      });
      setNotice(data.cancelJobBoardBooking.message);
      setCancelling(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't cancel that booking.");
    } finally {
      setCancelBusy(false);
    }
  };

  const postPlan = async (plan: JobBoardPending) => {
    setPostingPlan(plan.id);
    setNotice("");
    try {
      const data = await postGql<{ postJobBoardPlan: { message: string } }>(POST_PLAN, {
        input: { tenantId, planId: plan.id },
      });
      setNotice(data.postJobBoardPlan.message);
      setApproving(null);
      setError("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't put that plan on the board.");
    } finally {
      setPostingPlan(null);
    }
  };

  const onPlanAction = (plan: JobBoardPending) => {
    if (plan.reason === "no_event") void postPlan(plan);
    else setApproving(plan);
  };

  const liveGigs = board.gigs.filter((g) => g.listed && g.openShifts > 0);
  const totalWaitlisted = board.gigs.reduce((sum, g) => sum + (g.waitlistCount || 0), 0);

  return (
    <section className="spark-card p-5 space-y-4" aria-labelledby="job-board-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: MUTED }}>
            JOB BOARD · BA SIGN-UPS
          </p>
          <h2 id="job-board-title" className="spark-title text-lg mt-1">
            {liveGigs.length} gig{liveGigs.length === 1 ? "" : "s"} on the board
            {totalWaitlisted > 0 ? (
              <span
                className="mono text-xs font-semibold ml-2 px-2 py-0.5 rounded-full align-middle"
                style={{
                  background: "rgba(245, 158, 11, 0.14)",
                  color: "var(--spark-gold, #d97706)",
                }}
              >
                {totalWaitlisted} waitlisted
              </span>
            ) : null}
          </h2>
          <p className="spark-support text-sm mt-1">
            Share this link with BAs (append <span className="mono">?ref=CODE</span> for referral
            attribution). They pick gigs, see hourly pay, or join backup waitlists on full shifts.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-xs btn-ghost"
          onClick={() => setSettingsOpen((v) => !v)}
        >
          {settingsOpen ? "Hide settings" : "Board settings"}
        </button>
      </div>

      {settingsOpen ? (
        <div
          className="rounded-xl p-3.5 space-y-3"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.03)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_180px] gap-3">
            <label className="block text-xs space-y-1" style={{ color: MUTED }}>
              <span>Update tagline (optional)</span>
              <input
                type="text"
                maxLength={240}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Custom intro copy on /jobs/:token"
                className="input input-bordered input-sm w-full text-sm"
              />
            </label>
            <label className="block text-xs space-y-1" style={{ color: MUTED }}>
              <span>Default hourly rate ($/hr)</span>
              <input
                type="number"
                min={0}
                step="0.5"
                inputMode="decimal"
                value={defaultHourlyRate}
                onChange={(e) => setDefaultHourlyRate(e.target.value)}
                placeholder="e.g. 28"
                className="input input-bordered input-sm w-full mono text-sm"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              style={{ color: ORANGE }}
              disabled={togglingBoard}
              onClick={() => setConfirmDisable(true)}
            >
              Disable job board
            </button>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              disabled={togglingBoard}
              onClick={() => void saveBoardConfig(true)}
            >
              {togglingBoard ? "Saving…" : "Save board settings"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={link}
          aria-label="Job board link"
          className="input input-bordered input-sm mono flex-1 min-w-[240px]"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <a className="btn btn-sm btn-ghost" href={link} target="_blank" rel="noreferrer">
          Open
        </a>
      </div>

      {error ? (
        <p className="text-sm" role="alert" style={{ color: ORANGE }}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="text-sm" style={{ color: LIME }}>
          {notice}
        </p>
      ) : null}

      {board.gigs.length === 0 ? (
        <p className="spark-support text-sm">
          No upcoming gigs yet. Approved field plans and retail sampling shifts list here once
          scheduled.
        </p>
      ) : (
        <ul className="divide-y" style={{ borderColor: "rgba(var(--spark-ink-rgb),0.08)" }}>
          {board.gigs.map((gig) => {
            const busy = busyGig === gig.id;
            const full = gig.spotsLeft <= 0 && gig.openShifts > 0;
            const kindLabel = fmtShiftKind(gig.shiftKind);
            const rateLabel = fmtRate(gig.hourlyRate);
            const payoutLabel = fmtPayout(gig.estimatedPayout);
            const waitlistEntries = waitlistByGig[gig.id] ?? [];
            const waitlistExpanded = expandedWaitlist.has(gig.id);

            return (
              <li
                key={gig.id}
                className="py-3 space-y-2"
                style={{ borderColor: "rgba(var(--spark-ink-rgb),0.08)" }}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm m-0">
                        {gig.dateLabel} · <span style={{ color: MUTED }}>{gig.timeLabel}</span>
                      </p>
                      {kindLabel ? (
                        <span
                          className="mono text-[10px] px-2 py-0.5 rounded-full"
                          style={{
                            background: "rgba(var(--spark-ink-rgb),0.08)",
                            color: "var(--spark-text-secondary)",
                          }}
                        >
                          {kindLabel}
                        </span>
                      ) : null}
                      {rateLabel || payoutLabel ? (
                        <span
                          className="mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full tab-num"
                          style={{
                            background: "rgba(var(--spark-accent-rgb),0.12)",
                            color: LIME,
                          }}
                        >
                          {[rateLabel, payoutLabel].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm m-0 mt-0.5">{gig.venue}</p>
                    <p className="mono text-[10px] mt-0.5 m-0" style={{ letterSpacing: "0.12em", color: MUTED }}>
                      {[gig.market, gig.typeLabel].filter(Boolean).join(" · ").toUpperCase()}
                      {gig.requestCode ? (
                        <>
                          {" · "}
                          <a href={gig.requestUrl} className="underline">
                            {gig.requestCode}
                          </a>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs" style={{ color: MUTED }}>
                    Open shifts
                    <ShiftsInput gig={gig} busy={busy} onSave={(value) => void saveGig(gig, { openShifts: value })} />
                  </label>
                  <span
                    className="mono text-[11px] px-2 py-1 rounded"
                    style={{
                      background: full ? "rgba(239,90,42,0.14)" : "rgba(var(--spark-accent-rgb),0.12)",
                      color: full ? ORANGE : LIME,
                    }}
                  >
                    {gig.booked} booked · {full ? "FULL" : `${gig.spotsLeft} open`}
                  </span>
                  {gig.waitlistCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => void toggleWaitlist(gig.id)}
                      aria-expanded={waitlistExpanded}
                      className="mono text-[11px] px-2 py-1 rounded cursor-pointer"
                      style={{
                        background: "rgba(245, 158, 11, 0.14)",
                        color: "var(--spark-gold, #d97706)",
                        border: "1px solid rgba(245, 158, 11, 0.35)",
                      }}
                    >
                      {gig.waitlistCount} waitlisted {waitlistExpanded ? "▾" : "▸"}
                    </button>
                  ) : null}
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      className="toggle toggle-sm toggle-success"
                      checked={gig.listed}
                      disabled={busy}
                      onChange={(e) => void saveGig(gig, { listed: e.target.checked })}
                    />
                    Show on job board
                  </label>
                </div>
                <PublicNotesInput
                  gig={gig}
                  busy={busy}
                  onSave={(value) => void saveGig(gig, { publicNotes: value })}
                />
                {gig.bookings.length ? (
                  <ul className="space-y-1 pl-3" style={{ borderLeft: "2px solid rgba(var(--spark-accent-rgb),0.35)" }}>
                    {gig.bookings.map((b) => (
                      <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-semibold">{b.name}</span>
                        <a href={`tel:${b.phone.replace(/\D/g, "")}`} className="mono text-xs" style={{ color: MUTED }}>
                          {b.phone}
                        </a>
                        <a href={`mailto:${b.email}`} className="text-xs" style={{ color: MUTED }}>
                          {b.email}
                        </a>
                        {b.note ? (
                          <span className="text-xs italic" style={{ color: MUTED }}>
                            “{b.note}”
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs ml-auto"
                          style={{ color: ORANGE }}
                          onClick={() => setCancelling({ gig, booking: b })}
                        >
                          Cancel booking
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {gig.waitlistCount > 0 && waitlistExpanded ? (
                  <div
                    className="pl-3 space-y-1.5"
                    style={{ borderLeft: "2px solid rgba(245, 158, 11, 0.45)" }}
                  >
                    <p
                      className="mono text-[10px] font-semibold m-0"
                      style={{ letterSpacing: "0.14em", color: "var(--spark-gold, #d97706)" }}
                    >
                      BACKUP WAITLIST ({waitlistEntries.length || gig.waitlistCount})
                    </p>
                    {loadingWaitlistGig === gig.id ? (
                      <p className="text-xs m-0" style={{ color: MUTED }}>
                        Loading backup waitlist…
                      </p>
                    ) : waitlistEntries.length === 0 ? (
                      <p className="text-xs m-0" style={{ color: MUTED }}>
                        No waitlist entries returned yet.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {waitlistEntries.map((w) => (
                          <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                            <span className="font-semibold">{w.name}</span>
                            <a
                              href={`tel:${w.phone.replace(/\D/g, "")}`}
                              className="mono text-xs"
                              style={{ color: MUTED }}
                            >
                              {w.phone}
                            </a>
                            <a href={`mailto:${w.email}`} className="text-xs" style={{ color: MUTED }}>
                              {w.email}
                            </a>
                            {w.note ? (
                              <span className="text-xs italic" style={{ color: MUTED }}>
                                “{w.note}”
                              </span>
                            ) : null}
                            {w.joinedAt ? (
                              <span className="mono text-[10.5px] ml-auto" style={{ color: MUTED }}>
                                Joined {fmtJoinedAt(w.joinedAt)}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {board.pending.length ? (
        <div className="space-y-2">
          <div>
            <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: MUTED }}>
              NOT ON THE BOARD YET
            </p>
            <p className="spark-support text-xs mt-1">
              A plan lists once its request is approved. Approve it here and it goes up with the plan's BA count as open
              shifts.
            </p>
          </div>
          <ul className="divide-y" style={{ borderColor: "rgba(var(--spark-ink-rgb),0.08)" }}>
            {board.pending.map((p) => (
              <li
                key={p.id}
                className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1"
                style={{ borderColor: "rgba(var(--spark-ink-rgb),0.08)" }}
              >
                <div className="min-w-[220px] flex-1">
                  <p className="text-sm">
                    {startsOnLabel(p.startsOn)} · {p.name}
                  </p>
                  <p className="mono text-[10px] mt-0.5" style={{ letterSpacing: "0.12em", color: MUTED }}>
                    {[p.market, `${p.openShifts} BA${p.openShifts === 1 ? "" : "s"}`].filter(Boolean).join(" · ").toUpperCase()}{" "}
                    ·{" "}
                    <a href={p.requestUrl} className="underline">
                      {p.requestCode}
                    </a>
                  </p>
                </div>
                <span className="text-xs" style={{ color: p.actionLabel ? ORANGE : MUTED }}>
                  {p.reasonLabel}
                </span>
                {p.actionLabel ? (
                  <button
                    type="button"
                    className="btn btn-xs btn-primary"
                    disabled={postingPlan === p.id}
                    onClick={() => onPlanAction(p)}
                  >
                    {postingPlan === p.id ? "Posting…" : p.actionLabel}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {approving ? (
        <SparkConfirm
          kicker="Approve & post"
          title={`Approve ${approving.name}?`}
          body={`This approves ${approving.requestCode} the same way Approvals does: the submitter gets the usual approval email. It then goes on the job board with ${approving.openShifts} open shift${approving.openShifts === 1 ? "" : "s"}.`}
          confirmLabel="Approve & post"
          cancelLabel="Not yet"
          busy={postingPlan === approving.id}
          onConfirm={() => void postPlan(approving)}
          onCancel={() => setApproving(null)}
        />
      ) : null}

      {cancelling ? (
        <SparkConfirm
          tone="danger"
          kicker="Cancel booking"
          title={`Cancel ${cancelling.booking.name}?`}
          body={`They come off ${cancelling.gig.venue} (${cancelling.gig.dateLabel}), the spot reopens on the board, and they get a short cancellation email.`}
          confirmLabel="Cancel booking"
          cancelLabel="Keep"
          busy={cancelBusy}
          onConfirm={() => void confirmCancel()}
          onCancel={() => setCancelling(null)}
        />
      ) : null}

      {confirmDisable ? (
        <SparkConfirm
          tone="danger"
          kicker="Disable job board"
          title="Turn off this brand's public job board?"
          body="Existing bookings stay intact, but the public /jobs/:token link will stop showing shifts until you re-enable it."
          confirmLabel="Disable board"
          cancelLabel="Keep enabled"
          busy={togglingBoard}
          onConfirm={() => void saveBoardConfig(false)}
          onCancel={() => setConfirmDisable(false)}
        />
      ) : null}
    </section>
  );
}

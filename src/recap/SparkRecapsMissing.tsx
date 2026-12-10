import { isWalkupPlaceholderEmail, walkupPhoneFromEmail } from "@/utils/clientSafeBaName";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  fetchQuery,
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { Navigate, useNavigate } from "react-router";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { MissingRecapEventsQuery } from "@/api/queries/MissingRecapEventsQuery";
import type { MissingRecapEventsQuery as MissingRecapEventsQueryType } from "@api/queries/__generated__/MissingRecapEventsQuery.graphql";
import { NudgeAmbassadorForRecapMutation } from "@/api/mutations/NudgeAmbassadorForRecapMutation";
import type { NudgeAmbassadorForRecapMutation as NudgeAmbassadorForRecapMutationType } from "@api/mutations/__generated__/NudgeAmbassadorForRecapMutation.graphql";
import { DismissMissingRecapsMutation } from "@/api/mutations/DismissMissingRecapsMutation";
import type { DismissMissingRecapsMutation as DismissMissingRecapsMutationType } from "@api/mutations/__generated__/DismissMissingRecapsMutation.graphql";
import { RestoreMissingRecapsMutation } from "@/api/mutations/RestoreMissingRecapsMutation";
import type { RestoreMissingRecapsMutation as RestoreMissingRecapsMutationType } from "@api/mutations/__generated__/RestoreMissingRecapsMutation.graphql";
import { AttachWalkupOrphanMutation } from "@/api/mutations/AttachWalkupOrphanMutation";
import type { AttachWalkupOrphanMutation as AttachWalkupOrphanMutationType } from "@api/mutations/__generated__/AttachWalkupOrphanMutation.graphql";
import { AttachSafeWalkupOrphansMutation } from "@/api/mutations/AttachSafeWalkupOrphansMutation";
import type { AttachSafeWalkupOrphansMutation as AttachSafeWalkupOrphansMutationType } from "@api/mutations/__generated__/AttachSafeWalkupOrphansMutation.graphql";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import useSparkRole from "@/hooks/useSparkRole";
import DismissRecapMenu from "./DismissRecapMenu";
import {
  countMissingRecapTiers,
  filterMissingRecapRows,
  formatMissingRecapChaseNote,
  type MissingRecapTierFilter,
} from "./missingRecapsQueueHelpers";

const LazyImportConnecteamButton = lazy(() => import("./ImportConnecteamButton"));
const LazyDismissedRecapsList = lazy(() => import("./DismissedRecapsList"));
import {
  dismissTargetCount,
  dismissTargetsForEvents,
  dismissedMessage,
  type DismissReason,
  type DismissTargets,
} from "./missingRecapDismiss";
import {
  formatLastNudgedAt,
  overdueNudgeTargets,
} from "./nudgeAllOverdue";

/**
 * /recaps/missing — admin drill-down for events that already wrapped
 * but don't have a recap filed yet.
 *
 * Reads from `missingRecapEvents`. Per row:
 *   - Event identity (name / venue / state / overdue chip)
 *   - List of assigned BAs with a "Nudge" button per BA (fires the
 *     push notification)
 *   - "File for them" link → /recap/create?event=<uuid>&ambassador=<uuid>
 *   - Deep-link to the parent request if there is one
 *   - When a filed walk-up uniquely matches the row's Tracker request,
 *     an "Attach walk-up recap" chip 1-clicks the same link as the
 *     nightly link_walkin_recaps_to_requests job (clears the DUE ghost)
 *
 * The drill-down complements the sidebar "N RECAPS DUE" badge from
 * PR #215 — that badge surfaces the count; this page is where the
 * admin actually clears the queue.
 *
 * A row that will never get a recap (no-show, test shift, filed outside
 * Spark…) can be dismissed with a reason — per ambassador, or for every
 * row of the selected events. Dismissed rows leave the list, the badge
 * and the reminders; the "Dismissed" tab lists them and restores them.
 */

type LookbackKey = "7" | "30" | "90";

const fmtDate = (raw: string | null | undefined): string => {
  if (!raw) return "—";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

const overdueChipStyle = (
  hoursOverdue: number | null,
): { background: string; color: string; border: string; label: string } => {
  if (hoursOverdue == null) {
    return {
      background: "rgba(var(--spark-ink-rgb),0.05)",
      color: "var(--spark-text-meta)",
      border: "1px solid rgba(var(--spark-ink-rgb),0.15)",
      label: "Overdue",
    };
  }
  if (hoursOverdue >= 72) {
    return {
      background: "rgba(239,90,42,0.16)",
      color: "var(--spark-orange)",
      border: "1px solid rgba(239,90,42,0.45)",
      label: `Overdue ${Math.floor(hoursOverdue / 24)}d`,
    };
  }
  if (hoursOverdue >= 24) {
    return {
      background: "rgba(255,200,60,0.12)",
      color: "var(--spark-warn-ink, #f5c042)",
      border: "1px solid rgba(255,200,60,0.35)",
      label: `Overdue ${Math.floor(hoursOverdue / 24)}d`,
    };
  }
  return {
    background: "rgba(var(--spark-accent-rgb),0.08)",
    color: "var(--spark-lime)",
    border: "1px solid rgba(var(--spark-accent-rgb),0.25)",
    label: `Overdue ${hoursOverdue}h`,
  };
};

const Inner: React.FC<{
  tenantId: string | null;
  lookbackDays: number;
  /** Ignite staff: show the Dismiss actions. The server enforces it. */
  canDismiss: boolean;
}> = ({ tenantId, lookbackDays, canDismiss }) => {
  const navigate = useNavigate();
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const showUndoable = useAlertStore((s) => s.showUndoable);

  const data = useLazyLoadQuery<MissingRecapEventsQueryType>(
    MissingRecapEventsQuery,
    { tenantId: tenantId ?? null, lookbackDays },
    { fetchPolicy: "store-or-network" },
  );

  const rows = useMemo(
    () => data?.missingRecapEvents ?? [],
    [data],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<MissingRecapTierFilter>("all");
  const [copiedChaseId, setCopiedChaseId] = useState<string | null>(null);

  const tierCounts = useMemo(() => countMissingRecapTiers(rows), [rows]);
  const visibleRows = useMemo(
    () =>
      filterMissingRecapRows(rows, {
        query: searchQuery,
        tier: tierFilter,
      }),
    [rows, searchQuery, tierFilter],
  );
  const hasFilter = Boolean(searchQuery.trim()) || tierFilter !== "all";

  const [commitNudge, isNudging] =
    useMutation<NudgeAmbassadorForRecapMutationType>(
      NudgeAmbassadorForRecapMutation,
    );

  // Tracks the row currently being nudged so a row's button can show
  // "Sending…" without freezing the others.
  const [nudgingId, setNudgingId] = useState<string | null>(null);

  const [commitDismiss] = useMutation<DismissMissingRecapsMutationType>(
    DismissMissingRecapsMutation,
  );
  const [commitRestore] = useMutation<RestoreMissingRecapsMutationType>(
    RestoreMissingRecapsMutation,
  );
  const [commitAttachOne, isAttachingOne] =
    useMutation<AttachWalkupOrphanMutationType>(AttachWalkupOrphanMutation);
  const [commitAttachAll, isAttachingAll] =
    useMutation<AttachSafeWalkupOrphansMutationType>(
      AttachSafeWalkupOrphansMutation,
    );
  // Which Dismiss control is working: an ambassador row, an event, or "bulk".
  const [dismissingKey, setDismissingKey] = useState<string | null>(null);
  const [attachingOrphanUuid, setAttachingOrphanUuid] = useState<string | null>(
    null,
  );

  // Re-pull the list and the sidebar badge after a dismissal or a restore.
  // fetchQuery writes into the store, so the list updates in place without
  // dropping back to the loading card.
  const refresh = () => {
    void fetchQuery<MissingRecapEventsQueryType>(
      environment,
      MissingRecapEventsQuery,
      { tenantId: tenantId ?? null, lookbackDays },
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .catch(() => undefined);
    void refreshSidebarCounts(environment, tenantId);
  };

  const restore = (dismissalUuids: ReadonlyArray<string>) => {
    commitRestore({
      variables: { input: { dismissalUuids: [...dismissalUuids] } },
      onCompleted: (res) => {
        const out = res.restoreMissingRecaps;
        if (out?.success) {
          refresh();
          showAlert("Restored. Back on Missing recaps.", "success");
        } else {
          showAlert(out?.message ?? "Could not undo that.", "warning");
        }
      },
      onError: (err) => showAlert(err.message || "Could not undo that.", "error"),
    });
  };

  const dismiss = (
    targets: DismissTargets,
    reason: DismissReason,
    note: string,
    key: string,
  ) => {
    if (dismissingKey || dismissTargetCount(targets) === 0) return;
    setDismissingKey(key);
    commitDismiss({
      variables: {
        input: {
          ambassadorEventUuids: targets.ambassadorEventUuids,
          eventUuids: targets.eventUuids,
          reason,
          note: note || null,
        },
      },
      onCompleted: (res) => {
        setDismissingKey(null);
        const out = res.dismissMissingRecaps;
        if (!out?.success) {
          showAlert(out?.message ?? "Could not dismiss that.", "warning");
          return;
        }
        if (key === "bulk") setSelectedEvents(new Set());
        refresh();
        const uuids = out.dismissalUuids;
        // Already dismissed on the server; Undo restores it. Nothing is
        // held back, so the toast closing does nothing.
        showUndoable(dismissedMessage(out.dismissedCount), () => undefined, {
          durationMs: 8000,
          onUndo: () => restore(uuids),
        });
      },
      onError: (err) => {
        setDismissingKey(null);
        showAlert(err.message || "Could not dismiss that.", "error");
      },
    });
  };

  // Event-level selection for bulk nudge (nudging an event nudges every
  // assigned BA on it via the same per-BA mutation).
  const [selectedEvents, setSelectedEvents] = useState<Set<string>>(new Set());
  const [isBulkNudging, setIsBulkNudging] = useState(false);
  const toggleEvent = (eventUuid: string) =>
    setSelectedEvents((prev) => {
      const next = new Set(prev);
      if (next.has(eventUuid)) next.delete(eventUuid);
      else next.add(eventUuid);
      return next;
    });
  const selectedRows = useMemo(
    () => rows.filter((r) => selectedEvents.has(r.eventUuid)),
    [rows, selectedEvents],
  );
  const selectedBaCount = useMemo(
    () =>
      selectedRows.reduce((n, r) => n + r.assignedAmbassadors.length, 0),
    [selectedRows],
  );
  const selectedTargets = useMemo(
    () => dismissTargetsForEvents(selectedRows),
    [selectedRows],
  );
  const allSelected =
    visibleRows.length > 0 &&
    visibleRows.every((r) => selectedEvents.has(r.eventUuid));
  const toggleAll = () =>
    setSelectedEvents(
      allSelected ? new Set() : new Set(visibleRows.map((r) => r.eventUuid)),
    );

  type NudgeResult = {
    success: boolean;
    message?: string | null;
    devicesNotified?: number | null;
  };
  const nudgeOne = (ambassadorEventUuid: string): Promise<NudgeResult> =>
    new Promise((resolve) => {
      commitNudge({
        variables: { input: { ambassadorEventUuid } },
        onCompleted: (res) =>
          resolve(
            res.nudgeAmbassadorForRecap ?? { success: false, message: null },
          ),
        onError: (err) => resolve({ success: false, message: err.message }),
      });
    });

  const nudge = (
    ambassadorEventUuid: string,
    venueLabel: string,
    name: string,
  ) => {
    if (isNudging) return;
    setNudgingId(ambassadorEventUuid);
    void nudgeOne(ambassadorEventUuid).then((r) => {
      setNudgingId(null);
      if (r.success) {
        refresh();
        showAlert(
          `${name} nudged for ${venueLabel}${
            r.devicesNotified != null
              ? ` (${r.devicesNotified} device${r.devicesNotified === 1 ? "" : "s"})`
              : ""
          }.`,
          "success",
        );
      } else {
        showAlert(r.message ?? "Nudge failed.", "warning");
      }
    });
  };

  const nudgeSelected = async () => {
    if (isBulkNudging || isNudging || selectedBaCount === 0) return;
    setIsBulkNudging(true);
    let okCount = 0;
    const failures: string[] = [];
    // Sequential — same mutation as the per-row button, one BA at a time.
    for (const row of selectedRows) {
      for (const ba of row.assignedAmbassadors) {
        setNudgingId(ba.ambassadorEventUuid);
        const r = await nudgeOne(ba.ambassadorEventUuid);
        if (r.success) okCount += 1;
        else failures.push(`${ba.name}: ${r.message ?? "nudge failed"}`);
      }
    }
    setNudgingId(null);
    setIsBulkNudging(false);
    setSelectedEvents(new Set());
    refresh();
    if (failures.length === 0) {
      showAlert(
        `Nudged ${okCount} BA${okCount === 1 ? "" : "s"} across ${selectedRows.length} event${selectedRows.length === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (okCount > 0) {
      showAlert(
        `Nudged ${okCount}, failed ${failures.length}: ${failures[0]}`,
        "warning",
      );
    } else {
      showAlert(`Nudge failed: ${failures[0] ?? "unknown error"}`, "error");
    }
  };

  // Tick so a page left open past the 12h cooldown re-includes BAs
  // without waiting for a query refetch. 60s is plenty for the chip
  // labels and bulk count; cooldown is hours-scale.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // One-click weekend clear-out: every BA on shifts overdue ≥24h,
  // skipping anyone nudged in the last 12 hours. Same mutation as
  // the per-row Nudge button.
  const overdueTargets = useMemo(
    () => overdueNudgeTargets(rows, nowMs),
    [rows, nowMs],
  );
  const nudgeAllOverdue = async () => {
    if (isBulkNudging || isNudging || overdueTargets.length === 0) return;
    setIsBulkNudging(true);
    let okCount = 0;
    const failures: string[] = [];
    const eventIds = new Set<string>();
    for (const t of overdueTargets) {
      setNudgingId(t.ambassadorEventUuid);
      const r = await nudgeOne(t.ambassadorEventUuid);
      if (r.success) {
        okCount += 1;
        eventIds.add(t.eventUuid);
      } else {
        failures.push(`${t.name}: ${r.message ?? "nudge failed"}`);
      }
    }
    setNudgingId(null);
    setIsBulkNudging(false);
    refresh();
    if (failures.length === 0) {
      showAlert(
        `Nudged ${okCount} overdue BA${okCount === 1 ? "" : "s"} across ${eventIds.size} event${eventIds.size === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (okCount > 0) {
      showAlert(
        `Nudged ${okCount} overdue, skipped/failed ${failures.length}: ${failures[0]}`,
        "warning",
      );
    } else {
      showAlert(
        `Nudge all overdue failed: ${failures[0] ?? "unknown error"}`,
        "error",
      );
    }
  };

  const safeAttachRows = useMemo(
    () => rows.filter((r) => r.suggestedWalkupAttach != null),
    [rows],
  );

  const attachOne = (
    orphanEventUuid: string,
    requestUuid: string,
    orphanLabel: string,
  ) => {
    if (isAttachingOne || isAttachingAll) return;
    setAttachingOrphanUuid(orphanEventUuid);
    commitAttachOne({
      variables: {
        input: {
          orphanEventUuid,
          requestUuid,
          lookbackDays,
        },
      },
      onCompleted: (res) => {
        setAttachingOrphanUuid(null);
        const out = res.attachWalkupOrphan;
        if (out?.success) {
          refresh();
          showAlert(
            `Attached ${orphanLabel} to the Tracker request — DUE cleared.`,
            "success",
          );
        } else {
          showAlert(out?.message ?? "Could not attach that walk-up.", "warning");
        }
      },
      onError: (err) => {
        setAttachingOrphanUuid(null);
        showAlert(err.message || "Could not attach that walk-up.", "error");
      },
    });
  };

  const attachAllSafe = () => {
    if (isAttachingAll || isAttachingOne || !tenantId || safeAttachRows.length === 0) {
      return;
    }
    commitAttachAll({
      variables: {
        input: {
          tenantId,
          lookbackDays,
        },
      },
      onCompleted: (res) => {
        const out = res.attachSafeWalkupOrphans;
        if (out?.success) {
          refresh();
          showAlert(
            out.message ||
              `Attached ${out.linkedCount ?? 0} walk-up recap${
                (out.linkedCount ?? 0) === 1 ? "" : "s"
              }.`,
            "success",
          );
        } else {
          showAlert(out?.message ?? "Could not attach walk-ups.", "warning");
        }
      },
      onError: (err) =>
        showAlert(err.message || "Could not attach walk-ups.", "error"),
    });
  };

  if (rows.length === 0) {
    return (
      <SparkEmptyState
        done
        illustration="inbox-zero"
        title="All clear"
        body={`No shift in the last ${lookbackDays} day${lookbackDays === 1 ? "" : "s"} is owing a recap.`}
      />
    );
  }

  const copyChaseNote = async (
    ambassadorEventUuid: string,
    baName: string,
    venueLabel: string,
    shiftDateLabel: string,
    hoursOverdue: number | null,
    stateCode: string | null,
  ) => {
    const note = formatMissingRecapChaseNote({
      baName,
      venueLabel,
      shiftDateLabel,
      hoursOverdue,
      stateCode,
    });
    try {
      await navigator.clipboard.writeText(note);
      setCopiedChaseId(ambassadorEventUuid);
      showAlert(`Copied recap reminder for ${baName}.`, "success");
      window.setTimeout(() => {
        setCopiedChaseId((prev) => (prev === ambassadorEventUuid ? null : prev));
      }, 2000);
    } catch {
      showAlert("Couldn't reach the clipboard — copy manually.", "warning");
    }
  };

  // CSV export of the visible rows. Same format as the Master
  // Tracker / Recaps page exports — one row per (event, assigned
  // BA) pair so the spreadsheet can be sorted by BA without losing
  // the event context. Events with no assignments still get one row
  // (empty BA columns) so the count matches the on-screen list.
  const exportCsv = () => {
    if (visibleRows.length === 0) {
      useAlertStore.getState().showAlert("Nothing to export.", "info");
      return;
    }
    const esc = (raw: string | number | null | undefined) => {
      const s = (raw ?? "").toString();
      if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const header = [
      "Event UUID",
      "Event Name",
      "Venue",
      "Address",
      "State",
      "Date",
      "Hours Overdue",
      "BA Name",
      "BA Email",
      "BA Invite Status",
      "Ambassador Event UUID",
      "Request UUID",
    ];
    const lines = [header.join(",")];
    for (const row of visibleRows) {
      const bas = row.assignedAmbassadors.length > 0
        ? row.assignedAmbassadors
        : [
            {
              name: "",
              email: "",
              isApproved: false,
              ambassadorEventUuid: "",
            },
          ];
      for (const ba of bas) {
        lines.push(
          [
            row.eventUuid,
            row.eventName,
            row.venue ?? "",
            row.address ?? "",
            row.stateCode ?? "",
            row.date ?? row.endTime ?? "",
            row.hoursOverdue ?? "",
            ba.name,
            ba.email ?? "",
            ba.name ? (ba.isApproved ? "accepted" : "pending") : "",
            ba.ambassadorEventUuid,
            row.requestUuid ?? "",
          ]
            .map(esc)
            .join(","),
        );
      }
    }
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const today = new Date().toISOString().slice(0, 10);
    a.download = `spark-recaps-missing-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Search + severity tier filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter missing recaps by severity"
        >
          {(
            [
              { id: "all", label: "All", count: tierCounts.all },
              { id: "critical_72h", label: "72h+ Critical", count: tierCounts.critical_72h },
              { id: "overdue_24h", label: "24h+ Overdue", count: tierCounts.overdue_24h },
              { id: "unassigned", label: "Unassigned BA", count: tierCounts.unassigned },
              { id: "walkup_match", label: "Walk-up Match", count: tierCounts.walkup_match },
            ] as ReadonlyArray<{
              id: MissingRecapTierFilter;
              label: string;
              count: number;
            }>
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              aria-pressed={tierFilter === pill.id}
              onClick={() => setTierFilter(pill.id)}
              className={`pill-btn tab-num ${tierFilter === pill.id ? "on" : ""}`}
            >
              {pill.label} ({pill.count})
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            data-testid="missing-recaps-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search venue, state, BA, or phone…"
            aria-label="Search missing recaps"
            className="rounded-xl text-xs"
            style={{
              padding: "0.45rem 0.75rem",
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              minWidth: 215,
              outline: "none",
            }}
          />
          {hasFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setTierFilter("all");
              }}
              className="mono text-[10px] cursor-pointer"
              style={{
                letterSpacing: "0.14em",
                color: "var(--spark-text-meta)",
              }}
            >
              Reset
            </button>
          ) : null}
        </div>
      </div>

      <div
        className="flex items-center justify-between gap-3 flex-wrap text-[10px]"
        style={{ paddingBottom: 2 }}
      >
        <span
          className="mono flex items-center gap-3"
          style={{
            letterSpacing: "0.16em",
            color: "var(--spark-text-meta)",
          }}
        >
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              aria-label="Select all events"
            />
            All
          </label>
          {hasFilter
            ? `Showing ${visibleRows.length} of ${rows.length} event${rows.length === 1 ? "" : "s"} owing a recap`
            : `${rows.length} event${rows.length === 1 ? "" : "s"} owing a recap`}
        </span>
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => void nudgeAllOverdue()}
            disabled={
              isBulkNudging || isNudging || overdueTargets.length === 0
            }
            className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
            title={
              overdueTargets.length === 0
                ? "No shifts overdue 24h+ (or everyone was nudged in the last 12 hours)"
                : `Push 'Don't forget your recap' to ${overdueTargets.length} BA${overdueTargets.length === 1 ? "" : "s"} on shifts overdue 24h+ (skips nudged in last 12h)`
            }
          >
            {isBulkNudging
              ? "Nudging…"
              : `Nudge all overdue${overdueTargets.length > 0 ? ` (${overdueTargets.length})` : ""}`}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="mono"
            style={{
              letterSpacing: "0.14em",
              color: "var(--spark-lime)",
            }}
            title="Download the visible list as CSV — one row per (event, BA) pair"
          >
            Export CSV
          </button>
        </div>
      </div>
      {canDismiss && safeAttachRows.length > 0 && (
        <div
          className="flex items-center gap-3 flex-wrap px-4 py-3 rounded-xl"
          style={{
            background: "rgba(var(--spark-accent-rgb),0.08)",
            border: "1px solid rgba(var(--spark-accent-rgb),0.28)",
          }}
        >
          <span
            className="mono text-[11px] flex-1 min-w-0"
            style={{ letterSpacing: "0.14em", color: "var(--spark-lime)" }}
          >
            {safeAttachRows.length} safe walk-up match
            {safeAttachRows.length === 1 ? "" : "es"} — filed orphan already
            covers the Tracker row
          </span>
          <button
            type="button"
            onClick={attachAllSafe}
            disabled={isAttachingAll || isAttachingOne || !tenantId}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
            title="Link every unique same-day walk-up onto its DUE Tracker request"
          >
            {isAttachingAll ? "Attaching…" : "Attach all safe matches"}
          </button>
        </div>
      )}
      {selectedEvents.size > 0 && (
        <div
          className="flex items-center gap-3 flex-wrap px-4 py-3 rounded-xl"
          style={{
            background: "rgba(var(--spark-accent-rgb),0.08)",
            border: "1px solid rgba(var(--spark-accent-rgb),0.28)",
          }}
        >
          <span
            className="mono text-[11px]"
            style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}
          >
            {selectedEvents.size} selected · {selectedBaCount} ambassador
            {selectedBaCount === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            onClick={() => void nudgeSelected()}
            disabled={isBulkNudging || isNudging || selectedBaCount === 0}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
            style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
            title={
              selectedBaCount === 0
                ? "Selected events have no assigned BA to nudge"
                : "Push 'Don't forget your recap' to every assigned BA on the selected events"
            }
          >
            {isBulkNudging ? "Nudging…" : "Nudge selected"}
          </button>
          {canDismiss && (
            <DismissRecapMenu
              label="Dismiss selected"
              busy={dismissingKey === "bulk"}
              disabled={isBulkNudging || dismissingKey !== null}
              title="No recap is owed for any row of the selected events. Choose a reason."
              onDismiss={(reason, note) =>
                dismiss(selectedTargets, reason, note, "bulk")
              }
            />
          )}
          <button
            type="button"
            onClick={() => setSelectedEvents(new Set())}
            disabled={isBulkNudging}
            className="mono text-[10px] disabled:opacity-50"
            style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}
          >
            Clear
          </button>
        </div>
      )}
      {visibleRows.length === 0 ? (
        <div
          className="spark-card p-8 text-center space-y-2.5"
          style={{ borderRadius: 14 }}
        >
          <p className="text-sm font-medium" style={{ color: "var(--spark-text)" }}>
            No missing-recap shifts match these filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setTierFilter("all");
            }}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Reset filters
          </button>
        </div>
      ) : null}
      {visibleRows.map((row) => {
        const chip = overdueChipStyle(row.hoursOverdue ?? null);
        const venueLabel = row.venue || row.eventName;
        return (
          <div
            key={row.eventUuid}
            className="spark-card p-4"
            style={{ borderRadius: 14 }}
          >
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <input
                type="checkbox"
                checked={selectedEvents.has(row.eventUuid)}
                onChange={() => toggleEvent(row.eventUuid)}
                aria-label={`Select ${venueLabel}`}
                className="mt-1 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span
                    className="chip text-[10px] mono"
                    style={{
                      letterSpacing: "0.14em",
                      background: chip.background,
                      color: chip.color,
                      border: chip.border,
                      padding: "3px 8px",
                      borderRadius: 999,
                    }}
                  >
                    {chip.label}
                  </span>
                  {row.stateCode && (
                    <span
                      className="mono text-[10px]"
                      style={{
                        letterSpacing: "0.14em",
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      {row.stateCode}
                    </span>
                  )}
                </div>
                <p className="font-bold truncate" title={venueLabel}>
                  {venueLabel}
                </p>
                <p
                  className="text-xs mt-0.5 truncate"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {fmtDate(row.date ?? row.endTime ?? null)}
                  {row.address ? ` · ${row.address}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {row.requestUuid && (
                  <button
                    type="button"
                    onClick={() => navigate(`/request/view/${row.requestUuid}`)}
                    className="mono text-[10px]"
                    style={{
                      letterSpacing: "0.14em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    Open request
                  </button>
                )}
              </div>
            </div>

            {canDismiss && row.suggestedWalkupAttach && (
              <div
                className="mt-3 flex items-center gap-3 flex-wrap px-3 py-2 rounded-xl"
                style={{
                  background: "rgba(var(--spark-accent-rgb),0.06)",
                  border: "1px solid rgba(var(--spark-accent-rgb),0.22)",
                }}
              >
                <span
                  className="chip text-[10px] mono"
                  style={{
                    letterSpacing: "0.12em",
                    background: "rgba(var(--spark-accent-rgb),0.12)",
                    color: "var(--spark-text)",
                    border: "1px solid rgba(var(--spark-accent-rgb),0.35)",
                    padding: "3px 8px",
                    borderRadius: 999,
                  }}
                  title="Unique same-day place match — same rules as nightly auto-link"
                >
                  Walk-up match
                </span>
                <p
                  className="text-xs flex-1 min-w-0 truncate"
                  style={{ color: "var(--spark-text-secondary)" }}
                  title={
                    row.suggestedWalkupAttach.orphanAddress
                      ? `${row.suggestedWalkupAttach.orphanEventName} · ${row.suggestedWalkupAttach.orphanAddress}`
                      : row.suggestedWalkupAttach.orphanEventName
                  }
                >
                  Filed on{" "}
                  <span style={{ color: "var(--spark-text)" }}>
                    {row.suggestedWalkupAttach.orphanEventName}
                  </span>
                  {row.suggestedWalkupAttach.orphanAddress
                    ? ` · ${row.suggestedWalkupAttach.orphanAddress}`
                    : ""}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    attachOne(
                      row.suggestedWalkupAttach!.orphanEventUuid,
                      row.suggestedWalkupAttach!.requestUuid,
                      row.suggestedWalkupAttach!.orphanEventName,
                    )
                  }
                  disabled={
                    isAttachingOne ||
                    isAttachingAll ||
                    attachingOrphanUuid ===
                      row.suggestedWalkupAttach.orphanEventUuid
                  }
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 shrink-0"
                  style={{
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }}
                  title="Attach this filed walk-up to the Tracker request and clear RECAP DUE"
                >
                  {attachingOrphanUuid ===
                  row.suggestedWalkupAttach.orphanEventUuid
                    ? "Attaching…"
                    : "Attach walk-up recap"}
                </button>
              </div>
            )}

            {row.assignedAmbassadors.length === 0 ? (
              <div
                className="mt-3 px-3 py-2 rounded-xl text-xs"
                style={{
                  background: "rgba(255,200,60,0.08)",
                  border: "1px solid rgba(255,200,60,0.25)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                No BA assigned — file the recap manually or assign someone to the
                shift first.
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      // Seed the recap picker's search (`q`) with the event
                      // name alongside the uuid. The create page pre-selects
                      // by finding the uuid within the loaded page (~30
                      // events), so for tenants with many events the target
                      // fell outside the page and wasn't auto-selected.
                      // Seeding the name-search guarantees the event is in the
                      // results so the uuid match lands.
                      `/recap/create?event=${row.eventUuid}&q=${encodeURIComponent(row.eventName)}`,
                    )
                  }
                  className="mono text-[10px] ml-3"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--spark-lime)",
                  }}
                >
                  File now
                </button>
                {canDismiss && (
                  <span className="inline-block ml-3 align-middle">
                    <DismissRecapMenu
                      busy={dismissingKey === row.eventUuid}
                      disabled={dismissingKey !== null}
                      title="No recap is owed for this shift. Choose a reason."
                      onDismiss={(reason, note) =>
                        dismiss(
                          { ambassadorEventUuids: [], eventUuids: [row.eventUuid] },
                          reason,
                          note,
                          row.eventUuid,
                        )
                      }
                    />
                  </span>
                )}
              </div>
            ) : (
              <div
                className="mt-3 rounded-xl divide-y"
                style={{
                  background: "rgba(var(--spark-ink-rgb),0.025)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {row.assignedAmbassadors.map((ba) => {
                  const busy = nudgingId === ba.ambassadorEventUuid;
                  return (
                    <div
                      key={ba.ambassadorEventUuid}
                      className="flex items-center gap-x-3 gap-y-2 px-3 py-2 flex-wrap"
                      style={{
                        borderColor: "var(--spark-border)",
                      }}
                    >
                      <div className="flex-1 min-w-0" style={{ minWidth: "9rem" }}>
                        <p className="text-sm truncate">
                          {ba.name}
                          {!ba.isApproved && (
                            <span
                              className="mono text-[10px] ml-2"
                              style={{
                                letterSpacing: "0.14em",
                                color: "rgba(255,200,60,0.85)",
                              }}
                            >
                              · Pending
                            </span>
                          )}
                        </p>
                        {ba.email && (
                          <p
                            className="mono text-[10px] truncate"
                            style={{
                              letterSpacing: "0.14em",
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            {isWalkupPlaceholderEmail(ba.email)
                          ? `Walk-up · ${walkupPhoneFromEmail(ba.email) || "no phone on file"}`
                          : ba.email}
                          </p>
                        )}
                        {ba.lastNudgedAt && (
                          <p
                            className="mono text-[10px] mt-0.5"
                            style={{
                              letterSpacing: "0.14em",
                              color: "var(--spark-text-meta)",
                            }}
                            title={ba.lastNudgedAt}
                          >
                            Last nudged{" "}
                            {formatLastNudgedAt(ba.lastNudgedAt, nowMs)}
                            {ba.lastNudgeChannel
                              ? ` · ${ba.lastNudgeChannel}`
                              : ""}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            nudge(ba.ambassadorEventUuid, venueLabel, ba.name)
                          }
                          disabled={busy || isNudging || isBulkNudging}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                          style={{
                            background: "transparent",
                            color: "var(--spark-text)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title="Push 'Don't forget your recap' to this BA"
                        >
                          {busy ? "Sending…" : "Nudge"}
                        </button>
                        <button
                          type="button"
                          data-testid="missing-recap-copy-chase-btn"
                          onClick={() =>
                            void copyChaseNote(
                              ba.ambassadorEventUuid,
                              ba.name,
                              venueLabel,
                              fmtDate(row.date ?? row.endTime ?? null),
                              row.hoursOverdue ?? null,
                              row.stateCode ?? null,
                            )
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          style={{
                            background: "transparent",
                            color: "var(--spark-text-secondary)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title="Copy a pre-addressed SMS or Slack reminder for this BA"
                        >
                          {copiedChaseId === ba.ambassadorEventUuid
                            ? "Copied note"
                            : "Copy chase note"}
                        </button>
                        {canDismiss && (
                          <DismissRecapMenu
                            busy={dismissingKey === ba.ambassadorEventUuid}
                            disabled={dismissingKey !== null}
                            onDismiss={(reason, note) =>
                              dismiss(
                                {
                                  ambassadorEventUuids: [ba.ambassadorEventUuid],
                                  eventUuids: [],
                                },
                                reason,
                                note,
                                ba.ambassadorEventUuid,
                              )
                            }
                          />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/recap/create?event=${row.eventUuid}&ambassador=${ba.ambassadorUuid}&q=${encodeURIComponent(row.eventName)}`,
                            )
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                          style={{
                            background: "var(--spark-lime)",
                            color: "var(--spark-on-accent)",
                          }}
                          title="Open the recap form pre-scoped to this BA + event"
                        >
                          File for them
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default function SparkRecapsMissing() {
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const [lookback, setLookback] = useState<LookbackKey>("30");
  const lookbackDays = Number(lookback);
  // Dismissing is for Ignite staff. Brand users never reach this page in
  // admin mode, and the server refuses them regardless.
  const { isAdmin } = useSparkRole();
  const [view, setView] = useState<"missing" | "dismissed">("missing");
  const environment = useRelayEnvironment();

  if (!showsMissingRecaps(tenantSlug, tenantMeta?.requestUrlName)) {
    return <Navigate to="/recaps/list" replace />;
  }

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-5 spark-scale">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p
              className="mono text-[10px]"
              style={{
                letterSpacing: "0.18em",
                color: "var(--spark-text-meta)",
              }}
            >
              Recaps · Missing
            </p>
            <h1 className="display text-2xl font-bold">Shifts still owing a recap</h1>
            <p
              className="text-sm mt-1"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Events that already wrapped but don't have a recap on file. Nudge the
              BA via push, or file the recap on their behalf.
              {isAdmin
                ? " Dismiss a row when no recap is owed; it can be restored."
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Suspense fallback={null}>
              <LazyImportConnecteamButton variant="ghost" />
            </Suspense>
            <span
              className="mono text-[10px]"
              style={{
                letterSpacing: "0.16em",
                color: "var(--spark-text-meta)",
              }}
            >
              Lookback
            </span>
            <select
              value={lookback}
              onChange={(e) => setLookback(e.target.value as LookbackKey)}
              className="rounded-xl text-xs"
              style={{
                padding: "0.45rem 0.9rem",
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
                outline: "none",
              }}
            >
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
            </select>
          </div>
        </div>

        {isAdmin && (
          <div className="pill-group" role="tablist" aria-label="Missing recaps">
            <button
              type="button"
              role="tab"
              aria-selected={view === "missing"}
              className={`pill-btn ${view === "missing" ? "on" : ""}`}
              onClick={() => setView("missing")}
            >
              Missing
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "dismissed"}
              className={`pill-btn ${view === "dismissed" ? "on" : ""}`}
              onClick={() => setView("dismissed")}
            >
              Dismissed
            </button>
          </div>
        )}

        {isAdmin && view === "dismissed" ? (
          <Suspense
            fallback={
              <div
                className="spark-card p-8 text-center"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Loading dismissed recaps…
              </div>
            }
          >
            <LazyDismissedRecapsList
              tenantId={tenantId ?? null}
              lookbackDays={lookbackDays}
              onRestored={() => {
                // The Missing tab reads the store: refetch so the restored
                // row is there when the tab is opened, and fix the badge.
                void fetchQuery<MissingRecapEventsQueryType>(
                  environment,
                  MissingRecapEventsQuery,
                  { tenantId: tenantId ?? null, lookbackDays },
                  { fetchPolicy: "network-only" },
                )
                  .toPromise()
                  .catch(() => undefined);
                void refreshSidebarCounts(environment, tenantId);
              }}
            />
          </Suspense>
        ) : (
          <Suspense
            fallback={
              <div
                className="spark-card p-8 text-center"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Loading missing recaps…
              </div>
            }
          >
            <Inner
              tenantId={tenantId ?? null}
              lookbackDays={lookbackDays}
              canDismiss={isAdmin}
            />
          </Suspense>
        )}
      </div>
    </Layout>
  );
}

import { isWalkupPlaceholderEmail, walkupPhoneFromEmail } from "@/utils/clientSafeBaName";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  fetchQuery,
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { Navigate, useNavigate } from "react-router";
import { Check, Copy, Download, Search } from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { RECAPS_HUB_TABS } from "@/shared/sparkHubNav";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { escapeCsvCell } from "@/lib/sparkChart";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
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
  filterMissingRecapRows,
  formatMissingRecapChaseNote,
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
type MissingViewTab = "missing" | "dismissed";
type SlaTierFilter = "all" | "critical_72h" | "overdue_24_72h" | "under_24h";

const LOOKBACK_TABS: readonly LeafTabOption<LookbackKey>[] = [
  { key: "7", label: "7d", title: "Last 7 days" },
  { key: "30", label: "30d", title: "Last 30 days" },
  { key: "90", label: "90d", title: "Last 90 days" },
];

const VIEW_TABS: readonly LeafTabOption<MissingViewTab>[] = [
  { key: "missing", label: "Missing" },
  { key: "dismissed", label: "Dismissed" },
];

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

const effectiveHoursOverdue = (row: {
  hoursOverdue?: number | null;
  date?: string | null;
  endTime?: string | null;
}): number | null => {
  if (row.hoursOverdue != null && Number.isFinite(row.hoursOverdue)) {
    return row.hoursOverdue;
  }
  const raw = row.endTime ?? row.date ?? null;
  if (!raw) return null;
  const ymdMatch = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsedMs = ymdMatch
    ? new Date(
        Number(ymdMatch[1]),
        Number(ymdMatch[2]) - 1,
        Number(ymdMatch[3]),
        23,
        59,
        59,
      ).getTime()
    : Date.parse(String(raw));
  if (!Number.isFinite(parsedMs)) return null;
  const diffMs = Date.now() - parsedMs;
  if (diffMs <= 0) return null;
  return Math.floor(diffMs / 3_600_000);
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
  const [slaTier, setSlaTier] = useState<SlaTierFilter>("all");
  const [walkupOnly, setWalkupOnly] = useState(false);
  const [copiedChaseId, setCopiedChaseId] = useState<string | null>(null);
  const [copiedAllChase, setCopiedAllChase] = useState(false);

  const slaCounts = useMemo(() => {
    let critical_72h = 0;
    let overdue_24_72h = 0;
    let under_24h = 0;
    for (const row of rows) {
      const hrs = effectiveHoursOverdue(row);
      if (hrs == null) continue;
      if (hrs >= 72) critical_72h += 1;
      else if (hrs >= 24) overdue_24_72h += 1;
      else under_24h += 1;
    }
    return {
      all: rows.length,
      critical_72h,
      overdue_24_72h,
      under_24h,
    };
  }, [rows]);

  const slaTabs = useMemo<readonly LeafTabOption<SlaTierFilter>[]>(
    () => [
      { key: "all", label: "All", count: slaCounts.all },
      { key: "critical_72h", label: "72h+", count: slaCounts.critical_72h },
      { key: "overdue_24_72h", label: "24–72h", count: slaCounts.overdue_24_72h },
      { key: "under_24h", label: "<24h", count: slaCounts.under_24h },
    ],
    [slaCounts],
  );

  const visibleRows = useMemo(() => {
    const searched = filterMissingRecapRows(rows, {
      query: searchQuery,
      tier: "all",
    });
    return searched.filter((row) => {
      if (walkupOnly && row.suggestedWalkupAttach == null) return false;
      const hrs = effectiveHoursOverdue(row);
      if (slaTier === "critical_72h") return hrs != null && hrs >= 72;
      if (slaTier === "overdue_24_72h")
        return hrs != null && hrs >= 24 && hrs < 72;
      if (slaTier === "under_24h") return hrs != null && hrs < 24;
      return true;
    });
  }, [rows, searchQuery, slaTier, walkupOnly]);
  const hasFilter =
    Boolean(searchQuery.trim()) || slaTier !== "all" || walkupOnly;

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
            `Attached ${orphanLabel} to the Tracker request. DUE cleared.`,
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
      showAlert("Couldn't reach the clipboard. Copy it manually.", "warning");
    }
  };

  const copyAllChaseList = async () => {
    if (visibleRows.length === 0) {
      showAlert("No visible shifts to copy.", "info");
      return;
    }
    const header = `Missing Recaps Chase List (${visibleRows.length} shift${visibleRows.length === 1 ? "" : "s"} · last ${lookbackDays}d)`;
    const lines: string[] = [header, ""];
    for (const row of visibleRows) {
      const venueLabel = row.venue || row.eventName;
      const shiftDateLabel = fmtDate(row.date ?? row.endTime ?? null);
      if (row.assignedAmbassadors.length === 0) {
        const place = row.stateCode
          ? `${venueLabel} (${row.stateCode})`
          : venueLabel;
        const rowHoursOverdue = effectiveHoursOverdue(row);
        const overdue =
          rowHoursOverdue != null
            ? ` · ${rowHoursOverdue >= 24 ? `${Math.floor(rowHoursOverdue / 24)}d` : `${rowHoursOverdue}h`} overdue`
            : "";
        lines.push(`- [Unassigned BA] ${place} · ${shiftDateLabel}${overdue}`);
      } else {
        const rowHoursOverdue = effectiveHoursOverdue(row);
        for (const ba of row.assignedAmbassadors) {
          const note = formatMissingRecapChaseNote({
            baName: ba.name,
            venueLabel,
            shiftDateLabel,
            hoursOverdue: rowHoursOverdue,
            stateCode: row.stateCode ?? null,
          });
          lines.push(`- ${ba.name}: ${note}`);
        }
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedAllChase(true);
      showAlert(
        `Copied chase list for ${visibleRows.length} shift${visibleRows.length === 1 ? "" : "s"}.`,
        "success",
      );
      window.setTimeout(() => setCopiedAllChase(false), 2000);
    } catch {
      showAlert("Couldn't reach the clipboard. Copy it manually.", "warning");
    }
  };

  // Formula-safe CSV export of the visible missing recap rows.
  const exportCsv = () => {
    if (visibleRows.length === 0) {
      showAlert("Nothing to export.", "info");
      return;
    }
    const header = [
      "Event",
      "Venue",
      "State",
      "Event Date",
      "Hours Overdue",
      "Assigned BAs",
      "Last Nudged",
    ];
    const lines = [header.map(escapeCsvCell).join(",")];
    for (const row of visibleRows) {
      const assignedBas = row.assignedAmbassadors
        .map((ba) => {
          if (ba.email && !isWalkupPlaceholderEmail(ba.email)) {
            return `${ba.name} (${ba.email})`;
          }
          return ba.name;
        })
        .join("; ");
      const latestNudged = row.assignedAmbassadors
        .map((ba) => ba.lastNudgedAt)
        .filter((d): d is string => Boolean(d))
        .sort()
        .slice(-1)[0] ?? "";
      lines.push(
        [
          row.eventName,
          row.venue ?? "",
          row.stateCode ?? "",
          row.date ?? row.endTime ?? "",
          row.hoursOverdue ?? "",
          assignedBas,
          latestNudged,
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`spark-recaps-missing-${today}.csv`, lines.join("\r\n"));
    showAlert(
      `Exported ${visibleRows.length} missing recap${visibleRows.length === 1 ? "" : "s"} to CSV.`,
      "success",
    );
  };

  return (
    <div className="space-y-4">
      {/* 4-cell fused SLA KPI band */}
      <div className="spark-kpi-band">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <button
            type="button"
            onClick={() => {
              setSlaTier("all");
              setWalkupOnly(false);
            }}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Shifts missing
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {rows.length.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Last {lookbackDays} days
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setSlaTier("critical_72h");
              setWalkupOnly(false);
            }}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Critical 72h+
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  slaCounts.critical_72h > 0
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {slaCounts.critical_72h.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Escalate or file on behalf
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setSlaTier("overdue_24_72h");
              setWalkupOnly(false);
            }}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              24–72h overdue
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  slaCounts.overdue_24_72h > 0
                    ? "var(--spark-warn-ink, #f5c042)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {slaCounts.overdue_24_72h.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Ready for push nudge
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (safeAttachRows.length > 0) {
                setWalkupOnly((prev) => !prev);
              }
            }}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Auto-linkable walk-ups
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  safeAttachRows.length > 0
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {safeAttachRows.length.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {walkupOnly ? "Filtered to matches" : "1-click DUE clear"}
            </p>
          </button>
        </div>
      </div>

      {/* SLA tier tabs + search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <LeafTabs
            size="sm"
            ariaLabel="Filter missing recaps by SLA tier"
            options={slaTabs}
            value={slaTier}
            onChange={(next) => {
              setSlaTier(next);
              setWalkupOnly(false);
            }}
          />
          {walkupOnly ? (
            <span className="chip chip-sm chip-lime">Walk-up matches only</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <label className="relative flex items-center">
            <Search
              size={13}
              strokeWidth={1.75}
              className="absolute left-2.5 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              data-testid="missing-recaps-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search venue, state, BA, or phone…"
              aria-label="Search missing recaps"
              className="spark-input rounded-lg pl-8 pr-3 py-1.5 text-xs min-w-[230px]"
            />
          </label>
          {hasFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSlaTier("all");
                setWalkupOnly(false);
              }}
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs"
            >
              Reset
            </button>
          ) : null}
        </div>
      </div>

      <div
        className="flex items-center justify-between gap-3 flex-wrap text-xs"
        style={{ paddingBottom: 2 }}
      >
        <span
          className="flex items-center gap-3 tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <label className="flex items-center gap-1.5 cursor-pointer font-medium">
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
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            data-testid="missing-recaps-copy-all-chase-btn"
            onClick={() => void copyAllChaseList()}
            disabled={visibleRows.length === 0}
            className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-50"
            title="Copy a multi-row overdue follow-up list for all visible shifts"
          >
            {copiedAllChase ? (
              <Check size={13} strokeWidth={1.75} />
            ) : (
              <Copy size={13} strokeWidth={1.75} />
            )}
            <span>{copiedAllChase ? "Copied chase list" : "Copy chase list"}</span>
          </button>
          <button
            type="button"
            data-testid="missing-recaps-export-csv-btn"
            onClick={exportCsv}
            disabled={visibleRows.length === 0}
            className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-50"
            title="Download visible missing recap rows as CSV"
          >
            <Download size={13} strokeWidth={1.75} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void nudgeAllOverdue()}
            disabled={
              isBulkNudging || isNudging || overdueTargets.length === 0
            }
            className="spark-btn-primary !px-3 !py-1.5 !text-xs"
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
            {safeAttachRows.length === 1 ? "" : "es"}: filed orphan already
            covers the Tracker row
          </span>
          <button
            type="button"
            onClick={attachAllSafe}
            disabled={isAttachingAll || isAttachingOne || !tenantId}
            className="spark-btn-primary !px-3 !py-1.5 !text-xs"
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
            className="spark-btn-primary !px-3 !py-1.5 !text-xs"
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
            className="spark-btn-ghost !px-2.5 !py-1 !text-xs disabled:opacity-50"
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
              setSlaTier("all");
              setWalkupOnly(false);
            }}
            className="spark-btn-ghost !px-3.5 !py-1.5 !text-xs font-semibold"
          >
            Reset filters
          </button>
        </div>
      ) : null}
      {visibleRows.map((row) => {
        const chip = overdueChipStyle(effectiveHoursOverdue(row));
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
                    className="chip text-[11px] mono"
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
                      className="mono text-[11px]"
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
                    className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-medium"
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
                  className="chip text-[11px] mono"
                  style={{
                    letterSpacing: "0.12em",
                    background: "rgba(var(--spark-accent-rgb),0.12)",
                    color: "var(--spark-text)",
                    border: "1px solid rgba(var(--spark-accent-rgb),0.35)",
                    padding: "3px 8px",
                    borderRadius: 999,
                  }}
                  title="Unique same-day place match using nightly auto-link rules"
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
                  className="spark-btn-primary !px-3 !py-1.5 !text-xs shrink-0"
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
                No BA assigned. File the recap manually or assign someone to the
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
                  className="mono text-[11px] ml-3"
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
                              className="mono text-[11px] ml-2"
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
                            className="mono text-[11px] truncate"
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
                            className="mono text-[11px] mt-0.5"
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
                          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-50"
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
                              effectiveHoursOverdue(row),
                              row.stateCode ?? null,
                            )
                          }
                          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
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
                          className="spark-btn-primary !px-3 !py-1.5 !text-xs"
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
  const [view, setView] = useState<MissingViewTab>("missing");
  const environment = useRelayEnvironment();

  if (!showsMissingRecaps(tenantSlug, tenantMeta?.requestUrlName)) {
    return <Navigate to="/recaps/list" replace />;
  }

  return (
    <Layout>
      <div className="w-full max-w-[1400px] mx-auto space-y-5 spark-scale">
        <SparkHubTabs tabs={RECAPS_HUB_TABS} ariaLabel="Recaps sections" />
        <SparkPageHeader
          eyebrow="Recaps · Missing"
          title="Shifts still owing a recap"
          support={`Finished events missing a recap.${isAdmin ? " Nudge, file, or dismiss." : " Nudge or file one."}`}
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <Suspense fallback={null}>
                <LazyImportConnecteamButton variant="ghost" />
              </Suspense>
              <LeafTabs
                size="sm"
                ariaLabel="Lookback window"
                options={LOOKBACK_TABS}
                value={lookback}
                onChange={setLookback}
              />
            </div>
          }
        />

        {isAdmin && (
          <LeafTabs
            size="sm"
            ariaLabel="Missing recaps view"
            options={VIEW_TABS}
            value={view}
            onChange={setView}
          />
        )}

        {isAdmin && view === "dismissed" ? (
          <ErrorBoundary key={`dismissed-${tenantId ?? "none"}-${lookbackDays}`}>
            <Suspense fallback={<PanelSkeleton label="Loading dismissed recaps" />}>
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
          </ErrorBoundary>
        ) : (
          <ErrorBoundary key={`missing-${tenantId ?? "none"}-${lookbackDays}`}>
            <Suspense fallback={<PanelSkeleton label="Loading missing recaps" />}>
              <Inner
                tenantId={tenantId ?? null}
                lookbackDays={lookbackDays}
                canDismiss={isAdmin}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </Layout>
  );
}

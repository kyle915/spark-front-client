import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowUpRight, Check, ChevronDown, Copy, Download, PanelRight, RotateCcw, Search, X } from "lucide-react";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { WalkupShiftsQuery } from "@/api/queries/WalkupShiftsQuery";
import type { WalkupShiftsQuery as WalkupShiftsQueryType } from "@api/queries/__generated__/WalkupShiftsQuery.graphql";
import {
  ConfirmWalkupShiftMutation,
  RejectWalkupShiftMutation,
  BulkConfirmWalkupShiftsMutation,
  BulkRejectWalkupShiftsMutation,
} from "@/api/mutations/WalkupMutations";
import type { WalkupMutationsConfirmMutation as ConfirmType } from "@api/mutations/__generated__/WalkupMutationsConfirmMutation.graphql";
import type { WalkupMutationsRejectMutation as RejectType } from "@api/mutations/__generated__/WalkupMutationsRejectMutation.graphql";
import type { WalkupMutationsBulkConfirmMutation as BulkConfirmType } from "@api/mutations/__generated__/WalkupMutationsBulkConfirmMutation.graphql";
import type { WalkupMutationsBulkRejectMutation as BulkRejectType } from "@api/mutations/__generated__/WalkupMutationsBulkRejectMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { isTorchTenant } from "@/field/torch";
import { requestsHubTabsFor } from "@/shared/sparkHubNav";
import SparkFilterBar from "@/shared/SparkFilterBar";
import KeyboardShortcutsSheet, { type ShortcutLegendItem } from "@/shared/KeyboardShortcutsSheet";
import { useOpsQueueKeyboard } from "@/shared/useOpsQueueKeyboard";
import SidebarTabCount from "@/shared/SidebarTabCount";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LeafTabs } from "@/motion/LeafTabs";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import CheckinIssuesCard from "./CheckinIssuesCard";

const StandingCheckinStudio = lazy(() => import("./StandingCheckinStudio"));
const ClockLinks = lazy(() => import("./ClockLinks"));
const WalkupQuickInspectPane = lazy(() => import("./WalkupQuickInspectPane"));
const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
import { programChangeNote } from "./walkupProgramChange";
import { createdStoreLink, storeChangeNote, storeChangeOverrideNote } from "./walkupStoreChange";
import {
  filterWalkupRows,
  walkupRecapHref,
  type DateWindowFilter,
} from "./walkupQueueFilters";

/**
 * Walk-ups queue — tenant-wide review of self-serve clock-ins created from an
 * event code (no prior assignment). Ops confirm (approve → hours count +
 * activate a new BA) or reject (remove the booking). Modeled on the other
 * Workspace review queues (Receipts / Approvals).
 */
type Filter = "pending" | "all";
type WalkupsTab = "codes" | "queue" | "clock";
type Row = WalkupShiftsQueryType["response"]["walkupShifts"][number];
type RowWithAmbassadorUuid = Row & { readonly ambassadorUuid?: string | null };
type RejectPrompt = { kind: "bulk" } | { kind: "one"; row: Row };

const walkupAmbassadorUuid = (r: Row): string | null =>
  (r as RowWithAmbassadorUuid).ambassadorUuid ?? null;

const WALKUPS_SHORTCUTS: ReadonlyArray<ShortcutLegendItem> = [
  ["j / ↓", "Next walk-up (opens Quick Inspect)"],
  ["k / ↑", "Previous walk-up"],
  ["c", "Confirm & advance focused walk-up"],
  ["r", "Reject focused walk-up"],
  ["/", "Focus search"],
  ["esc", "Close Quick Inspect"],
  ["?", "This help"],
];

const isWalkupMissingHours = (r: Pick<Row, "hasRecap" | "clockInAt" | "clockOutAt">): boolean =>
  (r.hasRecap && !r.clockInAt) || Boolean(r.clockInAt && !r.clockOutAt);

const fmt = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const Inner: React.FC<{ filter: Filter; refreshKey: number; bump: () => void }> = ({
  filter,
  refreshKey,
  bump,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantId = useAuthStore((s) => s.tenantId);
  const relayEnv = useRelayEnvironment();
  const data = useLazyLoadQuery<WalkupShiftsQueryType>(
    WalkupShiftsQuery,
    { status: filter === "pending" ? "pending" : null },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );
  const allRows: Row[] = useMemo(
    () => ((data?.walkupShifts ?? []).filter(Boolean) as Row[]),
    [data?.walkupShifts],
  );
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [dateWindow, setDateWindow] = useState<DateWindowFilter>("all");
  const [anomalyFilter, setAnomalyFilter] = useState<
    "" | "far" | "store_changed" | "no_recap" | "missing_hours"
  >("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const brandOptions = useMemo(
    () =>
      Array.from(
        new Set(
          allRows
            .map((r) => (r.brandName ?? "").trim())
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [allRows],
  );

  const baseRows: Row[] = useMemo(
    () =>
      filterWalkupRows(allRows, {
        search,
        brand: brandFilter,
        dateWindow,
      }),
    [allRows, search, brandFilter, dateWindow],
  );

  const needsReviewCount = useMemo(
    () => baseRows.filter((r) => !r.isApproved).length,
    [baseRows],
  );
  const farCount = useMemo(
    () =>
      baseRows.filter(
        (r) => r.distanceFromVenueMi != null && r.distanceFromVenueMi > 0.5,
      ).length,
    [baseRows],
  );
  const storeChangedCount = useMemo(
    () => baseRows.filter((r) => Boolean(storeChangeNote(r))).length,
    [baseRows],
  );
  const missingHoursCount = useMemo(
    () => baseRows.filter((r) => isWalkupMissingHours(r)).length,
    [baseRows],
  );

  const rows: Row[] = useMemo(() => {
    if (!anomalyFilter) return baseRows;
    return baseRows.filter((r) => {
      if (anomalyFilter === "far") {
        return r.distanceFromVenueMi != null && r.distanceFromVenueMi > 0.5;
      }
      if (anomalyFilter === "store_changed") return Boolean(storeChangeNote(r));
      if (anomalyFilter === "missing_hours") return isWalkupMissingHours(r);
      return !r.hasRecap;
    });
  }, [baseRows, anomalyFilter]);
  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(brandFilter) ||
    dateWindow !== "all" ||
    Boolean(anomalyFilter);

  const [commitConfirm, confirming] = useMutation<ConfirmType>(
    ConfirmWalkupShiftMutation,
  );
  const [commitReject, rejecting] = useMutation<RejectType>(
    RejectWalkupShiftMutation,
  );
  const [commitBulkConfirm, bulkConfirming] = useMutation<BulkConfirmType>(
    BulkConfirmWalkupShiftsMutation,
  );
  const [commitBulkReject, bulkRejecting] = useMutation<BulkRejectType>(
    BulkRejectWalkupShiftsMutation,
  );
  const busy = confirming || rejecting || bulkConfirming || bulkRejecting;
  const [rejectPrompt, setRejectPrompt] = useState<RejectPrompt | null>(null);
  const [splitInspect, setSplitInspect] = useState(false);
  const [inspectUuid, setInspectUuid] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(toolsOpen, () => setToolsOpen(false), toolsRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  const inspectedIndex = useMemo(() => {
    if (rows.length === 0) return -1;
    if (!inspectUuid) return 0;
    const idx = rows.findIndex((r) => r.ambassadorEventUuid === inspectUuid);
    return idx >= 0 ? idx : 0;
  }, [rows, inspectUuid]);
  const inspectedRow = inspectedIndex >= 0 ? rows[inspectedIndex] : null;

  const stepInspect = useCallback(
    (delta: number) => {
      if (rows.length === 0) return;
      const cur = inspectedIndex >= 0 ? inspectedIndex : 0;
      const nextIdx = Math.max(0, Math.min(rows.length - 1, cur + delta));
      setInspectUuid(rows[nextIdx].ambassadorEventUuid);
    },
    [rows, inspectedIndex],
  );

  // Bulk triage: select pending walk-ups and confirm/reject them in one go.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const pendingUuids = rows
    .filter((r) => !r.isApproved)
    .map((r) => r.ambassadorEventUuid);
  const verifiedPendingUuids = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            !r.isApproved &&
            r.distanceFromVenueMi != null &&
            r.distanceFromVenueMi < 0.5,
        )
        .map((r) => r.ambassadorEventUuid),
    [rows],
  );
  const toggleSel = (uuid: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  const allSelected =
    pendingUuids.length > 0 && pendingUuids.every((u) => selected.has(u));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(pendingUuids));
  const selectedList = pendingUuids.filter((u) => selected.has(u));
  const someSelected = !allSelected && selectedList.length > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  const runBulk = (kind: "confirm" | "reject") => {
    if (selectedList.length === 0) return;
    if (kind === "reject") {
      setRejectPrompt({ kind: "bulk" });
      return;
    }
    commitBulkConfirm({
      variables: { input: { ambassadorEventUuids: selectedList } },
      onCompleted: (resp) => {
        const r = resp.bulkConfirmWalkupShifts;
        showAlert(r?.message || "Done.", r?.success ? "success" : "error");
        setSelected(new Set());
        if (r?.success) {
          bump();
          void refreshSidebarCounts(relayEnv, tenantId);
        }
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  const runBulkConfirmVerified = () => {
    if (verifiedPendingUuids.length === 0 || busy) return;
    commitBulkConfirm({
      variables: { input: { ambassadorEventUuids: verifiedPendingUuids } },
      onCompleted: (resp) => {
        const r = resp.bulkConfirmWalkupShifts;
        showAlert(
          r?.message ||
            `Confirmed ${verifiedPendingUuids.length} GPS-verified walk-up${verifiedPendingUuids.length === 1 ? "" : "s"}.`,
          r?.success ? "success" : "error",
        );
        setSelected(new Set());
        if (r?.success) {
          bump();
          void refreshSidebarCounts(relayEnv, tenantId);
        }
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  const onConfirm = useCallback(
    (r: Row, advanceToUuid?: string | null) => {
      commitConfirm({
        variables: { input: { ambassadorEventUuid: r.ambassadorEventUuid } },
        onCompleted: (resp) => {
          const ok = resp.confirmWalkupShift?.success;
          showAlert(
            resp.confirmWalkupShift?.message ||
              (ok ? "Confirmed." : "Couldn't confirm."),
            ok ? "success" : "error",
          );
          if (ok) {
            if (advanceToUuid !== undefined) {
              setInspectUuid(advanceToUuid);
            }
            bump();
            void refreshSidebarCounts(relayEnv, tenantId);
          }
        },
        onError: (e) => showAlert(e.message, "error"),
      });
    },
    [commitConfirm, showAlert, bump, relayEnv, tenantId],
  );

  const onConfirmAndNext = useCallback(
    (r: Row) => {
      const idx = rows.findIndex((item) => item.ambassadorEventUuid === r.ambassadorEventUuid);
      const nextRow =
        idx >= 0 && idx + 1 < rows.length
          ? rows[idx + 1]
          : idx > 0
            ? rows[idx - 1]
            : null;
      onConfirm(r, nextRow ? nextRow.ambassadorEventUuid : null);
    },
    [rows, onConfirm],
  );

  const onReject = useCallback((r: Row) => {
    setRejectPrompt({ kind: "one", row: r });
  }, []);

  useOpsQueueKeyboard({
    itemCount: rows.length,
    focusedIndex: splitInspect ? inspectedIndex : -1,
    enabled: !rejectPrompt && !showHelp,
    onFocusIndex: (nextIdx) => {
      const target = rows[nextIdx];
      if (!target) return;
      if (!splitInspect) setSplitInspect(true);
      setInspectUuid(target.ambassadorEventUuid);
    },
    onFocusSearch: () => searchInputRef.current?.focus(),
    onToggleHelp: () => setShowHelp((v) => !v),
    onEscape: () => {
      if (splitInspect) setSplitInspect(false);
    },
    onAction: (key) => {
      if (key === "c" && splitInspect && inspectedRow && !inspectedRow.isApproved && !busy) {
        onConfirmAndNext(inspectedRow);
        return true;
      }
      if (key === "r" && splitInspect && inspectedRow && !busy) {
        onReject(inspectedRow);
        return true;
      }
      return false;
    },
  });

  const confirmReject = () => {
    if (!rejectPrompt || busy) return;
    if (rejectPrompt.kind === "bulk") {
      commitBulkReject({
        variables: { input: { ambassadorEventUuids: selectedList } },
        onCompleted: (resp) => {
          const r = resp.bulkRejectWalkupShifts;
          showAlert(r?.message || "Done.", r?.success ? "success" : "error");
          setSelected(new Set());
          setRejectPrompt(null);
          if (r?.success) {
          bump();
          void refreshSidebarCounts(relayEnv, tenantId);
        }
        },
        onError: (e) => showAlert(e.message, "error"),
      });
      return;
    }
    const row = rejectPrompt.row;
    commitReject({
      variables: { input: { ambassadorEventUuid: row.ambassadorEventUuid } },
      onCompleted: (resp) => {
        const ok = resp.rejectWalkupShift?.success;
        showAlert(
          resp.rejectWalkupShift?.message ||
            (ok ? "Rejected." : "Couldn't reject."),
          ok ? "success" : "error",
        );
        setRejectPrompt(null);
        if (ok) {
          bump();
          void refreshSidebarCounts(relayEnv, tenantId);
        }
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  if (allRows.length === 0) {
    return (
      <p
        className="p-8 text-center text-sm"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {filter === "pending"
          ? "All walk-ups are auto-approved — nothing waiting on review."
          : "No walk-ups yet."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        data-testid="walkups-anomaly-kpi-band"
        className="spark-kpi-band"
        role="group"
        aria-label="Walk-up anomaly summary"
      >
        <div
          className="grid grid-cols-2 md:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          {[
            {
              key: "needs_review",
              label: "Needs review",
              value: needsReviewCount,
              sublabel: `${baseRows.length} total in view`,
              accent:
                needsReviewCount > 0
                  ? "var(--spark-orange)"
                  : "var(--spark-text)",
              active: anomalyFilter === "",
              onClick: () => setAnomalyFilter(""),
            },
            {
              key: "far",
              label: "Far GPS (>0.5 mi)",
              value: farCount,
              sublabel: farCount > 0 ? "click to isolate" : "all on site",
              accent:
                farCount > 0 ? "var(--spark-orange)" : "var(--spark-text)",
              active: anomalyFilter === "far",
              onClick: () =>
                setAnomalyFilter((prev) => (prev === "far" ? "" : "far")),
            },
            {
              key: "store_changed",
              label: "Store changed",
              value: storeChangedCount,
              sublabel:
                storeChangedCount > 0 ? "BA switched venue" : "no venue swaps",
              accent:
                storeChangedCount > 0
                  ? "var(--spark-warn-ink)"
                  : "var(--spark-text)",
              active: anomalyFilter === "store_changed",
              onClick: () =>
                setAnomalyFilter((prev) =>
                  prev === "store_changed" ? "" : "store_changed",
                ),
            },
            {
              key: "missing_hours",
              label: "Missing hours",
              value: missingHoursCount,
              sublabel:
                missingHoursCount > 0
                  ? "no punch or open clock"
                  : "all punches complete",
              accent:
                missingHoursCount > 0
                  ? "var(--spark-warn-ink)"
                  : "var(--spark-text)",
              active: anomalyFilter === "missing_hours",
              onClick: () =>
                setAnomalyFilter((prev) =>
                  prev === "missing_hours" ? "" : "missing_hours",
                ),
            },
          ].map((kpi) => (
            <button
              key={kpi.key}
              type="button"
              aria-pressed={kpi.active}
              onClick={kpi.onClick}
              className="px-4 py-3 text-left cursor-pointer transition relative"
              style={{
                background: kpi.active
                  ? "color-mix(in srgb, var(--spark-lime) 8%, var(--spark-surface))"
                  : "var(--spark-surface)",
                boxShadow: kpi.active ? "inset 0 -2px 0 var(--spark-lime)" : "none",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="label-mini m-0">{kpi.label}</p>
                {kpi.active ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: "var(--spark-lime)" }}
                    aria-hidden="true"
                  />
                ) : null}
              </div>
              <p
                className="text-2xl font-bold tab-num mt-1 m-0"
                style={{ color: kpi.accent }}
              >
                {kpi.value}
              </p>
              <p
                className="text-xs m-0 mt-0.5 truncate"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {kpi.sublabel}
              </p>
            </button>
          ))}
        </div>
      </div>

      <div data-testid="walkups-command-bar">
        <SparkFilterBar
          label="Walk-ups"
          search={
            <div
              className="flex items-center gap-2 rounded-lg px-3 py-1.5 flex-1 min-w-[200px] max-w-[300px]"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <Search size={14} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search BA, email, phone, store, or brand… (/)"
                aria-label="Search walk-ups"
                className="w-full bg-transparent text-xs outline-none"
                style={{ color: "var(--spark-text)" }}
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="cursor-pointer"
                  style={{
                    background: "transparent",
                    border: 0,
                    padding: 0,
                    color: "var(--spark-text-meta)",
                  }}
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          }
          trailing={
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {verifiedPendingUuids.length > 0 ? (
                <button
                  type="button"
                  data-testid="walkups-confirm-verified-gps"
                  disabled={busy}
                  onClick={runBulkConfirmVerified}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition disabled:opacity-50"
                  style={{
                    background: "var(--spark-accent-lime-bg)",
                    color: "var(--spark-accent-lime-ink)",
                    border: "1px solid var(--spark-accent-lime-border)",
                  }}
                  title="Bulk confirm all pending walk-ups checked in less than 0.5 mi from the venue"
                >
                  <Check size={13} strokeWidth={2} aria-hidden="true" />
                  <span className="tab-num">
                    Confirm &lt;0.5 mi ({verifiedPendingUuids.length})
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                data-testid="walkups-split-inspect-toggle"
                onClick={() => {
                  setSplitInspect((prev) => {
                    const next = !prev;
                    if (next && !inspectUuid && rows.length > 0) {
                      setInspectUuid(rows[0].ambassadorEventUuid);
                    }
                    return next;
                  });
                }}
                aria-pressed={splitInspect}
                aria-label="Split inspect pane"
                title="Dock Quick Inspect side-by-side while triaging (j/k navigate, c confirm, r reject, ? help)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
                style={{
                  background: splitInspect
                    ? "var(--spark-selected-bg)"
                    : "transparent",
                  color: splitInspect
                    ? "var(--spark-selected-ink)"
                    : "var(--spark-text-secondary)",
                  border: splitInspect
                    ? "1px solid transparent"
                    : "1px solid var(--spark-border)",
                }}
              >
                <PanelRight size={13} strokeWidth={1.85} aria-hidden="true" />
                <span>Split</span>
              </button>

              <div ref={toolsRef} className="relative">
                <button
                  type="button"
                  data-testid="walkups-tools-trigger"
                  aria-haspopup="menu"
                  aria-expanded={toolsOpen}
                  onClick={() => setToolsOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
                  style={{
                    background: toolsOpen ? "var(--spark-surface-2)" : "transparent",
                    color: "var(--spark-text)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <span>Tools</span>
                  {hasActiveFilters ? (
                    <span
                      className="tab-num text-xs font-semibold px-1.5 rounded-md"
                      style={{
                        background: "var(--spark-surface-2)",
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      {rows.length}/{allRows.length}
                    </span>
                  ) : null}
                  <ChevronDown size={13} strokeWidth={1.85} aria-hidden="true" />
                </button>
                {toolsOpen ? (
                  <div
                    role="menu"
                    aria-label="Walk-ups tools"
                    className="spark-row-overflow-menu absolute right-0 top-full mt-1.5 z-30 min-w-[200px]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setToolsOpen(false);
                        const visibleFarCount = rows.filter(
                          (r) => r.distanceFromVenueMi != null && r.distanceFromVenueMi > 0.5,
                        ).length;
                        const noRecapCount = rows.filter((r) => !r.hasRecap).length;
                        const lines = [
                          `Walk-ups Brief (${rows.length} shifts shown)`,
                          `Auto-approved: ${rows.filter((r) => r.isApproved).length} · Needs review: ${rows.filter((r) => !r.isApproved).length}`,
                          `Anomalies: ${visibleFarCount} > 0.5 mi · ${noRecapCount} without recap`,
                          ...rows.slice(0, 10).map(
                            (r) =>
                              `- ${r.ambassadorName || "BA"} · ${r.brandName} · ${r.eventName} · IN ${fmt(r.clockInAt)}${r.distanceFromVenueMi != null ? ` (${r.distanceFromVenueMi.toFixed(2)} mi)` : ""}`,
                          ),
                        ];
                        try {
                          await navigator.clipboard.writeText(lines.join("\n"));
                          showAlert("Walk-ups brief copied.", "success");
                        } catch {
                          showAlert("Could not copy brief.", "error");
                        }
                      }}
                      className="spark-row-overflow-item"
                    >
                      <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Copy Brief</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={rows.length === 0}
                      onClick={() => {
                        setToolsOpen(false);
                        const csvRows: unknown[][] = [
                          ["Ambassador", "Brand", "Event", "Status", "Check In", "Check Out", "Distance (mi)", "Has Recap", "Store Changed", "Email", "Phone"],
                          ...rows.map((r) => [
                            r.ambassadorName ?? "",
                            r.brandName ?? "",
                            r.eventName ?? "",
                            r.isApproved ? "Auto-approved" : "Needs review",
                            r.clockInAt ?? "",
                            r.clockOutAt ?? "",
                            r.distanceFromVenueMi != null ? r.distanceFromVenueMi.toFixed(2) : "",
                            r.hasRecap ? "Yes" : "No",
                            storeChangeNote(r) ? "Yes" : "No",
                            r.ambassadorEmail ?? "",
                            r.ambassadorPhone ?? "",
                          ]),
                        ];
                        downloadCsvFile(
                          sanitizeCsvFilename("walkups-queue", filter),
                          csvRows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n"),
                        );
                      }}
                      className="spark-row-overflow-item disabled:opacity-50"
                    >
                      <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Export Walk-ups CSV</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsOpen(false);
                        setShowHelp(true);
                      }}
                      className="spark-row-overflow-item"
                    >
                      <span>Keyboard shortcuts (?)</span>
                    </button>
                    {hasActiveFilters ? (
                      <>
                        <div className="spark-row-overflow-divider" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setToolsOpen(false);
                            setSearch("");
                            setBrandFilter("");
                            setDateWindow("all");
                            setAnomalyFilter("");
                          }}
                          className="spark-row-overflow-item"
                        >
                          <RotateCcw size={13} strokeWidth={1.75} aria-hidden="true" />
                          <span className="tab-num">
                            Reset ({rows.length}/{allRows.length})
                          </span>
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          }
        >
          {brandOptions.length > 1 ? (
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              aria-label="Filter walk-ups by brand"
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none cursor-pointer"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <option value="">All brands ({brandOptions.length})</option>
              {brandOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          ) : null}

          <LeafTabs
            size="sm"
            ariaLabel="Filter walk-ups by date"
            value={dateWindow}
            onChange={setDateWindow}
            options={[
              { key: "all", label: "All dates" },
              { key: "today", label: "Today" },
              { key: "7d", label: "7d" },
              { key: "30d", label: "30d" },
            ]}
          />

          <div
            className="inline-flex items-center gap-1 flex-wrap"
            role="group"
            aria-label="Filter walk-up anomalies"
          >
            {(
              [
                ["far", "> 0.5 mi"],
                ["store_changed", "Store changed"],
                ["no_recap", "No recap"],
                ["missing_hours", "Missing hours"],
              ] as const
            ).map(([val, label]) => {
              const active = anomalyFilter === val;
              return (
                <button
                  key={val}
                  type="button"
                  data-testid={val === "missing_hours" ? "walkups-filter-missing-hours" : undefined}
                  aria-pressed={active}
                  onClick={() => setAnomalyFilter(active ? "" : val)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
                  style={{
                    background: active ? "var(--spark-selected-bg)" : "transparent",
                    color: active ? "var(--spark-selected-ink)" : "var(--spark-text-secondary)",
                    border: active ? "1px solid transparent" : "1px solid var(--spark-border)",
                  }}
                >
                  <span>{label}</span>
                  {val === "missing_hours" ? (
                    <span
                      className="tab-num text-xs font-semibold px-1.5 rounded-md"
                      style={{
                        background: active
                          ? "rgba(0,0,0,0.16)"
                          : missingHoursCount > 0
                            ? "var(--spark-warn-bg)"
                            : "rgba(var(--spark-ink-rgb),0.06)",
                        color: active
                          ? "var(--spark-selected-ink)"
                          : missingHoursCount > 0
                            ? "var(--spark-warn-ink)"
                            : "var(--spark-text-meta)",
                      }}
                    >
                      {missingHoursCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </SparkFilterBar>
      </div>

      {rows.length === 0 ? (
        <div
          className="spark-card p-8 text-center text-sm space-y-2"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <p>No walk-ups match those filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setBrandFilter("");
              setDateWindow("all");
              setAnomalyFilter("");
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              background: "transparent",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            Clear filters
          </button>
        </div>
      ) : null}

      {pendingUuids.length > 0 && (
        <div className="spark-card overflow-hidden" style={{ borderRadius: "var(--spark-radius-control)" }}>
          <div className="spark-queue-header px-4 py-2.5" style={{ borderBottom: "none" }}>
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
              aria-label={
                allSelected
                  ? "Deselect all pending walk-ups"
                  : "Select all pending walk-ups"
              }
            />
            <button
              type="button"
              onClick={toggleAll}
              className="text-xs font-semibold"
              style={{
                background: "transparent",
                border: 0,
                padding: 0,
                color: "var(--spark-text)",
                cursor: "pointer",
              }}
            >
              {allSelected ? "Deselect all pending" : "Select all pending"}
            </button>
            <span className="tab-num ml-auto" style={{ color: "var(--spark-text-meta)" }}>
              {selectedList.length > 0
                ? `${selectedList.length} of ${pendingUuids.length} selected`
                : `${pendingUuids.length} pending`}
            </span>
          </div>
        </div>
      )}
      <div
        className={
          splitInspect && inspectedRow
            ? "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start"
            : "flex flex-col gap-3"
        }
      >
      <div className="flex flex-col gap-3 min-w-0">
      {rows.map((r) => {
        const isSelected = !r.isApproved && selected.has(r.ambassadorEventUuid);
        const isInspected =
          splitInspect && inspectedRow?.ambassadorEventUuid === r.ambassadorEventUuid;
        return (
        <div
          key={r.ambassadorEventUuid}
          onClick={(e) => {
            if (!splitInspect) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("button, a, input, select, textarea")) return;
            setInspectUuid(r.ambassadorEventUuid);
          }}
          className={`spark-card p-4 ${splitInspect ? "cursor-pointer" : ""}`}
          style={
            isSelected
              ? {
                  borderColor: "var(--spark-text)",
                  boxShadow: "0 0 0 1.5px var(--spark-text)",
                  background: "var(--spark-selected-bg, rgba(var(--spark-ink-rgb),0.06))",
                }
              : isInspected
                ? {
                    borderColor: "var(--spark-text)",
                  }
                : undefined
          }
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {!r.isApproved ? (
                <input
                  type="checkbox"
                  checked={selected.has(r.ambassadorEventUuid)}
                  onChange={() => toggleSel(r.ambassadorEventUuid)}
                  aria-label={`Select ${r.ambassadorName}'s walk-up`}
                  className="mt-1 w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                  style={{ accentColor: "var(--spark-lime)" }}
                />
              ) : pendingUuids.length > 0 ? (
                <span className="w-4 shrink-0" aria-hidden="true" />
              ) : null}
              <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base font-semibold">
                  {r.ambassadorName || "(unnamed)"}
                </span>
                {r.isNewAccount && (
                  <span
                    className="text-xs font-medium px-2 py-0.5 rounded-md"
                    style={{
                      color: "var(--spark-text-secondary)",
                      background: "rgba(var(--spark-ink-rgb),0.05)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    New BA
                  </span>
                )}
                {r.isApproved ? (
                  <span
                    className="text-xs font-medium px-2 py-0.5 rounded-md"
                    style={{
                      color: "var(--spark-ok-ink)",
                      background: "rgba(var(--spark-accent-rgb),0.1)",
                      border: "1px solid rgba(var(--spark-accent-rgb),0.28)",
                    }}
                  >
                    Auto-approved
                  </span>
                ) : (
                  <span
                    className="text-xs font-medium px-2 py-0.5 rounded-md"
                    style={{
                      color: "var(--spark-flag-ink)",
                      background: "rgba(239,90,42,0.08)",
                      border: "1px solid rgba(239,90,42,0.28)",
                    }}
                  >
                    Needs review
                  </span>
                )}
                {r.hasRecap && !r.clockInAt ? (
                  <span
                    className="text-xs font-medium px-2 py-0.5 rounded-md"
                    style={{
                      color: "var(--spark-warn-ink)",
                      background: "var(--spark-warn-bg)",
                      border: "1px solid var(--spark-warn-border)",
                    }}
                  >
                    Recap · no punch
                  </span>
                ) : r.clockInAt && !r.clockOutAt ? (
                  <span
                    className="text-xs font-medium px-2 py-0.5 rounded-md"
                    style={{
                      color: "var(--spark-warn-ink)",
                      background: "var(--spark-warn-bg)",
                      border: "1px solid var(--spark-warn-border)",
                    }}
                  >
                    Open punch
                  </span>
                ) : null}
              </div>
              <p
                className="text-xs mt-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {r.brandName} ·{" "}
                {r.eventUuid ? (
                  <Link
                    to={`/event/view/${r.eventUuid}`}
                    className="underline underline-offset-2 hover:opacity-80"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {r.eventName}
                  </Link>
                ) : (
                  r.eventName
                )}
              </p>
              {r.ambassadorEmail ? (
                <p
                  className="text-xs tab-num mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {r.ambassadorEmail}
                  {r.ambassadorPhone ? ` · ${r.ambassadorPhone}` : ""}
                </p>
              ) : null}
              <div
                className="flex items-center gap-3 mt-2 flex-wrap text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <span className="tab-num">IN {fmt(r.clockInAt)}</span>
                <span className="tab-num">OUT {fmt(r.clockOutAt)}</span>
                {r.distanceFromVenueMi != null && (
                  <span
                    className="tab-num font-medium"
                    style={{
                      color:
                        r.distanceFromVenueMi > 0.5
                          ? "var(--spark-orange)"
                          : "var(--spark-ok-ink)",
                    }}
                  >
                    {r.distanceFromVenueMi.toFixed(2)} mi from venue
                  </span>
                )}
                {(() => {
                  const recapHref = walkupRecapHref(r);
                  if (recapHref) {
                    return (
                      <Link
                        to={recapHref}
                        className="inline-flex items-center gap-1 underline underline-offset-2 font-semibold hover:opacity-80"
                        style={{ color: "var(--spark-ok-ink)" }}
                      >
                        <Check size={12} strokeWidth={2.2} aria-hidden />
                        <span>Recap filed</span>
                        <ArrowUpRight size={11} strokeWidth={2} aria-hidden />
                      </Link>
                    );
                  }
                  return r.hasRecap ? (
                    <span className="inline-flex items-center gap-1">
                      <Check size={12} strokeWidth={2.2} aria-hidden />
                      <span>Recap filed</span>
                    </span>
                  ) : (
                    <Link
                      to="/recaps/missing"
                      className="inline-flex items-center gap-1 underline underline-offset-2 font-medium hover:opacity-80"
                      style={{ color: "var(--spark-warn-ink)" }}
                      title="Open Missing Recaps"
                    >
                      <span>No recap</span>
                      <ArrowUpRight size={11} strokeWidth={2} aria-hidden />
                    </Link>
                  );
                })()}
              </div>
              {storeChangeNote(r) ? (
                <div className="text-[12px] mt-1.5" style={{ color: "var(--spark-text-meta)" }}>
                  <p>{storeChangeNote(r)}</p>
                  {storeChangeOverrideNote(r) ? (
                    <p style={{ color: "var(--spark-orange)" }}>{storeChangeOverrideNote(r)}</p>
                  ) : null}
                  {createdStoreLink(r) ? (
                    <p>
                      New store created by the BA, not yet reviewed.{" "}
                      <Link
                        to={createdStoreLink(r) as string}
                        style={{ color: "var(--spark-text)", textDecoration: "underline" }}
                      >
                        Review store
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}
              {programChangeNote(r) ? (
                <p
                  className="text-[12px] mt-1.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {programChangeNote(r)}
                </p>
              ) : null}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onReject(r)}
                disabled={busy}
                className="px-3 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Reject
              </button>
              {!r.isApproved && (
                <button
                  type="button"
                  onClick={() => onConfirm(r)}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
                >
                  Confirm
                </button>
              )}
            </div>
          </div>
        </div>
        );
      })}
      </div>
      {splitInspect && inspectedRow ? (
        <Suspense fallback={null}>
          <WalkupQuickInspectPane
            row={{
              ...inspectedRow,
              ambassadorUuid: walkupAmbassadorUuid(inspectedRow),
            }}
            index={inspectedIndex}
            total={rows.length}
            busy={busy}
            onPrev={() => stepInspect(-1)}
            onNext={() => stepInspect(1)}
            onConfirmAndNext={(row) => {
              const match = rows.find(
                (item) => item.ambassadorEventUuid === row.ambassadorEventUuid,
              );
              if (match) onConfirmAndNext(match);
            }}
            onReject={(row) => {
              const match = rows.find(
                (item) => item.ambassadorEventUuid === row.ambassadorEventUuid,
              );
              if (match) onReject(match);
            }}
            onPunchSaved={bump}
            onClose={() => setSplitInspect(false)}
          />
        </Suspense>
      ) : null}
      </div>
      {rejectPrompt ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="Reject"
            title={
              rejectPrompt.kind === "bulk"
                ? `Reject ${selectedList.length} walk-up${selectedList.length === 1 ? "" : "s"}`
                : `Reject ${rejectPrompt.row.ambassadorName}`
            }
            body={
              rejectPrompt.kind === "bulk"
                ? "This removes their check-ins."
                : `This removes the check-in for ${rejectPrompt.row.eventName}.`
            }
            confirmLabel="Reject"
            busy={busy}
            onConfirm={confirmReject}
            onCancel={() => {
              if (!busy) setRejectPrompt(null);
            }}
          />
        </Suspense>
      ) : null}
      {selectedList.length > 0 ? (
        <div
          className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
          role="region"
          aria-label="Bulk actions for selected walk-ups"
        >
          <div className="spark-floating-bulk-pill">
            <span className="spark-floating-bulk-count tab-num">
              {selectedList.length} selected
            </span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              disabled={busy}
              aria-label="Clear selection"
              title="Clear selection"
              className="spark-floating-bulk-clear"
            >
              <X size={13} strokeWidth={2} aria-hidden />
            </button>
            <span className="spark-floating-bulk-divider" aria-hidden="true" />
            <button
              type="button"
              onClick={() => runBulk("reject")}
              disabled={busy}
              className="spark-floating-bulk-danger"
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">Reject {selectedList.length}</span>
            </button>
            <button
              type="button"
              onClick={() => runBulk("confirm")}
              disabled={busy}
              className="spark-floating-bulk-primary"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">Confirm {selectedList.length}</span>
            </button>
          </div>
        </div>
      ) : null}
      <KeyboardShortcutsSheet
        open={showHelp}
        onClose={() => setShowHelp(false)}
        items={WALKUPS_SHORTCUTS}
      />
    </div>
  );
};

export default function SparkWalkups() {
  const { tenantSlug, tenantMeta } = useAuthStore();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = (searchParams.get("tab") ?? "").toLowerCase();
  const initialTab: WalkupsTab =
    rawTab === "queue" || rawTab === "clock" || rawTab === "codes" ? rawTab : "codes";
  const [tab, setTabState] = useState<WalkupsTab>(initialTab);
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    const paramTab = (searchParams.get("tab") ?? "").toLowerCase();
    if (paramTab === "queue" || paramTab === "clock" || paramTab === "codes") {
      setTabState(paramTab);
    }
  }, [searchParams]);

  const setTab = (next: WalkupsTab) => {
    setTabState(next);
    const updated = new URLSearchParams(searchParams);
    if (next === "codes") updated.delete("tab");
    else updated.set("tab", next);
    setSearchParams(updated, { replace: true });
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto">
      <div className="mb-4">
        <SparkHubTabs
          tabs={requestsHubTabsFor(torch)}
          ariaLabel="Requests sections"
        />
      </div>
      <SparkPageHeader
        className="mb-4"
        title="Walk-ups"
        support={
          tab === "codes"
            ? "One link for each brand. Ambassadors use it to check in, and it never changes."
            : tab === "queue"
              ? "Walk-ups are approved right away, so their hours count. Reject one that is a mistake."
              : "Check-in pages for crews. Each punch is saved with its location to Google Sheets."
        }
      />

      {/* LeafTabs renders role="tablist" with Standing codes first (AGENTS.md) */}
      <div className="mb-5">
        <LeafTabs<WalkupsTab>
          ariaLabel="Walk-ups sections"
          value={tab}
          onChange={setTab}
          options={[
            { key: "codes", label: "Standing codes" },
            {
              key: "queue",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <span>Walk-ups</span>
                  <SidebarTabCount pick="pendingWalkups" />
                </span>
              ),
            },
            { key: "clock", label: "Clock links" },
          ]}
        />
      </div>

      {tab === "codes" ? (
        <ErrorBoundary key="walkups-codes">
          <Suspense fallback={<PanelSkeleton label="Loading standing codes" />}>
            <StandingCheckinStudio />
            <CheckinIssuesCard />
            <div
              className="spark-card p-4 mt-4 flex flex-wrap items-center justify-between gap-3"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <div>
                <p className="text-sm font-semibold">
                  BA Product Notes, Shopper FAQs &amp; Training Hub
                </p>
                <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                  Brand knowledge sources, BA Q&amp;A gaps, training media, and readiness quizzes now live together in Brand Kit.
                </p>
              </div>
              <Link
                to="/brand-kit?tab=qa"
                className="rounded-xl px-3.5 py-2 text-xs font-semibold no-underline"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                Open Brand Kit Q&amp;A →
              </Link>
            </div>
          </Suspense>
        </ErrorBoundary>
      ) : tab === "clock" ? (
        <ErrorBoundary key="walkups-clock">
          <Suspense fallback={<PanelSkeleton label="Loading clock links" />}>
            <ClockLinks />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <>
          <div className="mb-5">
            <LeafTabs
              size="sm"
              ariaLabel="Filter walk-ups by approval status"
              value={filter}
              onChange={setFilter}
              options={[
                { key: "pending", label: "Needs review" },
                { key: "all", label: "All" },
              ]}
            />
          </div>

          <ErrorBoundary key={`walkups-queue-${filter}-${refreshKey}`}>
            <Suspense fallback={<PanelSkeleton label="Loading walk-ups" />}>
              <Inner filter={filter} refreshKey={refreshKey} bump={bump} />
            </Suspense>
          </ErrorBoundary>
        </>
      )}
    </div>
  );
}

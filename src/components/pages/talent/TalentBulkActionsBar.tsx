import React, { useEffect, useRef, useState } from "react";
import { fetchQuery } from "relay-runtime";
import { useMutation, useRelayEnvironment } from "react-relay/hooks";
import { Bell, Download, Users, X } from "lucide-react";
import { TalentPoolsQuery } from "@/api/queries/TalentPoolsAndNotesQueries";
import type { TalentPoolsAndNotesQueriesPoolsQuery as PoolsQueryType } from "@api/queries/__generated__/TalentPoolsAndNotesQueriesPoolsQuery.graphql";
import { AddAmbassadorsToGroupMutation } from "@/api/mutations/TalentPoolsAndNotesMutations";
import type { TalentPoolsAndNotesMutationsAddMembersMutation as AddMembersType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsAddMembersMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  sendBulkReadinessNudge,
  type AmbassadorReadiness,
  type BulkReadinessNudgeResult,
} from "./talentReadinessClient";
import {
  exportTalentCsv,
  formatReadinessNudgeToast,
  type TalentDirectoryRow,
} from "./talentDirectoryUtils";

export interface TalentPoolOption {
  id: string;
  name: string;
  memberCount: number;
}

export interface TalentBulkActionsBarProps {
  selectedIds: ReadonlySet<string>;
  selectedRows: readonly TalentDirectoryRow[];
  readinessById: ReadonlyMap<string, AmbassadorReadiness>;
  onClearSelection: () => void;
  onOpenPoolsTab?: () => void;
  /** Optional overrides primarily used by unit tests. */
  initialPoolPopoverOpen?: boolean;
  poolsOverride?: readonly TalentPoolOption[];
  onAddToPoolOverride?: (
    groupId: string,
    poolName: string,
    ambassadorIds: string[],
  ) => Promise<void> | void;
  onSendNudgeOverride?: (
    ambassadorIds: string[],
    tenantId: string | null,
  ) => Promise<BulkReadinessNudgeResult>;
  onExportCsvOverride?: (
    rows: readonly TalentDirectoryRow[],
    readinessById: ReadonlyMap<string, AmbassadorReadiness>,
  ) => void;
}

/**
 * Floating bulk action bar docked above the bottom edge (respecting
 * `SparkMobileDock` clearance on mobile via `.spark-floating-bulk-bar`).
 *
 * Actions:
 *  - Add to Talent Pool (inline popover -> `AddAmbassadorsToGroupMutation`)
 *  - Send Readiness Nudge (`sendBulkReadinessNudge` -> toast with sent/skipped)
 *  - Export CSV (pure client-side RFC-4180 download)
 */
export const TalentBulkActionsBar: React.FC<TalentBulkActionsBarProps> = ({
  selectedIds,
  selectedRows,
  readinessById,
  onClearSelection,
  onOpenPoolsTab,
  initialPoolPopoverOpen = false,
  poolsOverride,
  onAddToPoolOverride,
  onSendNudgeOverride,
  onExportCsvOverride,
}) => {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const environment = useRelayEnvironment();

  const [poolPopoverOpen, setPoolPopoverOpen] = useState(initialPoolPopoverOpen);
  const [pools, setPools] = useState<TalentPoolOption[]>(() =>
    poolsOverride ? [...poolsOverride] : [],
  );
  const [loadingPools, setLoadingPools] = useState(false);
  const [poolsError, setPoolsError] = useState<string | null>(null);
  const [addingPoolId, setAddingPoolId] = useState<string | null>(null);
  const [nudging, setNudging] = useState(false);

  const popoverContainerRef = useRef<HTMLDivElement | null>(null);

  const [commitAddMembers, relayAdding] = useMutation<AddMembersType>(
    AddAmbassadorsToGroupMutation,
  );

  // Close the pool picker on Escape or outside click.
  useEffect(() => {
    if (!poolPopoverOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPoolPopoverOpen(false);
    };
    const handlePointerDown = (e: MouseEvent) => {
      const root = popoverContainerRef.current;
      if (root && !root.contains(e.target as Node)) {
        setPoolPopoverOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [poolPopoverOpen]);

  if (selectedIds.size === 0) return null;

  const selectedIdList = Array.from(selectedIds);
  const displayedPools = poolsOverride ?? pools;
  const busyAdding = relayAdding || addingPoolId !== null;

  const togglePoolPopover = () => {
    const nextOpen = !poolPopoverOpen;
    setPoolPopoverOpen(nextOpen);
    if (!nextOpen || poolsOverride) return;

    setLoadingPools(true);
    setPoolsError(null);
    void fetchQuery<PoolsQueryType>(
      environment,
      TalentPoolsQuery,
      { tenantId: tenantId || null, search: null },
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .then((res) => {
        const list: TalentPoolOption[] = (res?.ambassadorGroups?.edges ?? [])
          .map((e) => e?.node)
          .filter((n): n is NonNullable<typeof n> => Boolean(n))
          .map((n) => ({
            id: n.id,
            name: n.name,
            memberCount: n.members.length,
          }));
        setPools(list);
      })
      .catch(() => {
        setPoolsError("Could not load talent pools.");
      })
      .finally(() => {
        setLoadingPools(false);
      });
  };

  const handleSelectPool = (pool: TalentPoolOption) => {
    if (busyAdding || selectedIdList.length === 0) return;

    if (onAddToPoolOverride) {
      setAddingPoolId(pool.id);
      Promise.resolve(
        onAddToPoolOverride(pool.id, pool.name, selectedIdList),
      ).finally(() => {
        setAddingPoolId(null);
        setPoolPopoverOpen(false);
      });
      return;
    }

    setAddingPoolId(pool.id);
    commitAddMembers({
      variables: {
        input: {
          tenantId: tenantId || null,
          groupId: pool.id,
          ambassadorIds: selectedIdList,
        },
      },
      onCompleted: (res) => {
        setAddingPoolId(null);
        const out = res.addAmbassadorsToGroup;
        if (!out?.success) {
          showAlert(
            out?.message || `Could not add ambassadors to "${pool.name}".`,
            "error",
          );
          return;
        }
        setPoolPopoverOpen(false);
        const count = selectedIdList.length;
        showAlert(
          out.message ||
            `Added ${count} ambassador${count === 1 ? "" : "s"} to "${pool.name}".`,
          "success",
        );
      },
      onError: (err) => {
        setAddingPoolId(null);
        showAlert(
          err.message || `Could not add ambassadors to "${pool.name}".`,
          "error",
        );
      },
    });
  };

  const handleSendNudge = async () => {
    if (nudging || selectedIdList.length === 0) return;
    setNudging(true);
    try {
      const result = onSendNudgeOverride
        ? await onSendNudgeOverride(selectedIdList, tenantId || null)
        : await sendBulkReadinessNudge(selectedIdList, tenantId || null);

      const knownReadyCount = selectedIdList.reduce(
        (acc, id) =>
          acc + (readinessById.get(id)?.isComplianceReady === true ? 1 : 0),
        0,
      );
      const toast = formatReadinessNudgeToast(result, knownReadyCount);
      showAlert(toast.message, toast.tone, 4500);
    } finally {
      setNudging(false);
    }
  };

  const handleExportCsv = () => {
    if (selectedRows.length === 0) return;
    if (onExportCsvOverride) {
      onExportCsvOverride(selectedRows, readinessById);
    } else {
      exportTalentCsv(selectedRows, readinessById);
    }
    showAlert(
      `Exported ${selectedRows.length} ambassador${selectedRows.length === 1 ? "" : "s"} to CSV.`,
      "success",
    );
  };

  return (
    <div
      className="spark-floating-bulk-bar"
      role="region"
      aria-label="Bulk actions for selected ambassadors"
    >
      <div
        ref={popoverContainerRef}
        className="spark-floating-bulk-pill relative"
      >
        <span className="spark-floating-bulk-count tab-num">
          {selectedIds.size} selected
        </span>

        <button
          type="button"
          onClick={onClearSelection}
          disabled={nudging || busyAdding}
          className="spark-floating-bulk-secondary !py-1 !px-2.5 !text-xs"
          aria-label="Clear selection"
        >
          <X size={12} strokeWidth={2} aria-hidden />
          <span>Clear</span>
        </button>

        <span className="spark-floating-bulk-divider" aria-hidden="true" />

        {/* Add to Talent Pool */}
        <button
          type="button"
          onClick={togglePoolPopover}
          disabled={busyAdding}
          aria-expanded={poolPopoverOpen}
          aria-haspopup="menu"
          className="spark-floating-bulk-secondary"
        >
          <Users size={13} strokeWidth={1.85} aria-hidden />
          <span>{busyAdding ? "Adding…" : "Add to Talent Pool"}</span>
        </button>

        {/* Send Readiness Nudge */}
        <button
          type="button"
          onClick={() => void handleSendNudge()}
          disabled={nudging}
          title={
            selectedIds.size > 100
              ? "Up to 100 ambassadors are nudged per request; already-ready BAs are skipped automatically"
              : "Email & SMS compliance readiness reminder to selected ambassadors who are missing items"
          }
          className="spark-floating-bulk-primary"
        >
          <Bell size={13} strokeWidth={2} aria-hidden />
          <span>{nudging ? "Sending…" : "Send Readiness Nudge"}</span>
        </button>

        {/* Export CSV */}
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={selectedRows.length === 0}
          className="spark-floating-bulk-secondary"
          title="Download selected ambassadors as an RFC-4180 CSV file"
        >
          <Download size={13} strokeWidth={1.85} aria-hidden />
          <span>Export CSV</span>
        </button>

        {/* Inline Talent Pool Picker Popover (anchored & centered above the pill so it never overflows mobile) */}
        {poolPopoverOpen ? (
          <div
            role="menu"
            aria-label="Choose a talent pool"
            className="spark-floating-bulk-popover"
            style={{
              left: "50%",
              right: "auto",
              transform: "translateX(-50%)",
            }}
          >
            <div
              className="flex items-center justify-between gap-2 pb-2 mb-1.5"
              style={{ borderBottom: "1px solid var(--spark-hairline)" }}
            >
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Add {selectedIds.size} to pool
              </span>
              <button
                type="button"
                onClick={() => setPoolPopoverOpen(false)}
                aria-label="Close talent pool picker"
                className="p-0.5 rounded cursor-pointer"
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--spark-text-meta)",
                }}
              >
                <X size={13} aria-hidden />
              </button>
            </div>

            {loadingPools ? (
              <p
                className="text-xs py-2 px-1 m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Loading talent pools…
              </p>
            ) : poolsError ? (
              <p
                className="text-xs py-2 px-1 m-0"
                style={{ color: "var(--spark-danger)" }}
              >
                {poolsError}
              </p>
            ) : displayedPools.length === 0 ? (
              <div className="py-1.5 px-1 space-y-2">
                <p
                  className="text-xs m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No talent pools in this workspace yet.
                </p>
                {onOpenPoolsTab ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPoolPopoverOpen(false);
                      onOpenPoolsTab();
                    }}
                    className="text-xs font-semibold underline cursor-pointer"
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      color: "var(--spark-text)",
                    }}
                  >
                    Create one in Talent Pools →
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1">
                {displayedPools.map((pool) => {
                  const isThisAdding = addingPoolId === pool.id;
                  return (
                    <button
                      key={pool.id}
                      type="button"
                      role="menuitem"
                      disabled={busyAdding}
                      onClick={() => handleSelectPool(pool)}
                      className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition cursor-pointer disabled:opacity-50 hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--spark-text)",
                      }}
                    >
                      <span className="font-medium truncate">{pool.name}</span>
                      <span
                        className="tab-num text-[11px] shrink-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {isThisAdding
                          ? "Adding…"
                          : `${pool.memberCount} BA${pool.memberCount === 1 ? "" : "s"}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default TalentBulkActionsBar;

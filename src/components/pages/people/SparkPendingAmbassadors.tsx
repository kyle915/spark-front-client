import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { commitMutation } from "relay-runtime";
import { Link, useNavigate } from "react-router";
import { Check, Search, X } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkConfirm from "@/shared/SparkConfirm";
import { useAlertStore } from "@/store/alertStore";
import { PendingAmbassadorsQuery } from "@/api/queries/PendingAmbassadorsQuery";
import type { PendingAmbassadorsQuery as PendingAmbassadorsQueryType } from "@api/queries/__generated__/PendingAmbassadorsQuery.graphql";
import { ApproveAmbassadorMutation } from "@/api/mutations/ApproveAmbassadorMutation";
import type { ApproveAmbassadorMutation as ApproveAmbassadorMutationType } from "@api/mutations/__generated__/ApproveAmbassadorMutation.graphql";
import { DisableAmbassadorMutation } from "@/api/mutations/DisableAmbassadorMutation";
import type { DisableAmbassadorMutation as DisableAmbassadorMutationType } from "@api/mutations/__generated__/DisableAmbassadorMutation.graphql";
import { runBoundedConcurrentApprovals } from "@/components/pages/approvals/clientApprovalTriage";
import {
  filterPendingAmbassadorRows,
  type DateWindowFilter,
} from "@/components/pages/walkups/walkupQueueFilters";

/**
 * Spark v2 — Pending Ambassadors queue.
 *
 * Lists every Ambassador profile with is_active=False whose user
 * is still active — i.e. signed up (Apple / Google / email) but
 * not yet approved by an admin. Supports search, signup date window,
 * load-more pagination, and bounded-concurrency bulk approve/disable.
 */

const initialsOf = (first: string | null, last: string | null, email: string) => {
  const name = [first, last].filter(Boolean).join(" ");
  if (name) {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }
  return (email[0] ?? "?").toUpperCase();
};

const fmtDate = (raw: string | null | undefined) => {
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

const Inner: React.FC = () => {
  const navigate = useNavigate();
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pageSize, setPageSize] = useState(100);
  const data = useLazyLoadQuery<PendingAmbassadorsQueryType>(
    PendingAmbassadorsQuery,
    { first: pageSize },
    {
      fetchPolicy: refreshKey === 0 ? "store-and-network" : "network-only",
      fetchKey: `${refreshKey}:${pageSize}`,
    },
  );

  const [commitApprove, isApproving] =
    useMutation<ApproveAmbassadorMutationType>(ApproveAmbassadorMutation);
  const [commitDisable, isDisabling] =
    useMutation<DisableAmbassadorMutationType>(DisableAmbassadorMutation);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [dateWindow, setDateWindow] = useState<DateWindowFilter>("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const allRows = useMemo(
    () =>
      (data?.pendingAmbassadors?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data?.pendingAmbassadors?.edges],
  );
  const totalCount = data?.pendingAmbassadors?.totalCount ?? allRows.length;
  const hasNextPage = Boolean(data?.pendingAmbassadors?.pageInfo?.hasNextPage);

  const rows = useMemo(
    () => filterPendingAmbassadorRows(allRows, { search, dateWindow }),
    [allRows, search, dateWindow],
  );
  const hasActiveFilters = Boolean(search.trim()) || dateWindow !== "all";

  const visibleIds = useMemo(() => rows.map((r) => String(r.id)), [rows]);
  const selectedVisibleIds = useMemo(
    () => visibleIds.filter((id) => selectedIds.has(id)),
    [visibleIds, selectedIds],
  );
  const allVisibleSelected =
    visibleIds.length > 0 && selectedVisibleIds.length === visibleIds.length;
  const someVisibleSelected =
    !allVisibleSelected && selectedVisibleIds.length > 0;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const refresh = () => {
    setSelectedIds(new Set());
    setRefreshKey((k) => k + 1);
  };

  const approve = (ambassadorId: string) => {
    if (isApproving || isDisabling || bulkBusy) return;
    setPendingId(ambassadorId);
    commitApprove({
      variables: { input: { ambassadorId } },
      onCompleted: (resp) => {
        setPendingId(null);
        const r = resp.approveAmbassador;
        if (r?.success) {
          showAlert(r.message || "Ambassador approved.", "success");
          refresh();
        } else {
          showAlert(
            r?.message || "Could not approve ambassador.",
            "error",
          );
        }
      },
      onError: (err) => {
        setPendingId(null);
        showAlert(err.message, "error");
      },
    });
  };

  const [confirmDisableId, setConfirmDisableId] = useState<string | null>(null);
  const [confirmBulkDisable, setConfirmBulkDisable] = useState(false);

  const disable = (ambassadorId: string) => {
    if (isApproving || isDisabling || bulkBusy) return;
    setConfirmDisableId(ambassadorId);
  };

  const executeDisable = () => {
    if (!confirmDisableId) return;
    const ambassadorId = confirmDisableId;
    setConfirmDisableId(null);
    setPendingId(ambassadorId);
    commitDisable({
      variables: { input: { ambassadorId } },
      onCompleted: (resp) => {
        setPendingId(null);
        const r = resp.disableAmbassador;
        if (r?.success) {
          showAlert(r.message || "Ambassador disabled.", "success");
          refresh();
        } else {
          showAlert(
            r?.message || "Could not disable ambassador.",
            "error",
          );
        }
      },
      onError: (err) => {
        setPendingId(null);
        showAlert(err.message, "error");
      },
    });
  };

  const runBulkApprove = async () => {
    const targets = [...selectedVisibleIds];
    if (targets.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    const { succeeded, failed } = await runBoundedConcurrentApprovals(
      targets,
      (ambassadorId) =>
        new Promise<boolean>((resolve) => {
          commitMutation<ApproveAmbassadorMutationType>(environment, {
            mutation: ApproveAmbassadorMutation,
            variables: { input: { ambassadorId } },
            onCompleted: (resp) => resolve(Boolean(resp.approveAmbassador?.success)),
            onError: () => resolve(false),
          });
        }),
      4,
    );
    setBulkBusy(false);
    if (failed.length === 0) {
      showAlert(
        `Approved ${succeeded.length} ambassador${succeeded.length === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (succeeded.length > 0) {
      showAlert(
        `Approved ${succeeded.length}, failed ${failed.length} — try the rest again.`,
        "warning",
      );
    } else {
      showAlert(`Could not approve selected signups.`, "error");
    }
    if (succeeded.length > 0) refresh();
  };

  const runBulkDisable = async () => {
    const targets = [...selectedVisibleIds];
    setConfirmBulkDisable(false);
    if (targets.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    const { succeeded, failed } = await runBoundedConcurrentApprovals(
      targets,
      (ambassadorId) =>
        new Promise<boolean>((resolve) => {
          commitMutation<DisableAmbassadorMutationType>(environment, {
            mutation: DisableAmbassadorMutation,
            variables: { input: { ambassadorId } },
            onCompleted: (resp) => resolve(Boolean(resp.disableAmbassador?.success)),
            onError: () => resolve(false),
          });
        }),
      4,
    );
    setBulkBusy(false);
    if (failed.length === 0) {
      showAlert(
        `Disabled ${succeeded.length} signup${succeeded.length === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (succeeded.length > 0) {
      showAlert(
        `Disabled ${succeeded.length}, failed ${failed.length} — try the rest again.`,
        "warning",
      );
    } else {
      showAlert(`Could not disable selected signups.`, "error");
    }
    if (succeeded.length > 0) refresh();
  };

  if (allRows.length === 0) {
    return (
      <div
        className="spark-card p-10 text-center"
        style={{ color: "var(--spark-text-meta)" }}
      >
        <p
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.18em",
            color: "var(--spark-text-meta)",
          }}
        >
          PENDING · 0
        </p>
        <p className="display text-2xl mt-2" style={{ color: "var(--spark-text)" }}>
          Nobody waiting.
        </p>
        <p className="mt-2 text-sm">
          New ambassador applications will appear here as soon as someone signs
          up.
        </p>
        <button
          onClick={() => navigate("/people")}
          className="mt-6 px-4 py-2 rounded-xl text-sm cursor-pointer"
          style={{
            background: "transparent",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        >
          ← Back to People
        </button>
      </div>
    );
  }

  return (
    <div
      className={`space-y-4 ${selectedVisibleIds.length > 0 ? "pb-28 md:pb-20" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex items-center gap-2 rounded-xl px-3 py-2 flex-1 min-w-[220px]"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <Search size={14} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone, or BA code…"
            aria-label="Search pending ambassadors"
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

        <div className="inline-flex items-center gap-1" role="group" aria-label="Filter signups by date">
          {(
            [
              ["all", "All dates"],
              ["today", "Today"],
              ["7d", "7d"],
              ["30d", "30d"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setDateWindow(val)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
              style={{
                background:
                  dateWindow === val ? "var(--spark-selected-bg)" : "var(--spark-surface)",
                color:
                  dateWindow === val ? "var(--spark-selected-ink)" : "var(--spark-text-secondary)",
                border:
                  dateWindow === val ? "1px solid transparent" : "1px solid var(--spark-border)",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <span
          className="text-xs tab-num ml-auto"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {hasActiveFilters
            ? `${rows.length} of ${allRows.length} shown`
            : `${allRows.length}${totalCount > allRows.length ? ` of ${totalCount}` : ""} pending`}
        </span>
      </div>

      {rows.length === 0 ? (
        <div
          className="spark-card p-8 text-center text-sm space-y-2"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <p>No pending ambassadors match those filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDateWindow("all");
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
      ) : (
        <div className="spark-card overflow-hidden">
          <div className="spark-queue-header px-4 py-2.5">
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAllVisible}
              className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
              aria-label={
                allVisibleSelected
                  ? "Deselect all visible pending ambassadors"
                  : "Select all visible pending ambassadors"
              }
            />
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="text-xs font-semibold cursor-pointer"
              style={{
                background: "transparent",
                border: 0,
                padding: 0,
                color: "var(--spark-text-secondary)",
              }}
            >
              {allVisibleSelected ? "Deselect all visible" : "Select all visible"}
            </button>
            <span
              className="tab-num ml-auto text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {selectedVisibleIds.length > 0
                ? `${selectedVisibleIds.length} of ${rows.length} selected`
                : `${rows.length} visible`}
            </span>
          </div>

          {/* Mobile thumb-friendly card list */}
          <div
            className="md:hidden divide-y"
            style={{ borderColor: "var(--spark-border)" }}
            data-testid="pending-ambassadors-mobile-cards"
          >
            {rows.map((row) => {
              const u = row.user;
              const ambassadorId = String(row.id);
              const name =
                [u?.firstName, u?.lastName].filter(Boolean).join(" ") ||
                u?.email ||
                "(unknown)";
              const busy = pendingId === ambassadorId || bulkBusy;
              const isSelected = selectedIds.has(ambassadorId);
              return (
                <div
                  key={ambassadorId}
                  className={`p-4 space-y-3 ${isSelected ? "spark-row-selected" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(ambassadorId)}
                      disabled={bulkBusy}
                      aria-label={`Select ${name}`}
                      className="w-4 h-4 mt-1 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                    />
                    <div
                      className="rounded-full grid place-items-center font-bold shrink-0"
                      style={{
                        width: 36,
                        height: 36,
                        background: "rgba(var(--spark-accent-rgb),0.10)",
                        color: "var(--spark-lime)",
                        fontSize: 13,
                      }}
                    >
                      {initialsOf(
                        u?.firstName ?? null,
                        u?.lastName ?? null,
                        u?.email ?? "?",
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className="font-semibold text-sm truncate m-0"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {name}
                        </p>
                        <span
                          className="mono text-[10px] shrink-0"
                          style={{
                            letterSpacing: "0.06em",
                            color: "var(--spark-text-secondary)",
                          }}
                        >
                          {fmtDate(row.createdAt)}
                        </span>
                      </div>
                      <p
                        className="mono text-[10px] mt-0.5 m-0"
                        style={{
                          letterSpacing: "0.14em",
                          color: "var(--spark-text-meta)",
                        }}
                      >
                        A-{String(row.uuid).slice(-4).toUpperCase()}
                      </p>
                      <p
                        className="text-xs mt-1.5 m-0 break-all"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {u?.email ?? "—"}
                      </p>
                      {row.phone ? (
                        <p
                          className="mono text-[11px] mt-0.5 m-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {row.phone}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => disable(ambassadorId)}
                      disabled={busy}
                      className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "transparent",
                        border: "1px solid rgba(239,90,42,0.45)",
                        color: "var(--spark-orange)",
                      }}
                    >
                      Disable
                    </button>
                    <button
                      type="button"
                      onClick={() => approve(ambassadorId)}
                      disabled={busy}
                      className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }}
                    >
                      {pendingId === ambassadorId ? "Working…" : "Approve →"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                style={{
                  borderBottom: "1px solid var(--spark-border)",
                  background: "rgba(var(--spark-ink-rgb),0.02)",
                }}
              >
                <th className="w-10 p-4" aria-label="Select" />
                <th className="text-left p-4 label-mini">BA</th>
                <th className="text-left p-4 label-mini">CONTACT</th>
                <th className="text-left p-4 label-mini">SIGNED UP</th>
                <th className="text-right p-4 label-mini">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const u = row.user;
                const ambassadorId = String(row.id);
                const name =
                  [u?.firstName, u?.lastName].filter(Boolean).join(" ") ||
                  u?.email ||
                  "(unknown)";
                const busy = pendingId === ambassadorId || bulkBusy;
                const isSelected = selectedIds.has(ambassadorId);
                return (
                  <tr
                    key={ambassadorId}
                    className={isSelected ? "spark-row-selected" : undefined}
                    style={{
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <td className="p-4 w-10">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(ambassadorId)}
                        disabled={bulkBusy}
                        aria-label={`Select ${name}`}
                        className="w-4 h-4 cursor-pointer accent-[var(--spark-lime)]"
                      />
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div
                          className="rounded-full grid place-items-center font-bold shrink-0"
                          style={{
                            width: 36,
                            height: 36,
                            background: "rgba(var(--spark-accent-rgb),0.10)",
                            color: "var(--spark-lime)",
                            fontSize: 13,
                          }}
                        >
                          {initialsOf(
                            u?.firstName ?? null,
                            u?.lastName ?? null,
                            u?.email ?? "?",
                          )}
                        </div>
                        <div>
                          <p style={{ color: "var(--spark-text)" }}>{name}</p>
                          <p
                            className="mono text-[10px] mt-0.5"
                            style={{
                              letterSpacing: "0.14em",
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            A-{String(row.uuid).slice(-4).toUpperCase()}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <p style={{ color: "var(--spark-text)" }}>
                        {u?.email ?? "—"}
                      </p>
                      {row.phone && (
                        <p
                          className="mono text-[11px] mt-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {row.phone}
                        </p>
                      )}
                    </td>
                    <td
                      className="p-4 mono text-xs"
                      style={{
                        letterSpacing: "0.06em",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      {fmtDate(row.createdAt)}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex gap-2 justify-end">
                        <button
                          onClick={() => disable(ambassadorId)}
                          disabled={busy}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: "transparent",
                            border: "1px solid rgba(239,90,42,0.45)",
                            color: "var(--spark-orange)",
                          }}
                          title="Disable this signup"
                        >
                          Disable
                        </button>
                        <button
                          onClick={() => approve(ambassadorId)}
                          disabled={busy}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: "var(--spark-lime)",
                            color: "var(--spark-on-accent)",
                          }}
                          title="Approve — BA can now be invited to shifts"
                        >
                          {pendingId === ambassadorId ? "Working…" : "Approve →"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          {hasNextPage ? (
            <div
              className="p-3 text-center"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              <button
                type="button"
                onClick={() => setPageSize((s) => s + 100)}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  background: "transparent",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                Load more ({allRows.length} of {totalCount})
              </button>
            </div>
          ) : null}
        </div>
      )}

      {selectedVisibleIds.length > 0 ? (
        <div
          className="spark-floating-bulk-bar fixed bottom-[4.5rem] md:bottom-5 left-1/2 -translate-x-1/2 z-40 md:z-30"
          role="region"
          aria-label="Bulk actions for selected pending ambassadors"
        >
          <div className="spark-floating-bulk-pill">
            <span className="spark-floating-bulk-count tab-num">
              {selectedVisibleIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              disabled={bulkBusy}
              aria-label="Clear selection"
              title="Clear selection"
              className="spark-floating-bulk-clear"
            >
              <X size={13} strokeWidth={2} aria-hidden />
            </button>
            <span className="spark-floating-bulk-divider" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setConfirmBulkDisable(true)}
              disabled={bulkBusy}
              className="spark-floating-bulk-danger"
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">Disable {selectedVisibleIds.length}</span>
            </button>
            <button
              type="button"
              onClick={() => void runBulkApprove()}
              disabled={bulkBusy}
              className="spark-floating-bulk-primary"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">
                {bulkBusy ? "Approving…" : `Approve ${selectedVisibleIds.length}`}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {confirmDisableId ? (
        <SparkConfirm
          tone="danger"
          kicker="Ambassador signup"
          title="Disable this signup?"
          body="They won't be able to sign in or claim shifts."
          confirmLabel="Disable signup"
          busy={isDisabling}
          onConfirm={executeDisable}
          onCancel={() => setConfirmDisableId(null)}
        />
      ) : null}

      {confirmBulkDisable ? (
        <SparkConfirm
          tone="danger"
          kicker="Bulk disable"
          title={`Disable ${selectedVisibleIds.length} signup${selectedVisibleIds.length === 1 ? "" : "s"}?`}
          body="These people won't be able to sign in or claim shifts."
          confirmLabel={`Disable ${selectedVisibleIds.length}`}
          busy={bulkBusy}
          onConfirm={() => void runBulkDisable()}
          onCancel={() => {
            if (!bulkBusy) setConfirmBulkDisable(false);
          }}
        />
      ) : null}
    </div>
  );
};

export default function SparkPendingAmbassadors() {
  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <div className="flex items-end justify-between flex-wrap gap-4">
          <div>
            <p
              className="mono text-[10px]"
              style={{
                letterSpacing: "0.18em",
                color: "var(--spark-text-meta)",
              }}
            >
              <Link to="/people" style={{ color: "var(--spark-lime)" }}>
                ← PEOPLE
              </Link>{" "}
              · PENDING APPROVAL
            </p>
            <h1
              className="display text-4xl font-bold mt-2"
              style={{ letterSpacing: "-0.04em" }}
            >
              Waiting on you
            </h1>
            <p className="mt-2" style={{ color: "var(--spark-text-meta)" }}>
              Brand ambassadors who created an account but haven&apos;t been
              approved for shifts yet. Approve to unlock — disable if the
              signup looks bogus.
            </p>
          </div>
        </div>

        <Suspense
          fallback={
            <div
              className="spark-card p-8 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading queue…
            </div>
          }
        >
          <Inner />
        </Suspense>
      </div>
    </Layout>
  );
}

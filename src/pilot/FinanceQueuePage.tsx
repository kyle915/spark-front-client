import React, { Suspense, useMemo, useState } from "react";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { Check, ChevronLeft, ChevronRight, Copy, Download, Search } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkSheet from "@/shared/SparkSheet";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { FinanceExceptionDisputePackQuery } from "@/api/queries/FinanceDisputePackQuery";
import type { FinanceDisputePackQuery as FinanceDisputePackQueryType } from "@/api/queries/__generated__/FinanceDisputePackQuery.graphql";
import {
  exceptionStatusLabel,
  filterAndSortFinanceExceptions,
  formatFinanceReconciliationBrief,
  formatHonestMoney,
  summarizeFinanceExceptions,
  type FinanceExceptionSortKey,
  type FinanceExceptionStatusKind,
} from "./pilotHelpers";
import { PlanGateCallout } from "./PlanGateCallout";
import { PilotQueriesFinanceQueuePageQuery } from "@/api/queries/PilotQueriesFinanceQueuePageQuery";
import {
  PilotMutationsAssignExceptionMutation,
  PilotMutationsAttachExceptionProofMutation,
  PilotMutationsClarifyExceptionMutation,
  PilotMutationsFixExceptionMatchMutation,
  PilotMutationsResolveExceptionMutation,
} from "@/api/mutations/PilotFinanceQueueMutations";
import type { PilotQueriesFinanceQueuePageQuery as FinanceQueryType } from "@/api/queries/__generated__/PilotQueriesFinanceQueuePageQuery.graphql";
import type { PilotMutationsAssignExceptionMutation as AssignExcType } from "@/api/mutations/__generated__/PilotMutationsAssignExceptionMutation.graphql";
import type { PilotMutationsAttachExceptionProofMutation as AttachProofType } from "@/api/mutations/__generated__/PilotMutationsAttachExceptionProofMutation.graphql";
import type { PilotMutationsFixExceptionMatchMutation as FixMatchType } from "@/api/mutations/__generated__/PilotMutationsFixExceptionMatchMutation.graphql";
import type { PilotMutationsClarifyExceptionMutation as ClarifyExcType } from "@/api/mutations/__generated__/PilotMutationsClarifyExceptionMutation.graphql";
import type { PilotMutationsResolveExceptionMutation as ResolveExcType } from "@/api/mutations/__generated__/PilotMutationsResolveExceptionMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN_STYLE = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;
const OK_BANNER_STYLE = {
  background: "var(--spark-ok-bg)",
  color: "var(--spark-ok-ink)",
  border: "1px solid var(--spark-ok-border)",
} as const;

const FinanceBody: React.FC<{
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  typeFilter: string;
  setTypeFilter: (v: string) => void;
  fetchKey: string | number;
  refreshKey: number;
  bump: () => void;
}> = ({
  statusFilter,
  setStatusFilter,
  typeFilter,
  setTypeFilter,
  fetchKey,
  refreshKey,
  bump,
}) => {
  const data = useLazyLoadQuery<FinanceQueryType>(
    PilotQueriesFinanceQueuePageQuery,
    {
      exceptionType: typeFilter || null,
      status: statusFilter || null,
      providerUuid: null,
      periodStart: null,
      periodEnd: null,
    },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const ws = data?.workspaceOverview;
  const q = data?.financeExceptionQueue;
  const visits = data?.canonicalVisits ?? [];

  const [commitAssign] = useMutation<AssignExcType>(
    PilotMutationsAssignExceptionMutation,
  );
  const [commitProof] = useMutation<AttachProofType>(
    PilotMutationsAttachExceptionProofMutation,
  );
  const [commitMatch] = useMutation<FixMatchType>(
    PilotMutationsFixExceptionMatchMutation,
  );
  const [commitClarify] = useMutation<ClarifyExcType>(
    PilotMutationsClarifyExceptionMutation,
  );
  const [commitResolve] = useMutation<ResolveExcType>(
    PilotMutationsResolveExceptionMutation,
  );

  const [activeUuid, setActiveUuid] = useState<string | null>(null);
  const [reasonByUuid, setReasonByUuid] = useState<Record<string, string>>({});
  const [proofUrlByUuid, setProofUrlByUuid] = useState<Record<string, string>>(
    {},
  );
  const [visitMatchByUuid, setVisitMatchByUuid] = useState<
    Record<string, string>
  >({});
  const relayEnv = useRelayEnvironment();
  const [polishedByUuid, setPolishedByUuid] = useState<
    Record<
      string,
      {
        summary: string;
        source: string;
        facts: ReadonlyArray<string>;
        suggestedNextStep: string;
      }
    >
  >({});
  const [polishingUuid, setPolishingUuid] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] =
    useState<FinanceExceptionSortKey>("affected_amount");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [briefCopied, setBriefCopied] = useState(false);

  const visibleExceptions = useMemo(
    () =>
      filterAndSortFinanceExceptions(q?.exceptions ?? [], {
        query: searchQuery,
        sortKey,
        sortDir,
      }),
    [q?.exceptions, searchQuery, sortKey, sortDir],
  );

  const excSummary = useMemo(
    () => summarizeFinanceExceptions(visibleExceptions),
    [visibleExceptions],
  );

  const downloadExceptionsCsv = () => {
    const esc = (v: string | number | null | undefined) => {
      const s = v == null ? "" : String(v);
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const headers = [
      "Status",
      "Severity",
      "Exception Type",
      "Store",
      "Visit Date",
      "Provider",
      "Affected Amount",
      "Source",
      "Owner",
      "Explanation",
    ];
    const csvRows = visibleExceptions.map((exc) => [
      exc.status,
      exc.severity,
      exc.exceptionType,
      exc.storeLabel ?? "",
      exc.visitDate ?? "",
      exc.providerName ?? "",
      exc.affectedAmount ?? "",
      exc.sourceLabel ?? "",
      exc.ownerEmail ?? "",
      exc.explanation,
    ]);
    const csv = [
      headers.map(esc).join(","),
      ...csvRows.map((r) => r.map(esc).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `finance-exceptions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!ws || !q) {
    return <PanelSkeleton label="Loading finance exception queue" />;
  }

  const activeIndex = activeUuid
    ? visibleExceptions.findIndex((exc) => exc.uuid === activeUuid)
    : -1;
  const activeException =
    activeIndex >= 0 ? visibleExceptions[activeIndex] : null;
  const activeNoteVal = activeException
    ? (reasonByUuid[activeException.uuid] ?? "")
    : "";
  const activePack = activeException
    ? (polishedByUuid[activeException.uuid] ?? activeException.disputePack)
    : null;

  const stepActiveException = (delta: -1 | 1) => {
    if (visibleExceptions.length === 0 || activeIndex < 0) return;
    const nextIdx = Math.max(
      0,
      Math.min(visibleExceptions.length - 1, activeIndex + delta),
    );
    const next = visibleExceptions[nextIdx];
    if (next) setActiveUuid(next.uuid);
  };

  return (
    <div className="space-y-5 w-full">
      <SparkPageHeader
        eyebrow={`Decoupled from Operational Recap Approval · ${ws.tenantName}`}
        title="Finance Exception & Proof Review Queue"
        support="Approve field recaps without silently clearing missing proof, unitemized slips, duplicate charges, or unmatched expenses."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="finance-queue-copy-brief-btn"
              onClick={() => {
                const brief = formatFinanceReconciliationBrief({
                  brandName: ws.tenantName || "Brand",
                  exceptions: visibleExceptions,
                });
                void navigator.clipboard
                  ?.writeText(brief)
                  .then(() => {
                    setBriefCopied(true);
                    setBanner("Finance reconciliation brief copied to clipboard.");
                    window.setTimeout(() => setBriefCopied(false), 2200);
                  })
                  .catch(() => {
                    setBanner("Could not copy reconciliation brief.");
                  });
              }}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              {briefCopied ? (
                <Check size={12.5} aria-hidden="true" />
              ) : (
                <Copy size={12.5} aria-hidden="true" />
              )}
              <span>{briefCopied ? "Brief copied" : "Copy Reconciliation Brief"}</span>
            </button>
            <button
              type="button"
              disabled={visibleExceptions.length === 0}
              onClick={downloadExceptionsCsv}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Download size={12.5} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      {q.planGated ? (
        <PlanGateCallout
          title="Finance Exception & Proof Review Queue"
          message={q.planUpgradeMessage}
          requiredPlan={q.requiredPlan}
        />
      ) : null}

      {banner && (
        <div
          className="p-3 rounded-xl text-xs"
          style={OK_BANNER_STYLE}
        >
          {banner}
        </div>
      )}

      {/* Summary Strip */}
      <div className="spark-kpi-band">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-[11px] font-medium m-0" style={META}>
              Open / Needs clarification
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {excSummary.openOrClarifyCount}
            </p>
          </div>
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-[11px] font-medium m-0" style={META}>
              Known amount at risk
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {formatHonestMoney(excSummary.knownAmountAtRisk.toFixed(2), {
                isConfirmedZero: true,
              })}
            </p>
            {excSummary.unknownAmountCount > 0 ? (
              <p className="text-[11px] m-0 mt-0.5" style={META}>
                +{excSummary.unknownAmountCount} unknown amount
              </p>
            ) : null}
          </div>
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-[11px] font-medium m-0" style={META}>
              High severity
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  excSummary.highSeverityCount > 0
                    ? "var(--spark-flag-ink, #ef5a2a)"
                    : "var(--spark-text)",
              }}
            >
              {excSummary.highSeverityCount}
            </p>
          </div>
          <div className="px-4 py-3" style={{ background: "var(--spark-surface)" }}>
            <p className="text-[11px] font-medium m-0" style={META}>
              Unassigned active
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {excSummary.unassignedCount}
            </p>
          </div>
        </div>
      </div>

      {/* Filters + Queue List inside unified card surfaces */}
      <div className="spark-card p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative">
          <Search
            size={12}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={META}
          />
          <input
            type="search"
            data-testid="finance-queue-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search store, provider, owner…"
            aria-label="Search finance exceptions"
            className="pl-8 pr-3 py-1.5 rounded-lg"
            style={{ ...FIELD_STYLE, minWidth: 200 }}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg"
          style={FIELD_STYLE}
        >
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="needs_clarification">Needs clarification</option>
          <option value="resolved">Resolved</option>
          <option value="exception_granted">Exception granted</option>
          <option value="auto_cleared">Auto-cleared</option>
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg"
          style={FIELD_STYLE}
        >
          <option value="">All exception types</option>
          <option value="missing_rate_or_amount">Missing rate / amount</option>
          <option value="missing_proof">Missing proof</option>
          <option value="unitemized_proof">Unitemized proof</option>
          <option value="suspected_duplicate">Suspected duplicate charge</option>
          <option value="unmatched_transaction">Unmatched cost / receipt</option>
          <option value="allocation_discrepancy">Allocation discrepancy</option>
        </select>

        <select
          value={sortKey}
          onChange={(e) =>
            setSortKey(e.target.value as FinanceExceptionSortKey)
          }
          aria-label="Sort exceptions by"
          className="px-3 py-1.5 rounded-lg"
          style={FIELD_STYLE}
        >
          <option value="affected_amount">Sort: Affected $</option>
          <option value="severity">Sort: Severity</option>
          <option value="visit_date">Sort: Visit Date</option>
          <option value="created_at">Sort: Created</option>
          <option value="store">Sort: Store</option>
          <option value="status">Sort: Status</option>
        </select>

        <button
          type="button"
          onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
          className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
          aria-label="Toggle exception sort direction"
        >
          {sortDir === "desc" ? "↓" : "↑"}
        </button>

        <span className="ml-auto mono text-[11px] tab-num" style={META}>
          {visibleExceptions.length} exception
          {visibleExceptions.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Exceptions List — single hairline-divided card */}
      <section className="spark-card divide-y divide-[var(--spark-hairline,var(--spark-border))] overflow-hidden">
        {visibleExceptions.length === 0 ? (
          <div className="p-6 text-xs" style={META}>
            No financial exceptions match the selected filters.
          </div>
        ) : (
          visibleExceptions.map((exc) => {
            const isSelected = activeUuid === exc.uuid;
            const statusLabel = exceptionStatusLabel(
              (exc.status as FinanceExceptionStatusKind) || "open",
            );
            return (
              <div
                key={exc.uuid}
                onClick={(e) => {
                  if ((e.target as HTMLElement | null)?.closest("button")) {
                    return;
                  }
                  setActiveUuid(exc.uuid);
                }}
                className="px-5 py-4 spark-row-hover cursor-pointer transition-colors flex flex-wrap items-start justify-between gap-3"
                style={
                  isSelected
                    ? {
                        background:
                          "var(--spark-selected-row, rgba(var(--spark-ink-rgb), 0.05))",
                      }
                    : undefined
                }
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="px-2 py-0.5 rounded-md font-semibold mono text-[11px]"
                      style={{
                        background:
                          exc.status === "open" ||
                          exc.status === "needs_clarification"
                            ? "rgba(239,90,42,0.14)"
                            : "var(--spark-ok-bg)",
                        color:
                          exc.status === "open" ||
                          exc.status === "needs_clarification"
                            ? "var(--spark-flag-ink, #ef5a2a)"
                            : "var(--spark-ok-ink)",
                      }}
                    >
                      {statusLabel}
                    </span>
                    <span className="mono uppercase text-[11px]" style={META}>
                      {exc.exceptionType.replace(/_/g, " ")}
                    </span>
                    {exc.severity ? (
                      <span
                        className="mono uppercase text-[10px] font-semibold px-2 py-0.5 rounded-md"
                        style={
                          exc.severity.toLowerCase() === "high" ||
                          exc.severity.toLowerCase() === "critical"
                            ? {
                                background: "rgba(239,90,42,0.12)",
                                color: "var(--spark-flag-ink, #ef5a2a)",
                                border: "1px solid rgba(239,90,42,0.34)",
                              }
                            : {
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text-meta)",
                                border: "1px solid var(--spark-border)",
                              }
                        }
                      >
                        {exc.severity}
                      </span>
                    ) : null}
                    {exc.storeLabel && (
                      <span className="font-semibold">
                        · {exc.storeLabel} ({exc.visitDate ?? "—"})
                      </span>
                    )}
                    {exc.providerName && (
                      <span style={META}>· {exc.providerName}</span>
                    )}
                  </div>
                  <p className="text-sm font-medium m-0">{exc.explanation}</p>
                  <p className="text-xs m-0" style={META}>
                    Affected:{" "}
                    <strong className="mono tab-num" style={{ color: "var(--spark-text)" }}>
                      {formatHonestMoney(exc.affectedAmount)}
                    </strong>{" "}
                    · Source: {exc.sourceLabel || "—"} · Owner:{" "}
                    <strong className="mono">
                      {exc.ownerEmail ?? "Unassigned"}
                    </strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveUuid(exc.uuid)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer hover:opacity-85 transition"
                  style={BORDER}
                >
                  Review / Resolve
                </button>
              </div>
            );
          })
        )}
      </section>

      {/* Exception Inspector & Resolution Sheet */}
      <SparkSheet
        open={Boolean(activeException)}
        onOpenChange={(next) => {
          if (!next) setActiveUuid(null);
        }}
        side="right"
        size="lg"
        eyebrow={
          activeException
            ? `${exceptionStatusLabel((activeException.status as FinanceExceptionStatusKind) || "open")} · ${activeException.exceptionType.replace(/_/g, " ")}`
            : undefined
        }
        title={
          activeException
            ? activeException.storeLabel || "Finance exception review"
            : "Finance exception review"
        }
        headerActions={
          visibleExceptions.length > 1 && activeIndex >= 0 ? (
            <div className="inline-flex items-center gap-1">
              <span className="mono text-[11px] tab-num mr-1" style={META}>
                {activeIndex + 1}/{visibleExceptions.length}
              </span>
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => stepActiveException(-1)}
                aria-label="Previous exception"
                className="w-7 h-7 rounded-lg grid place-items-center cursor-pointer disabled:opacity-35"
                style={BORDER}
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                disabled={activeIndex >= visibleExceptions.length - 1}
                onClick={() => stepActiveException(1)}
                aria-label="Next exception"
                className="w-7 h-7 rounded-lg grid place-items-center cursor-pointer disabled:opacity-35"
                style={BORDER}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          ) : undefined
        }
        footer={
          activeException && ws.canEditFinance ? (
            <div className="space-y-2.5 text-xs">
              <input
                value={activeNoteVal}
                onChange={(e) =>
                  setReasonByUuid((p) => ({
                    ...p,
                    [activeException.uuid]: e.target.value,
                  }))
                }
                placeholder="Required audit reason or clarification question…"
                className="w-full px-3 py-2 rounded-lg"
                style={FIELD_STYLE}
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={!activeNoteVal.trim()}
                  onClick={() =>
                    commitClarify({
                      variables: {
                        exceptionUuid: activeException.uuid,
                        note: activeNoteVal.trim(),
                      },
                      onCompleted: () => {
                        setBanner("Requested clarification.");
                        bump();
                      },
                    })
                  }
                  className="px-3 py-2 rounded-lg font-semibold cursor-pointer disabled:opacity-45"
                  style={FIELD_STYLE}
                >
                  Request Clarification
                </button>
                <button
                  type="button"
                  disabled={!activeNoteVal.trim()}
                  onClick={() =>
                    commitResolve({
                      variables: {
                        exceptionUuid: activeException.uuid,
                        resolutionStatus: "exception_granted",
                        reason: activeNoteVal.trim(),
                        updatedAmount: null,
                      },
                      onCompleted: () => {
                        setBanner(
                          "Granted documented exception & recomputed rollups.",
                        );
                        setActiveUuid(null);
                        bump();
                      },
                    })
                  }
                  className="px-3 py-2 rounded-lg font-semibold cursor-pointer disabled:opacity-45"
                  style={{
                    background: "var(--spark-warn-badge-bg)",
                    color: "var(--spark-warn-badge-ink)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  Grant Exception
                </button>
                <button
                  type="button"
                  disabled={!activeNoteVal.trim()}
                  onClick={() =>
                    commitResolve({
                      variables: {
                        exceptionUuid: activeException.uuid,
                        resolutionStatus: "resolved",
                        reason: activeNoteVal.trim(),
                        updatedAmount: null,
                      },
                      onCompleted: () => {
                        setBanner("Resolved financial exception.");
                        setActiveUuid(null);
                        bump();
                      },
                    })
                  }
                  className="px-3.5 py-2 rounded-lg font-bold cursor-pointer disabled:opacity-45"
                  style={PRIMARY_BTN_STYLE}
                >
                  Resolve
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {activeException ? (
          <div className="space-y-4 text-xs">
            {/* Summary metadata */}
            <div
              className="rounded-xl p-3.5 space-y-2"
              style={{
                background: "var(--spark-surface-2, var(--spark-surface))",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p className="text-sm font-semibold m-0">
                {activeException.explanation}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1" style={META}>
                <div>
                  Affected amount:{" "}
                  <strong className="mono tab-num" style={{ color: "var(--spark-text)" }}>
                    {formatHonestMoney(activeException.affectedAmount)}
                  </strong>
                </div>
                <div>
                  Visit date:{" "}
                  <strong className="mono" style={{ color: "var(--spark-text)" }}>
                    {activeException.visitDate ?? "—"}
                  </strong>
                </div>
                <div>
                  Provider:{" "}
                  <strong style={{ color: "var(--spark-text)" }}>
                    {activeException.providerName || "—"}
                  </strong>
                </div>
                <div>
                  Source:{" "}
                  <strong style={{ color: "var(--spark-text)" }}>
                    {activeException.sourceLabel || "—"}
                  </strong>
                </div>
              </div>
            </div>

            {/* Dispute Pack */}
            {activePack ? (
              <div
                className="rounded-xl p-3.5 space-y-2.5"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold m-0">Dispute pack</p>
                    <span className="chip chip-sm chip-muted">
                      {activePack.source === "ai" ||
                      activePack.source === "model"
                        ? "AI-polished"
                        : "Rules brief"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ws.canEditFinance ? (
                      <button
                        type="button"
                        disabled={polishingUuid === activeException.uuid}
                        className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                        style={PRIMARY_BTN_STYLE}
                        onClick={async () => {
                          setPolishingUuid(activeException.uuid);
                          setBanner(null);
                          try {
                            const res =
                              await fetchQuery<FinanceDisputePackQueryType>(
                                relayEnv,
                                FinanceExceptionDisputePackQuery,
                                { exceptionUuid: activeException.uuid, polish: true },
                              ).toPromise();
                            if (res?.financeExceptionDisputePack) {
                              setPolishedByUuid((prev) => ({
                                ...prev,
                                [activeException.uuid]:
                                  res.financeExceptionDisputePack!,
                              }));
                              setBanner("Dispute pack polished with evidence.");
                            }
                          } catch {
                            setBanner(
                              "Could not polish dispute pack right now.",
                            );
                          } finally {
                            setPolishingUuid(null);
                          }
                        }}
                      >
                        {polishingUuid === activeException.uuid
                          ? "Polishing…"
                          : "Polish with AI"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                      style={FIELD_STYLE}
                      onClick={async () => {
                        const packText = [
                          `Finance Dispute Pack — ${ws.tenantName}`,
                          `Exception: ${activeException.exceptionType.replace(/_/g, " ")} — ${activeException.explanation}`,
                          "",
                          activePack.summary,
                          "",
                          ...(activePack.facts || []).map((f) => `- ${f}`),
                          "",
                          `Suggested next step: ${activePack.suggestedNextStep}`,
                        ].join("\n");
                        try {
                          await navigator.clipboard.writeText(packText);
                          setBanner("Dispute note copied.");
                        } catch {
                          setBanner(
                            "Could not copy — select the note manually.",
                          );
                        }
                      }}
                    >
                      Copy note
                    </button>
                    <button
                      type="button"
                      className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                      style={FIELD_STYLE}
                      onClick={() => {
                        const packText = [
                          `Finance Dispute Pack — ${ws.tenantName}`,
                          `Exception: ${activeException.exceptionType.replace(/_/g, " ")} — ${activeException.explanation}`,
                          "",
                          activePack.summary,
                          "",
                          ...(activePack.facts || []).map((f) => `- ${f}`),
                          "",
                          `Suggested next step: ${activePack.suggestedNextStep}`,
                        ].join("\n");
                        const blob = new Blob([packText], {
                          type: "text/plain;charset=utf-8",
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `dispute-pack-${activeException.uuid.slice(0, 8)}.txt`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                    >
                      Download .txt
                    </button>
                  </div>
                </div>
                <p className="m-0" style={{ color: "var(--spark-text)" }}>
                  {activePack.summary}
                </p>
                {activePack.facts?.length ? (
                  <ul className="space-y-0.5 mono m-0 pl-4 list-disc" style={META}>
                    {activePack.facts.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
                <p className="m-0" style={META}>
                  Next: {activePack.suggestedNextStep}
                </p>
              </div>
            ) : null}

            {/* Owner, Proof & Visit Linking controls */}
            {ws.canEditFinance ? (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="font-medium" style={META}>
                    Exception Owner
                  </span>
                  <select
                    value={activeException.ownerUserId ?? ""}
                    onChange={(e) => {
                      const uid = e.target.value
                        ? Number(e.target.value)
                        : null;
                      commitAssign({
                        variables: {
                          exceptionUuid: activeException.uuid,
                          ownerUserId: uid,
                        },
                        onCompleted: () => bump(),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg"
                    style={FIELD_STYLE}
                  >
                    <option value="">Assign owner…</option>
                    {ws.members
                      .filter((m) => m.status === "active")
                      .map((m) => (
                        <option key={m.uuid} value={m.userId}>
                          {m.fullName || m.email}
                        </option>
                      ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="font-medium block" style={META}>
                    Attach Itemized Receipt Proof
                  </span>
                  <div className="flex gap-2">
                    <input
                      value={proofUrlByUuid[activeException.uuid] ?? ""}
                      onChange={(e) =>
                        setProofUrlByUuid((p) => ({
                          ...p,
                          [activeException.uuid]: e.target.value,
                        }))
                      }
                      placeholder="https://… itemized receipt URL"
                      className="flex-1 px-3 py-2 rounded-lg"
                      style={FIELD_STYLE}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const url = (
                          proofUrlByUuid[activeException.uuid] ?? ""
                        ).trim();
                        if (!url) return;
                        commitProof({
                          variables: {
                            exceptionUuid: activeException.uuid,
                            proofUrl: url,
                            label: "Finance attached itemized proof",
                            isItemized: true,
                            verifiedAmount:
                              activeException.affectedAmount ?? null,
                          },
                          onCompleted: (r) => {
                            if (r.attachFinanceExceptionProof.ok) {
                              setBanner(
                                "Attached proof & recomputed visit cost.",
                              );
                              bump();
                            }
                          },
                        });
                      }}
                      className="px-3 py-2 rounded-lg font-semibold cursor-pointer shrink-0"
                      style={FIELD_STYLE}
                    >
                      Attach Proof
                    </button>
                  </div>
                </div>

                {(activeException.exceptionType === "unmatched_transaction" ||
                  activeException.exceptionType === "unmatched_cost") && (
                  <div className="space-y-1">
                    <span className="font-medium block" style={META}>
                      Match Unmatched Transaction to Visit
                    </span>
                    <div className="flex gap-2">
                      <select
                        value={visitMatchByUuid[activeException.uuid] ?? ""}
                        onChange={(e) =>
                          setVisitMatchByUuid((p) => ({
                            ...p,
                            [activeException.uuid]: e.target.value,
                          }))
                        }
                        className="flex-1 px-3 py-2 rounded-lg"
                        style={FIELD_STYLE}
                      >
                        <option value="">Match to visit…</option>
                        {visits.map((v) => (
                          <option key={v.uuid} value={v.uuid}>
                            {v.storeLabel} ({v.visitDate})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const vUuid = visitMatchByUuid[activeException.uuid];
                          if (!vUuid) return;
                          commitMatch({
                            variables: {
                              exceptionUuid: activeException.uuid,
                              visitUuid: vUuid,
                              category: "product",
                            },
                            onCompleted: () => {
                              setBanner(
                                "Linked unmatched transaction to visit.",
                              );
                              bump();
                            },
                          });
                        }}
                        className="px-3 py-2 rounded-lg font-semibold cursor-pointer shrink-0"
                        style={FIELD_STYLE}
                      >
                        Link Visit
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Audit History */}
            {activeException.audits.length > 0 ? (
              <div className="space-y-1.5 pt-2" style={{ borderTop: "1px solid var(--spark-border)" }}>
                <p className="font-semibold m-0">Audit trail</p>
                <ul className="space-y-1 m-0 p-0 list-none" style={META}>
                  {activeException.audits.map((a) => (
                    <li key={a.uuid} className="mono text-[11px]">
                      [{a.createdAt.slice(0, 16).replace("T", " ")}]{" "}
                      {a.actorEmail ?? "system"} · {a.action}: {a.note}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </SparkSheet>

      {/* Separate Non-Blocking Operational Field Notices */}
      {q.operationalNotices.length > 0 && (
        <section className="spark-card divide-y divide-[var(--spark-hairline,var(--spark-border))] overflow-hidden">
          <div className="px-5 py-4 space-y-1">
            <h2 className="display text-base font-bold m-0">
              Advisory Operational Field Notices (Separate from Financial Close)
            </h2>
            <p className="text-xs m-0" style={META}>
              Short clock-ins and duplicate activation photos stay visible for ops coaching without blocking financial reconciliation.
            </p>
          </div>
          {q.operationalNotices.map((n) => (
            <div
              key={n.id}
              className="px-5 py-3 flex items-center justify-between gap-2 text-xs"
            >
              <span>
                <strong className="mono mr-2">{n.kind}</strong>
                {n.detail}
              </span>
              <span className="mono text-[11px] shrink-0" style={META}>
                {n.status}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};

export const FinanceQueuePage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [fetchKey, setFetchKey] = useState(0);
  return (
    <Suspense fallback={<PanelSkeleton label="Loading finance exception queue" />}>
      <FinanceBody
        key={tenantId ?? "none"}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        typeFilter={typeFilter}
        setTypeFilter={setTypeFilter}
        fetchKey={`${tenantId ?? "none"}:${fetchKey}`}
        refreshKey={fetchKey}
        bump={() => setFetchKey((k) => k + 1)}
      />
    </Suspense>
  );
};

export default FinanceQueuePage;

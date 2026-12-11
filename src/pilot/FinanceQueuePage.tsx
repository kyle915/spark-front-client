import React, { Suspense, useMemo, useState } from "react";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { Check, Copy, Download, Search } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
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
    return <p className="text-sm mono">Loading finance queue…</p>;
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <header>
        <p className="text-xs uppercase tracking-wider mono" style={META}>
          Decoupled from Operational Recap Approval · {ws.tenantName}
        </p>
        <h1
          className="display text-2xl lg:text-3xl font-bold mt-1"
          style={{ letterSpacing: "-0.02em" }}
        >
          Finance Exception & Proof Review Queue
        </h1>
        <p className="text-xs mt-1" style={META}>
          Approve field recaps without silently clearing missing proof, unitemized slips, duplicate charges, or unmatched expenses.
        </p>
      </header>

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
      <div className="spark-card overflow-hidden">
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

      {/* Filters */}
      <div className="spark-card p-4 flex flex-wrap items-center gap-2.5 text-xs">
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
            className="pl-8 pr-3 py-2 rounded-xl"
            style={{ ...FIELD_STYLE, minWidth: 200 }}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl"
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
          className="px-3 py-2 rounded-xl"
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
          className="px-3 py-2 rounded-xl"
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
          className="spark-btn-ghost !py-2 !px-2.5 !text-xs cursor-pointer"
          aria-label="Toggle exception sort direction"
        >
          {sortDir === "desc" ? "↓" : "↑"}
        </button>

        <div className="ml-auto flex items-center gap-2 flex-wrap">
          <span className="mono" style={META}>
            {visibleExceptions.length} exception
            {visibleExceptions.length === 1 ? "" : "s"}
          </span>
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
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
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
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Download size={12.5} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Exceptions List */}
      <section className="space-y-3">
        {visibleExceptions.length === 0 ? (
          <div className="spark-card p-6 text-xs" style={META}>
            No financial exceptions match the selected filters.
          </div>
        ) : (
          visibleExceptions.map((exc) => {
            const expanded = activeUuid === exc.uuid;
            const noteVal = reasonByUuid[exc.uuid] ?? "";
            const statusLabel = exceptionStatusLabel(
              (exc.status as FinanceExceptionStatusKind) || "open",
            );
            return (
              <div key={exc.uuid} className="spark-card p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className="px-2.5 py-0.5 rounded-full font-semibold mono"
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
                          className="mono uppercase text-[10px] font-semibold px-2 py-0.5 rounded-full"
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
                    <p className="text-sm font-medium">{exc.explanation}</p>
                    {exc.disputePack?.summary &&
                    exc.disputePack.summary !== exc.explanation ? (
                      <p className="text-xs mt-1" style={META}>
                        Dispute note ({exc.disputePack.source}):{" "}
                        <span style={{ color: "var(--spark-text)" }}>
                          {exc.disputePack.summary}
                        </span>
                      </p>
                    ) : null}
                    <p className="text-xs" style={META}>
                      Affected:{" "}
                      <strong className="mono">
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
                    onClick={() =>
                      setActiveUuid(expanded ? null : exc.uuid)
                    }
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold"
                    style={BORDER}
                  >
                    {expanded ? "Hide actions" : "Review / Resolve"}
                  </button>
                </div>

                {expanded && ws.canEditFinance && (
                  <div
                    className="pt-3 space-y-3 text-xs"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {(() => {
                      const activePack = polishedByUuid[exc.uuid] ?? exc.disputePack;
                      if (!activePack) return null;
                      const packText = [
                        `Finance Dispute Pack — ${ws.tenantName}`,
                        `Exception: ${exc.exceptionType.replace(/_/g, " ")} — ${exc.explanation}`,
                        "",
                        activePack.summary,
                        "",
                        ...(activePack.facts || []).map((f) => `- ${f}`),
                        "",
                        `Suggested next step: ${activePack.suggestedNextStep}`,
                      ].join("\n");
                      return (
                        <div
                          className="rounded-xl p-3 space-y-2"
                          style={{
                            background: "var(--spark-surface-2, var(--spark-surface))",
                            border: "1px solid var(--spark-border)",
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold">Dispute pack</p>
                              <span className="chip chip-sm chip-muted">
                                {activePack.source === "ai" ||
                                activePack.source === "model"
                                  ? "AI-polished"
                                  : "Rules brief"}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={polishingUuid === exc.uuid}
                                className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                                style={PRIMARY_BTN_STYLE}
                                onClick={async () => {
                                  setPolishingUuid(exc.uuid);
                                  setBanner(null);
                                  try {
                                    const res = await fetchQuery<FinanceDisputePackQueryType>(
                                      relayEnv,
                                      FinanceExceptionDisputePackQuery,
                                      { exceptionUuid: exc.uuid, polish: true },
                                    ).toPromise();
                                    if (res?.financeExceptionDisputePack) {
                                      setPolishedByUuid((prev) => ({
                                        ...prev,
                                        [exc.uuid]: res.financeExceptionDisputePack!,
                                      }));
                                      setBanner("Dispute pack polished with evidence.");
                                    }
                                  } catch {
                                    setBanner("Could not polish dispute pack right now.");
                                  } finally {
                                    setPolishingUuid(null);
                                  }
                                }}
                              >
                                {polishingUuid === exc.uuid
                                  ? "Polishing…"
                                  : "Polish with AI"}
                              </button>
                              <button
                                type="button"
                                className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                                style={FIELD_STYLE}
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(packText);
                                    setBanner("Dispute note copied.");
                                  } catch {
                                    setBanner("Could not copy — select the note manually.");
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
                                  const blob = new Blob([packText], {
                                    type: "text/plain;charset=utf-8",
                                  });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = `dispute-pack-${exc.uuid.slice(0, 8)}.txt`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                              >
                                Download .txt
                              </button>
                            </div>
                          </div>
                          <p style={{ color: "var(--spark-text)" }}>
                            {activePack.summary}
                          </p>
                          {activePack.facts?.length ? (
                            <ul className="space-y-0.5 mono" style={META}>
                              {activePack.facts.map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          ) : null}
                          <p style={META}>
                            Next: {activePack.suggestedNextStep}
                          </p>
                        </div>
                      );
                    })()}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <select
                        value={exc.ownerUserId ?? ""}
                        onChange={(e) => {
                          const uid = e.target.value
                            ? Number(e.target.value)
                            : null;
                          commitAssign({
                            variables: {
                              exceptionUuid: exc.uuid,
                              ownerUserId: uid,
                            },
                            onCompleted: () => bump(),
                          });
                        }}
                        className="px-3 py-2 rounded-xl"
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

                      <div className="flex gap-1.5">
                        <input
                          value={proofUrlByUuid[exc.uuid] ?? ""}
                          onChange={(e) =>
                            setProofUrlByUuid((p) => ({
                              ...p,
                              [exc.uuid]: e.target.value,
                            }))
                          }
                          placeholder="Attach itemized receipt URL…"
                          className="flex-1 px-3 py-2 rounded-xl"
                          style={FIELD_STYLE}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const url = (proofUrlByUuid[exc.uuid] ?? "").trim();
                            if (!url) return;
                            commitProof({
                              variables: {
                                exceptionUuid: exc.uuid,
                                proofUrl: url,
                                label: "Finance attached itemized proof",
                                isItemized: true,
                                verifiedAmount: exc.affectedAmount ?? null,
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
                          className="px-3 py-2 rounded-xl font-semibold"
                          style={FIELD_STYLE}
                        >
                          Attach Proof
                        </button>
                      </div>

                      {(exc.exceptionType === "unmatched_transaction" ||
                        exc.exceptionType === "unmatched_cost") && (
                        <div className="flex gap-1.5">
                          <select
                            value={visitMatchByUuid[exc.uuid] ?? ""}
                            onChange={(e) =>
                              setVisitMatchByUuid((p) => ({
                                ...p,
                                [exc.uuid]: e.target.value,
                              }))
                            }
                            className="flex-1 px-3 py-2 rounded-xl"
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
                              const vUuid = visitMatchByUuid[exc.uuid];
                              if (!vUuid) return;
                              commitMatch({
                                variables: {
                                  exceptionUuid: exc.uuid,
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
                            className="px-3 py-2 rounded-xl font-semibold"
                            style={FIELD_STYLE}
                          >
                            Link Visit
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={noteVal}
                        onChange={(e) =>
                          setReasonByUuid((p) => ({
                            ...p,
                            [exc.uuid]: e.target.value,
                          }))
                        }
                        placeholder="Required audit reason or clarification question…"
                        className="flex-1 min-w-[240px] px-3 py-2 rounded-xl"
                        style={FIELD_STYLE}
                      />
                      <button
                        type="button"
                        disabled={!noteVal.trim()}
                        onClick={() =>
                          commitClarify({
                            variables: {
                              exceptionUuid: exc.uuid,
                              note: noteVal.trim(),
                            },
                            onCompleted: () => {
                              setBanner("Requested clarification.");
                              bump();
                            },
                          })
                        }
                        className="px-3 py-2 rounded-xl font-semibold"
                        style={FIELD_STYLE}
                      >
                        Request Clarification
                      </button>
                      <button
                        type="button"
                        disabled={!noteVal.trim()}
                        onClick={() =>
                          commitResolve({
                            variables: {
                              exceptionUuid: exc.uuid,
                              resolutionStatus: "exception_granted",
                              reason: noteVal.trim(),
                              updatedAmount: null,
                            },
                            onCompleted: () => {
                              setBanner(
                                "Granted documented exception & recomputed rollups.",
                              );
                              bump();
                            },
                          })
                        }
                        className="px-3 py-2 rounded-xl font-semibold"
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
                        disabled={!noteVal.trim()}
                        onClick={() =>
                          commitResolve({
                            variables: {
                              exceptionUuid: exc.uuid,
                              resolutionStatus: "resolved",
                              reason: noteVal.trim(),
                              updatedAmount: null,
                            },
                            onCompleted: () => {
                              setBanner("Resolved financial exception.");
                              bump();
                            },
                          })
                        }
                        className="px-3 py-2 rounded-xl font-bold"
                        style={PRIMARY_BTN_STYLE}
                      >
                        Resolve
                      </button>
                    </div>

                    {exc.audits.length > 0 && (
                      <ul className="space-y-1 pt-2 m-0 p-0 list-none" style={META}>
                        {exc.audits.map((a) => (
                          <li key={a.uuid} className="mono text-[11px]">
                            [{a.createdAt.slice(0, 16).replace("T", " ")}]{" "}
                            {a.actorEmail ?? "system"} · {a.action}: {a.note}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Separate Non-Blocking Operational Field Notices */}
      {q.operationalNotices.length > 0 && (
        <section className="spark-card p-5 space-y-2">
          <h2 className="display text-base font-bold">
            Advisory Operational Field Notices (Separate from Financial Close)
          </h2>
          <p className="text-xs" style={META}>
            Short clock-ins and duplicate activation photos stay visible for ops coaching without blocking financial reconciliation.
          </p>
          <ul className="space-y-1.5 text-xs m-0 p-0 list-none pt-1">
            {q.operationalNotices.map((n) => (
              <li
                key={n.id}
                className="py-1.5 flex items-center justify-between gap-2"
                style={{ borderTop: "1px solid var(--spark-border)" }}
              >
                <span>
                  <strong className="mono mr-2">{n.kind}</strong>
                  {n.detail}
                </span>
                <span className="mono text-[11px]" style={META}>
                  {n.status}
                </span>
              </li>
            ))}
          </ul>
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
    <div className="p-4 lg:p-8">
      <Suspense fallback={<p className="text-sm mono">Loading finance queue…</p>}>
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
    </div>
  );
};

export default FinanceQueuePage;

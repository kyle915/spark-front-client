import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  ScanSearch,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkEmptyState from "@/shared/SparkEmptyState";
import ErrorBoundary from "@/components/ErrorBoundary";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { ComplianceDocumentsQueueQuery } from "@/api/queries/ComplianceDocumentsQueries";
import type { ComplianceDocumentsQueriesQueueQuery as QueueQueryType } from "@api/queries/__generated__/ComplianceDocumentsQueriesQueueQuery.graphql";
import {
  AnalyzeAmbassadorDocumentMutation,
  DeleteAmbassadorDocumentAdminMutation,
  VerifyAmbassadorDocumentMutation,
} from "@/api/mutations/ComplianceDocumentsMutations";
import type { ComplianceDocumentsMutationsAnalyzeMutation as AnalyzeType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsAnalyzeMutation.graphql";
import type { ComplianceDocumentsMutationsVerifyMutation as VerifyType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsVerifyMutation.graphql";
import type { ComplianceDocumentsMutationsDeleteAdminMutation as DeleteType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsDeleteAdminMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";

const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));

function isSafeHttpUrl(url: string | null | undefined): boolean {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

type QueueFilter = "pending" | "expiring" | "expired" | "all";

const DOC_TYPES: Array<{ value: string; label: string }> = [
  { value: "", label: "All credential types" },
  { value: "alcohol_cert", label: "Alcohol Server Cert" },
  { value: "food_handler", label: "Food Handler Card" },
  { value: "government_id", label: "Government ID" },
  { value: "drivers_license", label: "Driver's License" },
  { value: "certification", label: "Certification" },
  { value: "other", label: "Other" },
];

const ComplianceQueueInner: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantId = useAuthStore((s) => s.tenantId);
  const relayEnv = useRelayEnvironment();
  const [filter, setFilter] = useState<QueueFilter>("pending");
  const [docType, setDocType] = useState("");
  const [search, setSearch] = useState("");
  const [fetchKey, setFetchKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [expiryOverrides, setExpiryOverrides] = useState<Record<string, string>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    ambassadorName: string;
    url: string;
    isPdf: boolean;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const vars = useMemo(
    () => ({
      verificationStatus: filter === "pending" ? "pending" : null,
      docType: docType || null,
      expiringWithinDays: filter === "expiring" ? 30 : filter === "expired" ? 0 : null,
      limit: 120,
    }),
    [filter, docType],
  );

  const data = useLazyLoadQuery<QueueQueryType>(ComplianceDocumentsQueueQuery, vars, {
    fetchPolicy: "store-and-network",
    fetchKey,
  });

  const [commitVerify] = useMutation<VerifyType>(VerifyAmbassadorDocumentMutation);
  const [commitAnalyze] = useMutation<AnalyzeType>(AnalyzeAmbassadorDocumentMutation);
  const [commitDelete] = useMutation<DeleteType>(DeleteAmbassadorDocumentAdminMutation);

  const summary = data.complianceDocumentsSummary;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.complianceDocumentsQueue ?? []).filter((d) => {
      if (filter === "expired" && d.expiryState !== "expired") return false;
      if (filter === "expiring" && d.expiryState !== "expiring_soon") return false;
      if (!q) return true;
      return (
        d.ambassadorName.toLowerCase().includes(q) ||
        d.ambassadorEmail.toLowerCase().includes(q) ||
        d.docTypeLabel.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q)
      );
    });
  }, [data.complianceDocumentsQueue, filter, search]);

  const handleDecision = (
    documentId: string,
    decision: "VERIFY" | "REJECT",
    rejectionReason?: string,
    expiresOn?: string,
  ) => {
    setBusyId(documentId);
    commitVerify({
      variables: {
        input: {
          documentId,
          decision,
          rejectionReason: rejectionReason?.trim() || null,
          expiresOn: decision === "VERIFY" && expiresOn?.trim() ? expiresOn.trim() : null,
        },
      },
      onCompleted: (res) => {
        setBusyId(null);
        setRejectingId(null);
        setRejectReason("");
        const out = res.verifyAmbassadorDocument;
        showAlert(
          out?.message || (decision === "VERIFY" ? "Credential verified." : "Credential rejected."),
          out?.success ? "success" : "error",
        );
        if (out?.success) {
          setFetchKey((k) => k + 1);
          void refreshSidebarCounts(relayEnv, tenantId);
        }
      },
      onError: (err) => {
        setBusyId(null);
        showAlert(err.message || "Could not update credential.", "error");
      },
    });
  };

  const handleAiScan = (documentId: string) => {
    setScanningId(documentId);
    commitAnalyze({
      variables: { documentId },
      onCompleted: (res) => {
        setScanningId(null);
        const out = res.analyzeAmbassadorDocument;
        showAlert(
          out?.message || (out?.success ? "AI credential check finished." : "Could not analyze document."),
          out?.success ? "success" : "warning",
        );
        const extractedExp = out?.document?.aiVerification?.expiresOn;
        if (extractedExp) {
          setExpiryOverrides((prev) => (prev[documentId] ? prev : { ...prev, [documentId]: extractedExp }));
        }
        if (out?.success) {
          setFetchKey((k) => k + 1);
          void refreshSidebarCounts(relayEnv, tenantId);
        }
      },
      onError: (err) => {
        setScanningId(null);
        showAlert(err.message || "Could not run AI credential check.", "error");
      },
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setBusyId(id);
    commitDelete({
      variables: { documentId: id },
      onCompleted: (res) => {
        setBusyId(null);
        setDeleteTarget(null);
        const out = res.deleteAmbassadorDocumentAdmin;
        showAlert(
          out?.message || (out?.success ? "Document archived." : "Could not archive document."),
          out?.success ? "success" : "error",
        );
        if (out?.success) {
          setFetchKey((k) => k + 1);
          void refreshSidebarCounts(relayEnv, tenantId);
        }
      },
      onError: (err) => {
        setBusyId(null);
        setDeleteTarget(null);
        showAlert(err.message || "Could not archive document.", "error");
      },
    });
  };

  const body = (
    <div className="space-y-5">
      {!embedded ? (
        <SparkPageHeader
          eyebrow="People & talent"
          title="Compliance Review Queue"
          support="Verify uploaded TABC/TIPS, food handler, and ID credentials across all ambassadors, spot expiring certificates, and archive invalid uploads."
        />
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          {
            key: "pending" as const,
            label: "Pending review",
            value: summary.pendingCount,
            accent: summary.pendingCount > 0 ? "var(--spark-orange)" : "var(--spark-text)",
          },
          {
            key: "expiring" as const,
            label: "Expiring ≤30d",
            value: summary.expiringSoonCount,
            accent: summary.expiringSoonCount > 0 ? "var(--spark-amber)" : "var(--spark-text)",
          },
          {
            key: "expired" as const,
            label: "Expired",
            value: summary.expiredCount,
            accent: summary.expiredCount > 0 ? "var(--spark-orange)" : "var(--spark-text)",
          },
          {
            key: "all" as const,
            label: "Total attention",
            value: summary.totalAttentionCount,
            accent: "var(--spark-text)",
          },
        ].map((kpi) => {
          const active = filter === kpi.key;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => setFilter(kpi.key)}
              className="spark-card p-4 text-left cursor-pointer transition"
              style={{
                borderColor: active ? "var(--spark-lime)" : undefined,
              }}
            >
              <p className="label-mini m-0">{kpi.label}</p>
              <p className="text-2xl font-bold tab-num mt-1 m-0" style={{ color: kpi.accent }}>
                {kpi.value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="spark-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "pending" as const, label: `Pending (${summary.pendingCount})` },
              { id: "expiring" as const, label: `Expiring ≤30d (${summary.expiringSoonCount})` },
              { id: "expired" as const, label: `Expired (${summary.expiredCount})` },
              { id: "all" as const, label: "All credentials" },
            ] as const
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition"
                style={{
                  background: active ? "var(--spark-lime)" : "transparent",
                  color: active ? "var(--spark-on-accent)" : "var(--spark-text-secondary)",
                  border: `1px solid ${active ? "var(--spark-lime)" : "var(--spark-border)"}`,
                }}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by credential type"
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="rounded-lg px-3 py-1.5 text-xs"
            style={{
              background: "var(--spark-field-bg, var(--spark-surface))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {DOC_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search compliance credentials"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ambassador or doc… (/)"
            className="rounded-lg px-3 py-1.5 text-xs min-w-[200px]"
            style={{
              background: "var(--spark-field-bg, var(--spark-surface))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <button
            type="button"
            onClick={async () => {
              const lines = [
                `Compliance Queue Brief (${filter})`,
                `Pending: ${summary.pendingCount} · Expiring <=30d: ${summary.expiringSoonCount} · Expired: ${summary.expiredCount}`,
                `Showing ${rows.length} credential${rows.length === 1 ? "" : "s"}:`,
                ...rows.slice(0, 12).map(
                  (d) =>
                    `- ${d.ambassadorName} · ${d.docTypeLabel} · ${d.verificationStatus}${d.expiresOn ? ` (exp ${d.expiresOn})` : ""}`,
                ),
              ];
              try {
                await navigator.clipboard.writeText(lines.join("\n"));
                showAlert("Compliance brief copied.", "success");
              } catch {
                showAlert("Could not copy compliance brief.", "error");
              }
            }}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <Copy size={12} />
            Copy Brief
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => {
              const csvRows: unknown[][] = [
                ["Ambassador", "Email", "Document Type", "Title", "Verification Status", "Expiry State", "Expires On", "Reviewed By", "Rejection Reason"],
                ...rows.map((d) => [
                  d.ambassadorName,
                  d.ambassadorEmail,
                  d.docTypeLabel,
                  d.title || d.originalFilename || d.docTypeLabel,
                  d.verificationStatus,
                  d.expiryState,
                  d.expiresOn ?? "",
                  d.verifiedByName ?? "",
                  d.rejectionReason ?? "",
                ]),
              ];
              downloadCsvFile(
                sanitizeCsvFilename(`compliance-${filter}`, "credentials"),
                csvRows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
              );
            }}
            className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Download size={12} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Queue List */}
      {rows.length === 0 ? (
        <SparkEmptyState
          title="Compliance queue is clear"
          body={
            filter === "pending"
              ? "No uploaded credentials are waiting for ops verification right now."
              : "No compliance credentials matched your current filter."
          }
        />
      ) : (
        <div className="spark-card divide-y" style={{ borderColor: "var(--spark-border)" }}>
          {rows.map((doc) => {
            const busy = busyId === doc.id;
            const scanning = scanningId === doc.id;
            const ai = doc.aiVerification;
            const effectiveExpiry =
              expiryOverrides[doc.id] !== undefined
                ? expiryOverrides[doc.id]
                : (doc.expiresOn || ai?.expiresOn || "");
            const isRejectOpen = rejectingId === doc.id;
            const statusChip =
              doc.verificationStatus === "verified"
                ? "chip chip-sm chip-lime"
                : doc.verificationStatus === "rejected"
                  ? "chip chip-sm chip-orange"
                  : "chip chip-sm chip-gold";

            return (
              <div key={doc.id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{doc.ambassadorName}</span>
                      <span className="chip chip-sm chip-muted">{doc.docTypeLabel}</span>
                      <span className={statusChip}>
                        {doc.verificationStatus === "verified" ? (
                          <CheckCircle2 size={11} />
                        ) : doc.verificationStatus === "rejected" ? (
                          <XCircle size={11} />
                        ) : (
                          <ShieldCheck size={11} />
                        )}
                        {doc.verificationStatus}
                      </span>
                      {doc.expiryState === "expired" ? (
                        <span className="chip chip-sm chip-orange">
                          <AlertTriangle size={11} /> Expired {doc.expiresOn || ""}
                        </span>
                      ) : doc.expiryState === "expiring_soon" ? (
                        <span className="chip chip-sm chip-gold">
                          Expiring {doc.expiresOn || "soon"}
                        </span>
                      ) : doc.expiresOn ? (
                        <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                          Exp {doc.expiresOn}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                      {doc.title || doc.originalFilename || doc.docTypeLabel}
                      {doc.ambassadorEmail ? ` · ${doc.ambassadorEmail}` : ""}
                      {doc.verifiedByName ? ` · Reviewed by ${doc.verifiedByName}` : ""}
                    </p>
                    {doc.rejectionReason ? (
                      <p className="text-xs m-0" style={{ color: "var(--spark-orange)" }}>
                        Rejection note: {doc.rejectionReason}
                      </p>
                    ) : null}
                    {ai && ai.checked ? (
                      <div
                        className="mt-1.5 rounded-lg px-2.5 py-2 space-y-1 text-xs"
                        style={{
                          background: "var(--spark-surface-2, rgba(128,128,128,0.06))",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mono text-[10px] font-semibold" style={{ color: "var(--spark-text-meta)" }}>
                            AI CHECK ({ai.confidence})
                          </span>
                          {ai.holderNameMatches === true ? (
                            <span className="chip chip-sm chip-lime">Name matches</span>
                          ) : ai.holderNameMatches === false ? (
                            <span className="chip chip-sm chip-orange">
                              Name mismatch{ai.holderName ? ` (${ai.holderName})` : ""}
                            </span>
                          ) : null}
                          {ai.issuingState ? (
                            <span className="chip chip-sm chip-muted">{ai.issuingState}</span>
                          ) : null}
                          {ai.certificateNumber ? (
                            <span className="chip chip-sm chip-muted mono">#{ai.certificateNumber}</span>
                          ) : null}
                          {ai.expiresOn ? (
                            <span className={ai.isExpired ? "chip chip-sm chip-orange" : "chip chip-sm chip-muted"}>
                              AI Exp: {ai.expiresOn}
                            </span>
                          ) : null}
                          {ai.isBlurryOrUnreadable ? (
                            <span className="chip chip-sm chip-orange">Blurry / unreadable</span>
                          ) : null}
                        </div>
                        {ai.summary ? (
                          <p className="m-0 text-[11px]" style={{ color: "var(--spark-text-secondary)" }}>
                            {ai.summary}
                          </p>
                        ) : null}
                        {ai.warnings.length > 0 ? (
                          <ul className="m-0 pl-4 space-y-0.5 text-[11px]" style={{ color: "var(--spark-orange)" }}>
                            {ai.warnings.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isSafeHttpUrl(doc.fileUrl) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const safeUrl = (doc.fileUrl ?? "").trim();
                            setPreviewDoc({
                              title: doc.title || doc.originalFilename || doc.docTypeLabel,
                              ambassadorName: doc.ambassadorName,
                              url: safeUrl,
                              isPdf: /\.pdf($|\?)/i.test(safeUrl),
                            });
                          }}
                          className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye size={12} />
                          Preview
                        </button>
                        <a
                          href={doc.fileUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 no-underline"
                          title="Open document in new tab"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy || scanning}
                      onClick={() => handleAiScan(doc.id)}
                      className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title="Run AI vision/PDF credential inspection"
                    >
                      <ScanSearch size={12} />
                      {scanning ? "Scanning…" : ai?.checked ? "Re-scan" : "AI Scan"}
                    </button>
                    {doc.verificationStatus !== "verified" ? (
                      <>
                        <input
                          type="date"
                          aria-label={`Expiration date for ${doc.ambassadorName}`}
                          value={effectiveExpiry}
                          onChange={(e) =>
                            setExpiryOverrides((prev) => ({ ...prev, [doc.id]: e.target.value }))
                          }
                          title="Confirm or override expiration date before verifying"
                          className="rounded-lg px-2 py-1 text-xs"
                          style={{
                            background: "var(--spark-field-bg, var(--spark-surface))",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(doc.id, "VERIFY", undefined, effectiveExpiry)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          style={{
                            background: "var(--spark-lime)",
                            color: "var(--spark-on-accent)",
                          }}
                        >
                          <CheckCircle2 size={12} />
                          {busy ? "Saving…" : "Verify"}
                        </button>
                      </>
                    ) : null}
                    {doc.verificationStatus !== "rejected" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectingId(isRejectOpen ? null : doc.id);
                          setRejectReason(doc.rejectionReason || "");
                        }}
                        className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
                      >
                        Reject
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setDeleteTarget({
                          id: doc.id,
                          label: `${doc.ambassadorName}'s ${doc.docTypeLabel}`,
                        })
                      }
                      title="Archive invalid upload"
                      className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
                      style={{ color: "var(--spark-orange)" }}
                    >
                      <Trash2 size={12.5} />
                    </button>
                  </div>
                </div>

                {isRejectOpen ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Reason (e.g. photo blurry, name mismatch, expired card)…"
                      className="flex-1 min-w-[220px] rounded-lg px-3 py-1.5 text-xs"
                      style={{
                        background: "var(--spark-field-bg, var(--spark-surface))",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision(doc.id, "REJECT", rejectReason)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{
                        background: "var(--spark-orange)",
                        color: "#ffffff",
                      }}
                    >
                      Confirm reject
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(null)}
                      className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {previewDoc && isSafeHttpUrl(previewDoc.url) ? (
        <Suspense fallback={null}>
          <LazySparkOverlay
            onClose={() => setPreviewDoc(null)}
            size="lg"
            label={`Preview ${previewDoc.title}`}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold m-0 truncate">{previewDoc.title}</p>
                  <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                    {previewDoc.ambassadorName}
                  </p>
                </div>
                <a
                  href={previewDoc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1 no-underline"
                >
                  <ExternalLink size={12} />
                  Open original
                </a>
              </div>
              <div
                className="rounded-xl overflow-hidden flex items-center justify-center min-h-[320px] max-h-[70vh]"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {previewDoc.isPdf ? (
                  <iframe
                    src={previewDoc.url}
                    title={previewDoc.title}
                    className="w-full h-[65vh] border-0"
                  />
                ) : (
                  <RecapPhotoImg
                    displayUrl={previewDoc.url}
                    rawUrl={previewDoc.url}
                    width="full"
                    fit="contain"
                    eager
                    alt={previewDoc.title || "Credential document"}
                    className="w-full h-[65vh]"
                    imgClassName="max-h-[68vh] w-full h-full object-contain"
                    unavailableLabel="Credential preview unavailable"
                  />
                )}
              </div>
            </div>
          </LazySparkOverlay>
        </Suspense>
      ) : null}

      {deleteTarget ? (
        <SparkConfirm
          title="Archive compliance document?"
          body={`Archive ${deleteTarget.label}? The ambassador can upload a replacement anytime.`}
          confirmLabel="Archive"
          tone="danger"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );

  return embedded ? body : <Layout>{body}</Layout>;
};

export const ComplianceQueuePanel: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => (
  <ErrorBoundary
    fallback={
      <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
        Could not load Compliance Review Queue.
      </div>
    }
  >
    <Suspense
      fallback={
        <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Loading compliance credentials…
        </div>
      }
    >
      <ComplianceQueueInner embedded={embedded} />
    </Suspense>
  </ErrorBoundary>
);

export default function SparkComplianceQueue() {
  return <ComplianceQueuePanel embedded={false} />;
}

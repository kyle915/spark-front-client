import { displayContact } from "@/utils/personDisplay";
import React, {
  lazy,
  startTransition,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLazyLoadQuery, useMutation, useRelayEnvironment } from "react-relay/hooks";
import { commitMutation } from "relay-runtime";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  ScanSearch,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { PEOPLE_HUB_TABS } from "@/shared/sparkHubNav";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkOverlay from "@/shared/SparkOverlay";
import ErrorBoundary from "@/components/ErrorBoundary";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { LAYER_PRIORITY } from "@/hooks/useEscapeClose";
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

const LazyBAProfileModal = lazy(
  () => import("@/components/pages/talent/BAProfileModal"),
);

const COMPLIANCE_REJECTION_PRESETS = [
  "Blurry / unreadable photo",
  "Expired certificate",
  "Name does not match BA",
  "Wrong document type",
] as const;

type ComplianceDocRow =
  QueueQueryType["response"]["complianceDocumentsQueue"][number];

type RowOverride = {
  verificationStatus?: string;
  expiresOn?: string | null;
  expiryState?: string;
  verifiedByName?: ComplianceDocRow["verifiedByName"];
  rejectionReason?: ComplianceDocRow["rejectionReason"];
  aiVerification?: ComplianceDocRow["aiVerification"];
};

function isSafeHttpUrl(url: string | null | undefined): boolean {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

type QueueFilter = "pending" | "expiring" | "expired" | "all";

// Spark no longer accepts government IDs or driver's licenses, so they are not
// offered as a filter. Any filed before that still show under all types.
const DOC_TYPES: Array<{ value: string; label: string }> = [
  { value: "", label: "All credential types" },
  { value: "alcohol_cert", label: "Alcohol Server Cert" },
  { value: "food_handler", label: "Food Handler Card" },
  { value: "certification", label: "Certification" },
  { value: "other", label: "Other" },
];

// Only certificates are ever read by AI. IDs and driver's licenses never leave
// Spark; the server refuses them too.
const AI_READABLE_DOC_TYPES = new Set(["alcohol_cert", "food_handler", "certification"]);

function canAiScan(doc: { docType: string }): boolean {
  return AI_READABLE_DOC_TYPES.has(doc.docType);
}

async function runBoundedComplianceBatch<T>(
  items: readonly T[],
  worker: (item: T) => Promise<boolean>,
  onProgress: (done: number, total: number) => void,
  concurrency = 3,
): Promise<{ succeeded: T[]; failed: T[] }> {
  const succeeded: T[] = [];
  const failed: T[] = [];
  const total = items.length;
  let cursor = 0;
  let done = 0;

  const runSlot = async () => {
    while (cursor < total) {
      const idx = cursor++;
      const item = items[idx];
      let ok = false;
      try {
        ok = await worker(item);
      } catch {
        ok = false;
      }
      if (ok) succeeded.push(item);
      else failed.push(item);
      done += 1;
      onProgress(done, total);
    }
  };

  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), total) },
    () => runSlot(),
  );
  await Promise.all(workers);
  return { succeeded, failed };
}

interface PreviewStudioModalProps {
  doc: ComplianceDocRow;
  effectiveExpiry: string;
  onExpiryChange: (next: string) => void;
  positionLabel: string | null;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  busy: boolean;
  scanning: boolean;
  onAiScan: () => void;
  onVerify: () => void;
  onVerifyAndNext: () => void;
  onReject: (reason: string) => void;
  onOpenProfile: () => void;
  onClose: () => void;
}

const CompliancePreviewStudioModal: React.FC<PreviewStudioModalProps> = ({
  doc,
  effectiveExpiry,
  onExpiryChange,
  positionLabel,
  canPrev,
  canNext,
  onPrev,
  onNext,
  busy,
  scanning,
  onAiScan,
  onVerify,
  onVerifyAndNext,
  onReject,
  onOpenProfile,
  onClose,
}) => {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState(doc.rejectionReason || "");

  useEffect(() => {
    setRejectOpen(false);
    setRejectNote(doc.rejectionReason || "");
  }, [doc.id, doc.rejectionReason]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy || scanning) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      const key = e.key;
      if (key === "v" || key === "V") {
        e.preventDefault();
        onVerifyAndNext();
      } else if (key === "a" || key === "A") {
        e.preventDefault();
        if (canAiScan(doc)) onAiScan();
      } else if (key === "r" || key === "R") {
        e.preventDefault();
        setRejectOpen((prev) => !prev);
      } else if (key === "ArrowLeft" || key === "k" || key === "K") {
        if (canPrev) {
          e.preventDefault();
          onPrev();
        }
      } else if (key === "ArrowRight" || key === "j" || key === "J") {
        if (canNext) {
          e.preventDefault();
          onNext();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, scanning, canPrev, canNext, onPrev, onNext, onAiScan, onVerifyAndNext, doc]);

  const safeUrl = isSafeHttpUrl(doc.fileUrl) ? (doc.fileUrl ?? "").trim() : "";
  const isPdf = Boolean(safeUrl && /\.pdf($|\?)/i.test(safeUrl));
  const title = doc.title || doc.originalFilename || doc.docTypeLabel;
  const ai = doc.aiVerification;
  const statusChip =
    doc.verificationStatus === "verified"
      ? "chip chip-sm chip-lime"
      : doc.verificationStatus === "rejected"
        ? "chip chip-sm chip-orange"
        : "chip chip-sm chip-gold";

  return (
    <SparkOverlay
      open
      onClose={onClose}
      priority={LAYER_PRIORITY.SHEET}
      size="lg"
      saving={busy || scanning}
      label={`Triage ${title}`}
    >
      <div
        data-testid="compliance-preview-studio"
        style={{ maxHeight: "82vh", overflowY: "auto" }}
      >
        {/* Top stepper & metadata header */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold m-0 truncate">{title}</p>
              <span className="chip chip-sm chip-muted">{doc.docTypeLabel}</span>
              <span className={statusChip}>{doc.verificationStatus}</span>
              {positionLabel ? (
                <span
                  className="mono text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {positionLabel}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={onOpenProfile}
                className="font-semibold hover:underline underline-offset-2 cursor-pointer"
                style={{
                  color: "var(--spark-text)",
                  background: "transparent",
                  border: 0,
                  padding: 0,
                }}
              >
                {doc.ambassadorName}
              </button>
              {doc.ambassadorEmail ? (
                <span style={{ color: "var(--spark-text-meta)" }}>
                  · {displayContact(doc.ambassadorEmail)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-full">
            <button
              type="button"
              disabled={!canPrev || busy || scanning}
              onClick={onPrev}
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <ArrowLeft size={12} aria-hidden />
              Prev
            </button>
            <button
              type="button"
              disabled={!canNext || busy || scanning}
              onClick={onNext}
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              Next pending
              <ArrowRight size={12} aria-hidden />
            </button>
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 no-underline"
              >
                <ExternalLink size={12} aria-hidden />
                Open original
              </a>
            ) : null}
            <button
              type="button"
              disabled={busy || scanning}
              onClick={onClose}
              aria-label="Close credential triage preview"
              className="spark-btn-ghost !py-1.5 !px-2 !text-xs inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <X size={14} aria-hidden />
            </button>
          </div>
        </div>

        {/* Responsive 2-column Triage Studio */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)] gap-5 items-start">
          {/* Left column: document preview */}
          <div
            className="rounded-xl overflow-hidden flex items-center justify-center min-h-[280px] lg:min-h-[480px]"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {!safeUrl ? (
              <p className="text-xs px-4 text-center" style={{ color: "var(--spark-text-meta)" }}>
                Credential file preview unavailable.
              </p>
            ) : isPdf ? (
              <iframe
                src={safeUrl}
                title={title}
                className="w-full h-[52vh] lg:h-[66vh] border-0"
              />
            ) : (
              <RecapPhotoImg
                displayUrl={safeUrl}
                rawUrl={safeUrl}
                width="full"
                fit="contain"
                eager
                alt={title || "Credential document"}
                className="w-full h-[52vh] lg:h-[66vh]"
                imgClassName="max-h-[66vh] w-full h-full object-contain"
                unavailableLabel="Credential preview unavailable"
              />
            )}
          </div>

          {/* Right column: live triage action rail */}
          <div
            className="rounded-xl p-4 space-y-4"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {/* AI Scan section */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="label-mini">AI credential check</span>
                {canAiScan(doc) ? (
                  <button
                    type="button"
                    disabled={busy || scanning}
                    onClick={onAiScan}
                    className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ScanSearch size={13} aria-hidden />
                    {scanning ? "Scanning…" : ai?.checked ? "Re-scan" : "AI Scan"}
                  </button>
                ) : null}
              </div>

              {ai && ai.checked ? (
                <div
                  className="rounded-lg p-3 space-y-1.5 text-xs"
                  style={{
                    background: "var(--spark-surface-2, rgba(128,128,128,0.06))",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="label-mini font-semibold"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Confidence: {ai.confidence}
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
                      <span className="chip chip-sm chip-muted mono">
                        #{ai.certificateNumber}
                      </span>
                    ) : null}
                    {ai.expiresOn ? (
                      <span
                        className={
                          ai.isExpired ? "chip chip-sm chip-orange" : "chip chip-sm chip-muted"
                        }
                      >
                        AI Exp: {ai.expiresOn}
                      </span>
                    ) : null}
                    {ai.isBlurryOrUnreadable ? (
                      <span className="chip chip-sm chip-orange">Blurry / unreadable</span>
                    ) : null}
                  </div>
                  {ai.summary ? (
                    <p
                      className="m-0 text-xs leading-relaxed"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {ai.summary}
                    </p>
                  ) : null}
                  {ai.warnings.length > 0 ? (
                    <ul
                      className="m-0 pl-4 space-y-0.5 text-xs"
                      style={{ color: "var(--spark-orange)" }}
                    >
                      {ai.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                  {canAiScan(doc)
                    ? "Run AI Scan to extract expiration date, holder name match, issuing state, and certificate number automatically."
                    : "Personal documents such as IDs are not sent to AI. Check the name and expiration date yourself."}
                </p>
              )}
            </div>

            {/* Editable expiration date */}
            <div className="space-y-1.5">
              <label
                htmlFor="compliance-preview-expires-on"
                className="label-mini block"
              >
                Expires on
              </label>
              <input
                id="compliance-preview-expires-on"
                type="date"
                aria-label="Expires On"
                value={effectiveExpiry}
                onChange={(e) => onExpiryChange(e.target.value)}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    /* browser blocks programmatic picker */
                  }
                }}
                className="w-full rounded-lg px-3 py-2 text-xs"
                style={{
                  background: "var(--spark-field-bg, var(--spark-surface))",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </div>

            {/* Verify / Verify & next actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={busy || scanning}
                onClick={onVerify}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  background: "transparent",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <CheckCircle2 size={13} aria-hidden />
                {busy ? "Saving…" : "Verify"}
              </button>
              <button
                type="button"
                data-testid="compliance-verify-next-btn"
                disabled={busy || scanning}
                onClick={onVerifyAndNext}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                <CheckCircle2 size={13} aria-hidden />
                {busy ? "Saving…" : "Verify & next →"}
              </button>
            </div>

            {/* Inline Reject drawer */}
            <div
              className="pt-3 space-y-2.5"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="label-mini">Rejection</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRejectOpen((o) => !o)}
                  className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer"
                  style={{ color: "var(--spark-orange)" }}
                >
                  {rejectOpen ? "Hide reject" : "Reject"}
                </button>
              </div>

              {rejectOpen ? (
                <div className="space-y-2.5" data-testid="compliance-preview-reject-drawer">
                  <div className="flex flex-wrap gap-1.5">
                    {COMPLIANCE_REJECTION_PRESETS.map((preset) => {
                      const active = rejectNote.trim() === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRejectNote(preset)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition"
                          style={{
                            background: active
                              ? "color-mix(in srgb, var(--spark-orange) 16%, transparent)"
                              : "var(--spark-surface)",
                            color: active
                              ? "var(--spark-orange)"
                              : "var(--spark-text-secondary)",
                            border: `1px solid ${active ? "var(--spark-orange)" : "var(--spark-border)"}`,
                          }}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Add a custom note for the ambassador…"
                    aria-label="Rejection reason"
                    className="w-full rounded-lg px-3 py-2 text-xs"
                    style={{
                      background: "var(--spark-field-bg, var(--spark-surface))",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRejectOpen(false)}
                      className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReject(rejectNote)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "var(--spark-badge-alert-bg, #c2410c)",
                        color: "#ffffff",
                      }}
                    >
                      Confirm reject
                    </button>
                  </div>
                </div>
              ) : doc.rejectionReason ? (
                <p className="text-xs m-0" style={{ color: "var(--spark-orange)" }}>
                  Last note: {doc.rejectionReason}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Desktop keyboard shortcut legend */}
        <div
          data-testid="compliance-preview-shortcuts"
          className="hidden md:flex flex-wrap items-center justify-between gap-2 pt-3 mt-4 text-xs"
          style={{
            borderTop: "1px solid var(--spark-border)",
            color: "var(--spark-text-meta)",
          }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <kbd
                className="mono px-1.5 py-0.5 rounded text-xs font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                V
              </kbd>
              <span>verify &amp; next</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <kbd
                className="mono px-1.5 py-0.5 rounded text-xs font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                A
              </kbd>
              <span>AI scan</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <kbd
                className="mono px-1.5 py-0.5 rounded text-xs font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                R
              </kbd>
              <span>reject</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <kbd
                className="mono px-1.5 py-0.5 rounded text-xs font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                J/K
              </kbd>
              <span>or</span>
              <kbd
                className="mono px-1.5 py-0.5 rounded text-xs font-semibold"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                ←/→
              </kbd>
              <span>step</span>
            </span>
          </div>
          <span>Esc to close</span>
        </div>
      </div>
    </SparkOverlay>
  );
};

const ComplianceQueueInner: React.FC = () => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantId = useAuthStore((s) => s.tenantId);
  const relayEnv = useRelayEnvironment();
  const [filter, setFilter] = useState<QueueFilter>("pending");
  const [docType, setDocType] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState<number>(120);
  const [fetchKey, setFetchKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [expiryOverrides, setExpiryOverrides] = useState<Record<string, string>>({});
  const [rowOverrides, setRowOverrides] = useState<Record<string, RowOverride>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [previewFallbackDoc, setPreviewFallbackDoc] = useState<ComplianceDocRow | null>(null);
  const [profileTarget, setProfileTarget] = useState<{ uuid: string; name: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkProgress, setBulkProgress] = useState<{
    mode: "verify" | "scan";
    done: number;
    total: number;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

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
      limit,
    }),
    [filter, docType, limit],
  );

  const data = useLazyLoadQuery<QueueQueryType>(ComplianceDocumentsQueueQuery, vars, {
    fetchPolicy: "store-and-network",
    fetchKey,
  });

  const [commitVerify] = useMutation<VerifyType>(VerifyAmbassadorDocumentMutation);
  const [commitAnalyze] = useMutation<AnalyzeType>(AnalyzeAmbassadorDocumentMutation);
  const [commitDelete] = useMutation<DeleteType>(DeleteAmbassadorDocumentAdminMutation);

  const summary = data.complianceDocumentsSummary;
  const rows = useMemo((): ComplianceDocRow[] => {
    const q = search.trim().toLowerCase();
    return (data.complianceDocumentsQueue ?? [])
      .map((raw): ComplianceDocRow => {
        const patch = rowOverrides[raw.id];
        if (!patch) return raw;
        return {
          ...raw,
          verificationStatus: patch.verificationStatus ?? raw.verificationStatus,
          expiresOn: patch.expiresOn !== undefined ? patch.expiresOn : raw.expiresOn,
          expiryState: patch.expiryState ?? raw.expiryState,
          verifiedByName: patch.verifiedByName ?? raw.verifiedByName,
          rejectionReason: patch.rejectionReason ?? raw.rejectionReason,
          aiVerification:
            patch.aiVerification !== undefined ? patch.aiVerification : raw.aiVerification,
        };
      })
      .filter((d) => {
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
  }, [data.complianceDocumentsQueue, rowOverrides, filter, search]);

  const visibleIds = useMemo(() => rows.map((d) => d.id), [rows]);
  const unscannedVisibleIds = useMemo(
    () => rows.filter((d) => canAiScan(d) && !d.aiVerification?.checked).map((d) => d.id),
    [rows],
  );
  const aiMatchedVisibleIds = useMemo(
    () =>
      rows
        .filter(
          (d) =>
            d.verificationStatus !== "verified" &&
            Boolean(
              d.aiVerification?.checked &&
                d.aiVerification.holderNameMatches === true &&
                !d.aiVerification.isExpired &&
                !d.aiVerification.isBlurryOrUnreadable,
            ),
        )
        .map((d) => d.id),
    [rows],
  );
  const selectedVisibleIds = useMemo(
    () => visibleIds.filter((id) => selectedIds.has(id)),
    [visibleIds, selectedIds],
  );
  const selectedScannable = useMemo(
    () => rows.filter((d) => selectedIds.has(d.id) && canAiScan(d)),
    [rows, selectedIds],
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

  const scheduleQuietRefresh = () => {
    startTransition(() => {
      setFetchKey((k) => k + 1);
    });
    void refreshSidebarCounts(relayEnv, tenantId);
  };

  const getEffectiveExpiry = (doc: ComplianceDocRow) =>
    expiryOverrides[doc.id] !== undefined
      ? expiryOverrides[doc.id]
      : doc.expiresOn || doc.aiVerification?.expiresOn || "";

  const findNextPendingDoc = (currentId: string): ComplianceDocRow | null => {
    const idx = rows.findIndex((r) => r.id === currentId);
    const ordered =
      idx >= 0
        ? [...rows.slice(idx + 1), ...rows.slice(0, idx)]
        : rows.filter((r) => r.id !== currentId);
    const nextPending = ordered.find((r) => r.verificationStatus !== "verified");
    if (nextPending) return nextPending;
    if (idx >= 0 && idx + 1 < rows.length) return rows[idx + 1];
    return null;
  };

  const activePreviewDoc = useMemo(() => {
    if (!previewDocId) return null;
    const found = rows.find((r) => r.id === previewDocId);
    if (found) return found;
    if (previewFallbackDoc && previewFallbackDoc.id === previewDocId) {
      const patch = rowOverrides[previewDocId];
      return patch ? { ...previewFallbackDoc, ...patch } : previewFallbackDoc;
    }
    return null;
  }, [previewDocId, rows, previewFallbackDoc, rowOverrides]);

  const activePreviewIndex = activePreviewDoc
    ? rows.findIndex((r) => r.id === activePreviewDoc.id)
    : -1;
  const prevPreviewDoc =
    activePreviewIndex > 0 ? rows[activePreviewIndex - 1] : null;
  const nextPreviewDoc = activePreviewDoc
    ? findNextPendingDoc(activePreviewDoc.id)
    : null;

  const openPreview = (doc: ComplianceDocRow) => {
    setPreviewDocId(doc.id);
    setPreviewFallbackDoc(doc);
  };

  const closePreview = () => {
    setPreviewDocId(null);
    setPreviewFallbackDoc(null);
  };

  const handleDecision = (
    documentId: string,
    decision: "VERIFY" | "REJECT",
    rejectionReason?: string,
    expiresOn?: string,
    options?: { advancePreview?: boolean },
  ) => {
    const nextDocForAdvance = options?.advancePreview
      ? findNextPendingDoc(documentId)
      : null;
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
        if (out?.success) {
          const updatedDoc = out.document;
          setRowOverrides((prev) => ({
            ...prev,
            [documentId]: {
              ...prev[documentId],
              verificationStatus:
                updatedDoc?.verificationStatus ??
                (decision === "VERIFY" ? "verified" : "rejected"),
              expiresOn: updatedDoc?.expiresOn ?? (expiresOn?.trim() || null),
              expiryState: updatedDoc?.expiryState ?? prev[documentId]?.expiryState,
              verifiedByName: updatedDoc?.verifiedByName ?? prev[documentId]?.verifiedByName,
              rejectionReason:
                updatedDoc?.rejectionReason ??
                (decision === "REJECT" ? rejectionReason?.trim() || "" : ""),
            },
          }));
          setSelectedIds((prev) => {
            if (!prev.has(documentId)) return prev;
            const next = new Set(prev);
            next.delete(documentId);
            return next;
          });
          if (options?.advancePreview) {
            if (nextDocForAdvance) {
              setPreviewDocId(nextDocForAdvance.id);
              setPreviewFallbackDoc(nextDocForAdvance);
              showAlert(
                out.message || "Credential verified — moved to next pending.",
                "success",
              );
            } else {
              closePreview();
              showAlert(
                "Credential verified — all pending credentials reviewed.",
                "success",
              );
            }
          } else {
            showAlert(
              out.message ||
                (decision === "VERIFY" ? "Credential verified." : "Credential rejected."),
              "success",
            );
          }
          scheduleQuietRefresh();
        } else {
          showAlert(
            out?.message ||
              (decision === "VERIFY"
                ? "Could not verify credential."
                : "Could not reject credential."),
            "error",
          );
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
          out?.message ||
            (out?.success ? "AI credential check finished." : "Could not analyze document."),
          out?.success ? "success" : "warning",
        );
        const extractedExp = out?.document?.aiVerification?.expiresOn;
        if (extractedExp) {
          setExpiryOverrides((prev) =>
            prev[documentId] ? prev : { ...prev, [documentId]: extractedExp },
          );
        }
        if (out?.success) {
          if (out.document) {
            setRowOverrides((prev) => ({
              ...prev,
              [documentId]: {
                ...prev[documentId],
                expiresOn: out.document?.expiresOn ?? prev[documentId]?.expiresOn,
                expiryState: out.document?.expiryState ?? prev[documentId]?.expiryState,
                aiVerification:
                  out.document?.aiVerification ?? prev[documentId]?.aiVerification,
              },
            }));
          }
          scheduleQuietRefresh();
        }
      },
      onError: (err) => {
        setScanningId(null);
        showAlert(err.message || "Could not run AI credential check.", "error");
      },
    });
  };

  const handleBulkVerify = async () => {
    if (bulkProgress || selectedVisibleIds.length === 0) return;
    const selectedDocs = rows.filter((d) => selectedVisibleIds.includes(d.id));
    const targets = selectedDocs.filter((d) => d.verificationStatus !== "verified");
    if (targets.length === 0) {
      showAlert("All selected credentials are already verified.", "warning");
      return;
    }
    setBulkProgress({ mode: "verify", done: 0, total: targets.length });
    const { succeeded, failed } = await runBoundedComplianceBatch(
      targets,
      (doc) =>
        new Promise<boolean>((resolve) => {
          const expiresOn = getEffectiveExpiry(doc).trim() || null;
          commitMutation<VerifyType>(relayEnv, {
            mutation: VerifyAmbassadorDocumentMutation,
            variables: {
              input: {
                documentId: doc.id,
                decision: "VERIFY",
                rejectionReason: null,
                expiresOn,
              },
            },
            onCompleted: (res) => {
              const out = res.verifyAmbassadorDocument;
              if (out?.success) {
                setRowOverrides((prev) => ({
                  ...prev,
                  [doc.id]: {
                    ...prev[doc.id],
                    verificationStatus: out.document?.verificationStatus ?? "verified",
                    expiresOn: out.document?.expiresOn ?? expiresOn,
                    expiryState: out.document?.expiryState ?? prev[doc.id]?.expiryState,
                    verifiedByName:
                      out.document?.verifiedByName ?? prev[doc.id]?.verifiedByName,
                    rejectionReason: "",
                  },
                }));
                resolve(true);
              } else {
                resolve(false);
              }
            },
            onError: () => resolve(false),
          });
        }),
      (done, total) => setBulkProgress({ mode: "verify", done, total }),
      3,
    );
    setBulkProgress(null);
    if (succeeded.length > 0) {
      const doneSet = new Set(succeeded.map((d) => d.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of doneSet) next.delete(id);
        return next;
      });
      scheduleQuietRefresh();
    }
    if (failed.length === 0) {
      showAlert(
        `Verified ${succeeded.length} credential${succeeded.length === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (succeeded.length > 0) {
      showAlert(
        `Verified ${succeeded.length}, failed ${failed.length} — retry the remaining rows.`,
        "warning",
      );
    } else {
      showAlert("Could not verify selected credentials.", "error");
    }
  };

  const handleBulkAiScan = async () => {
    if (bulkProgress || selectedScannable.length === 0) return;
    const targets = selectedScannable;
    setBulkProgress({ mode: "scan", done: 0, total: targets.length });
    const { succeeded, failed } = await runBoundedComplianceBatch(
      targets,
      (doc) =>
        new Promise<boolean>((resolve) => {
          commitMutation<AnalyzeType>(relayEnv, {
            mutation: AnalyzeAmbassadorDocumentMutation,
            variables: { documentId: doc.id },
            onCompleted: (res) => {
              const out = res.analyzeAmbassadorDocument;
              if (out?.success) {
                const extractedExp = out.document?.aiVerification?.expiresOn;
                if (extractedExp) {
                  setExpiryOverrides((prev) =>
                    prev[doc.id] ? prev : { ...prev, [doc.id]: extractedExp },
                  );
                }
                if (out.document) {
                  setRowOverrides((prev) => ({
                    ...prev,
                    [doc.id]: {
                      ...prev[doc.id],
                      expiresOn: out.document?.expiresOn ?? prev[doc.id]?.expiresOn,
                      expiryState: out.document?.expiryState ?? prev[doc.id]?.expiryState,
                      aiVerification:
                        out.document?.aiVerification ?? prev[doc.id]?.aiVerification,
                    },
                  }));
                }
                resolve(true);
              } else {
                resolve(false);
              }
            },
            onError: () => resolve(false),
          });
        }),
      (done, total) => setBulkProgress({ mode: "scan", done, total }),
      3,
    );
    setBulkProgress(null);
    if (succeeded.length > 0) {
      scheduleQuietRefresh();
    }
    if (failed.length === 0) {
      showAlert(
        `AI Scan finished for ${succeeded.length} credential${succeeded.length === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (succeeded.length > 0) {
      showAlert(
        `Scanned ${succeeded.length}, failed ${failed.length} — review flagged uploads.`,
        "warning",
      );
    } else {
      showAlert("Could not run AI Scan on selected credentials.", "error");
    }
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
          setSelectedIds((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          if (previewDocId === id) closePreview();
          scheduleQuietRefresh();
        }
      },
      onError: (err) => {
        setBusyId(null);
        setDeleteTarget(null);
        showAlert(err.message || "Could not archive document.", "error");
      },
    });
  };

  const bulkBusy = bulkProgress !== null;
  const loadedCount = (data.complianceDocumentsQueue ?? []).length;
  const isWindowTruncated =
    (rows.length >= limit || loadedCount >= limit) &&
    summary.totalAttentionCount > Math.min(rows.length, loadedCount);

  const body = (
    <div className={`space-y-5 ${selectedVisibleIds.length > 0 ? "pb-28 md:pb-20" : ""}`}>
      <SparkHubTabs tabs={PEOPLE_HUB_TABS} ariaLabel="People sections" />
      <SparkPageHeader
        title="Compliance"
        support="Verify uploaded TABC/TIPS, food handler, and ID credentials across all ambassadors, spot expiring certificates, and archive invalid uploads."
      />

      {/* Fused clickable KPI + status filter strip */}
      <div
        className="spark-kpi-band"
        role="tablist"
        aria-label="Filter compliance credentials by status"
      >
        <div
          className="grid grid-cols-2 md:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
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
              label: "All credentials",
              sublabel: `${summary.totalAttentionCount} needing attention`,
              value: summary.totalAttentionCount,
              accent: "var(--spark-text)",
            },
          ].map((kpi) => {
            const active = filter === kpi.key;
            return (
              <button
                key={kpi.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(kpi.key)}
                className="px-4 py-3.5 text-left cursor-pointer transition relative"
                style={{
                  background: active
                    ? "color-mix(in srgb, var(--spark-lime) 8%, var(--spark-surface))"
                    : "var(--spark-surface)",
                  boxShadow: active ? "inset 0 -2px 0 var(--spark-lime)" : "none",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="label-mini m-0">{kpi.label}</p>
                  {active ? (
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
                {kpi.sublabel ? (
                  <p
                    className="text-xs m-0 mt-0.5 truncate"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {kpi.sublabel}
                  </p>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search, credential type & export bar */}
      <div className="spark-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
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
            className="rounded-lg px-3 py-1.5 text-xs flex-1 min-w-[200px] max-w-sm"
            style={{
              background: "var(--spark-field-bg, var(--spark-surface))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                [
                  "Ambassador",
                  "Contact",
                  "Document Type",
                  "Title",
                  "Verification Status",
                  "Expiry State",
                  "Expires On",
                  "Reviewed By",
                  "Rejection Reason",
                ],
                ...rows.map((d) => [
                  d.ambassadorName,
                  displayContact(d.ambassadorEmail),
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

      {/* Query-cap truncation notice */}
      {isWindowTruncated ? (
        <div
          data-testid="compliance-cap-banner"
          role="status"
          className="spark-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            borderColor: "rgba(239,90,42,0.35)",
            background: "rgba(239,90,42,0.06)",
          }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              size={15}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              style={{ color: "var(--spark-orange)" }}
              aria-hidden="true"
            />
            <p className="m-0 leading-relaxed" style={{ color: "var(--spark-text-secondary)" }}>
              <strong className="font-semibold text-spark-text">
                Showing {loadedCount} of {summary.totalAttentionCount} credentials needing attention.
              </strong>{" "}
              The table, bulk actions, and CSV export reflect the currently loaded {limit}-row window — narrow by credential type or expand the loaded window.
            </p>
          </div>
          {limit < 300 ? (
            <button
              type="button"
              onClick={() => startTransition(() => setLimit(300))}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition hover:opacity-85"
              style={{
                background: "var(--spark-surface)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Load up to 300
            </button>
          ) : null}
        </div>
      ) : null}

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
        <div className="spark-card overflow-hidden">
          <div className="spark-queue-header flex-wrap px-4 py-2.5">
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAllVisible}
              disabled={bulkBusy}
              className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
              aria-label={
                allVisibleSelected
                  ? "Deselect all visible compliance credentials"
                  : "Select all visible compliance credentials"
              }
            />
            <button
              type="button"
              disabled={bulkBusy}
              onClick={toggleSelectAllVisible}
              className="text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                background: "transparent",
                border: 0,
                padding: 0,
                color: "var(--spark-text-secondary)",
              }}
            >
              {allVisibleSelected ? "Deselect all visible" : "Select all visible"}
            </button>
            {unscannedVisibleIds.length > 0 ? (
              <button
                type="button"
                data-testid="compliance-select-unscanned-btn"
                disabled={bulkBusy}
                onClick={() => setSelectedIds(new Set(unscannedVisibleIds))}
                className="spark-btn-ghost !py-1 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 tab-num"
              >
                <ScanSearch size={11.5} strokeWidth={1.75} aria-hidden="true" />
                <span>Select unscanned ({unscannedVisibleIds.length})</span>
              </button>
            ) : null}
            {aiMatchedVisibleIds.length > 0 ? (
              <button
                type="button"
                data-testid="compliance-select-ai-matched-btn"
                disabled={bulkBusy}
                onClick={() => setSelectedIds(new Set(aiMatchedVisibleIds))}
                className="spark-btn-ghost !py-1 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 tab-num"
              >
                <CheckCircle2 size={11.5} strokeWidth={1.75} aria-hidden="true" />
                <span>Select AI-matched ({aiMatchedVisibleIds.length})</span>
              </button>
            ) : null}
            <span
              className="tab-num ml-auto text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {selectedVisibleIds.length > 0
                ? `${selectedVisibleIds.length} of ${rows.length} selected`
                : `${rows.length} visible`}
            </span>
          </div>

          <div className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
            {rows.map((doc) => {
              const busy = busyId === doc.id || bulkBusy;
              const scanning = scanningId === doc.id || bulkBusy;
              const ai = doc.aiVerification;
              const effectiveExpiry = getEffectiveExpiry(doc);
              const isRejectOpen = rejectingId === doc.id;
              const isSelected = selectedIds.has(doc.id);
              const statusChip =
                doc.verificationStatus === "verified"
                  ? "chip chip-sm chip-lime"
                  : doc.verificationStatus === "rejected"
                    ? "chip chip-sm chip-orange"
                    : "chip chip-sm chip-gold";

              return (
                <div
                  key={doc.id}
                  className={`p-4 space-y-2.5 ${isSelected ? "spark-row-selected" : ""}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(doc.id)}
                        disabled={bulkBusy}
                        aria-label={`Select ${doc.ambassadorName} ${doc.docTypeLabel}`}
                        className="w-4 h-4 mt-0.5 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                      />
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setProfileTarget({
                                uuid: doc.ambassadorUuid,
                                name: doc.ambassadorName,
                              })
                            }
                            title={`Open ${doc.ambassadorName}'s BA profile`}
                            className="font-semibold text-sm text-left hover:underline underline-offset-2 cursor-pointer"
                            style={{
                              color: "var(--spark-text)",
                              background: "transparent",
                              border: 0,
                              padding: 0,
                            }}
                          >
                            {doc.ambassadorName}
                          </button>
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
                          {displayContact(doc.ambassadorEmail) ? ` · ${displayContact(doc.ambassadorEmail)}` : ""}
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
                              <span
                                className="label-mini font-semibold"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                AI check ({ai.confidence})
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
                                <span className="chip chip-sm chip-muted mono">
                                  #{ai.certificateNumber}
                                </span>
                              ) : null}
                              {ai.expiresOn ? (
                                <span
                                  className={
                                    ai.isExpired
                                      ? "chip chip-sm chip-orange"
                                      : "chip chip-sm chip-muted"
                                  }
                                >
                                  AI Exp: {ai.expiresOn}
                                </span>
                              ) : null}
                              {ai.isBlurryOrUnreadable ? (
                                <span className="chip chip-sm chip-orange">
                                  Blurry / unreadable
                                </span>
                              ) : null}
                            </div>
                            {ai.summary ? (
                              <p
                                className="m-0 text-xs"
                                style={{ color: "var(--spark-text-secondary)" }}
                              >
                                {ai.summary}
                              </p>
                            ) : null}
                            {ai.warnings.length > 0 ? (
                              <ul
                                className="m-0 pl-4 space-y-0.5 text-xs"
                                style={{ color: "var(--spark-orange)" }}
                              >
                                {ai.warnings.map((w, idx) => (
                                  <li key={idx}>{w}</li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isSafeHttpUrl(doc.fileUrl) ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openPreview(doc)}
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
                      {canAiScan(doc) ? (
                        <button
                          type="button"
                          disabled={busy || scanning}
                          onClick={() => handleAiScan(doc.id)}
                          className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Run AI vision/PDF credential inspection"
                        >
                          <ScanSearch size={12} />
                          {scanningId === doc.id ? "Scanning…" : ai?.checked ? "Re-scan" : "AI Scan"}
                        </button>
                      ) : null}
                      {doc.verificationStatus !== "verified" ? (
                        <>
                          <input
                            type="date"
                            aria-label={`Expiration date for ${doc.ambassadorName}`}
                            value={effectiveExpiry}
                            onChange={(e) =>
                              setExpiryOverrides((prev) => ({
                                ...prev,
                                [doc.id]: e.target.value,
                              }))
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
                            onClick={() =>
                              handleDecision(doc.id, "VERIFY", undefined, effectiveExpiry)
                            }
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            style={{
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }}
                          >
                            <CheckCircle2 size={12} />
                            {busyId === doc.id ? "Saving…" : "Verify"}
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
                    <div className="space-y-2 pt-1 pl-7">
                      <div className="flex flex-wrap gap-1.5">
                        {COMPLIANCE_REJECTION_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRejectReason(preset)}
                            className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition"
                            style={{
                              background:
                                rejectReason.trim() === preset
                                  ? "color-mix(in srgb, var(--spark-orange) 16%, transparent)"
                                  : "var(--spark-surface)",
                              color:
                                rejectReason.trim() === preset
                                  ? "var(--spark-orange)"
                                  : "var(--spark-text-secondary)",
                              border: `1px solid ${
                                rejectReason.trim() === preset
                                  ? "var(--spark-orange)"
                                  : "var(--spark-border)"
                              }`,
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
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
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: "var(--spark-badge-alert-bg, #c2410c)",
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
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      {selectedVisibleIds.length > 0 ? (
        <div
          className="spark-floating-bulk-bar fixed bottom-[4.5rem] md:bottom-5 left-1/2 -translate-x-1/2 z-40 md:z-30"
          role="region"
          aria-label="Bulk actions for selected compliance credentials"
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
            {selectedScannable.length > 0 ? (
              <button
                type="button"
                data-testid="compliance-bulk-scan-btn"
                onClick={() => void handleBulkAiScan()}
                disabled={bulkBusy}
                className="spark-floating-bulk-secondary"
              >
                <ScanSearch size={14} strokeWidth={1.75} aria-hidden />
                <span className="tab-num">
                  {bulkProgress?.mode === "scan"
                    ? `Scanning ${bulkProgress.done}/${bulkProgress.total}…`
                    : `Bulk AI Scan (${selectedScannable.length})`}
                </span>
              </button>
            ) : null}
            <button
              type="button"
              data-testid="compliance-bulk-verify-btn"
              onClick={() => void handleBulkVerify()}
              disabled={bulkBusy}
              className="spark-floating-bulk-primary"
            >
              <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden />
              <span className="tab-num">
                {bulkProgress?.mode === "verify"
                  ? `Verifying ${bulkProgress.done}/${bulkProgress.total}…`
                  : `Bulk Verify (${selectedVisibleIds.length})`}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Side-by-Side Preview Triage Studio */}
      {activePreviewDoc ? (
        <CompliancePreviewStudioModal
          doc={activePreviewDoc}
          effectiveExpiry={getEffectiveExpiry(activePreviewDoc)}
          onExpiryChange={(next) =>
            setExpiryOverrides((prev) => ({ ...prev, [activePreviewDoc.id]: next }))
          }
          positionLabel={
            activePreviewIndex >= 0 ? `${activePreviewIndex + 1} of ${rows.length}` : null
          }
          canPrev={Boolean(prevPreviewDoc)}
          canNext={Boolean(nextPreviewDoc)}
          onPrev={() => {
            if (prevPreviewDoc) openPreview(prevPreviewDoc);
          }}
          onNext={() => {
            if (nextPreviewDoc) openPreview(nextPreviewDoc);
          }}
          busy={busyId === activePreviewDoc.id || bulkBusy}
          scanning={scanningId === activePreviewDoc.id || bulkBusy}
          onAiScan={() => handleAiScan(activePreviewDoc.id)}
          onVerify={() =>
            handleDecision(
              activePreviewDoc.id,
              "VERIFY",
              undefined,
              getEffectiveExpiry(activePreviewDoc),
            )
          }
          onVerifyAndNext={() =>
            handleDecision(
              activePreviewDoc.id,
              "VERIFY",
              undefined,
              getEffectiveExpiry(activePreviewDoc),
              { advancePreview: true },
            )
          }
          onReject={(reason) => handleDecision(activePreviewDoc.id, "REJECT", reason)}
          onOpenProfile={() =>
            setProfileTarget({
              uuid: activePreviewDoc.ambassadorUuid,
              name: activePreviewDoc.ambassadorName,
            })
          }
          onClose={closePreview}
        />
      ) : null}

      {/* BA Profile Modal */}
      {profileTarget ? (
        <Suspense fallback={null}>
          <LazyBAProfileModal
            ambassadorUuid={profileTarget.uuid}
            fallbackName={profileTarget.name}
            onClose={() => setProfileTarget(null)}
          />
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

  return <Layout>{body}</Layout>;
};

const ComplianceQueuePanel: React.FC = () => (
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
      <ComplianceQueueInner />
    </Suspense>
  </ErrorBoundary>
);

export default function SparkComplianceQueue() {
  return <ComplianceQueuePanel />;
}

import React, { useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Check, ExternalLink, ShieldCheck, Trash2, X } from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import SparkConfirm from "@/shared/SparkConfirm";
import { AmbassadorDocumentsQuery } from "@/api/queries/ComplianceDocumentsQueries";
import type { ComplianceDocumentsQueriesAmbassadorDocsQuery as DocsQueryType } from "@api/queries/__generated__/ComplianceDocumentsQueriesAmbassadorDocsQuery.graphql";
import {
  DeleteAmbassadorDocumentAdminMutation,
  VerifyAmbassadorDocumentMutation,
} from "@/api/mutations/ComplianceDocumentsMutations";
import type { ComplianceDocumentsMutationsVerifyMutation as VerifyType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsVerifyMutation.graphql";
import type { ComplianceDocumentsMutationsDeleteAdminMutation as DeleteAdminType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsDeleteAdminMutation.graphql";

const labelMini: React.CSSProperties = {
  fontFamily: "var(--font-mono, monospace)",
  fontSize: 12,
  color: "var(--spark-text-meta)",
};

function expiryChip(state: string): { label: string; className: string } | null {
  if (state === "expired") return { label: "Expired", className: "chip chip-sm chip-orange" };
  if (state === "expiring_soon") return { label: "Expiring soon", className: "chip chip-sm chip-gold" };
  return null;
}

function verificationChip(status: string): { label: string; className: string } {
  if (status === "verified") return { label: "Verified", className: "chip chip-sm chip-lime" };
  if (status === "rejected") return { label: "Rejected", className: "chip chip-sm chip-orange" };
  return { label: "Pending review", className: "chip chip-sm chip-gold" };
}

export const BAComplianceVaultSection: React.FC<{
  ambassadorId: string;
  /** Goes up with each "Try again", so the retry reaches the server. */
  attempt?: number;
}> = ({ ambassadorId, attempt = 0 }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState("");
  const [archivingDoc, setArchivingDoc] = useState<{ id: string; title: string } | null>(
    null,
  );

  const data = useLazyLoadQuery<DocsQueryType>(
    AmbassadorDocumentsQuery,
    { ambassadorId },
    {
      fetchPolicy: fetchKey + attempt === 0 ? "store-and-network" : "network-only",
      fetchKey: `${attempt}.${fetchKey}`,
    },
  );
  const [commitVerify, verifyBusy] = useMutation<VerifyType>(
    VerifyAmbassadorDocumentMutation,
  );
  const [commitDeleteAdmin, deleteBusy] = useMutation<DeleteAdminType>(
    DeleteAmbassadorDocumentAdminMutation,
  );
  const busy = verifyBusy || deleteBusy;

  const confirmArchive = () => {
    if (!archivingDoc) return;
    commitDeleteAdmin({
      variables: { documentId: archivingDoc.id },
      onCompleted: (res) => {
        const out = res.deleteAmbassadorDocumentAdmin;
        setArchivingDoc(null);
        if (!out.success) {
          showAlert(out.message || "Could not archive credential.", "error");
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert(out.message || "Credential archived.", "success");
      },
      onError: (err) => {
        setArchivingDoc(null);
        showAlert(err.message, "error");
      },
    });
  };

  const docs = data.ambassadorDocuments;

  const submitDecision = (
    documentId: string,
    decision: "VERIFY" | "REJECT",
    rejectionReason?: string,
  ) => {
    commitVerify({
      variables: {
        input: {
          documentId,
          decision,
          rejectionReason: rejectionReason?.trim() || null,
        },
      },
      onCompleted: (res) => {
        const out = res.verifyAmbassadorDocument;
        if (!out.success) {
          showAlert(out.message || "Update failed.", "error");
          return;
        }
        setRejectingId(null);
        setReasonDraft("");
        setFetchKey((k) => k + 1);
        showAlert(out.message, "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p style={labelMini} className="inline-flex items-center gap-1.5">
          <ShieldCheck size={12} /> Compliance credentials · {docs.length}
        </p>
      </div>
      {docs.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
          No compliance credentials uploaded yet (TABC / TIPS, food handler).
        </p>
      ) : (
        <div className="space-y-2">
          {docs.map((doc) => {
            const vChip = verificationChip(doc.verificationStatus);
            const eChip = expiryChip(doc.expiryState);
            const isRejectOpen = rejectingId === doc.id;
            return (
              <div
                key={doc.id}
                className="spark-card p-3 space-y-2"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold">{doc.title}</span>
                      <span className={vChip.className}>{vChip.label}</span>
                      {eChip ? <span className={eChip.className}>{eChip.label}</span> : null}
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                      {doc.docTypeLabel}
                      {doc.expiresOn ? ` · Expires ${doc.expiresOn}` : " · No expiration"}
                      {doc.verifiedByName ? ` · Reviewed by ${doc.verifiedByName}` : ""}
                    </p>
                    {doc.rejectionReason ? (
                      <p className="text-xs mt-0.5" style={{ color: "var(--spark-orange)" }}>
                        Rejection note: {doc.rejectionReason}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {doc.fileUrl ? (
                      <a
                        href={doc.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold no-underline"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      >
                        View <ExternalLink size={11} />
                      </a>
                    ) : null}
                    {doc.verificationStatus !== "verified" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => submitDecision(doc.id, "VERIFY")}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer"
                        style={{
                          background: "var(--spark-lime)",
                          color: "var(--spark-on-accent)",
                        }}
                      >
                        <Check size={11} /> Verify
                      </button>
                    ) : null}
                    {doc.verificationStatus !== "rejected" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectingId(isRejectOpen ? null : doc.id);
                          setReasonDraft(doc.rejectionReason || "");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        <X size={11} /> Reject
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setArchivingDoc({ id: doc.id, title: doc.title })
                      }
                      title="Archive this compliance credential"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-orange)",
                      }}
                    >
                      <Trash2 size={11} /> Archive
                    </button>
                  </div>
                </div>

                {isRejectOpen ? (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={reasonDraft}
                      onChange={(e) => setReasonDraft(e.target.value)}
                      placeholder="Reason (e.g. blurry photo, expired card)…"
                      className="flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                    <button
                      type="button"
                      disabled={busy || !reasonDraft.trim()}
                      onClick={() => submitDecision(doc.id, "REJECT", reasonDraft)}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "var(--spark-orange)",
                        color: "#fff",
                      }}
                    >
                      Save reject
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {archivingDoc ? (
        <SparkConfirm
          title={`Archive "${archivingDoc.title}"?`}
          body="This removes the credential from the BA's active compliance vault."
          confirmLabel="Archive credential"
          tone="danger"
          busy={deleteBusy}
          onConfirm={confirmArchive}
          onCancel={() => setArchivingDoc(null)}
        />
      ) : null}
    </div>
  );
};

export default BAComplianceVaultSection;

import React, { useState } from "react";
import { useMutation } from "react-relay/hooks";
import { Check, ShieldCheck, X } from "lucide-react";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { useAlertStore } from "@/store/alertStore";
import { ReviewBrandKitProposalMutation } from "@/api/mutations/BrandKitMutations";
import type { BrandKitMutationsReviewMutation as ReviewMutationType } from "@api/mutations/__generated__/BrandKitMutationsReviewMutation.graphql";
import type { BrandKitQuery as BrandKitQueryType } from "@api/queries/__generated__/BrandKitQuery.graphql";
import { buildProposalDiffSummary } from "./brandKitHelpers";

type BrandKitData = BrandKitQueryType["response"]["brandKit"];

function formatShortTimestamp(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export const BrandKitReviewQueue: React.FC<{
  brandKit: BrandKitData;
  onReviewed: () => void;
}> = ({ brandKit, onReviewed }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitReview, inFlight] = useMutation<ReviewMutationType>(
    ReviewBrandKitProposalMutation,
  );
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!brandKit.canReview || brandKit.pendingProposals.length === 0) {
    return null;
  }

  const handleDecision = (
    proposalId: string,
    decision: "APPROVE" | "DECLINE",
  ) => {
    setBusyId(proposalId);
    const reviewNote = (notesById[proposalId] ?? "").trim() || null;
    commitReview({
      variables: {
        input: {
          proposalId,
          decision,
          reviewNote,
        },
      },
      onCompleted: (res) => {
        setBusyId(null);
        const result = res.reviewBrandKitProposal;
        if (!result.success) {
          showAlert(
            result.message || "Could not review Brand Kit proposal.",
            "error",
          );
          return;
        }
        showAlert(
          decision === "APPROVE"
            ? "Approved and published to ambassador Store Prep Kit."
            : "Proposal declined.",
          decision === "APPROVE" ? "success" : "info",
        );
        onReviewed();
      },
      onError: (err) => {
        setBusyId(null);
        showAlert(err.message || "Could not review Brand Kit proposal.", "error");
      },
    });
  };

  return (
    <section
      aria-label="Pending Brand Kit reviews"
      className="spark-card p-5 space-y-4"
      style={{
        border: "1px solid var(--spark-ok-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck
            size={18}
            strokeWidth={1.85}
            style={{ color: "var(--spark-ok-ink)" }}
          />
          <h2 className="text-base font-semibold">
            Admin review queue ({brandKit.pendingProposals.length})
          </h2>
        </div>
        <span className="chip chip-sm chip-gold">Pending Ignite review</span>
      </div>

      <div className="space-y-4">
        {brandKit.pendingProposals.map((proposal) => {
          const diffs = buildProposalDiffSummary(brandKit, proposal);
          const isBusy = inFlight && busyId === proposal.id;
          return (
            <div
              key={proposal.id}
              className="rounded-xl p-4 space-y-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">
                    Proposed by {proposal.createdByName || "Brand stakeholder"}
                    {proposal.createdByEmail
                      ? ` (${proposal.createdByEmail})`
                      : ""}
                  </p>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Submitted {formatShortTimestamp(proposal.createdAt)}
                  </p>
                </div>
                <span className="chip chip-sm chip-gold">Awaiting review</span>
              </div>

              {proposal.summaryNote ? (
                <p
                  className="text-sm"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  “{proposal.summaryNote}”
                </p>
              ) : null}

              {diffs.length > 0 ? (
                <div className="space-y-2">
                  {diffs.map((row) => (
                    <div
                      key={row.field}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-lg p-2.5 text-xs"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="md:col-span-2 font-semibold">
                        {row.field}
                      </div>
                      <div className="md:col-span-5">
                        <span
                          className="block text-[10px] uppercase tracking-wide mb-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          Live to BAs
                        </span>
                        <span
                          className="whitespace-pre-wrap break-words"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {row.liveValue}
                        </span>
                      </div>
                      <div className="md:col-span-5">
                        <span
                          className="block text-[10px] uppercase tracking-wide mb-0.5"
                          style={{ color: "var(--spark-ok-ink)" }}
                        >
                          Proposed
                        </span>
                        <span
                          className="whitespace-pre-wrap break-words font-medium"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {row.proposedValue}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p
                  className="text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No field changes detected vs. current live Brand Kit.
                </p>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                <input
                  type="text"
                  value={notesById[proposal.id] ?? ""}
                  onChange={(e) =>
                    setNotesById((prev) => ({
                      ...prev,
                      [proposal.id]: e.target.value,
                    }))
                  }
                  placeholder="Optional review note…"
                  aria-label="Review note"
                  className="flex-1 min-w-0 rounded-xl px-3 py-2 text-xs"
                  style={{
                    background: "var(--spark-field-bg, var(--spark-surface))",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                />
                <div className="flex items-center gap-2 shrink-0">
                  <SparkGhostButton
                    disabled={isBusy}
                    onClick={() => handleDecision(proposal.id, "DECLINE")}
                  >
                    <X size={14} strokeWidth={1.9} />
                    Decline
                  </SparkGhostButton>
                  <SparkPrimaryButton
                    disabled={isBusy}
                    onClick={() => handleDecision(proposal.id, "APPROVE")}
                  >
                    <Check size={14} strokeWidth={2.2} />
                    {isBusy ? "Publishing…" : "Approve & publish to BAs"}
                  </SparkPrimaryButton>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default BrandKitReviewQueue;

import React, { useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { ArrowUpRight, CheckCircle2, HelpCircle } from "lucide-react";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import BaProductNotesCard from "@/components/pages/walkups/BaProductNotesCard";
import { BrandTrainingStudioQuery } from "@/api/queries/BrandTrainingStudioQueries";
import type { BrandTrainingStudioQueriesStudioQuery as StudioQueryType } from "@api/queries/__generated__/BrandTrainingStudioQueriesStudioQuery.graphql";
import { PromoteBaQuestionToFaqMutation } from "@/api/mutations/BrandTrainingStudioMutations";
import type { BrandTrainingStudioMutationsPromoteFaqMutation as PromoteType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsPromoteFaqMutation.graphql";
import { CanEdit } from "@/shared/ViewOnly";

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-surface-2))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

export const BrandQaFlywheelTab: React.FC<{
  tenantId: string;
  onPromoted: () => void;
}> = ({ tenantId, onPromoted }) => {
  const { isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [filter, setFilter] = useState<"unanswered" | "all">("unanswered");
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [answerDraft, setAnswerDraft] = useState("");
  const [promotedKeys, setPromotedKeys] = useState<Set<string>>(() => new Set());

  const data = useLazyLoadQuery<StudioQueryType>(
    BrandTrainingStudioQuery,
    { tenantId },
    { fetchPolicy: "store-and-network" },
  );
  const [commitPromote, promoting] = useMutation<PromoteType>(
    PromoteBaQuestionToFaqMutation,
  );

  const questions = data.brandTrainingStudio.recentQuestions;
  const unansweredCount = questions.filter((q) => q.outcome !== "answered").length;
  const visible =
    filter === "unanswered"
      ? questions.filter((q) => q.outcome !== "answered")
      : questions;

  const handlePromote = (questionText: string, key: string) => {
    const cleanAns = answerDraft.trim();
    if (!cleanAns) {
      showAlert("Write a short shopper-ready answer first.", "error");
      return;
    }
    commitPromote({
      variables: {
        input: { tenantId, question: questionText, answer: cleanAns },
      },
      onCompleted: (res) => {
        const out = res.promoteBaQuestionToFaq;
        if (!out.success) {
          showAlert(out.message || "Could not promote question.", "error");
          return;
        }
        setPromotedKeys((prev) => new Set(prev).add(key));
        setActiveIdx(null);
        setAnswerDraft("");
        showAlert(out.message, "success");
        onPromoted();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="space-y-6">
      {/* Unanswered & Recent BA Questions → 1-Click Promote to Shopper FAQ */}
      <section className="spark-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <HelpCircle size={17} strokeWidth={1.85} />
              <h2 className="text-base font-semibold">
                Field Q&amp;A Flywheel — Promote to Shopper FAQs
              </h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
              Questions BAs ask pre-shift on the Brand Hub or at the table during check-in. Turn repeated gaps into live Shopper FAQs in one click.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter("unanswered")}
              className={`chip chip-sm cursor-pointer ${filter === "unanswered" ? "chip-orange" : "chip-muted"}`}
            >
              Unanswered gaps ({unansweredCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`chip chip-sm cursor-pointer ${filter === "all" ? "chip-lime" : "chip-muted"}`}
            >
              All questions ({questions.length})
            </button>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="text-sm py-3" style={{ color: "var(--spark-text-meta)" }}>
            {filter === "unanswered"
              ? "No unanswered BA questions right now — your Brand Kit & FAQ guide are covering what shoppers ask."
              : "No questions logged from ambassadors yet."}
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
            {visible.map((q, idx) => {
              const rowKey = `${q.askedAt}-${q.question}`;
              const isOpen = activeIdx === idx;
              const isPromoted = promotedKeys.has(rowKey);
              return (
                <div key={rowKey} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{q.question}</p>
                      <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                        {q.outcome === "answered" ? "Answered" : "Unanswered gap"}
                        {q.source ? ` · ${q.source}` : ""}
                      </p>
                      {q.outcome === "answered" && q.answer ? (
                        <p className="text-xs mt-1" style={{ color: "var(--spark-text-secondary)" }}>
                          {q.answer}
                        </p>
                      ) : null}
                    </div>
                    {isPromoted ? (
                      <span className="chip chip-sm chip-lime">
                        <CheckCircle2 size={12} /> {isAdmin ? "Added to FAQs" : "Proposed"}
                      </span>
                    ) : (
                      <CanEdit>
                      <button
                        type="button"
                        onClick={() => {
                          if (isOpen) {
                            setActiveIdx(null);
                          } else {
                            setActiveIdx(idx);
                            setAnswerDraft(q.outcome === "answered" ? q.answer : "");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0"
                        style={FIELD_STYLE}
                      >
                        <ArrowUpRight size={13} />
                        {isAdmin ? "Promote to FAQ" : "Propose FAQ"}
                      </button>
                      </CanEdit>
                    )}
                  </div>

                  {isOpen ? (
                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={2}
                        value={answerDraft}
                        onChange={(e) => setAnswerDraft(e.target.value)}
                        placeholder="Write the official 1–2 sentence shopper-ready answer…"
                        className="w-full rounded-xl px-3 py-2 text-sm"
                        style={FIELD_STYLE}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveIdx(null)}
                          className="text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                          style={FIELD_STYLE}
                        >
                          Cancel
                        </button>
                        <SparkPrimaryButton
                          disabled={promoting}
                          onClick={() => handlePromote(q.question, rowKey)}
                        >
                          {promoting
                            ? "Saving…"
                            : isAdmin
                              ? "Publish to Shopper FAQs"
                              : "Submit FAQ proposal"}
                        </SparkPrimaryButton>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Admin-only Brand AI Knowledge Sources & Website Crawl */}
      {isAdmin ? <BaProductNotesCard /> : null}
    </div>
  );
};

export default BrandQaFlywheelTab;
